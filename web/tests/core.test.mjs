import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { workspace, newTask, validate, stopTimer, elapsed } from '../.test-output/model.mjs';
import { select } from '../.test-output/core.mjs';
import { backup, restore } from '../.test-output/storage.mjs';
const {instance}=await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{});
const core=instance.exports;

test('actual WASM chooses leaf task and unlocks dependency after completion',()=>{
  const w=workspace('demo');assert.equal(select(core,w,0,100).id,w.tasks[1].id);
  w.tasks[1].state='done';assert.equal(select(core,w,0,100).id,w.tasks[2].id);
});
test('WASM respects blocked, hold, available time and urgent deadline',()=>{
  const w=workspace('empty');const a=newTask('first'),b=newTask('second');w.tasks=[a,b];a.priority=1;b.priority=3;
  a.state='blocked';assert.equal(select(core,w,0,100).id,b.id);
  b.holdUntil=200;assert.equal(select(core,w,0,100),null);
  a.state='open';a.estimate=30;b.holdUntil=0;b.estimate=5;assert.equal(select(core,w,10,100).id,b.id);
  b.due=100;assert.equal(select(core,w,0,100).id,b.id);
});
test('all workspace starts validate',()=>{for(const type of ['empty','template','demo'])assert.deepEqual(validate(workspace(type)).format,'taskandeye-web-validation');});
test('outline cycles, missing parents and duplicate IDs are rejected',()=>{
  for(const mutate of [w=>w.tasks[0].parent=w.tasks[1].id,w=>w.tasks[0].parent='missing',w=>w.tasks[1].id=w.tasks[0].id]) {
    const w=workspace('demo');mutate(w);assert.throws(()=>validate(w));
  }
});
test('large-depth outline validation is iterative',()=>{
  const w=workspace('empty');let parent=null;for(let i=0;i<10000;i++){const t=newTask(`Task ${i}`,parent);parent=t.id;w.tasks.push(t);}assert.equal(validate(w).tasks.length,10000);
});
test('timer survives JSON restart and records attributed elapsed work',()=>{
  let w=workspace('demo');w.timer={taskId:w.tasks[1].id,startedAt:1000};w=validate(JSON.parse(JSON.stringify(w)));
  assert.equal(elapsed(w,w.tasks[1].id,core,4000),3000);stopTimer(w,core,5000);assert.equal(w.entries.length,1);assert.equal(elapsed(w,w.tasks[1].id,core,9999),4000);assert.equal(w.timer,null);
});
test('timer clock rollback cannot create negative work',()=>{
  const w=workspace('demo');w.timer={taskId:w.tasks[1].id,startedAt:5000};stopTimer(w,core,1000);assert.equal(w.entries[0].end,5000);
});
test('compressed portable backup round-trips actual workspace and time data',async()=>{
  const w=workspace('demo');w.timer={taskId:w.tasks[1].id,startedAt:1000};stopTimer(w,core,4000);
  assert.deepEqual(await restore(await backup(w)),w);
});
test('JSON fallback restores and corrupt files reject without modifying input',async()=>{
  const w=workspace('demo');const before=structuredClone(w);
  assert.deepEqual(await restore(new Blob([JSON.stringify(w)])),w);
  await assert.rejects(restore(new Blob(['{"bad":true}'])));
  await assert.rejects(restore(new Blob([new Uint8Array([31,139,0])])));
  assert.deepEqual(w,before);
});
test('task and time-entry invalid values reject',()=>{
  for(const mutate of [w=>w.tasks[0].estimate=-1,w=>w.tasks[0].priority=99,w=>w.tasks[0].title=' ',w=>w.timer={taskId:'missing',startedAt:0},w=>w.entries=[{id:'e',taskId:w.tasks[0].id,start:9,end:8}]]) {
    const w=workspace('demo');mutate(w);assert.throws(()=>validate(w));
  }
});
test('restored timing cannot wrap the WASM u32 ABI',()=>{
  for(const mutate of [w=>w.tasks[1].estimate=0x100000000,w=>w.tasks[1].due=Number.MAX_SAFE_INTEGER]) {
    const w=workspace('demo');mutate(w);assert.throws(()=>validate(w));assert.throws(()=>select(core,w,0));
  }
  const w=workspace('demo');w.tasks[1].due=253402300799999;w.tasks[1].estimate=0xffffffff;
  assert.doesNotThrow(()=>validate(w));assert.doesNotThrow(()=>select(core,w,0));
  assert.throws(()=>select(core,w,0x100000000));
});
