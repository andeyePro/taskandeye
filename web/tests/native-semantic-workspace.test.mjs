import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,validate}from'../.test-output/model.mjs';
import{previewNativeMigration,applyNativeMigration}from'../.test-output/native-migration.mjs';
import{nativeReplyClosedIDs}from'../.test-output/native-conversation-visibility.mjs';
import{personalMessageFlags}from'../.test-output/personal.mjs';
import{amendNativeMessage,nativeAmendmentHead}from'../.test-output/native-amendments.mjs';
import{setMessageDraft,submitMessageDraft}from'../.test-output/conversation.mjs';
import{parseNativeBridge,nativeHash}from'../.test-output/native-schema.mjs';
import{backup,restore}from'../.test-output/storage.mjs';
const raw=await readFile(new URL('fixtures/native-semantic-workspace-data.json',import.meta.url),'utf8'),source=await readFile(new URL('fixtures/native-semantic-workspace-source.json',import.meta.url),'utf8'),reference=JSON.parse(await readFile(new URL('fixtures/native-semantic-workspace-phases.json',import.meta.url),'utf8'));
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const imported=()=>{const w=workspace('empty');return applyNativeMigration(w,previewNativeMigration(w,raw),Date.now())};
const visible=w=>{const messages=w.messages.filter(m=>m.taskId===reference.taskID),closed=nativeReplyClosedIDs(w,reference.taskID,personalMessageFlags(core,w),messages);return messages.filter(m=>!closed.has(m.id)).map(m=>m.id).sort()};
test('actual native data-only export preserves Astra records without fabricated colour slots or vault projections',()=>{
 const {bridge,source:s}=parseNativeBridge(raw),w=imported();
 assert.equal(bridge.format,'taskandeye-web-native-data');assert.equal(bridge.sourceJSON,source);assert.equal(bridge.sourceSHA256,nativeHash(source));assert.deepEqual(s.colours,{local:0});assert.deepEqual(bridge.projections,[]);
 assert.equal(w.messages.length,3);assert.equal(w.nativeImport.bridgeJSON,raw);assert.deepEqual(visible(w),reference.phases[0].visible);validate(w);
});
test('native source quote context survives actual edits and deletion with exact generation-order visibility',async()=>{
 const w=imported(),archive=structuredClone(w.nativeImport),first=reference.firstHumanID,second=reference.secondHumanID;
 for(const [i,id]of[[1,first],[2,second]]){
  const text=reference.phases[i].messages.find(m=>m.id===id).text;
  amendNativeMessage(w,id,'edit',Date.now(),nativeAmendmentHead(w,id),text);
  assert.deepEqual(visible(w),reference.phases[i].visible);validate(w);
 }
 amendNativeMessage(w,second,'withdraw',Date.now(),nativeAmendmentHead(w,second));
 assert.deepEqual(visible(w),reference.phases[3].visible);assert.deepEqual(w.nativeImport,archive);assert.equal(w.personalAcks,undefined);assert.deepEqual(await restore(await backup(w)),w);
});
test('a human can quote an earlier human message in a native workspace while delivery remains addressed to Astra',()=>{
 const w=imported(),target=w.messages.find(m=>m.id===reference.firstHumanID);
 setMessageDraft(w,target.taskId,'A new human quote of an earlier human comment',target.id);
 assert.equal(w.drafts[0].recipientId,w.personal.importedAgentId);assert.equal(w.drafts[0].actorId,w.personal.humanId);assert.equal(w.drafts[0].replyTo,target.id);
 const sent=submitMessageDraft(w,target.taskId,Date.now());assert.equal(sent.recipientId,w.personal.importedAgentId);assert.equal(sent.replyRevision,target.id);validate(w);assert.doesNotThrow(()=>personalMessageFlags(core,w));
});
test('data-only coverage remains complete and cannot impersonate vault-projection bridge v1',()=>{
 for(const mutate of[b=>{b.format='taskandeye-web-native-bridge';b.producer='taskandeye-web-export/v1'},b=>b.coverage.pop(),b=>b.projections.push({path:'unclaimed.md',text:'invented',sha256:nativeHash('invented')}),b=>b.coverage[0].sourceLogSHA256='bad']){
  const b=JSON.parse(raw);mutate(b);assert.throws(()=>parseNativeBridge(JSON.stringify(b)));
 }
});
