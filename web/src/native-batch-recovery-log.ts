import{proposeNativeBatchCopy,previewNativeBatchRecovery,type NativeBatchCopyProposal,type NativeBatchCopyReview,type NativeBatchRecoveryPreview}from'./native-batch-recovery';
import{validateBatchReply}from'./batch-reply';
import{timestamp,workspaceFeatures,type Workspace}from'./model';
export type NativeBatchRecoveryDecision={version:1;id:string;at:number;author:'local';model:null;proposal:NativeBatchCopyProposal};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const exactKeys=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&Object.keys(v).every(k=>keys.includes(k));
const hex=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function validateNativeBatchRecoveries(w:Workspace):void{
 const records=w.nativeBatchRecoveries;if(records===undefined)return;
 const fail=():never=>{throw Error('The retained native batch recovery history is inconsistent. Nothing was replaced.');};
 if(!Array.isArray(records)||!w.nativeImport)return fail();
 const preview=previewNativeBatchRecovery(w),ids=new Set<string>(),batches=new Set<string>(),copyIDs=new Set<string>();
 const nativeIDs=new Set((preview.sourceJSON.match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi)??[]).map(id=>id.toLowerCase()));
 for(const r of records){
  if(!object(r)||!exactKeys(r,['version','id','at','author','model','proposal'])||r.version!==1||!uuid(r.id)||ids.has(r.id)||!timestamp(r.at)||r.author!=='local'||r.model!==null||!object(r.proposal))return fail();ids.add(r.id);
  const p=r.proposal;if(!exactKeys(p,['kind','draft','sourceSHA256','bridgeSHA256','pendingSHA256','originalBatchID','originalSubmittedBody','originalBody','selectedDeliveryIDs','selectedTargetIDs','targetRevisions','review','duplicateRisk'])||p.kind!=='native-batch-new-unsent-copy-v1'||p.sourceSHA256!==preview.sourceSHA256||p.bridgeSHA256!==preview.bridgeSHA256||p.pendingSHA256!==preview.pendingSHA256||p.originalBatchID!==preview.originalBatch.batchID||p.originalBody!==preview.originalBatch.body||p.originalSubmittedBody!==(preview.originalBatch.submittedBody??null)||p.duplicateRisk!=='unattempted-in-preserved-source-remote-absence-not-established')return fail();
  validateBatchReply(p.draft);for(const d of p.draft.deliveries){const id=d.mutationID.toLowerCase();if(copyIDs.has(id))return fail();copyIDs.add(id);}if(batches.has(p.draft.batchID.toLowerCase())||nativeIDs.has(p.draft.batchID.toLowerCase())||p.draft.body!==(p.originalSubmittedBody??p.originalBody))return fail();batches.add(p.draft.batchID.toLowerCase());
  if(!Array.isArray(p.selectedDeliveryIDs)||!p.selectedDeliveryIDs.length||new Set(p.selectedDeliveryIDs).size!==p.selectedDeliveryIDs.length||p.selectedDeliveryIDs.some(id=>preview.deliveries.find(d=>d.deliveryID===id)?.status!=='absent-in-supplied-snapshot')||!object(p.review)||!exactKeys(p.review,['reviewProof','selectedDeliveryIDs','reviewed','action'])||!hex(p.review.reviewProof)||p.review.reviewed!==true||p.review.action!=='propose-new-unsent-copy'||JSON.stringify(p.review.selectedDeliveryIDs)!==JSON.stringify(p.selectedDeliveryIDs))return fail();
  const nodes=new Set(preview.deliveries.filter(d=>p.selectedDeliveryIDs.includes(d.deliveryID)).map(d=>d.nodeID)),targets=preview.originalBatch.targets.filter(t=>nodes.has(t.nodeID)).map(t=>({nodeID:t.nodeID,messageID:t.messageID}));
  if(JSON.stringify(p.selectedTargetIDs)!==JSON.stringify(targets)||JSON.stringify(p.draft.targets.map(t=>({nodeID:t.nodeID,messageID:t.messageID})))!==JSON.stringify(targets)||!object(p.targetRevisions)||Object.keys(p.targetRevisions).length!==nodes.size||Object.keys(p.draft.webVersions??{}).length!==nodes.size||[...nodes].some(id=>!hex(p.targetRevisions[id])||p.draft.webVersions?.[id]!==p.targetRevisions[id])||p.draft.deliveries.some(d=>nativeIDs.has(d.mutationID.toLowerCase())))return fail();
 }
}
export function stageNativeBatchRecovery(w:Workspace,preview:NativeBatchRecoveryPreview,review:NativeBatchCopyReview,at=Date.now()):NativeBatchRecoveryDecision{
 if(!timestamp(at))throw Error('Invalid recovery decision time.');
 if(w.nativeBatchRecoveries?.some(r=>r.proposal.pendingSHA256===preview.pendingSHA256&&r.proposal.selectedDeliveryIDs.some(id=>review.selectedDeliveryIDs.includes(id))))throw Error('A separate copy of this delivery is already retained. Inspect its saved web identities and messages before another recovery.');
 const proposal=proposeNativeBatchCopy(w,preview,review),decision:NativeBatchRecoveryDecision={version:1,id:crypto.randomUUID(),at,author:'local',model:null,proposal};
 w.batchReply=structuredClone(proposal.draft);w.nativeBatchRecoveries=[...(w.nativeBatchRecoveries??[]),decision];w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...workspaceFeatures(w)])].sort();return decision;
}
