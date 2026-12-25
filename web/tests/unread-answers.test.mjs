import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const model=await import('../.test-output/model.mjs');
const nav=await import('../.test-output/priority-navigation.mjs');
const{setMessageDraft,submitMessageDraft}=await import('../.test-output/conversation.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{markRead}=await import('../.test-output/read-marks.mjs');

const H=3600000,NOW=Date.UTC(2027,1,10,9);
const seen=(tasks=[])=>({base:NOW-24*H,tasks:new Map(tasks)});
function asked(){
 const w=model.workspace('empty'),t=model.newTask('Invented question task',null),other=model.newTask('Invented quiet task',null);w.tasks=[t,other];
 setMessageDraft(w,t.id,'Invented: can you check the figure?',null);const m=submitMessageDraft(w,t.id,NOW-2*H,'agent:claude');
 return{w,t,m};
}
const reply=(t,m,at=NOW-H,extra={})=>({id:'r1',taskId:t.id,replyTo:m.id,createdAt:at,own:false,author:'Claude',text:'Invented answer',...extra});
const unread=(w,c,now=NOW)=>Object.fromEntries([...nav.unreadAnswers(w,c,now)].map(([id,a])=>[id,a.agent]));

test('an agent\'s answer after his message waits for him, named, on its task only',()=>{
 const{w,t,m}=asked();
 assert.deepEqual(unread(w,{replies:[reply(t,m)],marks:[],seen:seen()}),{[t.id]:'Claude'});
 w.messages.push({id:'p1',taskId:t.id,author:'agent:claude',model:'claude-x',createdAt:NOW-H,text:'Invented answer',replyTo:m.id});
 assert.deepEqual(unread(w,{replies:[],marks:[],seen:seen()}),{[t.id]:'Claude'});
});
test('nothing waits before he wrote, while his own message is the latest, or with no record of what this device has shown',()=>{
 const{w,t,m}=asked();
 assert.deepEqual(unread(w,{replies:[],marks:[],seen:seen()}),{},'only his question');
 assert.deepEqual(unread(w,{replies:[reply(t,m)],marks:[]}),{},'no seen record: nothing counts, as for Next');
 assert.deepEqual(unread(w,{replies:[reply(t,m,NOW-3*H)],marks:[],seen:seen()}),{},'an agent post before his message answers nothing');
 assert.deepEqual(unread(w,{replies:[reply(t,m,NOW-H)],marks:[],seen:{base:NOW-H,tasks:new Map()}}),{},'not newer than the base: old news on a new device');
});
test('unread for a week, a plain answer is no longer marked; one that needs him is, until he answers',()=>{
 const{w,t,m}=asked(),base={base:-Infinity,tasks:new Map()},week=7*24*H,c=extra=>({replies:[reply(t,m,NOW-H,extra)],marks:[],seen:base});
 assert.deepEqual(unread(w,c(),NOW-H+week-1),{[t.id]:'Claude'});assert.deepEqual(unread(w,c(),NOW-H+week),{});
 assert.deepEqual(unread(w,c({needsYou:true}),NOW+5*week),{[t.id]:'Claude'});
});
test('reading it or replying clears it; a newer answer brings it back',()=>{
 const{w,t,m}=asked(),c={replies:[reply(t,m)],marks:[],seen:seen([[t.id,NOW-H]])};
 assert.deepEqual(unread(w,c),{},'shown on this device');
 const marked=structuredClone(w);assert.ok(markRead(marked,'owner',t.id,NOW-H));
 assert.deepEqual(unread(marked,{...c,seen:seen()}),{},'past his read mark, from another device');
 setMessageDraft(w,t.id,'Invented: thanks, and the second figure?',null);submitMessageDraft(w,t.id,NOW-H/2,'agent:claude');
 assert.deepEqual(unread(w,{...c,seen:seen()}),{},'he replied: his message is the latest');
 assert.deepEqual(unread(w,{...c,replies:[...c.replies,reply(t,m,NOW-H/4,{id:'r2'})]}),{[t.id]:'Claude'},'a newer answer, unread');
});
test('read on one device, it is read on every other, for the mark and for Next; what came after is not',()=>{
 const{w,t,m}=asked(),mac=structuredClone(w),phone=structuredClone(w),both=[reply(t,m)];phone.name='Invented rename';
 assert.ok(markRead(mac,'owner',t.id,NOW-H));
 const synced=mergeWorkspaces(w,phone,mac,x=>x).workspace,c={replies:both,marks:[],seen:seen()};
 assert.deepEqual(unread(synced,c),{});assert.equal(nav.delegatedTasks(synced,c,NOW).answered.has(t.id),false,'Next: read, though this device never showed it');
 assert.deepEqual(unread(synced,{...c,replies:[...both,reply(t,m,NOW-H+1,{id:'r2'})]}),{[t.id]:'Claude'},'an answer newer than what he saw');
 // Two devices read to different points: the later stands, whichever merges.
 const later=structuredClone(phone);assert.ok(markRead(later,'owner',t.id,NOW-H/2));
 for(const x of[mergeWorkspaces(w,later,mac,x=>x),mergeWorkspaces(w,mac,later,x=>x)])assert.deepEqual(x.workspace.readMarks,[{who:'owner',taskId:t.id,at:NOW-H/2}]);
});
test('an archived answer, a conversation marked Done and Next moving on from it clear it; a status post is no answer',()=>{
 const{w,t,m}=asked(),c={replies:[reply(t,m)],marks:[],seen:seen()};
 assert.deepEqual(unread(w,{...c,marks:[{taskId:t.id,rootId:m.id,at:NOW-H/2}]}),{},'thread done');
 assert.deepEqual(unread(w,{...c,passed:new Map([[t.id,NOW-H]])}),{},'Next moved on from it here');
 const archived=structuredClone(w);archived.messages.push({id:'p1',taskId:t.id,author:'agent:claude',model:'claude-x',createdAt:NOW-H,text:'Invented answer',replyTo:m.id});
 assert.deepEqual(unread(archived,{replies:[],marks:[],seen:seen()}),{[t.id]:'Claude'});
 archived.messages.at(-1).archivedRevision='p1';
 assert.deepEqual(unread(archived,{replies:[],marks:[],seen:seen()}),{},'an archived answer is dealt with');
 assert.deepEqual(unread(w,{...c,replies:[reply(t,m,NOW-H,{text:'Closed by Claude: invented summary'})]}),{},'a status post');
});
