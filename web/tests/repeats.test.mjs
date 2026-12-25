import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{declareFeatures,workspace,newTask,validate}from'../.test-output/model.mjs';
import{deleteTasks}from'../.test-output/task-delete.mjs';
import{completionPreview,applyCompletion,skipOccurrence}from'../.test-output/completion.mjs';
import{recordStep,applyStep}from'../.test-output/undo-history.mjs';
import{normalizeRepeat,validateRepeatRule,nextOccurrence,nextAfterCompletion,occurrenceEnd,occurrenceText,ruleText,repeatLabel,spanText,localInstant,previewRepeat,applyRepeat,applyAgentRepeat,mapNativeRepeat,occurrenceDue}from'../.test-output/repeats.mjs';
import{mergeWorkspaces}from'../.test-output/merge.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const iso=ms=>new Date(ms).toISOString(),day=ms=>iso(ms).slice(0,10);
const agenda={every:2,unit:'week',weekdays:['fri'],time:'09:00',timeZone:'Europe/London',starts:'2026-10-02'};
function series(rule,after=0,limit=20){const out=[];let o={at:after,index:0};while(out.length<limit&&(o=nextOccurrence(rule,o.at,o.index)))out.push(o);return out;}
function free(title='Check the meeting agenda'){const w=workspace('empty');w.tasks=[newTask(title)];return w;}
const complete=(w,id,at)=>applyCompletion(core,w,completionPreview(w,id),'task',at);

test('every 2nd Friday keeps 09:00 local across BST to GMT and the span marks the change with an absolute duration',()=>{
 const rule=normalizeRepeat(agenda);assert.equal(ruleText(rule),'Every 2 weeks on Friday at 09:00');
 assert.deepEqual(series(rule,Date.parse('2026-10-01T00:00:00Z'),4).map(o=>[o.index,iso(o.at)]),[[1,'2026-10-02T08:00:00.000Z'],[2,'2026-10-16T08:00:00.000Z'],[3,'2026-10-30T09:00:00.000Z'],[4,'2026-11-13T09:00:00.000Z']]);
 // Walk-through 3, N4: an occurrence shows when it is due (the end of its day, its end time, or the person's own due
 // time), and its start only as "starts".
 assert.equal(occurrenceText(rule,Date.parse('2026-10-16T08:00:00Z')),'Fri 16 Oct 2026, due by 23:59 BST · starts 09:00');assert.equal(occurrenceText(rule,Date.parse('2026-10-30T09:00:00Z')),'Fri 30 Oct 2026, due by 23:59 GMT · starts 09:00');
 assert.equal(occurrenceText(rule,Date.parse('2026-10-30T09:00:00Z'),Date.parse('2026-10-30T17:00:00Z')),'Fri 30 Oct 2026, due by 17:00 GMT · starts 09:00');
 const late=normalizeRepeat({unit:'day',time:'22:00',endTime:'01:00',timeZone:'Europe/London',starts:'2026-10-30'});
 assert.equal(occurrenceText(late,nextOccurrence(late,Date.parse('2026-10-30T00:00:00Z')).at),'Sat 31 Oct 2026, due by 01:00 GMT · starts Fri 30 Oct 2026, 22:00 (3 h)');
 const night=normalizeRepeat({unit:'day',time:'00:30',endTime:'03:00',timeZone:'Europe/London',starts:'2026-10-25'}),at=nextOccurrence(night,0).at,end=occurrenceEnd(night,at);
 assert.equal(end-at,3.5*3600000);assert.equal(spanText(at,end,'Europe/London'),'00:30 BST to 03:00 GMT');assert.equal(occurrenceText(night,at),'Sun 25 Oct 2026, due by 03:00 GMT · starts 00:30 BST (3 h 30 min, clocks change)');
 // A span over two days names the end date; the duration is still end minus start in absolute time.
 const bst=localInstant('2026-10-24','08:00','Europe/London'),gmt=localInstant('2026-10-25','09:00','Europe/London');assert.equal(spanText(bst,gmt,'Europe/London'),'08:00 BST to Sun 25 Oct 2026, 09:00 GMT');assert.equal(gmt-bst,26*3600000);
 assert.equal(iso(localInstant('2026-03-29','01:30','Europe/London')),'2026-03-29T01:30:00.000Z','a missing spring-forward time moves forward by the gap');
 assert.equal(iso(localInstant('2026-10-25','01:30','Europe/London')),'2026-10-25T00:30:00.000Z','a repeated fall-back time uses the first');
});

test('month ends: the 31st skips short months, last day lands on every month end, and nth weekday skips months without it',()=>{
 assert.deepEqual(series(normalizeRepeat({unit:'month',monthDay:31,time:'09:00',timeZone:'UTC',starts:'2026-01-31'}),0,6).map(o=>day(o.at)+'#'+o.index),['2026-01-31#1','2026-03-31#2','2026-05-31#3','2026-07-31#4','2026-08-31#5','2026-10-31#6']);
 assert.deepEqual(series(normalizeRepeat({unit:'month',monthDay:-1,time:'09:00',timeZone:'UTC',starts:'2028-01-15'}),0,3).map(o=>day(o.at)),['2028-01-31','2028-02-29','2028-03-31']);
 assert.deepEqual(series(normalizeRepeat({unit:'month',nthWeekday:{n:2,weekday:'fri'},time:'09:00',timeZone:'Europe/London',starts:'2026-10-01'}),0,3).map(o=>day(o.at)),['2026-10-09','2026-11-13','2026-12-11']);
 assert.deepEqual(series(normalizeRepeat({unit:'month',nthWeekday:{n:5,weekday:'fri'},time:'09:00',timeZone:'UTC',starts:'2026-01-01'}),0,3).map(o=>day(o.at)),['2026-01-30','2026-05-29','2026-07-31']);
 assert.deepEqual(series(normalizeRepeat({unit:'month',every:3,nthWeekday:{n:-1,weekday:'mon'},time:'09:00',timeZone:'UTC',starts:'2026-01-01'}),0,3).map(o=>day(o.at)),['2026-01-26','2026-04-27','2026-07-27']);
 assert.equal(ruleText(normalizeRepeat({unit:'month',nthWeekday:{n:-1,weekday:'fri'},time:'17:00',timeZone:'UTC',starts:'2026-01-01'})),'Every month on the last Friday at 17:00');
});

test('ends by count and by date; weekly periods count from the start week and indices stay exact when jumping ahead',()=>{
 const counted=normalizeRepeat({unit:'week',weekdays:['mon','thu'],time:'08:00',timeZone:'UTC',starts:'2026-01-01',ends:{after:3}});
 assert.deepEqual(series(counted).map(o=>day(o.at)+'#'+o.index),['2026-01-01#1','2026-01-05#2','2026-01-08#3']);assert.equal(ruleText(counted),'Every week on Monday and Thursday at 08:00, 3 times');
 const dated=normalizeRepeat({unit:'day',every:10,time:'08:00',timeZone:'UTC',starts:'2026-01-01',ends:{on:'2026-01-21'}});assert.deepEqual(series(dated).map(o=>day(o.at)),['2026-01-01','2026-01-11','2026-01-21']);
 const weekly=normalizeRepeat({unit:'week',every:2,weekdays:['tue','fri'],time:'08:00',timeZone:'UTC',starts:'2026-01-02'}),all=series(weekly,0,60),late=nextOccurrence(weekly,all[40].at-1,0);assert.deepEqual(late,all[40]);
 assert.deepEqual(all.slice(0,3).map(o=>day(o.at)),['2026-01-02','2026-01-13','2026-01-16']);
 assert.equal(nextOccurrence(counted,Date.parse('2026-02-01T00:00:00Z')),null);
});

test('strict rule validation and agent normalisation fill only the documented defaults',()=>{
 for(const bad of[{...agenda,every:0},{...agenda,every:1001},{...agenda,unit:'year'},{...agenda,weekdays:[]},{...agenda,weekdays:['fri','mon']},{...agenda,weekdays:['fri','fri']},{...agenda,time:'9:00'},{...agenda,timeZone:'Mars/Olympus'},{...agenda,starts:'2026-02-30'},{...agenda,ends:{after:0}},{...agenda,ends:{on:'2026-01-01'}},{...agenda,monthDay:3},{...agenda,extra:1},{every:1,unit:'month',time:'09:00',timeZone:'UTC',starts:'2026-01-01'},{every:1,unit:'month',monthDay:32,time:'09:00',timeZone:'UTC',starts:'2026-01-01'}])assert.throws(()=>validateRepeatRule(bad),/^Error: Repeat: .* Saved work is unchanged\.$/,JSON.stringify(bad));
 assert.deepEqual(normalizeRepeat({unit:'week',weekdays:['fri','mon'],time:'09:00',timeZone:'UTC'},Date.parse('2026-11-04T12:00:00Z')),{every:1,unit:'week',weekdays:['mon','fri'],time:'09:00',timeZone:'UTC',starts:'2026-11-04'});
 assert.deepEqual(normalizeRepeat({unit:'month',time:'09:00',timeZone:'UTC',starts:'2026-11-17',endTime:''}),{every:1,unit:'month',monthDay:17,time:'09:00',timeZone:'UTC',starts:'2026-11-17'});
});

test('setting a repeat makes the task the first occurrence; completing adds exactly one next occurrence that waits for its day',()=>{
 const now=Date.parse('2026-10-20T12:00:00Z'),w=free(),id=w.tasks[0].id;w.tasks[0].action='Read the agenda and add one item';w.tasks[0].priority=1;
 const before=structuredClone(w),p=previewRepeat(w,id,normalizeRepeat(agenda),now);assert.deepEqual(w,before);assert.equal(iso(p.first.at),'2026-10-30T09:00:00.000Z');
 const set=applyRepeat(w,p);assert.equal(set.version,2);assert.ok(set.requiredFeatures.includes('web-repeats-v1'));const t=set.tasks[0];assert.equal(t.due,p.first.at);assert.equal(iso(t.holdUntil),'2026-10-30T00:00:00.000Z');assert.equal(t.repeat.index,3);
 assert.equal(applyRepeat(set,previewRepeat(set,id,normalizeRepeat(agenda),now)),null);
 const done=complete(set,id,Date.parse('2026-10-30T10:00:00Z'));assert.equal(done.tasks.length,2);const[old,next]=done.tasks;
 assert.equal(old.state,'done');assert.equal(old.repeat.index,3);assert.equal(next.state,'open');assert.equal(next.repeat.series,old.repeat.series);assert.equal(next.repeat.index,4);assert.equal(iso(next.due),'2026-11-13T09:00:00.000Z');assert.equal(iso(next.holdUntil),'2026-11-13T00:00:00.000Z');
 assert.equal(next.action,old.action);assert.equal(next.priority,1);assert.deepEqual(next.dependencies,[]);assert.notEqual(next.id,old.id);
 // Completing late never creates the missed occurrences: the next one is after both the occurrence and the completion.
 const late=complete(done,next.id,Date.parse('2026-12-02T10:00:00Z')),newest=late.tasks.find(t=>t.state==='open');assert.equal(late.tasks.length,3);assert.equal(iso(newest.due),'2026-12-11T09:00:00.000Z');assert.equal(newest.repeat.index,6);
});

test('one open occurrence: abandon ends the series, skip adds the next, reopen of an older occurrence is refused, and validation rejects two open',()=>{
 const now=Date.parse('2026-10-20T12:00:00Z'),w=free(),id=w.tasks[0].id,set=applyRepeat(w,previewRepeat(w,id,normalizeRepeat(agenda),now));
 const abandoned=applyCompletion(core,set,completionPreview(set,id),'abandon',now);assert.equal(abandoned.tasks.length,1);assert.equal(abandoned.tasks[0].state,'dropped');
 const resumed=applyCompletion(core,abandoned,completionPreview(abandoned,id),'reopen',now);assert.equal(resumed.tasks[0].state,'open');
 const skipped=skipOccurrence(core,set,completionPreview(set,id),now);assert.equal(skipped.tasks.length,2);assert.equal(skipped.tasks[0].state,'dropped');assert.equal(skipped.tasks[0].repeat.skipped,true);assert.equal(skipped.tasks[1].repeat.index,4);
 assert.equal(skipped.taskOperations.at(-1).kind,'abandon');
 const done=complete(set,id,now),next=done.tasks[1];
 const undone=applyCompletion(core,done,completionPreview(done,id),'reopen',now);assert.deepEqual(undone.tasks.map(t=>[t.id,t.state]),[[id,'open']]);
 assert.equal(complete(undone,id,now).tasks.filter(t=>t.state==='open').length,1,'completing again adds one next occurrence');
 for(const touch of[w=>{w.tasks[1].title='Check the agenda and the minutes'},w=>{w.tasks[1].priority=3},w=>{w.entries.push({id:'e1',taskId:next.id,start:now,end:now+60000})},w=>{w.tasks.push({...newTask('A step',next.id)})}]){
  const used=structuredClone(done);touch(used);assert.throws(()=>applyCompletion(core,used,completionPreview(used,id),'reopen',now),/already open and has been used/);}
 const later=complete(done,next.id,now);assert.throws(()=>applyCompletion(core,later,completionPreview(later,id),'reopen',now),/next occurrence is already open\. /,'an older occurrence is never reopened beside the open one');
 assert.throws(()=>skipOccurrence(core,done,completionPreview(done,id),now),/Only the open occurrence/);
 const two=structuredClone(done);two.tasks[0].state='open';assert.throws(()=>validate(two),/only one open occurrence/);
 const dup=structuredClone(done);dup.tasks[1].repeat.index=dup.tasks[0].repeat.index;assert.throws(()=>validate(dup),/same occurrence/);
 // A reopened done occurrence cannot generate twice: once the newer one closes, only the newest generates.
 const again=complete(done,done.tasks[1].id,now);assert.equal(again.tasks.filter(t=>t.state==='open').length,1);
 const counted=applyRepeat(w,previewRepeat(w,id,normalizeRepeat({...agenda,ends:{after:3}}),now)),last=complete(counted,id,now);assert.equal(last.tasks.length,1,'no occurrence after the count ends');
 const v1=structuredClone(done);v1.version=1;delete v1.requiredFeatures;assert.throws(()=>validate(v1),/require workspace schema version 2/);
});

test('agent seam validates and applies a repeat object; refused input leaves the workspace unchanged',async()=>{
 const now=Date.parse('2026-11-02T08:00:00Z'),w=free(),id=w.tasks[0].id,before=structuredClone(w);
 const saved=applyAgentRepeat(w,id,{every:2,unit:'week',weekdays:['fri'],time:'09:00',timeZone:'Europe/London'},now);assert.deepEqual(w,before);
 assert.deepEqual(saved.tasks[0].repeat.rule,{every:2,unit:'week',weekdays:['fri'],time:'09:00',timeZone:'Europe/London',starts:'2026-11-02'});assert.equal(iso(saved.tasks[0].due),'2026-11-06T09:00:00.000Z');
 assert.throws(()=>applyAgentRepeat(w,id,{unit:'week',time:'25:00',timeZone:'Europe/London'},now),/HH:MM/);assert.throws(()=>applyAgentRepeat(w,'missing',{unit:'day',time:'09:00',timeZone:'UTC'},now),/missing/);
 const cleared=applyAgentRepeat(saved,id,null,now);assert.equal(cleared.tasks[0].repeat,undefined);
 const{validateWorkspaceFeatures}=await import('./fixtures/workspace-v2-guard-47cf60c.mjs');assert.throws(()=>validateWorkspaceFeatures(saved),/Unsupported workspace requirements/);
 const{backup,restore}=await import('../.test-output/storage.mjs');assert.deepEqual(await restore(await backup(saved)),saved);
});

test('a Sunday week start on a two-weekly Mac rule is refused unless the one weekday is the start day',()=>{
 const sunday='2026-01-04T09:00:00.000Z';
 assert.match(mapNativeRepeat({repeat_mode:'fixed',rrule:'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;WKST=SU'},sunday).reason,/other than Monday/);
 assert.deepEqual(mapNativeRepeat({repeat_mode:'fixed',rrule:'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU;WKST=SU'},sunday).rule.weekdays,['sun']);
 assert.deepEqual(mapNativeRepeat({repeat_mode:'fixed',rrule:'FREQ=WEEKLY;INTERVAL=2;WKST=SU'},sunday).rule.weekdays,['sun']);
});

test('an occurrence whose due time would pass the last supported instant is not offered',()=>{
 const late={unit:'day',time:'00:00',timeZone:'America/Los_Angeles',starts:'9999-12-31'};
 assert.equal(nextOccurrence(normalizeRepeat(late),Date.parse('9999-12-30T00:00:00Z')),null,'its end of day is in year 10000');
 assert.equal(nextOccurrence(normalizeRepeat({...late,endTime:'00:00'}),Date.parse('9999-12-30T00:00:00Z')),null,'so is an end time the next day');
 assert.ok(nextOccurrence(normalizeRepeat({...late,timeZone:'UTC',starts:'9999-12-30'}),Date.parse('9999-12-29T00:00:00Z')),'an earlier day still repeats');
});

test('imported Mac rules map where the design says so and the rest stay read-only with a reason',()=>{
 const start='2026-01-06T08:00:00.000Z';
 assert.deepEqual(mapNativeRepeat({repeat_mode:'fixed',rrule:'FREQ=MONTHLY;BYDAY=3TU;UNTIL=20260519T080000Z'},start),{rule:{every:1,unit:'month',nthWeekday:{n:3,weekday:'tue'},time:'08:00',timeZone:'UTC',starts:'2026-01-06',ends:{on:'2026-05-19'}}});
 assert.deepEqual(mapNativeRepeat({repeat_mode:'fixed',rrule:'FREQ=MONTHLY;BYDAY=3TU;UNTIL=20260519T075959Z'},start).rule.ends,{on:'2026-05-18'},'UNTIL before the time of day excludes that date');
 assert.deepEqual(mapNativeRepeat({repeat_mode:'fixed',rrule:'FREQ=WEEKLY;INTERVAL=2;BYDAY=FR,MO;WKST=MO;COUNT=10'},start).rule,{every:2,unit:'week',weekdays:['mon','fri'],time:'08:00',timeZone:'UTC',starts:'2026-01-06',ends:{after:10}});
 assert.deepEqual(mapNativeRepeat({repeat_mode:'fixed',rrule:'FREQ=WEEKLY'},start).rule.weekdays,['tue']);
 assert.equal(mapNativeRepeat({repeat_mode:'fixed',rrule:'FREQ=MONTHLY;BYMONTHDAY=-1'},start).rule.monthDay,-1);
 assert.equal(mapNativeRepeat({repeat_mode:'fixed',rrule:'FREQ=DAILY;INTERVAL=3'},start).rule.every,3);
 const mapped=mapNativeRepeat({repeat_mode:'fixed',rrule:'FREQ=MONTHLY;BYDAY=3TU'},start).rule;assert.deepEqual(series(mapped,0,3).map(o=>iso(o.at)),['2026-01-20T08:00:00.000Z','2026-02-17T08:00:00.000Z','2026-03-17T08:00:00.000Z'],'same instants as the rrule-validation spike case 1');
 for(const[fields,s,reason]of[[{repeat_mode:'after_completion',repeat_interval:'P7D'},start,/after you complete it/],[{repeat_mode:'fixed',rrule:'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29'},start,/BYMONTH/],[{repeat_mode:'fixed',rrule:'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1'},start,/BYSETPOS/],[{repeat_mode:'fixed',rrule:'FREQ=YEARLY'},start,/yearly/],[{repeat_mode:'fixed',rrule:'FREQ=MONTHLY;BYDAY=FR'},start,/every such weekday/],[{repeat_mode:'fixed',rrule:'FREQ=MONTHLY;BYMONTHDAY=1,15'},start,/more than one day/],[{repeat_mode:'fixed',rrule:'FREQ=DAILY;BYDAY=MO'},start,/daily rule/],[{repeat_mode:'fixed',rrule:'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=SU'},start,/other than Monday/],[{repeat_mode:'fixed',rrule:'FREQ=WEEKLY;BYDAY=constructor'},start,/weekday/],[{repeat_mode:'fixed',rrule:'FREQ=constructor'},start,/daily, weekly or monthly/],[{repeat_mode:'fixed',rrule:'FREQ=DAILY'},undefined,/whole minute/],[{repeat_mode:'fixed',rrule:'FREQ=DAILY'},'2026-01-06T08:00:30.000Z',/whole minute/],[{repeat_mode:'fixed',rrule:'FREQ=DAILY;COUNT=2;UNTIL=20260519T080000Z'},start,/both/]])assert.match(mapNativeRepeat(fields,s).reason,reason,JSON.stringify(fields));
});

test('changing the rule of a repeat with history starts a new series; the same rule continues after the highest occurrence',()=>{
 const weekly={unit:'week',weekdays:['mon'],time:'09:00',timeZone:'UTC',starts:'2026-01-05'},w=free(),id=w.tasks[0].id;
 let s=applyRepeat(w,previewRepeat(w,id,normalizeRepeat(weekly),Date.parse('2026-01-01T00:00:00Z')));
 for(const at of['2026-01-05T10:00:00Z','2026-01-12T10:00:00Z','2026-01-19T10:00:00Z']){const open=s.tasks.find(t=>t.state==='open');s=complete(s,open.id,Date.parse(at));}
 const open=s.tasks.find(t=>t.state==='open'),old=open.repeat.series;assert.deepEqual([open.repeat.index,day(open.due)],[4,'2026-01-26']);
 // Every 2 weeks from the same start numbers 2 February as 3, which a closed occurrence of the old series holds.
 const now=Date.parse('2026-01-20T12:00:00Z'),changed=applyRepeat(s,previewRepeat(s,open.id,normalizeRepeat({...weekly,every:2}),now)),moved=changed.tasks.find(t=>t.id===open.id);
 assert.notEqual(moved.repeat.series,old,'a new series');assert.deepEqual([moved.repeat.index,day(moved.due)],[3,'2026-02-02']);
 assert.deepEqual(changed.tasks.filter(t=>t.repeat.series===old).map(t=>[t.repeat.index,t.state]),[[1,'done'],[2,'done'],[3,'done']],'the old series keeps its history');
 const next=complete(changed,open.id,Date.parse('2026-02-02T10:00:00Z')).tasks.find(t=>t.state==='open');assert.deepEqual([next.repeat.series,next.repeat.index,day(next.due)],[moved.repeat.series,4,'2026-02-16'],'the new series goes on');
 // Monthly from the same start would have numbered below the closed ones, and the series would have stopped without a word.
 const monthly=applyRepeat(s,previewRepeat(s,open.id,normalizeRepeat({...weekly,unit:'month',weekdays:undefined,monthDay:5}),now)),m=monthly.tasks.find(t=>t.id===open.id);
 assert.notEqual(m.repeat.series,old);assert.equal(complete(monthly,m.id,Date.parse('2026-02-05T10:00:00Z')).tasks.filter(t=>t.state==='open').length,1,'completing it adds the next one');
 // The same rule keeps the series and numbers after the highest occurrence, even before that occurrence's date.
 const early=free(),eid=early.tasks[0].id,daily={unit:'day',time:'09:00',timeZone:'UTC',starts:'2026-01-01'};
 let e=applyRepeat(early,previewRepeat(early,eid,normalizeRepeat(daily),Date.parse('2026-01-01T00:00:00Z')));e=complete(e,eid,Date.parse('2026-01-01T08:00:00Z'));
 const second=e.tasks.find(t=>t.state==='open'),p=previewRepeat(e,second.id,normalizeRepeat(daily),Date.parse('2026-01-01T08:30:00Z'));
 assert.deepEqual([p.first.index,day(p.first.at)],[2,'2026-01-02'],'not occurrence 1 again');assert.equal(applyRepeat(e,p),null,'nothing to change');
 const shifted=applyRepeat(e,previewRepeat(e,second.id,normalizeRepeat({...daily,time:'10:00'}),Date.parse('2026-01-01T08:30:00Z')));assert.notEqual(shifted.tasks.find(t=>t.id===second.id).repeat.series,second.repeat.series);
});
// Finding 7: a skipped occurrence that is reopened is an ordinary occurrence again.
test('reopening a skipped occurrence clears skipped, so completing or abandoning it is labelled as such',()=>{
 const now=Date.parse('2026-10-20T12:00:00Z'),w=free(),id=w.tasks[0].id,set=applyRepeat(w,previewRepeat(w,id,normalizeRepeat(agenda),now));
 const skipped=skipOccurrence(core,set,completionPreview(set,id),now);assert.equal(skipped.tasks[0].repeat.skipped,true);
 const reopened=applyCompletion(core,skipped,completionPreview(skipped,id),'reopen',now);
 assert.deepEqual(reopened.tasks.map(t=>[t.id,t.state]),[[id,'open']],'the untouched next one is taken back');assert.equal('skipped'in reopened.tasks[0].repeat,false);
 const done=complete(reopened,id,now);assert.equal(done.tasks[0].state,'done');assert.equal(done.tasks[0].repeat.skipped,undefined);
 const abandoned=applyCompletion(core,reopened,completionPreview(reopened,id),'abandon',now);assert.equal(abandoned.tasks[0].repeat.skipped,undefined);assert.equal(abandoned.tasks.length,1,'abandon still ends the repeat');
});

test('round 6, N1: a repeat kept from a Friday 09:00 deadline stays due by 09:00 and offered; completing adds next Friday due by 09:00',()=>{
 const now=Date.parse('2026-11-05T12:00:00Z'),deadline=Date.parse('2026-11-06T09:00:00Z'),w=free(),id=w.tasks[0].id;w.tasks[0].due=deadline;
 const rule=normalizeRepeat({unit:'week',weekdays:['fri'],time:'00:00',endTime:'09:00',timeZone:'Europe/London',starts:'2026-11-06'});
 const set=applyRepeat(w,previewRepeat(w,id,rule,now-9*3600000),true),t=set.tasks[0];
 assert.equal(iso(t.repeat.at),'2026-11-06T00:00:00.000Z');assert.equal(t.due,deadline,'the stored deadline is the person\'s');assert.equal(occurrenceDue(t),deadline);assert.equal(t.holdUntil,0,'not set aside');
 assert.equal(occurrenceText(rule,t.repeat.at,occurrenceDue(t)),'Fri 6 Nov 2026, due by 09:00 GMT · starts 00:00 (9 h)');
 const late=Date.parse('2026-11-06T10:00:00Z'),done=complete(set,id,late),next=done.tasks.find(x=>x.state==='open');
 assert.equal(iso(next.repeat.at),'2026-11-13T00:00:00.000Z');assert.equal(iso(occurrenceDue(next)),'2026-11-13T09:00:00.000Z','next Friday, due by 09:00');assert.equal(iso(next.holdUntil),'2026-11-13T00:00:00.000Z','later occurrences wait for their day');
 const held=applyRepeat(w,previewRepeat(w,id,rule,now-9*3600000)).tasks[0];assert.equal(held.due,held.repeat.at);assert.equal(held.holdUntil,held.repeat.at);
});

test('a skip is one undo step: Undo reopens the occurrence, clears Skipped and takes the next one away',()=>{
 const now=Date.parse('2026-10-20T12:00:00Z'),w=free(),id=w.tasks[0].id,set=applyRepeat(w,previewRepeat(w,id,normalizeRepeat(agenda),now));
 const skipped=skipOccurrence(core,set,completionPreview(set,id),now),step=recordStep(set,skipped,'skipped “Check the meeting agenda”',id,undefined,true);
 assert.ok(step&&!step.blocked,'a skip records a step that can be put back');
 assert.ok(recordStep(set,skipped,'x',id)?.blocked,'any other change to a repeating task is still refused');
 const back=applyStep(skipped,step,'undo',now+1000,()=>'op-undo-skip');
 assert.ok(back.workspace&&!back.skipped.length,'nothing is left as it is');
 const redo=applyStep(back.workspace,step,'redo',now+2000,()=>'op-redo-skip');assert.equal(redo.workspace.tasks.length,2,'Redo skips it again');assert.equal(redo.workspace.tasks.find(t=>t.id===id).state,'dropped');
 const first=back.workspace.tasks.find(t=>t.id===id);
 assert.equal(first.state,'open');assert.ok(!first.repeat.skipped,'no longer marked skipped');assert.equal(back.workspace.tasks.filter(t=>t.state==='open').length,1,'only one open occurrence');assert.equal(back.workspace.tasks.length,1,'the next occurrence is gone');
});

test('Weekdays and Yearly presets: Monday to Friday across the clock change, 29 February only in leap years, the last day of February every year',()=>{
 const weekdays=normalizeRepeat({unit:'week',weekdays:['mon','tue','wed','thu','fri'],time:'09:00',timeZone:'Europe/London',starts:'2026-10-22'});
 assert.deepEqual([repeatLabel(weekdays),ruleText(weekdays)],['Weekdays','Every weekday at 09:00']);
 assert.deepEqual(series(weekdays,0,4).map(o=>iso(o.at)),['2026-10-22T08:00:00.000Z','2026-10-23T08:00:00.000Z','2026-10-26T09:00:00.000Z','2026-10-27T09:00:00.000Z'],'no weekend, 09:00 in BST and in GMT');
 const leap=normalizeRepeat({unit:'month',every:12,monthDay:29,time:'09:00',timeZone:'UTC',starts:'2028-02-29'});
 assert.deepEqual([repeatLabel(leap),ruleText(leap)],['Yearly','Every year on 29 Feb at 09:00']);assert.deepEqual(series(leap,0,2).map(o=>day(o.at)),['2028-02-29','2032-02-29']);
 const last=normalizeRepeat({unit:'month',every:12,monthDay:-1,time:'09:00',timeZone:'UTC',starts:'2027-02-01'});
 assert.equal(ruleText(last),'Every year on the last day of Feb at 09:00');assert.deepEqual(series(last,0,3).map(o=>day(o.at)),['2027-02-28','2028-02-29','2029-02-28']);
 assert.deepEqual([repeatLabel(normalizeRepeat({...last,every:24})),repeatLabel(normalizeRepeat({...last,every:3}))],['Every 2 years','Every 3 months']);
});

test('from completion: the completion date moves on by the interval, month ends clamp, and the rule carries no calendar',()=>{
 const monthly=normalizeRepeat({unit:'month',from:'completion',time:'09:00',timeZone:'UTC',starts:'2026-01-01'});
 assert.deepEqual(monthly,{every:1,unit:'month',from:'completion',time:'09:00',timeZone:'UTC',starts:'2026-01-01'},'no day of the month is filled in');
 assert.equal(ruleText(monthly),'Every month after each completion at 09:00');
 assert.deepEqual(nextAfterCompletion(monthly,Date.parse('2026-01-31T15:00:00Z'),1),{at:Date.parse('2026-02-28T09:00:00Z'),index:2});
 assert.equal(iso(nextAfterCompletion(monthly,Date.parse('2028-01-31T15:00:00Z'),1).at),'2028-02-29T09:00:00.000Z','a leap year');
 assert.equal(iso(nextAfterCompletion({...monthly,every:12},Date.parse('2028-02-29T15:00:00Z'),1).at),'2029-02-28T09:00:00.000Z','Yearly from 29 February');
 const days=normalizeRepeat({unit:'day',every:3,from:'completion',time:'09:00',timeZone:'Europe/London',starts:'2026-01-01'});
 assert.equal(iso(nextAfterCompletion(days,Date.parse('2026-03-28T23:30:00Z'),4).at),'2026-03-31T08:00:00.000Z','three days after a completion late on 28 March, 09:00 BST');
 assert.equal(iso(nextAfterCompletion({...days,unit:'week',every:1},Date.parse('2026-10-20T12:00:00Z'),1).at),'2026-10-27T09:00:00.000Z','a week later, 09:00 GMT');
 assert.equal(nextAfterCompletion({...days,ends:{after:4}},Date.parse('2026-03-28T12:00:00Z'),4),null,'the count has ended');
 for(const bad of[{...monthly,from:'due'},{...monthly,monthDay:5},{unit:'week',weekdays:['fri'],from:'completion',time:'09:00',timeZone:'UTC',starts:'2026-01-01'}])assert.throws(()=>validateRepeatRule(bad),/^Error: Repeat: /,JSON.stringify(bad));
 // The first occurrence is today at its time if that is still ahead, else tomorrow.
 assert.equal(iso(nextOccurrence(days,Date.parse('2026-06-10T07:00:00Z')).at),'2026-06-10T08:00:00.000Z');assert.equal(iso(nextOccurrence(days,Date.parse('2026-06-10T09:00:00Z')).at),'2026-06-11T08:00:00.000Z');
});

// Invented: a weekly tidy with two steps, one done and one abandoned before completion.
function withSteps(rule,now){
 const w=free('Tidy the shed'),id=w.tasks[0].id;Object.assign(w.tasks[0],{action:'Start with the shelves',context:'Gloves are by the door',estimate:45,priority:1});
 const sweep=newTask('Sweep the floor',id),bins=newTask('Empty the bins',id),old=newTask('Oil the hinges',id),under=newTask('Under the bench',sweep.id);old.state='dropped';w.tasks.push(sweep,under,bins,old);
 return{w:applyRepeat(w,previewRepeat(w,id,normalizeRepeat(rule),now)),id};
}
test('completing a repeat with steps: the next occurrence copies title, notes, estimate, importance and the steps open again; Undo and reopen take both away',()=>{
 const now=Date.parse('2026-10-20T12:00:00Z'),{w:set,id}=withSteps({unit:'week',from:'completion',time:'09:00',timeZone:'Europe/London',starts:'2026-10-20'},now);
 assert.ok(set.requiredFeatures.includes('web-repeats-from-completion-v1'),'declared only where a rule repeats from completion');
 const plain=free();assert.ok(!applyRepeat(plain,previewRepeat(plain,plain.tasks[0].id,normalizeRepeat(agenda),now)).requiredFeatures.includes('web-repeats-from-completion-v1'));
 const done=applyCompletion(core,set,completionPreview(set,id),'subtree',Date.parse('2026-10-22T18:00:00Z'));
 const next=done.tasks.find(t=>t.repeat&&t.state==='open'),steps=done.tasks.filter(t=>t.parent===next.id);
 assert.equal(iso(next.due),'2026-10-29T09:00:00.000Z','a week after the day it was completed, 09:00 GMT');assert.equal(next.repeat.index,set.tasks[0].repeat.index+1);
 assert.deepEqual([next.title,next.action,next.context,next.estimate,next.priority,next.parent],['Tidy the shed','Start with the shelves','Gloves are by the door',45,1,null]);
 assert.deepEqual(steps.map(t=>[t.title,t.state,t.due,t.holdUntil]),[['Sweep the floor','open',null,0],['Empty the bins','open',null,0]],'abandoned steps are not copied');
 assert.deepEqual(done.tasks.filter(t=>t.parent===steps[0].id).map(t=>[t.title,t.state]),[['Under the bench','open']]);
 assert.equal(done.tasks.filter(t=>t.title==='Sweep the floor').map(t=>t.state).sort().join(),'done,open','the completed one stays in history with its steps done');
 // Undo of the completion is one step that takes away the next occurrence and its steps.
 const step=recordStep(set,done,'completed',id,undefined,true);assert.ok(step&&!step.blocked);
 let n=0;const back=applyStep(done,step,'undo',now,()=>'op-undo-'+ ++n);assert.deepEqual(back.skipped,[]);assert.equal(back.workspace.tasks.length,set.tasks.length);assert.equal(back.workspace.tasks.find(t=>t.id===id).state,'open');
 // Reopen takes back the untouched next occurrence with its steps; a step used since stops it.
 const reopened=applyCompletion(core,done,completionPreview(done,id),'reopen',now);assert.ok(!reopened.tasks.some(t=>t.id===next.id||t.parent===next.id));
 const used=structuredClone(done);used.tasks.find(t=>t.id===steps[1].id).title='Empty the bins and recycle';assert.throws(()=>applyCompletion(core,used,completionPreview(used,id),'reopen',now),/has been used/);
});

test('two devices completing the same occurrence add the same next occurrence and steps, and their copies merge into one',()=>{
 const now=Date.parse('2026-10-20T12:00:00Z'),{w:base,id}=withSteps(agenda,now);
 const finish=at=>applyCompletion(core,base,completionPreview(base,id),'subtree',Date.parse(at)),mac=finish('2026-10-30T10:00:00Z'),phone=finish('2026-10-30T11:30:00Z');
 const added=w=>w.tasks.filter(t=>!base.tasks.some(b=>b.id===t.id)).map(t=>t.id);
 assert.deepEqual(added(mac),added(phone),'the same ids on both devices');assert.equal(added(mac).length,4);
 for(const prefer of[undefined,'l','r']){
  const settled=[],result=mergeWorkspaces(base,mac,phone,validate,prefer,[],prefer?undefined:settled);assert.ok(result.workspace,result.cannot);
  const w=result.workspace;assert.equal(w.tasks.filter(t=>t.repeat&&t.state==='open').length,1,'one next occurrence');assert.equal(w.tasks.length,base.tasks.length+4,'its steps once');
  assert.equal(w.taskOperations.filter(op=>op.taskId===id).length,1,'one completion');
 }
 // An older build names its next occurrence at random and copies no steps: whichever side stands, nothing is left twice or orphaned.
 const old=structuredClone(phone);for(const t of old.tasks.filter(t=>added(phone).includes(t.id)&&!t.repeat))old.tasks.splice(old.tasks.indexOf(t),1);old.tasks.find(t=>t.repeat&&t.state==='open').id=crypto.randomUUID();
 for(const prefer of['l','r']){const result=mergeWorkspaces(base,mac,old,validate,prefer);assert.ok(result.workspace,result.cannot);assert.equal(result.workspace.tasks.filter(t=>t.repeat&&t.state==='open').length,1);}
});
test('a step moved out of the next occurrence stays, and the repeat can still be completed after reopening or deleting it',()=>{
 const w=free(),id=w.tasks[0].id,step=newTask('Print it',id);w.tasks.push(step);
 const set=applyRepeat(w,previewRepeat(w,id,agenda,0)),at=nextOccurrence(agenda,0).at,done=applyCompletion(core,set,completionPreview(set,id),'subtree',at);
 const moved=structuredClone(done),out=moved.tasks.find(t=>t.title==='Print it'&&t.state==='open');out.parent=null;
 const next=moved.tasks.find(t=>t.repeat?.index===2);
 for(const w of[applyCompletion(core,moved,completionPreview(moved,id),'reopen',at+1),(()=>{const gone=deleteTasks(moved,next.id);return applyCompletion(core,gone,completionPreview(gone,id),'reopen',at+1);})()]){
  assert.ok(w.tasks.some(t=>t.id===out.id),'the moved step stays');
  const again=complete(w,id,at+2),added=again.tasks.find(t=>t.repeat?.index===2);
  assert.equal(added.state,'open');assert.ok(again.tasks.some(t=>t.id===out.id&&t.parent===null));assert.equal(new Set(again.tasks.map(t=>t.id)).size,again.tasks.length);
 }
});
test('an occurrence an agent has permission for is not taken back by reopening the one before',()=>{
 const w=free(),id=w.tasks[0].id,set=applyRepeat(w,previewRepeat(w,id,agenda,0)),at=nextOccurrence(agenda,0).at,done=complete(set,id,at),next=done.tasks.find(t=>t.repeat?.index===2);
 done.agentAuthority={grants:[{id:'00000000-0000-4000-8000-000000000001',persona:'claude',kinds:['edit'],root:next.id,of:'any',until:null,at}]};declareFeatures(done);
 assert.throws(()=>applyCompletion(core,done,completionPreview(done,id),'reopen',at+1),/has been used/);
});
