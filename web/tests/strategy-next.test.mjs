// A stored device schedule changes My next task through the real Rust core (scheduleRows in nextRows). Invented tasks.
process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const{workspace,newTask}=await import('../.test-output/model.mjs');
const w=workspace('empty'),family=newTask('Family'),dentist=newTask('Book the dentist',family.id),work=newTask('Work'),report=newTask('Write the report',work.id),loose=newTask('Loose idea');
family.priority=3;dentist.priority=1000000;work.priority=2;report.priority=1;loose.priority=1000000;w.tasks=[family,dentist,work,report,loose];
// Saturday: Family at Now; Sunday: Work off. Stored before the first read of the strategy.
store.set('taskandeye-strategy-v1',JSON.stringify({version:1,quickWinMinutes:0,inheritance:1,schedule:[{taskId:family.id,weekdays:[6],from:0,to:24,effect:1},{taskId:work.id,weekdays:[0],from:0,to:24,effect:'off'}],defaultOnSilence:{p1:false,p2:false,p3:false,none:false},budget:{projectCap:10,p2:2,p3:1,none:0.5}}));
const{nextCandidates,nextReasonText,nextWaits}=await import('../.test-output/priority-navigation.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const titles=at=>nextCandidates(core,w,[],at,0,0).map(c=>c.task.title),why=at=>nextCandidates(core,w,[],at,0,0).map(c=>nextReasonText(c,at,'en-GB'));
const fri=Date.UTC(2026,9,30,10),sat=Date.UTC(2026,9,31,10),sun=Date.UTC(2026,10,1,10);
test('context precedence: a scheduled context\'s tasks come before another context\'s, Off puts a context last, and a real deadline still breaks through',()=>{
 // Friday, no rule: Work (Next) before Family (Later), whatever the steps' own priorities; the loose task has no context priority.
 assert.deepEqual(titles(fri),['Write the report','Book the dentist','Loose idea'],'no rule on Friday');
 // Saturday, Family at Now: the unprioritised dentist step comes before Work's Now step.
 assert.deepEqual(titles(sat),['Book the dentist','Write the report','Loose idea'],'Saturday');
 assert.equal(why(sat)[0],'Family first on Saturdays','the why line shows the schedule, not the stored Later');
 assert.equal(why(sat)[1],'Importance Now','a context with no rule keeps the usual line');
 // Sunday, Work off: Work's Now step comes after the loose task with no priority anywhere.
 assert.deepEqual(titles(sun),['Book the dentist','Loose idea','Write the report'],'Sunday');
 assert.equal(why(sun)[2],'Work is off on Sundays, so this comes after everything else');
 assert.deepEqual([...nextWaits(core,w,[],sun).keys()].sort(),[family.id,work.id].sort(),'the parents still wait for their steps');
 report.due=Date.UTC(2026,10,1,9);
 try{assert.equal(titles(sun)[0],'Write the report','a real deadline breaks through Off');assert.match(why(sun)[0],/^Overdue since /);}finally{report.due=null;}
});
