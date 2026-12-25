import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const{workspace,newTask,validate,declareFeatures}=await import('../.test-output/model.mjs');
const{previewNativeMigration,applyNativeMigration}=await import('../.test-output/native-migration.mjs');
const{setMessageArchived,isMessageArchived,setMessageDraft,submitMessageDraft}=await import('../.test-output/conversation.mjs');
const{moveMessages,undoMove,unmovable}=await import('../.test-output/message-moves.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const raw=await readFile(new URL('fixtures/native-semantic-workspace-data.json',import.meta.url),'utf8');
const AT=Date.UTC(2026,10,20,9);
function setup(){
 const w0=workspace('empty'),w=applyNativeMigration(w0,previewNativeMigration(w0,raw),AT);
 const from=w.messages.find(m=>m.author==='imported').taskId,other=newTask('Invented right task',null,w),to=other.id;w.tasks.push(other);
 setMessageDraft(w,from,'Invented note written here',null);const note=submitMessageDraft(w,from,AT+1000).id;
 assert.equal(setMessageArchived(w,from,note,true),true);
 return {w:validate(w),from,to,note};
}
const where=(w,id)=>w.messages.find(m=>m.id===id);

test('a message written here moves in an imported workspace, its archive record with it, and Undo brings both back',()=>{
 const {w,from,to,note}=setup();
 assert.ok(w.nativeConversationVisibility.archived[`${from}:${note}`]);
 const v=moveMessages(w,[note],to,'local',AT+2000);declareFeatures(w);
 const moved=validate(w);
 assert.equal(where(moved,note).taskId,to);
 assert.equal(moved.nativeConversationVisibility.archived[`${from}:${note}`],undefined);
 assert.equal(isMessageArchived(where(moved,note),moved),true,'still archived where it is now');
 assert.equal(undoMove(moved,v,'local',AT+3000),null);
 const back=validate(moved);
 assert.ok(back.nativeConversationVisibility.archived[`${from}:${note}`]);assert.equal(isMessageArchived(where(back,note),back),true);
});

test('a message from the Mac app stays on its node, with the reason, as does everything while the Mac app owns the conversations',()=>{
 const {w,to}=setup(),mac=w.messages.find(m=>m.author==='imported');
 assert.throws(()=>moveMessages(structuredClone(w),[mac.id],to,'local',AT),/holds messages brought from the Mac app, which stay on the task their source record puts them on/);
 const owned={...structuredClone(w),requiredFeatures:[...w.requiredFeatures,'native-owner-commands-v1']};
 assert.match(unmovable(owned,[]),/The Mac app owns this workspace’s conversations/);
});

test('merge: a move on one device and another change on the other keep the archive record, under the new task',()=>{
 const {w:base,from,to,note}=setup(),mac=structuredClone(base),phone=structuredClone(base);
 moveMessages(mac,[note],to,'local',AT+2000);declareFeatures(mac);
 // A message written here counts against the Mac app's activity (nativeCapacity), which merges only unchanged, as before
 // moves: the other device renames the workspace instead.
 phone.name='Invented renamed workspace';
 for(const [l,r] of [[validate(mac),validate(phone)],[validate(phone),validate(mac)]]){
  const result=mergeWorkspaces(base,l,r),merged=result.workspace;
  assert.ok(merged,'it merges: '+result.cannot);
  assert.equal(where(merged,note).taskId,to);
  assert.ok(merged.nativeConversationVisibility.archived[`${to}:${note}`]);assert.equal(merged.nativeConversationVisibility.archived[`${from}:${note}`],undefined);
 }
});

test('a reply written here to a Mac app message cannot be moved away from it, chosen alone or from its own menu',()=>{
 const {w,from,to}=setup(),mac=w.messages.find(m=>m.author==='imported');
 setMessageDraft(w,from,'Invented answer to the Mac question',mac.id);const reply=submitMessageDraft(w,from,AT+1500).id;validate(w);
 assert.match(unmovable(w,[reply]),/holds messages brought from the Mac app/,'so its Move button is not offered');
 assert.throws(()=>moveMessages(structuredClone(w),[reply],to,'local',AT+2000),/holds messages brought from the Mac app/,'nor a selection of it alone');
});
