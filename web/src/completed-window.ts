// Beta Completed today's time window: today, the last N units, or between N and M units ago, in the device's calendar.
export const COMPLETED_UNITS=['hour','day','week','month','year']as const;
type CompletedUnit=typeof COMPLETED_UNITS[number];
export type CompletedWindow={kind:'today'|'last'|'between';n:number;m:number;unit:CompletedUnit};
export const COMPLETED_TODAY:CompletedWindow={kind:'today',n:7,m:14,unit:'day'};
// A month or year back from the 31st lands on the last day of the shorter month, not in the month after it.
export function ago(n:number,unit:CompletedUnit,now:number):number {
 const d=new Date(now),day=d.getDate();
 if(unit==='hour')return now-n*3600000;if(unit==='day'||unit==='week')d.setDate(day-n*(unit==='week'?7:1));
 else{d.setDate(1);d.setMonth(d.getMonth()-n*(unit==='year'?12:1));d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));}
 return d.getTime();
}
// The completion instants the window keeps, both ends included.
export function completedRange(w:CompletedWindow,now:number):[number,number] {
 if(w.kind==='today')return [new Date(now).setHours(0,0,0,0),Infinity];
 if(w.kind==='last')return [ago(w.n,w.unit,now),Infinity];
 return [ago(Math.max(w.n,w.m),w.unit,now),ago(Math.min(w.n,w.m),w.unit,now)];
}
const units=(n:number,unit:CompletedUnit)=>`${n} ${unit}${n===1?'':'s'}`;
const span=(w:CompletedWindow,to:string)=>{const lo=Math.min(w.n,w.m),hi=Math.max(w.n,w.m);return lo===hi?units(hi,w.unit):`${lo}${to}${units(hi,w.unit)}`;};
export function completedLabel(w:CompletedWindow):string {
 return w.kind==='today'?'Completed today':w.kind==='last'?`Last ${w.n===1?w.unit:units(w.n,w.unit)}`:`${span(w,'–')} ago`;
}
export function completedTitle(w:CompletedWindow):string {
 return `Showing tasks completed ${w.kind==='today'?'today':w.kind==='last'?`in the last ${w.n===1?w.unit:units(w.n,w.unit)}`:`${span(w,' to ')} ago`}`;
}
