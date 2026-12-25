import{IMPORTANCE_ERROR,parseImportance}from'../decimal-priority';
import{ESTIMATE_UNITS,chosenEstimateUnit,estimateDisplay,estimateMinutes,rememberEstimateUnit,type EstimateUnit}from'../estimate-units';
import type{Task}from'../model';
import{taskLink}from'../navigation';
import{escapeHtml as esc}from'../plain-links';
import{deadlineWhen,importanceFigures,nextOverload,priorityFactors,span}from'../priority-navigation';
import type{DueWork}from'../urgency';
import{unkeptOwnerTasks}from'./agent-exchange';
import{nextConversation}from'./browser-agent-connection';
import{coarsePointer}from'../keyboard-shortcuts';
import{holdDateChanges}from'./date-hold';
import{error}from'./dom';
import{localInputValue}from'./local-date-input';
import{local,workspaceView}from'./state';
import{changeTask,saveBasicDate,saveDeadline,setQuantity,shownDeadline}from'./task-panel';
import{flushTaskEditor,taskEditorHasDraft}from'./task-editor';
import'./wont-fit.css';

const CLOSE='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>',PAGE=30;
const named=(t:Task):string=>t.title.trim().split('\n')[0]||'Untitled task';
const link=(t:Task):string=>`<a href="${esc(taskLink(local.workspace.id,t.id))}">${esc(named(t))}</a>`;
// The task's own deadline, or its target where it has no deadline, as nextOverload reads it.
const dateField=(t:Task):'softTarget'|'deadline'=>shownDeadline(t).value===null&&t.softTarget!==undefined?'softTarget':'deadline';
function deadline(t:Task,row:DueWork|undefined):string{
 const other=row?.from??row?.needed;
 if(other)return `<p class="fit-from">${esc(deadlineWhen(row!.at))}, ${row!.needed?'needed for':'from'} ${link(other)}</p>`;
 const target=dateField(t)==='softTarget',value=target?t.softTarget!:shownDeadline(t).value;
 return `<label>${target?'Target':'Deadline'}<input type="datetime-local" data-fit="date" aria-label="${target?'Target':'Deadline'} of ${esc(named(t))}" value="${value===null?'':esc(localInputValue(value))}"></label>`;
}
function item(t:Task,row:DueWork|undefined,after:string,now:number,unkept:ReadonlySet<string>):string{
 const f=priorityFactors(local.workspace,t.id,now,unkept)!,counts=importanceFigures(f),own=String(t.priority),sized=estimateDisplay(t.estimate,chosenEstimateUnit(t.id)),name=esc(named(t));
 return `<li data-fit-task="${esc(t.id)}"><p class="fit-title">${link(t)}${after}</p><div class="fit-terms">
 <div class="fit-work"><label>Work<input type="number" data-fit="work" min="0" step="any" inputmode="decimal" aria-label="Work left on ${name}" value="${row?sized.value:''}"></label><select data-fit="unit" aria-label="Unit of work for ${name}">${ESTIMATE_UNITS.map(u=>`<option value="${u.id}"${u.id===(row?sized.unit:'h')?' selected':''}>${u.many}</option>`).join('')}</select>${row&&row.work!==t.estimate?`<small>counts as ${esc(span(row.work))}</small>`:''}</div>
 <label>Importance<span class="fit-importance"><input type="text" data-fit="importance" autocomplete="off" aria-label="Importance of ${name}" value="${esc(own)}">${f.rise?`<small>“${esc(named(f.rise.from))}” waits for this</small>`:''}${f.status===1&&counts===own?'':`<small title="With the tasks above it and its schedule">counts as ${esc(counts)}${f.status===1?'':` × ${f.status}`}</small>`}</span></label>
 ${deadline(t,row)}</div></li>`;
}
let dialog:HTMLDialogElement|null=null,full=false,said='',undo:(()=>Promise<void>)|null=null;
function body():string{
 const now=Date.now(),w=local.workspace,unkept=unkeptOwnerTasks(),over=nextOverload(w,now,unkept,nextConversation());
 const status=`<p class="fit-status"${said?'':' data-empty'}><span role="status">${esc(said)}</span>${undo?'<button type="button" data-fit-undo>Undo</button>':''}</p>`;
 if(!over)return `<p class="fit-sum">Everything with a deadline and an estimate fits.</p>${status}`;
 const rows=new Map(over.rows.map(r=>[r.task.id,r])),missed=new Set(over.miss.map(t=>t.id));let left=over.work;
 const out=over.miss.map(t=>{const was=left,row=rows.get(t.id)!;left-=row.work;return item(t,row,` <span class="fit-step">${esc(span(was))} − ${esc(span(row.work))} = ${esc(span(left))}</span>`,now,unkept);});
 const part=(name:string,items:readonly string[])=>items.length?`<section><h3>${name}</h3><ul>${(full?items:items.slice(0,PAGE)).join('')}</ul>${!full&&items.length>PAGE?`<button type="button" data-fit-all>Show ${items.length-PAGE} more</button>`:''}</section>`:'';
 return `<p class="fit-sum">Due by <strong>${esc(deadlineWhen(over.at,now))}</strong>: ${esc(span(over.work))} of work − ${esc(over.left?span(over.left):'0 min')} of <button type="button" data-fit-hours>working hours</button> = <strong>${esc(span(over.work-over.left))} too much</strong></p>${status}
 ${part('Won’t fit, least important first',out)}${part('Fits',over.rows.filter(r=>!missed.has(r.task.id)).map(r=>item(r.task,r,'',now,unkept)))}${part('No estimate, so not counted',over.unsized.map(t=>item(t,undefined,'',now,unkept)))}`;
}
// Drawn again from the tasks as saved, focus on the same control, or on the heading where its task has gone from the sum.
function draw():void{
 const host=dialog?.querySelector<HTMLElement>('.fit-body');if(!host)return;
 const at=document.activeElement as HTMLElement|null,inside=!!at&&host.contains(at),task=at?.closest<HTMLElement>('[data-fit-task]')?.dataset.fitTask,field=at?.dataset.fit,top=host.scrollTop;
 host.innerHTML=body();host.scrollTop=top;
 if(!inside)return;
 const again=task&&field?host.querySelector<HTMLElement>(`[data-fit-task="${CSS.escape(task)}"] [data-fit="${field}"]`):null;
 (again??dialog!.querySelector<HTMLElement>('#fit-title'))!.focus({preventScroll:true});
}
const FIELDS=['priority','estimate','estimateDuration','due','hardDeadline','softTarget'] as const;
async function save(input:HTMLInputElement|HTMLSelectElement):Promise<void>{
 const id=input.closest<HTMLElement>('[data-fit-task]')!.dataset.fitTask!,box=input.closest<HTMLElement>('[data-fit-task]')!,view=workspaceView,t=local.workspace.tasks.find(t=>t.id===id);
 if(!t)throw new Error('This task is no longer here.');
 const before=Object.fromEntries(FIELDS.map(k=>[k,t[k]])),what=input.dataset.fit;
 await flushTaskEditor();if(taskEditorHasDraft(id))throw new Error('Save or discard this task’s draft first.');
 if(what==='importance'){
  const parsed=parseImportance(input.value);if(parsed===null)throw new Error(IMPORTANCE_ERROR);
  await changeTask(id,view,(_w,t)=>{t.priority=parsed.value;},'changed the importance of');
 }else if(what==='date'){
  if(!input.value)throw new Error('Choose a date. To remove a deadline, open the task.');
  if(dateField(t)==='softTarget')await saveBasicDate(id,view,'softTarget',input.value,'changed the date of');
  else await saveDeadline(input as HTMLInputElement,shownDeadline(t).field==='hardDeadline',id,view,'changed the deadline of');
 }else{
  const amount=box.querySelector<HTMLInputElement>('[data-fit=work]')!.value,unit=box.querySelector<HTMLSelectElement>('[data-fit=unit]')!.value as EstimateUnit;
  if(amount==='')return;
  const minutes=estimateMinutes(Number(amount),unit);if(minutes===null)throw new Error('Choose an estimate from 1 minute to 10 years.');
  rememberEstimateUnit(id,unit);await setQuantity('estimate',minutes,id,view,'changed the estimate of');
 }
 said=`Changed “${named(t)}”.`;
 undo=()=>changeTask(id,view,(_w,t)=>{for(const k of FIELDS)if(before[k]===undefined)delete (t as Record<string,unknown>)[k];else Object.assign(t,{[k]:before[k]});},'put back');
}
export function openWontFit():void{
 if(document.querySelector('dialog[open]')||local.workspace.priorityPolicy!=='decimal-v1')return;
 const restore=document.activeElement as HTMLElement|null,d=dialog=document.createElement('dialog');full=false;said='';undo=null;
 d.id='wont-fit';d.className='b-sheet fit-sheet';d.setAttribute('aria-labelledby','fit-title');
 d.innerHTML=`<header><h2 id="fit-title" tabindex="-1">What won’t fit</h2><button type="button" id="fit-close" aria-label="Close" title="Close">${CLOSE}</button></header><p id="fit-problem" role="alert" hidden></p><div class="fit-body"></div>`;
 document.body.append(d);draw();
 const problem=d.querySelector<HTMLElement>('#fit-problem')!,run=(job:Promise<void>)=>{problem.hidden=true;job.then(draw,e=>{problem.textContent=(e as Error).message;problem.hidden=false;});};
 holdDateChanges(d,coarsePointer,()=>{});
 d.addEventListener('change',e=>{const input=(e.target as Element).closest<HTMLInputElement>('[data-fit]');if(input)run(save(input));});
 d.addEventListener('click',e=>{
  const target=e.target as Element;
  if(target.closest('a[href]')||target.closest('#fit-close'))d.close();
  else if(target.closest('[data-fit-all]')){full=true;draw();}
  else if(target.closest('[data-fit-undo]')){const back=undo!;undo=null;said='Put back.';run(back());}
  else if(target.closest('[data-fit-habit]')){d.close();void import('./settings').then(m=>m.openSettings('strategy/your-estimates',openWontFit)).catch(error);}
  else if(target.closest('[data-fit-hours]')){d.close();void import('./settings').then(m=>m.openSettings('strategy/working-hours',openWontFit)).catch(error);}
 });
 d.addEventListener('close',()=>{dialog=null;d.remove();if(restore?.isConnected)restore.focus({preventScroll:true});},{once:true});
 d.showModal();d.querySelector<HTMLElement>('#fit-title')!.focus();
}
