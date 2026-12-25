process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask}from'../.test-output/model.mjs';
import{DAILY_QUESTIONS,STILL_DOING_KEY,emptyRecord,loadRecord,localDay,markAsked,nextQuestion,observe,ownTouches,saveRecord,snooze,untouchedTasks}from'../.test-output/still-doing.mjs';
import{defaultStrategy,validateStrategy}from'../.test-output/strategy.mjs';
const DAY=86400000,T0=Date.UTC(2026,9,31,10),later=T0+61*DAY;
// Work (a context) > Garden project > two steps, and a lone top-level task.
function outline(){
 const w=workspace('empty'),work=newTask('Work'),garden=newTask('Garden project',work.id),dig=newTask('Dig the bed',garden.id),seed=newTask('Sow the seeds',garden.id),lone=newTask('Call the plumber'),report=newTask('Write the report',work.id);
 w.tasks=[work,garden,dig,seed,lone,report];return{w,work,garden,dig,seed,lone,report};
}
const titles=list=>list.map(t=>t.title);
test('everything first seen 61 days ago is asked about by its highest unit, never the context',()=>{
 const{w}=outline(),r=observe(w,emptyRecord(),T0);
 assert.deepEqual(untouchedTasks(w,r,60,T0+59*DAY),[],'nothing before 60 days');
 assert.deepEqual(titles(untouchedTasks(w,r,60,later)).sort(),['Call the plumber','Garden project','Write the report'],'the project is asked once, not per step, and Work is a context');
 assert.deepEqual(untouchedTasks(w,r,0,later),[],'Off asks nothing');
});
test('a task this device has never seen counts as touched now',()=>{
 const{w}=outline();assert.deepEqual(untouchedTasks(w,emptyRecord(),60,later),[]);
});
test('each recorded touch on a step keeps the project active: neither it nor its stale steps are asked',()=>{
 const touches=[
  ['time logged',(w,{dig})=>w.entries.push({id:'e1',taskId:dig.id,start:later-2*DAY,end:later-2*DAY+60000})],
  ['a running timer',(w,{dig})=>{w.timer={taskId:dig.id,startedAt:T0};}],
  ['a comment',(w,{dig})=>{w.messages=[{id:'m1',taskId:dig.id,author:'local',model:null,createdAt:later-DAY,text:'Bought compost',replyTo:null}];}],
  ['an edit to a comment',(w,{dig})=>{w.messages=[{id:'m1',taskId:dig.id,author:'local',model:null,createdAt:T0-DAY,text:'x',replyTo:null,revisions:[{id:'r1',author:'local',model:null,createdAt:later-DAY,text:'y'}]}];}],
  ['completing a step inside a subtree completion',(w,{dig,seed})=>{w.taskOperations=[{id:'o1',taskId:seed.id,at:later-DAY,author:'local',model:null,kind:'complete',scope:'subtree',changes:[{taskId:dig.id,title:dig.title,before:'open',after:'done'}]}];}],
 ];
 for(const[name,apply]of touches){
  const o=outline(),r=observe(o.w,emptyRecord(),T0);apply(o.w,o);
  const asked=titles(untouchedTasks(o.w,r,60,later));
  assert.ok(!asked.includes('Garden project'),`${name} touches the project`);
  assert.ok(!asked.includes('Sow the seeds'),`${name}: the stale sibling in an active project is not asked`);
  assert.ok(!asked.includes('Dig the bed'),`${name}: the touched step is not asked`);
  assert.deepEqual(asked.sort(),['Call the plumber','Write the report'],`${name}: the other units still are`);
 }
});
test('an edit counts from when this device first sees it',()=>{
 const{w,lone}=outline();let r=observe(w,emptyRecord(),T0);
 lone.action='Ring before nine';r=observe(w,r,T0+40*DAY);
 assert.equal(ownTouches(w,r,later).get(lone.id),T0+40*DAY);
 assert.ok(!titles(untouchedTasks(w,r,60,later)).includes('Call the plumber'));
 assert.ok(titles(untouchedTasks(w,r,60,T0+101*DAY)).includes('Call the plumber'));
 r=observe(w,r,T0+50*DAY);assert.equal(r.seen[lone.id][1],T0+40*DAY,'an unchanged task keeps its stamp');
});
test('done, abandoned, archived, held and blocked work is not asked, nor anything under it',()=>{
 for(const change of[t=>{t.state='done';},t=>{t.state='dropped';},t=>{t.archivedAt=T0;},t=>{t.holdUntil=later+DAY;},t=>{t.state='blocked';}]){
  const o=outline(),r=observe(o.w,emptyRecord(),T0);change(o.garden);
  const asked=titles(untouchedTasks(o.w,r,60,later));
  assert.deepEqual(asked.filter(t=>['Garden project','Dig the bed','Sow the seeds'].includes(t)),[]);
 }
});
test('a task waiting on an unfinished prerequisite is not asked; the stale prerequisite is',()=>{
 const o=outline(),r=observe(o.w,emptyRecord(),T0);o.report.dependencies=[o.lone.id];
 assert.deepEqual(titles(untouchedTasks(o.w,r,60,later)).sort(),['Call the plumber','Garden project']);
 o.lone.state='done';
 assert.ok(titles(untouchedTasks(o.w,observe(o.w,r,T0),60,later)).includes('Write the report'),'asked once the prerequisite is done');
});
test('oldest touch first',()=>{
 const{w,lone,report}=outline();let r=observe(w,emptyRecord(),T0);report.title='Write the annual report';r=observe(w,r,T0+DAY);
 lone.title='Call the plumber today';r=observe(w,r,T0+2*DAY);
 assert.deepEqual(titles(untouchedTasks(w,r,60,T0+70*DAY)),['Garden project','Write the annual report','Call the plumber today']);
});
test('at most three questions a day, each task once a day; a new day starts afresh',()=>{
 const w=workspace('empty');w.tasks=Array.from({length:5},(_,i)=>newTask(`Task ${i}`));
 let r=observe(w,emptyRecord(),T0);const asked=[];
 for(let i=0;i<5;i++){const t=nextQuestion(w,r,60,later+i*1000);if(!t)break;asked.push(t.id);r=markAsked(r,t.id,later+i*1000);}
 assert.equal(DAILY_QUESTIONS,3);assert.equal(asked.length,3);assert.equal(new Set(asked).size,3);
 assert.equal(nextQuestion(w,r,60,later+3600000),null,'none left today');
 const tomorrow=later+DAY;r=observe(w,r,tomorrow);assert.equal(r.asked.day,localDay(tomorrow));assert.ok(nextQuestion(w,r,60,tomorrow));
});
test('the day is the local day',()=>{
 assert.notEqual(localDay(Date.UTC(2026,9,31,23,30)),localDay(Date.UTC(2026,10,1,0,30)));
 assert.equal(localDay(Date.UTC(2026,6,1,23,30)),'2026-7-2','23:30 UTC in July is 00:30 British Summer Time');
});
test('Yes, keep it: snoozed for the days chosen, then asked again',()=>{
 const{w,lone}=outline();let r=observe(w,emptyRecord(),T0);r=snooze(r,lone.id,60,later);
 assert.ok(!titles(untouchedTasks(w,r,60,later+59*DAY)).includes('Call the plumber'));
 r=observe(w,r,later+60*DAY+1);assert.equal(r.snoozed[lone.id],undefined,'an expired snooze is forgotten');
 assert.ok(titles(untouchedTasks(w,r,60,later+60*DAY+1)).includes('Call the plumber'));
});
test('the record is kept per workspace and survives bad storage',()=>{
 const store=new Map(),storage=()=>({getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)});
 const a={...emptyRecord(),snoozed:{x:1}};saveRecord('w1',a,storage);saveRecord('w2',emptyRecord(),storage);
 assert.deepEqual(loadRecord('w1',storage),a);assert.deepEqual(loadRecord('w3',storage),emptyRecord());
 store.set(STILL_DOING_KEY,'{not json');assert.deepEqual(loadRecord('w1',storage),emptyRecord());
 assert.deepEqual(loadRecord('w1',()=>{throw new Error('blocked');}),emptyRecord());
});
test('Strategy: default 60 days, a strategy saved before the knob loads as 60, and only Off, 30, 60 or 90',()=>{
 assert.equal(defaultStrategy().askAfterDays,60);
 const old=defaultStrategy();delete old.askAfterDays;assert.equal(validateStrategy(old).askAfterDays,60);
 for(const n of[0,30,60,90])assert.equal(validateStrategy({...defaultStrategy(),askAfterDays:n}).askAfterDays,n);
 for(const n of[45,-1,'60',null])assert.throws(()=>validateStrategy({...defaultStrategy(),askAfterDays:n}),/Off, 30, 60 or 90 days/);
});
