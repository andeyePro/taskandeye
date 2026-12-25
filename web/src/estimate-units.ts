// The Estimate editor's number and unit. A day, week, month and year are the nominal lengths the native duration
// conversion already uses (estimate_duration.rs): 1440, 10080, 43200 (30 days) and 525600 (365 days) minutes. The app has
// no working-day rule, so these are calendar lengths. The stored value stays whole minutes.
export const ESTIMATE_UNITS=[{id:'min',minutes:1,one:'min',many:'min'},{id:'h',minutes:60,one:'h',many:'h'},{id:'days',minutes:1440,one:'day',many:'days'},{id:'weeks',minutes:10080,one:'week',many:'weeks'},{id:'months',minutes:43200,one:'month',many:'months'},{id:'years',minutes:525600,one:'year',many:'years'}]as const;
export type EstimateUnit=typeof ESTIMATE_UNITS[number]['id'];
export const MAX_ESTIMATE_MINUTES=5256000;
const unitOf=(id:EstimateUnit)=>ESTIMATE_UNITS.find(u=>u.id===id)!;
const hundredths=(n:number)=>Math.round(n*100)/100;
// The largest unit the minutes fill in whole quarters (90 min is 1.5 h, 2160 is 1.5 days), so the number reads naturally.
// `prefer` keeps a unit the person just chose while it still shows the minutes to two decimals.
export function estimateDisplay(minutes:number,prefer?:EstimateUnit):{value:number;unit:EstimateUnit}{
 if(prefer){const u=unitOf(prefer),value=hundredths(minutes/u.minutes);if(value>0&&Math.abs(value*u.minutes-minutes)<1e-6)return{value,unit:prefer};}
 for(const u of [...ESTIMATE_UNITS].reverse())if(minutes>=u.minutes&&(minutes*4)%u.minutes===0)return{value:minutes/u.minutes,unit:u.id};
 return{value:minutes,unit:'min'};
}
export function estimateMinutes(value:number,unit:EstimateUnit):number|null{
 const minutes=Math.round(value*unitOf(unit).minutes);
 return Number.isFinite(minutes)&&minutes>=1&&minutes<=MAX_ESTIMATE_MINUTES?minutes:null;
}
export const estimateStep=(unit:EstimateUnit)=>unit==='min'?15:1;
// One step up or down in the chosen unit; a step that would leave the allowed range changes nothing, except that minutes stop at 1.
export function stepEstimate(value:number,unit:EstimateUnit,direction:1|-1):number{
 const next=hundredths(value+direction*estimateStep(unit));
 if(estimateMinutes(next,unit)!==null)return next;
 return unit==='min'&&direction<0&&value>1?1:value;
}
// The unit chosen last on a task, so a re-render after saving does not swap it for the natural one (90 days stays 90 days).
const chosen=new Map<string,EstimateUnit>();
export const rememberEstimateUnit=(taskId:string,unit:EstimateUnit)=>{chosen.set(taskId,unit);};
export const chosenEstimateUnit=(taskId:string)=>chosen.get(taskId);
export function estimateText(minutes:number,prefer?:EstimateUnit):string{
 const{value,unit}=estimateDisplay(minutes,prefer),u=unitOf(unit);return`${value} ${value===1?u.one:u.many}`;
}
