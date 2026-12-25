import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export{readinessDetails}from'./src/readiness.ts';export{focusLeft}from'./src/focus-left.ts';export{newTask,workspace,declareFeatures}from'./src/model.ts';export{analyze}from'./src/core.ts';export{setMessageDraft,submitMessageDraft}from'./src/conversation.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,NOW=new Date(2026,10,18,10).getTime();
const task=(id,priority='1',extra={})=>({...m.newTask('Invented '+id),id,priority,...extra}),talk={replies:[],marks:[]};
const space=(...tasks)=>{const w=m.workspace('empty');w.tasks=tasks;w.priorityPolicy='decimal-v1';m.declareFeatures(w);return w;};
const offered=(w,drafts=[])=>m.nextCandidates(core,w,drafts,NOW,0,2,new Set(),0,talk,null,false,null).map(c=>c.task.id),waits=(w,drafts=[])=>m.nextWaits(core,w,drafts,NOW,0,new Set(),0,talk,null,null);
const BLOCKED={state:'blocked'};
test('the most important task marked Blocked is passed over for a free one, whatever its deadline, estimate or draft',()=>{
 for(const extra of [{},{hardDeadline:NOW-3600000},{estimate:1},{due:NOW+3600000}]){const w=space(task('stuck','99',{...BLOCKED,...extra}),task('free'));assert.deepEqual(offered(w),['free']);assert.deepEqual(offered(w,['stuck']),['free'],'nor with a draft there');assert.equal(waits(w).get('stuck'),'blocked');}
 const w=space(task('stuck','99',BLOCKED),task('free'));w.tasks[0].state='open';assert.deepEqual(offered(w),['stuck','free'],'unblocked, it is back');
});
test('with only a Blocked task left Next offers nothing, says why, and the task is never called next',()=>{
 const w=space(task('stuck','99',BLOCKED));assert.deepEqual(offered(w),[]);
 assert.equal(m.emptyNextMessage(w,waits(w)),'Nothing is ready for Next. Your open tasks are marked Blocked; unblock one when you can carry on.');
 const view=m.readinessDetails(w,'stuck',m.analyze(core,w,0,NOW).blockers,0,-1,'','blocked');assert.equal(view.summary,'Next does not offer this task');assert.deepEqual(view.notices,['Next leaves it out because it is marked Blocked. Unblock it when you can continue.']);
 assert.equal(m.focusLeft(w,{ids:new Set(['stuck']),waits:waits(w),tired:new Set(),conversation:talk,now:NOW})[0].why,'marked Blocked');
});
test('a free step under a Blocked task is offered, as under one that waits for another task; a Blocked step is not',()=>{
 const w=space(task('stuck','9',BLOCKED),task('free','1',{parent:'stuck'}),task('also','1',{parent:'stuck',...BLOCKED}));assert.deepEqual(offered(w),['free']);assert.equal(waits(w).get('stuck'),'steps');
});
test('an unanswered agent does not bring a Blocked task back, and Won’t fit leaves its work out',()=>{
 const at=NOW+10*3600000,w=space(task('stuck','1',{...BLOCKED,due:at,estimate:600}),task('free','2',{due:at,estimate:300})),none={focus:()=>true,here:null,place:false,now:NOW};
 assert.deepEqual(m.nextReady(m.nextCandidates(core,w,[],NOW,0,2,new Set(),0,talk,null,false,null),['stuck'],waits(w),w,none).tasks.map(t=>t.id),['free']);
 assert.equal(m.nextOverload(w,NOW),null);w.tasks[0].state='open';assert.deepEqual(m.nextOverload(structuredClone(w),NOW).miss.map(t=>t.id),['stuck']);
});
