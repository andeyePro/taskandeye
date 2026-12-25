import type{Task,Workspace}from'./model';
export const ASK_AFTER_CHOICES=[0,30,60,90] as const;
export const DAILY_QUESTIONS=3;
export const STILL_DOING_KEY='taskandeye-still-doing-v1';
const DAY=86400000;
// Per workspace: each task's field hash and when this device first saw it, snoozes until a time, and
// the tasks asked about on one local day.
type StillDoingRecord={seen:Record<string,[string,number]>;snoozed:Record<string,number>;asked:{day:string;ids:string[]}};
export const emptyRecord=():StillDoingRecord=>({seen:{},snoozed:{},asked:{day:'',ids:[]}});
export const localDay=(now:number):string=>{const d=new Date(now);return`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;};
// FNV-1a over the task's JSON: enough to notice that a task's fields changed.
function fingerprint(t:Task):string{
  const text=JSON.stringify(t);let h=0x811c9dc5;
  for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}
  return h.toString(16);
}
// The workspace stamps no task edits, so this device notes when it first sees each task's current
// fields. A task it has never seen counts from now. Forgets tasks that are gone.
export function observe(w:Workspace,record:StillDoingRecord,now:number):StillDoingRecord{
  const seen:StillDoingRecord['seen']={};
  for(const t of w.tasks){const fp=fingerprint(t),before=record.seen[t.id];seen[t.id]=before&&before[0]===fp?before:[fp,now];}
  const live=new Set(w.tasks.map(t=>t.id)),snoozed=Object.fromEntries(Object.entries(record.snoozed).filter(([id,until])=>live.has(id)&&until>now));
  return{seen,snoozed,asked:record.asked.day===localDay(now)?record.asked:{day:localDay(now),ids:[]}};
}
export function ownTouches(w:Workspace,record:StillDoingRecord,now:number):Map<string,number>{
  const last=new Map<string,number>(),touch=(id:string,at:number|undefined)=>{if(at!==undefined&&Number.isFinite(at)&&at>(last.get(id)??-Infinity))last.set(id,at);};
  for(const t of w.tasks){touch(t.id,record.seen[t.id]?.[1]??now);if(t.completedAt)touch(t.id,Date.parse(t.completedAt));}
  for(const e of w.entries)touch(e.taskId,e.end);
  if(w.timer)touch(w.timer.taskId,now);
  for(const m of w.messages??[]){touch(m.taskId,m.createdAt);touch(m.taskId,m.withdrawnAt);for(const r of m.revisions??[])touch(m.taskId,r.createdAt);}
  for(const op of w.taskOperations??[])for(const c of op.changes)touch(c.taskId,op.at);
  for(const op of w.archiveOperations??[])touch(op.taskId,op.at);
  for(const r of w.parentReviews??[])touch(r.taskId,r.at);
  return last;
}
// The tasks to ask about, oldest touch first. A top-level task with steps is a context (Family, Work)
// and is never asked about itself; its children, and top-level tasks without steps, are the units.
// A unit is asked about once, and only when its whole subtree is untouched for the given days: a
// touched project is active, so its stale steps are not asked about. Finished, archived, held, snoozed
// and blocked units are skipped, as are units waiting on an unfinished prerequisite (that is asked instead).
export function untouchedTasks(w:Workspace,record:StillDoingRecord,days:number,now:number):Task[]{
  if(days<=0)return[];
  const own=ownTouches(w,record,now),children=new Map<string,Task[]>(),ids=new Set(w.tasks.map(t=>t.id));
  for(const t of w.tasks)if(t.parent!==null&&ids.has(t.parent)&&t.parent!==t.id){const list=children.get(t.parent);if(list)list.push(t);else children.set(t.parent,[t]);}
  // Latest touch anywhere in each subtree, computed iteratively (outlines can be deep).
  const subtree=new Map<string,number>(),order:Task[]=[],stack=w.tasks.filter(t=>t.parent===null||!ids.has(t.parent)),visited=new Set<string>();
  while(stack.length){const t=stack.pop()!;if(visited.has(t.id))continue;visited.add(t.id);order.push(t);stack.push(...children.get(t.id)??[]);}
  for(const t of order.reverse()){let latest=own.get(t.id)??now;for(const c of children.get(t.id)??[])latest=Math.max(latest,subtree.get(c.id)??now);subtree.set(t.id,latest);}
  const unfinished=new Set(w.tasks.filter(t=>t.state!=='done'&&t.state!=='dropped').map(t=>t.id));
  const cutoff=now-days*DAY,found:Task[]=[],skip=(t:Task)=>!unfinished.has(t.id)||t.state==='blocked'||t.archivedAt!==undefined||t.holdUntil>now||(record.snoozed[t.id]??0)>now||t.dependencies.some(id=>unfinished.has(id));
  const walk=order.filter(t=>t.parent===null||!ids.has(t.parent));
  while(walk.length){
    const t=walk.pop()!,steps=children.get(t.id)??[];if(skip(t))continue;
    if(t.parent===null&&steps.length>0)walk.push(...steps);else if(subtree.get(t.id)!<=cutoff)found.push(t);
  }
  return found.sort((a,b)=>subtree.get(a.id)!-subtree.get(b.id)!);
}
// The one task to ask about now, or null: none left, or three asked today already. Each task once a day.
export function nextQuestion(w:Workspace,record:StillDoingRecord,days:number,now:number):Task|null{
  const asked=record.asked.day===localDay(now)?record.asked.ids:[];
  if(asked.length>=DAILY_QUESTIONS)return null;
  return untouchedTasks(w,record,days,now).find(t=>!asked.includes(t.id))??null;
}
export function markAsked(record:StillDoingRecord,taskId:string,now:number):StillDoingRecord{
  const day=localDay(now),ids=record.asked.day===day?record.asked.ids:[];
  return{...record,asked:{day,ids:ids.includes(taskId)?ids:[...ids,taskId]}};
}
// "Yes, keep it": no question about this task for the given days.
export function snooze(record:StillDoingRecord,taskId:string,days:number,now:number):StillDoingRecord{
  return{...record,snoozed:{...record.snoozed,[taskId]:now+days*DAY}};
}
type StorageAccess=()=>Pick<Storage,'getItem'|'setItem'>;
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function valid(v:unknown):StillDoingRecord{
  if(!isRecord(v)||!isRecord(v.seen)||!isRecord(v.snoozed)||!isRecord(v.asked)||typeof v.asked.day!=='string'||!Array.isArray(v.asked.ids))return emptyRecord();
  const seen=Object.fromEntries(Object.entries(v.seen).filter(([,s])=>Array.isArray(s)&&typeof s[0]==='string'&&typeof s[1]==='number')) as StillDoingRecord['seen'];
  const snoozed=Object.fromEntries(Object.entries(v.snoozed).filter(([,n])=>typeof n==='number')) as StillDoingRecord['snoozed'];
  return{seen,snoozed,asked:{day:v.asked.day,ids:v.asked.ids.filter((id):id is string=>typeof id==='string')}};
}
export function loadRecord(workspaceId:string,storage:StorageAccess=()=>localStorage):StillDoingRecord{
  try{const raw=storage().getItem(STILL_DOING_KEY);if(raw!==null){const all=JSON.parse(raw);if(isRecord(all))return valid(all[workspaceId]);}}
  catch{/* A blocked store or an unreadable value starts afresh. */}
  return emptyRecord();
}
export function saveRecord(workspaceId:string,record:StillDoingRecord,storage:StorageAccess=()=>localStorage):void{
  try{const raw=storage().getItem(STILL_DOING_KEY),all=raw===null?{}:JSON.parse(raw);storage().setItem(STILL_DOING_KEY,JSON.stringify({...(isRecord(all)?all:{}),[workspaceId]:record}));}
  catch{/* Without storage the questions simply start afresh next time. */}
}
