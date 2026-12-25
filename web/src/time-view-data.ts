// The Time window's data, ported from Time&I's timeline and donut (timeandeye Sources/timeandeyeUI/TimelineView.swift,
// SpentView.swift, timeandeyeCore/PieGeometry.swift, TimelineMath.latestBlock, TimePeriod). Plain functions over the
// workspace: no DOM, so the tests import it as it is. Read-only: nothing here changes stored data.
import{countedByTask,runningSpans,type Entry,type Task,type Workspace}from'./model';

// One bar on the timeline: a logged entry, or the time still gathering now (live).
export type Slice={id:string;taskId:string;start:number;end:number;kind:'timed'|'focused';live?:true;entry?:Entry};
// What is gathering right now on this device: the timer kept while away, and the open focus session.
export type Live={focus?:{id:string;taskId:string;start:number}|null};

export function timeSlices(w:Workspace,now:number,live:Live={}):Slice[]{
 const out:Slice[]=[];
 for(const list of countedByTask(w).values())for(const e of list)out.push({id:e.id,taskId:e.taskId,start:e.start,end:e.end,kind:e.source==='focus'?'focused':'timed',entry:e});
 const f=live.focus;
 if(f&&f.start<now){const till=w.entries.find(e=>e.id===f.id)?.end,saved=out.find(s=>s.id===f.id&&s.end===till);if(saved){saved.end=Math.max(saved.end,now);saved.live=true;}else out.push({id:f.id,taskId:f.taskId,start:till??f.start,end:now,kind:'focused',live:true});}
 if(w.timer&&w.timer.startedAt<now)for(const[start,end]of runningSpans(w,now))out.push({id:'live-timer',taskId:w.timer.taskId,start,end,kind:'timed',live:true});
 return out.sort((a,b)=>a.start-b.start||a.end-b.end);
}
export const HOUR=3_600_000,DAY=86_400_000;
// TimelineMath.latestBlock: the last run of work, slices joined while the gap between them is under an hour.
export function latestBlock(slices:readonly Slice[],maxGap=HOUR):{start:number;end:number}|null{
 const ordered=[...slices].sort((a,b)=>a.start-b.start),last=ordered.at(-1);if(!last)return null;
 let start=last.start,end=last.end;
 for(const s of ordered.slice(0,-1).reverse()){if(start-s.end<maxGap){start=Math.min(start,s.start);end=Math.max(end,s.end);}else break;}
 return{start,end};
}
// AppController.currentBlock: the latest block within the last two days, and the slices in it.
export function currentBlock(slices:readonly Slice[],now:number):{slices:Slice[];start:number;end:number}|null{
 const recent=slices.filter(s=>s.end>now-2*DAY&&s.start<now),b=latestBlock(recent);if(!b)return null;
 return{slices:recent.filter(s=>s.end>b.start&&s.start<b.end),...b};
}

// Local calendar days. Weeks start on Monday.
export const startOfDay=(t:number):number=>{const d=new Date(t);d.setHours(0,0,0,0);return d.getTime();};
export const addDays=(t:number,n:number):number=>{const d=new Date(t);d.setDate(d.getDate()+n);return d.getTime();};
export type Period='today'|'week'|'last7'|'month';
export const PERIODS:readonly[Period,string][]=[['today','Today'],['week','Week'],['last7','Last 7 days'],['month','Month']];
// TimePeriod.range: [start, end) for the period around anchor. Last 7 days ends on today's weekday, on or before anchor.
export function periodRange(p:Period,anchor:number,now:number):[number,number]{
 const day=startOfDay(anchor);
 switch(p){
  case 'today':return[day,addDays(day,1)];
  case 'week':{const start=addDays(day,-((new Date(day).getDay()+6)%7));return[start,addDays(start,7)];}
  case 'last7':{let end=day;for(let i=0;i<7&&new Date(end).getDay()!==new Date(now).getDay();i++)end=addDays(end,-1);const ex=addDays(end,1);return[addDays(ex,-7),ex];}
  case 'month':{const d=new Date(day);d.setDate(1);const start=d.getTime();d.setMonth(d.getMonth()+1);return[start,d.getTime()];}
 }
}
// The period whose range around now is exactly [start, end), for the picker's highlight; null for a hand-made range.
export function matchingPeriod(start:number,end:number,now:number):Period|null{
 return PERIODS.map(([p])=>p).find(p=>{const[s,e]=periodRange(p,now,now);return s===start&&e===end;})??null;
}

// The donut's tree: projects (a task's top-level branch), their tasks, and each task's Timed and Focused parts.
export type Node={id:string;label:string;ms:number;children:Node[]};
const root=(byId:ReadonlyMap<string,Task>,id:string):Task|undefined=>{let t=byId.get(id);for(let i=0;t?.parent&&byId.has(t.parent)&&i<1000;i++)t=byId.get(t.parent);return t;};
export function spentNodes(w:Workspace,slices:readonly Slice[],from:number,to:number,timedOnly=false):Node[]{
 const byId=new Map(w.tasks.map(t=>[t.id,t])),projects=new Map<string,Node>();
 for(const s of slices){
  if(timedOnly&&s.kind==='focused')continue;
  const ms=Math.min(s.end,to)-Math.max(s.start,from);if(ms<=0)continue;
  const top=root(byId,s.taskId),pid=top?.id??s.taskId;
  const p=projects.get(pid)??{id:pid,label:top?.title??'Deleted task',ms:0,children:[]};projects.set(pid,p);
  let t=p.children.find(c=>c.id===s.taskId);if(!t){t={id:s.taskId,label:byId.get(s.taskId)?.title??'Deleted task',ms:0,children:[]};p.children.push(t);}
  let k=t.children.find(c=>c.id===s.kind);if(!k){k={id:s.kind,label:s.kind==='timed'?'Away':'Focused',ms:0,children:[]};t.children.push(k);}
  p.ms+=ms;t.ms+=ms;k.ms+=ms;
 }
 const sort=(n:Node[]):Node[]=>n.sort((a,b)=>b.ms-a.ms).map(x=>({...x,children:sort(x.children)}));
 return sort([...projects.values()]);
}

// PieGeometry: radii scale with the square drawn into; angles in degrees, 0 at three o'clock, clockwise, from twelve.
type Metrics={r1:number;hole:number;gap:number;ring:number;outer:number};
export function metrics(side:number):Metrics{const r1=side*0.30,gap=Math.max(side*0.012,3),ring=side*0.085;return{r1,hole:side*0.10,gap,ring,outer:r1+gap*2+ring*2};}
export function angles(weights:readonly number[],total:number,within:[number,number]=[-90,270]):[number,number][]{
 const[lo,hi]=within;let cursor=lo;return weights.map(w=>{const sweep=total>0?(hi-lo)*w/total:0,a:[number,number]=[cursor,cursor+sweep];cursor+=sweep;return a;});
}
export const polarAngle=(dx:number,dy:number):number=>{let a=Math.atan2(dy,dx)*180/Math.PI;if(a<-90)a+=360;return a;};
export const indexAt=(angle:number,list:readonly[number,number][]):number|null=>{const i=list.findIndex(([a,b])=>angle>=a&&angle<b);return i<0?null:i;};
export type Band='wedge'|'taskRing'|'kindRing'|'outside';
export function band(r:number,m:Metrics):Band{return r<=m.r1+3?'wedge':r<=m.r1+m.gap+m.ring+3?'taskRing':r<=m.outer+3?'kindRing':'outside';}
// Selections are kept by id, so a pinned wedge follows its node when a reload re-sorts them.
export type Selection={project?:string;task?:string;kind?:string};
export function resolve(sel:Selection,nodes:readonly Node[]):{project:number;task?:number;kind?:number}|null{
 const pi=nodes.findIndex(n=>n.id===sel.project);if(pi<0)return null;if(!sel.task)return{project:pi};
 const ti=nodes[pi].children.findIndex(n=>n.id===sel.task);if(ti<0)return null;if(!sel.kind)return{project:pi,task:ti};
 const ki=nodes[pi].children[ti].children.findIndex(n=>n.id===sel.kind);return ki<0?null:{project:pi,task:ti,kind:ki};
}

// Each project its own hue, its tasks shades around it; derived from the ids, so a colour never reshuffles.
const hash=(s:string):number=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;};
// Twenty-four hues 15 degrees apart, picked by the id, so neighbouring branches seldom share one.
const projectHue=(id:string):number=>(hash(id)>>>3)%24*15;
export function taskColour(projectId:string,taskId:string):string{
 const h=projectHue(projectId);if(projectId===taskId)return`hsl(${h} 55% 52%)`;
 const x=hash(taskId);return`hsl(${(h+((x%5)-2)*7+360)%360} ${48+(x>>3)%3*8}% ${40+(x>>5)%4*7}%)`;
}
export const projectColour=(id:string):string=>`hsl(${projectHue(id)} 55% 52%)`;

// MenuTitle.text: 7s, 12m, 1h 05m.
export function hm(ms:number):string{const s=Math.round(ms/1000);return s<60?`${s}s`:s<3600?`${Math.floor(s/60)}m`:`${Math.floor(s/3600)}h ${String(Math.floor(s%3600/60)).padStart(2,'0')}m`;}
// The timeline's tick step scales with the zoom, so the tick count stays bounded.
export const tickStep=(span:number):number=>span>3*DAY?DAY:span>DAY?6*HOUR:span>6*HOUR?HOUR:span>HOUR?15*60_000:5*60_000;
// The viewport: 5 minutes to a week wide, never before the history floor (90 days) or past now.
export function clampView(start:number,span:number,now:number):[number,number]{
 const s=Math.min(Math.max(span,300_000),7*DAY),floor=now-90*DAY;return[Math.max(floor,Math.min(start,Math.max(floor,now-s))),s];
}
