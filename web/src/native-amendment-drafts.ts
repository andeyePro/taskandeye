import{validate,timestamp,type Workspace}from'./model';
import{parseNativeBridge,nativeAmendmentDraftSources,type NativeAmendmentRecovery,type NativeAmendmentDraftDecision}from'./native-schema';
import{digest}from'./personal-schema';
import{nativeHumanMessage,nativeAmendmentHead,amendNativeMessage}from'./native-amendments';
import{messageText,messageRevision,draftFor,editDraftFor,beginMessageEdit,updateMessageEdit}from'./conversation';
export type NativeAmendmentReview={version:1;workspaceId:string;key:string;taskId:string;messageId:string;operation:'edit'|'withdraw';expected:string;webRevision:number;proposal:{text:string};separateAcknowledged:boolean};
export function amendmentDraftSource(w:Workspace,key:string){if(!w.nativeImport)throw new Error('Native source archive missing.');const{bridge,source}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy),d=nativeAmendmentDraftSources(bridge,source).find(d=>d.source.key===key);if(!d)throw new Error('Native amendment draft missing.');return d;}
const pending=(w:Workspace,key:string):NativeAmendmentRecovery=>{const d=w.nativeAmendmentDrafts?.find(d=>d.key===key);if(!d)throw new Error('This recovery already has a decision; original source stays preserved.');return d};
const expected=(w:Workspace,d:NativeAmendmentRecovery)=>digest([w.id,w.nativeImport?.bridgeSHA256,w.personal,w.tasks.find(t=>t.id===d.taskId),d,w.messages?.filter(m=>m.taskId===d.taskId)??[],w.nativeMessageAmendments?.filter(a=>a.taskId===d.taskId)??[],draftFor(w,d.taskId),w.editDrafts?.filter(e=>w.messages?.some(m=>m.id===e.messageId&&m.taskId===d.taskId))??[]]);
export function amendmentDraftNeedsSeparate(w:Workspace,key:string):boolean{const d=amendmentDraftSource(w,key);return d.snapshot.mutationID===null||d.snapshot.matches.length>0;}
export function updateAmendmentDraft(w:Workspace,key:string,text:string):boolean{const d=pending(w,key);if(d.text===text)return false;const candidate=structuredClone(w),next=candidate.nativeAmendmentDrafts!.find(d=>d.key===key)!;next.text=text;next.webRevision++;validate(candidate);Object.assign(w,candidate);return true;}
export function previewAmendmentDraft(w:Workspace,key:string,separateAcknowledged=false):NativeAmendmentReview{validate(w);const d=pending(w,key);return{version:1,workspaceId:w.id,key,taskId:d.taskId,messageId:d.messageId,operation:d.operation,expected:expected(w,d),webRevision:d.webRevision,proposal:{text:d.text},separateAcknowledged:separateAcknowledged===true};}
export function resolveAmendmentDraft(w:Workspace,r:NativeAmendmentReview,kind:NativeAmendmentDraftDecision['kind'],at=Date.now()):boolean{
 validate(w);if(r.version!==1||r.workspaceId!==w.id||!timestamp(at)||typeof r.separateAcknowledged!=='boolean'||!['stage-edit','withdraw','use-existing','keep-source'].includes(kind))throw new Error('Invalid native amendment review.');
 const prior=w.nativeAmendmentDraftDecisions?.find(d=>d.key===r.key);if(prior){if(prior.kind===kind&&prior.taskId===r.taskId&&prior.messageId===r.messageId&&prior.webRevision===r.webRevision&&prior.proposal.text===r.proposal.text&&prior.separateAcknowledged===r.separateAcknowledged)return false;throw new Error('This recovery already has a different saved decision; original source stays preserved.');}
 const d=pending(w,r.key);if(d.taskId!==r.taskId||d.messageId!==r.messageId||d.operation!==r.operation||d.webRevision!==r.webRevision||d.text!==r.proposal.text||expected(w,d)!==r.expected)throw new Error('Task, target, amendment history or draft changed. Review again; both copies are kept.');
 const source=amendmentDraftSource(w,d.key),candidate=structuredClone(w);let reviewedRevision:string|null=null,reviewedHead:string|null=null,localAmendmentId:string|null=null;let stagedEdit:NativeAmendmentDraftDecision['stagedEdit']=null;
 if(kind==='use-existing'&&(source.snapshot.matches.length!==1||source.snapshot.matches[0].match!=='exact'))throw new Error('No exact committed native operation to retain; keep source or review a separate local intent.');
 if(kind==='stage-edit'||kind==='withdraw'){
  if(kind==='stage-edit'&&d.operation!=='edit'||kind==='withdraw'&&d.operation!=='withdraw')throw new Error('Review the original operation kind. No local change was applied.');
  if(amendmentDraftNeedsSeparate(w,d.key)&&!r.separateAcknowledged)throw new Error('Explicitly choose a separate new local intent after reviewing prior or unknown native history.');
  const target=w.messages?.find(m=>m.id===d.messageId&&m.taskId===d.taskId);if(!target||!nativeHumanMessage(w,target))throw new Error('Original target is missing or not a native-human message. Keep source; no target was substituted.');
  if(target.withdrawnAt!==undefined)throw new Error('The target is withdrawn. Review a separate local restoration first, or keep this source draft.');
  if(draftFor(w,d.taskId)||w.editDrafts?.some(e=>w.messages?.some(m=>m.id===e.messageId&&m.taskId===d.taskId)))throw new Error('A web conversation or edit draft already exists. Finish or retain it first; both copies are kept.');
  reviewedRevision=messageRevision(target);reviewedHead=nativeAmendmentHead(w,target.id);
  if(kind==='stage-edit'){
   if(!d.text.trim()||[...d.text].length>8000)throw new Error('Use1–8000 characters for the new unsaved edit. Original source kept.');
   if(d.text===messageText(target))throw new Error('The proposal already matches the current text. Keep source rather than inventing an edit.');
   beginMessageEdit(candidate,d.taskId,d.messageId);updateMessageEdit(candidate,d.taskId,d.messageId,d.text);const staged=editDraftFor(candidate,d.messageId);if(!staged)throw new Error('The edit could not stage. Source kept.');stagedEdit={messageId:staged.messageId,expectedRevision:staged.expectedRevision,expectedText:staged.expectedText,text:staged.text,expectedAmendmentHead:staged.expectedAmendmentHead!};
  }else{amendNativeMessage(candidate,d.messageId,'withdraw',at,reviewedHead);localAmendmentId=nativeAmendmentHead(candidate,d.messageId);if(localAmendmentId===source.snapshot.mutationID)throw new Error('Fresh local operation identity collision. Source kept for retry.');}
 }
 const decision:NativeAmendmentDraftDecision={id:crypto.randomUUID(),key:d.key,taskId:d.taskId,messageId:d.messageId,kind,at,author:'local',model:null,webRevision:d.webRevision,proposal:{text:d.text},separateAcknowledged:r.separateAcknowledged,reviewedRevision,reviewedHead,localAmendmentId,stagedEdit};
 candidate.nativeAmendmentDrafts=candidate.nativeAmendmentDrafts!.filter(x=>x.key!==d.key);candidate.nativeAmendmentDraftDecisions=[...(candidate.nativeAmendmentDraftDecisions??[]),decision];validate(candidate);Object.assign(w,candidate);return true;
}
