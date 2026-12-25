import test from 'node:test';
import assert from 'node:assert/strict';
import{readFileSync}from'node:fs';
import {createHash, randomUUID} from 'node:crypto';

import{previewNativeBatchRecovery,proposeNativeBatchCopy,parseNativeRecoveryBatch}from'../.test-output/native-batch-recovery.mjs';
import{previewNativeMigration,applyNativeMigration}from'../.test-output/native-migration.mjs';
import{workspace,validate,newTask}from'../.test-output/model.mjs';
import{stageNativeBatchRecovery}from'../.test-output/native-batch-recovery-log.mjs';
import{setMessageDraft}from'../.test-output/conversation.mjs';
import{backup,restore}from'../.test-output/storage.mjs';
import{validateBatchReply}from'../.test-output/batch-reply.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const fixture=phase=>readFileSync(new URL(`./fixtures/native-source-v2/${phase}-source-v2-data.json`,import.meta.url),'utf8');
function imported(phase){const text=fixture(phase),empty=workspace('empty');empty.id=JSON.parse(JSON.parse(text).sourceJSON).workspace;return applyNativeMigration(empty,previewNativeMigration(empty,text),1780000000000);}
function review(p,ids=p.deliveries.filter(d=>d.copyAllowed).map(d=>d.deliveryID)){return {reviewProof:p.reviewProof,selectedDeliveryIDs:ids,reviewed:true,action:'propose-new-unsent-copy'};}
function change(w,modify){
 const b=JSON.parse(w.nativeImport.bridgeJSON),s=JSON.parse(b.sourceJSON),snapshot=JSON.parse(b.snapshotJSON),f=s.pendingSidecars.find(f=>f.path==='multi-reply-draft.json'),batch=JSON.parse(f.rawJSON);
 modify({s,b,snapshot,f,batch});
 f.rawJSON=JSON.stringify(batch);f.sha256=hash(f.rawJSON);
 b.sourceJSON=JSON.stringify(s);b.sourceSHA256=hash(b.sourceJSON);b.snapshotJSON=JSON.stringify(snapshot);b.snapshotSHA256=hash(b.snapshotJSON);
 for(const c of b.coverage)c.sourceLogSHA256=hash(s.nodes.find(n=>n.id===c.id).jsonl);
 w.nativeImport.bridgeJSON=JSON.stringify(b);w.nativeImport.sourceSHA256=b.sourceSHA256;w.nativeImport.bridgeSHA256=hash(w.nativeImport.bridgeJSON);
}
for(const phase of ['composing','submitted','partial','uncertain'])test(`actualNative ${phase}: byte preservation and canonical evidence`,()=>{
 const w=imported(phase),before=structuredClone(w),p=previewNativeBatchRecovery(w),b=JSON.parse(fixture(phase)),s=JSON.parse(b.sourceJSON),f=s.pendingSidecars.find(f=>f.path==='multi-reply-draft.json');
 assert.equal(p.sourceJSON,b.sourceJSON);assert.equal(p.pendingRawJSON,f.rawJSON);assert.equal(hash(p.pendingRawJSON),p.pendingSHA256);
 assert.ok(p.originalBatch.body.includes('cafe\u0301'));assert.notEqual(p.originalBatch.body,p.originalBatch.body.normalize('NFC'));
 assert.equal(p.scope,'supplied-snapshot-only');assert.equal(p.attemptedUnknownPolicy,'blocked');
 assert.deepEqual(p.deliveries.map(d=>d.status),phase==='partial'?['committed','absent-in-supplied-snapshot']:phase==='uncertain'?['committed','attempted-unknown']:['absent-in-supplied-snapshot','absent-in-supplied-snapshot']);
 if(phase==='partial'||phase==='uncertain'){
  const match=p.deliveries[0].matches[0],node=s.nodes.find(n=>n.id===match.record.nodeID);
  assert.ok(node.jsonl.split('\n').some(line=>line&&JSON.parse(line).opID===match.record.opID));
  assert.equal(match.record.ts,'2026-10-27T02:56:56.228Z');assert.equal(match.exact,true);assert.match(match.path,/^\/nodes\/\d+\/jsonl$/);
  assert.notEqual(p.originalBatch.submittedBody,p.originalBatch.deliveries[0].lastEvidence.matchingReceipt._0.text);
 }
 if(phase!=='uncertain'){
  const proposal=proposeNativeBatchCopy(w,p,review(p));validateBatchReply(proposal.draft);
  assert.equal(proposal.draft.phase,'composing');assert.equal(proposal.draft.body,p.originalBatch.body);
  assert.equal(proposal.originalSubmittedBody,p.originalBatch.submittedBody??null);assert.equal(proposal.pendingSHA256,p.pendingSHA256);
  assert.equal(proposal.sourceSHA256,p.sourceSHA256);assert.deepEqual(proposal.review,review(p));
  assert.equal(proposal.draft.deliveries.length,phase==='partial'?1:2);
  const oldIDs=new Set([p.originalBatch.batchID,...p.originalBatch.deliveries.map(d=>d.mutationID)].map(s=>s.toLowerCase()));
  for(const id of [proposal.draft.batchID,...proposal.draft.deliveries.map(d=>d.mutationID)])assert.ok(!oldIDs.has(id.toLowerCase()));
  assert.equal(new Set([proposal.draft.batchID,...proposal.draft.deliveries.map(d=>d.mutationID)]).size,proposal.draft.deliveries.length+1);
  for(const d of proposal.draft.deliveries){assert.equal(d.attemptStarted,false);assert.deepEqual(d.state,{pending:{}});assert.equal(proposal.draft.webVersions[d.nodeID],proposal.targetRevisions[d.nodeID]);}
  assert.equal(proposal.duplicateRisk,'unattempted-in-preserved-source-remote-absence-not-established');
 }
 assert.deepEqual(w,before);
});
test('copied receipt never proves a commit or permits a copy',()=>{
 const w=imported('submitted'),partial=previewNativeBatchRecovery(imported('partial'));
 change(w,({batch})=>{batch.deliveries[0]=partial.originalBatch.deliveries[0];});
 const p=previewNativeBatchRecovery(w);assert.equal(p.deliveries[0].status,'attempted-unknown');assert.deepEqual(p.deliveries[0].matches,[]);
 assert.throws(()=>proposeNativeBatchCopy(w,p,review(p,[p.deliveries[0].deliveryID])),/gated/);
});
test('same mutation IDs with different submitted semantics conflict',()=>{
 for(const field of ['body','reply','author','receipt-hash']){
  const w=imported('partial');
  if(field==='body')change(w,({batch})=>{batch.body+=' changed';batch.submittedBody=batch.body;batch.deliveries[0].lastEvidence.matchingReceipt._0.text=batch.body.normalize('NFC');});
  else change(w,({s,snapshot})=>{
   const node=s.nodes[0],records=node.jsonl.trimEnd().split('\n').map(JSON.parse),r=records.at(-1),a=JSON.parse(r.ops[0].value);
   if(field==='reply')a.messages.at(-1).replyTo=null;
   if(field==='author')a.messages.at(-1).author='astra';
   if(field==='receipt-hash')a.lastMutation.semantic_hash='0'.repeat(64);
   r.ops[0].value=JSON.stringify(a);node.jsonl=records.map(JSON.stringify).join('\n')+'\n';
   const n=snapshot.nodes.find(n=>n.id===node.id),h=n.activityHistory.at(-1);h.record=r;h.activity=a;n.activity.messages=a.messages;
  });
  const p=previewNativeBatchRecovery(w);assert.equal(p.deliveries[0].status,'conflicting',field);assert.throws(()=>proposeNativeBatchCopy(w,p,review(p,[p.deliveries[0].deliveryID])),/gated/);
 }
});
test('multiple canonical candidates gate recovery, including an exact candidate',()=>{
 const w=imported('partial');change(w,({s,snapshot})=>{
  const node=s.nodes[0],records=node.jsonl.trimEnd().split('\n').map(JSON.parse),r=records.at(-1),n=snapshot.nodes.find(n=>n.id===node.id);
  r.ops.push(structuredClone(r.ops[0]));node.jsonl=records.map(JSON.stringify).join('\n')+'\n';
  n.activityHistory.at(-1).record=r;n.activityHistory.push(structuredClone(n.activityHistory.at(-1)));
 });
 const p=previewNativeBatchRecovery(w);assert.equal(p.deliveries[0].status,'multiple');assert.equal(p.deliveries[0].matches.length,2);assert.throws(()=>proposeNativeBatchCopy(w,p,review(p,[p.deliveries[0].deliveryID])),/gated/);
});
test('stale source, task, target, history and edited review are refused without writes',()=>{
 for(const mutate of [w=>w.tasks[0].title+='new',w=>w.messages[0].text+='new',w=>w.messages[0].withdrawnAt=1780000000001,w=>w.messages[0].revisions=[{id:randomUUID(),author:'local',model:null,text:w.messages[0].text,createdAt:1780000000001}],w=>change(w,({batch})=>{batch.selection.location=0;}),w=>w.nativeCapacity.nodes[w.tasks[0].id].head++]){
  const w=imported('submitted'),p=previewNativeBatchRecovery(w);mutate(w);const before=structuredClone(w);assert.throws(()=>proposeNativeBatchCopy(w,p,review(p)),/changed|identity/);assert.deepEqual(w,before);
 }
 const w=imported('submitted'),p=previewNativeBatchRecovery(w);
 for(const r of [{...review(p),reviewed:false},{...review(p),action:'send'},{...review(p),reviewProof:'0'.repeat(64)},review(p,[]),review(p,['unknown']),review(p,[p.deliveries[0].deliveryID,p.deliveries[0].deliveryID])])assert.throws(()=>proposeNativeBatchCopy(w,p,r));
 const forged=structuredClone(p);forged.originalBatch.body='forged';assert.throws(()=>proposeNativeBatchCopy(w,forged,review(forged)),/changed/);
});
test('selected-only copies and existing drafts or batches gate proposals',()=>{
 const w=imported('submitted'),p=previewNativeBatchRecovery(w),id=p.deliveries[1].deliveryID,proposal=proposeNativeBatchCopy(w,p,review(p,[id]));
 assert.deepEqual(proposal.selectedDeliveryIDs,[id]);assert.deepEqual(proposal.draft.deliveries.map(d=>d.nodeID),[p.deliveries[1].nodeID]);
 const again=proposeNativeBatchCopy(w,p,review(p,[id]));assert.notEqual(again.draft.batchID,proposal.draft.batchID);
 for(const field of ['editDrafts','batchReply','batchExecution','nativeAmendmentDrafts']){
  const busy=structuredClone(w);busy[field]=field.endsWith('Drafts')||field==='drafts'?[{}]:{};
  const current=previewNativeBatchRecovery(busy);assert.throws(()=>proposeNativeBatchCopy(busy,current,review(current)),/Existing message drafts/);
 }
 const missing=structuredClone(w);missing.messages=missing.messages.filter(m=>m.id!==p.deliveries[1].targetIDs[0]);const now=previewNativeBatchRecovery(missing);assert.equal(now.deliveries[1].targetsAvailable,false);assert.throws(()=>proposeNativeBatchCopy(missing,now,review(now,[id])),/gated/);
});
test('attempted unknown remains gated even with an explicit duplicate acknowledgment',()=>{
 const w=imported('uncertain'),p=previewNativeBatchRecovery(w),r={...review(p,[p.deliveries[1].deliveryID]),duplicateRiskAcknowledged:true};assert.throws(()=>proposeNativeBatchCopy(w,p,r),/attempted-unknown/);
});
test('tampered source and pending byte hashes fail closed',()=>{
 for(const mutate of [b=>b.sourceSHA256='0'.repeat(64),b=>{const s=JSON.parse(b.sourceJSON);s.pendingSidecars[0].rawJSON+=' ';b.sourceJSON=JSON.stringify(s);b.sourceSHA256=hash(b.sourceJSON);},b=>b.snapshotSHA256='0'.repeat(64)]){
  const w=imported('submitted'),b=JSON.parse(w.nativeImport.bridgeJSON);mutate(b);w.nativeImport.bridgeJSON=JSON.stringify(b);w.nativeImport.bridgeSHA256=hash(w.nativeImport.bridgeJSON);const before=structuredClone(w);assert.throws(()=>previewNativeBatchRecovery(w));assert.deepEqual(w,before);
 }
});
test('strict current Native schema refuses future fields, invalid evidence and bounds',()=>{
 const original=previewNativeBatchRecovery(imported('submitted')).originalBatch;
 for(const modify of [b=>b.version=2,b=>b.future=true,b=>b.deliveries[0].future=true,b=>b.deliveries[0].state={future:{}},b=>b.deliveries[0].lastEvidence={absentQuiescent:{future:true}},b=>b.submittedBody+='new',b=>b.body=b.submittedBody='x'.repeat(8001),b=>b.selection.location=Number.MAX_SAFE_INTEGER+1,b=>b.targets[0].observedHead=null,b=>b.deliveries[0].baseHead=-1,b=>b.deliveries[1].mutationID=b.deliveries[0].mutationID,b=>b.targets.push(...Array(32).fill(b.targets[0])),b=>b.deliveries[0].state={delivered:{}},b=>b.deliveries[0].attemptStarted=true,b=>b.deliveries[0].state={uncertain:{}},b=>b.targetMutationIDs.extra=randomUUID()]){
  const b=structuredClone(original);modify(b);assert.throws(()=>parseNativeRecoveryBatch(JSON.stringify(b)));
 }
 assert.throws(()=>parseNativeRecoveryBatch('{"version":1,"version":1}'),/Duplicate/);
 assert.throws(()=>parseNativeRecoveryBatch(' '.repeat(256*1024)+'{}'));
 assert.throws(()=>parseNativeRecoveryBatch(JSON.stringify(original).replace('café','cafe\\ud800')));
 const exact=structuredClone(original);exact.body=exact.submittedBody='😀'.repeat(8000);exact.selection={location:16000,length:0};assert.equal(parseNativeRecoveryBatch(JSON.stringify(exact)).body.length,16000);
});
test('unattempted stale refusal can be reviewed against current targets; attempted absence cannot',()=>{
 const w=imported('submitted');change(w,({batch})=>{
  batch.deliveries[0].state={blockedStale:{currentHead:3}};
  batch.deliveries[0].lastEvidence={staleRefusal:{currentHead:3}};
  batch.deliveries[1].attemptStarted=true;
  batch.deliveries[1].lastEvidence={absentQuiescent:{}};
 });
 const p=previewNativeBatchRecovery(w);assert.equal(p.deliveries[0].status,'absent-in-supplied-snapshot');assert.equal(p.deliveries[1].status,'attempted-unknown');
 assert.equal(proposeNativeBatchCopy(w,p,review(p)).draft.deliveries.length,1);
});
test('same message ID without a correct producing head and noncanonical receipt IDs conflict',()=>{
 for(const malformed of ['head','uppercase']){
  const w=imported('partial');change(w,({s,snapshot})=>{
   const node=s.nodes[0],records=node.jsonl.trimEnd().split('\n').map(JSON.parse),r=records.at(-1),a=JSON.parse(r.ops[0].value);
   if(malformed==='head'){
    a.lastMutation.mutation_id=randomUUID();a.lastMutation.message_id=null;a.messages.at(-1).committedHead=2;
   }else a.lastMutation.mutation_id=a.lastMutation.mutation_id.toUpperCase();
   r.ops[0].value=JSON.stringify(a);node.jsonl=records.map(JSON.stringify).join('\n')+'\n';const n=snapshot.nodes.find(n=>n.id===node.id);n.activityHistory.at(-1).record=r;n.activityHistory.at(-1).activity=a;n.activity.messages=a.messages;
  });
  const p=previewNativeBatchRecovery(w);assert.equal(p.deliveries[0].status,'conflicting');
 }
});

test('reviewed partial recovery persists a fresh unsent copy and immutable source-bound local provenance through portable reopen',async()=>{
 const w=imported('partial'),source=structuredClone(w.nativeImport),messages=structuredClone(w.messages),p=previewNativeBatchRecovery(w),r=stageNativeBatchRecovery(w,p,review(p),1780000000456);validate(w);assert.equal(w.nativeBatchRecoveries.length,1);assert.equal(r.author,'local');assert.equal(r.model,null);assert.equal(r.proposal.selectedDeliveryIDs.length,1);assert.equal(w.batchReply.deliveries.length,1);assert.equal(r.proposal.originalBody,p.originalBatch.body);assert.equal(w.batchReply.body,p.originalBatch.submittedBody);assert.equal(w.batchReply.body.normalize('NFC')===w.batchReply.body,false);assert.deepEqual(w.messages,messages);assert.deepEqual(w.nativeImport,source);assert.equal(w.batchExecution,undefined);assert.ok(w.requiredFeatures.includes('native-batch-recovery-v1'));assert.deepEqual(await restore(await backup(w)),w);
 const before=structuredClone(w);for(const mutate of[x=>x.nativeBatchRecoveries[0].author='imported',x=>x.nativeBatchRecoveries[0].proposal.sourceSHA256='0'.repeat(64),x=>x.nativeBatchRecoveries[0].proposal.originalBody+='changed',x=>x.nativeBatchRecoveries[0].proposal.draft.body+='changed',x=>x.nativeBatchRecoveries[0].proposal.selectedDeliveryIDs.push(p.deliveries[0].deliveryID),x=>x.requiredFeatures=x.requiredFeatures.filter(f=>f!=='native-batch-recovery-v1')]){const bad=structuredClone(before);mutate(bad);assert.throws(()=>validate(bad));}
 delete w.batchReply;const ready=previewNativeBatchRecovery(w),prior=structuredClone(w);assert.throws(()=>stageNativeBatchRecovery(w,ready,review(ready),1780000000556),/already retained/);assert.deepEqual(w,prior);
});
test('failed stale or attempted recovery cannot mutate workspace, source or provenance',()=>{
 for(const phase of['submitted','uncertain']){const w=imported(phase),p=previewNativeBatchRecovery(w),before=structuredClone(w);assert.throws(()=>stageNativeBatchRecovery(w,p,{...review(p),reviewProof:'0'.repeat(64)},1780000000456));assert.deepEqual(w,before);if(phase==='uncertain'){assert.throws(()=>stageNativeBatchRecovery(w,p,review(p,[p.deliveries[1].deliveryID]),1780000000456));assert.deepEqual(w,before);}}
});

test('source credential author remains provenance instead of being confused with the local actor role',()=>{
 const w=imported('partial'),messageID=previewNativeBatchRecovery(w).originalBatch.deliveries[0].expectedMessageID;let changedID;
 change(w,({s,snapshot})=>{for(const node of s.nodes){const rows=node.jsonl.trimEnd().split('\n').map(JSON.parse);for(const row of rows)for(const op of row.ops)if(op.op==='set_field'&&op.field==='node_activity'){const a=JSON.parse(op.value);if(a.lastMutation?.message_id===messageID){row.author='invented-owner-credential';changedID=row.opID;const history=snapshot.nodes.find(n=>n.id===node.id).activityHistory.find(h=>h.record.opID===row.opID);history.record=row;}}node.jsonl=rows.map(JSON.stringify).join('\n')+'\n';}});
 const p=previewNativeBatchRecovery(w);assert.equal(p.deliveries[0].status,'committed');assert.equal(p.deliveries[0].matches[0].record.author,'invented-owner-credential');assert.equal(p.deliveries[0].matches[0].record.opID,changedID);assert.equal(p.deliveries[0].matches[0].receipt.actor,'local');
});
