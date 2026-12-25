import{test}from'node:test';import assert from'node:assert/strict';import{OutlineView}from'../.test-output/outline-view.mjs';
const t=(id,parent=null,state='open')=>({id,parent,state});
const tasks=[t('root'),t('b','root','done'),t('leaf','b'),t('a','root','done'),t('other'),t('closed','other','done')],all=new Set(tasks.map(t=>t.id));
test('native collapsed roots, one-level disclosure and selected ancestry preserve sibling order',()=>{
 const view=new OutlineView();assert.deepEqual(view.project(tasks,all,false).map(r=>r.id),['root','other']);view.toggle('root',true);assert.deepEqual(view.project(tasks,all,false).map(r=>r.id),['root','b','a','other']);view.reveal(tasks,'leaf');assert.deepEqual(view.project(tasks,all,false).map(r=>[r.id,r.depth]),[['root',0],['b',1],['leaf',2],['a',1],['other',0]]);view.toggle('root',false);assert.equal(view.project(tasks,all,false).length,2);view.toggle('root',true);assert.equal(view.project(tasks,all,false)[2].id,'leaf');
});
test('search force-reveals included paths while explicit collapse overrides it; clear search retains disclosure state',()=>{
 const view=new OutlineView(),included=new Set(['root','b','leaf']);assert.deepEqual(view.project(tasks,included,true).map(r=>r.id),['root','b','leaf']);view.toggle('b',false);assert.deepEqual(view.project(tasks,included,true).map(r=>r.id),['root','b']);assert.deepEqual(view.project(tasks,all,false).map(r=>r.id),['root','other']);view.all(tasks,true);assert.equal(view.project(tasks,all,false).length,6);view.all(tasks,false);assert.deepEqual(view.project(tasks,all,true).map(r=>r.id),['root','other']);view.reveal(tasks,'leaf');assert.deepEqual(view.project(tasks,all,true).map(r=>r.id),['root','b','leaf','a','other']);
});
test('disclosure exists only for included children but unfinished indicator uses complete descendants, including abandoned',()=>{
 const view=new OutlineView(),rows=view.project(tasks,new Set(['root','a','other','closed']),true);assert.equal(rows[0].unfinished,true);assert.equal(rows[0].hasChildren,true);assert.equal(rows[2].unfinished,false);assert.equal(rows[1].hasChildren,false);assert.equal(view.project(tasks,new Set(['root']),true)[0].hasChildren,false);assert.equal(view.project([t('root'),t('abandoned','root','dropped')],new Set(['root']),false)[0].unfinished,true);
});
test('large deep outlines are iterative, complete, immutable and independently scoped',()=>{
 const deep=Array.from({length:20000},(_,i)=>t(String(i),i?String(i-1):null)),before=JSON.stringify(deep),view=new OutlineView(),ids=new Set(deep.map(t=>t.id));view.reveal(deep,'19999');const rows=view.project(deep,ids,false);assert.equal(rows.length,20000);assert.equal(rows.at(-1).depth,19999);assert.equal(rows.at(-2).unfinished,true);assert.equal(JSON.stringify(deep),before);assert.equal(new OutlineView().project(deep,ids,false).length,1);
});
test('what a person folded is kept as the ids left open and shut, and comes back for the tasks still there',()=>{
 const view=new OutlineView();view.toggle('root',true);view.toggle('b',true);view.toggle('b',false);view.toggle('gone',true);
 const saved=JSON.parse(JSON.stringify(view.snapshot()));assert.deepEqual(saved,{open:['root','gone'],shut:['b']});
 const again=new OutlineView();again.restore(saved,tasks);
 assert.equal(again.isOpen('root'),true);assert.equal(again.isOpen('b'),false);assert.equal(again.isOpen('gone'),false,'a task no longer there is let go');
 assert.deepEqual(again.project(tasks,all,false).map(r=>r.id),view.project(tasks,all,false).map(r=>r.id));
 assert.deepEqual(again.snapshot(),{open:['root'],shut:['b']});
});
test('Expand all and Collapse all on a task are kept as the fold they made; a damaged record starts closed',()=>{
 const view=new OutlineView();view.all(tasks,true);assert.deepEqual(view.snapshot().open.sort(),[...all].sort());assert.deepEqual(view.snapshot().shut,[]);
 view.all(tasks,false);assert.deepEqual(view.snapshot().open,[]);assert.deepEqual(view.snapshot().shut.sort(),[...all].sort());
 for(const bad of [null,undefined,'x',7,[],{open:'root',shut:{}},{open:[1,null],shut:[{}]}]){const v=new OutlineView();v.restore(bad,tasks);assert.deepEqual(v.snapshot(),{open:[],shut:[]});}
});
