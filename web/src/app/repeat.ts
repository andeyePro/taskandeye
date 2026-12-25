import{error,message,on}from'./dom';
import type{Local}from'../storage';
import{commit,core,local,render,requireWorkspaceView,saveQueue,selected,workspaceView}from'./state';
import{undoable,undoNotice}from'./undo';
import{openTaskPopover}from'../task-content-preferences';
import{WEEKDAYS,WORKDAYS,applyRepeat,repeatKind,localDate,mapNativeRepeat,normalizeRepeat,occurrenceDue,occurrenceText,previewRepeat,ruleText,type RepeatPreview,type RepeatRule,type Weekday}from'../repeats';
import{completionPreview,skipOccurrence}from'../completion';
import{nativeOriginalHistory}from'../native-original-history';
import{parseNativeBridge}from'../native-schema';
import{taskLink}from'../navigation';
import type{Task,Workspace}from'../model';
import{escapeHtml as esc}from'../plain-links';
// Slice D's beta styles load here, not from conversation.ts: unit tests bundle that file without a CSS loader.
import'./conversation-beta.css';
type Unit=RepeatRule['unit']|'year';
type Draft={view:string;chosen:boolean;every:string;unit:Unit;from:'due'|'completion';weekdays:Weekday[];monthMode:'day'|'nth';monthDay:string;nthN:string;nthWeekday:Weekday;time:string;endTime:string;starts:string;timeZone:string;ends:'never'|'on'|'after';endsOn:string;endsAfter:string;preview?:RepeatPreview};
const repeatDrafts=new Map<string,Draft>();
const key=()=>JSON.stringify([workspaceView,local.workspace.id,selected]);
const DAY_LABELS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],DAY_NAMES=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
// Beta: "…" stays open across the re-render each saved change makes.
const moreOpen=new Set<string>();
const deviceZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
// Beta: a new repeat starts from the task's deadline, so Weekly on a Friday 09:00 deadline is every Friday, due by 09:00
// (from 00:00 to 09:00; a midnight deadline ends the day before). The task keeps its deadline (N1).
const clockOf=(at:number,zone:string)=>new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at);
const dueBy=(d:Pick<Draft,'time'|'endTime'>)=>d.time==='00:00'&&d.endTime!=='';
const minutes=(hhmm:string)=>+hhmm.slice(0,2)*60+ +hhmm.slice(3);
// Weekdays is weekly on Monday to Friday; Yearly is every 12 months.
const kindOf=(d:Draft)=>d.from==='due'&&d.unit==='week'&&d.every==='1'&&d.weekdays.join()===WORKDAYS.join()?'weekdays':d.unit;
function draftFrom(rule:RepeatRule|undefined,view:string,deadline?:number|null):Draft{
 const zone=rule?.timeZone??deviceZone(),anchor=(!rule)&&typeof deadline==='number'?deadline:undefined,starts=rule?.starts??localDate(anchor===undefined?Date.now():anchor-60000,zone),today=WEEKDAYS[(new Date(starts+'T00:00:00Z').getUTCDay()+6)%7];
 const year=!!rule&&repeatKind(rule)==='year';
 return{view,chosen:!!rule,every:String(year?rule.every/12:rule?.every??1),unit:year?'year':rule?.unit??'week',from:rule?.from??'due',weekdays:rule?.weekdays??[today],monthMode:rule?.nthWeekday?'nth':'day',monthDay:String(rule?.monthDay??+starts.slice(8,10)),nthN:String(rule?.nthWeekday?.n??1),nthWeekday:rule?.nthWeekday?.weekday??today,time:rule?.time??(anchor===undefined?'09:00':'00:00'),endTime:rule?.endTime??(anchor===undefined?'':clockOf(anchor,zone)),starts,timeZone:zone,ends:rule?.ends?('on'in rule.ends?'on':'after'):'never',endsOn:rule?.ends&&'on'in rule.ends?rule.ends.on:'',endsAfter:rule?.ends&&'after'in rule.ends?String(rule.ends.after):'10'};
}
function ruleFrom(d:Draft):RepeatRule{
 const calendar=d.from==='due',monthly=d.unit==='month'||d.unit==='year';
 return normalizeRepeat({every:Number(d.every)*(d.unit==='year'?12:1),unit:d.unit==='year'?'month':d.unit,...(calendar?{}:{from:d.from}),...(calendar&&d.unit==='week'?{weekdays:d.weekdays}:{}),...(calendar&&monthly?d.monthMode==='day'?{monthDay:Number(d.monthDay)}:{nthWeekday:{n:Number(d.nthN),weekday:d.nthWeekday}}:{}),time:d.time,...(d.endTime?{endTime:d.endTime}:{}),timeZone:d.timeZone.trim(),starts:d.starts,...(d.ends==='on'?{ends:{on:d.endsOn}}:d.ends==='after'?{ends:{after:Number(d.endsAfter)}}:{})});
}
function macRepeat(w:Workspace,t:Task):ReturnType<typeof mapNativeRepeat>|null{
 if(!w.nativeImport)return null;
 try{const{bridge,source}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy),n=bridge.snapshot.nodes.find(n=>n.id===t.id);if(!n)return null;
  const fields=Object.fromEntries(nativeOriginalHistory(n,source).fields.slice(4).filter(f=>f.record).map(f=>[f.field,f.value]));
  return Object.keys(fields).length?mapNativeRepeat(fields,n.fields.scheduled_start):null;}catch{return null;}
}
const option=(value:string,label:string,chosen:string)=>`<option value="${esc(value)}" ${value===chosen?'selected':''}>${esc(label)}</option>`;
const fromChoice=(d:Draft)=>`<select id="repeat-from" aria-label="Repeat from" title="From the due date keeps a fixed schedule. From completion counts from the day you finish it.">${option('due','From the due date',d.from)}${option('completion','From completion',d.from)}</select>`;
// Beta: Never to Yearly saves on press; Weekly adds the day circles, then one time. The rest waits behind "…" and saves on change.
function betaForm(d:Draft,more:boolean):string{
 const unit=d.unit,plural=d.every!=='1',calendar=d.from==='due',kind=kindOf(d),units=[['never','Never'],['day','Daily'],['weekdays','Weekdays'],['week','Weekly'],['month','Monthly'],['year','Yearly']]as const;
 const segments=`<div class="property-segments repeat-units" role="group" aria-label="Repeat">${units.map(([u,name])=>`<button type="button" data-repeat-unit="${u}" aria-pressed="${u==='never'?!d.chosen:d.chosen&&kind===u}">${name}</button>`).join('')}</div>`;
 const days=d.chosen&&unit==='week'&&calendar?`<div class="plan-days" role="group" aria-label="On">${WEEKDAYS.map((day,i)=>`<button type="button" data-repeat-weekday="${day}" aria-pressed="${d.weekdays.includes(day)}" aria-label="${DAY_NAMES[i]}" title="${DAY_NAMES[i]}">${DAY_NAMES[i][0]}</button>`).join('')}</div>`:'';
 const month=unit!=='month'&&unit!=='year'||!calendar?'':`<select id="repeat-month-mode" aria-label="On" title="A month without that day is skipped. Choose Last day for month ends.">${option('day','A day of the month',d.monthMode)}${option('nth','A weekday, such as the 2nd Friday',d.monthMode)}</select>${d.monthMode==='day'?`<select id="repeat-month-day" aria-label="Day">${Array.from({length:31},(_,i)=>option(String(i+1),String(i+1),d.monthDay)).join('')}${option('-1','Last day',d.monthDay)}</select>`:`<select id="repeat-nth" aria-label="Which">${[['1','1st'],['2','2nd'],['3','3rd'],['4','4th'],['5','5th'],['-1','Last']].map(([v,l])=>option(v,l,d.nthN)).join('')}</select><select id="repeat-nth-weekday" aria-label="Weekday">${WEEKDAYS.map((day,i)=>option(day,DAY_LABELS[i],d.nthWeekday)).join('')}</select>`}`;
 const ends=`<select id="repeat-ends" aria-label="Ends">${option('never','Never ends',d.ends)}${option('on','Ends on a date',d.ends)}${option('after','Ends after a number of times',d.ends)}</select>${d.ends==='on'?`<input id="repeat-ends-on" type="date" aria-label="Last date" title="Last date" value="${esc(d.endsOn)}">`:d.ends==='after'?`<input id="repeat-ends-after" type="number" min="1" max="1000" step="1" aria-label="Times" title="Times" value="${esc(d.endsAfter)}">`:''}`;
 return `<form id="repeat-form" novalidate>${segments}${days}${d.chosen?`<input id="repeat-time" type="time" aria-label="${dueBy(d)?'By':'At'}" title="${dueBy(d)?'By':'At'}" value="${esc(dueBy(d)?d.endTime:d.time)}">${fromChoice(d)}`:''}<details class="repeat-more" ${more?'open':''}><summary aria-label="More repeat options" title="More repeat options">…</summary><div class="repeat-more-body"><span class="repeat-every"><input id="repeat-every" type="number" min="1" max="1000" step="1" aria-label="Every" title="Every" value="${esc(d.every)}"><span>${{day:plural?'days':'day',week:plural?'weeks':'week',month:plural?'months':'month',year:plural?'years':'year'}[unit]}</span></span>${month}<input id="repeat-end-time" type="time" aria-label="Until" title="Until" value="${esc(d.endTime)}"><input id="repeat-starts" type="date" aria-label="Starting" title="Starting" value="${esc(d.starts)}"><input id="repeat-zone" aria-label="Time zone" title="Time zone" value="${esc(d.timeZone)}" autocomplete="off" spellcheck="false">${ends}</div></details></form>`;
}
// The body of the Repeat section without its heading, for a surface that supplies its own (the beta's repeat chip).
export function repeatPopoverBody(w:Workspace,t:Task):string{
 const d=repeatDrafts.get(key()),r=t.repeat,open=t.state==='open'||t.state==='blocked',mac=macRepeat(w,t);
 const next=r&&!open?w.tasks.find(x=>x.repeat?.series===r.series&&x.repeat.index>r.index&&(x.state==='open'||x.state==='blocked')):undefined;
 const occurrence=!r?'':`<p class="repeat-occurrence">${open?'This one':r.skipped?'Skipped':t.state==='done'?'Done':'Abandoned, so the repeat stopped'}: <time>${esc(occurrenceText(r.rule,r.at,occurrenceDue(t)??undefined))}</time>.${next?` Next: <a class="repeat-next" href="${esc(taskLink(w.id,next.id))}">${esc(occurrenceText(next.repeat!.rule,next.repeat!.at,occurrenceDue(next)??undefined))}</a>.`:''}</p>`;
 const macText=!mac?'':'rule'in mac?`<p class="repeat-mac">The Mac app repeats this: ${esc(ruleText(mac.rule))} (UTC). ${open?'<button id="repeat-use-mac" type="button">Use the Mac repeat here</button>':''}</p>`:`<p class="repeat-mac">The Mac app’s repeat stays on record only. ${esc(mac.reason)}</p>`;
 // Beta: the controls at once, filled from the current rule until an edit starts a draft; a finished one says only what became of it.
 return `${r&&!open?occurrence:''}${macText}${open?`<div class="repeat-editor">${betaForm(d??draftFrom(r?.rule,workspaceView,t.due??t.hardDeadline),moreOpen.has(key()))}</div>${r?'<button id="repeat-skip" type="button" title="Skip this one: it is marked Abandoned and the next one is added. Undo brings it back."><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l7 5-7 5zM15 5v10"/></svg>Skip this one</button>'+(''):''}`:''}`;
 
}
export function bindRepeat():void{
 if(!selected)return;const k=key(),id=selected,view=workspaceView;
 const draft=()=>{let d=repeatDrafts.get(k);if(!d){const t=local.workspace.tasks.find(t=>t.id===id);d=draftFrom(t?.repeat?.rule,view,t&&(t.due??t.hardDeadline));repeatDrafts.set(k,d);}return d;};
 const edited=()=>{const d=draft();if(d){delete d.preview;document.getElementById('repeat-preview')?.remove();}return d;};
 const start=(rule?:RepeatRule)=>{repeatDrafts.set(k,draftFrom(rule,view));render();document.getElementById('repeat-every')?.focus();};
 on('repeat-edit','click',()=>start(local.workspace.tasks.find(t=>t.id===id)?.repeat?.rule));
 on('repeat-use-mac','click',()=>{const t=local.workspace.tasks.find(t=>t.id===id),mac=t&&macRepeat(local.workspace,t);if(mac&&'rule'in mac)start(mac.rule);});
 const fields={'repeat-every':'every','repeat-time':'time','repeat-end-time':'endTime','repeat-starts':'starts','repeat-zone':'timeZone','repeat-ends-on':'endsOn','repeat-ends-after':'endsAfter','repeat-month-day':'monthDay','repeat-nth':'nthN','repeat-nth-weekday':'nthWeekday'}as const;
 for(const[field,name]of Object.entries(fields))on(field,field.startsWith('repeat-month')||field.startsWith('repeat-nth')?'change':'input',e=>{const d=edited();if(d)(d as Record<string,unknown>)[(name==='time')&&dueBy(d)?'endTime':name]=(e.target as HTMLInputElement).value;});
 for(const[field,name]of[['repeat-unit','unit'],['repeat-from','from'],['repeat-month-mode','monthMode'],['repeat-ends','ends']]as const)on(field,'change',e=>{const d=edited();if(d){(d as Record<string,unknown>)[name]=(e.target as HTMLSelectElement).value;render();}});
 on('repeat-every','change',()=>{if(repeatDrafts.has(k))render();});
 document.querySelectorAll<HTMLInputElement>('input[data-repeat-weekday]').forEach(box=>box.onchange=()=>{const d=edited();if(!d)return;const day=box.dataset.repeatWeekday as Weekday;d.weekdays=box.checked?[...d.weekdays,day]:d.weekdays.filter(x=>x!==day);});
 // Beta: each choice and the trash apply at once; preview and apply run against the same workspace. The chips show the result.
 // The first occurrence is the first not yet over, so a deadline later today stays today.
 const stopRepeat=(change:(current:Local)=>Local|null)=>undoable(w=>`stopped “${w.tasks.find(t=>t.id===id)?.title??''}” repeating`,id,change,{publish:true,commit:{view},repeats:true});
 const apply=async(rule:RepeatRule|null,focus='')=>{await saveQueue;requireWorkspaceView(view);const from=Date.now()-(rule?.endTime===undefined?0:(minutes(rule.endTime)-minutes(rule.time)+(rule.endTime<=rule.time?1440:0))*60000);const change=(current:Local)=>{const workspace=applyRepeat(current.workspace,previewRepeat(current.workspace,id,rule,from),true);return workspace?{...current,workspace,dirty:true}:null;};await(rule?commit(change,true,{view}):stopRepeat(change));repeatDrafts.delete(k);render();
  if(!rule)undoNotice('This task no longer repeats.');else if(focus)document.querySelector<HTMLElement>(focus)?.focus({preventScroll:true});};
 const save=(focus:string)=>{const d=draft();if(!d?.chosen||d.ends==='on'&&!d.endsOn)return;return apply(ruleFrom(d),focus);};
 on('repeat-form','submit',async()=>{const d=draft();if(!d)return;await save('#'+((document.activeElement as HTMLElement|null)?.id||'repeat-every'));});
 document.querySelector('.repeat-more')?.addEventListener('toggle',e=>{if((e.target as HTMLDetailsElement).open)moreOpen.add(k);else moreOpen.delete(k);});
document.querySelectorAll<HTMLButtonElement>('[data-repeat-unit]').forEach(button=>button.onclick=()=>{const d=draft(),u=button.dataset.repeatUnit as Unit|'never'|'weekdays';if(!d)return;
   if(u==='never'){if(d.chosen)void apply(null).catch(error);return;}
   // Weekdays is Weekly on Monday to Friday from the due date; Weekly after it goes back to the start date's day.
   if(u==='weekdays')Object.assign(d,{unit:'week',every:'1',weekdays:[...WORKDAYS],from:'due'});else{if(u==='week'&&kindOf(d)==='weekdays')d.weekdays=[WEEKDAYS[(new Date(d.starts+'T00:00:00Z').getUTCDay()+6)%7]];d.unit=u;}
   d.chosen=true;void save(`[data-repeat-unit="${u}"]`)?.catch(error);});
document.querySelectorAll<HTMLButtonElement>('button[data-repeat-weekday]').forEach(button=>button.onclick=()=>{const d=draft(),day=button.dataset.repeatWeekday as Weekday;if(!d)return;const days=d.weekdays.includes(day)?d.weekdays.filter(x=>x!==day):[...d.weekdays,day];if(!days.length)return;d.weekdays=days;void save(`[data-repeat-weekday="${day}"]`)?.catch(error);});
for(const field of [...Object.keys(fields),'repeat-from','repeat-month-mode','repeat-ends'])on(field,'change',()=>save('#'+field));
 on('repeat-remove','click',()=>apply(null));
 on('repeat-cancel','click',()=>{repeatDrafts.delete(k);render();document.getElementById('repeat-edit')?.focus({preventScroll:true});});
 on('repeat-confirm','click',async()=>{const d=repeatDrafts.get(k);if(!d?.preview)return;const p=d.preview;const change=(current:Local)=>{const workspace=applyRepeat(current.workspace,p);return workspace?{...current,workspace,dirty:true}:null;};await(p.proposal?commit(change,true,{view}):stopRepeat(change));repeatDrafts.delete(k);render();document.getElementById('repeat-edit')?.focus({preventScroll:true});if(p.proposal)message('Repeat saved on this device.');else undoNotice('This task no longer repeats.');});
 on('repeat-skip','click',async()=>{requireWorkspaceView(view);let next='';await undoable(w=>`skipped “${w.tasks.find(t=>t.id===id)?.title??''}”`,id,current=>{const workspace=skipOccurrence(core,current.workspace,completionPreview(current.workspace,id));const n=workspace.tasks.find(t=>t.repeat&&t.repeat.series===current.workspace.tasks.find(x=>x.id===id)?.repeat?.series&&t.state==='open'&&t.id!==id);next=n?occurrenceText(n.repeat!.rule,n.repeat!.at,occurrenceDue(n)??undefined):'';return{...current,workspace,dirty:true};},{publish:true,commit:{view},repeats:true});const properties=document.getElementById('task-properties');if(properties)openTaskPopover(properties,null);render();undoNotice(next?`Skipped. Next: ${next}.`:'Skipped. This repeat has no more dates.');});
}
