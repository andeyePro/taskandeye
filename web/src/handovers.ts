import{agentOf,personaName,taskAssignee}from'./agent-exchange';
import{underWay}from'./message-runs';
import type{Task,Workspace}from'./model';
export type Handed={to:string;at:number;notes?:true;with?:string};
export function stampHandovers(before:Workspace,after:Workspace,at:number):void{
 const was=new Map(before.tasks.map(t=>[t.id,t])),given=new Map<string,Task>();
 for(const t of after.tasks){
  const old=was.get(t.id),to=agentOf(taskAssignee(t));
  // What a merged task brings with it is not given again (task-merge.ts carries its handover).
  if(!old||!to||agentOf(taskAssignee(old))===to||JSON.stringify(old.mergedFrom)!==JSON.stringify(t.mergedFrom))continue;
  t.handed={to,at};given.set(t.id,t);
 }
 for(const t of given.values()){let top=t;for(const seen=new Set([t.id]);;){const up=top.parent===null?undefined:given.get(top.parent);if(!up||seen.has(up.id)||up.handed!.to!==t.handed!.to)break;seen.add(up.id);top=up;}if(top!==t)t.handed!.with=top.id;}
}
// One press's handover: `task` is the topmost of the tasks it gave, and the steps given with it are in `tasks`, `task` first.
type Handover={task:string;tasks:string[];agent:string;at:number;notes?:true};
type Post={taskId:string;author:string;createdAt:number;text:string;withdrawnAt?:number|undefined};
// The handovers no agent has answered yet, among `tasks`: any words of the agent's on one of its tasks since answer it, but for words that only say
// it is on it. Taken back, given to another, closed or archived, a task is not among them.
export function openHandovers(tasks:readonly Task[],posts:readonly Post[]):Handover[]{
 const live=new Map(tasks.filter(t=>t.handed&&(t.state==='open'||t.state==='blocked')&&t.archivedAt===undefined&&agentOf(taskAssignee(t))===t.handed.to).map(t=>[t.id,t]));
 if(!live.size)return [];
 const top=(t:Task):Task=>{for(const seen=new Set([t.id]);;){const up=t.parent===null?undefined:live.get(t.parent);if(!up||seen.has(up.id)||up.handed!.to!==t.handed!.to||up.handed!.at!==t.handed!.at)return t;seen.add(up.id);t=up;}};
 const groups=new Map<string,Handover>(),of=new Map<string,Set<Handover>>(),answers=(id:string,g:Handover)=>{const s=of.get(id);if(s)s.add(g);else of.set(id,new Set([g]));};
 for(const t of live.values()){
  const root=top(t),{to,at}=t.handed!,g=groups.get(root.id)??{task:root.id,tasks:[root.id],agent:to,at};
  if(t!==root)g.tasks.push(t.id);
  if(t.handed!.notes)g.notes=true;
  groups.set(root.id,g);answers(t.id,g);if(t.handed!.with)answers(t.handed!.with,g);
 }
 for(const p of posts)for(const g of of.get(p.taskId)??[]){if(p.createdAt>g.at&&p.withdrawnAt===undefined&&(p.author==='agent:'+g.agent||p.author===personaName(g.agent))&&!underWay(p.text))groups.delete(g.task);}
 return [...groups.values()].sort((a,b)=>a.at-b.at);
}
