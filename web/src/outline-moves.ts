import{type Task,type Workspace,upgradeWorkspaceEdit,validate}from'./model';
import{trackNativeTaskTransaction}from'./native-capacity';
type OutlineMove={workspaceId:string;taskId:string;graph:string};
export type OutlineDestination={kind:'parent';parent:string|null}|{kind:'before'|'after';sibling:string};
const graph=(w:Workspace):string=>JSON.stringify(w.tasks.map(t=>[t.id,t.parent]));
export function previewOutlineMove(w:Workspace,id:string):OutlineMove{
 if(!w.tasks.some(t=>t.id===id))throw Error('This task is unavailable.');
 return{workspaceId:w.id,taskId:id,graph:graph(w)};
}
export function outlineMoveParents(w:Workspace,id:string):Set<string>{
 const children=new Map<string|null,string[]>();
 for(const t of w.tasks){const group=children.get(t.parent)??[];group.push(t.id);children.set(t.parent,group);}
 const excluded=new Set<string>(),stack=[id];
 while(stack.length){const next=stack.pop()!;if(excluded.has(next))continue;excluded.add(next);for(const child of children.get(next)??[])stack.push(child);}
 return new Set(w.tasks.filter(t=>!excluded.has(t.id)).map(t=>t.id));
}
// The tasks with this one moved, or null when it is there already. bulk-edit.ts makes several of these one edit.
export function movedTasks(w:Workspace,id:string,to:OutlineDestination):Task[]|null{
 const task=w.tasks.find(t=>t.id===id);
 if(!task)throw Error('This task is unavailable.');
 const sibling=to.kind==='parent'?undefined:w.tasks.find(t=>t.id===to.sibling);
 if(to.kind!=='parent'&&!sibling)throw Error('The destination changed. Review the move again.');
 if(sibling?.id===task.id)return null;
 const parent=to.kind==='parent'?to.parent:sibling!.parent;
 if(parent!==null&&!outlineMoveParents(w,task.id).has(parent))throw Error('Choose a parent outside this task and its descendants.');
 const siblings=w.tasks.filter(t=>t.parent===parent&&t.id!==task.id);
 const position=to.kind==='parent'?siblings.length:siblings.findIndex(t=>t.id===sibling!.id)+(to.kind==='after'?1:0);
 const before=siblings[position]?.id;
 const tasks=w.tasks.filter(t=>t.id!==task.id),moved={...task,parent};
 // Array order is the web's current sibling order; native fractional ranks stay in source.
 const insertion=before?tasks.findIndex(t=>t.id===before):siblings.length?tasks.findIndex(t=>t.id===siblings.at(-1)!.id)+1:tasks.length;
 tasks.splice(insertion,0,moved);
 if(parent===task.parent&&tasks.every((t,i)=>t.id===w.tasks[i].id))return null;
 return tasks;
}
export function applyOutlineMove(input:Workspace,preview:OutlineMove,to:OutlineDestination):Workspace|null{
 if(input.id!==preview.workspaceId||graph(input)!==preview.graph)throw Error('The outline changed. Review the move again.');
 const w=validate(input),tasks=movedTasks(w,preview.taskId,to);
 if(!tasks)return null;
 const after={...w,tasks};
 trackNativeTaskTransaction(input,after,preview.taskId,'move');return validate(after);
}
export function moveSince(seen:Workspace,now:Workspace,id:string,to:OutlineDestination,own:(id:string)=>string|null|undefined=()=>undefined):Workspace|null{
 const parent=(w:Workspace,id:string)=>w.tasks.find(t=>t.id===id)?.parent,moved=(id:string)=>![parent(seen,id),own(id)].includes(parent(now,id));
 const place=to.kind==='parent'?to.parent:to.sibling;
 if(place!==null&&parent(now,place)===undefined)throw Error('The task you chose is no longer here, so nothing was moved.');
 if(moved(id))throw Error('This task was moved somewhere else meanwhile, so it was left there.');
 if(to.kind!=='parent'&&moved(to.sibling))throw Error('The task you put it beside was moved meanwhile, so nothing was moved.');
 return applyOutlineMove(now,previewOutlineMove(now,id),to);
}
export function applyOutlinePriority(input:Workspace,id:string,priority:1|2|3|null|string):Workspace|null{
 const task=input.tasks.find(t=>t.id===id);if(!task)throw Error('This task is unavailable.');
 const value=priority??1000000;if(task.priority===value)return null;
 const w=structuredClone(input);w.tasks.find(t=>t.id===id)!.priority=value;
 if(priority===null)w.priorityPolicy='native-numeric-v1';
 trackNativeTaskTransaction(input,w,id,'priority');return upgradeWorkspaceEdit(input,w);
}
// A drop in the rank view: each changed own number (rankDrop) as one edit.
export function applyRankDrop(input:Workspace,changes:ReadonlyMap<string,string>):Workspace|null{
 if(!changes.size)return null;
 const w=structuredClone(input);
 for(const [id,priority] of changes){const t=w.tasks.find(t=>t.id===id);if(!t)throw Error('This task is unavailable.');t.priority=priority;trackNativeTaskTransaction(input,w,id,'priority');}
 return upgradeWorkspaceEdit(input,w);
}
