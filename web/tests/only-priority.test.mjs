import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export * from './src/quick-first.ts';export{defaultStrategy,updateStrategy,validateStrategy}from'./src/strategy.ts';export{newTask,workspace,declareFeatures,validate}from'./src/model.ts';export{DENY_RETURN_MS}from'./src/deny-checks.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,NOW=new Date(2026,10,18,10).getTime(),MIN=60000,H=3600000;
const task=(id,priority='1',extra={})=>({...m.newTask('Invented '+id),id,priority,...extra});
const space=(tasks,messages=[])=>{const w=m.workspace('empty');w.tasks=tasks;w.messages=messages;w.priorityPolicy='decimal-v1';m.declareFeatures(w);return m.validate(w);};
const quiet={replies:[],marks:[],seen:{base:-Infinity,tasks:new Map()}},next=(w,talk=quiet,quick=m.quickNow(NOW))=>m.nextCandidates(core,w,[],NOW,0,quick,new Set(),0,talk,null,false,null),ids=(...a)=>next(...a).map(c=>c.task.id);
const mine=(taskId,extra={})=>({id:'q-'+taskId,taskId,author:'local',model:null,createdAt:NOW-10*MIN,text:'Invented question?',replyTo:null,to:'agent:claude',...extra});
const post=(taskId,extra={})=>({id:'a-'+taskId,taskId,author:'agent:claude',model:'invented',createdAt:NOW-5*MIN,text:'Invented answer.',replyTo:'q-'+taskId,...extra});

test('Quick wins first is off for everybody, whatever the old setting was, and a short task keeps its Priority',()=>{
 for(const minutes of [undefined,0,2,15]){
  if(minutes!==undefined)m.updateStrategy({...m.defaultStrategy(),quickWinMinutes:minutes});
  assert.equal(m.quickFirstUntil(NOW),0);assert.equal(m.quickNow(NOW),0);assert.deepEqual(ids(space([task('big','9',{estimate:600}),task('tiny','1',{estimate:1})])),['big','tiny'],String(minutes));
 }
});
test('switched on, quick wins come first and say so, after what tops the list for being out of time; an hour later it is off by itself',()=>{
 m.updateStrategy({...m.defaultStrategy(),quickWinMinutes:5});m.chooseRun({kind:'minutes',n:60},NOW);m.setQuickFirst(true,NOW);
 const w=space([task('late','1',{hardDeadline:NOW-H,estimate:30}),task('big','9'),task('tiny','1',{estimate:4}),task('six','1',{estimate:6})]),list=next(w);
 assert.deepEqual(list.map(c=>c.task.id),['late','tiny','big','six']);assert.equal(m.nextReasonText(list[1],NOW,'en-GB'),'Quick win, about 4 min of work');assert.match(m.priorityWhy(list[1]),/before higher Priorities while Quick wins first is on$/);
 assert.equal(m.quickFirstUntil(NOW),NOW+H);assert.equal(m.quickNow(NOW+H-1),6,'under 6 is up to 5');assert.equal(m.quickNow(NOW+H),0,'an hour later');assert.equal(m.quickNow(NOW-2*H),0,'a clock put back does not keep it on');
 m.setQuickFirst(false,NOW);assert.equal(m.quickNow(NOW),0);assert.deepEqual(ids(w),['late','big','tiny','six']);
});
test('a length saved as Off, when it was the switch too, reads as the default, 3 minutes',()=>{
 m.updateStrategy({...m.defaultStrategy(),quickWinMinutes:0});assert.equal(m.quickLength(),3);m.setQuickFirst(true,NOW);assert.equal(m.quickNow(NOW),4);m.setQuickFirst(false,NOW);
});
// However an answer reaches the task, it stays behind a higher Priority without "!", and comes before it with, for 30 minutes.
const ARRIVALS={
 'an agent’s post in the workspace':[mine('low'),post('low')],
 'a post that names the message it answers':[mine('low'),post('low',{replyTo:null,answers:['q-low']})],
 'a post that names none':[mine('low'),post('low',{replyTo:null})],
 'one that needs him':[mine('low'),post('low',{needsYou:true})],
 'a question back':[mine('low'),post('low',{text:'Question: Which invented colour?\nDefault: Blue'})],
 'a question with no message of his':[post('low',{replyTo:null,text:'Question: Which invented colour?\nDefault: Blue'})],
 'one moved here from another task':[mine('low'),post('low',{movedFrom:{taskId:'other',at:NOW-MIN,by:'agent:claude'}})],
 'one that says his Deny is wrong':[mine('low',{text:'Deny: this invented thing happened'}),post('low',{text:'Invented: it did happen.'})],
};
for(const[what,messages]of Object.entries(ARRIVALS))test(`${what} comes before a higher Priority only where he set "!"`,()=>{
 const w=space([task('high','9'),task('low','1'),task('other','2')],messages);assert.ok(next(w).some(c=>c.task.id==='low'&&c.answered),'it is an answer');
 assert.deepEqual(ids(w),['high','other','low']);
 const live=at=>({...quiet,live:new Map([['low',at]])});assert.deepEqual(ids(w,live(NOW-29*MIN)),['low','high','other'],'"!" set');
 assert.deepEqual(ids(w,live(NOW-30*MIN)),['high','other','low'],'half an hour on');assert.deepEqual(ids(w,{...quiet,live:new Map([['other',NOW]])}),['high','other','low'],'"!" on another task');
});
test('a reply the agent’s connection brings does the same',()=>{
 const w=space([task('high','9'),task('low','1')],[mine('low')]),talk={...quiet,replies:[{...post('low'),own:false,author:'Claude'}]};
 assert.deepEqual(ids(w,talk),['high','low']);assert.deepEqual(ids(w,{...talk,live:new Map([['low',NOW]])}),['low','high']);
});
test('a message sent with "!" from another device does not bring its answer first here, nor one of his the agent has not answered',()=>{
 assert.deepEqual(ids(space([task('high','9'),task('low','1')],[mine('low',{live:true}),post('low')])),['high','low']);
 assert.deepEqual(ids(space([task('high','9'),task('low','1')],[mine('low',{createdAt:NOW-2*H,live:true})])),['high']);
});
test('nor does anything else: a review day, a Deny nobody checked, an agent’s question, a date to aim for, a repeat, a promise',()=>{
 const w=space([task('high','900'),task('review','1',{nextReviewAt:NOW-H}),task('deny','1'),task('ask','1',{agentAsk:{id:'k',default:'Blue',order:0,estimateMinutes:1,remainingMinutes:1,reversible:true,blocking:true},estimate:1}),task('aim','1',{softTarget:NOW-H}),task('late','1',{due:NOW-H}),task('promise','1',{promisedTo:'Sam'}),task('top','2000')],[mine('deny',{text:'Deny: this invented thing happened',createdAt:NOW-m.DENY_RETURN_MS-MIN})]);
 const list=next(w),value=c=>m.priorityFactors(w,c.task.id,NOW).priority;assert.deepEqual(list.map(c=>c.task.id).sort(),['aim','ask','deny','high','late','promise','review','top']);
 assert.ok(list.every((c,i)=>!i||value(list[i-1])>=value(c)),JSON.stringify(list.map(c=>[c.task.id,value(c)])));
});
test('an agent slow to answer brings its task only before the same or a lower Priority',()=>{
 const w=space([task('high','9'),task('low','1'),task('same','2'),task('under','1')],[mine('same',{createdAt:NOW-H})]),waits=m.nextWaits(core,w,[],NOW,0,new Set(),0,quiet,null,null);
 assert.deepEqual(m.nextReady(next(w),['same'],waits,w,{focus:()=>true,here:null,place:false,first:new Set(),now:NOW}).tasks.map(t=>t.id),['high','same','low','under']);
});
