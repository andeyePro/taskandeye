import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,newTask,validate}from'../.test-output/model.mjs';import{completionChanges,completionPreview,applyCompletion,nativeCompletionRows}from'../.test-output/completion.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
function tree(){const w=workspace('empty');for(const [title,parent,state]of[['Root',null,'open'],['Abandoned',0,'dropped'],['Blocked',1,'blocked'],['Done context',0,'done'],['Open grandchild',3,'open'],['Done leaf',0,'done'],['Outside',null,'open']]){const t=newTask(title,parent===null?null:w.tasks[parent].id);t.state=state;w.tasks.push(t)}return w}
const apply=(w,id,mode)=>applyCompletion(core,w,completionPreview(w,id),mode,2000,'native');
test('native completion includes abandoned rows while every legacy planner retains its previous policy',()=>{
 const w=tree(),id=w.tasks[0].id;assert.deepEqual(completionChanges(core,w,id,'subtree','native'),[0,1,2,4]);assert.deepEqual(completionChanges(core,w,id,'subtree'),[0,2,4]);
 const result=apply(w,id,'subtree');assert.deepEqual(result.tasks.map(t=>t.state),['done','done','done','done','done','done','open']);assert.deepEqual(result.taskOperations[0].changes.map(c=>[c.before,c.after]),[['open','done'],['dropped','done'],['blocked','done'],['open','done']]);assert.equal(validate(result).tasks.length,7);assert.equal(w.tasks[1].state,'dropped');
 const direct=apply(w,w.tasks[1].id,'task');assert.equal(direct.tasks[1].state,'done');assert.equal(direct.tasks[2].state,'blocked');assert.equal(direct.taskOperations[0].changes.length,1);
});
test('native all-descendant preflight rejects non-completable abandoned nodes atomically, including timer/history',()=>{
 const w=tree();w.tasks[1].completable=false;const before=JSON.stringify(w);assert.throws(()=>apply(w,w.tasks[0].id,'subtree'),/Non-completable/);assert.equal(JSON.stringify(w),before);assert.deepEqual(completionChanges(core,w,w.tasks[0].id,'task','native'),[0]);
});
test('native parent-only guards the target even when done; subtree does not guard already-done context nodes',()=>{
 const w=tree();w.tasks[3].completable=false;assert.ok(completionChanges(core,w,w.tasks[0].id,'subtree','native').includes(4));assert.throws(()=>apply(w,w.tasks[3].id,'task'),/Non-completable/);assert.equal(apply(w,w.tasks[3].id,'reopen').tasks[3].state,'open');
});
test('native prompt preserves preorder, done containment context and proper descendant depth without completed leaves',()=>{
 const w=tree(),rows=nativeCompletionRows(w,w.tasks[0].id);assert.deepEqual(rows.map(r=>[r.t.title,r.depth]),[['Abandoned',1],['Blocked',2],['Done context',1],['Open grandchild',2]]);assert.equal(nativeCompletionRows(w,w.tasks[1].id).length,1);const preview=completionPreview(w,w.tasks[0].id);w.tasks[1].title='Changed';assert.equal(preview.tasks[1].title,'Abandoned');assert.throws(()=>applyCompletion(core,w,preview,'task',3000,'native'),/changed/);
});
test('native completion and prompt traverse deep trees iteratively; typed completion timestamps and timers remain exact',()=>{
 const w=workspace('empty');for(let i=0;i<10000;i++)w.tasks.push(newTask('Node '+i,i?w.tasks[i-1].id:null));assert.equal(nativeCompletionRows(w,w.tasks[0].id).at(-1).depth,9999);assert.equal(completionChanges(core,w,w.tasks[0].id,'subtree','native').length,10000);
 const small=tree();small.timer={taskId:small.tasks[2].id,startedAt:1000};const result=apply(small,small.tasks[0].id,'subtree');assert.equal(result.timer,null);assert.equal(result.entries[0].end,2000);assert.equal(result.entries[0].taskId,small.tasks[2].id);
});
test('native planner matches an independent ancestor oracle across mixed-status forests',()=>{
 let seed=923;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 for(let trial=0;trial<160;trial++){const w=workspace('empty');for(let i=0,n=1+random(45);i<n;i++){const t=newTask('Node '+i,i&&random(3)?w.tasks[random(i)].id:null);t.state=['open','done','blocked','dropped'][random(4)];w.tasks.push(t)}const target=random(w.tasks.length),byId=new Map(w.tasks.map(t=>[t.id,t]));const expected=[];w.tasks.forEach((t,i)=>{let inside=i===target,cursor=t;while(cursor.parent&&!inside){cursor=byId.get(cursor.parent);inside=cursor.id===w.tasks[target].id}if(inside&&t.state!=='done')expected.push(i)});assert.deepEqual(completionChanges(core,w,w.tasks[target].id,'subtree','native'),expected)}
});
test('runtime preview counters detect changed-then-reverted descendants without inventing persisted revision fields',async()=>{
 const{CompletionRevisions}=await import('../.test-output/completion.mjs'),clock=new CompletionRevisions(),w=tree(),id=w.tasks[0].id,start=clock.token(w,id),changed=structuredClone(w);changed.tasks[2].title='Changed';clock.publish(w,changed);clock.publish(changed,w);assert.notEqual(clock.token(w,id),start);assert.equal(w.tasks[2].revision,undefined);
 const outside=structuredClone(w),before=clock.token(w,id);outside.tasks.at(-1).title='Outside edit';clock.publish(w,outside);assert.equal(clock.token(outside,id),before);const moved=structuredClone(outside);moved.tasks.at(-1).parent=id;clock.publish(outside,moved);assert.notEqual(clock.token(moved,id),before);
});
test('native snapshot ignores unrelated task text but guards global tree, subtree messages and related completion history',async()=>{
 const{completionMatches}=await import('../.test-output/completion.mjs'),w=tree(),preview=completionPreview(w,w.tasks[0].id),outside=structuredClone(w);outside.tasks.at(-1).title='Unrelated edit';assert.equal(completionMatches(outside,preview,'native'),true);assert.equal(completionMatches(outside,preview),false);assert.equal(applyCompletion(core,outside,preview,'task',3000,'native').tasks[0].state,'done');
 const moved=structuredClone(outside);moved.tasks.at(-1).parent=w.tasks[0].id;assert.equal(completionMatches(moved,preview,'native'),false);
 const undone=apply(apply(w,w.tasks[1].id,'task'),w.tasks[1].id,'reopen');undone.tasks[1].state='dropped';assert.equal(completionMatches(undone,preview,'native'),false);
});
test('malformed cyclic preview input refuses before a JavaScript walk can loop',()=>{
 const w=tree();w.tasks[0].parent=w.tasks[2].id;assert.throws(()=>completionPreview(w,w.tasks[0].id),/cycle/);assert.throws(()=>nativeCompletionRows(w,w.tasks[0].id),/cycle/);
});
