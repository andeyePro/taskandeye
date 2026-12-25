import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {workspace,validate} from '../.test-output/model.mjs';
import {previewNativeMigration,applyNativeMigration} from '../.test-output/native-migration.mjs';
import {nativeHash} from '../.test-output/native-schema.mjs';
import {updateRawTaskDraft,previewRawTaskDraft,resolveRawTaskDraft} from '../.test-output/native-raw-task-drafts.mjs';
import {updateOrphanDraft,previewOrphanDraft,resolveOrphanDraft} from '../.test-output/native-orphan-drafts.mjs';
import {setMessageDraft} from '../.test-output/conversation.mjs';
import {backup,restore} from '../.test-output/storage.mjs';
const baseline=JSON.parse(await readFile(new URL('fixtures/native-raw-task-combined-bridge.json',import.meta.url),'utf8'));
const captureID='00000000-0000-7000-8000-000000000991';
// Constructed browser-contract snapshots, not evidence of running the Swift producer.
function fixture(change=()=>{}){
 const b=structuredClone(baseline),s=JSON.parse(b.sourceJSON),n=JSON.parse(b.snapshotJSON),id=n.nodes[0].id;
 s.drafts.push({version:1,key:'qa-new',value:{title:'Old question',body:'  cafe\u0301\r\nold notes  ',captureID,mutationID:captureID,localRevision:2}},{version:1,key:'answer:'+id,value:{title:'Retain old answer metadata',body:'Old unsent answer',mutationID:captureID,localRevision:3}});
 n.legacyCaptureDrafts=[{key:'qa-new',kind:'capture',taskId:null,destinationStatus:'unplaced',baseStatus:'unknown',receiptStatus:'unknown'}];
 n.legacyAnswerDrafts=[{key:'answer:'+id,kind:'answer',taskId:id,destinationStatus:'live',baseStatus:'unknown',receiptStatus:'unknown'}];
 b.format='taskandeye-web-native-data';b.version=2;b.producer='taskandeye-web-export/data-v2';b.requiredCapabilities=['legacy-draft-recovery-v1'];b.projections=[];b.coverage.forEach(c=>c.projectionPaths=[]);
 change(s,n,b);b.sourceJSON=JSON.stringify(s,null,2)+'\n';b.sourceSHA256=nativeHash(b.sourceJSON);b.snapshotJSON=JSON.stringify(n);b.snapshotSHA256=nativeHash(b.snapshotJSON);return JSON.stringify(b);
}
const imported=()=>{const text=fixture(),w=workspace('empty');return applyNativeMigration(w,previewNativeMigration(w,text),1000)};
test('legacy capture and answer remain separate, preserve exact source, require deliberate current destinations and survive reload/retry',async()=>{
 const w=imported(),source=w.nativeImport.bridgeJSON,key=w.nativeOrphanDrafts[0].key,id=w.tasks[0].id;
 assert.equal(w.nativeRawTaskDrafts.find(d=>d.key==='qa-new').context,'  cafe\u0301\r\nold notes  ');
 assert.equal(w.nativeOrphanDrafts[0].destination,null);assert.equal(w.drafts?.length??0,0);
 assert.throws(()=>resolveRawTaskDraft(w,previewRawTaskDraft(w,'qa-new',true),'create',2000),/destination/);
 updateRawTaskDraft(w,'qa-new',{title:'Old question',context:'Preserved notes',parent:id,destinationChosen:true});
 const r=previewRawTaskDraft(w,'qa-new',true);resolveRawTaskDraft(w,r,'create',2000);assert.notEqual(w.nativeRawTaskDecisions[0].taskId,captureID);assert.equal(resolveRawTaskDraft(w,r,'create',2001),false);
 updateOrphanDraft(w,key,{text:'Old unsent answer',destination:id});const a=previewOrphanDraft(w,key,true);resolveOrphanDraft(w,a,'stage',2000);
 assert.equal(w.drafts[0].replyTo,null);assert.notEqual(w.drafts[0].id,id);assert.equal(resolveOrphanDraft(w,a,'stage',2001),false);
 assert.equal(w.nativeImport.bridgeJSON,source);assert.deepEqual(await restore(await backup(w)),w);validate(w);
});
test('ordinary reply and stale reviews cannot be overwritten; source-only resolution retains both copies',()=>{
 const w=imported(),key=w.nativeOrphanDrafts[0].key,id=w.tasks[0].id;
 updateOrphanDraft(w,key,{text:'Old answer',destination:id});const stale=previewOrphanDraft(w,key,true);
 setMessageDraft(w,id,'Concurrent ordinary reply',null);const before=structuredClone(w);
 assert.throws(()=>resolveOrphanDraft(w,stale,'stage',2000),/changed/);assert.deepEqual(w,before);
 const current=previewOrphanDraft(w,key,true);assert.throws(()=>resolveOrphanDraft(w,current,'stage',2000),/already exists/);assert.deepEqual(w,before);
 resolveOrphanDraft(w,current,'keep-source',2000);assert.equal(w.drafts[0].text,'Concurrent ordinary reply');assert.equal(w.nativeOrphanDecisions[0].staged,null);
});
test('published envelopes and unsupported metadata or changed coverage fail closed before import',()=>{
 for(const change of [
  (s,n,b)=>{b.format='taskandeye-web-native-data';b.producer='taskandeye-web-export/data-v1'},
  s=>s.drafts.find(d=>d.key==='qa-new').value.captureID='bad',
  s=>s.drafts.find(d=>d.key.startsWith('answer:')).value.mutationID='bad',
  s=>s.drafts.find(d=>d.key==='qa-new').value.localRevision=true,
  (s,n)=>n.legacyAnswerDrafts[0].destinationStatus='unplaced',
  (s,n)=>n.legacyCaptureDrafts=[],
  s=>s.drafts.push(s.drafts.find(d=>d.key==='qa-new'))
 ])assert.throws(()=>previewNativeMigration(workspace('empty'),fixture(change)));
});
test('ordinary native capture coexists and historical capture IDs cannot become new task identities',()=>{
 const text=fixture((s,n)=>{s.drafts.push({version:1,key:'capture',value:{title:'Ordinary capture',body:'Concurrent text'}});n.captureDrafts=[{key:'capture',receipt:null,matches:[]}]});
 const w=workspace('empty'),out=applyNativeMigration(w,previewNativeMigration(w,text),1000),ordinary=structuredClone(out.nativeCaptureDraft);
 updateRawTaskDraft(out,'qa-new',{title:'Old question',context:'Notes',parent:null,destinationChosen:true});resolveRawTaskDraft(out,previewRawTaskDraft(out,'qa-new',true),'create',2000);
 assert.deepEqual(out.nativeCaptureDraft,ordinary);
 const d=out.nativeRawTaskDecisions[0],task=out.tasks.find(t=>t.id===d.taskId);d.taskId=captureID;d.created.id=captureID;task.id=captureID;assert.throws(()=>validate(out),/fresh task birth/);
});

test('v2 contract rejects unknown/missing capabilities, duplicate and cross-kind bindings and native fact sentinels',()=>{
 for(const change of [
  (s,n,b)=>delete b.requiredCapabilities,
  (s,n,b)=>b.requiredCapabilities.push('unknown'),
  (s,n,b)=>b.requiredCapabilities.push('legacy-draft-recovery-v1'),
  (s,n,b)=>b.version=3,
  (s,n,b)=>b.producer='taskandeye-web-export/unknown',
  (s,n)=>n.legacyAnswerDrafts.push(n.legacyAnswerDrafts[0]),
  (s,n)=>n.legacyAnswerDrafts[0].kind='capture',
  (s,n)=>n.legacyAnswerDrafts[0].semanticHash=nativeHash('fake'),
  s=>s.drafts.find(d=>d.key==='qa-new').value.withdrawal=false,
  s=>s.drafts.find(d=>d.key.startsWith('answer:')).value.replyTo=captureID,
  s=>s.drafts.find(d=>d.key==='qa-new').value.unknown=true,
 ])assert.throws(()=>previewNativeMigration(workspace('empty'),fixture(change)));
});
test('destination binding follows exact native UUID strings for tombstones, missing and uppercase IDs',()=>{
 for(const placement of ['tombstoned','unplaced','uppercase']){
  const text=fixture((s,n)=>{const d=s.drafts.find(d=>d.key.startsWith('answer:'));const id=placement==='tombstoned'?n.tree.tombstones[0]:placement==='uppercase'?'ABCDEFAB-0000-7000-8000-000000000001':'abcdefab-0000-7000-8000-000000000001';assert.ok(id);d.key='answer:'+id;Object.assign(n.legacyAnswerDrafts[0],{key:d.key,taskId:id,destinationStatus:placement==='tombstoned'?'tombstoned':'unplaced'});});
  const w=workspace('empty'),out=applyNativeMigration(w,previewNativeMigration(w,text),1000);assert.equal(out.nativeOrphanDrafts[0].destination,null);assert.equal(out.nativeImport.bridgeJSON,text);validate(out);
 }
});
test('all nullable known Draft metadata and valid typed context are retained without authority',()=>{
 const text=fixture(s=>{for(const d of s.drafts.filter(d=>d.key==='qa-new'||d.key.startsWith('answer:')))Object.assign(d.value,{captureID,parentID:captureID,baseRevision:99,assignee:'historical actor',replyTo:null,messageID:null,withdrawal:null})});
 const w=workspace('empty'),out=applyNativeMigration(w,previewNativeMigration(w,text),1000);assert.equal(out.nativeImport.bridgeJSON,text);assert.equal(out.nativeRawTaskDrafts.find(d=>d.key==='qa-new').parent,null);assert.equal(out.nativeOrphanDrafts[0].destination,null);
});
test('every recognized metadata field rejects malformed types and unsupported operation combinations',()=>{
 for(const [field,value]of [['captureID',5],['parentID',false],['baseRevision',true],['baseRevision',0],['assignee',{}],['mutationID',[]],['localRevision','1'],['localRevision',-1],['replyTo',captureID],['messageID',captureID],['withdrawal',true]]){
  for(const key of ['qa-new','answer:'])assert.throws(()=>previewNativeMigration(workspace('empty'),fixture(s=>{const d=s.drafts.find(d=>key==='qa-new'?d.key===key:d.key.startsWith(key));d.value[field]=value})),/legacy draft/);
 }
});
test('source v2 pending bytes remain independent of the data-v2 legacy envelope',()=>{
 const text=fixture(s=>{s.version=2;const rawJSON=' { "invented": "pending" }\r\n';s.pendingSidecars=[{path:'pending-attempts.json',rawJSON,sha256:nativeHash(rawJSON)}]});
 const w=workspace('empty'),out=applyNativeMigration(w,previewNativeMigration(w,text),1000);assert.equal(out.nativeImport.bridgeJSON,text);validate(out);
});
