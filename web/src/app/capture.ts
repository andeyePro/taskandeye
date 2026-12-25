import{bindReturn,resumeOutlineDraft,returnAddsNext,returnToggle}from'./outline-create';
import{TYPED_DATE,showTypedDate}from'./typed-date-chip';
import{bindTextareaField}from'../textarea-fields';
import{coarsePointer,isPrimaryShortcut}from'../keyboard-shortcuts';
import{searchTasks}from'../navigation';
import{captureHasChanges,captureParentChoices,captureWasCommitted}from'../device-capture';
import{captureRecord,taskEditExport,changeCaptureRecord,discardCaptureRecord,prepareCaptureRecord,retryCaptureRecord,saveCaptureRecord}from'./task-editor';
import{escapeHtml as esc}from'../plain-links';
import{local,outlineStatus,searchFilters,searchQuery,render,resetSearchView,requireWorkspaceView,selectTask,workspaceView}from'./state';
import{downloadJson,error,message,plainError}from'./dom';
import{onDraftBack,recordDiscard,undoNotice}from'./undo';
let dialog:HTMLDialogElement|null=null,shortcut=false;
// Draft storage failures arrive as browser text; say what it means for Save.
// The beta says it in one sentence: the disabled Save already shows that it waits.
const shortProblem=(text:string):string=>/quota|no room left/i.test(text)?'No room left on this device.':text;
// Templates hand New task its From template button as they load, so this sheet does not import them.
let captureExtra=():string=>'';
export function provideCaptureExtra(extra:()=>string):void{captureExtra=extra;}
const icon=(path:string):string=>`<svg class="capture-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="${path}"/></svg>`;
const resumable=():boolean=>{const d=captureRecord().draft;return !!d&&captureHasChanges(d)&&!captureWasCommitted(local.workspace,d,true);};
// The beta marks a kept draft on ＋ instead (class has-draft, set in bindCapture).
export function captureResumePanel():string{return '';}
// The beta's ＋ on a task (`fromStep`) keeps that task open once the step is saved, with focus back on ＋ for the next one.
export async function openCapture(parent:string|null,fromStep=false):Promise<void>{
  if(dialog?.isConnected){dialog.querySelector<HTMLElement>('#capture-title')?.focus();return;}
  if(document.querySelector('dialog[open]'))return;
  if((captureRecord().draft as {outlineBirth?:unknown}|undefined)?.outlineBirth){resumeOutlineDraft();return;}
  const view=workspaceView,restore=document.activeElement as HTMLElement|null,restoreId=restore?.id,d=document.createElement('dialog');dialog=d;d.id='capture-dialog';d.setAttribute('aria-labelledby','capture-heading');d.innerHTML='<h2 id="capture-heading">New task</h2><p role="status">Opening draft…</p>';document.body.append(d);d.showModal();
  const close=()=>{d.remove();if(dialog===d)dialog=null;render();if(restore?.isConnected)restore.focus({preventScroll:true});else for(const id of [restoreId,'capture-link']){const e=id?document.getElementById(id):null;if(e?.getClientRects().length){e.focus({preventScroll:true});break;}}};
  let discarding=false,submitting=false,restoredDraft=false,viaShortcut=false,addNext=false,problem='',scope=captureRecord().scope;
  const status=()=>{const state=captureRecord(),stale=view!==workspaceView||state.scope!==scope,draft=state.draft,title=d.querySelector<HTMLTextAreaElement>('#capture-title'),notes=d.querySelector<HTMLTextAreaElement>('#capture-notes');
    const label=d.querySelector('#capture-problem');if(label)label.textContent=(shortProblem(problem||state.problem||''));
    const bar=d.querySelector<HTMLElement>('#capture-problem-bar');if(bar)bar.hidden=!label?.textContent;
    const save=d.querySelector<HTMLButtonElement>('#capture-save');if(save)save.disabled=stale||submitting||!!state.problem||!draft?.title.trim();
    const keep=d.querySelector<HTMLButtonElement>('#capture-keep');if(keep){keep.disabled=submitting||(!stale&&!!state.problem);const name=stale?'Close':'Close and keep the draft';
keep.title=name;
keep.setAttribute('aria-label',name);}
    const cancel=d.querySelector<HTMLButtonElement>('#capture-cancel');if(cancel){cancel.disabled=submitting;cancel.hidden=!draft||!captureHasChanges(draft);}
    const retry=d.querySelector<HTMLButtonElement>('#capture-retry');if(retry)retry.hidden=!state.problem;
    const download=d.querySelector<HTMLButtonElement>('#capture-download');if(download)download.hidden=!state.problem&&!problem;
    const parent=d.querySelector<HTMLSelectElement>('#capture-parent');if(parent)parent.disabled=discarding||stale||submitting;
    if(!stale&&!submitting)showTypedDate(d,draft,keepWords);
    if(title)title.disabled=discarding||stale;if(notes)notes.disabled=discarding||stale;
  };
  const keepWords=(dateAsWords:string)=>{try{check();const draft=captureRecord().draft!;void changeCaptureRecord(scope,{title:draft.title,context:draft.context,dateAsWords}).then(status).catch(fail);status();d.querySelector<HTMLElement>('#capture-title')?.focus();}catch(e){fail(e);}};
  const check=()=>{requireWorkspaceView(view);if(captureRecord().scope!==scope)throw new Error('The capture workspace changed. Your draft is kept.');};
  const fail=(e:unknown)=>{problem=plainError(e).message;status();};
  const cancel=()=>{if(submitting)return;if(view!==workspaceView||captureRecord().scope!==scope){close();return;}check();const draft=captureRecord().draft;if(!draft){close();return;}if(captureHasChanges(draft)){discarding=true;paint();return;}void discardCaptureRecord(scope,draft.revision).then(close).catch(fail);};
  const titleOf=(id:string|null):string|null=>{if(id===null)return null;const t=local.workspace.tasks.find(t=>t.id===id);return t?t.title||'Untitled task':'Unavailable parent';};
  const parentOptions=(parent:string|null):string=>{const choices=captureParentChoices(local.workspace);if(parent!==null&&!choices.some(c=>c.id===parent))choices.unshift({id:parent,title:titleOf(parent)!,depth:0});
    return choices.map(c=>`<option value="${esc(c.id)}" ${c.id===parent?'selected':''}>${'\u2003\u2003'.repeat(Math.min(c.depth,8))}${esc(c.title||'Untitled task')}</option>`).join('');};
  const paint=()=>{const state=captureRecord(),draft=state.draft;if(!draft)return;
    if(discarding){d.innerHTML='<div class="capture-confirm"><h2 id="capture-heading">Discard this draft?</h2><p id="capture-problem" role="alert"></p><div class="capture-actions"><button id="capture-edit" class="quiet" autofocus>Cancel</button><button id="capture-discard" class="destructive-fill">Discard</button></div></div>';d.querySelector('#capture-edit')!.addEventListener('click',()=>{discarding=false;paint();});d.querySelector('#capture-discard')!.addEventListener('click',()=>{void discardCaptureRecord(scope,draft.revision).then(()=>{close();if(draft.title.trim()||draft.context.trim()){recordDiscard('discarded a new task',{kind:'capture',draft});undoNotice('Draft discarded.');}}).catch(fail);});d.querySelector<HTMLElement>('#capture-edit')!.focus();status();return;}
    const choiceOptions=parentOptions(draft.parent);
    d.innerHTML=`<header class="capture-heading"><h2 id="capture-heading" class="visually-hidden">New task</h2><button id="capture-keep" type="button" aria-label="Close and keep the draft" title="Close and keep the draft">${icon('M5 5l10 10M15 5 5 15')}</button><button id="capture-save" class="primary" aria-keyshortcuts="Meta+S Control+S Meta+Enter Control+Enter" aria-describedby="capture-problem">Save</button></header><div id="capture-problem-bar" class="capture-problem-bar" hidden><p id="capture-problem" role="alert"></p><div class="capture-problem-actions"><button id="capture-retry" hidden>Retry</button><button id="capture-download" hidden>Download</button></div></div><div class="capture-content"><textarea id="capture-title" rows="1" aria-label="Task title" placeholder="Task title">${esc(draft.title)}</textarea>${TYPED_DATE}<textarea id="capture-notes" aria-label="Task notes" placeholder="Notes">${esc(draft.context)}</textarea><div class="capture-row"><label class="capture-parent-field" title="Inside">${icon('M5 3v7a3 3 0 0 0 3 3h8m-3-3 3 3-3 3')}<select id="capture-parent" aria-label="Inside"><option value="">Top level</option>${choiceOptions}</select></label>${returnToggle('capture-return')}</div></div><div class="capture-foot"><button id="capture-cancel" type="button" aria-label="Discard" title="Discard" hidden>${icon('M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11')}</button>${captureExtra()}</div>`;
    d.querySelector('#capture-cancel')!.addEventListener('click',cancel);
    d.querySelector('#capture-keep')!.addEventListener('click',()=>{if(submitting)return;if(view!==workspaceView||captureRecord().scope!==scope){close();return;}check();void retryCaptureRecord(scope).then(close).catch(fail);});
    d.querySelector('#capture-download')!.addEventListener('click',()=>downloadJson(taskEditExport(scope),'taskandeye-capture-draft.json'));
    d.querySelector('#capture-retry')!.addEventListener('click',()=>{problem='';void retryCaptureRecord(scope).then(status).catch(fail);});
    const titleField=d.querySelector<HTMLTextAreaElement>('#capture-title')!,notesField=d.querySelector<HTMLTextAreaElement>('#capture-notes')!,readTitle=bindTextareaField(titleField,draft.title),readContext=bindTextareaField(notesField,draft.context);
    const toggle=d.querySelector<HTMLButtonElement>('#capture-return');if(toggle)bindReturn(toggle,titleField);
    const parentField=d.querySelector<HTMLSelectElement>('#capture-parent')!;
    parentField.onchange=()=>{try{check();problem='';const parent=parentField.value||null;void changeCaptureRecord(scope,{title:readTitle(),context:readContext(),parent}).then(status).catch(fail);status();}catch(e){fail(e);}};
    for(const id of ['capture-title','capture-notes'])d.querySelector<HTMLTextAreaElement>('#'+id)!.oninput=()=>{try{check();problem='';const title=readTitle(),context=readContext();void changeCaptureRecord(scope,{title,context}).then(status).catch(fail);status();}catch(e){fail(e);}};
    // A phone opens the saved task from its title with the keyboard down: Return focuses no field there.
    d.querySelector('#capture-save')!.addEventListener('click',()=>{const next=addNext;addNext=false;if(submitting)return;check();submitting=true;problem='';const into=captureRecord().draft!.parent;titleField.readOnly=next;const promise=saveCaptureRecord(scope);status();void promise.then(async result=>{if(result.closed&&next){titleField.value='';notesField.value='';await prepareCaptureRecord(into);parentField.innerHTML=`<option value="">Top level</option>${parentOptions(into)}`;titleField.readOnly=false;titleField.blur();setTimeout(()=>{if(titleField.isConnected&&!d.querySelector(':focus'))titleField.focus();},0);}else if(result.closed){close();if(workspaceView===result.view&&fromStep&&local.workspace.tasks.find(t=>t.id===result.taskId)?.parent===parent)document.getElementById('add-step')?.focus({preventScroll:true});else if(workspaceView===result.view){if(!searchTasks(local.workspace,searchQuery,searchFilters,outlineStatus).visible.has(result.taskId))resetSearchView();selectTask(result.taskId);const phone=!!document.querySelector('.layout[data-phone-pane]')&&matchMedia('(max-width: 759px)').matches;if(phone)window.scrollTo({top:0});(viaShortcut&&!phone?document.getElementById('edit-title'):(restoreId&&document.getElementById(restoreId))||document.getElementById('capture-link'))?.focus({preventScroll:true});}}else status();message('Task saved on this device.');}).catch(fail).finally(()=>{submitting=false;titleField.readOnly=false;status();});});
    d.querySelector<HTMLElement>('#capture-title')!.focus();status();
  };
  d.oncancel=e=>{e.preventDefault();try{if(discarding){discarding=false;paint();}else cancel();}catch(e){fail(e);}};
  // ⌘S or Ctrl+S saves anywhere in the sheet; ⌘Enter or Ctrl+Enter saves too, while Enter alone keeps adding lines.
  // The beta's title saves on Return (an empty one moves on to Notes); Shift+Return breaks the line, except on a touch
  // screen, whose Return iOS can report as shifted. With the touch screen's Return toggle on, Return saves and empties the
  // same title field, still focused so the keyboard stays up, for the next task in the same place.
  d.onkeydown=e=>{const titleReturn=(e.key==='Enter')&&(!e.shiftKey||coarsePointer())&&!e.altKey&&!e.isComposing&&(e.target as Element).id==='capture-title';
    if(!titleReturn&&!isPrimaryShortcut(e,'s')&&!isPrimaryShortcut(e,'Enter'))return;e.preventDefault();e.stopPropagation();if(discarding)return;
    if(titleReturn&&!(e.target as HTMLTextAreaElement).value.trim()){d.querySelector<HTMLElement>('#capture-notes')?.focus();return;}
    const save=d.querySelector<HTMLButtonElement>('#capture-save:not(:disabled)');viaShortcut=!!save;addNext=!!titleReturn&&!e.metaKey&&!e.ctrlKey&&!!d.querySelector('#capture-return')&&returnAddsNext();save?.click();};
  try{await prepareCaptureRecord(parent);if(!d.isConnected)return;check();scope=captureRecord().scope;}catch(e){if(!captureRecord().draft||captureRecord().scope!==scope){close();throw e;}problem=e instanceof Error?e.message:String(e);}
  if(!d.isConnected)return;
  if(view===workspaceView&&(captureRecord().draft as {outlineBirth?:unknown}|undefined)?.outlineBirth){close();resumeOutlineDraft();return;}
  const kept=captureRecord().draft;if(kept&&!captureHasChanges(kept)&&kept.parent!==parent&&!problem)try{await changeCaptureRecord(scope,{title:kept.title,context:kept.context,parent});}catch(e){problem=plainError(e).message;}
  if(!d.isConnected)return;
  const draft=captureRecord().draft;restoredDraft=!!draft&&captureHasChanges(draft);paint();
}
export function bindCapture():void{
  onDraftBack(()=>{void openCapture(null).catch(error);});
  const button=document.getElementById('capture-link');if(button){button.onclick=e=>{e.preventDefault();void openCapture(null).catch(error);};button.classList.toggle('has-draft',resumable());}
  const resume=document.getElementById('capture-resume');if(resume)resume.onclick=()=>{void openCapture(null).catch(error);};
  const step=document.getElementById('add-step');if(step){step.onclick=e=>{e.preventDefault();void openCapture(step.dataset.addStep!,true).catch(error);};step.onkeydown=e=>{if(e.key===' '){e.preventDefault();step.click();}};}
  // Most browsers keep ⌘N / Ctrl+N for a new window, so Help does not offer it; it still works where the page receives it.
  if(!shortcut){shortcut=true;window.addEventListener('keydown',e=>{if(!isPrimaryShortcut(e,'n')||document.querySelector('dialog[open]'))return;e.preventDefault();void openCapture(null).catch(error);});}
}
