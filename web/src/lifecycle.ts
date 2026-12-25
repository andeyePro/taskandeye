import{hasCapabilities,withCapabilities,type CapabilityCore}from'./capabilities';
import{branchIds}from'./focus';
import{nativeDraftChanged}from'./native-drafts';
import {currentText,digest} from './personal-schema';
import {validate,timestamp,type Workspace,type ArchiveOperation} from './model';
import {personalMessageFlags,type PersonalCore} from './personal';
export type LifecycleCore=PersonalCore&CapabilityCore&{explain_lifecycle(p:number,n:number,active:number,out:number):number};
export const Lifecycle={closed:1,subtreeClosed:2,children:4,parentReview:8,inArchive:16,open:32,timer:64,pending:128,archived:256} as const;
function parentReviewSignatures(w:Workspace):Map<string,string>{
  const children=new Map<string|null,Workspace['tasks']>(),events=new Map<string,string[]>();
  for(const t of w.tasks){const group=children.get(t.parent)??[];group.push(t);children.set(t.parent,group);}
  for(const op of w.taskOperations??[])for(const change of op.changes){const group=events.get(change.taskId)??[];group.push(op.id);events.set(change.taskId,group);}
  const order:Workspace['tasks']=[],stack=[...(children.get(null)??[])];while(stack.length){const t=stack.pop()!;order.push(t);for(const child of children.get(t.id)??[])stack.push(child);}
  if(order.length!==w.tasks.length)throw new Error('Invalid parent review forest.');
  const result=new Map<string,string>();for(const t of order.reverse())result.set(t.id,digest([t.id,t.parent,t.state,...(t.completable!==undefined||t.countsInRollups!==undefined?[t.completable??true,t.countsInRollups??true]:[]),events.get(t.id)??[],(children.get(t.id)??[]).map(child=>result.get(child.id))]));return result;
}
// Intent includes device/presentation requests; stored acknowledgments do not.
export const parentReviewIntentSignature=(w:Workspace,id:string):string=>digest([parentReviewSignatures(w).get(id),w.parentReviewQueue??[]]);
export function acknowledgeParentReview(core:LifecycleCore,input:Workspace,id:string,at=Date.now(),expected?:string):Workspace|null{
  if(!timestamp(at))throw new Error('Invalid parent review timestamp.');const w=validate(input);
  if(expected!==undefined&&parentReviewIntentSignature(w,id)!==expected)throw new Error('Parent work changed. Review its current children before keeping this state.');
  if(!(lifecycleFlags(core,w).get(id)!&Lifecycle.parentReview))return null;
  if(w.parentReviewQueue?.includes(id))w.parentReviewQueue=w.parentReviewQueue.filter(x=>x!==id);
  const fingerprint=parentReviewSignatures(w).get(id)!;
  w.parentReviews=[...(w.parentReviews??[]).filter(r=>r.taskId!==id),{taskId:id,fingerprint,at,author:'local',model:null}];return validate(w);
}
export function lifecycleFlags(core:LifecycleCore,w:Workspace):Map<string,number>{
  const n=w.tasks.length;if(!n)return new Map();if(n>1_000_000)throw new Error('Task lifecycle exceeds allocation bounds.');
  const indices=new Map(w.tasks.map((t,i)=>[t.id,i])),pending=new Set((w.drafts??[]).filter(d=>d.text.trim()).map(d=>d.taskId));
  const byId=new Map(w.messages?.map(m=>[m.id,m]));for(const d of w.editDrafts??[]){const m=byId.get(d.messageId);if(m&&d.text.trim()&&d.text!==currentText(m))pending.add(m.taskId);}
  for(const d of w.nativeAmendmentDrafts??[])if(d.operation==='withdraw'||d.text.trim())pending.add(d.taskId);
  for(const d of w.nativeMessageDrafts??[])if(d.text.trim())pending.add(d.taskId);
  for(const d of w.nativeTaskDrafts??[])if(nativeDraftChanged(w,d.key))pending.add(d.key);
  const personal=personalMessageFlags(core,w);for(const m of w.messages??[])if((personal.get(m.id)??0)&1)pending.add(m.taskId);
  // allocate/release take u32 WORDS; returned pointers/byte offsets use bytes.
  const words=n*5;const reviews=new Map(w.parentReviews?.map(r=>[r.taskId,r.fingerprint])),signatures=reviews.size?parentReviewSignatures(w):new Map<string,string>();
  const p=core.allocate(words);if(!p)throw new Error('Task lifecycle memory unavailable.');
  try{const rows=new Uint32Array(core.memory.buffer,p,n*5);w.tasks.forEach((t,i)=>rows.set([t.parent===null?0xffffffff:indices.get(t.parent)??0xfffffffe,t.state==='open'?0:t.state==='done'?1:t.state==='blocked'?2:t.state==='dropped'?3:4,Number(t.archivedAt!==undefined),Number(pending.has(t.id))+(w.parentReviewQueue?.includes(t.id)?2:0)+(!w.parentReviewQueue?.includes(t.id)&&reviews.has(t.id)&&reviews.get(t.id)===signatures.get(t.id)?4:0)],i*4));
    const active=w.timer?indices.get(w.timer.taskId)??0xfffffffe:0xffffffff,result=hasCapabilities(w)?withCapabilities(core,w,caps=>core.explain_capability_lifecycle(p,n,caps,active,p+n*16)):core.explain_lifecycle(p,n,active,p+n*16);
    if((result>>>0)!==0)throw new Error('Invalid task lifecycle graph.');
    const flags=new Uint32Array(core.memory.buffer,p+n*16,n);return new Map(w.tasks.map((t,i)=>[t.id,flags[i]]));
  }finally{core.release(p,words);}
}
export type ArchivePreview={workspaceId:string;taskId:string;archive:boolean;expected:string;branch:string};
const capture=(w:Workspace):string=>JSON.stringify([w.tasks,w.timer,w.drafts,w.editDrafts,w.messages,w.personal,w.personalAcks,w.nativeTaskDrafts,w.nativeDraftDecisions,w.nativeMessageDrafts,w.nativeMessageDraftDecisions,w.nativeMessageAmendments,w.nativeAmendmentDrafts,w.nativeAmendmentDraftDecisions]);
const branch=(w:Workspace,id:string):string=>{const ids=branchIds(w.tasks,id);return JSON.stringify(w.tasks.filter(t=>ids.has(t.id)).map(t=>[t.id,t.parent,t.state,t.archivedAt??null]));};
export function archivePreview(w:Workspace,taskId:string,archive:boolean):ArchivePreview{if(!w.tasks.some(t=>t.id===taskId))throw new Error('Task unavailable.');return{workspaceId:w.id,taskId,archive,expected:capture(w),branch:branch(w,taskId)};}
// Whether the branch asked about still holds the same tasks in the same states. Words, messages and other branches may have changed:
// applyArchive itself refuses open work, a running timer and unanswered messages.
export const sameBranch=(seen:ArchivePreview,now:Workspace):boolean=>now.id===seen.workspaceId&&branch(now,seen.taskId)===seen.branch;
export function applyArchive(core:LifecycleCore,input:Workspace,intent:ArchivePreview,at=Date.now()):Workspace|null{
  if(input.id!==intent.workspaceId||capture(input)!==intent.expected)throw new Error('Task, timer or conversation changed. Review archive again.');
  if(!timestamp(at))throw new Error('Invalid archive timestamp.');const w=validate(input),t=w.tasks.find(t=>t.id===intent.taskId)!;
  if((t.archivedAt!==undefined)===intent.archive)return null;
  const flags=lifecycleFlags(core,w).get(t.id)!;
  if(intent.archive&&(!(flags&Lifecycle.subtreeClosed)||(flags&(Lifecycle.timer|Lifecycle.pending))))throw new Error('Archive needs a closed branch without running time, unanswered personal messages or changed drafts. Complete or abandon work deliberately first.');
  const before=t.archivedAt??null;if(intent.archive)t.archivedAt=at;else delete t.archivedAt;
  const op:ArchiveOperation={id:crypto.randomUUID(),taskId:t.id,at,author:'local',model:null,kind:intent.archive?'archive':'restore',before,after:t.archivedAt??null};
  (w.archiveOperations??=[]).push(op);return validate(w);
}
