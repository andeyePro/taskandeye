import{trackNativeTaskTransaction}from'./native-capacity';
import{hasCapabilities,withCapabilities,type CapabilityCore}from'./capabilities';
import { validate, stopTimer, timestamp, type Workspace, type Task, type TaskOperation } from './model';
import {forestPlan} from './forest-plan';
import{advanceRepeats,reopenRepeats,seededId}from'./repeats';
import{dropReadMarks}from'./read-marks';
import{letGo,takeOn}from'./meetings';
import{finish as finishEnergy}from'./energy';
import{orderedJSON}from'./ordered-json';
import type { TimeCore } from './time-core';
export type CompletionCore=TimeCore & CapabilityCore & {plan_native_completion(p:number,n:number,caps:number,target:number,mode:number,out:number):number;plan_lifecycle(p:number,n:number,target:number,mode:number,out:number):number;plan_completion(p:number,n:number,target:number,mode:number,out:number):number};
type CompletionPolicy='web'|'native';
export type CompletionMode='task'|'subtree'|'reopen'|'abandon';
export type CompletionPreview={workspaceId:string;taskId:string;expected:string;nativeExpected:string;tasks:Task[]};
const fingerprint=(w:Workspace):string=>orderedJSON([w.tasks,w.timer]);
function nativeFingerprint(w:Workspace,id:string):string {
  const children=new Map<string|null,string[]>();for(const t of w.tasks){const group=children.get(t.parent)??[];group.push(t.id);children.set(t.parent,group);}
  const ids=new Set<string>(),stack=[id];while(stack.length){const node=stack.pop()!;if(ids.has(node))throw new Error('The task outline contains a cycle.');ids.add(node);for(const child of children.get(node)??[])stack.push(child);}
  const messages=(w.messages??[]).filter(m=>ids.has(m.taskId)),messageIds=new Set(messages.map(m=>m.id));
  return orderedJSON([w.tasks.map(t=>[t.id,t.parent]),w.tasks.filter(t=>ids.has(t.id)),messages,(w.personalAcks??[]).filter(a=>messageIds.has(a.messageId)),(w.nativeMessageAmendments??[]).filter(a=>ids.has(a.taskId)),w.timer,(w.taskOperations??[]).filter(op=>op.changes.some(c=>ids.has(c.taskId)))]);
}
export function completionMatches(w:Workspace,preview:CompletionPreview,policy:CompletionPolicy='web'):boolean {
  return w.id===preview.workspaceId&&(policy==='native'?nativeFingerprint(w,preview.taskId)===preview.nativeExpected:fingerprint(w)===preview.expected);
}
export function completionPreview(w:Workspace,taskId:string):CompletionPreview {
  if(!w.tasks.some(t=>t.id===taskId)) throw new Error('This task is unavailable.');
  return {workspaceId:w.id,taskId,expected:fingerprint(w),nativeExpected:nativeFingerprint(w,taskId),tasks:structuredClone(w.tasks)};
}
export function completionChanges(core:CompletionCore,w:Workspace,taskId:string,mode:CompletionMode,policy:CompletionPolicy='web'):number[] {
  const modes={task:0,subtree:1,reopen:2,abandon:3},code=modes[mode];
  if(code===undefined)throw new Error('Invalid completion choice.');
  if(policy==='native'&&mode!=='abandon')return forestPlan(core,w,taskId,(p,n,target,out)=>withCapabilities(core,w,caps=>{const result=core.plan_native_completion(p,n,caps,target,code,out)>>>0;if(result===0xffffffff)throw new Error('Completion could not be planned. Non-completable nodes cannot be marked done; review individual tasks or archive.');return result;}));
  if(hasCapabilities(w))return forestPlan(core,w,taskId,(p,n,target,out)=>withCapabilities(core,w,caps=>{const result=core.plan_capability_lifecycle(p,n,caps,target,code,out)>>>0;if(result===0xffffffff)throw new Error('Completion could not be planned. Non-completable nodes cannot be marked done; review individual tasks or archive.');return result;}));
  return forestPlan(core,w,taskId,(p,n,target,out)=>mode==='abandon'||w.tasks.some(t=>t.state==='dropped')?core.plan_lifecycle(p,n,target,code,out):core.plan_completion(p,n,target,code,out));
}
// `seed`: an agent record applied on every open device, so its history record and stopped timer's entry are the same on
// each. A repeat's next occurrence is named from the completed one, so it is the same on every device either way.
export function applyCompletion(core:CompletionCore,input:Workspace,preview:CompletionPreview,mode:CompletionMode,at=Date.now(),policy:CompletionPolicy='web',seed?:string):Workspace|null {
  if(!completionMatches(input,preview,policy)) throw new Error('This task outline or timer changed. Review completion again.');
  const w=validate(input);return completeIn(core,w,input,preview.taskId,mode,at,policy,seed)?validate(w):null;
}
// The same change made on `w` itself, which the caller owns and validates, so several can be made as one edit (bulk-edit.ts).
// `before`: the workspace as it was before this change. False, changing nothing, when there is nothing to change.
export function completeIn(core:CompletionCore,w:Workspace,before:Workspace,taskId:string,mode:CompletionMode,at:number,policy:CompletionPolicy='web',seed?:string):boolean {
  if(!timestamp(at))throw new Error('Invalid completion timestamp.');
  const left=mode==='task'?letGo(w,taskId,at):[],indices=completionChanges(core,w,taskId,mode,policy);
  if(!indices.length)return false;
  const after=mode==='reopen'?'open':mode==='abandon'?'dropped':'done';
  const operation:TaskOperation={id:seed?seededId(seed):crypto.randomUUID(),taskId,at,author:'local',model:null,kind:mode==='reopen'?'reopen':mode==='abandon'?'abandon':'complete',scope:mode==='subtree'?'subtree':'task',changes:indices.map(i=>({taskId:w.tasks[i].id,title:w.tasks[i].title,before:w.tasks[i].state,after}))};
  const takenBack=mode==='reopen'?reopenRepeats(w,operation.changes.map(c=>c.taskId)):[];
  if(w.timer && operation.changes.some(c=>c.taskId===w.timer!.taskId))stopTimer(w,core,at,seed?seededId(seed+':timer'):undefined);
  for(const i of indices){w.tasks[i].state=after;if(w.dependencyPolicy){if(after==='done')w.tasks[i].completedAt=new Date(at).toISOString();else delete w.tasks[i].completedAt;}}
  // A reopened skipped occurrence is an ordinary one again: completing or abandoning it later says so.
  if(mode==='reopen')for(const i of indices)delete w.tasks[i].repeat?.skipped;
  (w.taskOperations??=[]).push(operation);
  if(mode==='task'||mode==='subtree'){advanceRepeats(w,operation.changes.map(c=>c.taskId),at);takeOn(w,taskId,left);}
  // A person's finish (not an agent's, which carries a seed) moves their energy level (energy.ts); nothing where energy is unused.
  if((mode==='task'||mode==='subtree')&&seed===undefined)finishEnergy(w,taskId,at);
  if(takenBack.length){w.tasks=w.tasks.filter(t=>!takenBack.includes(t.id));dropReadMarks(w,new Set(takenBack));}
  if(mode!=='abandon')for(const change of operation.changes)trackNativeTaskTransaction(before,w,change.taskId,'completion');
  return true;
}
export function skipOccurrence(core:CompletionCore,input:Workspace,preview:CompletionPreview,at=Date.now()):Workspace{
  const t=input.tasks.find(t=>t.id===preview.taskId);
  if(!t?.repeat||(t.state!=='open'&&t.state!=='blocked'))throw new Error('Only the open occurrence of a repeat can be skipped.');
  if(!completionMatches(input,preview))throw new Error('This task outline or timer changed. Review completion again.');
  const before=validate(input),left=letGo(before,preview.taskId,at),w=applyCompletion(core,before,completionPreview(before,preview.taskId),'abandon',at);if(!w)throw new Error('This occurrence could not be skipped. Review it again.');
  const skipped=w.tasks.find(x=>x.id===preview.taskId)!;skipped.repeat!.skipped=true;advanceRepeats(w,[skipped.id],at);takeOn(w,skipped.id,w.tasks.filter(x=>left.some(y=>y.id===x.id)));
  return validate(w);
}

export function nativeCompletionRows(w:Workspace,id:string):{t:Task;depth:number}[] {
  const children=new Map<string|null,Task[]>();
  for(const t of w.tasks){const group=children.get(t.parent)??[];group.push(t);children.set(t.parent,group);}
  const rows:{t:Task;depth:number}[]=[],seen=new Set([id]),stack=[...(children.get(id)??[])].reverse().map(t=>({t,depth:1}));
  while(stack.length){const row=stack.pop()!;if(seen.has(row.t.id))throw new Error('The task outline contains a cycle.');seen.add(row.t.id);rows.push(row);for(const t of [...(children.get(row.t.id)??[])].reverse())stack.push({t,depth:row.depth+1});}
  const shown=new Set<string>();
  for(let i=rows.length-1;i>=0;i--){const {t}=rows[i];if(t.state!=='done'||shown.has(t.id)){shown.add(t.id);if(t.parent)shown.add(t.parent);}}
  return rows.filter(row=>shown.has(row.t.id));
}

export function sameChoices(seen:CompletionPreview,now:Workspace):boolean{
  const shown=(tasks:Task[])=>{const w={...now,tasks},root=tasks.find(t=>t.id===seen.taskId);return root&&JSON.stringify([root.title,root.state,nativeCompletionRows(w,root.id).map(({t,depth})=>[t.id,t.title,t.state,t.completable,depth])]);};
  const is=shown(now.tasks);return now.id===seen.workspaceId&&is!==undefined&&is===shown(seen.tasks);
}

// Runtime counters guard a dialog even when an edit is subsequently reverted.
// They are not persisted revisions or historical attribution.
export class CompletionRevisions {
  private sequence=0;
  private tree=0;
  private nodes=new Map<string,number>();
  private editNodes=new Map<string,number>();
  // A record a save left as it was is the very same one (copy-record.ts keepUnchanged), so only what is new is written out to compare.
  publish(before:Workspace,after:Workspace):void {
    if(before.tasks.length!==after.tasks.length||before.tasks.some((t,i)=>t.id!==after.tasks[i].id||t.parent!==after.tasks[i].parent))this.tree=++this.sequence;
    const parts=(w:Workspace)=>{
      const said=new Map<string,unknown[]>(),acks=new Map<string,unknown[]>(),owners=new Map((w.messages??[]).map(m=>[m.id,m.taskId])),add=(map:Map<string,unknown[]>,id:string,x:unknown)=>{const group=map.get(id);if(group)group.push(x);else map.set(id,[x]);};
      for(const m of w.messages??[])add(said,m.taskId,m);
      for(const amendment of w.nativeMessageAmendments??[])add(said,amendment.taskId,amendment);
      for(const ack of w.personalAcks??[]){const id=owners.get(ack.messageId);if(id)add(acks,id,ack);}
      return new Map(w.tasks.map(t=>[t.id,{content:[t,...said.get(t.id)??[]],acks:acks.get(t.id)??[]}]));
    };
    const same=(a:readonly unknown[],b:readonly unknown[]):boolean=>a.length===b.length&&a.every((x,i)=>x===b[i])||orderedJSON(a)===orderedJSON(b);
    const old=parts(before),current=parts(after);
    for(const [id,value]of current){const was=old.get(id),content=!!was&&same(was.content,value.content);if(!content||!same(was.acks,value.acks))this.nodes.set(id,++this.sequence);if(!content)this.editNodes.set(id,++this.sequence);}
    for(const id of this.nodes.keys())if(!current.has(id)){this.nodes.delete(id);this.editNodes.delete(id);}
  }
  editToken(w:Workspace,id:string):string{return JSON.stringify([w.id,id,this.editNodes.get(id)??0]);}
  token(w:Workspace,id:string):string {
    const children=new Map<string|null,string[]>();for(const t of w.tasks){const group=children.get(t.parent)??[];group.push(t.id);children.set(t.parent,group);}
    const stack=[id],seen=new Set<string>(),versions:[string,number][]=[];
    while(stack.length){const node=stack.pop()!;if(seen.has(node))throw new Error('The task outline contains a cycle.');seen.add(node);versions.push([node,this.nodes.get(node)??0]);for(const child of children.get(node)??[])stack.push(child);}
    return JSON.stringify([w.id,this.tree,versions]);
  }
}
