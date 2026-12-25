import{trackNativeTaskTransaction}from'./native-capacity';
import {validate,type Workspace} from './model';
import {forestPlan,type ForestCore} from './forest-plan';
export type TreeCore=ForestCore & {plan_lifecycle(p:number,n:number,target:number,mode:number,out:number):number;plan_parents(p:number,n:number,target:number,out:number):number};
type MovePreview={workspaceId:string;taskId:string;expectedParent:string|null;expectedGraph:string};
const graph=(w:Workspace):string=>JSON.stringify(w.tasks.map(t=>[t.id,t.parent]));
export function movePreview(w:Workspace,id:string):MovePreview {
  const task=w.tasks.find(t=>t.id===id);if(!task)throw new Error('This task is unavailable.');
  return {workspaceId:w.id,taskId:id,expectedParent:task.parent,expectedGraph:graph(w)};
}
export function parentChoices(core:TreeCore,w:Workspace,id:string):number[]{return forestPlan(core,w,id,(p,n,target,out)=>w.tasks.some(t=>t.state==='dropped')?core.plan_lifecycle(p,n,target,4,out):core.plan_parents(p,n,target,out));}
export function moveTask(core:TreeCore,input:Workspace,preview:MovePreview,parent:string|null,reviewParent=false):Workspace|null {
  if(input.id!==preview.workspaceId || graph(input)!==preview.expectedGraph)throw new Error('The task outline changed. Review the move again.');
  const w=validate(input),task=w.tasks.find(t=>t.id===preview.taskId);
  if(!task || task.parent!==preview.expectedParent)throw new Error('The task moved since it was shown. Review the move again.');
  if(parent===task.parent)return null;
  const allowed=parentChoices(core,w,task.id);
  if(parent!==null && !allowed.some(i=>w.tasks[i].id===parent))throw new Error('Choose a parent outside this task and its descendants.');
  const previousParent=task.parent;task.parent=parent;
  if(reviewParent&&previousParent!==null&&!w.parentReviewQueue?.includes(previousParent))w.parentReviewQueue=[...(w.parentReviewQueue??[]),previousParent];
  trackNativeTaskTransaction(input,w,task.id,'move');return validate(w);
}
