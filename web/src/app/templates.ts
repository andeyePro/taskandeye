import'./templates.css';
import{type TemplateAnswers,type TemplateForm,fromTemplate,isTemplate,previewCount,templateForm,templates,templatesFolder}from'../templates';
import{captureParentChoices}from'../device-capture';
import{escapeHtml as esc}from'../plain-links';
import{type Task,type Workspace}from'../model';
import{flushTaskEditor}from'./task-editor';
import{inNativeMode}from'./native-owner';
import{offerUndo}from'./bulk-select';
import{provideCaptureExtra}from'./capture';
import{openTaskPopover}from'../task-content-preferences';
import{commit,local,render,requireWorkspaceView,selectTask,workspaceView}from'./state';
import{error,plainError}from'./dom';
import{registerTemplateForm}from'./template-form-seam';

const icon=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
const STAMP=icon('<rect x="4" y="3" width="12" height="14" rx="2"/><path d="M7 7h6M7 10h6M7 13h3"/>');
const label=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1);

// The template's More menu leads with New from template.
export function templateMenuItem(w:Workspace,t:Task):string{
 return (isTemplate(w,t.id))?`<button type="button" id="template-new" data-template-new="${esc(t.id)}">${STAMP}New from template</button>`:'';
}
// New task offers the same sheet once there is a template to start from.
function templateCaptureItem():string{
 return (templates(local.workspace).length)?`<button type="button" id="capture-template" class="quiet">${STAMP}<span>From template</span></button>`:'';
}

const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
function formHtml(w:Workspace,form:TemplateForm):string{
 const folder=templatesFolder(w),choices=captureParentChoices(w).filter(c=>c.id!==folder?.id&&!templates(w).some(t=>t.id===c.id));
 const where=folder?.parent??'';
 return `<form id="template-form" class="template-form" novalidate><header class="tools-header"><h2 id="template-heading">New from template</h2><button type="button" id="template-close" aria-label="Close" title="Close"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button></header>
<label>Template<select id="template-choice">${templates(w).map(t=>`<option value="${esc(t.id)}" ${t.id===form.templateId?'selected':''}>${esc(t.title||'Untitled task')}</option>`).join('')}</select></label>
<div class="template-row"><label>Date<input id="template-date" type="date" value="${today()}" required></label><label>Length<input id="template-length" type="number" inputmode="numeric" min="0" max="365" value="3"></label><label>In<select id="template-unit"><option value="days">Days</option><option value="nights">Nights</option></select></label></div>
<label>Place<input id="template-place" autocomplete="off"></label>
<div class="template-row"><label>Purpose<select id="template-purpose"><option value="">None</option>${form.purposes.map(p=>`<option value="${esc(p)}">${esc(label(p))}</option>`).join('')}<option value="other">Other</option></select></label><label id="template-purpose-other-field" hidden>Other purpose<input id="template-purpose-other" autocomplete="off"></label><label>Transport<select id="template-transport"><option value="">Not set</option>${form.transports.map(p=>`<option value="${esc(p)}">${esc(label(p))}</option>`).join('')}</select></label></div>
<fieldset class="template-activities"><legend>Activities</legend>${form.activities.map(a=>`<label class="template-check"><input type="checkbox" data-template-activity="${esc(a)}">${esc(label(a))}</label>`).join('')}<label>Other<input id="template-activities-other" placeholder="Comma-separated" autocomplete="off"></label></fieldset>
<label>Who's coming<input id="template-people" placeholder="Optional" autocomplete="off"></label>
<label>Put it inside<select id="template-parent"><option value="" ${where===''?'selected':''}>Top level</option>${choices.map(c=>`<option value="${esc(c.id)}" ${c.id===where?'selected':''}>${'  '.repeat(Math.min(c.depth,8))}${esc(c.title||'Untitled task')}</option>`).join('')}</select></label>
<p id="template-preview" role="status"></p><p id="template-problem" role="alert"></p>
<div class="tool-actions"><button type="button" id="template-cancel" class="quiet">Cancel</button><button type="submit" id="template-create" class="primary">Create</button></div></form>`;
}
function answers(d:HTMLElement):TemplateAnswers{
 const value=(id:string)=>d.querySelector<HTMLInputElement|HTMLSelectElement>('#template-'+id)!.value;
 const purpose=value('purpose')==='other'?value('purpose-other'):value('purpose');
 const ticked=[...d.querySelectorAll<HTMLInputElement>('[data-template-activity]')].filter(b=>b.checked).map(b=>b.dataset.templateActivity!);
 return{date:value('date'),length:Number(value('length'))||0,unit:value('unit')==='nights'?'nights':'days',place:value('place'),purpose,transport:value('transport'),activities:[...ticked,value('activities-other')],people:value('people')};
}

type Filled={answers:Readonly<Record<string,string|number|boolean|string[]>>;created:(task:string)=>void};
function prefill(d:HTMLElement,a:Filled['answers']):void{
 const field=<T extends HTMLInputElement|HTMLSelectElement>(id:string)=>d.querySelector<T>('#template-'+id)!;
 const text=(x:unknown)=>typeof x==='string'?x:typeof x==='number'?String(x):'';
 const choose=(id:string,value:string)=>{const s=field<HTMLSelectElement>(id);if([...s.options].some(o=>o.value===value)){s.value=value;return true;}return false;};
 if(/^\d{4}-\d{2}-\d{2}$/.test(text(a.date)))field('date').value=text(a.date);
 const unit=typeof a.nights==='number'&&typeof a.days!=='number'?'nights':'days';
 if(typeof a[unit]==='number'){field('length').value=String(a[unit]);choose('unit',unit);}
 field('place').value=text(a.place);field('people').value=Array.isArray(a.people)?a.people.join(', '):text(a.people);
 const purpose=text(a.purpose).toLowerCase();
 if(purpose&&!choose('purpose',purpose)){choose('purpose','other');field('purpose-other').value=text(a.purpose);d.querySelector<HTMLElement>('#template-purpose-other-field')!.hidden=false;}
 choose('transport',text(a.transport).toLowerCase());
 const other:string[]=[];
 for(const x of Array.isArray(a.activities)?a.activities:[]){const box=[...d.querySelectorAll<HTMLInputElement>('[data-template-activity]')].find(b=>b.dataset.templateActivity===x.toLowerCase());if(box)box.checked=true;else other.push(x);}
 field('activities-other').value=other.join(', ');
}
let sheet:HTMLDialogElement|null=null;
function openTemplateForm(templateId?:string,filled?:Filled):void{
 if(inNativeMode())throw Error('Templates are not available for Mac app tasks yet.');
 const w=local.workspace,id=templateId??templates(w)[0]?.id;if(!id)throw Error('Add a task inside a top-level task named Templates first.');
 sheet?.remove();
 // The More menu closes first: on a phone it is a sheet whose dismissing press would swallow the form's first tap.
 const properties=document.getElementById('task-properties');if(properties)openTaskPopover(properties,null);
 const d=sheet=document.createElement('dialog'),view=workspaceView,active=document.activeElement as HTMLElement|null,restore=active?.closest('#property-overflow')?document.getElementById('task-more'):active;
 d.id='template-dialog';d.className='tools-sheet b-sheet template-sheet';d.setAttribute('aria-labelledby','template-heading');document.body.append(d);
 let busy=false;
 const close=()=>{d.close();d.remove();if(sheet===d)sheet=null;if(restore?.isConnected)restore.focus({preventScroll:true});};
 const problem=(text:string)=>{d.querySelector('#template-problem')!.textContent=text;};
 const preview=()=>{try{
  const current=local.workspace,a=answers(d),n=previewCount(current,d.querySelector<HTMLSelectElement>('#template-choice')!.value,a);
  d.querySelector('#template-preview')!.textContent=`${n} ${n===1?'item':'items'}`;problem('');
 }catch(e){problem(plainError(e).message);}};
 const paint=(chosen:string)=>{
  d.innerHTML=formHtml(local.workspace,templateForm(local.workspace,chosen));
  d.querySelector('#template-close')!.addEventListener('click',close);d.querySelector('#template-cancel')!.addEventListener('click',close);
  d.querySelector<HTMLSelectElement>('#template-choice')!.addEventListener('change',e=>{try{paint((e.target as HTMLSelectElement).value);}catch(err){problem(plainError(err).message);}});
  d.querySelector<HTMLSelectElement>('#template-purpose')!.addEventListener('change',e=>{const other=(e.target as HTMLSelectElement).value==='other',field=d.querySelector<HTMLElement>('#template-purpose-other-field')!;field.hidden=!other;if(other)field.querySelector('input')!.focus();});
  d.querySelector('#template-form')!.addEventListener('input',preview);d.querySelector('#template-form')!.addEventListener('change',preview);
  d.querySelector<HTMLFormElement>('#template-form')!.addEventListener('submit',e=>{e.preventDefault();void create().catch(err=>{busy=false;problem(plainError(err).message);});});
  preview();
 };
 const create=async()=>{
  if(busy)return;const a=answers(d);if(!/^\d{4}-\d{2}-\d{2}$/.test(a.date)){problem('Choose a date.');return;}
  busy=true;await flushTaskEditor();
  const chosen=d.querySelector<HTMLSelectElement>('#template-choice')!.value,parent=d.querySelector<HTMLSelectElement>('#template-parent')!.value||null;
  let before:Workspace|undefined,made:ReturnType<typeof fromTemplate>|undefined;
  const saved=await commit(current=>{before=structuredClone(current.workspace);made=fromTemplate(current.workspace,chosen,a,parent);return{...current,workspace:made.workspace,dirty:true};},true,{view});
  requireWorkspaceView(view);close();selectTask(made!.rootId);render();filled?.created(made!.rootId);
  offerUndo(`Added ${made!.count} ${made!.count===1?'item':'items'} from the template.`,before!,saved.workspace,view);
 };
 paint(id);if(filled){prefill(d,filled.answers);preview();}d.showModal();d.querySelector<HTMLElement>('#template-date')?.focus();
 d.addEventListener('cancel',e=>{e.preventDefault();close();});
}

// The buttons are drawn in the task's More menu and in New task; one listener serves both wherever they are.
let bound=false;
export function bindTemplates():void{
 if(bound)return;bound=true;provideCaptureExtra(templateCaptureItem);
 registerTemplateForm((template,answers,created)=>openTemplateForm(template,{answers,created}));
 document.addEventListener('click',e=>{
  const button=(e.target as Element).closest<HTMLElement>('#template-new,#capture-template');if(!button)return;
  if(button.id==='capture-template')document.getElementById('capture-keep')?.click();
  try{openTemplateForm(button.dataset.templateNew);}catch(err){error(err);}
 });
}
