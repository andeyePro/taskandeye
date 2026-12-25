process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask}from'../.test-output/model.mjs';
import{CONTEXT_OFF,STRATEGY_KEY,allowanceFor,contextPlan,currentStrategy,defaultStrategy,loadStrategy,proceedsOnSilence,ruleActive,ruleProblem,ruleReason,ruleWhen,saveStrategy,scheduleRows,scheduledPriorities,taskContexts,tierFor,updateStrategy,validateStrategy}from'../.test-output/strategy.mjs';
const ALL=[0,1,2,3,4,5,6];
const london=(y,m,d,h,min=0,s=0)=>{const guess=Date.UTC(y,m-1,d,h,min,s),local=new Date(guess);return guess-((local.getHours()-h+24)%24)*3600000;};
function family(){const w=workspace('empty'),fam=newTask('Family'),dentist=newTask('Book the dentist',fam.id),work=newTask('Work'),report=newTask('Write the report',work.id),project=newTask('Garden project');fam.priority=3;dentist.priority=1000000;work.priority=1;report.priority=1;project.priority=2;w.tasks=[fam,dentist,work,report,project];return{w,fam,dentist,work,report,project};}
const memory=()=>{const store=new Map();return{calls:[],getItem(k){return store.has(k)?store.get(k):null;},setItem(k,v){store.set(k,String(v));},store};};
test('local time is used, not UTC, and the day boundaries are exact',()=>{
 const{w,fam}=family(),s={...defaultStrategy(),schedule:[{taskId:fam.id,weekdays:[6],from:0,to:24,effect:1},{taskId:fam.id,weekdays:ALL,from:18,to:23,effect:1}]};
 assert.equal(scheduledPriorities(w,s,london(2026,10,31,10)).get(fam.id),1,'Family first on Saturday morning');
 assert.equal(scheduledPriorities(w,s,london(2026,10,28,17,59,59)).get(fam.id),undefined,'Wednesday 17:59:59 is before the evening');
 assert.equal(scheduledPriorities(w,s,london(2026,10,28,18)).get(fam.id),1,'Wednesday 18:00:00 starts the evening');
 assert.equal(scheduledPriorities(w,s,london(2026,10,28,22,59,59)).get(fam.id),1);
 assert.equal(scheduledPriorities(w,s,london(2026,10,28,23)).get(fam.id),undefined,'23:00:00 ends it');
 assert.equal(scheduledPriorities(w,s,london(2026,10,31,23,30)).get(fam.id),1,'Saturday night is still Saturday');
 assert.equal(scheduledPriorities(w,s,london(2026,11,1,0,0,0)).get(fam.id),undefined,'Sunday 00:00 is not Saturday');
 // British Summer Time: 17:30 UTC on 1 July is 18:30 local, inside the evening; the UTC hour alone would say no.
 assert.equal(scheduledPriorities(w,s,Date.UTC(2026,6,1,17,30)).get(fam.id),1);
 assert.equal(scheduledPriorities(w,s,Date.UTC(2026,6,1,22,30)).get(fam.id),undefined,'23:30 local, after the evening');
});
test('daylight-saving changes follow the device clock',()=>{
 const{w,fam}=family(),rule={taskId:fam.id,weekdays:[0],from:2,to:3,effect:1};
 // 29 March 2026: 01:30 UTC is 02:30 BST (the clocks have just gone forward); 00:30 UTC is 00:30 GMT.
 assert.equal(ruleActive(rule,Date.UTC(2026,2,29,1,30)),true);assert.equal(ruleActive(rule,Date.UTC(2026,2,29,0,30)),false);
 const early={...rule,from:1,to:2};assert.equal(ruleActive(early,Date.UTC(2026,9,25,0,30)),true);assert.equal(ruleActive(early,Date.UTC(2026,9,25,1,30)),true);
 assert.equal(ruleActive(rule,Date.UTC(2026,9,25,0,30)),false);assert.equal(ruleActive(rule,Date.UTC(2026,9,25,1,30)),false);
});
test('off gives a context the precedence word after no priority, and only on its days',()=>{
 const{w,work}=family(),s={...defaultStrategy(),schedule:[{taskId:work.id,weekdays:[0],from:0,to:24,effect:'off'}]};
 assert.equal(CONTEXT_OFF,1000001,'after 1000000, no priority');
 assert.deepEqual([...scheduledPriorities(w,s,london(2026,11,1,12))],[[work.id,CONTEXT_OFF]],'Work off on Sunday');
 assert.equal(scheduledPriorities(w,s,london(2026,11,2,12)).size,0,'Monday is unaffected');
});
test('a project raised on Wednesdays and Fridays and lowered the rest of the week',()=>{
 const{w,project}=family(),s={...defaultStrategy(),schedule:[{taskId:project.id,weekdays:[3,5],from:0,to:24,effect:1},{taskId:project.id,weekdays:[0,1,2,4,6],from:0,to:24,effect:3}]};
 for(const[day,word]of[[2,3],[3,3],[4,1],[5,3],[6,1],[7,3],[8,3]])assert.equal(scheduledPriorities(w,s,london(2026,11,day,9)).get(project.id),word,`day ${day}`);
});
test('overlapping rules: fewest days, then narrowest hours, then the later rule',()=>{
 const{w,fam}=family(),at=london(2026,10,31,10),word=schedule=>scheduledPriorities(w,{...defaultStrategy(),schedule},at).get(fam.id);
 assert.equal(word([{taskId:fam.id,weekdays:[6],from:0,to:24,effect:1},{taskId:fam.id,weekdays:ALL,from:0,to:24,effect:3}]),1,'fewer days wins although listed first');
 assert.equal(word([{taskId:fam.id,weekdays:[6],from:9,to:12,effect:2},{taskId:fam.id,weekdays:[6],from:0,to:24,effect:1}]),2,'narrower hours win although listed first');
 assert.equal(word([{taskId:fam.id,weekdays:[6],from:9,to:12,effect:2},{taskId:fam.id,weekdays:[6],from:8,to:11,effect:'off'}]),CONTEXT_OFF,'an exact tie goes to the later rule');
 assert.equal(word([{taskId:fam.id,weekdays:[6],from:9,to:12,effect:2},{taskId:fam.id,weekdays:[6,0],from:9,to:12,effect:3}]),2);
});
test('a rule past midnight belongs to the day it starts on',()=>{
 const{w,fam}=family(),s={...defaultStrategy(),schedule:[{taskId:fam.id,weekdays:[5],from:22,to:6,effect:1}]},word=at=>scheduledPriorities(w,s,at).get(fam.id);
 assert.equal(word(london(2026,10,30,21,59)),undefined);assert.equal(word(london(2026,10,30,22)),1,'Friday 22:00');assert.equal(word(london(2026,10,31,5,59)),1,'Saturday 05:59 is still Friday night');
 assert.equal(word(london(2026,10,31,6)),undefined);assert.equal(word(london(2026,10,31,22)),undefined,'Saturday night is not in the rule');
});
test('rules apply to top-level tasks only, and a rule for a missing or nested task does nothing',()=>{
 const{w,dentist,report}=family(),s={...defaultStrategy(),schedule:[{taskId:dentist.id,weekdays:ALL,from:0,to:24,effect:1},{taskId:'gone',weekdays:ALL,from:0,to:24,effect:1}]};
 assert.equal(scheduledPriorities(w,s,london(2026,10,31,10)).size,0);
 assert.equal(ruleProblem(s.schedule[0],w),'This task is no longer at the top level, so the rule does nothing.');
 assert.equal(ruleProblem({taskId:report.parent,weekdays:[1],from:9,to:17,effect:'off'},w),null);
});
test('scheduleRows sets a scheduled context\'s priority word and gives every row its context\'s precedence word',()=>{
 const{w,fam,work}=family(),s={...defaultStrategy(),schedule:[{taskId:fam.id,weekdays:[6],from:0,to:24,effect:1},{taskId:work.id,weekdays:[6],from:0,to:24,effect:'off'}]};
 const rows=()=>w.tasks.map(t=>[t.priority,0,0,0,0,0,0,7,7,7,7,7,7,7]),before=rows(),out=scheduleRows(rows(),w,contextPlan(w,london(2026,10,31,10),s));
 // Family, the dentist, Work, the report, the garden project: Family takes Now; Off leaves Work's own word as stored.
 assert.deepEqual(out.map(r=>r[0]),[1,1000000,1,1,2]);assert.deepEqual(out.map(r=>r[14]),[1,1,CONTEXT_OFF,CONTEXT_OFF,2]);
 assert.deepEqual(out.map(r=>r.slice(1,14)),before.map(r=>r.slice(1)));
 assert.deepEqual(scheduleRows(rows(),w,contextPlan(w,london(2026,10,29,10),s)).map(r=>[r[0],r[14]]),[[3,3],[1000000,3],[1,1],[1,1],[2,2]],'nothing scheduled on Thursday: each context\'s own priority');
 assert.deepEqual(scheduleRows(rows(),w,contextPlan(w,london(2026,10,31,10))).map(r=>r[14]),[3,3,1,1,2],'the device default has no rules');
});
test('a task\'s context is its top-level ancestor, found iteratively, with a missing parent counting as the top',()=>{
 const w=workspace('empty'),top=newTask('Top'),chain=[top];for(let i=0;i<20000;i++)chain.push(newTask(`Step ${i}`,chain.at(-1).id));
 const orphan=newTask('Orphan','gone');w.tasks=[...chain].reverse().concat(orphan);
 const contexts=taskContexts(w);assert.ok(contexts.slice(0,-1).every(t=>t===top));assert.equal(contexts.at(-1),orphan);
});
test('the why line names the context, its scheduled priority and the rule',()=>{
 const{fam,work}=family(),rule=(weekdays,from,to,effect)=>({taskId:fam.id,weekdays,from,to,effect});
 assert.equal(ruleReason(fam,rule([6],0,24,1)),'Family first on Saturdays');
 assert.equal(ruleReason(fam,rule([0,6],0,24,2)),'Family next at weekends');
 assert.equal(ruleReason(fam,rule(ALL,18,23,1)),'Family first every day from 18:00 to 23:00');
 assert.equal(ruleReason(fam,rule([5,1,3],22,24,3)),'Family later on Mondays, Wednesdays and Fridays from 22:00 to midnight');
 assert.equal(ruleWhen(rule([1,2,3,4,5],9,17,1)),'on weekdays from 09:00 to 17:00');
 assert.equal(ruleReason(work,rule([0],0,24,'off')),'Work is off on Sundays, so this comes after everything else');
});
test('persistence round-trips through a storage, falls back to defaults, and survives a blocked store',()=>{
 const storage=memory(),access=()=>storage;
 assert.deepEqual(loadStrategy(access),defaultStrategy());
 const s={...defaultStrategy(),quickWinMinutes:5,schedule:[{taskId:'t',weekdays:[6,0],from:0,to:24,effect:1}],defaultOnSilence:{p1:false,p2:true,p3:false,none:false},budget:{projectCap:12,p2:3,p3:1,none:0.5}};
 assert.deepEqual(saveStrategy(s,access),s);assert.deepEqual(JSON.parse(storage.store.get(STRATEGY_KEY)),s);assert.deepEqual(loadStrategy(access),s);
 storage.store.set(STRATEGY_KEY,'{not json');assert.deepEqual(loadStrategy(access),defaultStrategy());
 storage.store.set(STRATEGY_KEY,JSON.stringify({...s,version:2}));assert.deepEqual(loadStrategy(access),defaultStrategy());
 const blocked=()=>{throw new DOMException('blocked','SecurityError');};
 assert.deepEqual(loadStrategy(blocked),defaultStrategy());assert.deepEqual(saveStrategy(s,blocked),s);
 assert.throws(()=>saveStrategy({...s,quickWinMinutes:3},access),/Off, 2, 5, 10 or 15/);
});
test('validation names the first problem in plain words',()=>{
 const ok=defaultStrategy(),rule={taskId:'t',weekdays:[1],from:9,to:17,effect:2};
 assert.deepEqual(validateStrategy({...ok,schedule:[rule]}).schedule,[rule]);
 assert.throws(()=>validateStrategy(null),/version 1/);assert.throws(()=>validateStrategy({...ok,inheritance:2}),/inheritance/);
 assert.throws(()=>validateStrategy({...ok,schedule:{}}),/list of rules/);
 assert.equal(ruleProblem({...rule,weekdays:[]}),'Choose at least one day.');assert.equal(ruleProblem({...rule,weekdays:[1,1]}),'Choose at least one day.');assert.equal(ruleProblem({...rule,weekdays:[7]}),'Choose at least one day.');
 assert.equal(ruleProblem({...rule,from:9,to:9}),'Choose a start and a different end hour.');assert.equal(ruleProblem({...rule,from:24,to:24}),'Choose a start and a different end hour.');assert.equal(ruleProblem({...rule,to:0}),'Choose a start and a different end hour.');assert.equal(ruleProblem({...rule,from:1.5}),'Choose a start and a different end hour.');
 assert.equal(ruleProblem({...rule,effect:4}),'Choose Now, Next, Later or Off.');assert.equal(ruleProblem({...rule,effect:'on'}),'Choose Now, Next, Later or Off.');assert.equal(ruleProblem({weekdays:[1]}),'Each rule needs a task.');
 assert.throws(()=>validateStrategy({...ok,defaultOnSilence:{p1:false,p2:false,p3:false}}),/yes or no/);
 assert.throws(()=>validateStrategy({...ok,budget:{...ok.budget,p2:-1}}),/credit windows/);assert.throws(()=>validateStrategy({...ok,budget:{...ok.budget,none:'half'}}),/credit windows/);
 assert.throws(()=>validateStrategy({...ok,budget:{...ok.budget,projectCap:Infinity}}),/credit windows/);
});
test('allowanceFor gives P1 the project cap and never more than it to any tier',()=>{
 const s=defaultStrategy();
 assert.deepEqual([tierFor(0),tierFor(1),tierFor(2),tierFor(3),tierFor(4),tierFor(1000000)],['p1','p1','p2','p3','none','none']);
 assert.deepEqual([1,2,3,1000000].map(p=>allowanceFor(p,s)),[10,2,1,0.5]);
 const capped={...s,budget:{projectCap:1.5,p2:4,p3:3,none:2}};assert.deepEqual([1,2,3,999999].map(p=>allowanceFor(p,capped)),[1.5,1.5,1.5,1.5]);
 assert.deepEqual([1,2,3,1000000].map(p=>proceedsOnSilence(p,s)),[false,false,false,false]);
 assert.equal(proceedsOnSilence(2,{...s,defaultOnSilence:{...s.defaultOnSilence,p2:true}}),true);
});
test('the device strategy is read once and updateStrategy keeps it valid',()=>{
 assert.deepEqual(currentStrategy(),defaultStrategy());
 const next=updateStrategy({...defaultStrategy(),quickWinMinutes:10});assert.equal(currentStrategy().quickWinMinutes,10);assert.equal(currentStrategy(),next);
 assert.throws(()=>updateStrategy({...defaultStrategy(),quickWinMinutes:7}),/Off, 2, 5, 10 or 15/);assert.equal(currentStrategy().quickWinMinutes,10,'a rejected update changes nothing');
});
