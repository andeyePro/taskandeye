import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,validate}from'../.test-output/model.mjs';
import{previewNativeMigration,applyNativeMigration}from'../.test-output/native-migration.mjs';
import{setMessageDraft,submitMessageDraft,beginMessageEdit,updateMessageEdit,submitMessageEdit,isMessageArchived,setMessageArchived}from'../.test-output/conversation.mjs';
import{amendNativeMessage,nativeAmendmentHead}from'../.test-output/native-amendments.mjs';
const reference=JSON.parse(await readFile(new URL('fixtures/native-message-write-foundation.json',import.meta.url),'utf8'));
const raw=await readFile(new URL('fixtures/native-semantic-workspace-data.json',import.meta.url),'utf8');
const imported=()=>{const w=workspace('empty');return applyNativeMigration(w,previewNativeMigration(w,raw),Date.now())};
const human=w=>w.messages.find(m=>m.sourceAttribution?.actor==='local');
const text=s=>s.pattern.repeat(s.count);
// Aggregate activity capacity needs the separate native writer metadata ledger.
const capacity=new Set(['send-escaped-nul-8000','edit-escaped-nul-8000','send-aggregate-full']);
for(const item of reference.cases.filter(c=>!capacity.has(c.id)))test('actual native message write boundary: '+item.id,()=>{
 const w=imported(),m=human(w),input=text(item.input),beforeSource=structuredClone(w.nativeImport);
 if(item.operation==='edit'){
  amendNativeMessage(w,m.id,'edit',Date.now(),nativeAmendmentHead(w,m.id),text(item.setup[0]));
  beginMessageEdit(w,m.taskId,m.id);updateMessageEdit(w,m.taskId,m.id,input);
 }else setMessageDraft(w,m.taskId,input,null);
 const before=structuredClone(w);
 if(item.error!==null||item.readError!==null){assert.throws(()=>item.operation==='edit'?submitMessageEdit(w,m.taskId,m.id):submitMessageDraft(w,m.taskId));assert.deepEqual(w,before)}
 else if(item.operation==='edit'){
  assert.equal(submitMessageEdit(w,m.taskId,m.id),!item.unchanged);
  if(item.unchanged){const expected=structuredClone(before);expected.editDrafts=[];assert.deepEqual(w,expected)}else assert.equal(w.messages.find(x=>x.id===m.id).revisions.at(-1).text,input);
 }else assert.equal(submitMessageDraft(w,m.taskId).text,input);
 assert.deepEqual(w.nativeImport,beforeSource);validate(w);
});
test('canonical-equivalent native amendments create no revision, metadata or archive change',()=>{
 const w=imported(),m=human(w);amendNativeMessage(w,m.id,'edit',Date.now(),nativeAmendmentHead(w,m.id),'café');setMessageArchived(w,m.taskId,m.id,true);
 const before=structuredClone(w);amendNativeMessage(w,m.id,'edit',Date.now(),nativeAmendmentHead(w,m.id),'cafe\u0301');assert.deepEqual(w,before);assert.equal(isMessageArchived(human(w),w),true);
 assert.throws(()=>amendNativeMessage(w,m.id,'edit',Date.now(),nativeAmendmentHead(w,m.id),'different cafe\u0301'),/NFC/);assert.deepEqual(w,before);
});
test('native constraints also cover edits to new local messages, without changing generic workspaces',()=>{
 const w=imported(),m=human(w);setMessageDraft(w,m.taskId,'café',null);const sent=submitMessageDraft(w,m.taskId);beginMessageEdit(w,m.taskId,sent.id);updateMessageEdit(w,m.taskId,sent.id,'cafe\u0301');assert.equal(submitMessageEdit(w,m.taskId,sent.id),false);assert.equal(sent.revisions,undefined);
 updateMessageEdit(w,m.taskId,sent.id,'x'.repeat(8001));const before=structuredClone(w);assert.throws(()=>submitMessageEdit(w,m.taskId,sent.id),/8,000/);assert.deepEqual(w,before);
 const generic=workspace('empty');generic.tasks=[structuredClone(w.tasks[0])];setMessageDraft(generic,m.taskId,'cafe\u0301',null);assert.equal(submitMessageDraft(generic,m.taskId).text,'cafe\u0301');
});

test('withdrawn native messages reject even an equivalent direct edit before the no-op comparison',()=>{
 const w=imported(),m=human(w);amendNativeMessage(w,m.id,'withdraw',Date.now(),nativeAmendmentHead(w,m.id));const before=structuredClone(w);assert.throws(()=>amendNativeMessage(w,m.id,'edit',Date.now(),nativeAmendmentHead(w,m.id),m.text),/Restore/);assert.deepEqual(w,before);
});
