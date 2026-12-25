import{agentOf,personaName,taskAssignee}from'./agent-exchange';
import{planningMinutes}from'./blockers';
import type{Task,Workspace}from'./model';
export const UNKNOWN_MINUTES=15;
const closed=(t:Task):boolean=>t.state==='done'||t.state==='dropped';
export const chainMinutes=(t:Task):number=>t.completable===false?0:planningMinutes(t)||UNKNOWN_MINUTES;
// after: minutes on the longest chain that can only start once the task is done; next: the tasks directly after it.
export type Chains={after:ReadonlyMap<string,number>;next:ReadonlyMap<string,readonly Task[]>};
export function chains(w:Pick<Workspace,'tasks'>,ids:ReadonlySet<string>):Chains{
  const open=w.tasks.filter(t=>ids.has(t.id)&&!closed(t)),byId=new Map(open.map(t=>[t.id,t])),next=new Map<string,Task[]>(open.map(t=>[t.id,[]])),after=new Map<string,number>();
  for(const t of open){
    const parent=t.parent===null?undefined:byId.get(t.parent);if(parent)next.get(t.id)!.push(parent);
    for(const id of new Set(t.dependencies))next.get(id)?.push(t);
  }
  // Depth first: a task is settled once everything after it is; one met again while still on the way is a loop, and is cut there.
  const at=new Map<string,number>();
  for(const root of open){
    const way=at.has(root.id)?[]:[root];
    while(way.length){
      const t=way[way.length-1],i=at.get(t.id)??0,to=next.get(t.id)![i];
      if(to){at.set(t.id,i+1);if(!at.has(to.id))way.push(to);continue;}
      way.pop();at.set(t.id,i);
      after.set(t.id,next.get(t.id)!.reduce((a,n)=>Math.max(a,after.has(n.id)?after.get(n.id)!+chainMinutes(n):0),0));
    }
  }
  return{after,next};
}
// What waits on a task, each once: the agents' work, whose it is, and the rest, leaving out the goal and parents, whose own part only closes them.
export type Unblocks={agent:number;who:string;other:number};
export function unblocks({next}:Chains,w:Pick<Workspace,'tasks'>,id:string):Unblocks{
  const seen=new Set([id]),queue=[id],parents=new Set(w.tasks.flatMap(t=>closed(t)||t.parent===null?[]:[t.parent])),who=new Set<string>();let agent=0,other=0;
  for(let i=0;i<queue.length;i++)for(const t of next.get(queue[i])??[]){
    if(seen.has(t.id))continue;seen.add(t.id);queue.push(t.id);
    const persona=agentOf(taskAssignee(t));
    if(persona!==null){agent+=chainMinutes(t);who.add(personaName(persona));}
    else if(next.get(t.id)!.length&&!parents.has(t.id))other+=chainMinutes(t);
  }
  return{agent,who:who.size===1?`${[...who][0]}’s`:'agents’',other};
}
// The focus as an agent is told of it: the tasks of `visible` given to an agent, longest remaining chain first, then the longest estimate.
export function focusOrder(w:Pick<Workspace,'tasks'>,ids:ReadonlySet<string>,visible:ReadonlySet<string>):{task:string;minutes:number}[]{
  const{after}=chains(w,ids);
  return w.tasks.filter(t=>after.has(t.id)&&visible.has(t.id)&&agentOf(taskAssignee(t))!==null).map(t=>({task:t.id,own:chainMinutes(t),minutes:after.get(t.id)!+chainMinutes(t)})).sort((a,b)=>b.minutes-a.minutes||b.own-a.own).map(({task,minutes})=>({task,minutes}));
}
