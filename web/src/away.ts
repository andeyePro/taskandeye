import{type Workspace,deletableTimeEntry,stopTimer,validate}from'./model';
import{correctTimerEnd,type TimerReconcileCore}from'./timer-reconcile';
import{timerEntryId}from'./timer-run-schema';
import type{TimeCore}from'./time-core';
export const RETURN_MS=60_000;
// No input for five minutes with the page in front counts as away too, so a walk to the workshop with the window left open
// is noticed when a timer was running.
export const AWAY_IDLE_MS=300_000;
// A page counting on its own beats every 20 seconds while it may be hidden; a gap of five minutes means the device slept, and
// the count stops at the last beat. Hidden pages are slowed to about a beat a minute, well inside the gap.
export const BEAT_MS=20_000,SLEEP_MS=300_000;
// The least the Idle Detection API accepts: it reports idle only after this long without input.
export const IDLE_THRESHOLD_MS=60_000;
type Stamps={read():number|null;write(at:number):void};
export class Presence{
 private leftAt:number|null=null;private idleSince:number|null=null;
 constructor(private readonly stamps:Stamps){}
 // This tab was hidden, or its window lost focus.
 left(now:number):void{
  if(this.leftAt!==null)return;
  this.leftAt=now;this.stamps.write(Math.max(now,this.stamps.read()??0));
 }
 // The machine is idle or its screen locked, since the given time.
 idle(since:number):void{this.idleSince??=since;}
 here(now:number):number|null{
  const marks=[this.leftAt,this.idleSince].filter((n):n is number=>n!==null),last=this.stamps.read();
  this.leftAt=this.idleSince=null;this.stamps.write(now);
  if(marks.length)return Math.max(last??-Infinity,Math.min(...marks));
  return last!==null&&now-last>=AWAY_IDLE_MS?last:null;
 }
}
export const returned=(left:number|null,startedAt:number,now:number):boolean=>left!==null&&now-Math.max(left,startedAt)>=RETURN_MS;
// When a device counting on its own slept: its last beat, if the gap since is too long to be a slowed page.
export const sleptAt=(beat:number|null,now:number):number|null=>beat!==null&&now-beat>=SLEEP_MS?beat:null;
export function resumesAt(w:Workspace,run:string,acted:number|null,now:number):{taskId:string;at:number}|null{
 const t=w.timerTerminals?.find(t=>t.id===run);if(t?.kind!=='stopped'||acted===null)return null;
 const taker=w.entries.find(e=>e.source==='focus'&&e.device!==undefined&&e.device!==t.ownerDeviceId&&e.taskId!==t.taskId&&e.start===t.end);
 return taker&&acted>taker.end&&taker.end<=now?{taskId:t.taskId,at:taker.end}:null;
}
export type Counted={entryId:string;taskId:string;start:number;end:number};
// Ends the running timer at the given moment, through the ordinary stop, and names the entry it made.
export function endTimer(input:Workspace,core:TimeCore,at:number):{workspace:Workspace;counted:Counted}|null{
 const w=structuredClone(input),t=w.timer;if(!t)return null;
 const id=crypto.randomUUID();stopTimer(w,core,Math.max(at,t.startedAt),id);
 const entryId=t.run?timerEntryId(t.run):id,e=w.entries.find(e=>e.id===entryId)!;
 return{workspace:validate(w),counted:{entryId,taskId:e.taskId,start:e.start,end:e.end}};
}
export function keepAway(input:Workspace,core:TimerReconcileCore,entryId:string,keep:number,now=Date.now()):Workspace|null{
 const w=validate(input),e=w.entries.find(e=>e.id===entryId);
 if(!e)throw new Error('This time is no longer here.');
 const end=e.start+Math.max(0,Math.min(Math.round(keep),e.end-e.start));
 if(end===e.end)return null;
 if(e.timerRun)return correctTimerEnd(w,core,e.timerRun.id,end,'away-review:'+entryId,now);
 if(!deletableTimeEntry(e))throw new Error('This time can’t be changed here.');
 e.end=end;return validate(w);
}
