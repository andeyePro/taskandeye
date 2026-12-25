process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,newTask,declareFeatures}from'../.test-output/model.mjs';
import{DISMISSED_KEY,NOTIFIED_KEY,dismissKey,undismissed,freshUrgent,loadNotified,notificationNote,rememberNotified,saveNotified,urgentQuestions}from'../.test-output/urgent-questions.mjs';
import{defaultStrategy,validateStrategy}from'../.test-output/strategy.mjs';
import{nextCandidates,nextReasonText}from'../.test-output/priority-navigation.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const M=60000,T=Date.UTC(2026,10,2,17,0);
const askOf=id=>({id,default:'ISO 8601',order:1,estimateMinutes:5,remainingMinutes:45,reversible:true,blocking:true});
// Deadline D (60 min, hard deadline T) with an agent question Q (5 min) and an ordinary step S (5 min):
// both must finish by D's latest start, T-60 min, so both start by T-65 min.
function setup(){
 const w=workspace('empty'),d=newTask('Send the board pack'),q=newTask('Which quarter should the figures cover?\nThe agent needs this for the summary.',d.id),s=newTask('Print the agenda',d.id);
 d.estimate=60;d.hardDeadline=T;q.estimate=5;q.kind='agent-ask';q.agentAsk=askOf('ask-1');s.estimate=5;w.tasks=[d,q,s];declareFeatures(w);return{w,d,q,s};
}
test('an agent question is urgent only once its latest start for the hard deadline above it has arrived',()=>{
 const{w,d,q}=setup();
 assert.deepEqual(urgentQuestions(core,w,[],T-3*60*M,'en-GB'),[],'three hours early: not urgent');
 const urgent=urgentQuestions(core,w,[],T-64*M,'en-GB');
 assert.deepEqual(urgent.map(u=>[u.taskId,u.title,u.body]),[[q.id,'Which quarter should the figures cover?','Needed by today 16:00 for Send the board pack']],'the ordinary step is never reported, and the title is the first line');
 assert.equal(urgent[0].key,JSON.stringify([w.id,q.id,T-60*M,d.id]));
 assert.deepEqual(urgentQuestions(core,w,[],T+M,'en-GB').map(u=>u.taskId),[q.id],'still urgent once overdue');
 q.state='done';assert.deepEqual(urgentQuestions(core,w,[],T-64*M),[],'an answered question is never urgent');
});
test('an agent answer does not make a waiting question urgent',()=>{
 const{w,q,s}=setup();q.dependencies=[s.id];
 w.messages=[{id:'m1',taskId:q.id,author:'local',model:null,createdAt:T-90*M,text:'Invented question',replyTo:null},{id:'m2',taskId:q.id,author:'agent:claude',model:'invented-model',createdAt:T-80*M,text:'Invented answer',replyTo:null}];
 assert.deepEqual(urgentQuestions(core,w,[],T-64*M,'en-GB'),[],'it waits for its step first');
 const offers=()=>nextCandidates(core,w,[],T-64*M,0,0,undefined,undefined,{replies:[],marks:[],seen:{base:-Infinity,tasks:new Map()}},null).some(c=>c.task.id===q.id&&c.answered);
 assert.ok(!offers(),'Next holds the fresh answer back while its step is open');
 s.state='done';assert.ok(offers(),'and offers it once the step is done');
});
// Walk-through 3 (J8): an agent asks about a project with a Fixed deadline 40 minutes away and an ordinary step
// before the question in the outline. Both are needed by the same time, so the question that blocks the agent's work
// comes first in My next task, as the urgent notification says; a question that does not block keeps its outline place.
test('the urgent notification and My next task agree on a blocking agent question needed by the same time',()=>{
 const now=T-40*M,w=workspace('empty'),project=newTask('Export project'),step=newTask('Write the exporter',project.id),q=newTask('Which date format should the export use?\nI need it before writing the header row.',project.id);
 project.hardDeadline=T;project.priority=2;step.estimate=30;q.estimate=2;q.kind='agent-ask';q.agentAsk={...askOf('ask-j8'),estimateMinutes:2};w.tasks=[project,step,q];declareFeatures(w);
 const offered=nextCandidates(core,w,[],now).slice(0,2);
 assert.deepEqual(offered.map(c=>[c.task.title.split('\n')[0],nextReasonText(c,now,'en-GB')]),[['Which date format should the export use?','Needed by today 16:45 for Export project'],['Write the exporter','Needed by today 16:45 for Export project']]);
 assert.deepEqual(urgentQuestions(core,w,[],now,'en-GB').map(u=>u.taskId),[offered[0].task.id]);
 q.agentAsk.blocking=false;assert.deepEqual(nextCandidates(core,w,[],now).slice(0,2).map(c=>c.task.id),[step.id,q.id]);
 q.agentAsk.blocking=true;q.state='done';assert.equal(nextCandidates(core,w,[],now)[0].task.id,step.id);
});
test('a question with no hard deadline above it, or only a due date above it, is never urgent',()=>{
 const{w,d}=setup();delete d.hardDeadline;d.due=T;
 assert.deepEqual(urgentQuestions(core,w,[],T+M),[]);
});
test('a question overdue on its own deadline is urgent, once its deadline has passed',()=>{
 const{w,d,q}=setup();delete d.hardDeadline;q.due=T;
 assert.deepEqual(urgentQuestions(core,w,[],T-M),[],'due within its estimate but not overdue: not urgent');
 const urgent=urgentQuestions(core,w,[],T+M,'en-GB');
 assert.deepEqual(urgent.map(u=>[u.taskId,u.body]),[[q.id,'Overdue since 17:00']]);
 assert.equal(urgent[0].key,JSON.stringify([w.id,q.id,T]));
 const notified=rememberNotified([],urgent.map(u=>u.key));
 assert.deepEqual(freshUrgent(urgentQuestions(core,w,[],T+5*M),notified),[],'once per urgency');
 q.due=T+60*M;assert.equal(freshUrgent(urgentQuestions(core,w,[],T+61*M),notified).length,1,'a new own deadline is a new urgency');
});
test('a question dismissed from the banner stays dismissed on this device, per workspace and question',()=>{
 const{w,q}=setup(),urgent=urgentQuestions(core,w,[],T-64*M);
 assert.deepEqual(undismissed(w,urgent,[]).map(u=>u.taskId),[q.id]);
 const store=new Map(),access=()=>({getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))});
 saveNotified(rememberNotified([],[dismissKey(w,q.id)]),access,DISMISSED_KEY);
 assert.deepEqual(undismissed(w,urgent,loadNotified(access,DISMISSED_KEY)),[],'dismissed after a reload');
 assert.deepEqual(loadNotified(access),[],'kept apart from the notified list');
 assert.deepEqual(undismissed(w,urgentQuestions(core,w,[],T+M),[dismissKey(w,q.id)]),[],'a later urgency of the same question stays dismissed');
 assert.deepEqual(undismissed(w,urgent,[dismissKey({id:'another workspace'},q.id)]).length,1,'another workspace\'s dismissal does not apply');
});
test('a question is notified once per urgency, and again when the deadline moves',()=>{
 const{w,d}=setup(),first=urgentQuestions(core,w,[],T-64*M);
 assert.equal(freshUrgent(first,[]).length,1,'just became urgent');
 const notified=rememberNotified([],first.map(u=>u.key));
 assert.deepEqual(freshUrgent(urgentQuestions(core,w,[],T-30*M),notified),[],'the next recomputation does not notify again');
 d.hardDeadline=T+24*60*M;assert.deepEqual(urgentQuestions(core,w,[],T-30*M),[],'deadline moved a day later: no longer urgent');
 const later=urgentQuestions(core,w,[],T+24*60*M-64*M);assert.equal(freshUrgent(later,notified).length,1,'urgent again for the new deadline');
 assert.deepEqual(rememberNotified(['a','b'],['a']),['b','a'],'newest last, no duplicate');
 assert.equal(rememberNotified([],Array.from({length:600},(_,i)=>String(i))).length,500,'the list stays bounded');
});
test('the notified list survives a reload and a blocked or unreadable store',()=>{
 const store=new Map(),access=()=>({getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))});
 assert.deepEqual(loadNotified(access),[]);saveNotified(['k1'],access);assert.deepEqual(loadNotified(access),['k1']);
 store.set(NOTIFIED_KEY,'{not json');assert.deepEqual(loadNotified(access),[]);
 store.set(NOTIFIED_KEY,'[1]');assert.deepEqual(loadNotified(access),[]);
 const blocked=()=>{throw new Error('SecurityError');};
 assert.deepEqual(loadNotified(blocked),[]);assert.doesNotThrow(()=>saveNotified(['k1'],blocked));
});
test('the Strategy choice is off by default, off when absent from an older saved strategy, and must be yes or no',()=>{
 assert.equal(defaultStrategy().notifyUrgentQuestions,false);
 const{notifyUrgentQuestions,...older}=defaultStrategy();
 assert.equal(validateStrategy(older).notifyUrgentQuestions,false);
 assert.equal(validateStrategy({...defaultStrategy(),notifyUrgentQuestions:true}).notifyUrgentQuestions,true);
 assert.throws(()=>validateStrategy({...defaultStrategy(),notifyUrgentQuestions:'yes'}),/yes or no/);
});
test('the note says plainly why a notification cannot be shown',()=>{
 assert.match(notificationNote(false,'granted'),/off/);
 assert.match(notificationNote(true,'unsupported'),/Home Screen/);
 assert.match(notificationNote(true,'denied'),/blocks/);
 assert.match(notificationNote(true,'default'),/Allow/);
 assert.equal(notificationNote(true,'granted'),'');
});
