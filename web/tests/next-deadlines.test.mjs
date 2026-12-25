process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const{workspace,newTask}=await import('../.test-output/model.mjs');
const{nextCandidates,nextReasonText,nextWaits,emptyNextMessage,PriorityActivation,dueLabel}=await import('../.test-output/priority-navigation.mjs');
const{readinessDetails}=await import('../.test-output/readiness.mjs');
const{previewRepeat,applyRepeat,normalizeRepeat,advanceRepeats}=await import('../.test-output/repeats.mjs');
const{askLaterUntil}=await import('../.test-output/agent-exchange.mjs');
const{urgentQuestions}=await import('../.test-output/urgent-questions.mjs');
const{defaultStrategy,validateStrategy,MARGIN_CHOICES}=await import('../.test-output/strategy.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const M=60000;
const fri=(h,m=0)=>Date.UTC(2026,9,30,h,m);
const offer=(w,now,margin)=>nextCandidates(core,w,[],now,0,2,new Set(),margin);
const lines=(w,now,margin)=>offer(w,now,margin).map(c=>[c.task.title,nextReasonText(c,now,'en-GB')]);
function grant(){
 const w=workspace('empty'),report=newTask('Submit the grant report'),budget=newTask('Draft the budget',report.id),figures=newTask('Check the figures',report.id),school=newTask('Reply to the school');
 report.priority=2;report.due=fri(17);report.estimate=15;budget.priority=1000000;budget.estimate=30;figures.priority=1000000;figures.estimate=15;school.priority=1;school.estimate=15;
 w.tasks=[report,budget,figures,school];return{w,report,budget,figures,school};
}
test('B1: a deadline on a task with steps makes its steps urgent, and they say whose deadline it is',()=>{
 const{w,report}=grant();
 assert.deepEqual(lines(w,fri(14,59)),[['Reply to the school','Importance Now'],['Draft the budget','Importance Next, from Submit the grant report'],['Check the figures','Importance Next, from Submit the grant report']],'early on the Now task leads');
 // M-a (walk-through 2): the report has 60 minutes of open work (its own 15, the budget's 30, the figures' 15), so
 // with the Auto margin of that work its steps say start now from 15:00, and from 16:00 they are inside the work itself.
 const soon='Due today 17:00, from Submit the grant report · start now to finish with time to spare',left='Due today 17:00, from Submit the grant report · about 1 h of work left, so about 30 min late';
 assert.deepEqual(lines(w,fri(15)),[['Draft the budget',soon],['Check the figures',soon],['Reply to the school','Importance Now']]);
 assert.deepEqual(lines(w,fri(16,30)),[['Draft the budget',left],['Check the figures',left],['Reply to the school','Importance Now']]);
 assert.deepEqual(offer(w,fri(16,30)).map(c=>c.deadlineFrom?.id),[report.id,report.id,undefined]);
 assert.deepEqual(offer(w,fri(16,45)).map(c=>[c.task.title,c.reason]),[['Draft the budget','within-estimate'],['Check the figures','within-estimate'],['Reply to the school','priority']]);
 assert.equal(lines(w,fri(16,45))[0][1],'Due today 17:00, from Submit the grant report · about 1 h of work left, so about 45 min late');
 assert.deepEqual(lines(w,fri(18)),[['Draft the budget','Overdue since 17:00, from Submit the grant report'],['Check the figures','Overdue since 17:00, from Submit the grant report'],['Reply to the school','Importance Now']]);
});
test('M-a: the walk-through grant report says start now early enough to finish both steps, and a plain deadline still never breaks a hold',()=>{
 // Submit the grant report (Next, 15 min) is due today 17:00 with two 15-minute steps, the second needing the first.
 const w=workspace('empty'),report=newTask('Submit the grant report'),budget=newTask('Draft the budget',report.id),signatures=newTask('Collect the signatures',report.id),school=newTask('Reply to the school');
 report.priority=2;report.due=fri(17);report.estimate=15;budget.priority=2;budget.estimate=15;signatures.priority=2;signatures.estimate=15;signatures.dependencies=[budget.id];school.priority=1;school.estimate=15;
 w.tasks=[report,budget,signatures,school];
 const soon='Due today 17:00, from Submit the grant report · start now to finish with time to spare';
 // 45 minutes of work and a 45-minute Auto margin: before 15:30 the Now task leads; from 15:30 the budget comes first.
 assert.deepEqual(lines(w,fri(15,29))[0],['Reply to the school','Importance Now']);
 assert.deepEqual(lines(w,fri(15,30))[0],['Draft the budget',soon]);
 // At 16:30 and 16:45 (the walk-through's moments) 45 minutes of work no longer fit: it says how late they will finish
 // (walk-through 3), and at 16:15 they fit exactly.
 assert.deepEqual(lines(w,fri(16,30))[0],['Draft the budget','Due today 17:00, from Submit the grant report · about 45 min of work left, so about 15 min late']);
 assert.deepEqual(lines(w,fri(16,45))[0],['Draft the budget','Due today 17:00, from Submit the grant report · about 45 min of work left, so about 30 min late']);
 assert.deepEqual(lines(w,fri(16,15))[0],['Draft the budget','Due today 17:00, from Submit the grant report · about 45 min of work left, start now to finish in time']);
 // With the budget done, 30 minutes remain: the signatures say start now from 16:00.
 budget.state='done';
 assert.deepEqual(lines(w,fri(15,59))[0],['Reply to the school','Importance Now']);
 assert.deepEqual(lines(w,fri(16))[0],['Collect the signatures',soon]);
 // A plain deadline never breaks a hold, even inside its work.
 signatures.holdUntil=fri(18);assert.deepEqual(offer(w,fri(16,40)).map(c=>c.task.title),['Reply to the school']);assert.equal(nextWaits(core,w,[],fri(16,40)).get(signatures.id),'held');
});
test('B1: a step\'s own earlier deadline wins; a done parent passes none on; a deep outline inherits iteratively',()=>{
 const{w,report,figures}=grant();figures.due=fri(16);
 assert.deepEqual(lines(w,fri(16,30))[0],['Check the figures','Overdue since 16:00']);
 figures.due=null;report.state='done';assert.ok(offer(w,fri(18)).every(c=>c.reason==='priority'||c.reason==='quick'),'nothing is urgent under a done parent');
 const deep=workspace('empty'),chain=[newTask('Root')];chain[0].priority=3;chain[0].due=fri(9);for(let i=1;i<5000;i++)chain.push(newTask(`Step ${i}`,chain[i-1].id));
 const loose=newTask('Loose Now task');loose.priority=1;deep.tasks=[...chain,loose];
 assert.deepEqual(offer(deep,fri(10)).map(c=>[c.task.title,c.reason,c.deadlineFrom?.title]),[['Step 4999','overdue','Root'],['Loose Now task','priority',undefined]]);
});
test('B1 and M3: a hard deadline still reaches steps by its earlier latest start, and once that has passed it reads Overdue since',()=>{
 const{w,report}=grant();delete report.due;report.hardDeadline=fri(17);
 // The report's own 15 minutes come after its steps, so both steps are needed by 16:45.
 assert.deepEqual(lines(w,fri(16,30)).slice(0,2),[['Draft the budget','Needed by today 16:45 for Submit the grant report'],['Check the figures','Needed by today 16:45 for Submit the grant report']]);
 assert.deepEqual(offer(w,fri(17,30)).map(c=>c.reason),['needed-overdue','needed-overdue','priority']);
 assert.deepEqual(lines(w,fri(17,30)).slice(0,2),[['Draft the budget','Overdue since 16:45 for Submit the grant report'],['Check the figures','Overdue since 16:45 for Submit the grant report']]);
 for(const[,text]of lines(w,fri(17,30)))assert.doesNotMatch(text,/Needed by/,'never needed-by in the past');
 // A blocker of a deadline task says the same once its derived date has passed; the deadline task itself says Overdue since.
 const v=workspace('empty'),visa=newTask('Send the visa form'),photo=newTask('Get a passport photo');visa.hardDeadline=fri(12);visa.estimate=30;visa.priority=2;visa.dependencies=[photo.id];photo.priority=3;photo.estimate=20;v.tasks=[visa,photo];
 assert.deepEqual(lines(v,fri(12,15)),[['Get a passport photo','Overdue since 11:30 for Send the visa form']]);
 photo.state='done';assert.deepEqual(lines(v,fri(12,15)),[['Send the visa form','Overdue since 12:00']]);
});
test('M2: a single task due 11:00 with 15 minutes of work is offered from 10:30, before a Now task',()=>{
 const w=workspace('empty'),call=newTask('Call the plumber'),tidy=newTask('Tidy the desk');call.priority=3;call.estimate=15;call.due=fri(11);tidy.priority=1;tidy.estimate=15;w.tasks=[tidy,call];
 assert.deepEqual(lines(w,fri(10,44)),[['Call the plumber','Due today 11:00 · start now to finish with time to spare'],['Tidy the desk','Importance Now']]);
 assert.equal(offer(w,fri(10,30))[0].task.id,call.id,'the 15-minute margin starts at 10:30');
 assert.equal(offer(w,fri(10,29))[0].task.id,tidy.id);
 // From 10:46 its 15 minutes no longer fit (walk-through 3, M-a).
 assert.deepEqual(lines(w,fri(10,46))[0],['Call the plumber','Due today 11:00 · about 15 min of work, so about 1 min late']);
 // With no margin the old rule returns: only from the latest start, 10:45.
 assert.equal(offer(w,fri(10,44),0)[0].task.id,tidy.id);assert.deepEqual(offer(w,fri(10,45),0).map(c=>c.reason),['within-estimate','priority']);
 // Fixed margins from Strategy: 2 h brings it forward to 08:45, a day to the day before.
 assert.equal(offer(w,fri(8,45),120)[0].task.id,call.id);assert.equal(offer(w,fri(8,44),120)[0].task.id,tidy.id);
 assert.equal(offer(w,fri(10,45)-24*60*M,1440)[0].task.id,call.id);
 // Auto takes a longer task's estimate, up to a day.
 call.estimate=180;assert.equal(offer(w,fri(5))[0].task.id,call.id);assert.equal(offer(w,fri(4,59))[0].task.id,tidy.id);
});
test('the Strategy margin is Auto by default, accepts only its choices, and loads Auto for a strategy saved before it',()=>{
 assert.equal(defaultStrategy().deadlineMargin,'auto');assert.deepEqual([...MARGIN_CHOICES],['auto',0,30,120,1440]);
 const{deadlineMargin,...older}=defaultStrategy();assert.equal(validateStrategy(older).deadlineMargin,'auto');
 for(const m of MARGIN_CHOICES)assert.equal(validateStrategy({...defaultStrategy(),deadlineMargin:m}).deadlineMargin,m);
 for(const m of[15,'0',-30,2880])assert.throws(()=>validateStrategy({...defaultStrategy(),deadlineMargin:m}),/Start deadline work early/);
});
test('M7: Later on an agent question holds it until 09:00 tomorrow, and a deferred question is never a quick win',()=>{
 const now=Date.UTC(2026,9,29,15),w=workspace('empty'),project=newTask('Export the report'),question=newTask('Which date format should the export use?',project.id),mine=newTask('Book the venue');
 project.priority=2;project.tags=['agent:claude'];question.priority=2;question.estimate=1;question.kind='agent-ask';question.agentAsk={id:'ask-1',default:'ISO 8601',order:1,estimateMinutes:1,remainingMinutes:45,reversible:true,blocking:true};mine.priority=2;mine.estimate=15;
 w.tasks=[project,question,mine];
 assert.deepEqual(offer(w,now).map(c=>[c.task.title,c.reason]),[['Which date format should the export use?','quick'],['Book the venue','priority']],'before Later it is a 1-minute quick win');
 question.holdUntil=askLaterUntil(now);assert.equal(new Date(question.holdUntil).toISOString(),'2026-10-30T09:00:00.000Z');
 // Three presses of My next task, as the walk-through did: the question never comes back.
 const activation=new PriorityActivation();let selected=null;
 for(let press=0;press<3;press++){const at=now+press*1000,chosen=activation.choose(offer(w,at).map(c=>c.task),selected,'v',at);assert.notEqual(chosen?.id,question.id,`press ${press+1}`);selected=chosen?.id??null;}
 assert.equal(nextWaits(core,w,[],now).get(question.id),'held');
 assert.deepEqual(offer(w,Date.UTC(2026,9,30,8,59)).map(c=>c.task.title),['Book the venue'],'08:59 tomorrow');
 // From 09:00 it shows again, by its priority and outline place, not as a quick win.
 assert.deepEqual(offer(w,Date.UTC(2026,9,30,9)).map(c=>[c.task.title,c.reason]),[['Which date format should the export use?','priority'],['Book the venue','priority']]);
 assert.equal(nextReasonText(offer(w,Date.UTC(2026,9,30,9))[0]),'Importance Next');
 assert.equal(new Date(askLaterUntil(Date.UTC(2026,9,24,20))).toISOString(),'2026-10-25T09:00:00.000Z');
});
test('a hold yields to a Fixed deadline: a put-off question comes back when its latest start with the margin arrives, and notifies',()=>{
 const later=Date.UTC(2026,9,29,15),w=workspace('empty'),project=newTask('Export the report'),question=newTask('Which date format should the export use?',project.id),mine=newTask('Book the venue');
 project.priority=2;project.estimate=60;project.hardDeadline=Date.UTC(2026,9,29,20);question.estimate=1;question.kind='agent-ask';question.agentAsk={id:'ask-2',default:'ISO 8601',order:1,estimateMinutes:1,remainingMinutes:45,reversible:true,blocking:true};mine.priority=1;mine.estimate=15;
 w.tasks=[project,question,mine];question.holdUntil=askLaterUntil(later);
 // Needed by 19:00 (the report's hour comes after it), with 61 minutes of work on the path as its margin; a put-off
 // question's own minute counts as unknown, so it is urgent from 17:59.
 const at=(h,m)=>Date.UTC(2026,9,29,h,m);
 assert.deepEqual(offer(w,at(17,58)).map(c=>c.task.title),['Book the venue']);assert.equal(nextWaits(core,w,[],at(17,58)).get(question.id),'held');
 assert.deepEqual(urgentQuestions(core,w,[],at(17,58),'en-GB'),[]);
 assert.deepEqual(lines(w,at(17,59)),[['Which date format should the export use?','Put off until tomorrow 09:00, but needed by today 19:00 for Export the report'],['Book the venue','Importance Now']]);
 assert.equal(nextWaits(core,w,[],at(17,59)).has(question.id),false);
 assert.deepEqual(urgentQuestions(core,w,[],at(17,59),'en-GB').map(u=>u.body),['Put off until tomorrow 09:00, but needed by today 19:00 for Export the report'],'and it notifies');
 assert.equal(offer(w,at(19,30))[0].reason,'needed-overdue');
 // A plain deadline above it never breaks the hold, even overdue.
 delete project.hardDeadline;project.due=Date.UTC(2026,9,29,20);
 assert.deepEqual(offer(w,at(21,0)).map(c=>c.task.title),['Book the venue']);assert.equal(nextWaits(core,w,[],at(21,0)).get(question.id),'held');
});
test('a task set aside for an hour comes back for its own Fixed deadline, overdue or inside its margin, but not for a plain one',()=>{
 const w=workspace('empty'),permit=newTask('Renew the parking permit'),tidy=newTask('Tidy the desk');permit.priority=3;permit.estimate=15;permit.hardDeadline=fri(11);permit.holdUntil=fri(12);tidy.priority=1;w.tasks=[permit,tidy];
 assert.equal(offer(w,fri(10,29))[0].task.id,tidy.id);
 assert.deepEqual(lines(w,fri(10,30))[0],['Renew the parking permit','Put off until 12:00, but due today 11:00 · start now to finish with time to spare']);
 assert.deepEqual(lines(w,fri(11,15))[0],['Renew the parking permit','Put off until 12:00, but overdue since 11:00']);
 assert.equal(offer(w,fri(10,44),0)[0].task.id,tidy.id,'with no margin, only from the latest start');
 delete permit.hardDeadline;permit.due=fri(11);assert.deepEqual(offer(w,fri(11,15)).map(c=>c.task.id),[tidy.id]);
});
// Beta Start (task card): the field writes holdUntil, and a cleared field writes 0.
test('a Start in the future keeps the task out of My next task, clearing it brings it back, and a Start already passed changes nothing',()=>{
 const w=workspace('empty'),badges=newTask('Make name badges'),tidy=newTask('Tidy the desk');badges.priority=1;tidy.priority=3;w.tasks=[badges,tidy];
 const titles=now=>offer(w,now).map(c=>c.task.title),before=titles(fri(10));assert.equal(before[0],'Make name badges');
 badges.holdUntil=fri(12)+86400000;assert.deepEqual(titles(fri(10)),['Tidy the desk'],'held until registrations close tomorrow at 12:00');assert.equal(nextWaits(core,w,[],fri(10)).get(badges.id),'held');
 assert.deepEqual(titles(fri(12)+86400000),before,'offered again from the start');
 badges.holdUntil=0;assert.deepEqual(titles(fri(10)),before,'cleared');
 badges.holdUntil=fri(9);assert.deepEqual(titles(fri(10)),before,'a start in the past');
});
