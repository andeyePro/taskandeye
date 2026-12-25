import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspace,validate} from '../.test-output/model.mjs';
import {setMessageDraft,submitMessageDraft,setMessageWithdrawn,messagePreview,deleteMessage,messageDeleted} from '../.test-output/conversation.mjs';
import {searchTasks,taskLink,readTaskLink,unavailableRoute} from '../.test-output/navigation.mjs';
import {backup,restore} from '../.test-output/storage.mjs';
import {differences} from '../.test-output/conflicts.mjs';
function fixture(){const w=workspace('demo'),task=w.tasks[1].id;setMessageDraft(w,task,'Retained cobalt original',null);const original=submitMessageDraft(w,task,100);setMessageDraft(w,task,'Reply still accessible',original.id);submitMessageDraft(w,task,200);setMessageDraft(w,task,'Unsent draft',original.id);return {w,task,original};}
test('withdrawal preserves identity, original text, creation time, reply and drafts; restore removes optional state',()=>{
 const {w,task,original}=fixture(),before=structuredClone(w);assert.equal(setMessageWithdrawn(w,task,original.id,true,300),true);assert.deepEqual({...original,withdrawnAt:undefined},{...before.messages[0],withdrawnAt:undefined});assert.equal(original.withdrawnAt,300);assert.equal(setMessageWithdrawn(w,task,original.id,true,999),false);assert.equal(original.withdrawnAt,300);assert.deepEqual(w.messages[1],before.messages[1]);assert.deepEqual(w.drafts,before.drafts);assert.deepEqual(validate(w),w);assert.equal(unavailableRoute(readTaskLink(taskLink(w.id,task,original.id)),w),null);
 assert.equal(setMessageWithdrawn(w,task,original.id,false),true);assert.equal(Object.hasOwn(original,'withdrawnAt'),false);assert.equal(setMessageWithdrawn(w,task,original.id,false),false);assert.deepEqual(w,before);
});
test('withdrawn text is excluded from search and previews then restored without changing drafts',()=>{
 const {w,task,original}=fixture();assert.equal(searchTasks(w,'cobalt').messageHits.get(task).id,original.id);setMessageWithdrawn(w,task,original.id,true,0);assert.equal(searchTasks(w,'cobalt').matches.size,0);assert.equal(searchTasks(w,'Reply still').messageHits.get(task).id,w.messages[1].id);assert.equal(messagePreview(original),'Message withdrawn.');assert.equal(searchTasks(w,'Unsent draft').matches.size,0);setMessageWithdrawn(w,task,original.id,false);assert.equal(messagePreview(original),original.text);assert.equal(searchTasks(w,'cobalt').matches.size,1);
});
test('invalid timestamps or wrong task fail without changing messages; old backups remain visible',async()=>{
 const {w,task,original}=fixture(),before=structuredClone(w);assert.equal(Object.hasOwn((await restore(await backup(w))).messages[0],'withdrawnAt'),false);
 for(const now of [-1,NaN,Infinity,true,253402300800000]){assert.throws(()=>setMessageWithdrawn(w,task,original.id,true,now),/timestamp/);assert.deepEqual(w,before);}
 assert.throws(()=>setMessageWithdrawn(w,w.tasks[2].id,original.id,true,1),/unavailable/);assert.deepEqual(w,before);
 for(const withdrawnAt of [null,false,'1',-1,0.5,Infinity]){const bad=structuredClone(w);bad.messages[0].withdrawnAt=withdrawnAt;assert.throws(()=>validate(bad));}
});
test('compressed backup/reload preserves withdrawn content/reply links and flags; conflict comparison detects state-only change',async()=>{
 const {w,task,original}=fixture(),before=structuredClone(w);setMessageWithdrawn(w,task,original.id,true,50);const reloaded=await restore(await backup(w));assert.deepEqual(reloaded,w);assert.equal(reloaded.messages[0].text,before.messages[0].text);assert.equal(reloaded.messages[1].replyTo,original.id);assert.ok(differences({device:{workspace:w},remote:{workspace:before}}).some(d=>d.label==='Conversation messages'));
});

test('checked visibility rejects changed revision, exact text or withdrawal state before mutation',()=>{
 const {w,task,original}=fixture(),expected={revision:original.id,text:original.text,withdrawnAt:undefined};
 for(const mutate of[x=>x.messages[0].revisions=[{id:'later-revision',author:'local',model:null,createdAt:500,text:'New revision'}],x=>x.messages[0].text='Same ID changed exact snapshot',x=>x.messages[0].withdrawnAt=400]){const changed=structuredClone(w);mutate(changed);const before=structuredClone(changed);assert.throws(()=>setMessageWithdrawn(changed,task,original.id,true,600,expected),/message changed/);assert.deepEqual(changed,before)}
 assert.equal(setMessageWithdrawn(w,task,original.id,true,700,expected),true);assert.equal(original.withdrawnAt,700);
});
test('checked restore matches the shown withdrawal timestamp and retains intervening content on rejection',()=>{
 const {w,task,original}=fixture();setMessageWithdrawn(w,task,original.id,true,300);const expected={revision:original.id,text:original.text,withdrawnAt:300};original.withdrawnAt=400;const before=structuredClone(w);assert.throws(()=>setMessageWithdrawn(w,task,original.id,false,500,expected),/message changed/);assert.deepEqual(w,before);assert.equal(setMessageWithdrawn(w,task,original.id,false,500,{...expected,withdrawnAt:400}),true);assert.equal(original.withdrawnAt,undefined);
});
test('delete scrubs text, images, revisions and edit drafts but keeps the id and replies; it cannot be restored or repeated on others\' messages',()=>{
 const {w,task,original}=fixture();original.images=[{id:'img',name:'a.png',type:'image/png',bytes:1,width:1,height:1}];original.revisions=[{id:'rev-1',author:'local',model:null,createdAt:150,text:'Retained cobalt edit'}];
 const reply=w.messages[1],before=structuredClone(reply);assert.equal(messageDeleted(original),false);
 assert.throws(()=>deleteMessage(w,task,original.id,300,{revision:original.id,text:'stale',withdrawnAt:undefined}),/changed/);
 deleteMessage(w,task,original.id,300);
 assert.equal(messageDeleted(original),true);assert.equal(original.withdrawnAt,300);assert.equal(original.images,undefined);assert.equal(original.revisions,undefined);assert.equal(messagePreview(original),'Deleted message.');
 assert.equal(JSON.stringify(w).includes('cobalt'),false,'no copy of the text remains');
 assert.deepEqual(w.messages[1],before);assert.equal(validate(w).messages[0].id,original.id);assert.equal(searchTasks(w,'cobalt').matches.size,0);
 assert.throws(()=>setMessageWithdrawn(w,task,original.id,false),/cannot be restored/);
 assert.throws(()=>deleteMessage(w,task,'missing',1),/unavailable/);
 const other=structuredClone(w);other.messages[1].author='fixture-agent';other.messages[1].model='fixture-agent-model';assert.throws(()=>deleteMessage(other,task,reply.id,1),/Only the person/);
});
