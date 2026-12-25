import{declareFeatures,timestamp,type Task,type Workspace}from'./model';
import{noSlack,type Slack}from'./urgency';
export type Axis='body'|'mind';
export const AXES:readonly Axis[]=['body','mind'];
export const field=(axis:Axis):'bodyEnergy'|'mindEnergy'=>axis==='body'?'bodyEnergy':'mindEnergy';
// level: the person's level when `at`; it goes up by one every riseMs after that (not before at, which a "goes up in" may set ahead).
// cap: one less than the last refused task needs, the most finishing raises it to on an older build; its presence says the level comes
// from refusals, not from the person setting it. refused: the tasks refused on this axis this session.
type EnergyAxis={level:number;at:number;cap?:number;refused:string[]};
// at: the last time any device used it. A session ends after breakMs without use; riseMs is how often a level goes up.
export type Energy={at:number;session:number;breakMs?:number;riseMs?:number;body?:EnergyAxis;mind?:EnergyAxis};
type EnergyKind='refuse'|'finish'|'level'|'session';
// A person's level absent: full. rating: the task's level after the change. cause: why a level changed.
export type EnergyLog={id:string;at:number;kind:EnergyKind;axis?:Axis;task?:string;rating?:number;level?:number;cause?:'set'|'time'|'finish'|'refuse'|'next'};
export const HOUR=3600000;
// A level this high is full: nothing is held back.
const FULL=10;
const DEFAULT_BREAK=6*HOUR,DEFAULT_RISE=2*HOUR;
// A use less than this after the last is not written, so a press on Next does not save the workspace each time.
export const TOUCH_MS=10*60000;
const LOG_LIMIT=5000;
const whole=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const strings=(l:unknown):l is string[]=>Array.isArray(l)&&l.every(x=>typeof x==='string'&&x!==''&&x.length<=200)&&new Set(l).size===l.length;
const KINDS=['refuse','finish','level','session'],CAUSES=['set','time','finish','refuse','next'];
export function validateEnergy(w:Pick<Workspace,'energy'|'energyLog'|'tasks'>):void{
 for(const t of w.tasks)for(const a of AXES)if(t[field(a)]!==undefined&&!whole(t[field(a)]))throw new Error('Invalid task energy level. Nothing has been replaced.');
 const e:unknown=w.energy;
 if(e!==undefined){
  const o=e as Record<string,unknown>,keys=e&&typeof e==='object'&&!Array.isArray(e)?Object.keys(o):[];
  if(!keys.length||keys.some(k=>!['at','session','breakMs','riseMs','body','mind'].includes(k))||!timestamp(o.at)||!timestamp(o.session)
   ||[o.breakMs,o.riseMs].some(x=>x!==undefined&&(!whole(x)||x<60000||x>31*24*HOUR)))throw new Error('Invalid energy. Nothing has been replaced.');
  for(const a of AXES){
   const x=o[a];if(x===undefined)continue;
   const p=x as Record<string,unknown>;
   if(!x||typeof x!=='object'||Object.keys(p).some(k=>!['level','at','cap','refused'].includes(k))||!whole(p.level)||!timestamp(p.at)||p.cap!==undefined&&!whole(p.cap)||!strings(p.refused))throw new Error('Invalid energy. Nothing has been replaced.');
  }
 }
 const log:unknown=w.energyLog;
 if(log===undefined)return;
 if(!Array.isArray(log)||log.length>4*LOG_LIMIT)throw new Error('Invalid energy log. Nothing has been replaced.');
 const ids=new Set<string>();
 for(const r of log){
  const o=r as Record<string,unknown>;
  if(!r||typeof r!=='object'||Object.keys(o).some(k=>!['id','at','kind','axis','task','rating','level','cause'].includes(k))||typeof o.id!=='string'||!o.id||ids.has(o.id)||!timestamp(o.at)||!KINDS.includes(o.kind as string)
   ||o.axis!==undefined&&!AXES.includes(o.axis as Axis)||o.task!==undefined&&typeof o.task!=='string'||o.rating!==undefined&&!whole(o.rating)||o.level!==undefined&&!whole(o.level)||o.cause!==undefined&&!CAUSES.includes(o.cause as string))throw new Error('Invalid energy log. Nothing has been replaced.');
  ids.add(o.id);
 }
}
export const rating=(t:Pick<Task,'bodyEnergy'|'mindEnergy'>,axis:Axis):number=>t[field(axis)]??0;
const closed=(t:Task):boolean=>t.state==='done'||t.state==='dropped';
export const breakMs=(e:Energy):number=>e.breakMs??DEFAULT_BREAK;
export const riseMs=(e:Energy):number=>e.riseMs??DEFAULT_RISE;
const sessionOver=(e:Energy,now:number):boolean=>now-e.at>=breakMs(e);
// How many rises are due: none before `at`.
const rises=(e:Energy,a:EnergyAxis,now:number):number=>Math.max(0,Math.floor((now-a.at)/riseMs(e)));
type Standing={level:number;cap?:number;refused:ReadonlySet<string>};
// The person's standing on one axis at `now`: the level with the rises time has given, and what was refused; null is full (a
// session that ended, no limit set, or risen back to 10).
export function standing(e:Energy|undefined,axis:Axis,now:number):Standing|null{
 const a=e?.[axis];if(!e||!a||sessionOver(e,now))return null;
 const level=a.level+rises(e,a,now);if(level>=FULL)return null;
 return{level,...a.cap!==undefined?{cap:a.cap}:{},refused:new Set(a.refused)};
}
function branches(w:Pick<Workspace,'tasks'>,refused:ReadonlySet<string>):Set<string>{
 const parent=new Map(w.tasks.map(t=>[t.id,t.parent])),count=new Map<string,number>();
 for(const id of refused){const p=parent.get(id);if(p)count.set(p,(count.get(p)??0)+1);}
 return new Set([...count].filter(([,n])=>n>=2).map(([p])=>p));
}
// The tasks Next leaves out now, and for which axis: ones that need more than the person's level, as every task just refused does, and
// in a branch where two tasks were refused, the unrated ones. A task's first reason is kept.
export function skipped(w:Pick<Workspace,'tasks'|'energy'>,now:number):Map<string,Axis>{
 const out=new Map<string,Axis>(),stands=AXES.map(a=>[a,standing(w.energy,a,now)] as const).filter((x):x is[Axis,Standing]=>x[1]!==null);
 if(!stands.length)return out;
 const byId=new Map(w.tasks.map(t=>[t.id,t]));
 for(const[axis,s]of stands){
  const flagged=branches(w,new Set([...s.refused].filter(id=>rating(byId.get(id)??{},axis)>s.level)));
  for(const t of w.tasks){
   if(out.has(t.id)||closed(t))continue;
   const r=rating(t,axis);
   if(r>s.level){out.set(t.id,axis);continue;}
   if(r===0&&flagged.size)for(let p=t.parent?byId.get(t.parent):undefined,steps=0;p&&steps<10000;p=p.parent?byId.get(p.parent):undefined,steps++)if(flagged.has(p.id)){out.set(t.id,axis);break;}
  }
 }
 return out;
}
const sameDay=(a:number,b:number):boolean=>new Date(a).toDateString()===new Date(b).toDateString();
const dueToday=(t:Task,now:number):boolean=>[t.due,t.hardDeadline].some(d=>d!=null&&sameDay(d,now));
const PRESSING:readonly string[]=['overdue','overdue-longer','needed-overdue','needed-by','within-estimate'];
const pressing=(o:{reason?:string;rushed?:boolean;slack?:Slack}):boolean=>o.rushed===true&&(!o.slack||noSlack(o.slack))||PRESSING.includes(o.reason??'');
// What Next offers once the skipped are taken out; how many offers were held back, and how many of those are due today.
export function offerable<T extends{task:Task;reason?:string;rushed?:boolean;slack?:Slack}>(w:Pick<Workspace,'tasks'|'energy'>,offers:readonly T[],now:number):{offers:T[];held:number;dueToday:number}{
 const out=skipped(w,now);
 if(!out.size)return{offers:[...offers],held:0,dueToday:0};
 const holds=(o:T)=>out.has(o.task.id)&&!pressing(o),held=offers.filter(holds);
 return{offers:offers.filter(o=>!holds(o)),held:held.length,dueToday:held.filter(o=>dueToday(o.task,now)).length};
}
export const heldText=(n:number):string=>`${n} task${n===1?'':'s'} due today held back: needs energy`;
function log(w:Workspace,row:Omit<EnergyLog,'id'>):void{
 const list=w.energyLog??=[];list.push({id:crypto.randomUUID(),...row});
 if(list.length>LOG_LIMIT)list.splice(0,list.length-LOG_LIMIT);
}
// Brings the record to `now` before a change: a session that ended starts anew with both levels full; levels take the rises
// time has given (each logged). Creates the record on first use. Returns it.
function begin(w:Workspace,now:number):Energy{
 let e=w.energy;
 if(!e){e=w.energy={at:now,session:now};declareFeatures(w);return e;}
 if(sessionOver(e,now)){
  delete e.body;delete e.mind;e.session=now;log(w,{at:now,kind:'session'});
 }else for(const a of AXES){
  const x=e[a];if(!x)continue;
  const n=rises(e,x,now);
  if(n){const was=x.level;x.level=Math.max(was,Math.min(FULL,was+n));x.at+=n*riseMs(e);if(x.level>was)log(w,{at:x.at,kind:'level',axis:a,level:x.level,cause:'time'});}
 }
 e.at=Math.max(e.at,now);return e;
}
export function touch(w:Workspace,now:number):boolean{
 if(!w.energy||now-w.energy.at<TOUCH_MS&&!sessionOver(w.energy,now))return false;
 begin(w,now);return true;
}
export function refuse(w:Workspace,axis:Axis,taskId:string,now:number):boolean{
 const t=w.tasks.find(x=>x.id===taskId);if(!t||closed(t))return false;
 const e=begin(w,now),was=standing(e,axis,now)?.level??FULL,next=Math.max(rating(t,axis),Math.min(FULL,Math.max(rating(t,axis),was)+1)),level=Math.max(0,was-1);
 t[field(axis)]=next;
 const refused=[...new Set([...e[axis]?.refused??[],taskId])];
 e[axis]={level,at:now,cap:next-1,refused};
 log(w,{at:now,kind:'refuse',axis,task:taskId,rating:next,level});
 declareFeatures(w);return true;
}
// The person finishes a task. Where it needed more than their level on an axis, it was easier than recorded and needs one less; then the
// level goes up by one, but never enough to bring back a task they refused this session: only rest does. Nothing when the person has
// not used energy.
export function finish(w:Workspace,taskId:string,now:number):boolean{
 if(!w.energy)return false;
 const t=w.tasks.find(x=>x.id===taskId);if(!t)return false;
 const e=begin(w,now);let any=false;
 for(const axis of AXES){
  const x=e[axis];if(!x)continue;
  const r=rating(t,axis),back=x.cap===undefined?FULL+1:Math.min(FULL+1,...w.tasks.filter(o=>o.id!==taskId&&x.refused.includes(o.id)&&!closed(o)).map(o=>rating(o,axis)).filter(n=>n>x.level));
  if(r>x.level){if(r>1)t[field(axis)]=r-1;else delete t[field(axis)];}
  if(x.level+1<back&&x.level<FULL){x.level++;x.at=now;}
  log(w,{at:now,kind:'finish',axis,task:taskId,rating:rating(t,axis),level:x.level,cause:'finish'});any=true;
 }
 if(!any)log(w,{at:now,kind:'finish',task:taskId});
 return true;
}
// The person sets a level (null: full) from the button's menu.
export function setLevel(w:Workspace,axis:Axis,level:number|null,now:number):void{
 const e=begin(w,now);
 if(level===null)delete e[axis];else e[axis]={level,at:now,refused:e[axis]?.refused??[]};
 log(w,{at:now,kind:'level',axis,...level===null?{}:{level},cause:'set'});
 declareFeatures(w);
}
// The next rise comes in `ms` from now; later rises follow every riseMs.
export function riseIn(w:Workspace,axis:Axis,ms:number,now:number):void{
 const e=begin(w,now),x=e[axis];if(!x)return;
 x.at=now+ms-riseMs(e);declareFeatures(w);
}
export function setRise(w:Workspace,ms:number,now:number):void{
 const e=begin(w,now);e.riseMs=ms;declareFeatures(w);
}
export function setBreak(w:Workspace,ms:number,now:number):void{
 const e=begin(w,now);e.breakMs=ms;declareFeatures(w);
}
// When the next rise comes, for the menu; null when the axis is full.
export function nextRise(e:Energy|undefined,axis:Axis,now:number):number|null{
 const a=e?.[axis];if(!e||!a||!standing(e,axis,now))return null;
 return a.at+(rises(e,a,now)+1)*riseMs(e);
}
// Two devices' records after both changed them: a session begun after the other's break had run out stands whole; otherwise they
// are one session (the earlier start: the later device would have joined it had it known), with the later use, the later change of
// each axis and every refusal either device made.
export function settleEnergy(l:Energy|undefined,r:Energy|undefined):Energy|undefined{
 if(!l||!r)return l??r;
 const[lo,hi]=l.session<=r.session?[l,r]:[r,l];
 if(lo.session!==hi.session&&hi.session-lo.at>=breakMs(lo))return hi;
 const win=l.at!==r.at?l.at>r.at?l:r:JSON.stringify(l)>JSON.stringify(r)?l:r,out:Energy={...win,at:Math.max(l.at,r.at),session:lo.session};
 for(const a of AXES){
  const x=l[a],y=r[a];if(!x||!y){const only=x??y;if(only)out[a]=only;continue;}
  const keep=x.at!==y.at?x.at>y.at?x:y:JSON.stringify(x)>JSON.stringify(y)?x:y;
  out[a]={...keep,refused:[...new Set([...x.refused,...y.refused])].sort()};
 }
 return out;
}
export const refusedBefore=(w:Pick<Workspace,'energyLog'>,axis:Axis,taskId:string):boolean=>!!w.energyLog?.some(r=>r.kind==='refuse'&&r.axis===axis&&r.task===taskId);
