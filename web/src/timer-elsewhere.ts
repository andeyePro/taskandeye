import{stopTimer,type Entry,type Workspace}from'./model';
import{mergedInto}from'./merged-into';
import{heldElsewhere,sameMac,type Span}from'./time-once';
import type{TimeCore}from'./time-core';
import{timerEntryId,type TimerRun}from'./timer-run-schema';

export type Elsewhere={task:string;since:number;pressed?:true;until?:number};
export function runningElsewhere(w:Workspace,gid:string,shown:ReadonlySet<string>):Elsewhere|null{
 const same=sameMac(w.timeDevices??[]),away=(run:TimerRun|undefined,task:string):boolean=>!!run&&shown.has(task)&&!same(run.ownerDeviceId,gid),t=w.timer;
 const said=(task:string,since:number,run:TimerRun):Elsewhere=>({task,since,...(run.carried?{}:{pressed:true as const})});
 if(t&&away(t.run,t.taskId))return said(t.taskId,t.startedAt,t.run!);
 let last:Entry|null=null;
 for(const e of w.entries)if(e.end>e.start&&away(e.timerRun,e.taskId)&&(!last||e.end>last.end||e.end===last.end&&e.id>last.id))last=e;
 return last&&{...said(last.taskId,last.start,last.timerRun!),until:last.end};
}

export type TimerTake={id:string;gid:string;task:string;since:number;at:number};
const BY_TAKE='time&i-take:';
type Covered={take:TimerTake;start:number;stopped:Entry|null};
export function coveredByTake(w:Workspace,takes:readonly TimerTake[],pressed=false):Covered|null{
 if(!takes.length)return null;
 const same=sameMac(w.timeDevices??[]),byTask=new Map<string,TimerTake[]>(),into=new Map<string,string>();
 for(const x of takes){let task=into.get(x.task);if(task===undefined)into.set(x.task,task=mergedInto(w,x.task));const list=byTask.get(task);if(list)list.push(x);else byTask.set(task,[x]);}
 const first=(run:TimerRun|undefined,task:string,start:number,end:number):TimerTake|undefined=>!run||!run.carried!==pressed?undefined:byTask.get(task)?.filter(x=>x.since>start&&x.since<end&&!same(run.ownerDeviceId,x.gid)&&!w.timerCorrections?.some(c=>c.runId===run.id&&c.at>x.since&&!c.recoveryId.startsWith(BY_TAKE))).sort((a,b)=>a.since-b.since||(a.id<b.id?-1:1))[0];
 const t=w.timer,live=t&&first(t.run,t.taskId,t.startedAt,Infinity);if(live)return{take:live,start:t.startedAt,stopped:null};
 for(const e of w.entries){const take=first(e.timerRun,e.taskId,e.start,e.end);if(take)return{take,start:e.start,stopped:e};}
 return null;
}
// Ends every such run at its take: the one still running by the ordinary stop, one that has ended since by an end correction, the
// same on every device, so that two devices that each make it merge as one.
export function applyTakes(w:Workspace,core:TimeCore,takes:readonly TimerTake[]):boolean{
 let changed=false;
 for(let hit;(hit=coveredByTake(w,takes));changed=true){
  const{take,stopped}=hit;
  if(!stopped){stopTimer(w,core,take.since);continue;}
  const runId=stopped.timerRun!.id;
  w.timerCorrections=[...(w.timerCorrections??[]),{id:`take:${take.id}:${runId}`.slice(0,200),runId,fromEnd:stopped.end,end:take.since,at:take.at,recoveryId:BY_TAKE+take.id}];
  stopped.end=take.since;
 }
 return changed;
}
// What of a slice from Time&I on the Mac of connection `gid` counts beside the timers Task&I started on other devices, and what they
// hold, as this copy has it with every take known applied. Two may hold parts of one slice.
export function besideTimers(w:Workspace,gid:string,takes:readonly TimerTake[],[from,to]:Span):{kept:Span[];dropped:Span[]}{
 let c=w;
 for(let hit;(hit=coveredByTake(c,takes));){
  const{take,stopped}=hit,t=c.timer!;
  c=stopped?{...c,entries:c.entries.map(e=>e===stopped?{...e,end:take.since}:e)}:{...c,timer:null,entries:[...c.entries,{id:timerEntryId(t.run!),taskId:t.taskId,start:t.startedAt,end:take.since,timerRun:t.run!}]};
 }
 const dropped=heldElsewhere(c,gid).flatMap(([a,b]):Span[]=>a<to&&b>from?[[Math.max(a,from),Math.min(b,to)]]:[]),kept:Span[]=[];
 let at=from;for(const[a,b]of dropped){if(a>at)kept.push([at,a]);at=b;}if(at<to)kept.push([at,to]);
 return{kept,dropped};
}
