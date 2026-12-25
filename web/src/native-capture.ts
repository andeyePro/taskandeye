import{validate,newTask,timestamp,type Workspace}from'./model';
import{parseNativeBridge,nativeCaptureSource,type NativeCaptureFields,type NativeCaptureDecision}from'./native-schema';
import{digest}from'./personal-schema';
export type NativeCaptureReview={version:1;workspaceId:string;expected:string;proposal:NativeCaptureFields;webRevision:number;separateAcknowledged:boolean};
export const captureFields=(p:NativeCaptureFields):NativeCaptureFields=>({title:p.title,context:p.context,parent:p.parent});
export function captureSource(w:Workspace){if(!w.nativeImport)throw new Error('Native preservation archive missing.');const{bridge,source}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy),capture=nativeCaptureSource(bridge,source);if(!capture)throw new Error('Native capture draft missing.');return capture;}
const pending=(w:Workspace)=>{if(!w.nativeCaptureDraft)throw new Error('This capture already has a decision. Original text is preserved.');return w.nativeCaptureDraft;};
const expected=(w:Workspace)=>digest([w.id,w.nativeImport?.bridgeSHA256,w.tasks,pending(w)]);
export function captureNeedsSeparateChoice(w:Workspace):boolean{const source=captureSource(w);return source.source.value.captureID==null||source.snapshot.matches.length>0;}
export function updateNativeCapture(w:Workspace,value:NativeCaptureFields):boolean{const d=pending(w),fields=captureFields(value);if(JSON.stringify(captureFields(d))===JSON.stringify(fields))return false;const old=structuredClone(d);Object.assign(d,fields,{webRevision:d.webRevision+1});try{validate(w)}catch(e){Object.assign(d,old);throw e}return true;}
export function previewNativeCapture(w:Workspace,separateAcknowledged=false):NativeCaptureReview{validate(w);const d=pending(w);return{version:1,workspaceId:w.id,expected:expected(w),proposal:captureFields(d),webRevision:d.webRevision,separateAcknowledged:separateAcknowledged===true};}
export function resolveNativeCapture(w:Workspace,review:NativeCaptureReview,kind:NativeCaptureDecision['kind'],at=Date.now()):boolean{
 validate(w);if(review.version!==1||review.workspaceId!==w.id||!timestamp(at)||!['create','use-existing','keep-source'].includes(kind)||typeof review.separateAcknowledged!=='boolean')throw new Error('Invalid capture review or workspace.');
 const old=w.nativeCaptureDecisions?.[0];if(old){if(old.kind===kind&&old.webRevision===review.webRevision&&JSON.stringify(old.proposal)===JSON.stringify(review.proposal)&&old.separateAcknowledged===review.separateAcknowledged)return false;throw new Error('This capture already has a saved decision. Original text remains preserved.');}
 if(expected(w)!==review.expected||review.webRevision!==pending(w).webRevision||JSON.stringify(captureFields(pending(w)))!==JSON.stringify(review.proposal))throw new Error('Tasks, parent or capture draft changed. Review again; no task was created.');
 const source=captureSource(w);let taskId:string|null=null;
 if(kind==='use-existing'){const matches=source.snapshot.matches;if(matches.length!==1||matches[0].match!=='exact'||!matches[0].live||!w.tasks.some(t=>t.id===matches[0].nodeID))throw new Error('No unambiguous live native creation match. Keep the source or explicitly review a separate new task.');taskId=matches[0].nodeID;}
 if(kind==='create'){
  const p=review.proposal;if(!p.title.trim()||/[\r\n]/.test(p.title)||[...p.title].length>500)throw new Error('Use a task title of1–500 characters on one line. Capture draft kept.');
  if(p.parent!==null&&!w.tasks.some(t=>t.id===p.parent))throw new Error('The original parent is missing. Choose an available destination explicitly.');
  if(captureNeedsSeparateChoice(w)&&!review.separateAcknowledged)throw new Error('Review existing or unknown capture history and explicitly choose a separate new task.');
  const task=newTask(p.title,p.parent,w);task.context=p.context;taskId=task.id;if(w.tasks.some(t=>t.id===task.id))throw new Error('New task identity collision; capture kept for retry.');w.tasks.push(task);
 }
 const decision:NativeCaptureDecision={id:crypto.randomUUID(),kind,at,author:'local',model:null,webRevision:review.webRevision,proposal:structuredClone(review.proposal),taskId,separateAcknowledged:review.separateAcknowledged};
 delete w.nativeCaptureDraft;w.nativeCaptureDecisions=[decision];validate(w);return true;
}
