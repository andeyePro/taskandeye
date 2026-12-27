import type{Workspace}from'../model';
import{endFocus,focusRoots,focusScope,leftToOthers,markBreakIn,startFocus}from'../focus';
import{assignedAway,deviceNeeds,doableHere,dueOutside,elsewhereText,finishedParents,hereNames,holdingUp,inFocus,needText,nextCandidates,nextWaits,setFocusIds,shortWhen,type NextCandidate}from'../priority-navigation';
import{focusLeft,focusLeftText,type FocusLeft}from'../focus-left';
import{offerable}from'../energy';
import{currentStrategy}from'../strategy';
import{quickNow}from'../quick-first';
import{unkeptOwnerTasks}from'./agent-exchange';
import{nextConversation,unreadAnswer}from'./browser-agent-connection';
import{agentName}from'./agent-connections';
import{agentOf,taskAssignee}from'../agent-exchange';
import{taskEditorDraftIDs}from'./task-editor';
import{escapeHtml as esc}from'../plain-links';
import{commit,core,local,render,resetSearchView,selectTask,workspaceView}from'./state';
import{error,message}from'./dom';
import{undoable,undoNotice}from'./undo';
import{focusKept}from'../record-undo';
import{localInputValue,parseLocalInput}from'./local-date-input';
import{openDecks,reviewPending}from'./decks';
import'./focus.css';

const TARGET='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="5.5"/><circle cx="10" cy="10" r="1.8"/><path d="M10 2v3M10 15v3M2 10h3M15 10h3"/></svg>';
export const FOCUS_ICON='<circle cx="10" cy="10" r="5.5"/><circle cx="10" cy="10" r="1.5"/><path d="M10 2v3M10 15v3M2 10h3M15 10h3"/>';
const name=(t:{title:string}|undefined):string=>t?t.title.trim().split('\n')[0]||'Untitled task':'';
let timer:number|undefined,ending=false,unfocusedOpen=false;
// Run before each draw and each press of Next: limits Next to the focus, ends one whose time has come or whose task has closed, and sets the timer for its end.
export function syncFocus(now:number):void{
 
 const w=local.workspace,scope=focusScope(w,now);
 setFocusIds(scope?.ids??null,scope?.first);if(!scope)unfocusedOpen=false;checkSaid(now);
 clearTimeout(timer);timer=undefined;
 if(scope?.until!==undefined)timer=window.setTimeout(()=>render(),Math.min(scope.until-now,2**31-1)+50);
 if(!w.focus||scope||ending)return;
 const task=w.tasks.find(t=>t.id===w.focus?.taskId);ending=true;
 void commit(c=>endFocus(c.workspace)?{...c,dirty:true}:null,false,{view:workspaceView}).then(()=>{message(task?`Focus on ${name(task)} ended`:'Focus ended');render();}).catch(error).finally(()=>{ending=false;});
}
export async function stopFocus():Promise<void>{
 const label=(w:Workspace)=>{const names=focusRoots(w.focus).map(id=>w.tasks.find(t=>t.id===id)).filter(t=>!!t);return `ended the focus${names.length?` on “${name(names[0])}”`:''}`;},target=local.workspace.focus?.taskId??null;
 await undoable(label,target,c=>endFocus(c.workspace)?{...c,dirty:true}:null,{commit:{view:workspaceView},step:before=>({label:label(before),target,tasks:[],kept:focusKept(before)})});
 syncFocus(Date.now());render();undoNotice('Focus ended.');
}
const dueBeforeEnd=(w:Workspace,scope:{ids:ReadonlySet<string>;until?:number},now:number)=>dueOutside(core,w,taskEditorDraftIDs(),now,unkeptOwnerTasks(),currentStrategy().deadlineMargin,nextConversation(),scope.ids,scope.until);
// "2 to do first", and where when none of them can be done on this device.
function doFirst(w:Workspace,scope:{queue?:number;ids:ReadonlySet<string>}):string{
 if(!scope.queue)return '';
 const queued=(w.focus?.queue??[]).map(id=>w.tasks.find(t=>t.id===id)).filter((t):t is NonNullable<typeof t>=>!!t&&t.state!=='done'&&t.state!=='dropped'),needs=deviceNeeds(w),here=hereNames(),away=queued.filter(t=>!doableHere(needs(t),here)),where=[...new Set(away.flatMap(t=>needs(t)))];
 return `${queued.length} to do first${away.length===queued.length&&where.length?` on ${needText(where,w)}`:''}`;
}
export function reviewChip():string{
 return (reviewPending())?`<button id="decks-chip" class="toolbar-icon focus-chip" type="button" title="Back to the review" aria-label="Back to the review">${TARGET}<span class="focus-name">Review</span></button>`:'';
}
// Under the focused tasks: the twisty that shows the whole tree, the focus in it marked, open or not on this device only, and at the
// bottom of the list what else the focus has (its end, the tasks to do first, what falls due outside it before it ends) and Defocus.
export const unfocusedShown=():boolean=>unfocusedOpen;
// Show in outline on a task outside the focus opens the twisty.
export const showUnfocused=():void=>{unfocusedOpen=true;};
export function unfocusedTwisty(n:number):string{
 if(!n)return '';const label=`${n} unfocused`;
 return `<button type="button" id="focus-unfocused" class="focus-unfocused" aria-expanded="${unfocusedOpen}" aria-label="${unfocusedOpen?'Hide':'Show'} ${label} tasks" title="${unfocusedOpen?'Hide':'Show'} every task, the focus marked"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5 16 10 6 16.5z"/></svg><span>${label}</span></button>`;
}
const OTHERS_KEY='taskandeye-focus-others-v1';
let othersOpen=false;try{othersOpen=globalThis.localStorage?.getItem(OTHERS_KEY)==='open';}catch{/* Closed. */}
export const othersShown=():boolean=>othersOpen;
export function showOthers(open=true):void{othersOpen=open;try{if(open)localStorage.setItem(OTHERS_KEY,'open');else localStorage.removeItem(OTHERS_KEY);}catch{/* Kept for this page. */}}
export function othersInFocus(tasks:readonly Workspace['tasks'][number][]):ReadonlySet<string>{
 const w=local.workspace;if(!tasks.some(t=>assignedAway(w,t)))return new Set();
 const waits=nextWaits(core,w,taskEditorDraftIDs(),Date.now(),0,unkeptOwnerTasks(),currentStrategy().deadlineMargin,nextConversation());
 return leftToOthers(tasks,t=>assignedAway(w,t)&&waits.has(t.id)&&!unreadAnswer(t.id));
}
export function othersTwisty(tasks:readonly Workspace['tasks'][number][]):string{
 if(!tasks.length)return '';
 const names=[...new Set(tasks.map(t=>{const persona=agentOf(taskAssignee(t));return persona?agentName(persona,t.id,false):null;}))],who=names.length===1&&names[0]||'others';
 return `<button type="button" id="focus-others" class="focus-unfocused" aria-expanded="${othersOpen}" title="${othersOpen?'Hide':'Show'} the tasks here that are with ${esc(who)}: Next leaves them out"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5 16 10 6 16.5z"/></svg><span>With ${esc(who)} (${tasks.length})</span></button>`;
}
export function focusFoot(w:Workspace):string{
 const now=Date.now(),scope=focusScope(w,now);if(!scope)return '';
 const out=dueBeforeEnd(w,scope,now),about=[scope.until===undefined?'':`Until ${shortWhen(scope.until,now,undefined,true)}`,doFirst(w,scope),scope.urgent?`${scope.urgent} urgent outside focus`:''].filter(Boolean).join(' · ');
 return `<div class="focus-foot" role="group" aria-label="Focus">${about?`<p class="focus-about">${esc(about)}</p>`:''}${out.length?`<details class="focus-due"><summary>${out.length} ${scope.until===undefined?'overdue':'due before focus ends'}</summary>${out.map(x=>`<button type="button" data-focus-open="${esc(x.task.id)}">${esc(name(x.task))} · ${esc(x.why)}</button>`).join('')}</details>`:''}<button type="button" id="focus-end" class="focus-end">Defocus</button></div>`;
}
function leftNow(now:number):FocusLeft[]|null{
 const w=local.workspace,ids=focusScope(w,now)?.ids;if(!ids)return null;
 const drafts=taskEditorDraftIDs(),unkept=unkeptOwnerTasks(),{deadlineMargin}=currentStrategy(),conversation=nextConversation();
 const ready=[...nextCandidates(core,w,drafts,now,0,quickNow(now),unkept,deadlineMargin,conversation),...finishedParents(w,now,core).map(task=>({task}))];
 if(offerable(w,ready,now).offers.length)return null;
 return focusLeft(w,{ids,waits:nextWaits(core,w,drafts,now,0,unkept,deadlineMargin,conversation),tired:new Set(ready.map(c=>c.task.id)),conversation,now});
}
function leftText(left:readonly FocusLeft[],now:number):string{
 const w=local.workspace,holding=holdingUp(w,[],nextWaits(core,w,taskEditorDraftIDs(),now,0,unkeptOwnerTasks(),currentStrategy().deadlineMargin,nextConversation()),now);
 return `${focusLeftText(left,now)}${holding?` ${holding.text}.`:''}`;
}
// The line on screen, taken away by the draw that finds it no longer true: an agent answered, a hold ended.
let said:{element:Element;text:string}|null=null;
function checkSaid(now:number):void{
 if(!said)return;
 if(!said.element.isConnected){said=null;return;}
 const left=leftNow(now);if(left?.length&&leftText(left,now)===said.text)return;
 said=null;document.getElementById('notice')?.replaceChildren();
}
const focusName=():string=>{const roots=focusRoots(local.workspace.focus),t=roots.length===1?local.workspace.tasks.find(t=>t.id===roots[0]):undefined;return t?name(t):'this focus';};
export function offerFocusLeft(now:number,urgent:readonly NextCandidate[]):boolean{
 const notice=document.getElementById('notice'),left=leftNow(now);if(!notice||!left)return false;
 const text=left.length?leftText(left,now):`Nothing left in ${focusName()}`,warning=urgent.length?elsewhereText(local.workspace,urgent,now):'';
 notice.innerHTML=`<span class="focus-left-text" title="${esc(text)}">${esc(text)}</span><div class="next-prompt-actions">${left.length?'<button type="button" id="focus-left-show" aria-expanded="false" aria-controls="focus-left">See them</button>':''}<button type="button" id="end-focus">Leave the focus</button>${warning?`<button type="button" id="focus-left-urgent" title="${esc(warning)}" aria-label="${esc(warning)}">${urgent.length} urgent${urgent.every(c=>!inFocus(c.task.id))?' outside':''}</button>`:''}</div><button type="button" aria-label="Dismiss notice">×</button>${left.length?`<ul id="focus-left" aria-label="Left in this focus" hidden>${left.map(x=>`<li><button type="button" data-focus-left="${esc(x.task.id)}"><span>${esc(name(x.task))}</span> <small>${esc(x.why)}</small></button></li>`).join('')}</ul>`:''}`;
 said=left.length?{element:notice.firstElementChild!,text}:null;
 const find=<T extends HTMLElement>(q:string)=>notice.querySelector<T>(q),close=()=>notice.replaceChildren(),show=find('#focus-left-show'),list=find('#focus-left');
 const open=(on:boolean)=>{list!.hidden=!on;show!.setAttribute('aria-expanded',String(on));};
 if(show&&list){
  // Safari does not focus a button it clicks, and Escape is heard from here.
  show.onclick=()=>{open(list.hidden!==false);show.focus();};
  list.onclick=e=>{const id=(e.target as Element).closest<HTMLElement>('[data-focus-left]')?.dataset.focusLeft;if(id){open(false);resetSearchView();selectTask(id);}};
  notice.onkeydown=e=>{if(e.key==='Escape'&&list.isConnected&&!list.hidden){e.stopPropagation();open(false);show.focus();}};
 }
 const end=find('#end-focus'),warn=find('#focus-left-urgent');
 if(end)end.onclick=()=>{close();void stopFocus().catch(error);};
 if(warn)warn.onclick=()=>{close();resetSearchView();selectTask(urgent[0].task.id);};
 find('[aria-label="Dismiss notice"]')!.onclick=close;
 return true;
}
// A focus already on takes the tasks in beside its own, keeping when it began; none on, they start one.
function begin(taskIds:readonly string[],end:number|undefined,queue:readonly string[]):void{
 void commit(c=>{if(!taskIds.every(id=>c.workspace.tasks.some(t=>t.id===id)))throw Error('This task is unavailable.');const f=c.workspace.focus;startFocus(c.workspace,f?[...focusRoots(f),...taskIds]:taskIds,f?f.startedAt:Date.now(),end,f?[...new Set([...f.queue??[],...queue])]:queue);return{...c,dirty:true};},false,{view:workspaceView}).then(()=>{syncFocus(Date.now());render();}).catch(error);
}
// The sheet for one task or several (a selection in the list). With a focus on it adds them to it, or changes its end when they are all in it already.
export function openFocusSheet(ids:string|readonly string[]):void{
 const w=local.workspace,tasks=[...new Set(typeof ids==='string'?[ids]:ids)].flatMap(id=>w.tasks.filter(t=>t.id===id));if(!tasks.length||document.querySelector('dialog[open]'))return;
 const taskIds=tasks.map(t=>t.id),f=focusScope(w,Date.now())?w.focus:undefined,roots=focusRoots(f),change=!!f&&taskIds.every(id=>roots.includes(id));
 const restore=document.activeElement as HTMLElement|null,d=document.createElement('dialog');
 const soon=new Date(Date.now()),first=f?.until??new Date(soon.getFullYear(),soon.getMonth(),soon.getDate(),soon.getHours()+2).getTime();
 const shown=tasks.slice(0,5).map(t=>`<li>${esc(name(t))}</li>`).join('')+(tasks.length>5?`<li>and ${tasks.length-5} more</li>`:'');
 d.id='focus-dialog';d.setAttribute('aria-labelledby','focus-heading');
 d.innerHTML=`<form method="dialog" novalidate><h2 id="focus-heading">${f&&!change?'Add to focus':'Focus'}</h2>${tasks.length===1?`<p class="focus-task">${esc(name(tasks[0]))}</p>`:`<ul class="focus-task">${shown}</ul>`}
  <p class="focus-scope">The list and Next show ${tasks.length===1?'this task, its steps,':'these tasks, their steps,'} and anything that blocks them${f&&!change?', beside what is in focus now':''}.</p>
  <label><input type="checkbox" id="focus-decks"> Clear the decks</label>
  <label><input type="checkbox" id="focus-until-on"${f?.until!==undefined?' checked':''}> Until</label>
  <input type="datetime-local" id="focus-until" aria-label="Focus until" value="${esc(localInputValue(first))}"${f?.until!==undefined?'':' hidden'}>
  <p id="focus-problem" role="alert" hidden></p>
  <div class="focus-actions"><button type="button" id="focus-cancel">Cancel</button><button type="submit" id="focus-start">${change?'Change':f?'Add':'Start'}</button></div></form>`;
 document.body.append(d);
 const on=d.querySelector<HTMLInputElement>('#focus-until-on')!,until=d.querySelector<HTMLInputElement>('#focus-until')!,problem=d.querySelector<HTMLElement>('#focus-problem')!;
 const close=()=>{d.close();d.remove();if(restore?.isConnected)restore.focus({preventScroll:true});};
 on.onchange=()=>{until.hidden=!on.checked;};
 d.querySelector<HTMLElement>('#focus-cancel')!.onclick=close;
 d.addEventListener('cancel',e=>{e.preventDefault();close();});
 d.querySelector('form')!.onsubmit=e=>{
  e.preventDefault();
  let end:number|undefined;
  try{end=on.checked?parseLocalInput(until.value):undefined;if(on.checked&&end===undefined)throw Error('Choose when the focus ends');if(end!==undefined&&end<=Date.now())throw Error('Choose a time in the future');}
  catch(x){problem.textContent=(x as Error).message;problem.hidden=false;return;}
  close();
  if(d.querySelector<HTMLInputElement>('#focus-decks')!.checked)openDecks({...end!==undefined?{until:end}:{},focus:[...roots,...taskIds],start:queue=>begin(taskIds,end,queue)});
  else begin(taskIds,end,[]);
 };
 d.showModal();(d.querySelector('#focus-start') as HTMLElement).focus();
}
if(typeof document!=='undefined'){
 document.addEventListener('click',e=>{
  const b=(e.target as Element).closest?.<HTMLElement>('#focus-unfocused,#focus-others,#focus-end,[data-focus-open]');if(!b)return;
  if(b.id==='focus-unfocused'){unfocusedOpen=!unfocusedOpen;render();document.getElementById('focus-unfocused')?.focus({preventScroll:true});}
  else if(b.id==='focus-others'){showOthers(!othersOpen);render();document.getElementById('focus-others')?.focus({preventScroll:true});}
  else if(b.id==='focus-end')void stopFocus().catch(error);
  else selectTask(b.dataset.focusOpen!);
 });
 // The list's selection: its bar's Focus (bulk-select.ts) asks for the sheet with the tasks chosen.
 document.addEventListener('focus-tasks',e=>openFocusSheet((e as CustomEvent<string[]>).detail));
}

export const focusOn=():boolean=>!!local.workspace.focus;
export const breaksIn=(taskId:string):boolean=>!!local.workspace.focus?.breakIn?.includes(taskId);
// "!" on a task: while a focus is on, it breaks into it (or stops doing so) on every device.
export async function setBreakIn(taskId:string,on:boolean):Promise<void>{
 if(!focusOn())return;
 await commit(c=>markBreakIn(c.workspace,taskId,on)?{...c,dirty:true}:null,false,{view:workspaceView});
 syncFocus(Date.now());render();
}
