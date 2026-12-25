import{agentOf,deferredAsk,taskAssignee}from'./agent-exchange';
import{planningMinutes}from'./blockers';
import type{Task,Workspace}from'./model';
export type Unblock={task:Task;kind:'question'|'review';work:number;weight:number};
const open=(t:Task):boolean=>(t.state==='open'||t.state==='blocked')&&t.archivedAt===undefined;
// The priority a task carries, its own or the nearest above it that has one, as a number; 1 where none does. Priority 0 and
// the native "none" word are no priority.
function priorityOf(byId:ReadonlyMap<string,Task>,t:Task):number{
 for(let at:Task|undefined=t,steps=0;at&&steps<=byId.size;at=at.parent===null?undefined:byId.get(at.parent),steps++){
  const n=Number(at.priority);
  if(Number.isFinite(n)&&n>0&&n<1000000)return n;
 }
 return 1;
}
export function unblockItems(w:Pick<Workspace,'tasks'>,review:Iterable<string>=[]):Unblock[]{
 const byId=new Map(w.tasks.map(t=>[t.id,t])),children=new Map<string,Task[]>(),waiting=new Map<string,'question'|'review'>();
 for(const t of w.tasks)if(t.parent!==null){const l=children.get(t.parent);if(l)l.push(t);else children.set(t.parent,[t]);}
 for(const id of review){const t=byId.get(id);if(t&&open(t))waiting.set(id,'review');}
 for(const t of w.tasks)if(t.agentAsk!==undefined&&open(t)&&!deferredAsk(t))waiting.set(t.id,'question');
 const agentWork=(root:Task):number=>{
  let sum=0;const seen=new Set([root.id]);
  for(const queue=[...children.get(root.id)??[]];queue.length;){
   const t=queue.shift()!;if(seen.has(t.id))continue;seen.add(t.id);
   if(!open(t))continue;
   if(agentOf(taskAssignee(t))!==null)sum+=planningMinutes(t);
   queue.push(...children.get(t.id)??[]);
  }
  return sum;
 };
 const order=new Map(w.tasks.map((t,i)=>[t.id,i]));
 return[...waiting].map(([id,kind])=>{
  const task=byId.get(id)!,below=agentWork(task),work=Math.max(1,below||task.agentAsk?.remainingMinutes||planningMinutes(task));
  return{task,kind,work,weight:work*priorityOf(byId,task)};
 }).sort((a,b)=>b.weight-a.weight||order.get(a.task.id)!-order.get(b.task.id)!);
}
let reviewTasks:()=>Iterable<string>=()=>[];
export const setReviewTasks=(read:()=>Iterable<string>):void=>{reviewTasks=read;};
export const unblockWalk=(w:Pick<Workspace,'tasks'>):Unblock[]=>unblockItems(w,reviewTasks());
