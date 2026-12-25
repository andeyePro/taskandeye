import{recordedTimeEntries}from'./native-time';
import {validate,timestamp,declareFeatures,type Workspace} from './model';
import {withIntervals,timeWords,timeResult,type TimeCore} from './time-core';
export type ManualTimeCore=TimeCore & {manual_time(p:number,count:number,active:number,aLo:number,aHi:number,sLo:number,sHi:number,eLo:number,eHi:number,nLo:number,nHi:number,out:number):bigint};
export type ManualPreview={id:string;workspaceId:string;taskId:string;start:number;end:number;expected:string;duration:number;overlaps:number;runningOverlap:boolean};
const snapshot=(w:Workspace):string=>JSON.stringify([w.entries,w.nativeHistoricalTime??[],w.timer]);
// An explicit fixed UTC offset identifies an instant without browser timezone
// inference. It is not an IANA-zone/DST resolver; each endpoint states its offset.
export function parseManualTime(value:string,offset:string):number {
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value),z=/^([+-])(\d{2}):(\d{2})$/.exec(offset);
  if(!m||!z)throw new Error('Choose a date and time with a UTC offset such as +01:00 or -04:00.');
  const [year,month,day,hour,minute,second,ms]=[+m[1],+m[2],+m[3],+m[4],+m[5],+(m[6]??0),+(m[7]??'0').padEnd(3,'0')];
  const oh=+z[2],om=+z[3];if(oh>14||om>59||(oh===14&&om!==0))throw new Error('Use a UTC offset between -14:00 and +14:00.');
  const date=new Date(0);date.setUTCFullYear(year,month-1,day);date.setUTCHours(hour,minute,second,ms);
  if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day||date.getUTCHours()!==hour||date.getUTCMinutes()!==minute||date.getUTCSeconds()!==second)throw new Error('Choose a valid calendar date and time.');
  const result=date.getTime()-(z[1]==='+'?1:-1)*(oh*60+om)*60000;
  if(!timestamp(result))throw new Error('The time is outside the supported epoch range.');return result;
}
export function inspectManualTime(core:ManualTimeCore,w:Workspace,start:number,end:number,now:number) {
  const [sLo,sHi]=timeWords(start),[eLo,eHi]=timeWords(end),[nLo,nHi]=timeWords(now),[aLo,aHi]=timeWords(w.timer?.startedAt??0);
  return withIntervals(core,recordedTimeEntries(w),(p,count)=>{
    const out=core.allocate(2);if(!out)throw new Error('The device could not allocate manual time memory.');
    try{const duration=timeResult(core.manual_time(p,count,+!!w.timer,aLo,aHi,sLo,sHi,eLo,eHi,nLo,nHi,out));
      const flags=new Uint32Array(core.memory.buffer,out,2);if(duration===0||flags[0]>count||flags[1]>1)throw new Error('Invalid manual time plan.');return {duration,overlaps:flags[0],runningOverlap:!!flags[1]};
    }catch(e){if(start>=end||end>now)throw new Error('Record a positive interval that ends no later than now.');throw e;}finally{core.release(out,2);}
  });
}
export function previewManualTime(core:ManualTimeCore,w:Workspace,taskId:string,start:number,end:number,now=Date.now()):ManualPreview {
  if(!w.tasks.some(t=>t.id===taskId))throw new Error('This task is unavailable.');
  return {id:crypto.randomUUID(),workspaceId:w.id,taskId,start,end,expected:snapshot(w),...inspectManualTime(core,w,start,end,now)};
}
export function appendManualTime(core:ManualTimeCore,input:Workspace,p:ManualPreview,acceptOverlap:boolean,now=Date.now()):Workspace|null {
  if(input.id!==p.workspaceId||!input.tasks.some(t=>t.id===p.taskId))throw new Error('The task or workspace changed. Review time again.');
  const existing=recordedTimeEntries(input).find(e=>e.id===p.id);
  if(existing){if(existing.taskId===p.taskId&&existing.start===p.start&&existing.end===p.end)return null;throw new Error('This time-entry identity is already in use.');}
  if(snapshot(input)!==p.expected)throw new Error('Recorded time or the timer changed. Review the interval again.');
  const w=validate(input),plan=inspectManualTime(core,w,p.start,p.end,now);
  if((plan.overlaps||plan.runningOverlap)&&!acceptOverlap)throw new Error('Review and acknowledge the overlapping time before recording it separately.');
  w.entries.push({id:p.id,taskId:p.taskId,start:p.start,end:p.end,source:'manual'});declareFeatures(w);return validate(w);
}
