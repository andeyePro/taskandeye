import {addBatchTarget, newBatchReply, updateBatchReply, validateBatchReply, type BatchReply, type BatchTarget, type BatchSelection} from './batch-reply';
import {batchTaskRevision} from './batch-execution';
import {nativeHash, nativeOrphanSources, parseNativeBridge, strictNativeJSON, type NativeActivity, type NativeRecord} from './native-schema';
import {NATIVE_RAW_LOG_LIMIT} from './native-links';
import {currentText} from './personal-schema';
import type {Workspace} from './model';

type Tagged = Record<string, Record<string, unknown>>;
type NativeRecoveryDelivery = {
 nodeID:string; primaryTargetID:string; retainedTargetIDs:string[]; baseHead:number;
 mutationID:string; expectedMessageID:string; expectedAuthor:'local';
 state:Tagged; attemptStarted:boolean; lastEvidence?:Tagged|null;
};
export type NativeRecoveryBatch = {
 version:1; batchID:string; phase:'composing'|'submitted'; targets:BatchTarget[];
 body:string; selection:BatchSelection; deliveries:NativeRecoveryDelivery[];
 submittedBody?:string|null; targetMutationIDs:Record<string,string>;
};
type NativeBatchMatch = {
 path:string; record:NativeRecord; receipt:NativeActivity['lastMutation']; exact:boolean;
};
type NativeBatchRecoveryRow = {
 deliveryID:string; nodeID:string; targetIDs:string[];
 status:'committed'|'absent-in-supplied-snapshot'|'attempted-unknown'|'conflicting'|'multiple';
 matches:NativeBatchMatch[]; targetRevision:string; targetsAvailable:boolean; copyAllowed:boolean;
};
export type NativeBatchRecoveryPreview = {
 version:1; sourceSHA256:string; bridgeSHA256:string; pendingSHA256:string;
 sourceJSON:string; pendingRawJSON:string; originalBatch:NativeRecoveryBatch;
 scope:'supplied-snapshot-only'; attemptedUnknownPolicy:'blocked';
 deliveries:NativeBatchRecoveryRow[]; workspaceRevision:string; reviewProof:string;
};
export type NativeBatchCopyReview = {
 reviewProof:string; selectedDeliveryIDs:string[]; reviewed:true;
 action:'propose-new-unsent-copy';
};
export type NativeBatchCopyProposal = {
 kind:'native-batch-new-unsent-copy-v1'; draft:BatchReply;
 sourceSHA256:string; bridgeSHA256:string; pendingSHA256:string;
 originalBatchID:string; originalSubmittedBody:string|null; originalBody:string;
 selectedDeliveryIDs:string[]; selectedTargetIDs:{nodeID:string; messageID:string}[];
 targetRevisions:Record<string,string>; review:NativeBatchCopyReview;
 duplicateRisk:'unattempted-in-preserved-source-remote-absence-not-established';
};
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const natural=(v:unknown):v is number=>Number.isSafeInteger(v)&&(v as number)>=0;
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const only=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).every(k=>keys.includes(k));
const fail=():never=>{throw Error('Unsupported or inconsistent Native batch. Preserve the original source; no recovery copy was proposed.');};
function tag(v:unknown,allowed:Record<string,string[]>):string {
 if(!object(v)||Object.keys(v).length!==1)return fail();
 const key=Object.keys(v)[0],payload=v[key];
 if(!Object.hasOwn(allowed,key)||!object(payload)||Object.keys(payload).length!==allowed[key].length||!only(payload,allowed[key]))return fail();
 return key;
}
export function parseNativeRecoveryBatch(rawJSON:string):NativeRecoveryBatch {
 if(new TextEncoder().encode(rawJSON).length>256*1024)return fail();
 const raw=strictNativeJSON(rawJSON,true);
 if(!object(raw)||!only(raw,['version','batchID','phase','targets','body','selection','deliveries','submittedBody','targetMutationIDs'])||!['composing','submitted'].includes(raw.phase as string)||!Array.isArray(raw.deliveries)||!Array.isArray(raw.targets))return fail();
 // Reuse the composing plan validator after removing only Native submission state.
 const plan={...raw,phase:'composing',deliveries:raw.deliveries.map(d=>{
  if(!object(d)||!only(d,['nodeID','primaryTargetID','retainedTargetIDs','baseHead','mutationID','expectedMessageID','expectedAuthor','state','attemptStarted','lastEvidence'])||typeof d.attemptStarted!=='boolean'||!natural(d.baseHead))return fail();
  return {...d,state:{pending:{}},attemptStarted:false};
 })};
 delete (plan as Record<string,unknown>).submittedBody;
 for(const d of plan.deliveries)delete (d as Record<string,unknown>).lastEvidence;
 validateBatchReply(plan);
 if(raw.targets.some(t=>!object(t)||!natural(t.observedHead)))return fail();
 const batch=raw as NativeRecoveryBatch;
 if(batch.phase==='composing'&&batch.submittedBody!=null||batch.phase==='submitted'&&(typeof batch.submittedBody!=='string'||batch.submittedBody.normalize('NFC')!==batch.body.normalize('NFC')||!batch.targets.length))return fail();
 for(const d of batch.deliveries){
  const state=tag(d.state,{pending:[],uncertain:[],blockedStale:['currentHead'],blockedTarget:[],blockedReceipt:[],delivered:[]});
  const evidence=d.lastEvidence==null?null:tag(d.lastEvidence,{attemptIntentPersisted:[],matchingReceipt:['_0'],absentQuiescent:[],staleRefusal:['currentHead'],targetUnavailable:[],conflictingReceipt:[],receiptUnavailable:[],appendFailure:['_0']});
  if(evidence==='appendFailure'&&typeof d.lastEvidence!.appendFailure._0!=='string')return fail();
  if(batch.phase==='composing'&&(state!=='pending'||d.attemptStarted||evidence!==null))return fail();
  if(state==='pending'&&!(evidence===null&&!d.attemptStarted||evidence==='absentQuiescent')||state==='uncertain'&&!(evidence==='attemptIntentPersisted'&&d.attemptStarted)||state==='blockedTarget'&&evidence!=='targetUnavailable'||state==='blockedReceipt'&&evidence!=='conflictingReceipt')return fail();
  if(state==='blockedStale'&&!(evidence==='staleRefusal'&&natural(d.state.blockedStale.currentHead)&&d.state.blockedStale.currentHead===d.lastEvidence!.staleRefusal.currentHead))return fail();
  if(state==='delivered'){
   if(evidence!=='matchingReceipt')return fail();
   const r=d.lastEvidence!.matchingReceipt._0;
   if(!object(r)||!only(r,['nodeID','mutationID','messageID','author','text','replyTo'])||r.nodeID!==d.nodeID||r.mutationID!==d.mutationID.toLowerCase()||r.messageID!==d.expectedMessageID||r.author!==d.expectedAuthor||typeof r.text!=='string'||r.text.normalize('NFC')!==batch.submittedBody?.normalize('NFC')||r.replyTo!==d.primaryTargetID)return fail();
  }
 }
 return batch;
}
export function previewNativeBatchRecovery(w:Workspace):NativeBatchRecoveryPreview {
 if(!w.nativeImport)throw Error('No preserved Native source is available.');
 const {bridge,source}=structuredClone(parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy));
 if(w.nativeImport.sourceSHA256!==bridge.sourceSHA256||w.nativeImport.bridgeSHA256!==nativeHash(w.nativeImport.bridgeJSON)||w.id!==source.workspace)throw Error('The preserved Native source identity changed. Review it again.');
 const file=source.pendingSidecars?.find(f=>f.path==='multi-reply-draft.json');
 if(!file)throw Error('No preserved Native batch is available.');
 const batch=parseNativeRecoveryBatch(file.rawJSON);
 const writes:{path:string;record:NativeRecord;activity:NativeActivity}[]=[];
 if(source.nodes.length>NATIVE_RAW_LOG_LIMIT)return fail();
 for(const [nodeIndex,node] of source.nodes.entries()){
  const lines=node.jsonl.trimEnd().split('\n');
  if(lines.length>10000)return fail();
  const records=lines.map(line=>strictNativeJSON(line) as NativeRecord).sort((a,b)=>a.seq-b.seq);
  for(const record of records){
   if(!object(record)||record.nodeID!==node.id||!uuid(record.opID)||!natural(record.seq)||record.seq===0||typeof record.ts!=='string'||typeof record.author!=='string'||!Array.isArray(record.ops))return fail();
   for(const op of record.ops)if(op.op==='set_field'&&op.field==='node_activity'){
    if(typeof op.value!=='string')return fail();
    const activity=strictNativeJSON(op.value) as NativeActivity;
    if(!object(activity)||activity.version!==2||!object(activity.lastMutation)||!Array.isArray(activity.messages))return fail();
    writes.push({path:`/nodes/${nodeIndex}/jsonl`,record,activity});
   }
  }
 }
 const deliveries=batch.deliveries.map(d=>{
  // NativeActivity.mutationHash uses these canonical ASCII keys and NFC strings.
  const semanticHash=nativeHash(JSON.stringify({actor:'local',assignee:null,body:null,fingerprint:null,incoming_id:null,model:null,node:d.nodeID,operation:'append_activity',reply_to:d.primaryTargetID,text:(batch.submittedBody??batch.body).normalize('NFC'),title:null,workspace:source.workspace}));
  const matches:NativeBatchMatch[]=[],seenMessageNodes=new Set<string>();
  for(const {path,record,activity} of writes){
   const r=activity.lastMutation,mutation=d.mutationID.toLowerCase();
   const introduced=activity.messages.filter(m=>m.id===d.expectedMessageID&&m.committedHead===record.seq);
   const hasMessage=activity.messages.some(m=>typeof m.id==='string'&&m.id.toLowerCase()===d.expectedMessageID);
   const firstPresence=hasMessage&&!seenMessageNodes.has(record.nodeID);
   if(hasMessage)seenMessageNodes.add(record.nodeID);
   if(!(typeof r.mutation_id==='string'&&r.mutation_id.toLowerCase()===mutation)&&!(typeof r.message_id==='string'&&r.message_id.toLowerCase()===d.expectedMessageID)&&!firstPresence)continue;
   const m=introduced[0];
   const exact=record.nodeID===d.nodeID&&r.node_id===d.nodeID&&r.actor===d.expectedAuthor&&r.mutation_id===mutation&&r.message_id===d.expectedMessageID&&r.committed_head===record.seq&&(r as typeof r&{generation?:number}).generation===activity.generation&&r.semantic_hash===semanticHash&&introduced.length===1&&m.author===d.expectedAuthor&&m.model===null&&m.deleted!==true&&m.replyTo===d.primaryTargetID&&m.text===(batch.submittedBody??batch.body).normalize('NFC')&&m.generation===activity.generation&&m.sequence===activity.messages.length;
   matches.push({path,record,receipt:r,exact});
  }
  const state=Object.keys(d.state)[0];
  const status:NativeBatchRecoveryRow['status']=matches.length>1?'multiple':matches.length===1?(matches[0].exact?'committed':'conflicting'):state==='blockedReceipt'?'conflicting':d.attemptStarted||state==='delivered'||state==='uncertain'?'attempted-unknown':'absent-in-supplied-snapshot';
  const targetsAvailable=w.tasks.some(t=>t.id===d.nodeID)&&d.retainedTargetIDs.every(id=>w.messages?.filter(m=>m.taskId===d.nodeID&&m.id===id&&m.withdrawnAt===undefined).length===1);
  return {deliveryID:d.mutationID,nodeID:d.nodeID,targetIDs:[...d.retainedTargetIDs],status,matches,targetRevision:batchTaskRevision(w,d.nodeID),targetsAvailable,copyAllowed:status==='absent-in-supplied-snapshot'&&!d.attemptStarted&&targetsAvailable};
 });
 const result={version:1 as const,sourceSHA256:bridge.sourceSHA256,bridgeSHA256:nativeHash(w.nativeImport.bridgeJSON),pendingSHA256:file.sha256,sourceJSON:bridge.sourceJSON,pendingRawJSON:file.rawJSON,originalBatch:batch,scope:'supplied-snapshot-only' as const,attemptedUnknownPolicy:'blocked' as const,deliveries,workspaceRevision:nativeHash(JSON.stringify(w))};
 return {...result,reviewProof:nativeHash(JSON.stringify(result))};
}

export function proposeNativeBatchCopy(w:Workspace,preview:NativeBatchRecoveryPreview,review:NativeBatchCopyReview):NativeBatchCopyProposal {
 const current=previewNativeBatchRecovery(w);
 if(JSON.stringify(current)!==JSON.stringify(preview)||review.reviewed!==true||review.action!=='propose-new-unsent-copy'||review.reviewProof!==current.reviewProof)throw Error('Source, task, targets or review changed. Review the current recovery preview again.');
 if(!Array.isArray(review.selectedDeliveryIDs)||!review.selectedDeliveryIDs.length||new Set(review.selectedDeliveryIDs).size!==review.selectedDeliveryIDs.length)throw Error('Select distinct unattempted deliveries after review.');
 const rows=review.selectedDeliveryIDs.map(id=>current.deliveries.find(d=>d.deliveryID===id));
 if(rows.some(r=>!r?.copyAllowed))throw Error('Only unattempted deliveries absent in the supplied snapshot can be copied. Committed, conflicting, multiple and attempted-unknown deliveries are gated.');
 const selectedNodes=new Set(rows.map(r=>r!.nodeID));
 const orphanEdits=w.nativeOrphanDrafts?.length?(()=>{const{bridge,source}=parseNativeBridge(w.nativeImport!.bridgeJSON,w.dependencyPolicy),active=new Set(w.nativeOrphanDrafts!.map(d=>d.key));return nativeOrphanSources(bridge,source).some(d=>active.has(d.source.key)&&d.snapshot.operation!=='append');})():false;
 if(w.batchReply||w.batchExecution||w.editDrafts?.length||w.nativeAmendmentDrafts?.length||orphanEdits||w.drafts?.some(d=>selectedNodes.has(d.taskId)&&d.text.length)||w.nativeMessageDrafts?.some(d=>selectedNodes.has(d.taskId)&&d.text.length))throw Error('Existing message drafts or edits for this recovery must be resolved; other task drafts and captures are kept.');
 const used=new Set((JSON.stringify(w)+current.sourceJSON).match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi)?.map(id=>id.toLowerCase()));
 const fresh=():ReturnType<typeof crypto.randomUUID>=>{
  for(let i=0;i<64;i++){const id=crypto.randomUUID().toLowerCase();if(!used.has(id)){used.add(id);return id as ReturnType<typeof crypto.randomUUID>;}}
  throw Error('Fresh recovery identities could not be allocated. Source remains preserved.');
 };
 let draft=newBatchReply(fresh());
 const selected=new Set(rows.map(r=>r!.nodeID));
 const targets=current.originalBatch.targets.filter(t=>selected.has(t.nodeID));
 for(const t of targets){
  const task=w.tasks.find(n=>n.id===t.nodeID)!,message=w.messages!.find(m=>m.taskId===t.nodeID&&m.id===t.messageID)!;
  draft=addBatchTarget(draft,{nodeID:t.nodeID,messageID:t.messageID,taskTitle:task.title,preview:currentText(message),observedHead:w.nativeCapacity?.nodes[t.nodeID]?.head??null},fresh());
 }
 draft=updateBatchReply(draft,current.originalBatch.submittedBody??current.originalBatch.body,current.originalBatch.selection);
 const targetRevisions=Object.fromEntries(rows.map(r=>[r!.nodeID,r!.targetRevision]));
 draft.webVersions={...targetRevisions};validateBatchReply(draft);
 return {kind:'native-batch-new-unsent-copy-v1',draft,sourceSHA256:current.sourceSHA256,bridgeSHA256:current.bridgeSHA256,pendingSHA256:current.pendingSHA256,originalBatchID:current.originalBatch.batchID,originalSubmittedBody:current.originalBatch.submittedBody??null,originalBody:current.originalBatch.body,selectedDeliveryIDs:[...review.selectedDeliveryIDs],selectedTargetIDs:targets.map(t=>({nodeID:t.nodeID,messageID:t.messageID})),targetRevisions,review:structuredClone(review),duplicateRisk:'unattempted-in-preserved-source-remote-absence-not-established'};
}
