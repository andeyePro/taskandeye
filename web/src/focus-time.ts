import type{Workspace}from'./model';
import{countedEntries}from'./time-once';
export const FOCUS_IDLE_MS=120_000,FOCUS_FLUSH_MS=300_000,FOCUS_MIN_MS=5_000;
export type FocusInput={taskId:string|null;enabled:boolean;present:boolean;timerStart:number|null;carry?:boolean};
// One entry per continuous session: the first save creates it, later saves (continued) move its end.
export type FocusSpan={id:string;taskId:string;start:number;end:number;continued:boolean};
type Session={id:string;taskId:string;start:number;saved:number|null};
export class FocusClock{
 private session:Session|null=null;private last=-Infinity;
 constructor(private readonly emit:(span:FocusSpan)=>void,private readonly newId:()=>string=()=>crypto.randomUUID()){}
 // A session is under way, so the clock must be read as time passes to end it on time.
 get open():boolean{return this.session!==null;}
 // The session gathering now, for showing it live; its saved part is already an entry with the same id.
 get current():{id:string;taskId:string;start:number;saved:number|null}|null{return this.session&&{...this.session};}
 activity(now:number,input:FocusInput):void{this.update(now,input);this.last=now;this.update(now,input);}
 update(now:number,input:FocusInput):void{
  const s=this.session,idleAt=this.last+FOCUS_IDLE_MS;
  if(s){
   const stay=input.enabled&&input.taskId===s.taskId&&input.timerStart===null&&(input.carry===true||input.present&&now<idleAt);
   if(!stay){
    const timed=input.taskId===s.taskId&&input.timerStart!==null?input.timerStart:Infinity;
    this.close(s,Math.max(Math.min(now,idleAt,timed),s.start,s.saved??0));
   }else if(now-(s.saved??s.start)>=FOCUS_FLUSH_MS)this.save(s,now);
  }
  if(!this.session&&input.enabled&&input.present&&input.taskId!==null&&input.timerStart===null&&now<idleAt)this.session={id:this.newId(),taskId:input.taskId,start:now,saved:null};
 }
 end(at:number):void{const s=this.session;if(s)this.close(s,Math.max(at,s.start,s.saved??0));}
 private save(s:Session,end:number):void{this.emit({id:s.id,taskId:s.taskId,start:s.start,end,continued:s.saved!==null});s.saved=end;}
 private close(s:Session,end:number):void{
  this.session=null;
  if(s.saved===null?end-s.start>=FOCUS_MIN_MS:end>s.saved)this.save(s,end);
 }
}
// The focused part of a task's total: what counts of its focus entries, once Time&I's have taken the minutes they hold.
export const focusedTime=(w:Workspace,taskId:string):number=>countedEntries(w,taskId).reduce((sum,e)=>e.source==='focus'?sum+e.end-e.start:sum,0);
