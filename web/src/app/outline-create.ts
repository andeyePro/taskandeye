import{DEFAULT_PRIORITY}from'../decimal-priority';
import{outlineKeyboardKey,outlineRowMoveKey,outlineGraph,keyboardDestination,destinationParent,currentBirth,draftDestination,draftDateKeys,OutlinePlaceChanged,type OutlineFields,type OutlineBirth}from'./outline-keyboard';
import{moveSince}from'../outline-moves';
import{captureHasChanges}from'../device-capture';
import{recorded,captureRecord,prepareOutlineCaptureRecord,changeCaptureRecord,positionCaptureRecord,retryCaptureRecord,saveCaptureRecord,taskEditScope,taskEditExport,discardCaptureRecord,refreshTaskEditorState}from'./task-editor';
import{local,requireWorkspaceView,selectTask,workspaceView,resetSearchView,render,selected}from'./state';
import{firstThings,idle as nothingSaving,ready,settle,stillHere}from'./settle';
import{inNativeMode}from'./native-owner';
import{moveNativeTask}from'./native-control';
import{outlineRowsShown,treeRows}from'./outline';
import{downloadJson,error,message}from'./dom';
import{recordDiscard,undoNotice}from'./undo';
import{showTypedDate}from'./typed-date-chip';
import{bindNaming,nameBelow,readyRow,treeView}from'./row-naming';
import{bindTextareaField}from'../textarea-fields';
import{escapeHtml as esc}from'../plain-links';
import{coarsePointer,isPrimaryShortcut}from'../keyboard-shortcuts';
import{focusField}from'./scroll-keeper';
type Hooks={reveal:(id:string)=>void;refresh?:()=>void;rekey?:(from:string,to:string)=>boolean};
let busy=false,waiting=false,idle:Promise<void>=Promise.resolve();
const activeDrafts=new Map<string,string|null>();
export function pauseOutlineDraft():void{
 activeDrafts.set(taskEditScope(),null);
}
export function resumeOutlineDraft():void{const b=readBirth();if(!b)return;activeDrafts.set(taskEditScope(),b.taskId);render();document.getElementById('edit-title')?.focus();}
const bindings=new WeakMap<HTMLElement,AbortController>();
function readBirth():OutlineBirth|null{
 const d=captureRecord().draft,b=(d as typeof d&{outlineBirth?:OutlineBirth})?.outlineBirth;if(!b)return null;
 if(!b||typeof b.taskId!=='string'||typeof b.graph!=='string'||!b.to||!['parent','before','after'].includes(b.to.kind))throw Error('The outline draft position is unreadable. Resume the retained capture draft for recovery.');
 return d?.taskId===b.taskId?b:null;
}
function guard(view:string,scope:string):void{requireWorkspaceView(view);if(taskEditScope()!==scope)throw Error('The account changed. Your draft is retained.');}
function focusRow(id:string):void{treeRows().find(e=>e.dataset.task===id)?.focus({preventScroll:true});}
export function activeOutlineDraft():{birth:OutlineBirth;draft:NonNullable<ReturnType<typeof captureRecord>['draft']>}|null{
 const birth=readBirth(),draft=captureRecord().draft;if(!birth||!draft||local.workspace.tasks.some(t=>t.id===draft.taskId))return null;
 const scope=taskEditScope();if(!activeDrafts.has(scope))activeDrafts.set(scope,birth.taskId);
 return activeDrafts.get(scope)===birth.taskId?{birth,draft}:null;
}
// The beta names a new task in its row (row-naming.ts); this is the other builds' editor for one.
export const outlineDraftPanel=():string=>'';
function mount(nav:HTMLElement,hooks:Hooks):void{
 const b=readBirth(),state=captureRecord();if(!b||!state.draft)return;
 const box=document.getElementById('outline-birth');if(!box)return;
 const view=workspaceView,scope=state.scope,d=state.draft;
 if(box.dataset.bound==='true')return;box.dataset.bound='true';
 const anchor=b.to.kind==='parent'?b.to.parent:b.to.sibling;
 const title=box.querySelector<HTMLTextAreaElement>('#edit-title')!,read=bindTextareaField(title,d.title),notes=box.querySelector<HTMLTextAreaElement>('#edit-context')!,readNotes=bindTextareaField(notes,d.context),label=box.querySelector<HTMLElement>('#outline-birth-status')!;
 // Typing only rewrites this device's draft record, so a background sync or agent write in flight never refuses it.
 const same=()=>{guard(view,scope);if(captureRecord().draft?.taskId!==b.taskId)throw Error('This draft changed. Reopen it before continuing.');};
 const closeButton=box.querySelector<HTMLButtonElement>('#outline-birth-close'),syncClose=()=>{if(closeButton)closeButton.disabled=!!captureRecord().problem;};
 const keepWords=(dateAsWords:string)=>{try{same();void changeCaptureRecord(scope,{title:read(),context:readNotes(),dateAsWords}).then(()=>status()).catch(fail);showDate();title.focus();}catch(e){fail(e);}},showDate=()=>showTypedDate(box,captureRecord().draft,keepWords);
 const status=(problem='')=>{syncClose();showDate();const issue=problem||captureRecord().problem;label.textContent=issue||'Draft kept on this device until Save.';const recovery=box.querySelector<HTMLDetailsElement>('#outline-birth-options'),details=box.querySelector<HTMLDetailsElement>('#task-details');if(issue&&recovery){recovery.hidden=false;recovery.open=true;if(details)details.open=true;}};
 let review=false;
 const fail=(e:unknown)=>{review=e instanceof OutlinePlaceChanged;status(e instanceof Error?e.message:String(e));error(e);};
 title.oninput=()=>{try{same();const heading=box.querySelector<HTMLElement>('.task-title')!;heading.textContent=read()||'Task title';heading.classList.toggle('empty-title',!read());const storing=changeCaptureRecord(scope,{title:read(),context:readNotes()});showDate();hooks.refresh?.();void storing.then(()=>status()).catch(fail);}catch(e){fail(e);}};
 notes.oninput=title.oninput;
 for(const name of ['action','priority','estimate','assignee','durationMode','durationInput','tags','promisedTo','kind','completable','countsInRollups','dueInput','days',...draftDateKeys]){
  const input=box.querySelector<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('#outline-birth-'+name);if(!input)continue;
  input.oninput=()=>{try{same();const birth=readBirth()!,fields:OutlineFields={...birth.fields,action:box.querySelector<HTMLTextAreaElement>('#outline-birth-action')!.value,priority:local.workspace.priorityPolicy==='decimal-v1'?box.querySelector<HTMLInputElement>('#outline-birth-priority')!.value:Number(box.querySelector<HTMLInputElement>('#outline-birth-priority')!.value),estimate:Number(box.querySelector<HTMLInputElement>('#outline-birth-estimate')!.value),assignedActorId:box.querySelector<HTMLSelectElement>('#outline-birth-assignee')!.value||null};const value=(key:string)=>box.querySelector<HTMLInputElement>('#outline-birth-'+key)!.value;fields.metadataInputs={tags:value('tags'),promisedTo:value('promisedTo')};fields.durationMode=value('durationMode')as'minutes'|'duration';fields.durationInput=value('durationInput');box.querySelector<HTMLElement>('#outline-birth-duration-field')!.hidden=fields.durationMode!=='duration';fields.kind=value('kind');fields.completable=box.querySelector<HTMLInputElement>('#outline-birth-completable')!.checked;fields.countsInRollups=box.querySelector<HTMLInputElement>('#outline-birth-countsInRollups')!.checked;fields.dueInput=value('dueInput');fields.dateInputs=Object.fromEntries(draftDateKeys.map(key=>[key,value(key)]));const days=value('days');fields.dayAllocation=days?days.split(',').map(s=>s.trim()):[];void positionCaptureRecord(scope,captureRecord().draft!.parent,{...birth,fields}).then(()=>status()).catch(fail);}catch(e){fail(e);}};
 }
 const search=box.querySelector<HTMLInputElement>('#outline-birth-dependency-search'),dependencies=box.querySelector<HTMLElement>('#outline-birth-dependencies');
 const showDependencies=()=>{if(!search||!dependencies)return;
  const chosen=readBirth()?.fields?.dependencies??[],query=search.value.toLowerCase(),matches=local.workspace.tasks.filter(t=>t.title.toLowerCase().includes(query)),rows=matches.slice(0,20);
  dependencies.innerHTML=`<p>${chosen.length} selected · Showing ${rows.length} of ${matches.length}. Search to narrow results.</p>${rows.map(t=>`<label><input class="node-capability-checkbox" type="checkbox" data-draft-prerequisite="${esc(t.id)}" ${chosen.includes(t.id)?'checked':''}>${esc(t.title)}</label>`).join('')}`;
  dependencies.querySelectorAll<HTMLInputElement>('[data-draft-prerequisite]').forEach(input=>input.onchange=()=>{try{same();const birth=readBirth()!,fields:OutlineFields=birth.fields??{action:'',priority:local.workspace.priorityPolicy==='decimal-v1'?DEFAULT_PRIORITY:local.workspace.priorityPolicy==='native-numeric-v1'?1000000:2,estimate:15,assignedActorId:null},ids=new Set(fields.dependencies??[]);if(input.checked)ids.add(input.dataset.draftPrerequisite!);else ids.delete(input.dataset.draftPrerequisite!);void positionCaptureRecord(scope,captureRecord().draft!.parent,{...birth,fields:{...fields,dependencies:[...ids]}}).then(()=>{status();showDependencies();}).catch(fail);}catch(e){fail(e);}});
 };
 if(search)search.oninput=showDependencies;showDependencies();
 // An action that arrives while the previous one finishes (Enter just after the draft opens) waits for it.
 const run=async(action:()=>Promise<void>)=>{
  if(busy){if(waiting)return;waiting=true;await idle;waiting=false;if(busy||!title.isConnected)return;}
  busy=true;let finished=()=>{};idle=new Promise(r=>finished=r);title.readOnly=true;notes.readOnly=true;const controls=[...box.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement|HTMLTextAreaElement>('input,select,button,textarea')];controls.forEach(input=>input.disabled=true);
  try{firstThings();await settle();same();await action();}catch(e){fail(e);}finally{busy=false;finished();title.readOnly=false;notes.readOnly=false;controls.forEach(input=>input.disabled=false);syncClose();}
  // When the draft's place has gone, the one recovery is in view and focused, not inside closed details.
  if(review&&box.isConnected){review=false;box.querySelector<HTMLButtonElement>('#outline-birth-review')!.focus();}
 };
 const save=async(next:boolean)=>{await retryCaptureRecord(scope);await settle();same();const birth=readBirth();if(!birth)throw Error('The draft position is unavailable. Your text is kept.');const result=await saveCaptureRecord(scope,birth);requireWorkspaceView(view);if(taskEditScope()!==scope)throw Error('The account changed.');if(!result.closed)throw Error('Newer draft text was retained. Review before continuing.');resetSearchView();selectTask(result.taskId);hooks.reveal(result.taskId);
  if(next)await start(result.taskId,nav,hooks);else{render();focusField(document.getElementById('edit-context'),'saved-task');}
 };
 title.onkeydown=e=>{
  if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();focusRow(anchor??'');return;}
  const action=outlineKeyboardKey(e,coarsePointer());if(!action)return;
  e.preventDefault();e.stopPropagation();
  void run(async()=>{if(action==='create'){await save(true);return;}const birth=readBirth()!,to=draftDestination(local.workspace,birth,captureRecord().draft!.parent,action==='outdent',outlineRowsShown());if(!to){status('No valid move at this level.');return;}
   const changed={...birth,graph:outlineGraph(local.workspace),to},parent=destinationParent(local.workspace,to);const storing=positionCaptureRecord(scope,parent,changed);hooks.refresh?.();await storing;status();
  }).then(()=>{if(action!=='create'&&title.isConnected&&!title.disabled)title.focus();});
 };
 box.onkeydown=e=>{if(isPrimaryShortcut(e,'s')){e.preventDefault();e.stopPropagation();void run(()=>save(false));}};
 box.querySelector<HTMLButtonElement>('#outline-birth-close')?.addEventListener('click',()=>{void run(async()=>{await retryCaptureRecord(scope);pauseOutlineDraft();render();focusRow(anchor??'');});});
 box.querySelector<HTMLButtonElement>('#outline-birth-discard')?.addEventListener('click',()=>{if(!confirm('Discard this new task draft?'))return;const draft=captureRecord().draft!;void run(async()=>{await discardCaptureRecord(scope,captureRecord().draft!.revision);pauseOutlineDraft();render();focusRow(anchor??'');if(draft.title.trim()||draft.context.trim()){recordDiscard('discarded a new task',{kind:'capture',draft});undoNotice('Draft discarded.');}});});
 box.querySelector<HTMLButtonElement>('#outline-birth-edit')!.onclick=()=>{void run(()=>save(false));};
 box.querySelector<HTMLButtonElement>('#outline-birth-retry')!.onclick=()=>{void run(async()=>{await retryCaptureRecord(scope);status();message('Draft saved on this device.');});};
 box.querySelector<HTMLButtonElement>('#outline-birth-review')!.onclick=()=>{void run(async()=>{const{parent,birth}=currentBirth(local.workspace,readBirth()!,captureRecord().draft!.parent);const storing=positionCaptureRecord(scope,parent,birth);hooks.refresh?.();await storing;status();title.focus();});};
 box.querySelector<HTMLButtonElement>('#outline-birth-download')!.onclick=()=>downloadJson({draft:taskEditExport(scope),position:readBirth()},'taskandeye-outline-draft.json');status();
}
async function start(id:string,nav:HTMLElement,hooks:Hooks):Promise<void>{
 const view=workspaceView,scope=taskEditScope();firstThings();
 if(inNativeMode())throw Error('Native sibling creation cannot yet save its position atomically. No task was created.');
 if(!nothingSaving())await ready();guard(view,scope);
 const t=local.workspace.tasks.find(t=>t.id===id);if(!t)throw Error('The selected task is unavailable.');
 const existing=readBirth(),prior=captureRecord().draft;
 if(existing){resumeOutlineDraft();return;}
 if(prior&&captureHasChanges(prior))throw Error('Resume or discard the existing capture draft before creating a sibling. Its text is retained.');
 const open=[...nav.querySelectorAll<HTMLElement>('[data-task]')].find(e=>e.dataset.task===id)?.getAttribute('aria-expanded')==='true';
 const storing=prepareOutlineCaptureRecord(id,open);
 activeDrafts.set(scope,captureRecord().draft!.taskId);render();
 const currentNav=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]')??nav;mount(currentNav,hooks);document.getElementById('edit-title')?.focus();
 await storing;

}
export function bindOutlineKeyboard(nav:HTMLElement,hooks:Hooks):void{
 bindings.get(nav)?.abort();const binding=new AbortController();bindings.set(nav,binding);
 bindNaming(nav,{...hooks,shown:outlineRowsShown,focusRow});
queueMicrotask(readyRow);
 nav.querySelector<HTMLButtonElement>('[data-outline-draft]')?.addEventListener('click',()=>document.getElementById('edit-title')?.focus(),{signal:binding.signal});
 if(treeView())nav.querySelectorAll<HTMLElement>('[data-task]').forEach(row=>row.setAttribute('aria-description','Enter adds a task directly below. Alt+] indents; Alt+[ promotes. Tab moves on.'));
 const handle=async(e:KeyboardEvent,titleId?:string)=>{
  if(document.querySelector('dialog[open]'))return;
  const target=e.target as HTMLElement;if(!titleId&&!target.matches('[data-task]'))return;
  const key=outlineKeyboardKey(e,!!titleId&&coarsePointer()),action=key==='create'?key:titleId?null:outlineRowMoveKey(e);if(!action)return;
  if(action==='create'){
   // In the open task Enter ends its name, and goes to its row where the list shows; there, and there alone, Enter adds below.
   if(titleId){e.preventDefault();e.stopPropagation();target.blur();focusRow(titleId);
    // The new name draws the page again once it is kept, which can take the focus from the row.
    void settle().then(()=>setTimeout(()=>{if(document.activeElement===document.body)focusRow(titleId);})).catch(()=>{});return;}
   if(!treeView())return;
   e.preventDefault();e.stopPropagation();nameBelow(target.dataset.task!,target.getAttribute('aria-expanded')==='true');return;
  }
  e.preventDefault();e.stopPropagation();
  const id=titleId??target.dataset.task!,view=workspaceView,scope=taskEditScope();
  // Enter on a row while the previous Enter is still saving (a slow device store) waits for it, as the new row's title does.
  // So does each row move, and none is lost.
  while(busy)await idle;
  busy=true;const here=stillHere();
  idle=(async()=>{
   firstThings();await ready();guard(view,scope);
   const to=keyboardDestination(local.workspace,id,action==='outdent',false,outlineRowsShown());if(!to){message('No valid move at this level.');return;}
   const seen=local.workspace;
   if(inNativeMode())await moveNativeTask(id,to);
   else await recorded(`${action==='outdent'?'outdented':'indented'} “${local.workspace.tasks.find(t=>t.id===id)!.title}”`,id,current=>{guard(view,scope);const workspace=moveSince(seen,current.workspace,id,to);if(!workspace)return null;return{...current,workspace,dirty:true,...({})};},{publish:true,commit:{view}});
   guard(view,scope);if(here())hooks.reveal(id);else hooks.refresh?.();refreshTaskEditorState();
  })().catch(error).finally(()=>{busy=false;});
 };
 nav.addEventListener('keydown',e=>handle(e),{signal:binding.signal,capture:true});
 if(!document.getElementById('outline-birth')&&selected){const title=document.getElementById('edit-title');if(title)title.onkeydown=e=>handle(e,selected!);}
}
