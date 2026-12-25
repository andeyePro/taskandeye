import{dateFormat}from'./share-work';
import{validate,declareFeatures,timestamp,type Workspace,type Task}from'./model';
import{digest}from'./personal-schema';
import{isMeeting}from'./meetings';
export const WEEKDAYS=['mon','tue','wed','thu','fri','sat','sun']as const;
export type Weekday=typeof WEEKDAYS[number];
export type RepeatRule={every:number;unit:'day'|'week'|'month';weekdays?:Weekday[];monthDay?:number;nthWeekday?:{n:number;weekday:Weekday};time:string;endTime?:string;timeZone:string;starts:string;ends?:{on:string}|{after:number};from?:'completion'};
export type TaskRepeat={rule:RepeatRule;series:string;index:number;at:number;skipped?:true};
export type Occurrence={at:number;index:number};
export type RepeatPreview={version:1;workspaceId:string;taskId:string;expected:string;proposal:RepeatRule|null;first:Occurrence|null;hash:string};
const DAY=86400000,MAX_EVERY=1000,MAX_COUNT=1000,LAST_DAY=Date.UTC(9999,11,31)/DAY;
const canonical=(x:unknown):string=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical((x as Record<string,unknown>)[k])).join(',')+'}':JSON.stringify(x);
const record=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x);
const int=(x:unknown,min:number,max:number):x is number=>Number.isSafeInteger(x)&&(x as number)>=min&&(x as number)<=max;
const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
// `field` names the rule field at fault, for the agent exchange's invalid_request detail.
const fail=(why:string,field?:string):never=>{throw Object.assign(new Error('Repeat: '+why+' Saved work is unchanged.'),field?{field}:{});};
const dayNumber=(date:string)=>Date.UTC(+date.slice(0,4),+date.slice(5,7)-1,+date.slice(8,10))/DAY;
const dateOf=(day:number)=>new Date(day*DAY).toISOString().slice(0,10);
// 1970-01-01 was a Thursday; 0 is Monday.
const weekday=(day:number)=>((day+3)%7+7)%7;
const monthLength=(y:number,m:number)=>new Date(Date.UTC(y,m,0)).getUTCDate();
function civilDate(x:unknown):x is string{return typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&+x.slice(0,4)>=1970&&dateOf(dayNumber(x))===x;}
const formatters=new Map<string,Intl.DateTimeFormat>();
function wall(ms:number,timeZone:string):{year:number;month:number;day:number;hour:number;minute:number;second:number}{
 let f=formatters.get(timeZone);if(!f){f=new Intl.DateTimeFormat('en-US',{timeZone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});formatters.set(timeZone,f);}
 const o:Record<string,number>={};for(const p of f.formatToParts(ms))if(p.type!=='literal')o[p.type]=Number(p.value);
 return{year:o.year,month:o.month,day:o.day,hour:o.hour%24,minute:o.minute,second:o.second};
}
const offset=(ms:number,timeZone:string)=>{const w=wall(ms,timeZone);return Date.UTC(w.year,w.month-1,w.day,w.hour,w.minute,w.second)-Math.floor(ms/1000)*1000;};
export function validTimeZone(x:unknown):x is string{if(typeof x!=='string'||!/^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/.test(x))return false;try{new Intl.DateTimeFormat('en-US',{timeZone:x});return true;}catch{return false;}}
// A missing local time (spring forward) moves forward by the gap; a repeated one (fall back) uses the first.
export function localInstant(date:string,time:string,timeZone:string):number{
 const t=Date.UTC(+date.slice(0,4),+date.slice(5,7)-1,+date.slice(8,10),+time.slice(0,2),+time.slice(3,5)),before=t-offset(t-DAY,timeZone),after=t-offset(t+DAY,timeZone);
 const exact=[before,after].filter(x=>x+offset(x,timeZone)===t).sort((a,b)=>a-b);return exact.length?exact[0]:before;
}
export function localDate(ms:number,timeZone:string):string{const w=wall(ms,timeZone);return `${String(w.year).padStart(4,'0')}-${String(w.month).padStart(2,'0')}-${String(w.day).padStart(2,'0')}`;}
export function zoneName(ms:number,timeZone:string):string{
 let first='';for(const locale of['en-US','en-GB']){const name=dateFormat(locale,{timeZone,timeZoneName:'short'}).formatToParts(ms).find(p=>p.type==='timeZoneName')?.value??'';first||=name;if(name&&!/^(GMT|UTC)[+\-−]/.test(name))return name;}
 // Safari writes GMT as "GMT+0".
 return first.replace(/^(GMT|UTC)[+\-−]0(?::?00)?$/,'$1');
}
const hhmm=(ms:number,timeZone:string)=>{const w=wall(ms,timeZone);return `${String(w.hour).padStart(2,'0')}:${String(w.minute).padStart(2,'0')}`;};
const DAY_NAMES=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function dateText(date:string):string{return `${DAY_NAMES[weekday(dayNumber(date))].slice(0,3)} ${+date.slice(8,10)} ${MONTHS[+date.slice(5,7)-1]} ${date.slice(0,4)}`;}
export function durationText(ms:number):string{const m=Math.round(ms/60000),h=Math.floor(m/60),r=m%60;return h&&r?`${h} h ${r} min`:h?`${h} h`:`${r} min`;}
// "08:00 BST to 09:00 GMT" when the zone name changes between the two ends, otherwise "08:00 to 09:00 GMT".
export function spanText(start:number,end:number,timeZone:string):string{
 const a=zoneName(start,timeZone),b=zoneName(end,timeZone),sd=localDate(start,timeZone),ed=localDate(end,timeZone),to=(sd===ed?'':dateText(ed)+', ')+hhmm(end,timeZone);
 return a===b?`${hhmm(start,timeZone)} to ${to} ${b}`:`${hhmm(start,timeZone)} ${a} to ${to} ${b}`;
}
export function clockChanged(start:number,end:number,timeZone:string):boolean{return offset(start,timeZone)!==offset(end,timeZone);}

const KEYS=['every','unit','weekdays','monthDay','nthWeekday','time','endTime','timeZone','starts','ends','from'];
export function validateRepeatRule(input:unknown):RepeatRule{
 if(!record(input)||Object.keys(input).some(k=>!KEYS.includes(k)))fail('unsupported field.',record(input)?Object.keys(input).find(k=>!KEYS.includes(k)):'repeat');
 const r=input as RepeatRule;
 if(!int(r.every,1,MAX_EVERY))fail(`repeat every 1 to ${MAX_EVERY} days, weeks or months.`,'every');
 if(!['day','week','month'].includes(r.unit))fail('choose days, weeks or months.','unit');
 if(r.from!==undefined&&r.from!=='completion')fail('repeat from the due date, or from when it is completed.','from');
 const calendar=r.from===undefined;
 if(calendar&&r.unit==='week'?!Array.isArray(r.weekdays)||!r.weekdays.length||r.weekdays.some((d,i)=>!WEEKDAYS.includes(d)||i>0&&WEEKDAYS.indexOf(d)<=WEEKDAYS.indexOf(r.weekdays![i-1])):r.weekdays!==undefined)fail('weekdays belong to weekly repeats; choose at least one, Monday first.','weekdays');
 if(calendar&&r.unit==='month'?(r.monthDay===undefined)===(r.nthWeekday===undefined):r.monthDay!==undefined||r.nthWeekday!==undefined)fail('a monthly repeat needs either a day of the month or a weekday such as the 2nd Friday.','monthDay');
 if(r.monthDay!==undefined&&!(int(r.monthDay,1,31)||r.monthDay===-1))fail('choose a day of the month from 1 to 31, or the last day.','monthDay');
 if(r.nthWeekday!==undefined&&(!record(r.nthWeekday)||Object.keys(r.nthWeekday).some(k=>k!=='n'&&k!=='weekday')||!(int(r.nthWeekday.n,1,5)||r.nthWeekday.n===-1)||!WEEKDAYS.includes(r.nthWeekday.weekday)))fail('choose the 1st to 5th or last weekday of the month.','nthWeekday');
 if(typeof r.time!=='string'||!clock.test(r.time))fail('choose a time of day as HH:MM.','time');
 if(r.endTime!==undefined&&(typeof r.endTime!=='string'||!clock.test(r.endTime)))fail('choose an end time as HH:MM, or leave it empty.','endTime');
 if(!validTimeZone(r.timeZone))fail('choose a time zone such as Europe/London.','timeZone');
 if(!civilDate(r.starts))fail('choose a start date from 1970.','starts');
 if(r.ends!==undefined){const e=r.ends as Record<string,unknown>;if(!record(e)||Object.keys(e).length!==1||!(civilDate(e.on)&&e.on>=r.starts||int(e.after,1,MAX_COUNT)))fail(`end on a date after the start, or after 1 to ${MAX_COUNT} times.`,'ends');}
 return structuredClone(r);
}
// Fills the defaults a person or agent may leave out: the weekday or day of the start date,
// and today's date in the rule's zone as the start.
export function normalizeRepeat(input:unknown,now=Date.now()):RepeatRule{
 if(!record(input))return fail('unsupported repeat.','repeat');
 const r=structuredClone(input) as Record<string,unknown>;
 if(r.starts===undefined&&validTimeZone(r.timeZone))r.starts=localDate(now,r.timeZone);
 if(r.every===undefined)r.every=1;
 if(civilDate(r.starts)&&r.from===undefined){const day=dayNumber(r.starts);
  if(r.unit==='week'&&r.weekdays===undefined)r.weekdays=[WEEKDAYS[weekday(day)]];
  if(r.unit==='month'&&r.monthDay===undefined&&r.nthWeekday===undefined)r.monthDay=+r.starts.slice(8,10);}
 if(r.unit==='week'&&Array.isArray(r.weekdays)&&r.weekdays.every(d=>WEEKDAYS.includes(d))&&new Set(r.weekdays).size===r.weekdays.length)r.weekdays=WEEKDAYS.filter(d=>(r.weekdays as Weekday[]).includes(d));
 for(const k of['endTime','ends'])if(r[k]===undefined||r[k]===null||r[k]==='')delete r[k];
 return validateRepeatRule(r);
}

function nthDay(y:number,m:number,n:number,wd:number):number|null{
 const len=monthLength(y,m),first=Date.UTC(y,m-1,1)/DAY;
 if(n>0){const d=1+(wd-weekday(first)+7)%7+(n-1)*7;return d<=len?first+d-1:null;}
 const last=first+len-1;return last-(weekday(last)-wd+7)%7;
}
// Local dates in rule order with their 1-based index, starting near `fromDay` (indices stay exact).
function*dates(r:RepeatRule,fromDay:number):Generator<{day:number;index:number}>{
 const s=dayNumber(r.starts);
 if(r.unit==='day'){for(let k=Math.max(0,Math.floor((fromDay-s)/r.every));s+k*r.every<=LAST_DAY;k++)yield{day:s+k*r.every,index:k+1};return;}
 if(r.unit==='week'){
  const offsets=r.weekdays!.map(d=>WEEKDAYS.indexOf(d)),monday=s-weekday(s),span=7*r.every,firstCount=offsets.filter(o=>monday+o>=s).length;
  let p=Math.max(0,Math.floor((fromDay-monday)/span)),index=p===0?0:firstCount+(p-1)*offsets.length;
  for(;monday+p*span<=LAST_DAY;p++)for(const o of offsets){const day=monday+p*span+o;if(day<s||day>LAST_DAY)continue;yield{day,index:++index};}
  return;
 }
 const sy=+r.starts.slice(0,4),sm=+r.starts.slice(5,7);let index=0;
 for(let k=0;;k++){const months=sm-1+k*r.every,y=sy+Math.floor(months/12),m=months%12+1;if(y>9999)return;
  const len=monthLength(y,m),day=r.monthDay!==undefined?(r.monthDay===-1?Date.UTC(y,m-1,len)/DAY:r.monthDay<=len?Date.UTC(y,m-1,r.monthDay)/DAY:null):nthDay(y,m,r.nthWeekday!.n,WEEKDAYS.indexOf(r.nthWeekday!.weekday));
  if(day===null||day<s)continue;index++;if(day>=fromDay)yield{day,index};}
}
// The first occurrence strictly after `after` whose index exceeds `afterIndex`, or null when the rule has ended.
// A repeat from completion has no calendar: its first occurrence is the first at or after its start not yet past.
export function nextOccurrence(rule:RepeatRule,after:number,afterIndex=0):Occurrence|null{
 const r=validateRepeatRule(rule);
 if(r.from){const first=Math.max(dayNumber(r.starts),dayNumber(localDate(after,r.timeZone)));for(const day of[first,first+1]){const o=occurrenceOn(r,day,afterIndex+1);if(!o||o.at>after)return o;}return null;}
 for(const{day,index}of dates(r,dayNumber(localDate(after,r.timeZone))-1)){
  const o=occurrenceOn(r,day,index);if(!o)return null;if(o.at>after&&index>afterIndex)return o;
 }
 return null;
}
// The occurrence on a local day, or null where the rule has ended or the date is past the last supported instant.
function occurrenceOn(r:RepeatRule,day:number,index:number):Occurrence|null{
 if(day>(r.ends&&'on'in r.ends?dayNumber(r.ends.on):LAST_DAY)||index>(r.ends&&'after'in r.ends?r.ends.after:Infinity))return null;
 const at=localInstant(dateOf(day),r.time,r.timeZone);return timestamp(at)&&timestamp(ruleDue(r,at))?{at,index}:null;
}
export function nextAfterCompletion(rule:RepeatRule,completed:number,afterIndex:number):Occurrence|null{
 const r=validateRepeatRule(rule),date=localDate(completed,r.timeZone),day=dayNumber(date);
 if(r.unit!=='month')return occurrenceOn(r,day+r.every*(r.unit==='week'?7:1),afterIndex+1);
 const months=+date.slice(5,7)-1+r.every,y=+date.slice(0,4)+Math.floor(months/12),m=months%12+1;
 return y>9999?null:occurrenceOn(r,Date.UTC(y,m-1,Math.min(+date.slice(8,10),monthLength(y,m)))/DAY,afterIndex+1);
}
export function occurrenceEnd(rule:RepeatRule,at:number):number|null{
 if(rule.endTime===undefined)return null;const date=localDate(at,rule.timeZone);
 return localInstant(rule.endTime<=rule.time?dateOf(dayNumber(date)+1):date,rule.endTime,rule.timeZone);
}
// When a repeat occurrence is due (walk-through 2): its time is when it starts, so it is due by its end time, or by the
// end of its day (23:59 in the rule's zone) when it has none. A due date the person changed is their own.
const ruleDue=(rule:RepeatRule,at:number):number=>occurrenceEnd(rule,at)??localInstant(localDate(at,rule.timeZone),'23:59',rule.timeZone);
export function occurrenceDue(t:{due?:number|null;repeat?:Task['repeat']}):number|null|undefined{
 const r=t.repeat;return !r||t.due!==r.at?t.due:ruleDue(r.rule,r.at);
}
const ORDINALS:Record<number,string>={1:'1st',2:'2nd',3:'3rd',4:'4th',5:'5th',[-1]:'last'};
const dayName=(d:Weekday)=>DAY_NAMES[WEEKDAYS.indexOf(d)];
const list=(xs:string[])=>xs.length<2?xs.join(''):xs.slice(0,-1).join(', ')+' and '+xs[xs.length-1];
export const WORKDAYS:Weekday[]=['mon','tue','wed','thu','fri'];
// Weekdays and Yearly are stored as weekly on Monday to Friday and as every 12 months.
export function repeatKind(r:RepeatRule):'day'|'weekdays'|'week'|'month'|'year'{
 return r.from===undefined&&r.unit==='week'&&r.every===1&&r.weekdays!.join()===WORKDAYS.join()?'weekdays':r.unit==='month'&&r.every%12===0?'year':r.unit;
}
export function repeatLabel(r:RepeatRule):string{
 const kind=repeatKind(r),every=kind==='year'?r.every/12:r.every;
 return kind==='weekdays'?'Weekdays':every===1?{day:'Daily',week:'Weekly',month:'Monthly',year:'Yearly'}[kind]:`Every ${every} ${kind}s`;
}
// "Every 2 weeks on Friday at 09:00"
export function ruleText(r:RepeatRule):string{
 const year=repeatKind(r)==='year',month=MONTHS[+r.starts.slice(5,7)-1],n=year?r.every/12:r.every,name=year?'year':r.unit;
 const unit=repeatKind(r)==='weekdays'?'Every weekday':n===1?`Every ${name}`:`Every ${n} ${name}s`;
 const on=r.from?' after each completion':year?(r.monthDay!==undefined?(r.monthDay===-1?` on the last day of ${month}`:` on ${r.monthDay} ${month}`):` on the ${ORDINALS[r.nthWeekday!.n]} ${dayName(r.nthWeekday!.weekday)} of ${month}`):repeatKind(r)==='weekdays'?'':r.unit==='week'?` on ${list(r.weekdays!.map(dayName))}`:r.unit==='month'?(r.monthDay!==undefined?(r.monthDay===-1?' on the last day':` on day ${r.monthDay}`):` on the ${ORDINALS[r.nthWeekday!.n]} ${dayName(r.nthWeekday!.weekday)}`):'';
 const time=r.endTime===undefined?` at ${r.time}`:` from ${r.time} to ${r.endTime}`;
 const ends=!r.ends?'':'on'in r.ends?`, until ${dateText(r.ends.on)}`:r.ends.after===1?', once':`, ${r.ends.after} times`;
 return unit+on+time+ends;
}
export function occurrenceText(rule:RepeatRule,at:number,due=ruleDue(rule,at)):string{
 const z=rule.timeZone,end=occurrenceEnd(rule,at),day=localDate(due,z),startDay=localDate(at,z);
 const starts=`starts ${startDay===day?'':dateText(startDay)+', '}${hhmm(at,z)}${zoneName(at,z)===zoneName(due,z)?'':' '+zoneName(at,z)}`;
 const length=end===null||end!==due?'':` (${durationText(end-at)}${clockChanged(at,end,z)?', clocks change':''})`;
 return `${dateText(day)}, due by ${hhmm(due,z)} ${zoneName(due,z)} · ${starts}${length}`;
}

const open=(t:Task)=>t.state==='open'||t.state==='blocked';
export function validateTaskRepeat(input:unknown):void{
 if(input===undefined)return;
 if(!record(input)||Object.keys(input).some(k=>!['rule','series','index','at','skipped'].includes(k))||typeof input.series!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(input.series)||!int(input.index,1,Number.MAX_SAFE_INTEGER)||!timestamp(input.at)||input.skipped!==undefined&&input.skipped!==true)fail('invalid occurrence record.');
 validateRepeatRule((input as TaskRepeat).rule);
}
export function validateRepeatSeries(tasks:Task[]):void{
 const openSeries=new Set<string>(),seen=new Set<string>();
 for(const t of tasks){if(!t.repeat)continue;const key=t.repeat.series+' '+t.repeat.index;if(seen.has(key))fail('two tasks hold the same occurrence.');seen.add(key);
  if(open(t)){if(openSeries.has(t.repeat.series))fail('a repeat can have only one open occurrence.');openSeries.add(t.repeat.series);}}
}

const fingerprint=(p:Omit<RepeatPreview,'hash'>|RepeatPreview)=>digest([p.version,p.workspaceId,p.taskId,p.expected,p.proposal,p.first]);
function assertRepeatable(w:Workspace,t:Task|undefined):asserts t is Task{
 if(!t)throw new Error('Repeat task is missing.');
 if(w.nativeLive!==undefined||w.requiredFeatures?.includes('native-owner-commands-v1'))fail('the Mac app owns this workspace; set repeats there.');
 if(!open(t))fail('only an open task can repeat. Reopen it first.');
 if(t.completable===false)fail('a task that cannot be marked done cannot repeat.');
}
// Which series a new rule on this task joins. Its own series, numbered after the highest occurrence there, when the rule
// is unchanged or the series has no other occurrence; a changed rule on a series with history starts a new series
// (series null), so the new rule's numbering can never meet the old one's.
function seriesFor(w:Workspace,t:Task,rule:RepeatRule):{series:string|null;after:number}{
 const r=t.repeat;if(!r)return{series:null,after:0};
 let after=0,history=false;for(const x of w.tasks)if(x!==t&&x.repeat?.series===r.series){history=true;after=Math.max(after,x.repeat.index);}
 return history&&canonical(r.rule)!==canonical(rule)?{series:null,after:0}:{series:r.series,after};
}
// Setting a repeat makes this task the first occurrence at or after `now`; null stops repeating.
export function previewRepeat(input:Workspace,taskId:string,proposal:RepeatRule|null,now=Date.now()):RepeatPreview{
 const w=validate(input),t=w.tasks.find(t=>t.id===taskId);assertRepeatable(w,t);if(!timestamp(now))fail('invalid clock.');
 const rule=proposal===null?null:validateRepeatRule(proposal),first=rule&&nextOccurrence(rule,now-1,seriesFor(w,t,rule).after);
 if(rule&&!first)fail('this rule has no dates left. Change the start or the end.');
 const p={version:1 as const,workspaceId:w.id,taskId,expected:digest(w),proposal:rule,first};return{...p,hash:fingerprint(p)};
}
// keep (the beta, a person setting a repeat): the task stays as it was, due when its occurrence is due and not set aside.
export function applyRepeat(input:Workspace,p:RepeatPreview,keep=false):Workspace|null{
 const w=validate(input);if(p.version!==1||p.workspaceId!==w.id||p.hash!==fingerprint(p)||p.expected!==digest(w))throw new Error('Repeat review is stale or changed. Preview again.');
 const t=w.tasks.find(t=>t.id===p.taskId);assertRepeatable(w,t);
 if(p.proposal===null){if(!t.repeat)return null;delete t.repeat;return validate(w);}
 const rule=validateRepeatRule(p.proposal),first=p.first!;
 if(t.repeat&&canonical(t.repeat.rule)===canonical(rule)&&t.repeat.at===first.at)return null;
 setRepeat(t,rule,first,seriesFor(w,t,rule).series,keep);declareFeatures(w);return validate(w);
}
function setRepeat(t:Task,rule:RepeatRule,first:Occurrence,series:string|null,keep=false):void{
 t.repeat={rule,series:series??crypto.randomUUID(),index:first.index,at:first.at};t.due=keep?ruleDue(rule,first.at):first.at;if(keep)return;
 const dayStart=localInstant(localDate(first.at,rule.timeZone),'00:00',rule.timeZone);if(dayStart>t.holdUntil)t.holdUntil=dayStart;
}
export function setAgentRepeat(w:Workspace,t:Task,rule:RepeatRule|null,now:number,fresh:string):boolean{
 if(t.state!=='open'&&t.state!=='blocked'||t.completable===false)return false;
 if(rule===null){if(!t.repeat)return false;delete t.repeat;return true;}
 const r=validateRepeatRule(rule),{series,after}=seriesFor(w,t,r),first=nextOccurrence(r,now-1,after);if(!first)return false;setRepeat(t,r,first,series??fresh);return true;
}
// Agent seam: validates an agent's repeat object (defaults filled as for a person) and applies it.
export function applyAgentRepeat(input:Workspace,taskId:string,repeat:unknown,now=Date.now()):Workspace{
 const saved=applyRepeat(input,previewRepeat(input,taskId,repeat===null?null:normalizeRepeat(repeat,now),now));return saved??validate(input);
}

const COPIED=['parent','kind','completable','countsInRollups','title','action','context','tags','promisedTo','originSource','priority','estimate','estimateDuration','agentProject','assignedActorId','trackTime']as const;
// A UUID every device derives alike from one seed, for what applying the same agent record adds.
export const seededId=(seed:string):string=>{const h=digest(seed);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-${'89ab'[parseInt(h[16],16)&3]}${h.slice(17,20)}-${h.slice(20,32)}`;};
function nextTasks(w:Workspace,t:Task,next:Occurrence,id:string,holdUntil:number):Task[]{
 const copy=(x:Task,id:string,parent:string|null):Task=>{const c:Task={id,parent,title:'',action:'',context:'',priority:x.priority,estimate:x.estimate,due:null,state:'open',holdUntil:0,dependencies:[]};for(const k of COPIED)if(k!=='parent'&&x[k]!==undefined)(c as Record<string,unknown>)[k]=structuredClone(x[k]);return c;};
 const taken=new Set(w.tasks.map(x=>x.id)),free=(id:string):string=>{while(taken.has(id))id=seededId(id);return id;};
 const first:Task={...copy(t,free(id),t.parent),due:next.at,holdUntil,repeat:{rule:structuredClone(t.repeat!.rule),series:t.repeat!.series,index:next.index,at:next.at}},out:Task[]=[first];
 const steps=(from:string,to:string)=>{for(const x of w.tasks)if(x.parent===from&&x.state!=='dropped'&&x.archivedAt===undefined&&!x.repeat){const c=copy(x,free(seededId(to+':'+x.id)),to);out.push(c);steps(x.id,c.id);}};
 if(isMeeting(t))first.holdUntil=0;else steps(t.id,first.id);
 return out;
}
// What follows an occurrence completed or skipped at `at`, or null where the rule has ended.
export const nextFor=(r:TaskRepeat,at:number):Occurrence|null=>r.rule.from?nextAfterCompletion(r.rule,at,r.index):nextOccurrence(r.rule,Math.max(r.at,at),r.index);
// Called with the tasks a completion or skip just closed. Only the latest occurrence of a
// series generates, and never while another occurrence is open.
export function advanceRepeats(w:Workspace,taskIds:string[],at:number):void{
 for(const id of taskIds){
  const t=w.tasks.find(t=>t.id===id);if(!t?.repeat||t.state!=='done'&&!(t.state==='dropped'&&t.repeat.skipped))continue;const r=t.repeat;
  if(w.tasks.some(x=>x.repeat?.series===r.series&&(open(x)||x.repeat.index>r.index)))continue;
  const next=nextFor(r,at);if(!next)continue;
  const dayStart=localInstant(localDate(next.at,r.rule.timeZone),'00:00',r.rule.timeZone);
  w.tasks.splice(w.tasks.indexOf(t)+1,0,...nextTasks(w,t,next,seededId('repeat:'+t.id+':'+next.index),dayStart>at?dayStart:0));
 }
}
export function reopenRepeats(w:Workspace,taskIds:string[]):string[]{
 const removed:string[]=[];
 for(const id of taskIds){
  const t=w.tasks.find(t=>t.id===id),r=t?.repeat;if(!t||!r)continue;
  const next=w.tasks.find(x=>x!==t&&x.repeat?.series===r.series&&open(x));if(!next)continue;
  const latest=!w.tasks.some(x=>x.repeat?.series===r.series&&x.repeat.index>r.index&&x.repeat.index<next.repeat!.index),added=latest&&next.repeat!.index>r.index?untouched(w,t,next):null;
  if(!added)throw new Error(`“${t.title}” repeats and its next occurrence is already open${latest?' and has been used':''}. Complete or skip that one instead; reopening this one would leave two open.`);
  removed.push(...added);
 }
 return removed;
}
// The ids of next and its steps when each is still as it was added, else null. A step the person deleted is no use of it.
function untouched(w:Workspace,t:Task,next:Task):string[]|null{
 const r=next.repeat!,dayStart=localInstant(localDate(r.at,r.rule.timeZone),'00:00',r.rule.timeZone);
 const ids=new Set([next.id]);for(let more=true;more;){more=false;for(const x of w.tasks)if(x.parent!==null&&ids.has(x.parent)&&!ids.has(x.id)){ids.add(x.id);more=true;}}
 const expected=new Map(nextTasks({...w,tasks:w.tasks.filter(x=>!ids.has(x.id))},t,r,next.id,next.holdUntil===0?0:dayStart).map(x=>[x.id,x])),refers=(x:{taskId:string})=>ids.has(x.taskId);
 return [...ids].every(id=>{const x=w.tasks.find(x=>x.id===id),e=expected.get(id);return e&&canonical(x)===canonical(e);})
  &&!w.tasks.some(x=>x.dependencies.some(d=>ids.has(d)))&&!w.entries.some(refers)&&!(w.timer&&ids.has(w.timer.taskId))&&!(w.messages??[]).some(refers)&&!(w.drafts??[]).some(refers)
  &&!(w.taskOperations??[]).some(op=>op.changes.some(refers))&&!(w.archiveOperations??[]).some(refers)&&!(w.parentReviews??[]).some(refers)&&!(w.parentReviewQueue??[]).some(id=>ids.has(id))&&!w.agentAuthority?.grants.some(g=>g.root!==null&&ids.has(g.root))?[...ids]:null;
}

const RRULE_DAYS:Record<string,Weekday>={MO:'mon',TU:'tue',WE:'wed',TH:'thu',FR:'fri',SA:'sat',SU:'sun'},rday=(d:string):Weekday|undefined=>Object.hasOwn(RRULE_DAYS,d)?RRULE_DAYS[d]:undefined;
export function mapNativeRepeat(fields:{repeat_mode?:unknown;rrule?:unknown},scheduledStart:unknown):{rule:RepeatRule}|{reason:string}{
 const no=(reason:string)=>({reason});
 if(fields.repeat_mode==='after_completion')return no('It repeats a set time after you complete it. The web app repeats on calendar dates only.');
 if(fields.repeat_mode!=='fixed'||typeof fields.rrule!=='string')return no('Its repeat settings are incomplete.');
 const start=typeof scheduledStart==='string'?Date.parse(scheduledStart):NaN;
 if(!timestamp(start)||start%60000!==0)return no('It has no start on a whole minute.');
 const parts=new Map<string,string>();for(const part of fields.rrule.split(';')){const[k,v,...rest]=part.split('=');if(!k||!v||rest.length||parts.has(k))return no('Its rule is not in the supported form.');parts.set(k,v);}
 const unsupported=[...parts.keys()].find(k=>!['FREQ','INTERVAL','BYDAY','BYMONTHDAY','COUNT','UNTIL','WKST'].includes(k));if(unsupported)return no(`Its rule uses ${unsupported}, which the web app does not repeat.`);
 const freq=parts.get('FREQ'),unit=freq==='DAILY'?'day':freq==='WEEKLY'?'week':freq==='MONTHLY'?'month':undefined;if(!unit)return no(`It repeats ${(freq??'').toLowerCase()||'on an unknown schedule'}; the web app repeats daily, weekly or monthly.`);
 const every=parts.has('INTERVAL')?Number(parts.get('INTERVAL')):1;if(!int(every,1,MAX_EVERY)||parts.has('INTERVAL')&&String(every)!==parts.get('INTERVAL'))return no('Its interval is outside 1 to 1000.');
 const iso=new Date(start).toISOString(),rule:Record<string,unknown>={every,unit,time:iso.slice(11,16),timeZone:'UTC',starts:iso.slice(0,10)};
 const byday=parts.get('BYDAY')?.split(','),bymonthday=parts.get('BYMONTHDAY')?.split(',');
 if(unit==='day'&&(byday||bymonthday))return no('It filters a daily rule by day, which the web app does not repeat.');
 if(unit==='week'){if(bymonthday)return no('Its weekly rule names days of the month.');if(byday){if(byday.some(d=>!rday(d)))return no('Its weekly rule names a numbered or unknown weekday.');rule.weekdays=WEEKDAYS.filter(d=>byday.some(x=>rday(x)===d));if((rule.weekdays as Weekday[]).length!==byday.length)return no('Its weekly rule repeats a weekday.');}
  const wkst=parts.get('WKST');if(wkst&&wkst!=='MO'&&every>1&&!(!byday||byday.length===1&&rday(byday[0])===WEEKDAYS[weekday(Math.floor(start/DAY))]))return no('Its weeks start on a day other than Monday.');}
 else if(parts.has('WKST')&&!rday(parts.get('WKST')!))return no('Its week start is not a weekday.');
 if(unit==='month'){
  if(byday&&bymonthday||(byday?.length??1)>1||(bymonthday?.length??1)>1)return no('Its monthly rule names more than one day.');
  if(bymonthday){const d=Number(bymonthday[0]);if(!(int(d,1,31)||d===-1)||String(d)!==bymonthday[0])return no('Its day of the month is not 1 to 31 or the last day.');rule.monthDay=d;}
  if(byday){const m=/^(-1|\+?[1-5])(MO|TU|WE|TH|FR|SA|SU)$/.exec(byday[0]);if(!m)return no('Its monthly rule repeats on every such weekday, not one numbered weekday.');rule.nthWeekday={n:Number(m[1]),weekday:rday(m[2])!};}
 }
 if(parts.has('COUNT')&&parts.has('UNTIL'))return no('Its rule has both a count and an end date.');
 if(parts.has('COUNT')){const n=Number(parts.get('COUNT'));if(!int(n,1,MAX_COUNT)||String(n)!==parts.get('COUNT'))return no('Its count is outside 1 to 1000.');rule.ends={after:n};}
 if(parts.has('UNTIL')){const m=/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(parts.get('UNTIL')!);if(!m)return no('Its end date is not in UTC.');const date=`${m[1]}-${m[2]}-${m[3]}`;if(!civilDate(date))return no('Its end date is not a real date.');
  const last=`${m[4]}:${m[5]}:${m[6]}`>=rule.time+':00'?date:dateOf(dayNumber(date)-1);if(last<(rule.starts as string))return no('It ended before it started.');rule.ends={on:last};}
 try{return{rule:normalizeRepeat(rule)};}catch(e){return no(e instanceof Error?e.message:'Its rule could not be read.');}
}
