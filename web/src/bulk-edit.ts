// Bulk edit (beta): one change applied to several selected tasks as a single edit of the workspace, and the way back.
// Each function returns the edited workspace and how many tasks changed; nothing changes when that count is 0.
import{type Task,type Workspace,declareFeatures,upgradeWorkspaceEdit,validate}from'./model';
import{trackNativeTaskTransaction}from'./native-capacity';
import{type CompletionCore,completeIn}from'./completion';
import{openStepsRefusal}from'./blockers';
import{type OutlineDestination,movedTasks,outlineMoveParents}from'./outline-moves';
import{deleteWithUndo,type Deleted}from'./task-undelete';
import{assignTask}from'./agent-exchange';
import{validateMetadata}from'./task-metadata';
export type BulkResult={workspace:Workspace;changed:number;skipped:number;deleted?:Deleted};
// The selected tasks with no selected task above them: a move or delete takes their branches with them.
export function bulkRoots(w:Workspace,ids:readonly string[]):string[]{
 const chosen=new Set(ids),parent=new Map(w.tasks.map(t=>[t.id,t.parent]));
 return ids.filter(id=>{const seen=new Set<string>();for(let p=parent.get(id)??null;p!==null&&!seen.has(p);p=parent.get(p)??null){if(chosen.has(p))return false;seen.add(p);}return parent.has(id);});
}
// Complete goes deepest first, so a parent whose open steps are all selected completes after them; a task that still
// has an open step outside the selection is skipped. Reopen takes each completed task back.
export function bulkCompletion(core:CompletionCore,input:Workspace,ids:readonly string[],reopen:boolean,at=Date.now()):BulkResult{
 const w=validate(input),parent=new Map(w.tasks.map(t=>[t.id,t.parent])),depths=new Map(ids.map(id=>{let n=0;for(let p=parent.get(id)??null;p!==null;p=parent.get(p)??null)n++;return[id,n];}));
 let changed=0,skipped=0;
 for(const id of [...ids].sort((a,b)=>depths.get(b)!-depths.get(a)!)){
  const t=w.tasks.find(t=>t.id===id);if(!t)continue;
  if(reopen?t.state!=='done':t.state!=='open'&&t.state!=='blocked')continue;
  if(!reopen&&openStepsRefusal(core,w,id)){skipped++;continue;}
  if(completeIn(core,w,w.nativeCapacity?structuredClone(w):input,id,reopen?'reopen':'task',at,'native'))changed++;
 }
 return{workspace:changed?validate(w):input,changed,skipped};
}
export function bulkDelete(input:Workspace,ids:readonly string[]):BulkResult{
 const roots=bulkRoots(input,ids);
 return roots.length?{...deleteWithUndo(input,roots),changed:roots.length,skipped:0}:{workspace:input,changed:0,skipped:0};
}
// Where every selected branch can go: anywhere outside all of them.
export function bulkMoveParents(w:Workspace,ids:readonly string[]):Set<string>{
 const roots=bulkRoots(w,ids);let allowed=new Set(w.tasks.map(t=>t.id));
 for(const id of roots){const ok=outlineMoveParents(w,id);allowed=new Set([...allowed].filter(x=>ok.has(x)));}
 return allowed;
}
export const bulkMove=(input:Workspace,ids:readonly string[],parent:string|null):BulkResult=>bulkMoveTo(input,ids,{kind:'parent',parent});
const places=(w:Workspace)=>{const seen=new Map<string|null,number>();return new Map(w.tasks.map(t=>{const i=seen.get(t.parent)??0;seen.set(t.parent,i+1);return[t.id,`${t.parent}/${i}`];}));};
// Before or after a row, the branches go in their outline order beside it, as one branch dragged there would; a row
// that is itself selected, or inside a selected branch, is no place for them.
export function bulkMoveTo(input:Workspace,ids:readonly string[],to:OutlineDestination):BulkResult{
 const roots=bulkRoots(input,ids),allowed=bulkMoveParents(input,ids),sibling=to.kind==='parent'?undefined:input.tasks.find(t=>t.id===to.sibling);
 if(to.kind==='parent'?to.parent!==null&&!allowed.has(to.parent):!sibling||roots.includes(sibling.id)||sibling.parent!==null&&!allowed.has(sibling.parent))throw Error('Choose a place outside the selected tasks.');
 const children=new Map<string|null,string[]>(),order=new Map<string,number>();
 for(const t of input.tasks){const group=children.get(t.parent)??[];group.push(t.id);children.set(t.parent,group);}
 const visit=(p:string|null):void=>{for(const id of children.get(p)??[])if(!order.has(id)){order.set(id,order.size);visit(id);}};visit(null);
 let w=input,last=sibling?.id;
 // Each branch goes last under the place in turn, so they go in their outline order, not the order they were selected.
 for(const id of roots.sort((a,b)=>order.get(a)!-order.get(b)!)){
  if(to.kind==='parent'&&w.tasks.find(t=>t.id===id)!.parent===to.parent)continue;
  const tasks=movedTasks(w,id,to.kind==='parent'?to:{kind:to.kind,sibling:last!});
  if(tasks){const next={...w,tasks};if(input.nativeCapacity){next.nativeCapacity=structuredClone(w.nativeCapacity!);trackNativeTaskTransaction(w,next,id,'move');}w=next;}
  if(to.kind==='after')last=id;
 }
 // Branches already where they were dropped, in order, are no change.
 const was=places(input),now=places(w),changed=roots.filter(id=>was.get(id)!==now.get(id)).length;
 return{workspace:changed?validate(w):input,changed,skipped:0};
}
export function bulkPriority(input:Workspace,ids:readonly string[],value:1|2|3|null|string):BulkResult{
 const w=structuredClone(input),chosen=new Set(ids),priority=value??1000000;let changed=0;
 for(const t of w.tasks)if(chosen.has(t.id)&&t.priority!==priority){t.priority=priority;trackNativeTaskTransaction(input,w,t.id,'priority');changed++;}
 if(value===null&&changed)w.priorityPolicy='native-numeric-v1';
 return{workspace:changed?upgradeWorkspaceEdit(input,w):input,changed,skipped:0};
}
// Field edits on a copy: each task whose field the edit changes counts once.
function each(input:Workspace,ids:readonly string[],edit:(t:Task,w:Workspace)=>void):BulkResult{
 const w=structuredClone(input),chosen=new Set(ids);let changed=0;
 for(const t of w.tasks)if(chosen.has(t.id)){const before=JSON.stringify(t);edit(t,w);if(JSON.stringify(t)!==before)changed++;}
 if(w.tasks.some(t=>chosen.has(t.id)&&t.tags))declareFeatures(w);
 return{workspace:changed?validate(w):input,changed,skipped:0};
}
export const bulkAssign=(w:Workspace,ids:readonly string[],value:string|null):BulkResult=>each(w,ids,t=>assignTask(t,value));
// The Deadline a task shows: a fixed one moves and stays fixed, and removing it clears both.
export const bulkDeadline=(w:Workspace,ids:readonly string[],due:number|null):BulkResult=>each(w,ids,t=>{if(due!==null&&t.hardDeadline!==undefined)t.hardDeadline=due;else{t.due=due;if(due===null)delete t.hardDeadline;}});
export const bulkEstimate=(w:Workspace,ids:readonly string[],minutes:number):BulkResult=>each(w,ids,t=>{t.estimate=minutes;delete t.estimateDuration;});
// Tags add to, or leave, every selected task; the agent tags that record an assignee are Assign's and stay as they are.
export const bulkTags=(w:Workspace,ids:readonly string[],tag:string,add:boolean):BulkResult=>each(w,ids,t=>{
 const tags=t.tags??[];if(add===tags.includes(tag))return;
 const next=add?[...tags,tag]:tags.filter(x=>x!==tag);validateMetadata({tags:next});
 if(next.length)t.tags=next;else delete t.tags;
});
// Undo puts the workspace back as it was before the bulk edit, keeping the format requirements the edit added
// (a workspace's requirements never go back). The caller first checks that nothing has changed since.
export function bulkRestore(before:Workspace,after:Workspace):Workspace{
 const w=structuredClone(before);
 if(after.version===2){w.version=2;w.requiredFeatures=[...new Set([...(before.requiredFeatures??[]),...(after.requiredFeatures??[])])].sort() as Workspace['requiredFeatures'];}
 return w;
}
