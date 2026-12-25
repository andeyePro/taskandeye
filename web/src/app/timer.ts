import{duration,message,on}from'./dom';
import{undoable,undoNotice}from'./undo';
import{timeKept}from'../record-undo';
import{browserDeviceId,changed,commit,core,local,render,requireWorkspaceView,timerView,workspaceView}from'./state';
import{type ManualPreview,appendManualTime,parseManualTime,previewManualTime}from'../manual-time';
import{type Entry,type Task,type Workspace,declareFeatures,deletableTimeEntry,deleteTimeEntry,elapsed,stopTimer,toggleTimer}from'../model';
import{planDuration}from'../estimate-duration';
import{loggedTotalLine,overEstimate}from'../time-log';
import{focusedTime}from'../focus-time';
import{named,timeOff}from'../time-off';
import{trueNow}from'../clock';
import{focusSession}from'./focus-time';
import{focusTimeOn}from'./focus-setting';
import{notePressed,timeAndIKeeps}from'./time-and-i';
import{taskLink}from'../navigation';
import{escapeHtml as esc}from'../plain-links';
import{transferTimer}from'../timer-reconcile';
import{localTime}from'../ui';
import{clockChanged,spanText}from'../repeats';
let stoppingActiveTimer=false;
const ADD_TIME='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="11" r="6"/><path d="M9 8v3l2 1.5M15.5 2.5v4M13.5 4.5h4"/></svg>';
const STOP='<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="6" y="6" width="8" height="8" rx="1"/></svg>';
const AWAY_STOP='Stop timer';
const two=(n:number):string=>String(n).padStart(2,'0');
// The beta reads time as a clock: 0:03, 12:40, 1:05:09.
const shown=(ms:number):string=>{const s=Math.floor(ms/1000),h=Math.floor(s/3600);return h?`${h}:${two(Math.floor(s/60)%60)}:${two(s%60)}`:`${Math.floor(s/60)}:${two(s%60)}`;};
// The beta shows the timed task's total, the number on its own pill, so the two never disagree; the classic page the run.
export function activeTimerDuration(now=trueNow()):string {
  const timer=local.workspace.timer;if(!timer)return '';
  try{return shown(elapsed(local.workspace,timer.taskId,core,now));}catch{return 'Current run unavailable. Export time for review.';}
}
function activeTimerPill(running:Task,onScreen:boolean):string {
  return `<section class="active-timer-pill" aria-label="Running timer" ${onScreen?'data-on-screen data-open-task':''}><button id="stop-active-timer" type="button" aria-label="${AWAY_STOP}" title="Stop timer" ${stoppingActiveTimer?'disabled':''}>${STOP}</button><a id="active-timer-task" href="${esc(taskLink(local.workspace.id,running.id))}" title="${esc(running.title)}">${esc(running.title)}</a><output id="active-timer-elapsed" aria-live="off">${esc(activeTimerDuration())}</output></section>`;
}
// The open task's own: the top bar shows it too while that task's pill is out of view, scrolled under the title row or behind the
// message box (conversation-beta.css hides it otherwise), so a running timer can always be seen and stopped.
export function placeActiveTimer():boolean {
  const pill=document.querySelector<HTMLElement>('.active-timer-pill[data-open-task]');if(!pill)return false;
  const own=document.querySelector<HTMLElement>('.focus #timer'),r=own?.getClientRects().length?own.getBoundingClientRect():null;
  const top=document.querySelector('.focus>.task-heading')?.getBoundingClientRect().bottom??0,box=document.querySelector('.focus>#message-form'),form=box?.getClientRects().length?box.getBoundingClientRect():null,over=!!r&&!!form&&form.left<r.right,bottom=over?Math.min(innerHeight,form.top):innerHeight;
  const shown=!!r&&r.bottom>top&&r.top<bottom;if(pill.hasAttribute('data-on-screen')===shown)return false;
  pill.toggleAttribute('data-on-screen',shown);return true;
}
export function activeTimerPanel(onScreen?:string):string {
  const timer=local.workspace.timer;if(!timer)return '';
  const running=local.workspace.tasks.find(t=>t.id===timer.taskId)!;
  return activeTimerPill(running,onScreen===timer.taskId);
  
}
type ManualDraft={start:string;end:string;startOffset:string;endOffset:string;preview?:ManualPreview;acceptOverlap:boolean;offsetEdited?:{start?:boolean;end?:boolean}};
export const manualDrafts=new Map<string,ManualDraft>();let savingManual=false;
const deviceOffset=(at:Date):string=>{const minutes=-at.getTimezoneOffset();return `${minutes<0?'-':'+'}${String(Math.floor(Math.abs(minutes)/60)).padStart(2,'0')}:${String(Math.abs(minutes)%60).padStart(2,'0')}`;};
// The offset this device's time zone had at a typed local date and time, so a clock change between
// start and end is handled without asking for UTC offsets (walkthrough minor).
const offsetAt=(local:string):string|null=>{const at=new Date(local);return Number.isNaN(at.getTime())?null:deviceOffset(at);};
const zoneName=():string=>Intl.DateTimeFormat().resolvedOptions().timeZone||'this device’s time zone';
const manualKey=(view:string,wid:string,id:string):string=>JSON.stringify([view,wid,id]);
function manualDraft(view:string,wid:string,id:string):ManualDraft {
  const key=manualKey(view,wid,id),existing=manualDrafts.get(key);if(existing)return existing;
  const offset=deviceOffset(new Date());
  const draft={start:'',end:'',startOffset:offset,endOffset:offset,acceptOverlap:false};manualDrafts.set(key,draft);return draft;
}
export function manualTimePanel(t:Task):string {
  const d=manualDraft(workspaceView,local.workspace.id,t.id),p=d.preview,overlap=p&&(p.overlaps||p.runningOverlap);
  // The beta names the zone in each picker's tooltip and keeps the other-zone offsets behind their own disclosure.
  const zone=` title="In ${esc(zoneName())} time"`;
  return `<details class="manual-time"><summary>${`${ADD_TIME}Add time`}</summary>${''}<form id="manual-time-form" data-manual-view="${esc(workspaceView)}" data-manual-workspace="${esc(local.workspace.id)}" data-manual-task="${esc(t.id)}" novalidate><fieldset ${savingManual?'disabled':''}><legend>Time for ${esc(t.title)}</legend><div class="field-pair"><label>Start date and time<input id="manual-start" data-manual-field="start" type="datetime-local" step="60" value="${esc(d.start)}"${zone} required></label></div><div class="field-pair"><label>End date and time<input id="manual-end" data-manual-field="end" type="datetime-local" step="60" value="${esc(d.end)}"${zone} required></label></div><details class="manual-time-zone"><summary>Worked in another time zone?</summary>${''}<div class="field-pair"><label>Start offset from UTC<input id="manual-start-offset" data-manual-field="startOffset" type="text" value="${esc(d.startOffset)}" placeholder="+01:00" required></label><label>End offset from UTC<input id="manual-end-offset" data-manual-field="endOffset" type="text" value="${esc(d.endOffset)}" placeholder="+01:00" required></label></div></details><button type="submit">Review time</button><section id="manual-review" aria-label="Time review">${p?`<p>${esc(duration(p.duration))} for ${esc(t.title)}</p>${''}<p>Start ${localTime(p.start)}<br>End ${localTime(p.end)}</p>${overlap?`<p>This overlaps ${p.overlaps} saved entr${p.overlaps===1?'y':'ies'}${p.runningOverlap?' and the running timer':''}. Totals add each interval; overlaps are not merged.</p><label class="prerequisite-row"><input id="manual-accept-overlap" type="checkbox" ${d.acceptOverlap?'checked':''}><span>Record this overlapping interval separately</span></label>`:''}<button id="manual-save" type="button" ${overlap&&!d.acceptOverlap?'disabled':''}>Record time</button>`:''}</section></fieldset></form></details>`;
}
// How long until the running time shown turns its next second: the open task's total when it is the task timed, else the run.
export function untilNextSecond(openId:string|undefined,now=trueNow()):number{
  const timer=local.workspace.timer;if(!timer)return 1000;
  let ms=now-timer.startedAt;try{if(openId===timer.taskId)ms=elapsed(local.workspace,openId,core,now);}catch{/* An unavailable total ticks with the run. */}
  return 1000-(ms%1000+1000)%1000;
}
export function trackedDuration(w:Workspace,id:string):string {try{return shown(elapsed(w,id,core));}catch{return 'Time total unavailable. Export time CSV to review the entries.';}}
const comparableEstimate=(t:Task):number|null=>t.estimateDuration!==undefined&&!planDuration(t.estimateDuration).estimated?null:t.estimate;
const estimated=(w:Workspace,id:string):number=>{const all=elapsed(w,id,core);return Math.max(0,all-focusedTime(w,id));};
export function loggedSummary(w:Workspace,t:Task):string {
 try{
  
  return loggedTotalLine(elapsed(w,t.id,core),focusedTime(w,t.id),w.timer?.taskId===t.id,comparableEstimate(t));
 }catch{return '';}
}
export function nothingLogged(w:Workspace,id:string):boolean {try{return !elapsed(w,id,core)&&w.timer?.taskId!==id;}catch{return false;}}
export function loggedOverEstimate(w:Workspace,t:Task):boolean {try{return overEstimate(estimated(w,t.id),comparableEstimate(t));}catch{return false;}}
const HERE_ICON='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/><circle class="counting-dot" cx="10" cy="10" r="3.8"/></svg>';
const AWAY_ICON='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="11.5" r="6"/><path d="M10 8.5v3l2 1.5M8 2.5h4M10 2.5v3M15 5.5l1 -1"/></svg>';
const OFF_ICON='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 2.5h4M10 2.5v3M6.1 7.3a6 6 0 0 0 8.4 8.3M8.6 5.7A6 6 0 0 1 15.8 13.2M3.5 3.5l13 13"/></svg>';
type PillState={kind:'away'|'here'|'rest'|'off';total:number;title:string;label:string};
const PILL_ICON:Record<PillState['kind'],string>={away:STOP,here:HERE_ICON,rest:AWAY_ICON,off:OFF_ICON};
export const offWords=(w:Workspace,id:string,by:string):string=>by===id?'switched off here':`switched off on “${named(w.tasks.find(t=>t.id===by)!)}”`;
function pillState(w:Workspace,id:string,now=trueNow()):PillState{
 let total=0;try{total=elapsed(w,id,core,now);}catch{/* The total reads as unavailable below. */}
 if(w.timer?.taskId===id)return{kind:'away',total,title:'Counting after you leave. Press to stop.',label:AWAY_STOP};
 const off=timeOff(w,id);
 if(off){const why=`Not tracking time: ${offWords(w,id,off.by)}`;return{kind:'off',total,title:`${why}. Press to change it in Settings.`,label:`${why}. Change it in Settings`};}
 const f=focusSession(),here=f?.taskId===id&&focusTimeOn();if(here)total+=Math.max(0,now-(f!.saved??f!.start));
 const elsewhere=w.timer&&w.tasks.find(t=>t.id===w.timer!.taskId)?.title;
 const title=elsewhere!=null?`The timer is counting on “${elsewhere}”. Working here stops it.`:here?'Counting while you’re here. Press to keep counting after you leave.':'Counts while you’re here. Press to keep counting after you leave.';
 // Log focused time off is only the counting by itself: the timer still starts when asked.
 if(!focusTimeOn())return{kind:'off',total,title:elsewhere!=null?title:'Not tracking time on this device: Log focused time is off in Settings. Press to count until you stop it.',label:'Start timer'};
 if(elsewhere==null&&timeAndIKeeps())return{kind:'rest',total,title:'Time&I is keeping time on this Mac. Press to count until you stop it.',label:'Start timer'};
 return here?{kind:'here',total,title,label:'Keep counting after you leave'}:{kind:'rest',total,title,label:'Start timer'};
}
const pillClass=(kind:PillState['kind']):string=>({away:' running',here:' focused',rest:'',off:' off'})[kind];
export function timerPill(w:Workspace,t:Task,attributes:string):string{
 const s=pillState(w,t.id),summary=loggedSummary(w,t);
 return `<button id="timer" type="button" class="timer-pill${pillClass(s.kind)}" data-timer-task="${esc(t.id)}" data-kind="${s.kind}" ${attributes} aria-label="${esc(s.label)}" title="${esc(s.title)}">${PILL_ICON[s.kind]}<output id="elapsed" aria-live="off"${summary?` title="${esc(summary)}"`:''}>${shown(s.total)}</output></button>`;
}
// Repaints the pill between redraws: focused time starts and stops with activity, not with a change to the workspace.
export function paintTimerPill():void{
 const pill=document.querySelector<HTMLButtonElement>('#timer.timer-pill');if(!pill||!local)return;
 const id=pill.dataset.timerTask,t=id&&local.workspace.tasks.find(x=>x.id===id);if(!t)return;
 const s=pillState(local.workspace,t.id);
 const keys=pill.dataset.keys&&pill.title.endsWith(')')?pill.title.slice(pill.title.lastIndexOf(' (')):'',title=s.title+keys;if(pill.title!==title)pill.title=title;
 if(pill.getAttribute('aria-label')!==s.label)pill.setAttribute('aria-label',s.label);
 if(pill.dataset.kind!==s.kind){pill.dataset.kind=s.kind;pill.className=`timer-pill${pillClass(s.kind)}`;pill.querySelector('svg')!.outerHTML=PILL_ICON[s.kind];}
 const output=pill.querySelector('output');if(output){const text=shown(s.total);if(output.textContent!==text)output.textContent=text;}
}
const timeLogOrigin=(e:Entry):string=>e.source==='time&i'?'From Time&I, where no time by hand or timer you pressed already counts':e.actor==='agent'?'By an agent, kept apart from your total':e.source==='next'?'From My next task':e.source==='manual'?'Recorded by hand':e.source==='focus'?'Focused time, logged automatically':e.nativeSource?'From the Mac app':'Timer';
// An entry over a clock change names both zones, for example "00:30 BST to 03:00 GMT".
const clockSpan=(e:Entry):string=>{const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;return zone&&clockChanged(e.start,e.end,zone)?` Clocks changed: <span class="clock-change">${esc(spanText(e.start,e.end,zone))}</span>.`:'';};
const timeLogRows=(t:Task):Entry[]=>local.workspace.entries.filter(e=>e.taskId===t.id).sort((a,b)=>b.start-a.start);
const timeLogLines=(rows:Entry[]):string=>rows.slice(0,20).map(e=>`<p data-time-entry="${esc(e.id)}">${localTime(e.start)}, ${esc(duration(e.end-e.start))}.${clockSpan(e)} ${timeLogOrigin(e)}.${deletableTimeEntry(e)?` <button type="button" id="delete-time-entry-${esc(e.id)}" data-delete-time-entry="${esc(e.id)}">Delete</button>`:''}</p>`).join('');
// The beta lists logged time in the task's History (the ⋯ menu), so Task details does not repeat it.
export function timeLogEntries(t:Task):string {const rows=timeLogRows(t);return rows.length?`<section class="time-log" aria-label="Logged time">${timeLogLines(rows)}</section>`:'';}
export function bindActiveTimer():void {
  const rendered=structuredClone(local.workspace.timer),renderedWorkspace=local.workspace.id,renderedView=workspaceView,renderedTimerView=timerView;
  for(const kind of ['transfer','finish']as const)on(kind==='transfer'?'transfer-active-timer':'finish-foreign-timer','click',async()=>{
    const captured=rendered,view=renderedView,wid=renderedWorkspace;if(!captured?.run||captured.run.ownerDeviceId===browserDeviceId)return;
    if(!confirm(kind==='transfer'?'End this reported run and start a new run here at the same instant? Sync is required to accept a shared transfer. Other browsers may need comparison later.':'Record this run’s end here? This does not send a stop command to another browser; compare copies before syncing.'))return;
    const at=trueNow();await commit(current=>{if(current.workspace.id!==wid||JSON.stringify(current.workspace.timer)!==JSON.stringify(captured))throw new Error('The timer changed; review it again.');if(kind==='transfer')current.workspace=transferTimer(current.workspace,core,browserDeviceId,at);else stopTimer(current.workspace,core,at);return{...current,dirty:true};},true,{view,timerForeignResolution:true});render();message(kind==='transfer'?'Transfer recorded locally. Sync to propose the shared update; both run identities are retained.':'Timer end recorded locally. Compare service data before sending a conflicting end.');
  });
  on('stop-active-timer','click',async()=>{
    if(stoppingActiveTimer||!rendered)return;
    const timer=rendered,workspaceId=renderedWorkspace,view=renderedView,expectedTimerView=renderedTimerView,at=trueNow();
    stoppingActiveTimer=true;const button=document.querySelector<HTMLButtonElement>('#stop-active-timer');if(button)button.disabled=true;
    try {
      await commit(current=>{
        if(current.workspace.id!==workspaceId||timerView!==expectedTimerView||current.workspace.timer?.taskId!==timer.taskId||current.workspace.timer.startedAt!==timer.startedAt)throw new Error('The running timer changed. Review it before stopping.');
        stopTimer(current.workspace,core,at);return {...current,dirty:true};
      },true,{view});
      render();message('Stopped counting. Saved on this device.');
    }finally{stoppingActiveTimer=false;const visible=document.querySelector<HTMLButtonElement>('#stop-active-timer');if(visible)visible.disabled=false;}
  });
}
export function bindTaskTimer():void {
  const manualForm=document.querySelector<HTMLFormElement>('#manual-time-form');
  if(manualForm){
    const view=manualForm.dataset.manualView!,wid=manualForm.dataset.manualWorkspace!,id=manualForm.dataset.manualTask!,key=manualKey(view,wid,id),draft=manualDraft(view,wid,id);
    manualForm.querySelectorAll<HTMLInputElement>('[data-manual-field]').forEach(input=>input.oninput=()=>{
      const field=input.dataset.manualField as 'start'|'end'|'startOffset'|'endOffset';draft[field]=input.value;draft.preview=undefined;draft.acceptOverlap=false;manualForm.querySelector('#manual-review')!.replaceChildren();
      // A typed offset stays; otherwise each offset follows the device's zone on the date entered.
      if(field==='startOffset'||field==='endOffset')draft.offsetEdited={...draft.offsetEdited,[field==='startOffset'?'start':'end']:true};
      else if(!draft.offsetEdited?.[field]){const offset=offsetAt(input.value),target=manualForm.querySelector<HTMLInputElement>(`#manual-${field}-offset`);if(offset){draft[field==='start'?'startOffset':'endOffset']=offset;if(target)target.value=offset;}}
    });
    on('manual-time-form','submit',()=>{
      if(savingManual)return;requireWorkspaceView(view);
      const start=parseManualTime(draft.start,draft.startOffset),end=parseManualTime(draft.end,draft.endOffset);
      draft.preview=previewManualTime(core,local.workspace,id,start,end);draft.acceptOverlap=false;render();(document.querySelector('.manual-time') as HTMLDetailsElement).open=true;
    });
    on('manual-accept-overlap','change',e=>{draft.acceptOverlap=(e.target as HTMLInputElement).checked;const save=manualForm.querySelector<HTMLButtonElement>('#manual-save');if(save)save.disabled=!draft.acceptOverlap;});
    on('manual-save','click',async()=>{
      if(savingManual)return;const preview=draft.preview;if(!preview)throw new Error('Review the interval before recording it.');
      savingManual=true;manualForm.querySelector('fieldset')!.disabled=true;let added=false;
      try{await commit(current=>{added=false;const workspace=appendManualTime(core,current.workspace,preview,draft.acceptOverlap);if(!workspace)return null;added=true;return {...current,workspace,dirty:true};},true,{view});
        manualDrafts.delete(key);render();message(added?'Time entry saved on this device.':'This time entry was already recorded.');
      }finally{savingManual=false;const visible=document.querySelector<HTMLFormElement>('#manual-time-form');if(visible)visible.querySelector('fieldset')!.disabled=false;}
    });
  }
  document.querySelectorAll<HTMLButtonElement>('[data-delete-time-entry]').forEach(button=>on(button.id,'click',async()=>{
    const id=button.dataset.deleteTimeEntry!,view=workspaceView,wid=local.workspace.id;
    if(!confirm('Delete this time entry? The logged total goes down by its length.'))return;
    const task=local.workspace.entries.find(e=>e.id===id)?.taskId??null,label='deleted a time entry';
    await undoable(label,task,current=>{if(current.workspace.id!==wid)throw new Error('Workspace changed. Review the entry again.');return {...current,workspace:deleteTimeEntry(current.workspace,id),dirty:true};},{publish:true,commit:{view},step:(before,after)=>({label,target:task,tasks:[],kept:timeKept(before,after)})});
    render();undoNotice('Time entry deleted.');
  }));
  // A timer started on the task My next task offers is logged with source 'next'.
  on('timer','click', async () => {
    const now = trueNow(), seen = structuredClone(local.workspace.timer), offered=document.querySelector<HTMLButtonElement>('#timer')?.dataset.timerSource==='next';
    await changed((w,t) => {toggleTimer(w,core,t!.id,browserDeviceId,seen,now);notePressed(w);if(offered&&w.timer?.taskId===t!.id){w.timer.source='next';declareFeatures(w);}},true,true);
  });
}
