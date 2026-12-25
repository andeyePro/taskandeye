import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {workspace,newTask,validate,elapsed,deletableTimeEntry,declareFeatures} from '../.test-output/model.mjs';
import {materialiseAsk,materialiseAgentTime,materialiseCreated,applyTaskUpdate,applyAction,removeCreated,addedMarkText,ADDED_MARK_HINT,assignTask,taskAssignee,taskAuthor,agentOf,firstAgentQuestion} from '../.test-output/agent-exchange.mjs';
import {completionPreview,applyCompletion} from '../.test-output/completion.mjs';
import {backup,restore} from '../.test-output/storage.mjs';
import {taskEditTitleValid} from '../.test-output/task-edits.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
function fixture(){const w=workspace('empty');const parent=newTask('Agent task');parent.priority=1;w.tasks=[parent,newTask('Other')];return w;}
const declared=w=>({...w,version:2,requiredFeatures:['agent-exchange-v1']});
const ask=(w,extra={})=>({ask_id:'ask-1',task:w.tasks[0].id,subtask_id:'4d1c2b3a-5e6f-4a7b-8c9d-0e1f2a3b4c5d',placed:'subtask',question:'Which date format?',default:'ISO 8601',options:['ISO 8601','Local'],order:1,estimate_minutes:2,remaining_minutes:45,reversible:true,blocking:true,in_reply_to:null,agent:'codex',created_at:1,seen_at:null,answer:null,answered_by:null,answered_at:null,owner_answer:false,...extra});
test('agent exchange fields need schema version 2 and their feature; bad fields are refused',()=>{
 const w=fixture();w.tasks[0].allowance={tokens:500000};assert.throws(()=>validate(w),/schema version 2/);validate(declared(w));
 const q=fixture();q.tasks[1].agentAsk={id:'ask-1',default:'ISO 8601',order:1,estimateMinutes:2,remainingMinutes:45,reversible:true,blocking:true};assert.throws(()=>validate(q),/schema version 2/);assert.throws(()=>validate({...q,version:2,requiredFeatures:['timer-ownership-v1']}),/declaration is missing/);validate(declared(q));
 const e=fixture();e.entries=[{id:'e',taskId:e.tasks[0].id,start:1,end:2,actor:'agent'}];assert.throws(()=>validate(e),/schema version 2/);validate(declared(e));
 for(const bad of [{tokens:-1},{windows:1.5},{other:1},'none']){const b=declared(fixture());b.tasks[0].allowance=bad;assert.throws(()=>validate(b),/Invalid agent allowance/);}
 for(const bad of [{...q.tasks[1].agentAsk,id:''},{...q.tasks[1].agentAsk,estimateMinutes:0},{...q.tasks[1].agentAsk,reversible:'yes'},{...q.tasks[1].agentAsk,options:'a'},{...q.tasks[1].agentAsk,extra:1}]){const b=declared(fixture());b.tasks[1].agentAsk=bad;assert.throws(()=>validate(b),/Invalid agent question/);}
 for(const bad of ['owner','',null]){const b=declared(fixture());b.entries=[{id:'e',taskId:b.tasks[0].id,start:1,end:2,actor:bad}];assert.throws(()=>validate(b),/Invalid time entry/);}
});
test('a journaled ask becomes one subtask of the agent task, assigned to the owner, ranked like a subtask',()=>{
 const w=fixture(),parent=w.tasks[0];w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 assert.equal(materialiseAsk(w,ask(w)),true);declareFeatures(w);validate(w);
 const sub=w.tasks.find(t=>t.id==='4d1c2b3a-5e6f-4a7b-8c9d-0e1f2a3b4c5d');
 assert.deepEqual([sub.parent,sub.kind,sub.title,sub.action,sub.context,sub.priority,sub.estimate,sub.state,sub.assignedActorId,sub.originSource],[parent.id,'agent-ask','Which date format?','ISO 8601','Options: ISO 8601 / Local',1,2,'open','human','agent:codex']);
 assert.deepEqual(sub.agentAsk,{id:'ask-1',default:'ISO 8601',options:['ISO 8601','Local'],order:1,estimateMinutes:2,remainingMinutes:45,reversible:true,blocking:true});
 assert.ok(w.requiredFeatures.includes('agent-exchange-v1'));
 assert.equal(materialiseAsk(w,ask(w)),false,'already materialised');
 assert.equal(materialiseAsk(w,ask(w,{ask_id:'ask-2',subtask_id:'5d1c2b3a-5e6f-4a7b-8c9d-0e1f2a3b4c5d',answered_at:5})),false,'answered asks are not created');
 assert.equal(materialiseAsk(w,ask(w,{ask_id:'ask-3',subtask_id:null,placed:'thread'})),false,'thread asks stay in the thread');
 assert.equal(materialiseAsk(w,ask(w,{ask_id:'ask-4',subtask_id:'6d1c2b3a-5e6f-4a7b-8c9d-0e1f2a3b4c5d',task:'missing'})),false,'unknown agent task');
 const plain=fixture();assert.equal(materialiseAsk(plain,ask(plain)),true);assert.equal(plain.tasks[2].assignedActorId,undefined);declareFeatures(plain);validate(plain);
 const done=applyCompletion(core,w,completionPreview(w,sub.id),'task',9000);assert.equal(done.tasks.find(t=>t.id===sub.id).state,'done');assert.equal(done.tasks[0].state,'open');
});
test('agent time is logged apart from the owner and is not deletable',async()=>{
 const w=fixture(),a=w.tasks[0].id;w.entries=[{id:'mine',taskId:a,start:0,end:60000},{id:'theirs',taskId:a,start:0,end:600000,actor:'agent'}];declareFeatures(w);validate(w);
 assert.equal(elapsed(w,a,core,700000),60000);assert.equal(deletableTimeEntry(w.entries[0]),true);assert.equal(deletableTimeEntry(w.entries[1]),false);
 const restored=await restore(await backup(w));assert.deepEqual(restored.entries,w.entries);
});
test('journaled agent time becomes one agent entry on its task, once',()=>{
 const w=fixture(),a=w.tasks[0].id,x={id:'agent-entry',task:a,start:0,end:600000,agent:'codex'};
 assert.equal(materialiseAgentTime(w,x),true);assert.equal(materialiseAgentTime(w,x),false);assert.equal(materialiseAgentTime(w,{...x,id:'other',task:'missing'}),false);
 declareFeatures(w);validate(w);assert.deepEqual(w.entries,[{id:'agent-entry',taskId:a,start:0,end:600000,actor:'agent'}]);assert.equal(elapsed(w,a,core,700000),0);
});
test('a task an agent created joins the workspace under its parent, for the owner or tagged for the agent; updates and removal',()=>{
 const w=fixture(),parent=w.tasks[0];w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 const rec=(extra={})=>({task_id:'7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e',parent:parent.id,title:'Check the meeting agenda',next_action:'Open the agenda',notes:'Invented',estimate_minutes:10,priority:3,assign:'owner',agent:'claude',created_at:1,...extra});
 assert.equal(materialiseCreated(w,rec({task_id:'c1',parent:'missing'})),false,'waits for its parent');
 assert.equal(materialiseCreated(w,rec({due:1762000000000})),true);assert.equal(materialiseCreated(w,rec()),false,'once');
 assert.equal(materialiseCreated(w,rec({task_id:'8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f',assign:'agent',agent:'codex',hardDeadline:1762100000000,priority:1})),true);
 declareFeatures(w);validate(w);
 const [o,a]=w.tasks.slice(2);
 assert.deepEqual([o.parent,o.title,o.action,o.context,o.estimate,o.priority,o.due,o.state,o.assignedActorId,o.tags],[parent.id,'Check the meeting agenda','Open the agenda','Invented',10,3,1762000000000,'open','human',undefined]);
 assert.deepEqual([a.tags,a.assignedActorId,a.hardDeadline,a.priority],[['agent:codex'],undefined,1762100000000,1]);
 // The agent is recorded as the origin, so the task keeps showing who added it.
 assert.deepEqual([o.originSource,taskAuthor(o),a.originSource,taskAuthor(a),taskAuthor(parent)],['agent:claude','claude','agent:codex','codex',null]);
 o.estimateDuration='PT10M';
 assert.equal(applyTaskUpdate(w,{id:'u1',task:o.id,title:'Agenda and minutes',estimate_minutes:15,agent:'claude',at:2}),true);
 assert.deepEqual([o.title,o.action,o.estimate,'estimateDuration' in o],['Agenda and minutes','Open the agenda',15,false],'minutes replace an exact duration');
 assert.equal(applyTaskUpdate(w,{id:'u2',task:'missing',notes:'x',agent:'claude',at:2}),false);
 w.entries=[{id:'e',taskId:a.id,start:0,end:1}];
 assert.match(removeCreated(w,a.id),/time, messages or relations/);
 w.tasks.push({...newTask('Owner step',o.id)});assert.match(removeCreated(w,o.id),/its own subtasks/);
 w.tasks.pop();assert.equal(removeCreated(w,o.id),null);assert.equal(w.tasks.some(t=>t.id===o.id),false);validate(w);
 assert.equal(removeCreated(w,'missing'),null,'already gone');
});
test('an agent title lands on one line of at most 500 characters, so the owner can still edit and save the task',()=>{
 const w=fixture(),parent=w.tasks[0],long='Pack the travel adapter? '.repeat(40),rec={task_id:'c1',parent:parent.id,title:'Pack:\nadapter',next_action:'',notes:'',estimate_minutes:10,priority:3,assign:'owner',agent:'claude',created_at:1};
 assert.equal(materialiseCreated(w,rec),true);
 assert.equal(materialiseAsk(w,ask(w,{question:'Which\r\nadapter?\n'+long})),true);
 const created=w.tasks.find(t=>t.id==='c1'),sub=w.tasks.find(t=>t.kind==='agent-ask');
 assert.equal(created.title,'Pack: adapter');
 assert.deepEqual([[...sub.title].length,sub.title.startsWith('Which adapter? Pack'),sub.context],[500,true,'Which\r\nadapter?\n'+long+'\n\nOptions: ISO 8601 / Local'],'the full question stays in its notes');
 assert.equal(applyTaskUpdate(w,{id:'u',task:'c1',title:'x'.repeat(499)+'\u{1F50C}\u{1F50C}',agent:'claude',at:1}),true);
 assert.equal(created.title,'x'.repeat(499)+'\u{1F50C}','cut by characters, never inside one');
 assert.ok(applyAction(w,{kind:'edit',task:'c1',agent:'claude',fields:{title:'Line one\u2028line two'}}));
 assert.equal(created.title,'Line one line two');
 assert.equal(applyTaskUpdate(w,{id:'u2',task:'c1',title:'Kept exactly as sent',agent:'claude',at:1}),true);assert.equal(created.title,'Kept exactly as sent');
 for(const t of w.tasks)assert.ok(taskEditTitleValid(t.title),t.title);
 declareFeatures(w);validate(w);
});
test('the mark an added task carries names its agent, and says where to keep or remove it',()=>{
 assert.equal(addedMarkText({agent:'claude'}),'Added by Claude');assert.equal(addedMarkText({agent:'codex'}),'Added by Codex');
 assert.equal(ADDED_MARK_HINT,', not kept yet. Keep or remove it on the task page.');
});
test('the keep card quotes the first message only when an agent wrote it and asks something',()=>{
 const w=fixture(),id=w.tasks[0].id,msg=(extra,n)=>({id:'m'+n,taskId:id,author:'agent:claude',model:null,createdAt:n,text:'Which agenda do you mean?',replyTo:null,...extra});
 assert.equal(firstAgentQuestion(w,id),null,'no conversation');
 w.messages=[msg({},2),msg({author:'local',text:'Earlier note?'},1)];assert.equal(firstAgentQuestion(w,id),null,'the owner wrote first');
 w.messages=[msg({},2),msg({text:'Added this for the export.'},1)];assert.equal(firstAgentQuestion(w,id),null,'a statement is not a question');
 w.messages=[msg({withdrawnAt:3},1),msg({text:'Which agenda do you mean?'},2)];assert.equal(firstAgentQuestion(w,id),'Which agenda do you mean?','a withdrawn message is not the first');
 w.messages=[msg({},1)];assert.equal(firstAgentQuestion(w,id),'Which agenda do you mean?');
});
test('an agent changing the rule of its repeat with history starts a new series, so the workspace stays valid',()=>{
 const w=fixture(),t=w.tasks[0],start=Date.parse('2026-01-05T00:00:00Z'),rule={every:1,unit:'week',weekdays:['mon'],time:'09:00',timeZone:'UTC',starts:'2026-01-05'};
 assert.ok(applyTaskUpdate(w,{id:crypto.randomUUID(),task:t.id,repeat:rule,agent:'codex',at:start},start));declareFeatures(w);let s=validate(w);
 for(let i=0;i<10;i++){const open=s.tasks.find(x=>x.repeat&&x.state==='open');s=applyCompletion(core,s,completionPreview(s,open.id),'task',open.due+3600000);}
 const open=s.tasks.find(x=>x.repeat&&x.state==='open'),old=open.repeat.series,now=Date.parse('2026-03-17T08:00:00Z');assert.equal(open.repeat.index,11);
 assert.ok(applyTaskUpdate(s,{id:crypto.randomUUID(),task:open.id,repeat:{...rule,weekdays:['tue'],starts:'2026-03-17'},agent:'codex',at:now},now));
 const after=validate(s),moved=after.tasks.find(x=>x.id===open.id);assert.notEqual(moved.repeat.series,old);assert.equal(moved.repeat.index,1);
 assert.equal(after.tasks.filter(x=>x.repeat?.series===old).length,10,'the closed occurrences keep their series');
 assert.equal(applyTaskUpdate(after,{id:'u3',task:'missing',title:'Gone',agent:'codex',at:now},now),false,'an update for a missing task applies nothing; the owner\'s client drops it');
});
test('Assigned to: an agent swaps its agent:* tag and clears the owner id; Me and Nobody remove every agent tag',()=>{
 const t=newTask('Invented assigned task');t.tags=['home','agent:codex','agent:gemini'];t.assignedActorId='human';
 assert.equal(taskAssignee(t),'agent:codex','a known agent tag wins over assignedActorId, as next_task reads it');
 assignTask(t,'agent:claude');assert.deepEqual([t.tags,t.assignedActorId],[['home','agent:claude'],null]);assert.equal(taskAssignee(t),'agent:claude');
 assignTask(t,'agent:claude');assert.deepEqual(t.tags,['home','agent:claude'],'assigning again changes nothing');
 assignTask(t,'human');assert.deepEqual([t.tags,t.assignedActorId,taskAssignee(t)],[['home'],'human','human']);
 assignTask(t,'agent:codex');assignTask(t,null);assert.deepEqual([t.tags,t.assignedActorId,taskAssignee(t)],[['home'],null,null]);
 const bare=newTask('Invented untagged task');assignTask(bare,'agent:codex');assignTask(bare,null);assert.equal(Object.hasOwn(bare,'tags'),false,'no empty tag list is left behind');
 assert.deepEqual([agentOf('agent:claude'),agentOf('agent:robot'),agentOf('human'),agentOf(null)],['claude',null,null,null]);
 assert.equal(taskAssignee({tags:['agent:robot'],assignedActorId:'human'}),'human','an unknown agent tag is not an assignee');
});
