import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,newTask,workspaceFeatures}from'../.test-output/model.mjs';
import{completionPreview,completionChanges,applyCompletion}from'../.test-output/completion.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,NONE=0xffffffff;
function tree(){const w=workspace('empty'),p=newTask('Parent'),a=newTask('Abandoned child',p.id),g=newTask('Grandchild under abandoned',a.id),b=newTask('Open child',p.id),c=newTask('Done child',p.id);c.state='done';w.tasks=[p,a,g,b,c];return w;}
const apply=(w,id,mode,at)=>applyCompletion(core,w,completionPreview(w,id),mode,at);
test('completing a subtree leaves an abandoned descendant dropped and records no completion for it',()=>{
 const start=tree(),[p,a,g,b]=start.tasks,w=apply(start,a.id,'abandon',1000);
 assert.deepEqual(w.tasks.map(t=>t.state),['open','dropped','open','open','done']);
 assert.deepEqual(completionChanges(core,w,p.id,'subtree'),[0,2,3]);
 const r=apply(w,p.id,'subtree',2000);
 assert.deepEqual(r.tasks.map(t=>t.state),['done','dropped','done','done','done']);
 assert.deepEqual(r.taskOperations[1].changes.map(c=>[c.taskId,c.before,c.after]),[[p.id,'open','done'],[g.id,'open','done'],[b.id,'open','done']]);
});
test('typed dependency policy mints a completion instant only for descendants that actually complete',()=>{
 const start=tree();start.version=2;start.dependencyPolicy='native-events-v1';start.requiredFeatures=workspaceFeatures(start);
 const r=apply(apply(start,start.tasks[1].id,'abandon',1000),start.tasks[0].id,'subtree',2000);
 assert.deepEqual(r.tasks.map(t=>t.completedAt),['1970-01-01T00:00:02.000Z',undefined,'1970-01-01T00:00:02.000Z','1970-01-01T00:00:02.000Z',undefined]);
});
test('Rust subtree plan selects only open and blocked rows, so a dropped non-completable child no longer refuses the capability plan',()=>{
 const p=core.allocate(16),view=()=>new Uint32Array(core.memory.buffer,p,16);
 try{
  view().set([NONE,0,0,3,0,2,0,1,99,99,99,99,3,2,3,3]);
  assert.equal(core.plan_lifecycle(p,4,0,1,p+32)>>>0,2);assert.deepEqual([...view().subarray(8,12)],[1,0,1,0]);
  view().fill(99,8,12);assert.equal(core.plan_capability_lifecycle(p,4,p+48,0,1,p+32)>>>0,2);assert.deepEqual([...view().subarray(8,12)],[1,0,1,0]);
 }finally{core.release(p,16);}
});
test('Rust single-task completion never selects a dropped target',()=>{
 const p=core.allocate(8),view=()=>new Uint32Array(core.memory.buffer,p,8);
 try{
  view().set([NONE,0,0,3,99,99]);
  assert.equal(core.plan_lifecycle(p,2,1,0,p+16)>>>0,0);assert.deepEqual([...view().subarray(4,6)],[0,0]);
  view().set([0,2],2);view().fill(99,4,6);assert.equal(core.plan_lifecycle(p,2,1,0,p+16)>>>0,1);assert.deepEqual([...view().subarray(4,6)],[0,1]);
 }finally{core.release(p,8);}
});
