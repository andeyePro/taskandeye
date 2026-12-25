import{validate,timestamp,type Workspace}from'./model';
import{parseNativeBridge,nativeOrphanSources,nativeHistoricalIdentity,type NativeOrphanFields,type NativeOrphanDecision}from'./native-schema';
import{draftFor,setMessageDraft}from'./conversation';import{digest}from'./personal-schema';
export const orphanFields=(x:NativeOrphanFields):NativeOrphanFields=>({text:x.text,destination:x.destination});
export function orphanSource(w:Workspace,key:string){if(!w.nativeImport)throw new Error('Native source archive missing.');const{bridge,source}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy),item=nativeOrphanSources(bridge,source).find(s=>s.source.key===key);if(!item)throw new Error('Orphan native conversation draft missing.');const nativeSnapshot=bridge.snapshot.legacyAnswerDrafts?.find(s=>s.key===key);return{...item,...(nativeSnapshot?{nativeSnapshot}:{}),sourceArchive:source,rawLog:source.nodes.find(n=>n.id===item.snapshot.taskId)??null};}
const pending=(w:Workspace,key:string)=>{const p=w.nativeOrphanDrafts?.find(p=>p.key===key);if(!p)throw new Error('This orphan draft already has a saved decision. Source remains preserved.');return p;};
const expected=(w:Workspace,key:string)=>digest([w.id,w.nativeImport?.bridgeSHA256,w.personal,w.tasks,w.messages,w.drafts,w.editDrafts,pending(w,key)]);
export type OrphanReview={version:1;workspaceId:string;key:string;expected:string;webRevision:number;proposal:NativeOrphanFields;separateAcknowledged:boolean};
export function updateOrphanDraft(w:Workspace,key:string,value:NativeOrphanFields):boolean{const p=pending(w,key),fields=orphanFields(value);if(JSON.stringify(orphanFields(p))===JSON.stringify(fields))return false;const candidate=structuredClone(w);Object.assign(candidate.nativeOrphanDrafts!.find(p=>p.key===key)!,fields,{webRevision:p.webRevision+1});validate(candidate);Object.assign(w,candidate);return true;}
export function previewOrphanDraft(w:Workspace,key:string,separateAcknowledged=false):OrphanReview{validate(w);const p=pending(w,key);return{version:1,workspaceId:w.id,key,expected:expected(w,key),webRevision:p.webRevision,proposal:orphanFields(p),separateAcknowledged:separateAcknowledged===true};}
export function resolveOrphanDraft(w:Workspace,r:OrphanReview,kind:NativeOrphanDecision['kind'],at=Date.now()):boolean{
 validate(w);if(r.version!==1||r.workspaceId!==w.id||!timestamp(at)||!['stage','keep-source'].includes(kind)||typeof r.separateAcknowledged!=='boolean')throw new Error('Invalid orphan draft review.');
 const prior=w.nativeOrphanDecisions?.find(d=>d.key===r.key);if(prior){if(prior.kind===kind&&prior.webRevision===r.webRevision&&JSON.stringify(prior.proposal)===JSON.stringify(r.proposal)&&prior.separateAcknowledged===r.separateAcknowledged)return false;throw new Error('This orphan draft already has a different saved decision.');}
 const p=pending(w,r.key);if(p.webRevision!==r.webRevision||JSON.stringify(orphanFields(p))!==JSON.stringify(r.proposal)||expected(w,r.key)!==r.expected)throw new Error('Task forest, routing or drafts changed. Review again; nothing was staged.');
 const candidate=structuredClone(w);let staged:NativeOrphanDecision['staged']=null;
 if(kind==='stage'){
  const source=orphanSource(w,r.key),value=r.proposal;if(source.snapshot.operation==='withdraw')throw new Error('An orphan withdrawal cannot target another message. Keep the original source intent.');
  if(!r.separateAcknowledged)throw new Error('Explicitly choose a separate standalone draft; native reply and edit targets will not be substituted.');
  if(!value.destination||!w.tasks.some(t=>t.id===value.destination))throw new Error('Choose an available current task explicitly. Original destination remains preserved.');
  if(!value.text.trim()||[...value.text].length>8000)throw new Error('Use1–8000 characters for a fresh unsent message. Original source retained.');
  if(draftFor(w,value.destination)||w.editDrafts?.some(e=>w.messages?.some(m=>m.id===e.messageId&&m.taskId===value.destination)))throw new Error('A web conversation or edit draft already exists. Finish or retain it first; both copies are kept.');
  setMessageDraft(candidate,value.destination,value.text,null);const draft=draftFor(candidate,value.destination)!;draft.actorId=w.personal!.humanId;draft.recipientId=w.personal!.importedAgentId!;
  if(nativeHistoricalIdentity(source.sourceArchive,draft.id)||draft.id===source.snapshot.mutationID||w.messages?.some(m=>m.id===draft.id))throw new Error('Fresh draft identity collision. Retain source for retry.');
  staged={id:draft.id,taskId:draft.taskId,text:draft.text,actorId:draft.actorId,recipientId:draft.recipientId,replyTo:null};
 }
 const decision:NativeOrphanDecision={id:crypto.randomUUID(),key:r.key,kind,at,author:'local',model:null,webRevision:r.webRevision,proposal:structuredClone(r.proposal),separateAcknowledged:r.separateAcknowledged,staged};candidate.nativeOrphanDrafts=candidate.nativeOrphanDrafts!.filter(p=>p.key!==r.key);candidate.nativeOrphanDecisions=[...(candidate.nativeOrphanDecisions??[]),decision];validate(candidate);Object.assign(w,candidate);return true;
}
