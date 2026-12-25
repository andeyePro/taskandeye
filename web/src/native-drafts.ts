import{trackNativeTaskSave}from'./native-capacity';
import{validate,timestamp,type Workspace}from'./model';
import{parseNativeBridge,nativeTaskDraftSources,type NativeDraftFields,type NativeTaskDraft,type NativeDraftDecision}from'./native-schema';
import{digest}from'./personal-schema';
export type NativeDraftReview={version:1;workspaceId:string;key:string;expected:string;before:NativeDraftFields;proposal:NativeDraftFields;webRevision:number};
export const draftFields=(t:{title:string;context:string;assignedActorId?:string|null}):NativeDraftFields=>({title:t.title,context:t.context,assignedActorId:t.assignedActorId??null});
export function nativeDraftChanged(w:Workspace,key:string):boolean{const d=w.nativeTaskDrafts?.find(d=>d.key===key),t=w.tasks.find(t=>t.id===key);return !!d&&!!t&&(d.title!==t.title||d.context!==t.context||d.assignedActorId!==(t.assignedActorId??null));}
export function nativeDraftSource(w:Workspace,key:string){if(!w.nativeImport)throw new Error('Native preservation archive is missing.');const{bridge,source}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy);const d=nativeTaskDraftSources(bridge,source).find(d=>d.source.key===key);if(!d)throw new Error('Native task draft not found.');return d;}
function pending(w:Workspace,key:string):NativeTaskDraft{const d=w.nativeTaskDrafts?.find(d=>d.key===key);if(!d)throw new Error('This native draft was already resolved. Its original text remains in native history.');return d;}
function expected(w:Workspace,key:string):string{const t=w.tasks.find(t=>t.id===key);if(!t)throw new Error('Native draft task is missing.');return digest([w.id,w.nativeImport?.bridgeSHA256,t,pending(w,key),w.messages?.filter(m=>m.taskId===key)??[]]);}
export function updateNativeTaskDraft(w:Workspace,key:string,value:NativeDraftFields):boolean{
 const d=pending(w,key);if(JSON.stringify(draftFields(d))===JSON.stringify(draftFields(value)))return false;
 const before=structuredClone(d);Object.assign(d,draftFields(value),{webRevision:d.webRevision+1});
 try{validate(w)}catch(e){Object.assign(d,before);throw e}return true;
}
export function previewNativeTaskDraft(w:Workspace,key:string):NativeDraftReview{
 validate(w);const d=pending(w,key);return{version:1,workspaceId:w.id,key,expected:expected(w,key),before:draftFields(w.tasks.find(t=>t.id===key)!),proposal:draftFields(d),webRevision:d.webRevision};
}
export function resolveNativeTaskDraft(w:Workspace,review:NativeDraftReview,kind:'apply'|'keep-saved',at=Date.now()):boolean{
 validate(w);if(!timestamp(at)||!['apply','keep-saved'].includes(kind))throw new Error('Invalid native draft decision.');
 if(review.version!==1||review.workspaceId!==w.id)throw new Error('This native draft review belongs to another workspace.');
 const prior=w.nativeDraftDecisions?.find(d=>d.key===review.key);if(prior){if(prior.kind===kind&&prior.webRevision===review.webRevision&&JSON.stringify(prior.before)===JSON.stringify(review.before)&&JSON.stringify(prior.proposal)===JSON.stringify(review.proposal))return false;throw new Error('This draft already has a saved decision. Original draft and decision remain in native history.');}
 if(review.version!==1||review.workspaceId!==w.id||review.expected!==expected(w,review.key))throw new Error('The saved task, conversation or draft changed. Review both versions again; your draft is kept.');
 const d=pending(w,review.key),t=w.tasks.find(t=>t.id===review.key)!;
 if(review.webRevision!==d.webRevision||JSON.stringify(review.before)!==JSON.stringify(draftFields(t))||JSON.stringify(review.proposal)!==JSON.stringify(draftFields(d)))throw new Error('The reviewed draft changed. Review it again.');
 if(kind==='apply'&&(!review.proposal.title.trim()||/[\r\n]/.test(review.proposal.title)||[...review.proposal.title].length>500))throw new Error('Use a task title of1–500 characters on one line. Your native draft is kept.');
 const decision:NativeDraftDecision={id:crypto.randomUUID(),key:review.key,kind,at,author:'local',model:null,webRevision:d.webRevision,before:structuredClone(review.before),proposal:structuredClone(review.proposal)};
 const before=kind==='apply'&&w.nativeCapacity?structuredClone(w):null;
 if(kind==='apply')Object.assign(t,review.proposal);
 w.nativeTaskDrafts=w.nativeTaskDrafts!.filter(x=>x.key!==review.key);w.nativeDraftDecisions=[...(w.nativeDraftDecisions??[]),decision];if(before)trackNativeTaskSave(before,w,review.key);validate(w);return true;
}
