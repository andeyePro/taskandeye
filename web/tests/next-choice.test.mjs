process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const model=await import('../.test-output/model.mjs');
const{workspace,newTask,validate,declareFeatures}=model;
const{defaultStrategy,strategyFor,shareStrategy,validateStrategy}=await import('../.test-output/strategy.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{slacks,rushedBy}=await import('../.test-output/urgency.mjs');
const{planningMinutes}=await import('../.test-output/blockers.mjs');
const e=await import('../.test-output/energy.mjs');
const f=await import('../.test-output/focus.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const navigation=async(name,strategy=defaultStrategy())=>{store.set('taskandeye-strategy-v1',JSON.stringify(strategy));return import(`../.test-output/priority-navigation.mjs?${name}`);};
const nav=await navigation('choice');
const task=(title,priority,parent=null,extra={})=>Object.assign(newTask(title,parent?.id??null),{priority},extra);
const H=3600000,M=60000,day=(d,h,m=0)=>new Date(2026,10,d,h,m).getTime();
const wed=day(18,10);
const plain=(tasks,extra={})=>{const w=workspace('empty');w.tasks=tasks;Object.assign(w,extra);declareFeatures(w);return w;};
const decimal=tasks=>{const w=workspace('empty');w.priorityPolicy='decimal-v1';w.tasks=tasks;declareFeatures(w);validate(w);return w;};
const said=(taskId,at,extra={})=>({id:'m'+at,taskId,author:'local',model:null,createdAt:at,text:'Invented question',replyTo:null,to:'agent:claude',...extra});
const offer=(m,w,now=wed,quick=0,here=null)=>m.nextCandidates(core,structuredClone(w),[],now,0,quick,new Set(),undefined,undefined,here,false);
const waits=(m,w,now=wed)=>m.nextWaits(core,structuredClone(w),[],now,0,new Set(),undefined,undefined,null,null);
const titles=(m,w,now,quick)=>offer(m,w,now,quick).map(c=>c.task.title);
const ready=(m,w,escalated,{passed=new Set(),selected=null,focus=()=>true,now=wed,first}={})=>m.nextReady(offer(m,w,now),escalated,waits(m,w,now),w,{skip:passed,selected,focus,here:null,place:false,first,now}).tasks.map(t=>t.title);

test('an escalated message follows a task past its deadline, and takes Next\'s own filters',()=>{
 const esc=task('Escalated',2),plainTask=task('Plain',1),late=task('Late',3,null,{due:wed-H,estimate:15});
 const w=plain([esc,plainTask,late],{messages:[said(esc.id,wed-20*M)]});
 assert.deepEqual(ready(nav,w,[esc.id]),['Late','Escalated','Plain'],'no slack and overdue come before an escalation');
 assert.deepEqual(ready(nav,plain([esc,plainTask],{messages:[said(esc.id,wed-20*M)]}),[esc.id]),['Escalated','Plain']);
 const done=structuredClone(w);done.tasks[0].state='done';
 assert.ok(!ready(nav,done,[esc.id]).includes('Escalated'),'a done task is not brought forward');
 const held=structuredClone(w);held.tasks[0].holdUntil=wed+H;
 assert.ok(!ready(nav,held,[esc.id]).includes('Escalated'),'a task set aside is not brought forward');
 assert.ok(!ready(nav,w,[esc.id],{focus:id=>id!==esc.id}).includes('Escalated'),'outside the focus it is not brought forward');
 const there=structuredClone(w);there.tasks[0].tags=['on:phone'];
 assert.ok(!nav.nextReady(offer(nav,there,wed,0,['mac']),[esc.id],waits(nav,there),there,{focus:()=>true,here:['mac'],place:false}).tasks.some(t=>t.id===esc.id),'a task for another device is not brought forward');
});
test('an escalated message is offered once: a later press moves on, and the task already open is not offered again',()=>{
 const esc=task('Escalated',2),other=task('Other',1);
 const w=plain([esc,other],{messages:[said(esc.id,wed-20*M)]});
 assert.deepEqual(ready(nav,w,[esc.id]),['Escalated','Other']);
 assert.deepEqual(ready(nav,w,[esc.id],{passed:new Set([esc.id])}),['Other'],'passed, it is not first again');
 assert.deepEqual(ready(nav,w,[esc.id],{selected:esc.id}),['Other'],'open already, so the press moves on');
});

test('I\'ll handle it ends the wait: the task is offered again',()=>{
 const t=task('Asked',1),other=task('Other',2);
 const w=plain([t,other],{messages:[said(t.id,wed-2*H,{id:'m1'})]});
 assert.equal(waits(nav,w).get(t.id),'reply');assert.deepEqual(titles(nav,w),['Other']);
 const handled=structuredClone(w);handled.awaitingDismissals=[{message:'m1',at:wed}];declareFeatures(handled);
 assert.equal(waits(nav,handled).get(t.id),undefined);assert.deepEqual(titles(nav,handled),['Asked','Other']);
});

test('a deadline rushes a task a margin before its work no longer fits',()=>{
 const project=task('Project','1'),a=task('Deadline','1',project,{estimate:60,due:wed+110*M}),b=task('Important','9',project,{estimate:30});
 const w=decimal([project,a,b]);
 assert.deepEqual(titles(nav,w),['Deadline','Important'],'110 working minutes left for 60 of work, with a 60 minute margin');
 assert.equal(offer(nav,w)[0].rushed,true);
 const hours=defaultStrategy().workingHours,s=slacks(w,wed,hours,new Map(),new Set(),t=>t.id===a.id?60:0,'auto')(1);
 assert.ok(rushedBy(s)&&s.left>s.work,'rushed with slack to spare');
 assert.ok(!rushedBy(slacks(w,wed,hours,new Map(),new Set(),t=>t.id===a.id?60:0,0)(1)),'with no margin it is not');
});
test('with the margin off, a deadline rushes only when the work no longer fits',async()=>{
 const off=await navigation('margin-off',{...defaultStrategy(),deadlineMargin:0});
 const project=task('Project','1'),a=task('Deadline','1',project,{estimate:60,due:wed+110*M}),b=task('Important','900',project,{estimate:30});
 assert.deepEqual(titles(off,decimal([project,a,b])),['Important','Deadline'],'Urgency 695, not yet 1000: below 900');
});

test('the energy filter never holds back work with no slack or overdue, own, inherited or needed by another task',()=>{
 const t=(id,extra)=>({id,parent:null,title:id,context:'',action:'',priority:'1',estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],bodyEnergy:5,...extra});
 const w={tasks:['a','b','c','d','e','f'].map(id=>t(id)),energy:{at:wed,session:wed,body:{level:1,at:wed,refused:['f']}}};
 const offers=['overdue','overdue-longer','needed-overdue','needed-by','within-estimate','priority'].map((reason,i)=>({task:w.tasks[i],reason}));
 assert.deepEqual(e.offerable(w,offers,wed).offers.map(o=>o.task.id),['a','b','c','d','e'],'every urgent reason passes');
 const rushed=e.offerable(w,[{task:w.tasks[0],reason:'start-soon',rushed:true},{task:w.tasks[5],reason:'priority'}],wed);
 assert.deepEqual([rushed.offers.map(o=>o.task.id),rushed.held],[['a'],1],'a task out of slack passes, an ordinary refused one is held');
 const early=e.offerable(w,[{task:w.tasks[0],reason:'start-soon',rushed:true,slack:{at:wed+3*H,left:100,work:30,margin:90}},{task:w.tasks[1],reason:'start-soon',rushed:true,slack:{at:wed+H,left:30,work:30,margin:30}}],wed);
 assert.deepEqual([early.offers.map(o=>o.task.id),early.held],[['b'],1],'brought forward by the margin alone, the work still fits: held as any other; with none left it passes');
});
test('the start-early margin is working time and never more than a working day: a day early is not three working days',()=>{
 const t=task('Deadline','1',null,{estimate:600,due:day(20,9)}),w=decimal([t]),hours=[{weekdays:[1,2,3,4,5],from:9,to:17}];
 const m=(work,margin,h=hours)=>slacks(w,wed,h,new Map(),new Set(),()=>work,margin)(0).margin;
 assert.equal(m(600,'auto'),480,'Auto: the work, held to one working day');
 assert.equal(m(60,'auto'),60,'before a deadline at the start of the day the margin is still there');
 assert.deepEqual([m(60,1440),m(60,120),m(60,0)],[480,120,undefined]);
 assert.equal(m(60,1440,[{weekdays:[0,1,2,3,4,5,6],from:0,to:24}]),1440);
});
test('an escalated message keeps Next\'s order: it follows only the work that leads for being pressing or chosen to do first',()=>{
 const esc=task('Escalated',3),a=task('A',1),b=task('B',2);
 const w=plain([esc,a,b],{messages:[said(esc.id,wed-20*M)]});
 const run=first=>nav.nextReady(offer(nav,w),[esc.id],waits(nav,w),w,{focus:()=>true,first}).tasks.map(t=>t.title);
 assert.deepEqual(run(new Set()),['Escalated','A','B']);
 assert.deepEqual(run(new Set([a.id])),['A','Escalated','B'],'Do first stays first');
 assert.deepEqual(run(new Set([b.id])),['Escalated','A','B'],'one not leading does not move');
});
test('a message that expects no reply, or that an agent closed with a receipt, does not hold its task as waiting',()=>{
 const t=task('Asked',1),other=task('Other',2);
 const w=plain([t,other],{messages:[said(t.id,wed-2*H,{id:'m1'})]});
 assert.equal(waits(nav,w).get(t.id),'reply');
 const quiet=structuredClone(w);quiet.messages[0].needsReply=false;declareFeatures(quiet);
 assert.equal(waits(nav,quiet).get(t.id),undefined);assert.deepEqual(titles(nav,quiet),['Asked','Other']);
 const receipt=structuredClone(w);receipt.noReplyReceipts=[{message:'m1',agent:'claude',at:wed-H,reason:'Invented: it only needed reading.'}];declareFeatures(receipt);
 assert.equal(waits(nav,receipt).get(t.id),undefined);assert.deepEqual(titles(nav,receipt),['Asked','Other']);
 const edited=structuredClone(receipt);edited.messages[0].revisions=[{id:'m1-2',author:'local',model:null,createdAt:wed-30*M,text:'Invented question, changed'}];
 assert.equal(waits(nav,edited).get(t.id),'reply','edited after the receipt, it waits again');
});

test('Not until holds a task whose fixed deadline has gone, which the notice names; one still ahead brings it back in time',()=>{
 const gone=task('Gone','1',null,{hardDeadline:wed-H,holdUntil:wed+30*H,estimate:15}),other=task('Other','1'),w=decimal([gone,other]);
 assert.equal(waits(nav,w).get(gone.id),'held');assert.deepEqual(titles(nav,w),['Other']);
 assert.deepEqual(nav.urgentElsewhere(core,w,[],wed,new Set(),'auto',undefined,null,null).map(c=>c.task.title),['Gone']);
 const ahead=structuredClone(w);ahead.tasks[0].hardDeadline=wed+10*M;assert.deepEqual(titles(nav,ahead),['Gone','Other']);
});
test('Do first on a parent offers its steps, inside or outside the focus',()=>{
 const proj=task('Project',2),step=task('Project step',2,proj),plan=task('Plan',2),s1=task('Plan one',2,plan),s2=task('Plan two',2,plan);
 const w=plain([proj,step,plan,s1,s2]);f.startFocus(w,proj.id,wed,undefined,[plan.id]);validate(w);
 const scope=f.focusScope(w,wed);
 assert.deepEqual([...scope.first].sort(),[plan.id,s1.id,s2.id].sort(),'the parent and its steps are done first');
 assert.ok(scope.ids.has(s1.id)&&scope.ids.has(s2.id),'its steps are inside the focus');
 nav.setFocusIds(scope.ids,scope.first);
 try{assert.deepEqual(offer(nav,w).map(c=>c.task.title).slice(0,2),['Plan one','Plan two']);}finally{nav.setFocusIds(null);}
});

test('a deadline with no slack overrides waiting for a reply',()=>{
 const project=task('Project','1'),asked=task('Asked','1',project,{estimate:30,due:wed+50*M}),calm=task('Calm','1',project,{estimate:30,due:wed+30*H*24});
 const free=task('Free','9',project,{estimate:30});
 const w=decimal([project,asked,calm,free]);w.messages=[said(asked.id,wed-H),said(calm.id,wed-H,{id:'m2'})];
 assert.equal(waits(nav,w).get(calm.id),'reply','plenty of time: still waiting for the reply');
 assert.equal(waits(nav,w).get(asked.id),undefined,'no slack: offered');
 assert.deepEqual(titles(nav,w),['Asked','Free'],'and in its place, Priority 1000 before 9, not last for having been asked about');
 assert.match(nav.nextReasonText(offer(nav,w)[0],wed,'en-GB'),/^No answer to your message for 1 h · /,'and it says why he is there');
 w.messages[0].createdAt=wed-5*M;assert.equal(waits(nav,w).get(asked.id),'reply','the agent has had five minutes: it is the agent’s to deal with');
});
test('an overdue task waits while an agent owes him an answer, for a day; closed by the agent with no post, it says what the agent said',()=>{
 const late=task('Late','1',null,{estimate:20,hardDeadline:wed-99*H}),other=task('Other','1');
 const w=decimal([late,other]);w.messages=[said(late.id,wed-7*H)];declareFeatures(w);
 assert.equal(waits(nav,w).get(late.id),'reply','overdue, and still the agent’s');assert.deepEqual(titles(nav,w),['Other']);
 const day=structuredClone(w);day.messages[0].createdAt=wed-25*H;
 assert.deepEqual(titles(nav,day),['Late','Other'],'after a day it comes back');
 assert.match(nav.nextReasonText(offer(nav,day)[0],wed,'en-GB'),/^No answer to your message for 25 h · Overdue since /);
 const closed=structuredClone(w);closed.noReplyReceipts=[{message:closed.messages[0].id,agent:'claude',at:wed-H,reason:'Invented: the timer is set. The next step is on Website.'}];declareFeatures(closed);
 assert.deepEqual(titles(nav,closed),['Late','Other'],'nobody owes an answer: the task is his');
 assert.match(nav.nextReasonText(offer(nav,closed)[0],wed,'en-GB'),/^Overdue since .+ · Claude: “Invented: the timer is set\. The next step is on Website\.”$/);
 closed.messages.push(said(late.id,wed-M,{id:'newer',to:'owner'}));
 assert.doesNotMatch(nav.nextReasonText(offer(nav,closed).find(c=>c.task.id===late.id),wed,'en-GB'),/Claude/,'his own later note ends it');
});

test('a task set aside that is overdue is warned about, naming when it starts',()=>{
 const t=task('Put off',1,null,{due:wed-H,holdUntil:wed+30*H,estimate:15}),other=task('Other',1);
 const w=plain([t,other]),urgent=nav.urgentElsewhere(core,w,[],wed,new Set(),'auto',undefined,null,null);
 assert.deepEqual(urgent.map(c=>c.task.title),['Put off']);
 assert.match(nav.elsewhereText(w,urgent,wed,'en-GB'),/^Set aside until .+, overdue since .+: Put off$/);
 const quiet=structuredClone(w);quiet.tasks[0].due=wed+5*H;
 assert.deepEqual(nav.urgentElsewhere(core,quiet,[],wed,new Set(),'auto',undefined,null,null).map(c=>c.task.title),[],'not overdue, not warned');
 const later=structuredClone(w);later.tasks[0].holdUntil=wed+2*H;
 assert.deepEqual(nav.urgentElsewhere(core,later,[],wed,new Set(),'auto',undefined,null,null).map(c=>c.task.title),[],'put off until later today, his choice of a moment ago: it comes back by itself');
 assert.ok(urgent.every(c=>c.setAside!==undefined),'marked as set aside, so the notice holds back none of Next\'s offers');
});

test('a step set aside is named for a passed deadline above it only while nothing else carries that deadline, and says whose it is',()=>{
 const site=task('Website',1,null,{due:wed-4*H}),key=task('Replace the invented key',1,site,{due:wed+80*24*H,holdUntil:wed+75*24*H,estimate:10}),sale=task('Invented sale',1,site);
 const w=plain([site,key,sale]),urgent=w=>nav.urgentElsewhere(core,w,[],wed,new Set(),'auto',undefined,null,null);
 assert.deepEqual(titles(nav,w),['Invented sale'],'the project\'s other step brings its lateness up');
 assert.deepEqual(urgent(w).map(c=>c.task.title),[],'so the step put off is not named as well');
 const alone=structuredClone(w);alone.tasks[2].state='done';
 const named=urgent(alone);assert.deepEqual(named.map(c=>c.task.title),['Replace the invented key'],'the last step left carries it, so it is named');
 assert.match(nav.elsewhereText(alone,named,wed,'en-GB'),/^Set aside until .+, overdue since .+, from Website: Replace the invented key$/);
 const own=structuredClone(w);own.tasks[1].due=wed-H;
 assert.deepEqual(urgent(own).map(c=>c.task.title),['Replace the invented key'],'its own passed deadline is always named');
 own.tasks[1].due=wed-5*H;assert.match(nav.elsewhereText(own,urgent(own),wed,'en-GB'),/^Set aside until .+, overdue since [^,]+: Replace the invented key$/,'its own date says no more');
});
test('an agent\'s answer on a task set aside into the future does not bring it up until the hold ends',()=>{
 const later=wed+75*24*H,held=task('Held','1',null,{due:wed+80*24*H,holdUntil:later,estimate:10}),other=task('Other','1'),w=decimal([held,other]);
 w.messages=[said(held.id,wed-2*H)];
 const talk={replies:[{id:'r1',taskId:held.id,replyTo:'m'+(wed-2*H),createdAt:wed-H,own:false,author:'Claude',text:'Invented answer'}],marks:[],seen:{base:-Infinity,tasks:new Map()}};
 const at=now=>nav.nextCandidates(core,structuredClone(w),[],now,0,0,new Set(),undefined,talk,null,false);
 assert.deepEqual(at(wed).map(c=>c.task.title),['Other']);
 assert.equal(nav.nextWaits(core,structuredClone(w),[],wed,0,new Set(),undefined,talk,null,null).get(held.id),'held');
 assert.deepEqual(nav.urgentElsewhere(core,w,[],wed,new Set(),'auto',talk,null,null),[],'nor named in the notice');
 const back=at(later+1).find(c=>c.task.id===held.id);assert.equal(back?.answered?.agent,'Claude','once the hold ends the answer brings it up');
});
test('a project set aside until later hides its steps too, unless a fixed deadline breaks it',()=>{
 const proj=task('Project',1,null,{holdUntil:wed+3*H}),step=task('Step',1,proj),other=task('Other',2);
 const w=plain([proj,step,other]);
 assert.equal(waits(nav,w).get(step.id),'held');assert.deepEqual(titles(nav,w),['Other']);
 const hard=structuredClone(w);hard.tasks[1].hardDeadline=wed-H;
 assert.deepEqual(titles(nav,hard)[0],'Step','a fixed deadline passed breaks the hold');
 const free=structuredClone(w);free.tasks[0].holdUntil=wed-1;
 assert.deepEqual(titles(nav,free),['Step','Other'],'once the start has passed the steps come back');
});

test('working hours and ranking follow the owner: the workspace\'s own, else this device\'s',()=>{
 const device=defaultStrategy(),w=workspace('empty');
 assert.equal(strategyFor(w,device),device,'with nothing shared, the device value itself');
 const hours=[{weekdays:[1,2,3,4,5],from:9,to:17}];
 assert.equal(shareStrategy(w,{workingHours:hours,priorityRanking:'absolute'},5),true);
 assert.deepEqual(w.strategyShared,{at:5,workingHours:hours,priorityRanking:'absolute'});
 assert.ok(w.requiredFeatures.includes('strategy-shared-v1'));validate(w);
 const s=strategyFor(w,device);assert.deepEqual([s.workingHours,s.priorityRanking,s.quickWinMinutes],[hours,'absolute',device.quickWinMinutes]);
 assert.equal(strategyFor(w,device),s,'the same object while nothing changes');
 assert.equal(shareStrategy(w,{workingHours:hours,priorityRanking:'absolute'},9),false,'saving what it already says writes nothing');
 for(const bad of [{at:-1},{at:1,workingHours:[]},{at:1,priorityRanking:'x'},{at:1,extra:1},{}]){const x=structuredClone(w);x.strategyShared=bad;assert.throws(()=>validate(x),/shared strategy/i);}
 const old=structuredClone(w);delete old.strategyShared;old.requiredFeatures=old.requiredFeatures.filter(x=>x!=='strategy-shared-v1');
 const base=structuredClone(old),l=structuredClone(old),r=structuredClone(old);shareStrategy(l,{workingHours:hours,priorityRanking:'absolute'},10);shareStrategy(r,{workingHours:[{weekdays:[0],from:1,to:5}],priorityRanking:'multiplicative'},20);
 const merged=mergeWorkspaces(base,l,r,validate,undefined,[],[]);assert.equal(merged.workspace.strategyShared.at,20,'the later change stands');
 const one=workspace('empty');assert.equal(shareStrategy(one,{priorityRanking:'absolute'},5),true);
 assert.deepEqual(one.strategyShared,{at:5,priorityRanking:'absolute'});validate(one);
 assert.deepEqual([strategyFor(one,device).workingHours,strategyFor(one,device).priorityRanking],[device.workingHours,'absolute']);
 assert.equal(shareStrategy(one,{workingHours:hours},6),true);assert.deepEqual(one.strategyShared,{at:6,workingHours:hours,priorityRanking:'absolute'});
 assert.equal(shareStrategy(one,{},7),false);
 assert.equal(shareStrategy(one,{priorityRanking:'multiplicative'},6),true);assert.equal(one.strategyShared.at,7,'a change made in the same millisecond is still the later one');
});

const owner=()=>{
 const work=task('Invented work','3'),launch=task('Invented launch','10',work),ship=task('Ship the invented release','1.16',launch),coach=task('Invented coaching','33');
 const kit=task('Invented remote kit','9',null,{estimate:30}),chore=task('Invented chore','6',null,{due:wed-H,estimate:20}),low=task('Invented low','2');
 const w=decimal([work,launch,ship,coach,kit,chore,low]);w.messages=[said(kit.id,wed-20*M)];return{w,kit,ship,low};
};
test('Next >: an escalated message leads only work of the same or lower Priority, out of time or not',()=>{
 const{w,kit}=owner();
 assert.deepEqual(ready(nav,w,[kit.id]),['Invented chore','Ship the invented release','Invented coaching','Invented remote kit','Invented low'],'Importance 34.8 and 33 before the escalated 9; 9 before 2');
 const even=structuredClone(w);even.tasks.find(t=>t.title==='Invented low').priority='9';
 assert.deepEqual(ready(nav,even,[kit.id]).slice(3),['Invented remote kit','Invented low'],'same Priority: the escalation leads it');
 const rushed=structuredClone(w);Object.assign(rushed.tasks.find(t=>t.id===kit.id),{due:wed+20*M});
 assert.deepEqual(ready(nav,rushed,[kit.id]).slice(0,2),['Invented remote kit','Invented chore'],'out of time itself: 9000 before 6000');
 rushed.tasks.find(t=>t.id===kit.id).priority='5';
 const quickToo=structuredClone(rushed);quickToo.tasks.push(task('Invented quick','1',null,{estimate:1}));
 assert.deepEqual(nav.nextReady(offer(nav,quickToo,wed,2),[kit.id],waits(nav,quickToo),quickToo,{focus:()=>true,here:null,place:false,first:new Set(),now:wed}).tasks.map(t=>t.title).slice(0,4),['Invented chore','Invented remote kit','Invented quick','Ship the invented release'],'5000 extends the out-of-time run, so before the quick win');
 const huge=structuredClone(w);huge.tasks.find(t=>t.id===kit.id).priority='7000';
 assert.deepEqual(ready(nav,huge,[kit.id]).slice(0,2),['Invented remote kit','Invented chore'],'no deadline, but 7000 is above 6000');
 const higher=structuredClone(w);higher.tasks.find(t=>t.id===kit.id).priority='50';
 assert.deepEqual(ready(nav,higher,[kit.id]).slice(0,2),['Invented chore','Invented remote kit'],'Importance 50 leads 34.8');
});
test('Next >: an escalated message never moves later than Next already offers it',()=>{
 const{w,kit,low}=owner();
 // Escalated while Next offers it anyway (its message no longer waits there).
 const quick=structuredClone(w);quick.messages=[];Object.assign(quick.tasks.find(t=>t.id===kit.id),{estimate:1,priority:'1'});
 assert.deepEqual(nav.nextReady(offer(nav,quick,wed,2),[kit.id],waits(nav,quick),quick,{focus:()=>true,here:null,place:false,first:new Set(),now:wed}).tasks.map(t=>t.title),['Invented chore','Invented remote kit','Ship the invented release','Invented coaching','Invented low']);
 assert.ok(!ready(nav,w,[low.id,kit.id]).slice(0,4).includes('Invented low'),'a second escalation at Importance 2 waits behind higher Priorities too');
});
test('Next >: an escalated message is compared by Priority alone, never placed among the quick wins and live answers that lead',()=>{
 const big=task('Invented big','34.8'),kit=task('Invented remote kit','9'),quickLow=task('Invented quick low','2',null,{estimate:1});
 const w=decimal([big,kit,quickLow]);w.messages=[said(kit.id,wed-20*M)];
 const run=extra=>nav.nextReady(offer(nav,w,wed,2),[kit.id],waits(nav,w),w,{focus:()=>true,here:null,place:false,first:new Set(),now:wed,...extra}).tasks.map(t=>t.title);
 assert.deepEqual(run(),['Invented quick low','Invented big','Invented remote kit'],'Importance 34.8 before the escalated 9');
 // A live answer at Importance 2 leads the rest whatever its Priority; an escalation of 9 still does not lead 34.8 for it.
 const live=offer(nav,w,wed,0).map(c=>c.task.id===quickLow.id?{...c,answered:{agent:'Claude',live:true,seen:false,at:wed}}:c).sort((x,y)=>Number(!!y.answered)-Number(!!x.answered));
 assert.deepEqual(nav.nextReady(live,[kit.id],waits(nav,w),w,{focus:()=>true,here:null,place:false,first:new Set(),now:wed}).tasks.map(t=>t.title).slice(1),['Invented big','Invented remote kit']);
});
test('Next >: raised names only the escalations the rule put earlier than Next\'s own order, for the ⓘ',()=>{
 const{w,kit}=owner(),raised=(m,x,ids)=>[...m.nextReady(offer(m,x),ids,waits(m,x),x,{focus:()=>true,here:null,place:false,first:new Set(),now:wed}).raised];
 assert.deepEqual(raised(nav,w,[kit.id]),[kit.id],'waiting on its reply, Next would not offer it at all');
 // Offered by Next anyway (no message waits there): at Importance 9 it moves before nothing, so the rule did not place it.
 const offered=structuredClone(w);offered.messages=[];
 assert.deepEqual(raised(nav,offered,[kit.id]),[]);
 // Where Next's own order puts it after a lower Priority (an Off context, say), the rule moves it up: Next brought it forward.
 const last=offer(nav,offered).sort((x,y)=>Number(x.task.id===kit.id)-Number(y.task.id===kit.id));
 assert.deepEqual([...nav.nextReady(last,[kit.id],waits(nav,offered),offered,{focus:()=>true,here:null,place:false,first:new Set(),now:wed}).raised],[kit.id]);
 assert.deepEqual(raised(nav,plain([task('Only',1)]),[]),[]);
});
test('Next >: the ⓘ by the reason line gives Importance × Urgency = Priority and the rule that put a task first',async()=>{
 const project=task('Invented project','1'),plainTask=task('Plain','34.8',project),dated=task('Dated','2',project,{due:wed+9*H,estimate:240}),late=task('Late','180',project,{due:wed+2*H,estimate:240});
 const w=decimal([project,plainTask,dated,late]),offered=offer(nav,w),why=title=>nav.priorityWhy(offered.find(c=>c.task.title===title));
 assert.equal(why('Plain'),'Importance 34.8 × Urgency 1 = Priority 34.8');
 assert.equal(why('Dated'),'Importance 2 × Urgency 740.6 = Priority 1481');
 assert.equal(why('Late'),'Importance 180 × Urgency 1000 = Priority 180000');
 const quick=decimal([project,plainTask,task('Quick','0.5',project,{estimate:1})]);
 assert.equal(nav.priorityWhy(offer(nav,quick,wed,2).find(c=>c.task.title==='Quick')),'Importance 0.5 × Urgency 1 = Priority 0.5 · Quick win: before higher Priorities while Quick wins first is on');
 assert.equal(nav.priorityWhy({task:plainTask,reason:'priority',importance:{m:5n,s:1},band:'live',answered:{agent:'Claude',live:true,seen:false,at:wed}}),'Importance 0.5 × Urgency 1 = Priority 0.5 · Claude answered, and you set ! there: before higher Priorities');
 const{w:o,kit}=owner();
 assert.equal(nav.escalationWhy(o,kit.id,'Claude',wed),'Importance 9 × Urgency 1 = Priority 9 · Claude hasn’t answered: before tasks of the same or lower Priority');
 assert.equal(nav.escalationWhy(plain([task('Old',2)]),'x','Claude',wed),'','no Priority outside a decimal workspace');
 assert.equal(nav.priorityWhy(offer(nav,plain([task('Old',2)]))[0]),'');
});
test('Focus: an escalated agent task outside the focus never comes before the focus\'s own tasks, nor before Do first',()=>{
 const{w,kit,ship}=owner(),inside=task('Inside step','1',null,{estimate:30}),first=task('Do first','1',null,{estimate:30});
 const focused=decimal([...w.tasks,inside,first]);focused.messages=w.messages;f.startFocus(focused,inside.id,wed,undefined,[first.id]);validate(focused);
 const scope=f.focusScope(focused,wed);nav.setFocusIds(scope.ids,scope.first);
 try{
  assert.deepEqual(ready(nav,focused,[kit.id],{focus:nav.inFocus,first:scope.first}),['Do first','Inside step'],'Importance 9 outside the focus is not offered');
  assert.deepEqual(ready(nav,focused,[ship.id],{focus:nav.inFocus,first:scope.first}),['Do first','Inside step']);
 }finally{nav.setFocusIds(null);}
});
test('Urgency: 1000 ^ ((W + B) / (L + B)) in the owner\'s working hours, 1 without a deadline, Now ×1.5 and Later ×0.5, no guessed estimate',async()=>{
 const hours=[{weekdays:[0,1,2,3,4,5,6],from:11,to:17},{weekdays:[0,1,2,3,4,5,6],from:21,to:23}];
 assert.deepEqual(defaultStrategy().workingHours,[{weekdays:[0,1,2,3,4,5,6],from:8,to:22}]);
 const p=task('Invented area','1'),dated=task('Dated','2',p,{due:day(19,12),estimate:240}),free=task('Free','3',p),blind=task('Blind','2',p,{due:day(19,12),estimate:60,estimateDuration:'PT0S'});
 const w=decimal([p,dated,free,blind]);
 const s=slacks(w,wed,hours,new Map(),new Set(),t=>planningMinutes(t),0)(1);assert.deepEqual([s.left,s.work],[540,240]);
 {const b=slacks(w,wed,hours,new Map(),new Set(),t=>planningMinutes(t),0)(3);assert.deepEqual([b.work,b.unknown],[0,true],'no estimate: none guessed');}
 const owner=await navigation('owner-hours',{...defaultStrategy(),workingHours:hours,deadlineMargin:0}),why=(m,title)=>m.priorityWhy(offer(m,w).find(c=>c.task.title===title));
 assert.equal(why(owner,'Dated'),'Importance 2 × Urgency 131 = Priority 262');assert.equal(why(owner,'Blind'),'Importance 2 × Urgency 26 = Priority 52');assert.equal(why(owner,'Free'),'Importance 3 × Urgency 1 = Priority 3');
 assert.deepEqual(offer(owner,w).map(c=>c.task.title),['Dated','Blind','Free'],'262, 52, then 3: a deadline with no estimate still counts');
 const rule=effect=>({...defaultStrategy(),workingHours:hours,deadlineMargin:0,schedule:[{taskId:p.id,weekdays:[0,1,2,3,4,5,6],from:0,to:24,effect}]});
 assert.equal(why(await navigation('owner-now',rule(1)),'Free'),'Importance 4.5 × Urgency 1 = Priority 4.5','Now: ×1.5');
 assert.equal(why(await navigation('owner-later',rule(3)),'Free'),'Importance 1.5 × Urgency 1 = Priority 1.5','Later: ×0.5');
});
test('the why of a task out of time and of no importance is Priority 0; the last hour is 60 minutes when the clocks change',async()=>{
 assert.equal(nav.priorityWhy({importance:{m:0,s:0},urgency:1000,reason:'priority'}),'Importance 0 × Urgency 1000 = Priority 0');
 const{ago}=await import('../.test-output/completed-window.mjs');for(const at of[Date.UTC(2026,2,29,1,30),Date.UTC(2026,9,25,1,30)])assert.equal(at-ago(1,'hour',at),3600000);
});
