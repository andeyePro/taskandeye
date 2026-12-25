import{test}from'node:test';
import assert from'node:assert/strict';
import{build}from'esbuild';
import{readFile}from'node:fs/promises';
const define={TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))};
const load=async path=>{const compiled=await build({entryPoints:[new URL(path,import.meta.url).pathname],define,bundle:true,write:false,format:'esm',platform:'node',target:'node22'});return import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));};
const{bulkAssign,bulkCompletion,bulkDeadline,bulkDelete,bulkMove,bulkEstimate,bulkMoveTo,bulkPriority,bulkTags}=await load('../src/bulk-edit.ts');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const{workspace,newTask,declareFeatures,validate}=await load('../src/model.ts');
const{History,applyStep,recordStep,takeStep}=await load('../src/undo-history.ts');
const tree=()=>{const w=workspace('Invented');w.tasks=[['bag',null],['socks',null],['shirts',null],['kit',null],['charger','kit'],['cable','charger']].map(([id,parent])=>({...newTask(id,parent),id}));return w;};
const under=(w,parent)=>w.tasks.filter(t=>t.parent===parent).map(t=>t.id);
test('Move to puts the selected branches under the place in their outline order, whatever order they were selected in',()=>{
 for(const ids of[['charger','socks','shirts'],['shirts','charger','socks'],['socks','shirts','charger']]){
  const w=tree(),{workspace:moved,changed}=bulkMove(w,ids,'bag');
  assert.equal(changed,3);assert.deepEqual(under(moved,'bag'),['socks','shirts','charger'],ids.join());assert.deepEqual(under(moved,'charger'),['cable']);
 }
 const w=tree(),{workspace:top}=bulkMove(bulkMove(w,['cable','socks'],'bag').workspace,['cable','socks'],null);
 assert.deepEqual(under(top,null),['bag','shirts','kit','socks','cable']);
});
test('Dropping before or after a row puts the selected branches beside it in their outline order, a branch selected with its parent once',()=>{
 const before=(ids,sibling)=>bulkMoveTo(tree(),ids,{kind:'before',sibling}),after=(ids,sibling)=>bulkMoveTo(tree(),ids,{kind:'after',sibling});
 assert.deepEqual(under(before(['shirts','socks'],'bag').workspace,null),['socks','shirts','bag','kit']);
 assert.deepEqual(under(after(['bag','socks'],'kit').workspace,null),['shirts','kit','bag','socks']);
 const inside=before(['shirts','socks'],'cable').workspace;assert.deepEqual(under(inside,'charger'),['socks','shirts','cable']);
 const {workspace:nested,changed}=after(['charger','kit','cable'],'bag');
 assert.equal(changed,1);assert.deepEqual(under(nested,null),['bag','kit','socks','shirts']);assert.deepEqual(under(nested,'kit'),['charger']);assert.deepEqual(under(nested,'charger'),['cable']);
 assert.deepEqual(under(bulkMoveTo(tree(),['socks','bag'],{kind:'parent',parent:'kit'}).workspace,'kit'),['charger','bag','socks']);
});
test('A drop into, under or beside a selected branch is refused for the whole selection',()=>{
 const w=tree(),snapshot=JSON.stringify(w);
 for(const [ids,to] of[[['kit','socks'],{kind:'before',sibling:'charger'}],[['kit','socks'],{kind:'after',sibling:'cable'}],[['socks','shirts'],{kind:'before',sibling:'socks'}],[['socks','kit'],{kind:'parent',parent:'cable'}],[['kit','socks'],{kind:'parent',parent:'kit'}],[['socks'],{kind:'after',sibling:'gone'}]])
  assert.throws(()=>bulkMoveTo(w,ids,to),/outside the selected tasks/,JSON.stringify([ids,to]));
 assert.equal(JSON.stringify(w),snapshot);
});
test('A drop that leaves every branch where it was is no change, and a partial one counts only the branches that moved',()=>{
 const w=tree();
 for(const [ids,to] of[[['bag','socks'],{kind:'before',sibling:'shirts'}],[['socks','shirts'],{kind:'after',sibling:'bag'}],[['charger'],{kind:'parent',parent:'kit'}],[['kit','charger'],{kind:'after',sibling:'shirts'}]]){
  const r=bulkMoveTo(w,ids,to);assert.equal(r.changed,0,JSON.stringify([ids,to]));assert.equal(r.workspace,w);
 }
 const partial=bulkMoveTo(w,['socks','kit'],{kind:'before',sibling:'shirts'});
 assert.equal(partial.changed,1);assert.deepEqual(under(partial.workspace,null),['bag','socks','kit','shirts']);
});
test('Complete goes deepest first and skips a task with an open step left out; Reopen, Delete, tags and Importance count what changed',()=>{
 const w=tree(),state=(x,id)=>x.tasks.find(t=>t.id===id).state;
 const all=bulkCompletion(core,w,['kit','cable','charger','socks'],false,5);
 assert.deepEqual([all.changed,all.skipped,all.workspace.taskOperations.length,state(all.workspace,'kit')],[4,0,4,'done']);
 assert.deepEqual([bulkCompletion(core,w,['kit','socks'],false,5).changed,bulkCompletion(core,w,['kit','socks'],false,5).skipped],[1,1]);
 assert.equal(bulkCompletion(core,all.workspace,['kit','socks'],true,6).changed,2);
 const gone=bulkDelete(w,['kit','cable','socks']);assert.deepEqual([gone.changed,gone.workspace.tasks.map(t=>t.id)],[2,['bag','shirts']]);
 const tagged=bulkTags(w,['bag','kit'],'Invented',true);assert.deepEqual([tagged.changed,tagged.workspace.tasks[0].tags],[2,['Invented']]);
 assert.deepEqual(bulkTags(tagged.workspace,['bag','socks'],'Invented',false).workspace.tasks[0].tags,undefined);
 assert.throws(()=>bulkTags(w,['bag'],'x'.repeat(65),true));
 assert.deepEqual([bulkPriority(w,['bag','kit'],1).changed,bulkPriority(w,['bag'],2).workspace===w],[2,true]);
});
test('Deadline moves a fixed deadline, which stays fixed, and removing it clears both',()=>{
 const w=tree();w.tasks[0].hardDeadline=5000;w.version=2;w.requiredFeatures=['basic-date-continuity-v1'];
 const moved=bulkDeadline(w,['bag','socks'],9000).workspace;assert.deepEqual([moved.tasks[0].hardDeadline,moved.tasks[0].due,moved.tasks[1].due],[9000,null,9000]);
 const none=bulkDeadline(moved,['bag','socks'],null).workspace;assert.deepEqual([none.tasks[0].hardDeadline,none.tasks[0].due,none.tasks[1].due],[undefined,null,null]);
});
test('a bulk edit checks the workspace as one edit, however many tasks are selected',()=>{
 const w=workspace('Invented');w.tasks=Array.from({length:2000},(_,i)=>({...newTask('Task '+i),id:'t'+i}));
 const ids=w.tasks.slice(0,200).map(t=>t.id),one=ids.slice(0,1),time=f=>{const start=performance.now();f();return performance.now()-start;};
 for(const edit of[x=>bulkTags(w,x,'Invented',true),x=>bulkPriority(w,x,1),x=>bulkDelete(w,x),x=>bulkMove(w,x,'t1999')]){edit(one);const single=Math.max(time(()=>edit(one)),20),many=time(()=>edit(ids));assert.ok(many<single*40,`${many} ms for 200, ${single} ms for one`);}
});
// As app/bulk-select.ts records one, on tasks that repeat too.
const recorded=(before,after)=>recordStep(before,after,'changed',before.tasks[0].id,undefined,true);
test('Undo of every kind of bulk edit takes back only what it changed, and leaves what has changed since',()=>{
 const ids=['bag','socks','shirts'],start=()=>{const w=tree();w.priorityPolicy='decimal-v1';w.tasks.forEach((t,i)=>{t.priority=String(i+1);t.due=1e12+i;});w.tasks[1].tags=['invented'];declareFeatures(w);return validate(w);};
 const values=w=>ids.map(id=>{const t=w.tasks.find(t=>t.id===id);return[t.state,t.priority,t.due,t.hardDeadline,t.estimate,t.tags,t.parent];});
 for(const[name,edit]of Object.entries({complete:w=>bulkCompletion(core,w,ids,false,1e12),importance:w=>bulkPriority(w,ids,'9'),assign:w=>bulkAssign(w,ids,'agent:claude'),deadline:w=>bulkDeadline(w,ids,2e12),'no deadline':w=>bulkDeadline(w,ids,null),estimate:w=>bulkEstimate(w,ids,45),tag:w=>bulkTags(w,ids,'new',true),move:w=>bulkMove(w,ids,'kit')})){
  const before=start(),{workspace:after,changed}=edit(before),step=recorded(before,after);assert.equal(changed,3,name);assert.equal(step.blocked,undefined,name);
  // An agent adds a task, and the notes of a changed task and another task's title are typed.
  const later=structuredClone(after);later.tasks.push({...newTask('From an agent'),id:'agent',priority:'1'});later.tasks.find(t=>t.id==='socks').context='Typed since';later.tasks.find(t=>t.id==='cable').title='Renamed since';
  const out=applyStep(validate(later),step,'undo',1e12);
  assert.deepEqual(values(out.workspace),values(before),name);assert.deepEqual(out.skipped,[],name);
  assert.deepEqual(['agent','socks','cable'].map(id=>{const t=out.workspace.tasks.find(t=>t.id===id);return[t.title,t.context];}),[['From an agent',''],['socks','Typed since'],['Renamed since','']],name);
  // One of them changed the same way since stays, and is named.
  if(name==='importance'){later.tasks.find(t=>t.id==='socks').priority='4';const kept=applyStep(validate(later),step,'undo',1e12);assert.deepEqual([kept.workspace.tasks.find(t=>t.id==='socks').priority,kept.workspace.tasks.find(t=>t.id==='bag').priority,kept.skipped],['4','1',['socks']]);}
 }
});
test('a bulk edit of repeating tasks can be undone, the next occurrence going with it',()=>{
 const w=tree();for(const id of['socks','shirts'])Object.assign(w.tasks.find(t=>t.id===id),{due:Date.UTC(2030,0,1,9),repeat:{rule:{every:1,unit:'day',time:'09:00',timeZone:'UTC',starts:'2030-01-01'},series:crypto.randomUUID(),index:1,at:Date.UTC(2030,0,1,9)}});
 declareFeatures(w);const before=validate(w);
 for(const after of[bulkDeadline(before,['socks','shirts'],2e12).workspace,bulkCompletion(core,before,['socks','shirts'],false,1e12).workspace]){
  const step=recorded(before,after);assert.equal(step.blocked,undefined);const out=applyStep(after,step,'undo',1e12);
  assert.deepEqual(out.workspace.tasks.map(t=>[t.id,t.state,t.due]),before.tasks.map(t=>[t.id,t.state,t.due]));assert.deepEqual(out.skipped,[]);
 }
});
test('completing a task whose timer runs is still marked, so the bar offers its older Undo',()=>{
 const before=tree();before.timer={taskId:'socks',startedAt:1e12};
 assert.match(recorded(before,bulkCompletion(core,before,['bag','socks'],false,1e12+60000).workspace).blocked,/more than undo/);
});
test('a notice’s Undo takes its own step though typing was recorded after it, and the newest once its own has gone',async()=>{
 const before=tree(),h=new History(),a=recorded(before,bulkEstimate(before,['bag','socks'],45).workspace),typed=structuredClone(before);typed.tasks[0].context='Typed';
 const b=recordStep(before,typed,'edited','bag');h.record(a);h.record(b);
 const tried=[],take=only=>takeStep(h,'undo',async step=>{tried.push(step);return{workspace:null,applied:1,skipped:[]};},only);
 await take(a);assert.equal(h.next('undo'),b,'the typing stays');await take(a);assert.deepEqual(tried,[a,b]);
});
