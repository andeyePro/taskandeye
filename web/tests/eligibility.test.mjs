import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {workspace,newTask,validate} from '../.test-output/model.mjs';
import {select} from '../.test-output/core.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
// Frozen pre-port TypeScript eligibility adapter, test oracle ONLY. Ranking still
// uses the original six-word Rust entrypoint, so this tests eligibility changes.
function previous(w,available,now){
 const parents=new Set(w.tasks.map(t=>t.parent).filter(Boolean)),states=new Map(w.tasks.map(t=>[t.id,t.state]));
 const words=w.tasks.length*6;if(!words)return null;const p=core.allocate(words);
 try{const rows=new Uint32Array(core.memory.buffer,p,words);w.tasks.forEach((t,i)=>{
  const ineligible=t.state!=='open'||t.holdUntil>now||parents.has(t.id)||t.dependencies.some(id=>states.get(id)!=='done');
  rows.set([t.priority,t.due===null?0:Math.floor(t.due/60000)+1,t.estimate,+ineligible,i,0],i*6);
 });const index=core.pick_next(p,w.tasks.length,Math.floor(now/60000)+1,available)>>>0;return index===0xffffffff?null:w.tasks[index];
 }finally{core.release(p,words);}
}
function agree(w,now=1000,available=0){const before=JSON.stringify(w);assert.equal(select(core,w,available,now)?.id,previous(w,available,now)?.id);assert.equal(JSON.stringify(w),before);}
function pair(){const w=workspace('empty');w.tasks=[newTask('First'),newTask('Second')];w.tasks[0].priority=1;w.tasks[1].priority=3;return w;}
test('shared Rust eligibility agrees with old adapter for states, parent membership and dependency states',()=>{
 for(const state of ['open','done','blocked'])for(const depState of ['open','done','blocked']){const w=pair();w.tasks[0].state=state;w.tasks[1].state=depState;w.tasks[0].dependencies=[w.tasks[1].id];agree(w);}
 for(const childState of ['open','done','blocked']){const w=pair();w.tasks[1].parent=w.tasks[0].id;w.tasks[1].state=childState;agree(w);}
 const w=pair();w.tasks[0].dependencies=['missing'];agree(w);w.tasks[0].dependencies=[w.tasks[1].id];w.tasks[1].dependencies=[w.tasks[0].id];agree(w);assert.equal(select(core,w,0,1000),null);
 // Parent completion does not suppress an open leaf in this bounded old policy.
 w.tasks[0].dependencies=[];w.tasks[1].dependencies=[];w.tasks[0].state='done';w.tasks[1].parent=w.tasks[0].id;agree(w);assert.equal(select(core,w,0,1000).id,w.tasks[1].id);
});
test('exact hold milliseconds, u32 carry and maximum timestamps preserve old behavior',()=>{
 for(const now of [0,59999,60000,0xffffffff,0x100000000,253402300799998,253402300799999])for(const delta of [-1,0,1]){
 const w=pair();w.tasks[0].holdUntil=Math.min(253402300799999,Math.max(0,now+delta));agree(w,now);assert.equal(select(core,w,0,now).id,w.tasks[w.tasks[0].holdUntil>now?1:0].id);
 }
 const boundary=pair();boundary.tasks[1].due=253402300799999;agree(boundary,253402300799999);assert.equal(Math.floor(253402300799999/60000)+1,4223371680);assert.equal(select(core,boundary,0,253402300799999).id,boundary.tasks[1].id);
 const w=pair();w.tasks[0].estimate=0xffffffff;w.tasks[1].due=253402300799999;for(const available of [0,1,0xffffffff])agree(w,253402300799999,available);
});
test('deterministic graph vectors preserve current selection across mixed ranking and eligibility',()=>{
 let state=0x4ab0931;const rand=n=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)%n};
 for(let v=0;v<400;v++){
  const w=workspace('empty'),now=[0,60000,0x100000001,253402300799999][rand(4)];
  for(let i=0;i<1+rand(25);i++){const t=newTask('Vector '+i);t.state=['open','done','blocked'][rand(3)];t.priority=1+rand(3);t.estimate=1+rand(100);t.due=rand(2)?null:Math.max(0,now-rand(120)*60000);t.holdUntil=Math.max(0,Math.min(253402300799999,now+rand(3)-1));if(i&&rand(2))t.parent=w.tasks[rand(i)].id;w.tasks.push(t);}
  for(const t of w.tasks)if(w.tasks.length>1&&rand(2)){const dep=w.tasks[rand(w.tasks.length)];if(dep!==t)t.dependencies=[dep.id];}
  validate(w);for(const available of [0,5,60])agree(w,now,available);
 }
});
test('ten-thousand-depth graph is iterative, empty graph has no task, adapter rejects invalid hold and allocation size',()=>{
 const w=workspace('empty');agree(w);for(let i=0;i<10000;i++)w.tasks.push(newTask('Deep',i?w.tasks[i-1].id:null));agree(w);assert.equal(select(core,w,0,1000).id,w.tasks.at(-1).id);
 for(const hold of [-1,NaN,253402300800000]){w.tasks[0].holdUntil=hold;assert.throws(()=>select(core,w,0,1000),/timing/);}
 const fake=pair();fake.tasks[0].dependencies={length:6_000_001};assert.throws(()=>select(core,fake,0,1000),/allocate/);
});
test('trusted graph ABI fails closed for invalid offsets, parent indices and out-of-range time',()=>{
 const p=core.allocate(10);try{const rows=new Uint32Array(core.memory.buffer,p,10);rows.set([1,0,1,0,0xffffffff,0,0,0,0,0]);const call=(lo=1000,hi=0)=>core.pick_task(p,1,0,0,lo,hi,0)>>>0;assert.equal(call(),0);rows[8]=1;assert.equal(call(),0xffffffff);rows[8]=0;rows[4]=2;assert.equal(call(),0xffffffff);rows[4]=0xffffffff;assert.equal(call(0xffffffff,0xffffffff),0xffffffff);assert.equal(core.pick_task(p,1,0,1,1,0,0)>>>0,0xffffffff);}finally{core.release(p,10);}
});
