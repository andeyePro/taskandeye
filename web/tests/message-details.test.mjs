import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import{gunzipSync}from'node:zlib';import{createHash}from'node:crypto';
import{workspace,validate}from'../.test-output/model.mjs';import{previewNativeMigration,applyNativeMigration}from'../.test-output/native-migration.mjs';
import{messageTimestamps}from'../.test-output/message-details.mjs';import{amendNativeMessage,nativeAmendmentHead}from'../.test-output/native-amendments.mjs';
import{beginMessageEdit,updateMessageEdit,submitMessageEdit}from'../.test-output/conversation.mjs';
const reference=JSON.parse(await readFile(new URL('fixtures/native-message-details-foundation.json',import.meta.url),'utf8'));
const imported=row=>{const bytes=gunzipSync(Buffer.from(row.bridgeGzipBase64,'base64'));assert.equal(createHash('sha256').update(bytes).digest('hex'),row.bridgeSHA256);const empty=workspace('empty');return applyNativeMigration(empty,previewNativeMigration(empty,bytes.toString('utf8')),Date.now())};
for(const row of reference.observations)test('actual native MessageTimestamps.read: '+row.phase,()=>{
 const w=imported(row),m=w.messages.find(m=>m.id===row.messageID);assert.ok(m);const before=structuredClone(w),stamps=messageTimestamps(w,m);assert.deepEqual(stamps,{created:row.created===null?null:Date.parse(row.created),edited:row.edited===null?null:Date.parse(row.edited),localEdit:false});assert.deepEqual(w,before);validate(w);
});
test('modern canonical-equivalent no-op keeps the actual native timestamps and source intact',()=>{
 const row=reference.observations.find(r=>r.phase==='sent'),w=imported(row),m=w.messages.find(m=>m.id===row.messageID),stamps=messageTimestamps(w,m),source=structuredClone(w.nativeImport);beginMessageEdit(w,m.taskId,m.id);updateMessageEdit(w,m.taskId,m.id,'cafe\u0301');assert.equal(submitMessageEdit(w,m.taskId,m.id),false);assert.deepEqual(messageTimestamps(w,w.messages.find(m=>m.id===row.messageID)),stamps);assert.deepEqual(w.nativeImport,source);assert.equal(w.nativeMessageAmendments,undefined);
});
test('local amendments report their own clock in operation order, including a backwards simulated clock, without backfilling native creation time',async()=>{
 const row=reference.observations.find(r=>r.phase==='sent'),modern=imported(row),legacyRaw=await readFile(new URL('fixtures/native-legacy-bridge.json',import.meta.url),'utf8'),empty=workspace('empty'),legacy=applyNativeMigration(empty,previewNativeMigration(empty,legacyRaw),Date.now());
 for(const w of[modern,legacy]){
  const m=w===modern?w.messages.find(m=>m.id===row.messageID):w.messages.find(m=>m.sourceAttribution?.protocol==='legacy-exchange-v1'&&m.sourceAttribution.actor==='local');assert.ok(m);const created=messageTimestamps(w,m).created;
  const source=structuredClone(w.nativeImport);amendNativeMessage(w,m.id,'edit',1000,nativeAmendmentHead(w,m.id),'First invented local edit');amendNativeMessage(w,m.id,'edit',500,nativeAmendmentHead(w,m.id),'Later invented local edit');const stamps=messageTimestamps(w,w.messages.find(item=>item.id===m.id));assert.equal(stamps.created,created);assert.equal(stamps.edited,500);assert.equal(stamps.localEdit,true);assert.deepEqual(w.nativeImport,source);validate(w);
 }
});
test('native-source withdrawal time remains historical until an explicit later local overlay changes the text',()=>{
 const row=reference.observations.find(r=>r.phase==='withdrawn'),w=imported(row),m=w.messages.find(m=>m.id===row.messageID),source=structuredClone(w.nativeImport);assert.equal(messageTimestamps(w,m).localEdit,false);amendNativeMessage(w,m.id,'restore',1000,nativeAmendmentHead(w,m.id));const stamps=messageTimestamps(w,w.messages.find(m=>m.id===row.messageID));assert.deepEqual(stamps,{created:Date.parse(row.created),edited:1000,localEdit:true});assert.deepEqual(w.nativeImport,source);
});
test('ordinary local metadata uses actual stored device values and does not turn a fixture agent into a native sender',()=>{
 const w=workspace('empty'),m={id:'invented-local',taskId:'invented-task',author:'local',model:null,text:'Invented text',createdAt:1000,replyTo:null};assert.deepEqual(messageTimestamps(w,m),{created:1000,edited:null,localEdit:true});m.revisions=[{id:'invented-revision',author:'local',model:null,text:'Invented edit',createdAt:500}];assert.equal(messageTimestamps(w,m).edited,500);m.withdrawnAt=200;assert.equal(messageTimestamps(w,m).edited,200);
});
