import{declareFeatures,type Task,type Workspace}from'./model';
import{searchFold,searchNeedle}from'./search-occurrences';
type Tasks=Pick<Workspace,'tasks'>;
// The nearest choice at or above a task: whose it is, and what it says.
function choice(byId:ReadonlyMap<string,Task>,id:string|null):Task|null{
 const seen=new Set<string>();
 for(let t=id===null?undefined:byId.get(id);t&&!seen.has(t.id);t=t.parent===null?undefined:byId.get(t.parent)){seen.add(t.id);if(t.trackTime)return t;}
 return null;
}
const index=(w:Tasks)=>new Map(w.tasks.map(t=>[t.id,t]));
// The task that switched tracking off for this one, and since when; null where time is tracked.
export function timeOff(w:Tasks,taskId:string):{by:string;since:number}|null{
 if(!w.tasks.some(t=>t.trackTime))return null;
 const t=choice(index(w),taskId);return t&&!t.trackTime!.on?{by:t.id,since:t.trackTime!.at}:null;
}
// The same for every task that is off, in one pass over the tree: a list of thousands asks once.
export function everyTimeOff(w:Tasks):ReadonlyMap<string,{by:string;since:number}>{
 const out=new Map<string,{by:string;since:number}>();if(!w.tasks.some(t=>t.trackTime))return out;
 const byId=index(w),by=new Map<string,Task|null>();
 for(const task of w.tasks){
  const up:string[]=[];let t:Task|undefined=task,found:Task|null=null;
  for(;t;t=t.parent===null?undefined:byId.get(t.parent)){if(by.has(t.id)){found=by.get(t.id)!;break;}up.push(t.id);if(t.trackTime){found=t;break;}}
  for(const id of up){by.set(id,found);if(found&&!found.trackTime!.on)out.set(id,{by:found.id,since:found.trackTime!.at});}
 }
 return out;
}
// Tracks a branch, or not, from now on. Where that is what it takes from above anyway its own choice goes; those further down stay.
export function setTracking(w:Workspace,taskId:string,on:boolean,at:number):void{
 const byId=index(w),t=byId.get(taskId);if(!t||(choice(byId,taskId)?.trackTime!.on??true)===on)return;
 if((choice(byId,t.parent)?.trackTime!.on??true)===on)delete t.trackTime;else{t.trackTime={on,at};declareFeatures(w);}
}
// Two devices' choices for one task: the later stands, off where both were made at once. One removed on one device and made again on
// the other stands too.
export function laterTracking(l:unknown,r:unknown):unknown{
 const a=l as Task['trackTime'],b=r as Task['trackTime'];if(!a||!b)return a??b;
 return a.at!==b.at?a.at>b.at?a:b:a.on?b:a;
}
// A line of the list in Settings: on, whether time is tracked there; own, whether the choice is its own; from, else, the task it takes it from.
export type Branch={task:Task;depth:number;path:()=>string;on:boolean;own:boolean;from:Task|null;steps:boolean;open:boolean};
export const named=(t:Task):string=>t.title.replace(/\s+/g,' ').trim()||'Untitled task';
export function branches(w:Tasks,query:string,expanded:ReadonlySet<string>):{chosen:Branch[];found:Branch[]}{
 const byId=index(w),children=new Map<string|null,Task[]>(),needle=searchNeedle(query),chosen:Branch[]=[],found:Branch[]=[];
 for(const t of w.tasks){const g=children.get(t.parent);if(g)g.push(t);else children.set(t.parent,[t]);}
 // Down the tree in its own order, each task with the choice it comes under and how many choices it is inside.
 const stack=(children.get(null)??[]).map(task=>({task,depth:0,inside:0,from:null as Task|null,shown:true})).reverse();
 while(stack.length){
  const{task,depth,inside,from,shown}=stack.pop()!,own=!!task.trackTime,by=own?task:from,steps=children.get(task.id)??[],open=expanded.has(task.id);
  const row=(depth:number):Branch=>({task,depth,path:()=>pathOf(byId,task),on:by?.trackTime!.on??true,own,from:own?null:from,steps:steps.length>0,open});
  if(own)chosen.push(row(inside));
  if(needle?searchFold(task.title).includes(needle):shown)found.push(row(needle?0:depth));
  for(let i=steps.length-1;i>=0;i--)stack.push({task:steps[i],depth:depth+1,inside:inside+(own?1:0),from:by,shown:shown&&open});
 }
 return{chosen,found};
}
// The tasks above one, from the top, for telling two of the same name apart.
function pathOf(byId:ReadonlyMap<string,Task>,task:Task):string{
 const up:string[]=[],seen=new Set([task.id]);
 for(let t=task.parent===null?undefined:byId.get(task.parent);t&&!seen.has(t.id);t=t.parent===null?undefined:byId.get(t.parent)){seen.add(t.id);up.push(named(t));}
 return up.reverse().join(' › ');
}
