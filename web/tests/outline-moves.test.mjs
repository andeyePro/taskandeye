import{test}from'node:test';
import assert from'node:assert/strict';
import{performance}from'node:perf_hooks';
import{workspace,newTask}from'../.test-output/model.mjs';
import{applyOutlineMove,applyOutlinePriority,outlineMoveParents,previewOutlineMove}from'../.test-output/outline-moves.mjs';
import{backup,restore}from'../.test-output/storage.mjs';
function tree(){const w=workspace('empty'),a=newTask('A'),b=newTask('B'),c=newTask('C',a.id),d=newTask('D',c.id),e=newTask('E');w.tasks=[a,c,d,b,e];return w;}
const ids=w=>w.tasks.map(t=>t.title);
test('before, after, append and top level preserve all unrelated fields and descendant order',()=>{
 const w=tree(),[a,c,d,b,e]=w.tasks;w.tasks[1].context='e\u0301\r\nraw';w.tasks[1].state='dropped';w.timer={taskId:d.id,startedAt:1};w.messages=[{id:'held',taskId:c.id,author:'local',model:null,createdAt:1,text:'raw\r\nmessage',replyTo:null}];w.drafts=[{id:'held-draft',taskId:c.id,text:'working',replyTo:null}];w.unknown={kept:true};const original=structuredClone(w);
 let next=applyOutlineMove(w,previewOutlineMove(w,c.id),{kind:'parent',parent:b.id});assert.equal(next.tasks.find(t=>t.id===c.id).parent,b.id);assert.deepEqual(next.tasks.filter(t=>t.id!==c.id),w.tasks.filter(t=>t.id!==c.id));assert.deepEqual({...next,tasks:[]},{...w,tasks:[]});assert.deepEqual(w,original);
 next=applyOutlineMove(next,previewOutlineMove(next,c.id),{kind:'parent',parent:null});assert.equal(next.tasks.find(t=>t.id===c.id).parent,null);
 const before=applyOutlineMove(w,previewOutlineMove(w,e.id),{kind:'before',sibling:b.id});assert.deepEqual(ids(before),['A','C','D','E','B']);
 const after=applyOutlineMove(w,previewOutlineMove(w,a.id),{kind:'after',sibling:b.id});assert.deepEqual(ids(after),['C','D','B','A','E']);assert.equal(after.tasks.find(t=>t.id===c.id).parent,a.id);
 assert.equal(applyOutlineMove(w,previewOutlineMove(w,a.id),{kind:'before',sibling:a.id}),null);
});
test('native eligible parents include completed, blocked and abandoned nodes; self/descendants never qualify',()=>{
 const w=tree(),[a,c,d,b,e]=w.tasks;c.state='done';d.state='dropped';b.state='blocked';e.state='dropped';assert.deepEqual([...outlineMoveParents(w,a.id)],[b.id,e.id]);
 for(const parent of[a.id,c.id,d.id,'missing'])assert.throws(()=>applyOutlineMove(w,previewOutlineMove(w,a.id),{kind:'parent',parent}),/outside/);
 for(const sibling of[c.id,d.id])assert.throws(()=>applyOutlineMove(w,previewOutlineMove(w,a.id),{kind:'before',sibling}),/outside/);
 assert.equal(applyOutlineMove(w,previewOutlineMove(w,c.id),{kind:'parent',parent:e.id}).tasks.find(t=>t.id===c.id).parent,e.id);
});
test('frozen graph rejects reorder, changed parents, addition, deletion and workspace replacement; unrelated saved text survives',()=>{
 const w=tree(),preview=previewOutlineMove(w,w.tasks[1].id),to={kind:'parent',parent:w.tasks[3].id};
 for(const mutate of[x=>x.tasks.reverse(),x=>x.tasks[2].parent=null,x=>x.tasks.push(newTask('New')),x=>x.tasks.pop(),x=>x.id='different']){const changed=structuredClone(w);mutate(changed);const saved=structuredClone(changed);assert.throws(()=>applyOutlineMove(changed,preview,to),/changed/);assert.deepEqual(changed,saved);}
 w.tasks[0].context='Later unrelated note';assert.equal(applyOutlineMove(w,preview,to).tasks[0].context,w.tasks[0].context);
 assert.throws(()=>applyOutlineMove(w,preview,{kind:'before',sibling:'missing'}),/destination/);
});
test('backup/restore preserves actual reordered workspace, raw notes, source fields and hierarchy',async()=>{
 const w=tree();w.tasks[1].context='e\u0301\r\nraw';const next=applyOutlineMove(w,previewOutlineMove(w,w.tasks[3].id),{kind:'before',sibling:w.tasks[0].id});assert.deepEqual(await restore(await backup(next)),next);
});
test('10000-deep planning and application remain iterative and bounded',()=>{
 const w=workspace('empty');for(let i=0;i<10000;i++)w.tasks.push(newTask('T'+i,i?w.tasks[i-1].id:null));
 const start=performance.now();assert.equal(outlineMoveParents(w,w.tasks[0].id).size,0);assert.equal(outlineMoveParents(w,w.tasks.at(-1).id).size,9999);const next=applyOutlineMove(w,previewOutlineMove(w,w.tasks.at(-1).id),{kind:'parent',parent:null});assert.equal(next.tasks.find(t=>t.id===w.tasks.at(-1).id).parent,null);assert.ok(performance.now()-start<3000);
});
test('parent eligibility matches independent ancestor oracle across invented forests',()=>{
 let seed=41;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 for(let trial=0;trial<150;trial++){const w=workspace('empty');for(let i=0;i<35;i++)w.tasks.push(newTask('T'+i,i&&random(3)?w.tasks[random(i)].id:null));const target=w.tasks[random(w.tasks.length)].id,byId=new Map(w.tasks.map(t=>[t.id,t]));const allowed=w.tasks.filter(t=>{let cursor=t;while(cursor&&cursor.id!==target)cursor=byId.get(cursor.parent);return !cursor;}).map(t=>t.id);assert.deepEqual([...outlineMoveParents(w,target)],allowed);}
});
