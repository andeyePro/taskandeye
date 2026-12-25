import{test}from'node:test';import assert from'node:assert/strict';
const{workspace,newTask,validate,workspaceFeatures,declareFeatures}=await import('../.test-output/model.mjs');
const{moveMessages,undoMove,unmovable,wholeConversations,postHome}=await import('../.test-output/message-moves.mjs');
const{withAgentPosts,setThreadDone,setMessageDraft,submitMessageDraft}=await import('../.test-output/conversation.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{readTaskLink,shortTaskLink,taskLink}=await import('../.test-output/navigation.mjs');
const{deleteTasks}=await import('../.test-output/task-delete.mjs');
const{threadRoots}=await import('../.test-output/thread-done.mjs');

const AT=Date.UTC(2026,10,19,9);
// Two tasks: the wrong one holds two conversations (a1 ← a2 ← a3, done and a2 archived; b1 ← b2) and a lone note c1.
function setup(){
 const w=workspace('empty'),wrong=newTask('Invented wrong task'),right=newTask('Invented right task');
 for(const t of [wrong,right])t.id=crypto.randomUUID();
 w.tasks=[wrong,right];
 const say=(id,minute,replyTo=null,extra={})=>({id,taskId:wrong.id,author:'local',model:null,createdAt:AT+minute*60_000,text:'Invented '+id,replyTo,...extra});
 w.messages=[say('a1',0),say('a2',1,'a1',{archivedRevision:'a2'}),say('b1',2),say('a3',3,'a2'),say('b2',4,'b1'),say('c1',5)];
 w.threadsDone=[{taskId:wrong.id,rootId:'a1',at:AT+10*60_000,author:'local'}];
 declareFeatures(w);
 return {w:validate(w),wrong:wrong.id,right:right.id};
}
const where=(w,id)=>w.messages.find(m=>m.id===id);

test('a move keeps ids, archive and done marks, records where from, and declares message-moves-v1 only then',()=>{
 const {w,wrong,right}=setup(),original=structuredClone(w);
 assert.equal(workspaceFeatures(w).includes('message-moves-v1'),false,'no move, no feature');
 assert.deepEqual(wholeConversations(w,['a3']),['a1','a2','a3'],'a reply brings its whole conversation');
 assert.deepEqual(wholeConversations(w,['a2','b2']),['a1','a2','b1','a3','b2']);
 const v=moveMessages(w,wholeConversations(w,['a3']),right,'local',AT+60*60_000);declareFeatures(w);
 const after=validate(w);
 assert.deepEqual(after.messages.map(m=>[m.id,m.taskId===right]),[['a1',true],['a2',true],['b1',false],['a3',true],['b2',false],['c1',false]]);
 assert.deepEqual(where(after,'a1').movedFrom,{taskId:wrong,at:AT+60*60_000,by:'local'});
 assert.equal(where(after,'a2').archivedRevision,'a2','archived stays archived');
 assert.deepEqual(after.threadsDone,[{taskId:right,rootId:'a1',at:AT+10*60_000,author:'local'}],'the done mark goes with it');
 assert.ok(after.requiredFeatures.includes('message-moves-v1'));
 assert.deepEqual(Object.keys(v.after.messages),['a1','a2','a3']);
 assert.equal(undoMove(after,v,'local',AT+61*60_000),null);
 const back=validate(after).messages;
 assert.deepEqual(back.map(({movedFrom,...m})=>m),original.messages,'Undo puts every message back as it was');
 assert.deepEqual(['a1','a2','a3'].map(id=>where(after,id).movedFrom),Array(3).fill({taskId:right,at:AT+61*60_000,by:'local'}),'Undo is a dated move back');
 assert.equal(where(after,'b1').movedFrom,undefined);
 assert.deepEqual(after.threadsDone,[{taskId:wrong,rootId:'a1',at:AT+10*60_000,author:'local'}]);
});

test('Undo refuses, changing nothing, once a moved message has moved again',()=>{
 const {w,wrong,right}=setup();
 const v=moveMessages(w,['b1','b2'],right,'agent:claude',AT);
 moveMessages(w,['b1','b2'],wrong,'local',AT+1);
 const before=structuredClone(w);
 assert.match(undoMove(w,v,'local',AT+2),/changed since they moved/);assert.deepEqual(w,before);
 assert.match(undoMove(w,{before:{},after:{messages:'x'}},'local',AT+2),/changed/,'a malformed record is refused');
});

test('Undo refuses, plainly, once someone has replied to a moved message where it is now',()=>{
 const {w,right}=setup();
 const v=moveMessages(w,['c1'],right,'local',AT);declareFeatures(w);
 w.messages.push({id:'c2',taskId:right,author:'local',model:null,createdAt:AT+5,text:'Invented reply there',replyTo:'c1'});
 validate(w);const before=structuredClone(w);
 assert.equal(undoMove(w,v,'local',AT+6),'Someone has replied to these messages where they are now, so they stay there.');
 assert.deepEqual(w,before);
});

test('a mark whose first message stops starting a conversation goes, and Undo brings it back',()=>{
 const {w,wrong,right}=setup();
 // y1 on the right task answers c1 on the wrong one (it moved there earlier) and its conversation is done.
 w.messages.push({id:'y1',taskId:right,author:'local',model:null,createdAt:AT+6*60_000,text:'Invented y1',replyTo:'c1',movedFrom:{taskId:wrong,at:AT,by:'local'}});
 w.threadsDone.push({taskId:right,rootId:'y1',at:AT+7*60_000,author:'local'});declareFeatures(w);validate(w);
 const v=moveMessages(w,['c1'],right,'local',AT+8*60_000);
 assert.deepEqual(w.threadsDone.map(d=>d.rootId),['a1'],'y1 now answers c1 on its own task, so its mark goes');
 validate(w);
 assert.equal(undoMove(w,v,'local',AT+9*60_000),null);
 assert.deepEqual(validate(w).threadsDone.map(d=>d.rootId).sort(),['a1','y1']);
});

test('a chosen part becomes its own conversation there, quoting what stayed behind, and what stayed starts its own',()=>{
 const {w,wrong,right}=setup();
 moveMessages(w,['a2','a3'],right,'local',AT);declareFeatures(w);
 const after=validate(w),roots=t=>threadRoots(after.messages.filter(m=>m.taskId===t));
 assert.equal(where(after,'a2').replyTo,'a1','the reply keeps its quote of a1, on the other task');
 assert.deepEqual([...roots(right)],[['a2','a2'],['a3','a2']],'rooted at the earliest moved');
 assert.equal(roots(wrong).get('a1'),'a1');
 assert.equal(setThreadDone(after,right,'a2',true,AT+1),true,'it can be marked done there');
 validate(after);
 // The task it came from is deleted: the moved messages stay, their quote now of a message no longer here.
 const gone=deleteTasks(after,wrong);
 assert.deepEqual(gone.messages.map(m=>m.id),['a2','a3']);
 // The other way round: the task they moved to is deleted, and a1, left behind, answered nothing there.
 const {w:w2,wrong:wrong2,right:right2}=setup();
 moveMessages(w2,['a1'],right2,'local',AT);declareFeatures(w2);validate(w2);
 const kept=deleteTasks(w2,right2);
 assert.deepEqual([where(kept,'a2').replyTo,where(kept,'a2').text,where(kept,'a2').taskId],[null,'Invented a2',wrong2],'its reply keeps its words and answers nothing now');
});

test('what a reader refuses: a cross-task reply that no move explains, a bad record, schema 1, an undeclared feature',()=>{
 const {w,right}=setup();
 const cross=structuredClone(w);where(cross,'a2').taskId=right;
 assert.throws(()=>validate(cross),/Invalid message or reply context/);
 for(const bad of [{taskId:right,at:AT,by:'local'},{taskId:'x',at:-1,by:'local'},{taskId:'x',at:AT,by:'agent:nobody'},{taskId:'x',at:AT,by:'local',extra:1},'x']){
  const c=structuredClone(w);c.messages.find(m=>m.id==='c1').movedFrom=bad;if(bad?.taskId===right)c.messages.find(m=>m.id==='c1').taskId=right;declareFeatures(c);
  assert.throws(()=>validate(c),/Invalid message/,JSON.stringify(bad));
 }
 const ok=structuredClone(w);moveMessages(ok,['c1'],right,'local',AT);
 assert.throws(()=>validate(ok),/feature declaration is missing/,'the feature must be declared');
 const old={...structuredClone(ok),version:1};delete old.requiredFeatures;delete old.threadsDone;
 assert.throws(()=>validate(old),/Moved messages require workspace schema version 2/);
 const later={...structuredClone(ok)};declareFeatures(later);later.requiredFeatures=later.requiredFeatures.map(f=>f==='message-moves-v1'?'message-moves-v2':f).sort();
 assert.throws(()=>validate(later),/Unsupported workspace requirements/,'an unknown feature is refused as an older build refuses this one');
});

test('a draft answering a moved message keeps its target and sends a quote of it',()=>{
 const {w,wrong,right}=setup();
 setMessageDraft(w,wrong,'Invented late reply','b2');
 moveMessages(w,['b1','b2'],right,'local',AT);declareFeatures(w);validate(w);
 const sent=submitMessageDraft(w,wrong,AT+5);
 assert.deepEqual([sent.taskId,sent.replyTo],[wrong,'b2']);validate(w);
});

test('a new reply target on another task is only a message moved away from that task',()=>{
 const {w,wrong,right}=setup(),other=newTask('Invented other task');other.id=crypto.randomUUID();w.tasks.push(other);
 moveMessages(w,['c1'],right,'local',AT);declareFeatures(w);
 setMessageDraft(w,wrong,'Invented answer','c1');
 assert.throws(()=>setMessageDraft(w,other.id,'Invented answer','c1'),/reply context is unavailable/);
});

test('links to a moved message open its new task, short and long',()=>{
 const {w,wrong,right}=setup();
 for(const m of w.messages)m.id=crypto.randomUUID();
 w.messages[1].replyTo=w.messages[0].id;w.messages[3].replyTo=w.messages[1].id;w.messages[4].replyTo=w.messages[2].id;w.messages[1].archivedRevision=w.messages[1].id;w.threadsDone[0].rootId=w.messages[0].id;
 const id=w.messages[5].id,short=shortTaskLink(w,wrong,id),long=taskLink(w.id,wrong,id);
 moveMessages(w,[id],right,'local',AT);
 for(const link of [short,long])assert.deepEqual(readTaskLink(link,w),{kind:'task',workspaceId:w.id,taskId:right,messageId:id},link);
 assert.deepEqual(readTaskLink(shortTaskLink(w,wrong),w).taskId,wrong,'a link to the task itself still opens it');
 // A reply that followed its conversation in a merge has no movedFrom of its own; its links follow it too. A message
 // that never moved stays where a link says, unavailable there.
 const [,,b1,,b2]=w.messages;moveMessages(w,[b1.id],right,'local',AT);b2.taskId=right;
 assert.equal(readTaskLink(taskLink(w.id,wrong,b2.id),w).taskId,right);
 assert.equal(readTaskLink(taskLink(w.id,right,w.messages[0].id),w).taskId,right,'a1 never moved: the link names the right task still');
});

test('a thread of agent posts not yet copied when its conversation moved shows there and is copied there, whole',()=>{
 const {w,wrong,right}=setup(),OWNER='invented-account';
 moveMessages(w,wholeConversations(w,['b1']),right,'local',AT+30*60_000);declareFeatures(w);validate(w);
 const posts=[{id:'p1',taskId:wrong,replyTo:'b2',text:'Invented answer',author:'Claude',model:'claude',createdAt:AT+20*60_000},
  {id:'p2',taskId:wrong,replyTo:'p1',text:'Invented more',author:'Claude',model:'claude',createdAt:AT+21*60_000}];
 const home=postHome(w,posts);
 assert.deepEqual(posts.map(home),[right,right],'shown where what they answer is, up the chain');
 const next=validate(withAgentPosts(w,posts,OWNER));
 assert.deepEqual(['p1','p2'].map(id=>where(next,id).taskId),[right,right]);
 assert.equal(withAgentPosts(next,posts,OWNER),null,'nothing held back for later');
});

test('an agent connection’s posts follow their moved copies, and a reply to one is copied beside it',()=>{
 const {w,wrong,right}=setup(),OWNER='invented-account';
 const posts=[{id:'p1',taskId:wrong,replyTo:null,text:'Invented post',author:'Claude',model:'claude',createdAt:AT+20*60_000}];
 const copied=validate(withAgentPosts(w,posts,OWNER));
 moveMessages(copied,['p1'],right,'local',AT+30*60_000);declareFeatures(copied);validate(copied);
 const home=postHome(copied),reply={id:'p2',taskId:wrong,replyTo:'p1',text:'Invented answer',author:OWNER,model:null,createdAt:AT+40*60_000};
 assert.deepEqual([home(posts[0]),home(reply)],[right,right]);
 const next=validate(withAgentPosts(copied,[...posts,reply],OWNER));
 assert.equal(where(next,'p2').taskId,right,'copied onto the task its post moved to');
 const marked=validate(withAgentPosts(next,[...posts,reply],OWNER,[{taskId:wrong,rootId:'p1',at:AT+50*60_000}]));
 assert.deepEqual(marked.threadsDone.find(d=>d.rootId==='p1'),{taskId:right,rootId:'p1',at:AT+50*60_000,author:'local'},'its connection’s done mark lands there too');
});

// Two devices from one synced copy: one moves a conversation while the other does something else to it.
function devices(){
 const s=setup(),mac=structuredClone(s.w),phone=structuredClone(s.w);
 moveMessages(mac,wholeConversations(mac,['b1']),s.right,'local',AT+60*60_000);declareFeatures(mac);
 return {...s,base:s.w,mac:validate(mac),phone};
}
const both=(base,a,b)=>{const one=mergeWorkspaces(base,a,b),two=mergeWorkspaces(base,b,a);assert.deepEqual(one,two,'the same whichever device merges');return one;};

test('merge: a move and an edit of the same message keep both',()=>{
 const {base,mac,phone,right}=devices();
 const m=where(phone,'b2');m.revisions=[{id:'b2-r1',author:'local',model:null,createdAt:AT+61*60_000,text:'Invented edit'}];m.text='Invented b2';
 const merged=both(base,mac,validate(phone)).workspace;
 assert.equal(where(merged,'b2').taskId,right);assert.equal(where(merged,'b2').revisions.length,1);
});

test('merge: a reply written meanwhile goes with the moved conversation, and so does a reply to it, and a done mark',()=>{
 const {base,mac,phone,wrong,right}=devices();
 setMessageDraft(phone,wrong,'Invented reply','b2');const r1=submitMessageDraft(phone,wrong,AT+62*60_000);
 setMessageDraft(phone,wrong,'Invented reply to reply',r1.id);const r2=submitMessageDraft(phone,wrong,AT+63*60_000);
 setThreadDone(phone,wrong,'b1',true,AT+64*60_000);
 const merged=both(base,mac,validate(phone)).workspace;
 assert.deepEqual([r1.id,r2.id].map(id=>where(merged,id).taskId),[right,right]);
 assert.deepEqual(merged.threadsDone.find(d=>d.rootId==='b1')?.taskId,right);
 assert.equal(where(merged,'c1').taskId,wrong,'a message not moved stays');
});

test('merge: moved on both devices to different tasks, the later move stands; deleting the task it came from stops the merge',()=>{
 const {base,mac,phone}=devices(),third=newTask('Invented third task');third.id=crypto.randomUUID();
 for(const w of [base,mac,phone])w.tasks.push(structuredClone(third));
 moveMessages(phone,['b1','b2'],third.id,'local',AT+90*60_000);declareFeatures(phone);
 const merged=both(validate(base),validate(mac),validate(phone)).workspace;
 assert.deepEqual(['b1','b2'].map(id=>where(merged,id).taskId),[third.id,third.id]);
 const d=devices(),gone=deleteTasks(structuredClone(d.phone),d.wrong),result=both(d.base,d.mac,gone);
 assert.ok('cannot' in result,'deleted on one device and moved on the other: the owner chooses a copy, as for any delete against an edit');
});

test('merge: an edit left open on one device goes on after a move on the other',()=>{
 const {base,mac,phone,right}=devices();
 phone.editDrafts=[{messageId:'b2',expectedRevision:'b2',expectedText:'Invented b2',text:'Invented b2, more'}];
 const merged=both(base,mac,validate(phone)).workspace;
 assert.equal(where(merged,'b2').taskId,right);assert.equal(merged.editDrafts.length,1);
});

test('merge: two devices copying one agent post onto the task each holds it on keep one copy, beside what it answers',()=>{
 const {base,mac,phone,wrong,right}=devices();
 const post={id:'p1',replyTo:'b2',text:'Invented answer',author:'Claude',model:'claude',createdAt:AT+70*60_000};
 const a=validate(withAgentPosts(mac,[{...post,taskId:wrong}],'acct')),b=validate(withAgentPosts(phone,[{...post,taskId:wrong}],'acct'));
 assert.deepEqual([where(a,'p1').taskId,where(b,'p1').taskId],[right,wrong]);
 assert.equal(where(both(base,a,b).workspace,'p1').taskId,right);
});

test('merge: a done conversation moved on both devices, moved and reopened, or moved onto a task written on, all merge',()=>{
 const make=()=>{const s=setup(),third=newTask('Invented third task');third.id=crypto.randomUUID();s.w.tasks.push(third);s.w.threadsDone.push({taskId:s.wrong,rootId:'b1',at:AT+30*60_000,author:'local'});declareFeatures(s.w);return {...s,base:validate(s.w),third:third.id};};
 let s=make(),mac=structuredClone(s.base),phone=structuredClone(s.base);
 moveMessages(mac,['b1','b2'],s.right,'local',AT+60*60_000);moveMessages(phone,['b1','b2'],s.third,'local',AT+61*60_000);
 for(const w of [mac,phone])declareFeatures(w);
 let merged=both(s.base,validate(mac),validate(phone)).workspace;
 assert.deepEqual([where(merged,'b1').taskId,merged.threadsDone.find(d=>d.rootId==='b1').taskId],[s.third,s.third],'the later move, its mark with it');
 s=make();mac=structuredClone(s.base);phone=structuredClone(s.base);
 moveMessages(mac,['b1','b2'],s.right,'local',AT+60*60_000);declareFeatures(mac);
 setThreadDone(phone,s.wrong,'b1',false);
 merged=both(s.base,validate(mac),validate(phone)).workspace;
 assert.deepEqual([where(merged,'b1').taskId,merged.threadsDone.some(d=>d.rootId==='b1')],[s.right,false],'moved, and reopened');
 s=make();mac=structuredClone(s.base);phone=structuredClone(s.base);
 moveMessages(mac,['b1','b2'],s.right,'local',AT+60*60_000);declareFeatures(mac);
 setMessageDraft(phone,s.right,'Invented note on the right task',null);submitMessageDraft(phone,s.right,AT+62*60_000);
 merged=both(s.base,validate(mac),validate(phone)).workspace;
 assert.deepEqual([where(merged,'b1').taskId,merged.messages.filter(m=>m.taskId===s.right).length],[s.right,3],'moved onto a task the other device wrote on');
});

test('merge: a reply one device added and moved with its conversation goes where the later move took the rest',()=>{
 const {w:base,wrong,right}=setup(),third=newTask('Invented third task');third.id=crypto.randomUUID();
 const b=structuredClone(base),a=structuredClone(base);for(const w of [a,b,base])w.tasks.push(structuredClone(third));
 b.messages.push({id:'y',taskId:wrong,author:'local',model:null,createdAt:AT+50*60_000,text:'Invented y',replyTo:'b2'});
 moveMessages(b,['b1','b2','y'],third.id,'local',AT+60*60_000);
 moveMessages(a,['b1','b2'],right,'local',AT+70*60_000);
 for(const w of [a,b])declareFeatures(w);
 const merged=both(validate(base),validate(a),validate(b)).workspace;
 assert.deepEqual(['b1','b2','y'].map(id=>where(merged,id).taskId),[right,right,right]);
});

test('merge: after a move has synced, deleting the emptied task and editing a moved message both stand',()=>{
 const {mac,wrong}=devices();
 // Everything else on the wrong task has gone too, so the move left it empty.
 mac.messages=mac.messages.filter(m=>m.taskId!==wrong);mac.threadsDone=[];
 const start=validate(mac),gone=deleteTasks(structuredClone(start),wrong),edit=structuredClone(start);
 where(edit,'b2').revisions=[{id:'b2-r1',author:'local',model:null,createdAt:AT+80*60_000,text:'Invented edit'}];
 const merged=both(start,gone,validate(edit)).workspace;
 assert.equal(merged.tasks.some(t=>t.id===wrong),false);assert.equal(where(merged,'b2').revisions.length,1);
});

test('merge: of a move and an Undo, the later stands',()=>{
 const {mac,wrong,right}=devices(),third=newTask('Invented third task');third.id=crypto.randomUUID();
 mac.tasks.push(third);const synced=validate(mac);
 const v=Object.fromEntries(['b1','b2'].map(id=>[id,{taskId:right,movedFrom:{taskId:wrong,at:AT+60*60_000,by:'local'}}]));
 const values={before:{messages:Object.fromEntries(['b1','b2'].map(id=>[id,{taskId:wrong}])),done:[]},after:{messages:v,done:[]}};
 for(const [undoAt,moveAt,expected] of [[AT+90*60_000,AT+80*60_000,wrong],[AT+80*60_000,AT+90*60_000,third.id]]){
  const a=structuredClone(synced),b=structuredClone(synced);
  assert.equal(undoMove(a,values,'local',undoAt),null);
  moveMessages(b,['b1','b2'],third.id,'local',moveAt);
  assert.equal(where(both(synced,validate(a),validate(b)).workspace,'b1').taskId,expected);
 }
});

test('merge: a reply written on the old task to a message already known to have moved stays where it was written',()=>{
 const {mac,wrong}=devices(),third=newTask('Invented third task');third.id=crypto.randomUUID();
 mac.tasks.push(third);const synced=validate(mac),a=structuredClone(synced),b=structuredClone(synced);
 setMessageDraft(b,wrong,'Invented late answer','b2');const late=submitMessageDraft(b,wrong,AT+70*60_000);
 moveMessages(a,['b1','b2'],third.id,'local',AT+71*60_000);
 const merged=both(synced,validate(a),validate(b)).workspace;
 assert.deepEqual([where(merged,'b2').taskId,where(merged,late.id).taskId],[third.id,wrong]);
});

test('merge: a done mark on the old task stops the merge when the other device has written in that conversation since it moved',()=>{
 const {base,mac,phone,wrong,right}=devices();
 setMessageDraft(mac,right,'Invented reply after the move','b2');submitMessageDraft(mac,right,AT+65*60_000);
 setThreadDone(phone,wrong,'b1',true,AT+66*60_000);
 const result=both(base,validate(mac),validate(phone));
 assert.ok('cannot' in result,'as without a move: the owner sees the reply, not a conversation folded over it');
});

test('merge: choosing the copy that moved a done mark keeps the mark; choosing the one that reopened it drops it',()=>{
 const {w:base,wrong,right}=setup(),mac=structuredClone(base),phone=structuredClone(base);
 moveMessages(mac,wholeConversations(mac,['a1']),right,'local',AT+60*60_000);declareFeatures(mac);
 setThreadDone(phone,wrong,'a1',false);
 const moved=validate(mac),reopened=validate(phone);
 assert.deepEqual(mergeWorkspaces(base,moved,reopened,validate,'l').workspace.threadsDone,[{taskId:right,rootId:'a1',at:AT+10*60_000,author:'local'}]);
 assert.deepEqual(mergeWorkspaces(base,moved,reopened,validate,'r').workspace.threadsDone??[],[]);
});

test('Undo refuses after a reply carried onto the new task by a merge, and after one timed before the move by its clock',()=>{
 const {base,mac,phone,wrong,right}=devices();
 const values={before:{messages:{b1:{taskId:wrong},b2:{taskId:wrong}},done:[]},after:{messages:Object.fromEntries(['b1','b2'].map(id=>[id,{taskId:right,movedFrom:{taskId:wrong,at:AT+60*60_000,by:'local'}}])),done:[],answered:[]}};
 setMessageDraft(phone,wrong,'Invented reply written before the move arrived','b2');const carried=submitMessageDraft(phone,wrong,AT+59*60_000);
 const merged=both(base,mac,validate(phone)).workspace;
 assert.equal(where(merged,carried.id).taskId,right);
 assert.match(undoMove(structuredClone(merged),values,'local',AT+70*60_000),/replied/);
 const early=structuredClone(mac);early.messages.push({id:'early',taskId:right,author:'local',model:null,createdAt:AT,text:'Invented reply, clock behind',replyTo:'b2'});
 assert.match(undoMove(validate(early),values,'local',AT+70*60_000),/replied/);
});

test('Undo leaves a conversation the owner reopened on the new task reopened',()=>{
 const {w,right}=setup();
 const v=moveMessages(w,wholeConversations(w,['a1']),right,'local',AT+60*60_000);declareFeatures(w);
 setThreadDone(w,right,'a1',false);
 assert.equal(undoMove(w,v,'local',AT+61*60_000),null);
 assert.deepEqual(validate(w).threadsDone,[]);
});

test('deleting a task drops its words quoted in a reply left on another task',()=>{
 const {w,wrong,right}=setup();
 where(w,'a2').text='> Invented a1\n\nInvented own words';
 moveMessages(w,['a1'],right,'local',AT);declareFeatures(w);validate(w);
 const kept=deleteTasks(w,right);
 assert.deepEqual([where(kept,'a2').replyTo,where(kept,'a2').text,where(kept,'a2').taskId],[null,'Invented own words',wrong]);
});

test('a conversation holding a message with a recorded acknowledgment stays where it is',()=>{
 const {w,right}=setup();
 w.personalAcks=[{id:'ack',kind:'read',messageId:'b2',revisionId:'b2',actorId:'human',fingerprint:'f'.repeat(64),at:AT}];
 assert.match(unmovable(w,['b1']),/recorded acknowledgment/);
 assert.throws(()=>moveMessages(structuredClone(w),['b1'],right,'local',AT),/recorded acknowledgment/);
 assert.equal(unmovable(w,['c1']),null,'another conversation still moves');
});
