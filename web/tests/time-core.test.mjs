import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {workspace,newTask,stopTimer,elapsed,validate} from '../.test-output/model.mjs';
import {stopTime,elapsedTime,MAX_TIME} from '../.test-output/time-core.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const entry=(start,end,taskId='task')=>({id:crypto.randomUUID(),taskId,start,end});
test('actual WASM stop endpoint matches former clamp across rollback, u32 carry and maximum timestamp',()=>{
 for(const start of [0,1000,0xffffffff,0x100000000,MAX_TIME-1,MAX_TIME])for(const now of [0,999,0xffffffff,0x100000000,MAX_TIME])assert.equal(stopTime(core,start,now),Math.max(start,now));
});
test('actual WASM elapsed agrees with frozen old arithmetic over attributed stopped and active intervals',()=>{
 let seed=0x7139ae;const rand=n=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)%n;};
 for(let i=0;i<400;i++){
  const w=workspace('empty'),a=newTask('A'),b=newTask('B');w.tasks=[a,b];
  for(let j=0;j<1+rand(30);j++){const start=rand(2)?0x100000000+rand(1000000):rand(1000000);w.entries.push(entry(start,start+rand(100000),rand(2)?a.id:b.id));}
  const now=rand(2)?0x100000000+rand(1000000):rand(1000000);if(rand(2))w.timer={taskId:rand(2)?a.id:b.id,startedAt:now+rand(20000)-10000};
  // Clamp generated negative origin solely to keep fixtures in the schema.
  if(w.timer && w.timer.startedAt<0)w.timer.startedAt=0;validate(w);const before=structuredClone(w);
  for(const t of w.tasks){const prior=w.entries.filter(e=>e.taskId===t.id).reduce((n,e)=>n+e.end-e.start,0)+(w.timer?.taskId===t.id?Math.max(0,now-w.timer.startedAt):0);assert.equal(elapsed(w,t.id,core,now),prior);}assert.deepEqual(w,before);
 }
});
test('exact aggregate ceiling succeeds then overflow fails explicitly without mutating stored entries',()=>{
 const entries=Array.from({length:35},()=>entry(0,MAX_TIME)),rest=Number.MAX_SAFE_INTEGER-35*MAX_TIME;entries.push(entry(0,rest));assert.equal(elapsedTime(core,entries,null,0),Number.MAX_SAFE_INTEGER);entries.at(-1).end++;const before=structuredClone(entries);assert.throws(()=>elapsedTime(core,entries,null,0),/exact range/);assert.deepEqual(entries,before);
});
test('invalid time ranges, noninteger inputs and ABI metadata fail without u32/u64 wrapping',()=>{
 for(const bad of [-1,0.5,NaN,Infinity,MAX_TIME+1]){assert.throws(()=>stopTime(core,bad,0),/epoch range/);assert.throws(()=>elapsedTime(core,[],null,bad),/epoch range/);}
 assert.throws(()=>elapsedTime(core,[entry(2,1)],null,0),/exact range/);assert.equal(core.elapsed_time(0,1,0,0,0,0,0),-1n);assert.equal(core.elapsed_time(0,0,2,0,0,0,0),-1n);assert.equal(core.timer_end(0xffffffff,0xffffffff,0,0),-1n);
});
test('live stop and captured time share Rust policy; missing core never falls back to JS arithmetic',()=>{
 const w=workspace('demo');w.timer={taskId:w.tasks[1].id,startedAt:5000};const before=structuredClone(w);assert.throws(()=>stopTimer(w,undefined,1000));assert.deepEqual(w,before);stopTimer(w,core,1000);assert.equal(w.entries[0].start,5000);assert.equal(w.entries[0].end,5000);assert.equal(w.timer,null);assert.equal(elapsed(w,w.tasks[1].id,core,9999),0);
});
