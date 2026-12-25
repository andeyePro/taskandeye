import{DEFAULT_PRIORITY}from'../decimal-priority';
import{outlineKeyboardKey,outlineTitleKey,outlineRowMoveKey,outlineGraph,keyboardDestination,destinationParent,currentBirth,draftDestination,draftDateKeys,OutlinePlaceChanged,type OutlineFields,type OutlineBirth}from'./outline-keyboard';
import{moveSince}from'../outline-moves';
import{captureHasChanges}from'../device-capture';
import{recorded,taskTitleField,taskNotesField,captureRecord,prepareOutlineCaptureRecord,changeCaptureRecord,positionCaptureRecord,retryCaptureRecord,saveCaptureRecord,taskEditScope,taskEditExport,discardCaptureRecord,refreshTaskEditorState}from'./task-editor';
import{local,requireWorkspaceView,selectTask,workspaceView,resetSearchView,render,selected,outlineMode,searchQuery}from'./state';
import{firstThings,idle as nothingSaving,ready,settle,shortTitle,stillHere}from'./settle';
import{searchNeedle}from'../search-occurrences';
import{inNativeMode}from'./native-owner';
import{moveNativeTask}from'./native-control';
import{outlineRowsShown,treeRows}from'./outline';
import{downloadJson,error,message}from'./dom';
import{recordDiscard,undoNotice}from'./undo';
import{TYPED_DATE,showTypedDate}from'./typed-date-chip';
import{bindTextareaField}from'../textarea-fields';
import{escapeHtml as esc}from'../plain-links';
import{coarsePointer,isPrimaryShortcut}from'../keyboard-shortcuts';
import{focusField,pageToTop}from'./scroll-keeper';
type Hooks={reveal:(id:string)=>void;refresh?:()=>void};
let busy=false,waiting=false,idle:Promise<void>=Promise.resolve();
const activeDrafts=new Map<string,string|null>();
const treeOutline=():boolean=>(outlineMode()==='not-completed'||outlineMode()==='all')&&!searchNeedle(searchQuery);
export function pauseOutlineDraft():void{
 const scope=taskEditScope(),d=captureRecord().draft;activeDrafts.set(scope,null);
 // Beta: an empty new row left behind is dropped, so the next Enter or New task starts where the person is.
 if(d&&!d.title&&!d.context&&Object.hasOwn(d,'outlineBirth'))void discardCaptureRecord(scope,d.revision).catch(()=>{});
}
const showDraftPane=():void=>{void import('./native-sidebar').then(m=>{m.showPhonePane('task');document.getElementById('edit-title')?.focus();});};
export function resumeOutlineDraft():void{const b=readBirth();if(!b)return;activeDrafts.set(taskEditScope(),b.taskId);showDraftPane();render();document.getElementById('edit-title')?.focus();}
// Beta on a touch screen: a toggle on the new row and in the New task sheet chooses whether Return opens the task or adds
// the next one, as Shift+Return does on a keyboard. This device keeps the one choice for both; it starts at opening the task.
const RETURN_KEY='taskandeye-return-adds-next-v1';
let addsNext:boolean|undefined;
export function returnAddsNext():boolean{if(addsNext===undefined)try{addsNext=localStorage.getItem(RETURN_KEY)==='true';}catch{addsNext=false;}return addsNext;}
export function chooseReturn(next:boolean):void{addsNext=next;try{localStorage.setItem(RETURN_KEY,String(next));}catch{ /* The choice lasts for this page. */ }}
export const returnToggle=(id:string):string=>(coarsePointer())?`<button type="button" id="${id}" class="conversation-icon"></button>`:'';
function showReturn(toggle:HTMLButtonElement,title:HTMLTextAreaElement):void{
 const next=returnAddsNext(),label=next?'Return adds the next task':'Return opens the task';
 toggle.setAttribute('aria-pressed',String(next));toggle.setAttribute('aria-label',label);toggle.title=label;title.enterKeyHint=next?'next':'done';
 toggle.innerHTML=`<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${next?'M10 3v14M3 10h14':'m7 3 7 7-7 7'}"/></svg>`;
}
// A tap on the toggle leaves the caret and the keyboard in the title.
export function bindReturn(toggle:HTMLButtonElement,title:HTMLTextAreaElement):void{showReturn(toggle,title);toggle.onpointerdown=e=>e.preventDefault();toggle.onclick=()=>{chooseReturn(!returnAddsNext());showReturn(toggle,title);if(document.activeElement!==title)title.focus();};}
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
export function outlineDraftPanel():string{
 const active=activeOutlineDraft();if(!active)return '';const {draft:d}=active;
 // Decimal priorities offer the values the old words became, as the task panel's Priority menu does; any other number is kept.
 const open=`<div id="outline-birth" data-draft-view="${esc(workspaceView)}" data-draft-scope="${esc(taskEditScope())}" data-draft-id="${esc(d.taskId)}">`;
 // The beta draft is a title and notes; every other property is added once the task is saved.
 return `${open}${taskTitleField(d.title,false,returnToggle('outline-birth-return'))}${TYPED_DATE}<section class="task-essentials"><div class="context">${taskNotesField(d.context,false,true)}<section class="task-editor-actions"><p id="outline-birth-status" role="status"></p><details id="outline-birth-options" class="task-edit-menu" hidden><summary aria-label="Draft options" title="Draft options">⋯</summary><button type="button" id="outline-birth-retry">Retry draft storage</button><button type="button" id="outline-birth-review">Use current outline position</button><button type="button" id="outline-birth-download">Download draft</button></details><div class="tool-actions"><button type="button" id="outline-birth-edit" class="primary" title="Save (Enter)">Save</button><button type="button" id="outline-birth-close" class="task-share" aria-label="Close and keep the draft" title="Close and keep the draft"><svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m5 5 10 10M15 5 5 15"/></svg></button><button type="button" id="outline-birth-discard" class="task-share" aria-label="Discard draft" title="Discard draft"><svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11"/></svg></button></div></section></div></section></div>`;
 
}
function mount(nav:HTMLElement,hooks:Hooks):void{
 const b=readBirth(),state=captureRecord();if(!b||!state.draft)return;
 const box=document.getElementById('outline-birth');if(!box)return;
 const view=workspaceView,scope=state.scope,d=state.draft;
 if(box.dataset.bound==='true')return;box.dataset.bound='true';
 const anchor=b.to.kind==='parent'?b.to.parent:b.to.sibling;
 const title=box.querySelector<HTMLTextAreaElement>('#edit-title')!,read=bindTextareaField(title,d.title),notes=box.querySelector<HTMLTextAreaElement>('#edit-context')!,readNotes=bindTextareaField(notes,d.context),label=box.querySelector<HTMLElement>('#outline-birth-status')!;
 // Typing only rewrites this device's draft record, so a background sync or agent write in flight never refuses it.
 const toggle=box.querySelector<HTMLButtonElement>('#outline-birth-return');
 if(toggle)bindReturn(toggle,title);
 const same=()=>{guard(view,scope);if(captureRecord().draft?.taskId!==b.taskId)throw Error('This draft changed. Reopen it before continuing.');};
 const closeButton=box.querySelector<HTMLButtonElement>('#outline-birth-close'),syncClose=()=>{if(closeButton)closeButton.disabled=!!captureRecord().problem;};
 const keepWords=(dateAsWords:string)=>{try{same();void changeCaptureRecord(scope,{title:read(),context:readNotes(),dateAsWords}).then(()=>status()).catch(fail);showDate();title.focus();}catch(e){fail(e);}},showDate=()=>showTypedDate(box,captureRecord().draft,keepWords);
 const status=(problem='')=>{syncClose();showDate();const issue=problem||captureRecord().problem;label.textContent=issue||('');const recovery=box.querySelector<HTMLDetailsElement>('#outline-birth-options'),details=box.querySelector<HTMLDetailsElement>('#task-details');if(issue&&recovery){recovery.hidden=false;recovery.open=true;if(details)details.open=true;}};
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
  busy=true;let finished=()=>{};idle=new Promise(r=>finished=r);title.readOnly=true;notes.readOnly=true;const controls=[...box.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement|HTMLTextAreaElement>('input,select,button')];controls.forEach(input=>input.disabled=true);
  try{firstThings();await settle();same();await action();}catch(e){fail(e);}finally{busy=false;finished();title.readOnly=false;notes.readOnly=false;controls.forEach(input=>input.disabled=false);syncClose();}
  // When the draft's place has gone, the one recovery is in view and focused, not inside closed details.
  if(review&&box.isConnected){review=false;box.querySelector<HTMLButtonElement>('#outline-birth-review')!.focus();}
 };
 const save=async(next:boolean,compose=false)=>{await retryCaptureRecord(scope);await settle();same();const birth=readBirth();if(!birth)throw Error('The draft position is unavailable. Your text is kept.');const result=await saveCaptureRecord(scope,birth);requireWorkspaceView(view);if(taskEditScope()!==scope)throw Error('The account changed.');if(!result.closed)throw Error('Newer draft text was retained. Review before continuing.');resetSearchView();selectTask(result.taskId);hooks.reveal(result.taskId);
  if(next)await start(result.taskId,nav,hooks);else{render();
   if(document.querySelector('.layout[data-phone-pane]')&&matchMedia('(max-width: 759px)').matches)pageToTop('saved-task');else focusField(compose&&document.getElementById('message-draft')||document.getElementById('edit-context'),'saved-task');}
 };
 title.onkeydown=e=>{
  if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();
   // Beta: Escape on an empty new row drops it, as leaving it does, and a phone shows the outline again.
   if((!read())&&!readNotes()){pauseOutlineDraft();render();void import('./native-sidebar').then(m=>{if(document.querySelector('.layout[data-phone-pane]')&&matchMedia('(max-width: 759px)').matches)m.showPhonePane('outline');focusRow(anchor??'');});return;}
   focusRow(anchor??'');return;}
  const key=outlineTitleKey(e,!!toggle&&returnAddsNext(),!!toggle),action=key==='next'?'create':key;if(!action||(action!=='create'&&action!=='open')&&!treeOutline())return;
  e.preventDefault();e.stopPropagation();
  // Beta: Tab and Shift+Tab move only this device's draft, at once, like typing; focus stays in the title.
  if(action!=='create'&&action!=='open'){if(busy)return;try{same();const birth=readBirth()!,to=draftDestination(local.workspace,birth,captureRecord().draft!.parent,action==='outdent',outlineRowsShown());if(!to){status('No valid move at this level.');return;}
   const storing=positionCaptureRecord(scope,destinationParent(local.workspace,to),{...birth,graph:outlineGraph(local.workspace),to});hooks.refresh?.();title.focus();void storing.then(()=>status()).catch(fail);}catch(e){fail(e);}return;}
  void run(async()=>{if(action==='create'||action==='open'){await save(action==='create',action==='open');return;}const birth=readBirth()!,to=draftDestination(local.workspace,birth,captureRecord().draft!.parent,action==='outdent',outlineRowsShown());if(!to){status('No valid move at this level.');return;}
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
 
 // Beta: Enter always starts below this row. A draft left elsewhere is saved where it was first, or dropped when empty.
 if(existing&&prior&&(prior.title||prior.context)){const{parent,birth}=currentBirth(local.workspace,existing,prior.parent);await positionCaptureRecord(scope,parent,birth);if(!(await saveCaptureRecord(scope,birth)).closed)throw Error('Newer draft text was retained. Review before continuing.');await settle();guard(view,scope);const named=prior.title.trim();if(named)message(`Draft saved as a task: ${shortTitle(named)}`);}
 else if(!existing&&prior&&captureHasChanges(prior))throw Error('Resume or discard the existing capture draft before creating a sibling. Its text is retained.');
 const open=[...nav.querySelectorAll<HTMLElement>('[data-task]')].find(e=>e.dataset.task===id)?.getAttribute('aria-expanded')==='true';
 const storing=prepareOutlineCaptureRecord(id,open);
 activeDrafts.set(scope,captureRecord().draft!.taskId);showDraftPane();render();
 const currentNav=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]')??nav;mount(currentNav,hooks);document.getElementById('edit-title')?.focus();
 await storing;

}
export function bindOutlineKeyboard(nav:HTMLElement,hooks:Hooks):void{
 bindings.get(nav)?.abort();const binding=new AbortController();bindings.set(nav,binding);
 try{mount(nav,hooks);}catch(e){error(e);}
 nav.querySelector<HTMLButtonElement>('[data-outline-draft]')?.addEventListener('click',()=>document.getElementById('edit-title')?.focus(),{signal:binding.signal});
 nav.querySelectorAll<HTMLElement>('[data-task]').forEach(row=>row.setAttribute('aria-description','Enter adds a task directly below. Alt+] indents; Alt+[ promotes. Tab moves on.'));
 const handle=async(e:KeyboardEvent,titleId?:string)=>{
  if(document.querySelector('dialog[open]'))return;
  const target=e.target as HTMLElement;if(!titleId&&!target.matches('[data-task]'))return;
  const key=outlineKeyboardKey(e,!!titleId&&coarsePointer()),action=key==='create'?key:titleId?null:outlineRowMoveKey(e);if(!action)return;
  e.preventDefault();e.stopPropagation();
  const id=titleId??target.dataset.task!,view=workspaceView,scope=taskEditScope();
  // Enter on a row while the previous Enter is still saving (a slow device store) waits for it, as the new row's title does.
  // So does each row move, and none is lost; Enter pressed over and over starts one row.
  if(busy){const once=action==='create';if(once&&waiting)return;if(once)waiting=true;while(busy)await idle;if(once)waiting=false;}
  busy=true;const here=stillHere();
  idle=(async()=>{
   firstThings();if(action!=='create'||!nothingSaving())await ready();guard(view,scope);if(action==='create'){await start(id,nav,hooks);return;}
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
