import{declareFeatures,timestamp,type Task,type Workspace}from'./model';
export type Focus={taskId:string;startedAt:number;until?:number;queue?:string[];breakIn?:string[];also?:string[]};
export function validateFocus(w:Pick<Workspace,'focus'>):void{
 const f:unknown=w.focus;
 if(f===undefined)return;
 const o=f as Record<string,unknown>,keys=f&&typeof f==='object'?Object.keys(o):[];
 if(!keys.length||keys.some(k=>!['taskId','startedAt','until','queue','breakIn','also'].includes(k))||typeof o.taskId!=='string'||!o.taskId||!timestamp(o.startedAt)||o.until!==undefined&&!timestamp(o.until)
  ||Array.isArray(o.also)&&o.also.includes(o.taskId)
  ||[o.queue,o.breakIn,o.also].some(l=>l!==undefined&&(!Array.isArray(l)||!l.length||new Set(l).size!==l.length||l.some(id=>typeof id!=='string'||!id))))throw new Error('Invalid focus. Nothing has been replaced.');
}
const closed=(t:Task):boolean=>t.state==='done'||t.state==='dropped';
export const focusRoots=(f:Focus|undefined):string[]=>f?[f.taskId,...f.also??[]]:[];
// The first of them still open, which names the focus.
const focusTasks=(w:Pick<Workspace,'tasks'|'focus'>):Task[]=>focusRoots(w.focus).flatMap(id=>{const t=w.tasks.find(x=>x.id===id);return t&&!closed(t)?[t]:[];});
// The task and everything under it.
export function branchIds(tasks:readonly Task[],root:string):Set<string>{
 const ids=new Set([root]);
 for(let grew=true;grew;){grew=false;for(const t of tasks)if(t.parent!==null&&ids.has(t.parent)&&!ids.has(t.id)){ids.add(t.id);grew=true;}}
 return ids;
}
// The branch and every open task it needs first, through their own needs, each with its steps: a need that is a parent is done through them.
export function branchWithNeeds(tasks:readonly Task[],root:string):Set<string>{
 const byId=new Map(tasks.map(t=>[t.id,t])),ids=branchIds(tasks,root),todo=[...ids];
 for(let id=todo.pop();id!==undefined;id=todo.pop()){
  const t=byId.get(id);if(!t||closed(t))continue;
  for(const need of t.dependencies){const n=byId.get(need);if(n&&!closed(n)&&!ids.has(need))for(const x of branchIds(tasks,need))if(!ids.has(x)){ids.add(x);todo.push(x);}}
 }
 return ids;
}
export function needsFirst(tasks:readonly Task[]):Task[]{
 const byId=new Map(tasks.map(t=>[t.id,t])),up=(t:Task)=>t.parent!==null&&byId.has(t.parent)?t.parent:null,children=new Map<string|null,Task[]>();
 for(const t of tasks){const group=children.get(up(t))??[];group.push(t);children.set(up(t),group);}
 const branch=(t:Task):Task[]=>[t,...(children.get(t.id)??[]).flatMap(branch)];
 const under=(id:string,parent:string|null):string|undefined=>{for(let t=byId.get(id);t;t=up(t)===null?undefined:byId.get(up(t)!))if(up(t)===parent)return t.id;return undefined;};
 const out:Task[]=[];
 const place=(parent:string|null):void=>{
  const group=children.get(parent)??[],placed=new Set<string>();
  const needs=(s:Task):Task[]=>{const ids=new Set(branch(s).filter(x=>!closed(x)).flatMap(x=>x.dependencies.filter(id=>{const n=byId.get(id);return!!n&&!closed(n);}).flatMap(id=>under(id,parent)??[])));return group.filter(t=>t!==s&&ids.has(t.id));};
  // Each task after what it needs, those in the order they must be done; a loop of needs is broken where it was entered.
  const put=(t:Task):void=>{if(placed.has(t.id))return;placed.add(t.id);for(const n of needs(t))put(n);out.push(t);place(t.id);};
  for(const t of group)put(t);
 };
 place(null);
 return out;
}
export function leftToOthers(tasks:readonly Task[],away:(t:Task)=>boolean):Set<string>{
 const byId=new Map(tasks.map(t=>[t.id,t])),out=new Set(tasks.filter(t=>!closed(t)&&away(t)).map(t=>t.id));
 for(const t of tasks)if(!closed(t)&&!out.has(t.id)){const seen=new Set<string>();for(let up=t.parent;up!==null&&!seen.has(up);up=byId.get(up)?.parent??null){seen.add(up);out.delete(up);}}
 return out;
}
type FocusScope={task:Task;tasks:readonly Task[];ids:ReadonlySet<string>;first:ReadonlySet<string>;until?:number;queue?:number;urgent?:number};
// What Next is limited to at `now`; null with no focus, or one whose time has come or whose tasks are all closed or gone (the
// device that sees it end it, see endFocus).
export function focusScope(w:Pick<Workspace,'tasks'|'focus'>,now:number):FocusScope|null{
 const f=w.focus,tasks=focusTasks(w),task=tasks[0];
 if(!f||!task||f.until!==undefined&&now>=f.until)return null;
 const open=(id:string)=>{const t=w.tasks.find(x=>x.id===id);return!!t&&!closed(t);},end=f.until!==undefined?{until:f.until}:{};
 const queued=(f.queue??[]).filter(open),branch=new Set(tasks.flatMap(t=>[...branchIds(w.tasks,t.id)])),marked=(f.breakIn??[]).filter(open);
 // The tasks chosen to do first lead Next but never block it: one that cannot be done here or now leaves Next to go on inside the focus.
 // A parent chosen brings its steps, which are what Next offers of it.
 const first=new Set([...marked,...queued].flatMap(id=>[...branchIds(w.tasks,id)])),outside=marked.filter(id=>!branch.has(id)&&!queued.includes(id)).length;
 return{task,tasks,ids:new Set([...tasks.flatMap(t=>[...branchWithNeeds(w.tasks,t.id)]),...first]),first,...queued.length?{queue:queued.length}:{},...outside?{urgent:outside}:{},...end};
}
// taskIds: one task, or several in the order chosen.
export function startFocus(w:Workspace,taskIds:string|readonly string[],now:number,until?:number,queue:readonly string[]=[]):void{
 const marked=w.focus?.breakIn,[taskId,...also]=[...new Set(typeof taskIds==='string'?[taskIds]:taskIds)];
 if(taskId===undefined)throw Error('Choose a task to focus on.');
 w.focus={taskId,startedAt:now,...until!==undefined?{until}:{},...queue.length?{queue:[...queue]}:{},...marked?{breakIn:marked}:{},...also.length?{also}:{}};declareFeatures(w);
}
// The focus without the tasks in `gone` (deleted, or dropped by a merge): the next chosen one leads; none left, no focus.
export function withoutFocusTasks(f:Focus|undefined,gone:(id:string)=>boolean):Focus|undefined{
 if(!f)return f;const roots=focusRoots(f);if(!roots.some(gone))return f;
 const[taskId,...also]=roots.filter(id=>!gone(id));if(taskId===undefined)return undefined;
 const out:Focus={...f,taskId};if(also.length)out.also=also;else delete out.also;return out;
}
// "!" on a task while a focus is on makes it break in, or takes that back; false when there is no focus or nothing changes.
export function markBreakIn(w:Workspace,taskId:string,on:boolean):boolean{
 const f=w.focus;if(!f||(f.breakIn??[]).includes(taskId)===on)return false;
 const open=new Set(w.tasks.filter(t=>t.state==='open'||t.state==='blocked').map(t=>t.id)),list=[...(f.breakIn??[]).filter(id=>id!==taskId&&open.has(id)),...on?[taskId]:[]];
 if(list.length)f.breakIn=list;else delete f.breakIn;
 return true;
}
export function endFocus(w:Workspace):boolean{if(w.focus===undefined)return false;delete w.focus;return true;}
// Two devices' focus after both changed it: one over none; else the later start; else the shorter queue, as it only shrinks; the "!" marks of both stay.
export function settleFocus(l:Focus|undefined,r:Focus|undefined):Focus|undefined{
 if(!l||!r)return l??r;
 if(l.startedAt!==r.startedAt)return l.startedAt>r.startedAt?l:r;
 const n=(f:Focus)=>f.queue?.length??0;
 const win=n(l)!==n(r)?n(l)<n(r)?l:r:JSON.stringify(l)>JSON.stringify(r)?l:r,marks=[...new Set([...l.breakIn??[],...r.breakIn??[]])];
 return marks.length?{...win,breakIn:marks}:win;
}
