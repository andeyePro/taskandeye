import{resolveTaskDates}from'./basic-dates';
import{planDuration}from'./estimate-duration';
import{descendantCounts,type CapabilityCore}from'./capabilities';
import type{Task,Workspace}from'./model';
import{isMeeting}from'./meetings';
import{nextFor}from'./repeats';
const closed=(t:Task):boolean=>t.state==='done'||t.state==='dropped';
export const planningMinutes=(t:Task):number=>t.estimateDuration===undefined||planDuration(t.estimateDuration).estimated?t.estimate:0;
export function openBlockers(w:Workspace,t:Task,byId:ReadonlyMap<string,Task>=new Map(w.tasks.map(t=>[t.id,t]))):Task[]{
  return t.dependencies.length?[...new Set(t.dependencies)].flatMap(id=>{const b=byId.get(id);return b&&!closed(b)?[b]:[];}):[];
}
// The other way round: the open tasks t blocks, each listing it, while it is open itself.
export const blockedBy=(w:Workspace,t:Task):Task[]=>closed(t)?[]:w.tasks.filter(b=>!closed(b)&&b.dependencies.includes(t.id));
export function openStepsRefusal(core:CapabilityCore,w:Workspace,id:string):string{
  const open=descendantCounts(core,w).get(id)?.open??0,t=w.tasks.find(t=>t.id===id),title=t?.title;
  return open&&!(t&&isMeeting(t)&&nextFor(t.repeat,Date.now()))?`“${title}” still has ${open} open step${open===1?'':'s'}. Finish or abandon ${open===1?'it':'them'} first.`:'';
}
// True when one task sits above the other in the outline.
export function outlineRelated(w:Workspace,a:string,b:string):boolean{
  const parent=new Map(w.tasks.map(t=>[t.id,t.parent])),above=(from:string,target:string):boolean=>{const seen=new Set<string>();for(let p=parent.get(from)??null;p!==null&&!seen.has(p);p=parent.get(p)??null){if(p===target)return true;seen.add(p);}return false;};
  return above(a,b)||above(b,a);
}
export type Rise={by:bigint;from:number;waiter:number;blocker:number};
export function rises(w:Pick<Workspace,'tasks'>,own:(i:number)=>bigint,counts:(i:number)=>boolean,gives:(i:number)=>boolean):Map<number,Rise>{
  const n=w.tasks.length,found=new Map<number,Rise>(),index=new Map(w.tasks.map((t,i)=>[t.id,i])),ok=w.tasks.map((_,i)=>counts(i)),waiting=new Map<number,number[]>();
  const add=(to:Map<number,number[]>,key:number,i:number)=>{const list=to.get(key);if(list)list.push(i);else to.set(key,[i]);};
  w.tasks.forEach((t,i)=>{if(ok[i]&&t.dependencies.length)for(const id of new Set(t.dependencies)){const b=index.get(id);if(b!==undefined&&ok[b])add(waiting,b,i);}});
  if(!waiting.size)return found;
  const above=w.tasks.map(t=>t.parent===null?undefined:index.get(t.parent)),steps=new Map<number,number[]>(),enter=new Int32Array(n),leave=new Int32Array(n);
  above.forEach((p,i)=>{if(p!==undefined)add(steps,p,i);});
  // Where each task's branch begins and ends, in one walk, tells whether one task is above another.
  let clock=0;above.forEach((p,root)=>{if(p===undefined)for(const stack=[root];stack.length;){const i=stack.pop()!;if(i<0){leave[~i]=clock;continue;}enter[i]=++clock;stack.push(~i,...steps.get(i)??[]);}});
  const under=(a:number,b:number)=>enter[a]>=enter[b]&&leave[a]<=leave[b];
  for(const[b,list]of waiting){const apart=list.filter(d=>!under(b,d)&&!under(d,b));if(apart.length)waiting.set(b,apart);else waiting.delete(b);}
  // Only what is waited for, and the steps below it, takes anything: the walk goes there and into the branches that wait, and to no other task.
  const takes=new Uint8Array(n);for(const b of waiting.keys())for(const stack=[b];stack.length;){const i=stack.pop()!;if(!takes[i]&&ok[i]){takes[i]=1;stack.push(...steps.get(i)??[]);}}
  // Node i: what task i takes. Node n+i: the highest Priority in the branch of task i, with whose it is.
  const best=new Array<{by:bigint;from:number}|undefined>(n),state=new Uint8Array(2*n);
  const rests=(x:number):number[]=>x<n?[...(above[x]!==undefined&&takes[above[x]]?[above[x]]:[]),...(waiting.get(x)??[]).map(d=>n+d)]:[...(takes[x-n]&&gives(x-n)?[x-n]:[]),...(steps.get(x-n)??[]).filter(c=>ok[c]).map(c=>n+c)];
  const settle=(x:number)=>{
    if(x<n){
      let top=above[x]!==undefined&&ok[above[x]]&&state[above[x]]===2?found.get(above[x]):undefined;
      for(const d of waiting.get(x)??[]){const b=state[n+d]===2?best[d]:undefined;if(b&&(!top||b.by>top.by))top={...b,waiter:d,blocker:x};}
      if(top)found.set(x,top);return;
    }
    const i=x-n;let top=gives(i)?{by:own(i)+(found.get(i)?.by??0n),from:i}:undefined;
    for(const c of steps.get(i)??[]){const b=ok[c]&&state[n+c]===2?best[c]:undefined;if(b&&(!top||b.by>top.by))top=b;}
    best[i]=top;
  };
  for(let i=0;i<n;i++)if(takes[i])for(const stack=[i];stack.length;){
    const x=stack.pop()!;if(x<0){settle(~x);state[~x]=2;continue;}
    if(state[x])continue;state[x]=1;stack.push(~x);for(const y of rests(x))if(!state[y])stack.push(y);
  }
  return found;
}
// The task whose Priority is highest among this one and those above it, what each takes from the tasks that wait for it included (total): what a
// question asked there holds up. By index, for the tasks given.
export function heldUp(w:Pick<Workspace,'tasks'>,total:(i:number)=>bigint,of:Iterable<number>):Map<number,number>{
  const out=new Map<number,number>();let index:Map<string,number>|undefined;
  for(const i of of){
    index??=new Map(w.tasks.map((t,i)=>[t.id,i]));let most=i;const seen=new Set<number>();
    for(let j:number|undefined=i;j!==undefined&&!seen.has(j)&&!closed(w.tasks[j]);j=w.tasks[j].parent===null?undefined:index.get(w.tasks[j].parent!)){seen.add(j);if(total(j)>total(most))most=j;}
    out.set(i,most);
  }
  return out;
}
export type NeededBy={at:number;for:Task};
export function neededBy(w:Workspace,minutes:(t:Task)=>number=planningMinutes):Map<string,NeededBy>{
  const open=w.tasks.filter(t=>!closed(t)),ids=new Set(open.map(t=>t.id)),out=new Map<string,string[]>(open.map(t=>[t.id,[]])),indegree=new Map<string,number>(open.map(t=>[t.id,0]));
  const edge=(from:string,to:string)=>{out.get(from)!.push(to);indegree.set(to,indegree.get(to)!+1);};
  for(const t of open){
    if(t.parent!==null&&ids.has(t.parent))edge(t.parent,t.id);
    for(const id of new Set(t.dependencies))if(ids.has(id)&&id!==t.id)edge(t.id,id);
  }
  const finish=new Map<string,NeededBy>();
  for(const t of open){const{kind,value}=resolveTaskDates(t);if(kind==='hardDeadline'&&value!==null)finish.set(t.id,{at:value,for:t});}
  const byId=new Map(open.map(t=>[t.id,t])),queue=open.filter(t=>indegree.get(t.id)===0).map(t=>t.id);
  for(let i=0;i<queue.length;i++){
    const id=queue[i],f=finish.get(id),start=f?Math.max(0,f.at-minutes(byId.get(id)!)*60000):0;
    for(const next of out.get(id)!){
      if(f){const current=finish.get(next);if(!current||start<current.at)finish.set(next,{at:start,for:f.for});}
      const left=indegree.get(next)!-1;indegree.set(next,left);if(left===0)queue.push(next);
    }
  }
  for(const[id,f]of finish)if(f.for.id===id)finish.delete(id);
  return finish;
}
// Plain list for a sentence: "A", "A and B", "A, B and C".
export const titleList=(tasks:readonly Task[]):string=>tasks.length<=1?tasks.map(t=>t.title).join(''):`${tasks.slice(0,-1).map(t=>t.title).join(', ')} and ${tasks[tasks.length-1].title}`;
