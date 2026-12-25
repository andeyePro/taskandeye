import {test} from 'node:test';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,newTask,validate}from'../.test-output/model.mjs';
import{completionPreview,sameChoices,completionChanges,applyCompletion}from'../.test-output/completion.mjs';
import{incrementalBackup,restoreBackupChain}from'../.test-output/incremental.mjs';
import{backup,restore}from'../.test-output/storage.mjs';import{prepareSync,settleSync}from'../.test-output/sync.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
function tree(){const w=workspace('demo');w.tasks.push(newTask('Grandchild',w.tasks[1].id),newTask('Outside'));return w;}
const apply=(w,id,mode,at=5000)=>applyCompletion(core,w,completionPreview(w,id),mode,at);
test('explicit parent-only completion preserves unfinished descendants and records only actual change',()=>{
 const w=tree(),original=structuredClone(w),r=apply(w,w.tasks[0].id,'task');assert.deepEqual(w,original);
 assert.deepEqual(r.tasks.map(t=>t.state),['done','open','open','open','open']);
 assert.equal(r.taskOperations.length,1);const op=r.taskOperations[0];assert.equal(op.scope,'task');assert.equal(op.author,'local');assert.equal(op.model,null);assert.equal(op.at,5000);assert.deepEqual(op.changes,[{taskId:w.tasks[0].id,title:w.tasks[0].title,before:'open',after:'done'}]);assert.equal(apply(r,w.tasks[0].id,'task'),null);
});
test('subtree crosses already completed intermediate parents, excludes other roots and stops only affected active work',()=>{
 const w=tree();w.tasks[1].state='done';w.tasks[3].state='blocked';w.timer={taskId:w.tasks[3].id,startedAt:1000};
 const r=apply(w,w.tasks[0].id,'subtree');assert.deepEqual(r.tasks.map(t=>t.state),['done','done','done','done','open']);assert.equal(r.timer,null);assert.equal(r.entries[0].end,5000);assert.equal(r.entries[0].taskId,w.tasks[3].id);assert.deepEqual(r.taskOperations[0].changes.map(c=>c.taskId),[w.tasks[0].id,w.tasks[2].id,w.tasks[3].id]);
 w.timer={taskId:w.tasks[4].id,startedAt:1000};assert.deepEqual(apply(w,w.tasks[0].id,'subtree').timer,w.timer);
});
test('reopen affects only completed target; repeat is no-op and clock rollback retains stored operation order',()=>{
 const w=tree();const done=apply(w,w.tasks[0].id,'subtree',9000),r=apply(done,w.tasks[0].id,'reopen',1000);
 assert.deepEqual(r.tasks.map(t=>t.state),['open','done','done','done','open']);assert.deepEqual(r.taskOperations.map(o=>o.at),[9000,1000]);assert.equal(r.taskOperations[1].kind,'reopen');assert.equal(apply(r,w.tasks[0].id,'reopen'),null);
});
test('stale outline/timer/workspace preview rejects without mutations, unrelated conversations remain intact',()=>{
 const w=tree(),p=completionPreview(w,w.tasks[0].id);
 for(const mutate of [x=>x.tasks[3].state='done',x=>x.tasks[3].parent=null,x=>x.tasks[1].title='edited',x=>x.timer={taskId:x.tasks[1].id,startedAt:1},x=>x.id='other']) {
  const changed=structuredClone(w);mutate(changed);const original=structuredClone(changed);assert.throws(()=>applyCompletion(core,changed,p,'subtree'),/changed/);assert.deepEqual(changed,original);
 }
 w.drafts=[{id:crypto.randomUUID(),taskId:w.tasks[0].id,replyTo:null,text:'Keep draft'}];assert.deepEqual(applyCompletion(core,w,p,'task').drafts,w.drafts);
 assert.throws(()=>applyCompletion(core,w,p,'task',-1),/timestamp/);
});
test('optional task history validates attribution, exact transitions, scope, IDs and timestamps without inventing old history',()=>{
 const old=tree();assert.deepEqual(validate(old),old);assert.equal(validate(old).taskOperations,undefined);
 const r=apply(old,old.tasks[0].id,'subtree');assert.deepEqual(validate(r),r);
 for(const mutate of [x=>x.taskOperations={},x=>x.taskOperations.push(structuredClone(x.taskOperations[0])),x=>x.taskOperations[0].author='agent',x=>x.taskOperations[0].model='invented',x=>x.taskOperations[0].at=NaN,x=>x.taskOperations[0].changes=[],x=>x.taskOperations[0].changes[0].after='open',x=>x.taskOperations[0].changes[0].taskId='missing',x=>x.taskOperations[0].changes[0].title='',x=>x.taskOperations[0].changes.push(structuredClone(x.taskOperations[0].changes[0])),x=>x.taskOperations[0].scope='task',x=>{x.taskOperations[0].kind='reopen';x.taskOperations[0].changes[0].after='open';}]) {
  const bad=structuredClone(r);mutate(bad);assert.throws(()=>validate(bad),/history/);
 }
});
test('full backup restores saved task titles, order/history/drafts/time and legacy omission exactly',async()=>{
 const w=tree();w.drafts=[{id:crypto.randomUUID(),taskId:w.tasks[0].id,text:'draft',replyTo:null}];w.timer={taskId:w.tasks[1].id,startedAt:6000};
 const r=apply(w,w.tasks[0].id,'subtree',5000);r.tasks[0].title='Renamed later';
 assert.deepEqual(await restore(await backup(r)),r);assert.equal(r.taskOperations[0].changes[0].title,w.tasks[0].title);assert.equal(r.entries[0].end,6000);assert.deepEqual(await restore(await backup(w)),w);
});
test('immutable outgoing replay and settlement retain newer history/edits without duplicate task actions',()=>{
 const w=tree(),first=apply(w,w.tasks[1].id,'task'),device={workspace:first,dirty:true,syncVersion:0,syncBound:false,generation:1,outgoing:null};
 const sent=prepareSync(device),newer=structuredClone(sent);newer.workspace=apply(newer.workspace,w.tasks[1].id,'reopen');newer.workspace.tasks[1].context='newer context';
 assert.equal(sent.outgoing.workspace.taskOperations.length,1);assert.equal(prepareSync(newer).outgoing.operationId,sent.outgoing.operationId);
 const received=settleSync(newer,sent,{version:1,workspace:sent.outgoing.workspace});assert.equal(received.workspace.taskOperations.length,2);assert.equal(received.workspace.tasks[1].context,'newer context');assert.equal(received.dirty,true);
 const next=prepareSync(received),done=settleSync(next,next,{version:2,workspace:next.outgoing.workspace});assert.equal(done.workspace.taskOperations.length,2);assert.equal(done.dirty,false);
});
test('actual WASM completion matches independent ancestry oracle across 400 forests and task modes',()=>{
 let seed=79;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 for(let trial=0;trial<400;trial++) {
  const w=workspace('empty');for(let i=0,n=1+random(40);i<n;i++){const t=newTask('Task '+i,i&&random(3)?w.tasks[random(i)].id:null);t.state=['open','done','blocked'][random(3)];w.tasks.push(t);}
  const target=random(w.tasks.length),byId=new Map(w.tasks.map(t=>[t.id,t]));
  for(const mode of ['task','subtree','reopen']){
   const expected=[];w.tasks.forEach((t,i)=>{let descendant=i===target,cursor=t;while(cursor.parent&&!descendant){cursor=byId.get(cursor.parent);descendant=cursor.id===w.tasks[target].id;}if((i===target||(mode==='subtree'&&descendant))&&(mode==='reopen'?t.state==='done':t.state!=='done'))expected.push(i);});
   assert.deepEqual(completionChanges(core,w,w.tasks[target].id,mode),expected);
  }
 }
});
test('deep completion is iterative and invalid ABI metadata never writes output',()=>{
 const w=workspace('empty');for(let i=0;i<10000;i++)w.tasks.push(newTask('Task '+i,i?w.tasks[i-1].id:null));assert.equal(completionChanges(core,w,w.tasks[0].id,'subtree').length,10000);
 const p=core.allocate(6);try{const rows=new Uint32Array(core.memory.buffer,p,6);rows.set([0,0,0xffffffff,0,55,66]);assert.equal(core.plan_completion(p,2,0,1,p+16)>>>0,0xffffffff);assert.deepEqual([...new Uint32Array(core.memory.buffer,p+16,2)],[55,66]);}finally{core.release(p,6);}
});

test('incremental chain retains completion then reopen history alongside current task states',async()=>{
 const w=tree(),base=await backup(w),done=apply(w,w.tasks[0].id,'subtree'),first=await incrementalBackup([base],done),reopened=apply(done,w.tasks[0].id,'reopen',1000),second=await incrementalBackup([first,base],reopened);
 assert.deepEqual(await restoreBackupChain([second,base,first]),reopened);assert.equal(reopened.taskOperations.length,2);
});
test('the choices still stand while only other things change, and not when a listed step does',()=>{
 const w=workspace('empty'),root=newTask('Invented trip'),step=newTask('Invented passport',root.id),other=newTask('Invented errand');w.tasks.push(root,step,other);
 const seen=completionPreview(w,root.id),after=change=>{const x=structuredClone(w);change(x);return sameChoices(seen,x);};
 assert.equal(after(x=>{x.tasks[2].title='Renamed';x.tasks[1].context='Notes typed meanwhile';x.tasks.push(newTask('From an agent'));}),true);
 for(const change of[x=>x.tasks[1].title='Renamed',x=>x.tasks[1].state='done',x=>x.tasks.push(newTask('Another step',root.id)),x=>x.tasks[1].parent=null,x=>x.tasks.shift(),x=>x.id=crypto.randomUUID()])assert.equal(after(change),false);
});
