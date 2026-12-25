import{validate,newTask,timestamp,type Workspace}from'./model';
import{parseNativeBridge,nativeRawTaskDraftSources,nativeHistoricalIdentity,type NativeRawTaskFields,type NativeRawTaskDecision}from'./native-schema';
import{digest}from'./personal-schema';
export type NativeRawTaskReview={version:1;workspaceId:string;key:string;expected:string;webRevision:number;proposal:NativeRawTaskFields;separateAcknowledged:boolean};
export const rawTaskFields=(p:NativeRawTaskFields):NativeRawTaskFields=>({title:p.title,context:p.context,parent:p.parent,destinationChosen:p.destinationChosen});
export function rawTaskSource(w:Workspace,key:string){if(!w.nativeImport)throw new Error('Native source archive missing.');const{bridge,source}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy),d=nativeRawTaskDraftSources(bridge,source).find(d=>d.source.key===key);if(!d)throw new Error('Raw-only native task draft missing.');const nativeSnapshot=bridge.snapshot.legacyCaptureDrafts?.find(s=>s.key===key);return{...d,...(nativeSnapshot?{nativeSnapshot}:{}),bridge,sourceArchive:source};}
const pending=(w:Workspace,key:string)=>{const p=w.nativeRawTaskDrafts?.find(p=>p.key===key);if(!p)throw new Error('This raw-only draft already has a decision; original source stays preserved.');return p;};
const expected=(w:Workspace,key:string)=>digest([w.id,w.nativeImport?.bridgeSHA256,w.personal,w.tasks,pending(w,key)]);
export function updateRawTaskDraft(w:Workspace,key:string,value:NativeRawTaskFields):boolean{const p=pending(w,key),fields=rawTaskFields(value);if(JSON.stringify(rawTaskFields(p))===JSON.stringify(fields))return false;const candidate=structuredClone(w),next=candidate.nativeRawTaskDrafts!.find(p=>p.key===key)!;Object.assign(next,fields,{webRevision:next.webRevision+1});validate(candidate);Object.assign(w,candidate);return true;}
export function previewRawTaskDraft(w:Workspace,key:string,separateAcknowledged=false):NativeRawTaskReview{validate(w);const p=pending(w,key);return{version:1,workspaceId:w.id,key,expected:expected(w,key),webRevision:p.webRevision,proposal:rawTaskFields(p),separateAcknowledged:separateAcknowledged===true};}
export function resolveRawTaskDraft(w:Workspace,r:NativeRawTaskReview,kind:NativeRawTaskDecision['kind'],at=Date.now()):boolean{
 validate(w);if(r.version!==1||r.workspaceId!==w.id||!timestamp(at)||typeof r.separateAcknowledged!=='boolean'||!['create','keep-source'].includes(kind))throw new Error('Invalid raw-only draft review.');
 const prior=w.nativeRawTaskDecisions?.find(d=>d.key===r.key);if(prior){if(prior.kind===kind&&prior.webRevision===r.webRevision&&JSON.stringify(prior.proposal)===JSON.stringify(r.proposal)&&prior.separateAcknowledged===r.separateAcknowledged)return false;throw new Error('This raw-only draft already has a different saved decision. Original source retained.');}
 const p=pending(w,r.key);if(p.webRevision!==r.webRevision||JSON.stringify(rawTaskFields(p))!==JSON.stringify(r.proposal)||expected(w,r.key)!==r.expected)throw new Error('Task forest, destination or proposal changed. Review again; nothing was created.');
 const candidate=structuredClone(w);let taskId:string|null=null,created:NativeRawTaskDecision['created']=null;
 if(kind==='create'){
  const value=r.proposal;if(!r.separateAcknowledged)throw new Error('Explicitly choose a separate fresh task; the native source identity will not be restored.');
  if(!value.destinationChosen)throw new Error('Choose a current destination explicitly, including workspace root. No original parent is inferred.');
  if(value.parent!==null&&!w.tasks.some(t=>t.id===value.parent))throw new Error('The chosen destination is missing. Choose again; your proposal is kept.');
  if(!value.title.trim()||/[\r\n]/.test(value.title)||[...value.title].length>500)throw new Error('Use a task title of1–500 characters on one line. Original draft kept.');
  const source=rawTaskSource(w,r.key),task=newTask(value.title,value.parent,w);task.context=value.context;
  if(nativeHistoricalIdentity(source.sourceArchive,task.id)||w.tasks.some(t=>t.id===task.id)||source.sourceArchive.nodes.some(n=>n.id===task.id)||source.sourceArchive.drafts.some(d=>d.key===task.id)||task.id===source.sourceArchive.workspace)throw new Error('Fresh task identity collision. Native source retained for retry.');
  taskId=task.id;created={id:task.id,parent:task.parent,title:task.title,context:task.context};candidate.tasks.push(task);
 }
 const decision:NativeRawTaskDecision={id:crypto.randomUUID(),key:r.key,kind,at,author:'local',model:null,webRevision:r.webRevision,proposal:structuredClone(r.proposal),separateAcknowledged:r.separateAcknowledged,taskId,created};
 candidate.nativeRawTaskDrafts=candidate.nativeRawTaskDrafts!.filter(p=>p.key!==r.key);candidate.nativeRawTaskDecisions=[...(candidate.nativeRawTaskDecisions??[]),decision];validate(candidate);Object.assign(w,candidate);return true;
}
