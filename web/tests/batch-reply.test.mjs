import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{newBatchReply,addBatchTarget,removeBatchTarget,updateBatchReply,batchSelection,validateBatchReply}from'../.test-output/batch-reply.mjs';
const actual=JSON.parse(await readFile(new URL('fixtures/native-batch-composer-foundation.json',import.meta.url),'utf8')).observations;
let draft=newBatchReply(actual[0].draft.batchID);
for(const row of actual)test('actual native composing transition: '+row.phase,()=>{
 const expected=row.draft;
 if(row.phase==='add-first')draft=addBatchTarget(draft,expected.targets[0],expected.targetMutationIDs[expected.targets[0].nodeID]);
 else if(row.phase==='unicode-selection')draft=updateBatchReply(draft,expected.body,{location:8,length:3});
 else if(row.phase==='replace-selection-add-second')draft=addBatchTarget(draft,expected.targets[1],expected.targetMutationIDs[expected.targets[1].nodeID]);
 else if(['restore-missing-first-reference','select-existing-first-reference'].includes(row.phase))draft=addBatchTarget(draft,actual[1].draft.targets[0]);
 else if(row.phase==='same-task-second-comment')draft=addBatchTarget(draft,expected.targets.at(-1));
 else if(row.phase==='remove-first-comment')draft=removeBatchTarget(draft,actual[1].draft.targets[0].nodeID,actual[1].draft.targets[0].messageID);
 else if(row.phase==='remove-second-task')draft=removeBatchTarget(draft,actual[3].draft.targets[1].nodeID,actual[3].draft.targets[1].messageID);
 else if(row.phase==='remove-last-comment-keep-body')draft=removeBatchTarget(draft,actual[6].draft.targets[2].nodeID,actual[6].draft.targets[2].messageID);
 else draft=JSON.parse(JSON.stringify(draft));
 assert.deepEqual(draft,expected);validateBatchReply(draft);
});
test('batch composing refuses future/submitted/attempted or malformed plans rather than reclassifying them as drafts',()=>{
 for(const mutate of[x=>x.phase='submitted',x=>x.version=2,x=>x.body='x'.repeat(8001),x=>x.deliveries[0].attemptStarted=true,x=>x.deliveries[0].expectedAuthor='astra',x=>x.deliveries[0].baseHead=0,x=>x.deliveries[0].retainedTargetIDs=[],x=>x.deliveries[0].state={delivered:{}},x=>x.targets.push(x.targets[0]),x=>x.targetMutationIDs={},x=>x.selection.location=-1]){const bad=structuredClone(actual[1].draft);mutate(bad);const raw=JSON.stringify(bad);assert.throws(()=>validateBatchReply(bad));assert.equal(JSON.stringify(bad),raw)}
});
test('rejected changes retain the exact raw body, selection and composing identities',()=>{
 const d=structuredClone(actual[1].draft),before=structuredClone(d);assert.throws(()=>updateBatchReply(d,'🙂'.repeat(8001),{location:0,length:0}));assert.deepEqual(d,before);assert.deepEqual(batchSelection({location:-1,length:0},'🙂'),{location:2,length:0});assert.deepEqual(batchSelection({location:1,length:0},'🙂'),{location:0,length:0});
});
test('portable composing state requires explicit compatibility and retains exact native intent IDs without claiming delivery',async()=>{
 const{workspace,validate,assertWorkspaceUpgrade}=await import('../.test-output/model.mjs'),{backup,restore}=await import('../.test-output/storage.mjs');const w=workspace('empty');w.version=2;w.requiredFeatures=['batch-reply-composer-v1'];w.batchReply=structuredClone(actual[6].draft);assert.deepEqual(validate(w),w);assert.deepEqual(await restore(await backup(w)),w);const missing=structuredClone(w);missing.requiredFeatures=['node-capabilities-v1'];assert.throws(()=>validate(missing));assert.throws(()=>assertWorkspaceUpgrade(w,missing));assert.equal(w.messages,undefined);assert.equal(w.personalAcks,undefined);assert.equal(w.batchReply.phase,'composing');
});
