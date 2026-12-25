import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,newTask}from'../.test-output/model.mjs';import{movePreview,parentChoices,moveTask}from'../.test-output/task-tree.mjs';import{completionPreview,applyCompletion}from'../.test-output/completion.mjs';import{select}from'../.test-output/core.mjs';import{backup,restore}from'../.test-output/storage.mjs';import{incrementalBackup,restoreBackupChain}from'../.test-output/incremental.mjs';import{prepareSync,settleSync}from'../.test-output/sync.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
function tree(){const w=workspace('empty'),a=newTask('A'),child=newTask('Child',a.id),grand=newTask('Grandchild',child.id),b=newTask('B');w.tasks=[a,child,grand,b];return w;}
test('moving task keeps subtree, identities, order, content, timer and history while changing only parent',()=>{
 let w=tree();const[a,child,grand,b]=w.tasks;w=applyCompletion(core,w,completionPreview(w,b.id),'task',1000);w.timer={taskId:grand.id,startedAt:4000};w.messages=[{id:'message',taskId:child.id,author:'local',model:null,createdAt:3000,text:'Notes',replyTo:null}];w.drafts=[{id:'draft',taskId:child.id,text:'Unsent draft',replyTo:null}];w.tasks[1].dependencies=[b.id];w.unknown={kept:true};const before=structuredClone(w),moved=moveTask(core,w,movePreview(w,child.id),b.id),expected=structuredClone(w);expected.tasks[1].parent=b.id;assert.deepEqual(moved,expected);assert.deepEqual(w,before);assert.equal(moved.tasks[2].parent,child.id);assert.equal(moveTask(core,moved,movePreview(moved,child.id),b.id),null);assert.equal(moveTask(core,moved,movePreview(moved,child.id),null).tasks[1].parent,null);
});
test('Rust parent mask excludes self/all descendants through done or blocked nodes and accepts root/current parent',()=>{
 const w=tree(),[a,child,grand,b]=w.tasks;child.state='done';grand.state='blocked';assert.deepEqual(parentChoices(core,w,a.id),[3]);assert.deepEqual(parentChoices(core,w,child.id),[0,3]);assert.deepEqual(parentChoices(core,w,grand.id),[0,1,3]);for(const parent of[a.id,child.id,grand.id,'missing',42])assert.throws(()=>moveTask(core,w,movePreview(w,a.id),parent),/outside/);assert.equal(moveTask(core,w,movePreview(w,a.id),null),null);assert.equal(moveTask(core,w,movePreview(w,child.id),a.id),null);assert.equal(moveTask(core,w,movePreview(w,a.id),b.id).tasks[0].parent,b.id);
});
test('stale workspace/expected parent/topology rejects, unrelated notes or timer changes are retained',()=>{
 const w=tree(),[a,child,,b]=w.tasks,p=movePreview(w,child.id);
 for(const mutate of[x=>x.id='other',x=>x.tasks[1].parent=null,x=>x.tasks.push(newTask('New task'))]){const changed=structuredClone(w);mutate(changed);const before=structuredClone(changed);assert.throws(()=>moveTask(core,changed,p,b.id),/changed/);assert.deepEqual(changed,before);}
 w.tasks[0].context='Unrelated saved note';w.timer={taskId:a.id,startedAt:9000};const moved=moveTask(core,w,p,b.id);assert.equal(moved.tasks[0].context,w.tasks[0].context);assert.deepEqual(moved.timer,w.timer);
 const bad={...p,expectedParent:'different'};assert.throws(()=>moveTask(core,w,bad,b.id),/moved/);
});
test('reparenting changes actual Rust leaf eligibility without changing ranking/dependency policy',()=>{
 const w=tree(),[a,child,grand,b]=w.tasks;grand.state='done';b.state='blocked';a.priority=1;child.priority=3;assert.equal(select(core,w,0,1000),null);const rootGrand=moveTask(core,w,movePreview(w,grand.id),null);assert.equal(select(core,rootGrand,0,1000).id,child.id);const rootChild=moveTask(core,w,movePreview(w,child.id),null);assert.equal(select(core,rootChild,0,1000).id,a.id);
});
test('full/incremental backups and immutable outbox settlement preserve moves and newer local content',async()=>{
 const w=tree(),child=w.tasks[1],b=w.tasks[3],base=await backup(w),moved=moveTask(core,w,movePreview(w,child.id),b.id),delta=await incrementalBackup([base],moved);assert.deepEqual(await restore(await backup(moved)),moved);assert.deepEqual(await restoreBackupChain([delta,base]),moved);
 const sent=prepareSync({workspace:w,dirty:true,syncVersion:0,syncBound:false,generation:1,outgoing:null}),current=structuredClone(sent);current.workspace=moved;current.workspace.tasks[1].context='Later note';const ack=settleSync(current,sent,{version:1,workspace:sent.outgoing.workspace});assert.equal(ack.workspace.tasks[1].parent,b.id);assert.equal(ack.workspace.tasks[1].context,'Later note');assert.equal(ack.dirty,true);assert.equal(sent.outgoing.workspace.tasks[1].parent,w.tasks[0].id);
});
test('WASM allowed parents match independent ancestor oracle for 400 forests',()=>{
 let seed=93;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 for(let trial=0;trial<400;trial++){const w=workspace('empty');for(let i=0,n=1+random(50);i<n;i++){const t=newTask('Task '+i,i&&random(3)?w.tasks[random(i)].id:null);t.state=['open','done','blocked'][random(3)];w.tasks.push(t);}const target=random(w.tasks.length),byId=new Map(w.tasks.map(t=>[t.id,t])),expected=[];w.tasks.forEach((t,i)=>{let cursor=t;while(cursor.id!==w.tasks[target].id&&cursor.parent)cursor=byId.get(cursor.parent);if(cursor.id!==w.tasks[target].id)expected.push(i);});assert.deepEqual(parentChoices(core,w,w.tasks[target].id),expected);}
});
test('10k-depth moves are iterative; malformed ABI does not write output',()=>{
 const w=workspace('empty');for(let i=0;i<10000;i++)w.tasks.push(newTask('T'+i,i?w.tasks[i-1].id:null));assert.equal(parentChoices(core,w,w.tasks[0].id).length,0);assert.equal(parentChoices(core,w,w.tasks[9999].id).length,9999);assert.equal(moveTask(core,w,movePreview(w,w.tasks[9999].id),null).tasks[9999].parent,null);
 const p=core.allocate(6);try{const rows=new Uint32Array(core.memory.buffer,p,6);rows.set([0,0,0xffffffff,0,55,66]);assert.equal(core.plan_parents(p,2,0,p+16)>>>0,0xffffffff);assert.deepEqual([...new Uint32Array(core.memory.buffer,p+16,2)],[55,66]);}finally{core.release(p,6);}
});
