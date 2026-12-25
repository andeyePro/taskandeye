import{test}from'node:test';import assert from'node:assert/strict';
const{workspace,newTask,validate,declareFeatures,decimalPriorities,upgradeWorkspaceEdit,workspaceFeatures}=await import('../.test-output/model.mjs');
const{setMessageDraft,submitMessageDraft,setThreadDone,setMessageRecipient}=await import('../.test-output/conversation.mjs');
const{doneThreads,threadRoots,toggleRange,toggleUnit}=await import('../.test-output/thread-done.mjs');
const{differences}=await import('../.test-output/conflicts.mjs');
const{deleteTasks}=await import('../.test-output/task-delete.mjs');
const{addCopies}=await import('../.test-output/add-copies.mjs');

function thread(){
 const w=workspace('empty'),t=newTask('Invented conversation');w.tasks=[t];
 const say=(text,replyTo,at)=>{setMessageDraft(w,t.id,text,replyTo);return submitMessageDraft(w,t.id,at).id;};
 const root=say('Invented question',null,1000),reply=say('Invented answer',root,2000),deeper=say('Invented follow-up',reply,3000),note=say('Invented note',null,4000);
 decimalPriorities(w);declareFeatures(w);
 return {w:validate(w),t,root,reply,deeper,note};
}
const required=w=>w.requiredFeatures??[];

test('a workspace that uses neither feature declares neither',()=>{
 const {w}=thread();
 assert.deepEqual(workspaceFeatures(w).filter(f=>f==='message-recipient-v1'||f==='thread-done-v1'),[]);
 assert.equal(required(w).includes('message-recipient-v1'),false);assert.equal(required(w).includes('thread-done-v1'),false);
});

test('a chosen recipient is saved on the message and declares message-recipient-v1 on first use',()=>{
 const {w,t}=thread(),before=structuredClone(w);
 setMessageDraft(w,t.id,'Invented ask for Claude',null);
 const m=submitMessageDraft(w,t.id,5000,'agent:claude');
 assert.equal(m.to,'agent:claude');
 const saved=upgradeWorkspaceEdit(before,w);
 assert.ok(saved.requiredFeatures.includes('message-recipient-v1'));
 setMessageDraft(saved,t.id,'Invented note to self',null);
 assert.equal(submitMessageDraft(saved,t.id,6000,'owner').to,'owner');
 setMessageDraft(saved,t.id,'Invented unaddressed',null);
 assert.equal('to' in submitMessageDraft(saved,t.id,7000),false,'without a choice nothing is written');
 validate(saved);
});

test('a recipient is the owner or a known persona, and only under schema 2 with its feature declared',()=>{
 const {w,root}=thread();
 for(const to of['owner','agent:claude','agent:codex']){const x=structuredClone(w);x.messages.find(m=>m.id===root).to=to;declareFeatures(x);validate(x);}
 for(const to of['Owner','agent:','agent:nobody','claude',null,1]){const x=structuredClone(w);x.messages.find(m=>m.id===root).to=to;declareFeatures(x);assert.throws(()=>validate(x),/message or reply context/,String(to));}
 const declared=structuredClone(w);declared.messages[0].to='owner';
 assert.throws(()=>validate(declared),/feature declaration is missing/);
 const legacy=workspace('empty'),t=newTask('Invented old');legacy.tasks=[t];legacy.messages=[{id:'m',taskId:t.id,author:'local',model:null,createdAt:1,text:'Invented',replyTo:null,to:'owner'}];
 assert.throws(()=>validate(legacy),/Message recipients require workspace schema version 2/);
});

test('a done mark names a root of its task, once, with exactly its four fields',()=>{
 const {w,t,root,reply}=thread(),before=structuredClone(w);
 assert.equal(setThreadDone(w,t.id,root,true,5000),true);
 assert.deepEqual(w.threadsDone,[{taskId:t.id,rootId:root,at:5000,author:'local'}]);
 const saved=upgradeWorkspaceEdit(before,w);assert.ok(saved.requiredFeatures.includes('thread-done-v1'));
 assert.throws(()=>setThreadDone(saved,t.id,reply,true,6000),/conversation is unavailable/,'a reply is not a root');
 assert.throws(()=>setThreadDone(saved,'other',root,true,6000),/conversation is unavailable/);
 const bad=[{taskId:t.id,rootId:reply,at:1,author:'local'},{taskId:'other',rootId:root,at:1,author:'local'},{taskId:t.id,rootId:root,at:-1,author:'local'},
  {taskId:t.id,rootId:root,at:1,author:'agent'},{taskId:t.id,rootId:root,at:1,author:'local',note:'x'},{taskId:t.id,rootId:'missing',at:1,author:'local'}];
 for(const d of bad){const x=structuredClone(saved);x.threadsDone=[d];assert.throws(()=>validate(x),/Invalid done conversations/,JSON.stringify(d));}
 const twice=structuredClone(saved);twice.threadsDone=[...twice.threadsDone,{...twice.threadsDone[0],at:7000}];
 assert.throws(()=>validate(twice),/Invalid done conversations/,'one mark per root');
 const legacy=workspace('empty');legacy.tasks=[{...t,priority:2}];legacy.messages=[saved.messages[0]];legacy.threadsDone=[{taskId:t.id,rootId:root,at:1,author:'local'}];
 assert.throws(()=>validate(legacy),/Done conversations require workspace schema version 2/);
 assert.equal(setThreadDone(saved,t.id,root,false),true);assert.deepEqual(saved.threadsDone,[]);
 assert.equal(setThreadDone(saved,t.id,root,false),false,'nothing to remove');
 assert.ok(validate(saved).requiredFeatures.includes('thread-done-v1'),'the requirement stays');
});

test('a thread is done until something newer lands in it; an agent reply reopens it too',()=>{
 const {w,t,root,reply,deeper,note}=thread(),items=w.messages;
 assert.deepEqual(Object.fromEntries(threadRoots(items)),{[root]:root,[reply]:root,[deeper]:root,[note]:note});
 const mark={taskId:t.id,rootId:root,at:3500};
 assert.deepEqual(doneThreads(items,[mark]),[mark]);
 const agent={id:'agent-post',taskId:t.id,replyTo:deeper,createdAt:3600};
 assert.deepEqual(doneThreads([...items,agent],[mark]),[],'a later agent reply reopens it');
 const again={...mark,at:3700};
 assert.deepEqual(doneThreads([...items,agent],[mark,again]),[again],'marked again, the latest mark counts');
 assert.deepEqual(doneThreads(items,[{taskId:t.id,rootId:reply,at:9000}]),[],'a mark on a reply marks nothing');
 assert.deepEqual(doneThreads([{id:'a',taskId:t.id,replyTo:'b',createdAt:1},{id:'b',taskId:t.id,replyTo:'a',createdAt:2}],[]),[],'a reply loop ends');
 // A lone root: done at once, and only a reply reopens it.
 assert.deepEqual(doneThreads(items,[{taskId:t.id,rootId:note,at:4000}]).map(d=>d.rootId),[note]);
});

test('deleting a task drops its done marks; copies carry recipients and unsent drafts and leave marks behind',()=>{
 const {w,t,root}=thread();
 setThreadDone(w,t.id,root,true,5000);w.messages[0].to='agent:claude';setMessageDraft(w,t.id,'Invented unsent reply',root);declareFeatures(w);
 const saved=validate(w),kept=newTask('Invented kept',null,saved);saved.tasks.push(kept);
 const after=deleteTasks(saved,t.id);assert.deepEqual(after.threadsDone,[]);
 const into=Object.assign(workspace('empty'),{tasks:[newTask('Invented other')]});
 const copied=addCopies(into,saved);
 assert.equal(copied.threadsDone,undefined);assert.equal(copied.messages.find(m=>m.text==='Invented question').to,'agent:claude');
 const[draft]=copied.drafts,copy=copied.tasks.find(c=>c.title==='Invented conversation');
 assert.deepEqual([copied.drafts.length,draft.text,draft.taskId,copied.messages.find(m=>m.id===draft.replyTo)?.text],[1,'Invented unsent reply',copy.id,'Invented question']);
 assert.notEqual(draft.id,saved.drafts[0].id);
 assert.ok(copied.requiredFeatures.includes('message-recipient-v1'));assert.equal(copied.requiredFeatures.includes('thread-done-v1'),false);
});

test('the owner changes who their own message is for; it is declared, idempotent and refused on another author\'s message',()=>{
 const{w,t,root}=thread();
 assert.equal(w.messages.find(m=>m.id===root).to,undefined);
 assert.equal(setMessageRecipient(w,t.id,root,'agent:claude'),true);assert.equal(w.messages.find(m=>m.id===root).to,'agent:claude');
 assert.ok(required(validate(w)).includes('message-recipient-v1'));
 assert.equal(setMessageRecipient(w,t.id,root,'agent:claude'),false,'the same recipient changes nothing');
 assert.equal(setMessageRecipient(w,t.id,root,'owner'),true);assert.equal(w.messages.find(m=>m.id===root).to,'owner');
 assert.throws(()=>setMessageRecipient(w,t.id,'missing','owner'),/unavailable/);
 w.messages.push({id:'agent-post',taskId:t.id,author:'agent:claude',model:'invented-model',createdAt:5000,text:'Invented agent post',replyTo:null});
 assert.throws(()=>setMessageRecipient(w,t.id,'agent-post','owner'),/Only the person who wrote/);
});

test('choosing toggles a message or a whole line, and a range comes in or goes out by the unit pressed',()=>{
 const units=[['a1','a2'],['b1'],['c1'],['d1','d2','d3']],ids=set=>[...set].sort();
 assert.deepEqual(ids(toggleUnit(new Set(),units[0])),['a1','a2']);
 assert.deepEqual(ids(toggleUnit(new Set(['a1','a2','b1']),units[0])),['b1'],'a line chosen goes out whole');
 assert.deepEqual(ids(toggleUnit(new Set(['a1']),units[0])),['a1','a2'],'a line partly chosen comes in whole');
 assert.deepEqual(ids(toggleRange(new Set(),units,2,0)),['a1','a2','b1','c1'],'backwards from the anchor');
 assert.deepEqual(ids(toggleRange(new Set(['b1']),units,1,3)),['b1','c1','d1','d2','d3'],'forwards, keeping what was chosen');
 assert.deepEqual(ids(toggleRange(new Set(['a1','a2','b1','c1','d1','d2','d3']),units,0,2)),['d1','d2','d3'],'a range ending on a chosen unit goes out');
 assert.deepEqual(ids(toggleRange(new Set(['c1']),units,2,2)),[],'a range of one toggles it');
 const before=new Set(['b1']);toggleRange(before,units,0,3);toggleUnit(before,units[1]);assert.deepEqual(ids(before),['b1'],'the set passed in is left as it was');
});
