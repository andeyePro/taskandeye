import'../selected-completion-status.css';
import'../task-details.css';
import{currentStrategy}from'../strategy';
import{quickNow}from'../quick-first';
import{changeQuickLength,changeQuickRun,switchQuickFirst}from'./quick-first';
import{selectedCompletionStatus,selectedCompletionStatusHTML}from'../selected-completion-status';
import{inNativeMode,nativeNodeHead}from'./native-owner';
import{submitNativeControl,nativeCompletionPreview,cancelNativeCompletion,moveNativeTask,bindNativeControls}from'./native-control';
import{trackNativeTaskTransaction}from'../native-capacity';
import{openCapture}from'./capture';
import{templateMenuItem}from'./templates';
import{openTaskPopover}from'../task-content-preferences';
import{hereNames,focusLimited,holdingUp,inFocus,doneSteps,elsewhereText,emptyNextMessage,finishedParents,nextCandidates,nextOverload,nextReady,nextReasonText,nextUnestimated,nextWaits,overloadText,shortWhen,unestimatedText,urgentElsewhere,type NextCandidate}from'../priority-navigation';
import{unkeptOwnerTasks}from'./agent-exchange';
import{leaveTask,newAnswers,nextConversation,passAnswer}from'./browser-agent-connection';
import{reveal}from'./panels';
import{escalatedTasks}from'./awaiting';
import{offerAnyTime,offerFinishedParent,warnElsewhere}from'./welcome';
import{offerAllTasks}from'./next-mode-menu';
import{askStillDoing}from'./still-doing';
import{flushTaskEditor,taskEditorDraftIDs,taskEditorHasDraft,refreshTaskEditorState}from'./task-editor';
import{passReview,reviewText}from'../review-days';
import{error,localDate,message,on,reenable,tell}from'./dom';
import{firstThings,settle,shortTitle}from'./settle';
import{afterPaint}from'../after-paint';
import{showFirst}from'./show-first';
import{continued,sharedNow,sharing}from'../share-work';
import{pressNext,touches}from'./next-press';
import{nextChose,providePress}from'./why-next';
import{energyEmptyText,energyHeld,energyNote,energyOffers,energyTouch,provideMoveOn,withinEnergy}from'./energy';
import{MAX_ESTIMATE_MINUTES,estimateMinutes,rememberEstimateUnit,type EstimateUnit}from'../estimate-units';
import{shakeMenuItem,shownFirst,undoable,undoMenuItems,undoNotice}from'./undo';
import'./abandoned-menu';
import type{Local}from'../storage';
import{syncFocus,offerFocusLeft}from'./focus';
import{offerPast}from'./next-empty';
import{archiveFinishedGuide}from'./guide-end';
import{nothingWhy}from'../next-empty';
import{nextMode}from'../next-mode';
import{focusScope}from'../focus';
import{setCurrentPlace}from'../places';
import{breadcrumbPanel,focusOutline,outlineNeighbour,parentPicker,refreshSearch,rowGlyph}from'./outline';
import{showPhonePane}from'./native-sidebar';
import{manualTimePanel,timeLogEntries}from'./timer';
import{changed,commit,completionIntent,core,lifecycleView,local,render,requireWorkspaceView,resetSearchView,resetSelection,saveDrafts,saveQueue,selectTask,selected,setCompletionIntent,setRaisedByNext,setRevealOutline,setShowArchivedBranches,setTaskLifecycleIntent,showArchivedBranches,task,taskLifecycleIntent,workspaceView}from'./state';
import{BASIC_DATE_KEYS,type BasicDates,type DatePreview,applyBasicDates,previewBasicDates}from'../basic-dates';
import{occurrenceDue}from'../repeats';
import{applyAgentProject,previewAgentProject}from'../agent-project';
import{type CompletionMode,type CompletionPreview,applyCompletion,completionPreview,nativeCompletionRows,sameChoices}from'../completion';
import{DEFAULT_PRIORITY,IMPORTANCE_ERROR,importanceNote,parseImportance}from'../decimal-priority';
import{type DurationPreview,applyDuration,planDuration,previewDuration}from'../estimate-duration';
import{Lifecycle,acknowledgeParentReview,applyArchive,archivePreview,lifecycleFlags,parentReviewIntentSignature,sameBranch}from'../lifecycle';
import{type Task,type Workspace,stopTimer,timestamp}from'../model';
import{linkKept}from'../record-undo';
import{asksBeforeDelete,deleteTasks}from'../task-delete';
import{deleteWithUndo,type Deleted}from'../task-undelete';
import{keptText}from'../diary';
import{mergeTasks,type Merged}from'../task-merge';
import{type MadeSubtask,nextStepToSubtask,undoNextStepSubtask}from'../next-step';
import{type DependencyReport}from'../native-dependencies';
import{openStepsRefusal}from'../blockers';
import{isMeeting}from'../meetings';
import{parseNativeBridge}from'../native-schema';
import{taskLink}from'../navigation';
import{personalMessageFlags}from'../personal';
import{escapeHtml as esc,plainLinks}from'../plain-links';
import{readinessDetails}from'../readiness';
import{type MetadataPreview,type TaskMetadata,applyMetadata,metadata,previewMetadata}from'../task-metadata';
import{movePreview,moveTask}from'../task-tree';
import{pageSlice}from'../paging';
import{iso,revealDetails}from'../ui';
import{localDisplay,localInputValue,parseLocalInput}from'./local-date-input';
import{type LinkRequest,type LinkPreview as RelationPreview,applyLinkEdit,effectiveLinkState,previewLinkEdit}from'../web-links';
import{pageToTask,pageToTop,toTop}from'./scroll-keeper';
import{drawn,overStored,settled}from'./typed-over';
const archiveHistoryLimits=new Map<string,number>();
const icon=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
const I={merge:icon('<path d="M5 3v3a4 4 0 0 0 4 4h1v7M15 3v3a4 4 0 0 1-4 4h-1M7 14l3 3 3-3"/>'),move:icon('<path d="M5 3v8a3 3 0 0 0 3 3h8M13 11l3 3-3 3"/>'),history:icon('<path d="M3.5 10a6.5 6.5 0 1 0 1.9-4.6M3.5 3.5v3h3"/><path d="M10 6.5V10l2.5 1.5"/>'),reopen:icon('<path d="M4 10a6 6 0 1 1 1.8 4.3M4 15.5V12h3.5"/>'),abandon:icon('<circle cx="10" cy="10" r="6.5"/><path d="M6.5 10h7"/>'),archive:icon('<rect x="3" y="4" width="14" height="4" rx="1"/><path d="M4.5 8v7.5h11V8M8.5 11h3"/>'),delete:icon('<path d="M4 6h12M8 6V4h4v2M5.5 6l1 10h7l1-10"/>')};
export const pinIcon=icon('<path d="M10 17.5V13M6 13h8l-1.5-3V4.5h-5V10z"/>'),trashIcon=I.delete;
function abandonEffect(waiting:number):string{return waiting===0?'No other task is waiting on this one.':waiting===1?'1 task waiting on this one can then go ahead.':`${waiting} tasks waiting on this one can then go ahead.`;}
function lifecycleQuestion(w:Workspace,t:Task,kind:NonNullable<typeof taskLifecycleIntent>['kind']):string{return kind==='delete'?`Delete “${esc(t.title||'Untitled task')}”${w.tasks.some(x=>x.parent===t.id)?' and everything under it':''}?`:kind==='abandon'?'Abandon this task?':kind==='archive'?'Archive this finished project?':'Restore this branch?';}
// What becomes of the diary entries in what is deleted or archived, before it is.
function diaryKept(w:Workspace,id:string,kind:string):string{const said=kind==='delete'||kind==='archive'?keptText(w,[id],kind):'';return said?`<p data-diary-kept>${said}</p>`:'';}
const lifecycleConfirmLabel={abandon:'Abandon task',archive:'Archive branch',restore:'Restore branch',delete:'Delete'};
// Beta: a parent whose steps are all closed waits for the person to complete it or keep it.
export const allStepsDone=(t:Task):boolean=>{const f=lifecycleFlags(core,lifecycleView(local.workspace)).get(t.id)!;return Boolean(f&Lifecycle.parentReview&&f&Lifecycle.children);};
// The steps behind "All steps done": the Open view hides them, and the person is asked to complete without seeing what was done.
function doneStepList(id:string):string{
 const{steps,more}=doneSteps(local.workspace,id);
 return steps.length?`<ul class="done-steps" aria-label="Done steps">${steps.map(s=>`<li><a href="${esc(taskLink(local.workspace.id,s.id))}"><span aria-hidden="true">✓</span> ${esc(s.title||'Untitled task')}</a></li>`).join('')}${more?`<li class="done-steps-more">and ${more} more</li>`:''}</ul>`:'';
}
// Beta: what needs the person about this task's place in its branch, shown by the task rather than in the ⋯ menu.
// A parent whose last child moved away is simply a task again: no former-parent prompt. Add step, just below, adds another.
export function lifecycleNotices(t:Task):string{
 const f=lifecycleFlags(core,lifecycleView(local.workspace)).get(t.id)!;
 return `${allStepsDone(t)?`<div class="parent-guidance" role="group" aria-label="All steps done"><p>All steps done.</p>${doneStepList(t.id)}<button id="review-complete-parent" type="button" class="primary">Complete ${esc(t.title||'Untitled task')}</button><button id="review-keep-parent" type="button">Keep ${t.state==='blocked'?'blocked':'open'}</button></div>`:''}${t.archivedAt!==undefined?`<p class="archive-banner">Archived <time datetime="${iso(t.archivedAt)}">${esc(localDisplay(t.archivedAt))}</time>.</p>`:f&Lifecycle.inArchive?'<p class="archive-banner">Inside an archived branch.</p>':''}`;
}
// Beta: Archive shows only when the branch can be archived; a confirmation replaces the menu, its verb filled.
function betaLifecycle(w:Workspace,t:Task,eligible:boolean):string{
 const intent=taskLifecycleIntent?.taskId===t.id?taskLifecycleIntent:null,locked=t.archivedAt===undefined&&!eligible;
 if(intent){const waiting=intent.kind==='abandon'?w.tasks.filter(x=>x.dependencies.includes(t.id)).length:0;return `<section class="task-lifecycle" aria-label="Task lifecycle"><section class="lifecycle-choice" aria-label="Task lifecycle confirmation"><p class="lifecycle-question">${lifecycleQuestion(w,t,intent.kind)}</p>${waiting?`<p>${abandonEffect(waiting)}</p>`:''}${diaryKept(w,t.id,intent.kind)}<div class="lifecycle-buttons"><button id="cancel-task-lifecycle" class="plain">Cancel</button><button id="confirm-task-lifecycle" class="${intent.kind==='delete'||intent.kind==='abandon'?'destructive-fill':'primary'}">${lifecycleConfirmLabel[intent.kind]}</button></div></section></section>`;}
 return `<section class="task-lifecycle" aria-label="Task lifecycle">${t.state==='dropped'?`<button id="reopen-abandoned" class="overflow-item">${I.reopen}Reopen</button>`:''}${t.state==='dropped'?'':`<button id="abandon-task" class="overflow-item">${I.abandon}Abandon</button>`}<button id="archive-task" class="overflow-item" ${locked?'disabled hidden':''}>${I.archive}${t.archivedAt===undefined?'Archive':'Restore'}</button><button id="delete-task" class="overflow-item destructive">${I.delete}Delete</button></section>`;
}
function lifecyclePanel(t:Task):string {
  const w=local.workspace,viewWorkspace=lifecycleView(w),flags=lifecycleFlags(core,viewWorkspace),f=flags.get(t.id)!;
  const eligible=Boolean(f&Lifecycle.subtreeClosed)&&!(f&(Lifecycle.timer|Lifecycle.pending));
  return betaLifecycle(w,t,eligible);
  
}
export function refreshArchiveAvailability():void {
 const t=task(),button=document.getElementById('archive-task')as HTMLButtonElement|null;if(!t||!button)return;
 const f=lifecycleFlags(core,lifecycleView(local.workspace)).get(t.id)!;
 button.disabled=t.archivedAt===undefined&&(!(f&Lifecycle.subtreeClosed)||!!(f&(Lifecycle.timer|Lifecycle.pending)));
 button.hidden=button.disabled;
}
// Merge into…: one press on the task to merge into, with Undo in the notice. What is typed in either is saved first.
async function mergeInto(from:string,to:string,view:string):Promise<void>{
 requireWorkspaceView(view);await flushTaskEditor();await saveDrafts();
 const workspaceId=local.workspace.id,label=(w:Workspace)=>`merged “${w.tasks.find(t=>t.id===from)?.title??''}”`;let done:Merged|undefined,named='';
 await undoable(label,from,current=>{
  if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was merged.');
  named=label(current.workspace);done=mergeTasks(current.workspace,from,to,Date.now());return{...current,workspace:done.workspace,dirty:true};
 },{publish:true,commit:{view},step:()=>({label:named,target:from,tasks:[],merge:done!.undo})});
 selectTask(to);undoNotice(`Merged into “${local.workspace.tasks.find(t=>t.id===to)?.title??'another task'}”.${done!.grants?' An agent’s permission for it ended.':''}`);
}
const stateOf=(w:{tasks:readonly Task[]},id:string)=>w.tasks.find(t=>t.id===id)?.state;
async function deleteTask(id:string,parent:string|null,workspaceId:string,view:string):Promise<void>{
 const neighbour=(!parent)?outlineNeighbour(id):undefined;let deleted:Deleted,named='';
 await undoable(()=>named,id,current=>{if(current.workspace.id!==workspaceId)throw new Error('Workspace changed. Review the action again.');named=`deleted “${current.workspace.tasks.find(t=>t.id===id)?.title??''}”`;const done=deleteWithUndo(current.workspace,id);deleted=done.deleted;return{...current,workspace:done.workspace,dirty:true};},{publish:true,commit:{view},step:()=>({label:named,target:id,tasks:[],deleted})});
 setTaskLifecycleIntent(null);if(parent)selectTask(parent);else{if(neighbour)selectTask(neighbour);else{resetSelection();render();}
  // Beta phone: a deleted top-level task leaves the list, where the row that took its place shows the delete.
  if((matchMedia('(max-width: 759px)').matches)&&document.querySelector('.layout[data-phone-pane]')){showPhonePane('outline');if(selected)focusOutline(selected);}}
 undoNotice('Task deleted.');
}
export function bindLifecycle():void {
  on('show-archived-branches','click',()=>{setShowArchivedBranches(!showArchivedBranches);render();});
  const t=task();if(!t)return;const wid=local.workspace.id,view=workspaceView,id=t.id;
  for(const [buttonId,kind]of [['abandon-task','abandon'],['archive-task',t.archivedAt===undefined?'archive':'restore']]as const){
    const button=document.getElementById(buttonId)as HTMLButtonElement|null;
    if(button)button.onclick=()=>{if(!button.isConnected||button.disabled)return;requireWorkspaceView(view);if(selected!==id||local.workspace.id!==wid)throw new Error('Review the current task first.');setTaskLifecycleIntent({kind,taskId:id,workspaceId:wid,view,...(kind==='abandon'?{completion:completionPreview(local.workspace,id)}:{archive:archivePreview(local.workspace,id,kind==='archive')})});render();document.getElementById('confirm-task-lifecycle')?.focus();};
  }
  on('delete-task','click',async()=>{requireWorkspaceView(view);if(selected!==id||local.workspace.id!==wid)throw new Error('Review the current task first.');await flushTaskEditor();await saveDrafts();deleteTasks(local.workspace,id);
    if(!asksBeforeDelete(local.workspace,[id])){if(document.querySelector('#property-overflow:not([hidden])'))document.getElementById('task-more')?.click();await deleteTask(id,t.parent,wid,view);return;}
    setTaskLifecycleIntent({kind:'delete',taskId:id,workspaceId:wid,view});render();document.getElementById('confirm-task-lifecycle')?.focus();});
  const confirmButton=document.getElementById('confirm-task-lifecycle')as HTMLButtonElement|null,intent=taskLifecycleIntent;
  if(confirmButton&&intent?.kind==='delete')confirmButton.onclick=()=>{if(!confirmButton.isConnected||confirmButton.disabled)return;confirmButton.disabled=true;void deleteTask(intent.taskId,t.parent,intent.workspaceId,intent.view).catch(error).finally(reenable(confirmButton));};
  else if(confirmButton&&intent)confirmButton.onclick=()=>{if(!confirmButton.isConnected||confirmButton.disabled)return;confirmButton.disabled=true;
    const change=(current:Local):Local|null=>{if(current.workspace.id!==intent.workspaceId)throw new Error('Workspace changed. Review the action again.');if(intent.completion&&stateOf(current.workspace,intent.taskId)!==stateOf(intent.completion,intent.taskId))throw new Error('This task was changed meanwhile, so it was left as it is.');if(intent.archive&&!sameBranch(intent.archive,current.workspace))throw new Error('This branch was changed just now, so nothing was done. Check it, then press again.');const workspace=intent.archive?applyArchive(core,current.workspace,archivePreview(current.workspace,intent.taskId,intent.archive.archive)):applyCompletion(core,current.workspace,completionPreview(current.workspace,intent.taskId),'abandon');return workspace?{...current,workspace,dirty:true}:null;};
    void (undoable(w=>intent.kind==='abandon'?completionLabel('abandon',w,intent.taskId):`${intent.kind}d “${w.tasks.find(t=>t.id===intent.taskId)?.title??''}”`,intent.taskId,change,{publish:true,commit:{view:intent.view},repeats:true})).then(()=>{setTaskLifecycleIntent(null);const properties=document.getElementById('task-properties');if(properties)openTaskPopover(properties,null);render();if(properties)document.getElementById('task-more')?.focus({preventScroll:true});undoNotice({abandon:'Task abandoned.',archive:'Branch archived.',restore:'Branch restored.',delete:'Task deleted.'}[intent.kind]);}).catch(e=>{
      // Asked again of the branch as it is now, so the next press is not refused for the same change.
      if(intent.archive&&taskLifecycleIntent===intent&&stateOf(local.workspace,intent.taskId)){setTaskLifecycleIntent({...intent,archive:archivePreview(local.workspace,intent.taskId,intent.archive.archive)});render();}
      error(e);
    }).finally(reenable(confirmButton));
  };
  on('cancel-task-lifecycle','click',()=>{setTaskLifecycleIntent(null);render();});
  on('reopen-abandoned','click',async()=>{requireWorkspaceView(view);if(selected!==id||local.workspace.id!==wid)throw new Error('Review the current task first.');await reopenTask(id);});
  on('review-complete-parent','click',()=>document.getElementById('done')?.click());
  on('review-add-step','click',()=>openCapture(id));
  const expectedReview=document.getElementById('review-keep-parent')?parentReviewIntentSignature(lifecycleView(local.workspace),id):undefined;
  on('review-keep-parent','click',async()=>{await commit(current=>{const workspace=acknowledgeParentReview(core,lifecycleView(current.workspace,current),id,Date.now(),expectedReview);if(!workspace)return null;
    if(current.workspace.parentReviewQueue===undefined)delete workspace.parentReviewQueue;else workspace.parentReviewQueue=current.workspace.parentReviewQueue.filter(x=>x!==id);
    return {...current,workspace,dirty:true,...(current.parentReviewQueue?{parentReviewQueue:{workspaceId:current.workspace.id,ids:current.parentReviewQueue.ids.filter(x=>x!==id)}}:{})};},true,{view});render();message(`Parent stays ${t.state}. Its children and history are unchanged.`);});
  document.querySelector<HTMLElement>('.task-picker[data-picker=merge]')?.addEventListener('click',e=>{const row=(e.target as Element).closest<HTMLButtonElement>('[data-merge-into]');if(!row||row.disabled)return;row.disabled=true;void mergeInto(id,row.dataset.mergeInto!,view).catch(error).finally(reenable(row));});
  for(const sheet of ['task-move','task-merge','task-history'])document.getElementById(sheet)?.addEventListener('toggle',e=>overflowSheets.set(JSON.stringify([view,wid,id,sheet]),(e.target as HTMLDetailsElement).open));
  on('archive-history-more','click',()=>{const key=JSON.stringify([view,wid,id]);archiveHistoryLimits.set(key,(archiveHistoryLimits.get(key)??20)+20);render();const details=document.querySelector<HTMLDetailsElement>('.archive-history');if(details)details.open=true;});
}
let taskHistoryId='';let taskHistoryLimit=20;
const operationLimits=new Map<string,number>();

type EstimateDraft={workspaceId:string;taskId:string;view:string;mode:'duration'|'minutes';raw:string;minutes:string;preview?:DurationPreview};
export const estimateDrafts=new Map<string,EstimateDraft>();
function durationView(raw:string):string{const p=planDuration(raw);return `<p>Exact duration spelling</p><pre class="duration-spelling">${esc(JSON.stringify(raw))}</pre><p>Known whole-minute conversion: ${p.wholeMinutes.toString()}. ${p.estimated?`Planning minutes: ${p.planningMinutes}.`:`Unestimated: ${p.planningMinutes}-minute planning allowance; this is not known estimated time.`}</p>`;}
// Beta: a next action with a link reads as text with the link live; a click away from the link, or Tab, edits it.
export function actionView(action:string):string{const links=plainLinks(action);return `<div id="action-view" class="action-view" ${links.includes('<a ')?'':'hidden'}>${links}</div>`;}
function importedEstimate(w:Workspace,t:Task):string{
 let original='';if(w.nativeImport)try{const{bridge}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy),n=bridge.snapshot.nodes.find(n=>n.id===t.id);if(n){if(typeof n.fields.estimate==='string')original=`<details><summary>Original imported estimate</summary>${durationView(n.fields.estimate)}<p>The historical source stays unchanged by current edits.</p></details>`;}}catch(e){original=`<p>${esc(e instanceof Error?e.message:'Original estimate unavailable.')}</p>`;}
 return original;
}
// Beta popover body: minutes are set in the task's own Estimate field, so this edits only an exact duration a task already has.
export function estimateEditor(w:Workspace,t:Task):string{
 const original=importedEstimate(w,t);if(t.estimateDuration===undefined&&!original)return '';
 return `<section class="estimate-duration"><textarea id="estimate-raw" rows="1" spellcheck="false" placeholder="P1DT30M" aria-label="Exact duration" title="Exact duration">${esc(t.estimateDuration??`PT${t.estimate}M`)}</textarea>${original}</section>`;
}
export function bindEstimate():void{
 if(!selected)return;const id=selected,view=workspaceView;
 // Beta: a changed exact duration saves at once; preview and apply run against the same workspace.
 on('estimate-raw','change',async e=>{const raw=(e.target as HTMLTextAreaElement).value;await saveQueue;requireWorkspaceView(view);await commit(current=>{const workspace=applyDuration(current.workspace,previewDuration(current.workspace,id,{kind:'duration',raw}));return workspace?{...current,workspace,dirty:true}:null;},true,{view});render();});
return;
 
}

type BasicDateKey=typeof BASIC_DATE_KEYS[number];
type BasicDateDraft={workspaceId:string;taskId:string;view:string;keys:readonly BasicDateKey[];values:Record<BasicDateKey,string>;preview?:DatePreview};
export const basicDateDrafts=new Map<string,BasicDateDraft>();
const dateLabels={hardDeadline:'Fixed deadline',softTarget:'Target',nextReviewAt:'Review on'}as const;
type DeadlineKey='due'|'hardDeadline';
// A repeat occurrence's Deadline is when it is due, never its start (walk-through 3, N4; see occurrenceDue).
export function shownDeadline(t:Task):{field:DeadlineKey;value:number|null;other:{field:DeadlineKey;value:number}|null}{
 const due=occurrenceDue(t)??null,hard=t.hardDeadline;
 if(hard!==undefined&&(due===null||hard<=due))return{field:'hardDeadline',value:hard,other:due===null?null:{field:'due',value:due}};
 return{field:'due',value:due,other:hard===undefined?null:{field:'hardDeadline',value:hard}};
}
// Fixed ticked before a date is chosen; the next date chosen is stored as the hard deadline.
const fixedIntent=new Set<string>();
const deadlineKey=(id:string)=>JSON.stringify([workspaceView,local.workspace.id,id]);
export function deadlineField(t:Task):string{
 const d=shownDeadline(t),fixed=d.value===null?fixedIntent.has(deadlineKey(t.id)):d.field==='hardDeadline';
 return `<div class="deadline-field"><input id="edit-due" type="datetime-local" aria-label="Deadline" value="${d.value===null?'':localDate(d.value)}"><label class="pin-toggle" title="Fixed deadline"><input id="edit-deadline-fixed" type="checkbox" aria-label="Fixed deadline" ${fixed?'checked':''}>${pinIcon}</label></div>`;
 
}
// The beta edits the hard deadline through Deadline above; here only when it is the second, later one.
// A second, later deadline kept from older data, with the way to remove it.
export function secondDeadline(t:Task):string{
 const other=shownDeadline(t).other;
 return !other?'':`<p class="other-deadline">This task also has a second${other.field==='hardDeadline'?', fixed':''} deadline: <time datetime="${esc(iso(other.value))}">${esc(localDisplay(other.value))}</time>. Deadline above shows the earlier one. <button id="remove-other-deadline" type="button">Remove the second deadline</button></p>`;
}
const dateValues=(t:Task)=>Object.fromEntries(BASIC_DATE_KEYS.map(k=>[k,t[k]===undefined?'':localInputValue(t[k]!)]))as BasicDateDraft['values'];
// Beta popover body: one date, saved when it changes.
export function dateEditor(t:Task,k:'softTarget'|'nextReviewAt'):string{
 return `<input id="date-${k}" data-basic-date="${k}" type="datetime-local" aria-label="${dateLabels[k]}" value="${esc(dateValues(t)[k])}">`;
}
// A changed date saves at once; preview and apply run against the same workspace, so the other dates are kept. The same from
// the task card and from a row of the outline (task-properties.ts rowEditor).
export async function saveBasicDate(id:string,view:string,k:BasicDateKey,input:string,undo?:string):Promise<void>{
  const value=parseLocalInput(input);await flushTaskEditor();await saveQueue;requireWorkspaceView(view);
  const change=(current:Local)=>{const t=current.workspace.tasks.find(t=>t.id===id);if(!t)return null;const proposal:BasicDates={};for(const key of BASIC_DATE_KEYS){const v=key===k?value:t[key];if(v!==undefined)proposal[key]=v;}const workspace=applyBasicDates(current.workspace,previewBasicDates(current.workspace,id,proposal));return workspace?{...current,workspace,dirty:true}:null;};
  await(undo?undoable(w=>`${undo} “${w.tasks.find(t=>t.id===id)?.title??''}”`,id,change,{publish:true,commit:{view}}):commit(change,true,{view}));render();
}
async function removeSecond(id:string,view:string):Promise<void>{
 await undoable(w=>`removed the second deadline of “${w.tasks.find(t=>t.id===id)?.title??''}”`,id,current=>{const t=current.workspace.tasks.find(t=>t.id===id),other=t&&shownDeadline(t).other;if(!other)return null;if(other.field==='due')t.due=null;else delete t.hardDeadline;return{...current,dirty:true};},{publish:true,commit:{view},repeats:true});
 render();undoNotice('Second deadline removed.');
}
export function bindBasicDates():void{
 if(!selected)return;const id=selected,view=workspaceView;
 // Beta: a changed date saves at once; preview and apply run against the same workspace, so the other dates are kept.
 document.querySelectorAll<HTMLInputElement>('[data-basic-date]').forEach(input=>input.onchange=()=>void saveBasicDate(id,view,input.dataset.basicDate as BasicDateKey,input.value).catch(error));
on('remove-other-deadline','click',async()=>{const t=local.workspace.tasks.find(t=>t.id===id),other=t&&shownDeadline(t).other;if(!other)return;requireWorkspaceView(view);await removeSecond(id,view);});
return;
 
}

export function bindAgentProject():void{
 if(!selected)return;const id=selected,view=workspaceView;
 on('agent-project-name','change',async e=>{const name=(e.target as HTMLInputElement).value.trim();await flushTaskEditor();await saveQueue;requireWorkspaceView(view);const p=previewAgentProject(local.workspace,id,name?{agentProject:name}:{});await commit(current=>{const workspace=applyAgentProject(current.workspace,p);return workspace?{...current,workspace,dirty:true}:null;},true,{view});render();});
return;
 
}
type MetadataDraft={workspaceId:string;taskId:string;view:string;proposal:TaskMetadata;preview?:MetadataPreview};
export const metadataDrafts=new Map<string,MetadataDraft>();
// Beta popover bodies: tags as chips with an inner × and a field that adds one on Enter, and Promised to; each saves at once.
// Origin source is kept as it is and not shown.
export function tagsEditor(t:Task):string{
 const tags=metadata(t).tags??[];
 return `<div class="tag-editor">${tags.map((tag,i)=>`<span class="tag-chip"><span>${esc(tag)}</span><button type="button" data-metadata-remove="${i}" aria-label="Remove tag" title="Remove tag"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8"/></svg></button></span>`).join('')}<input id="metadata-add" aria-label="Add tag" placeholder="Add tag" autocomplete="off" ${tags.length>=64?'disabled':''}></div>`;
}
export function promisedEditor(t:Task):string{return `<input id="metadata-promise" aria-label="Promised to" placeholder="Name" autocomplete="off" value="${esc(metadata(t).promisedTo??'')}">`;}
export function bindMetadata():void{
 if(!selected)return;const id=selected,view=workspaceView;
 {
  const save=async(edit:(value:TaskMetadata)=>void)=>{await saveQueue;requireWorkspaceView(view);await commit(current=>{const t=current.workspace.tasks.find(t=>t.id===id);if(!t)return null;const value=structuredClone(metadata(t));edit(value);const workspace=applyMetadata(current.workspace,previewMetadata(current.workspace,id,value));return workspace?{...current,workspace,dirty:true}:null;},true,{view});render();};
  const add=document.getElementById('metadata-add')as HTMLInputElement|null;
  const addTag=async()=>{const tag=add!.value.normalize('NFC');if(!tag.trim())return;if([...tag].length>64)throw new Error('A tag can be up to 64 characters. Shorten it to add it.');add!.value='';try{await save(value=>{(value.tags??=[]).push(tag);});}catch(e){add!.value=tag;throw e;}document.getElementById('metadata-add')?.focus({preventScroll:true});};
  if(add){add.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();void addTag().catch(error);}};add.onchange=()=>void addTag().catch(error);}
  document.querySelectorAll<HTMLButtonElement>('[data-metadata-remove]').forEach(button=>button.onclick=()=>void save(value=>{value.tags?.splice(Number(button.dataset.metadataRemove),1);if(!value.tags?.length)delete value.tags;}).catch(error));
  on('metadata-promise','change',async e=>{const name=(e.target as HTMLInputElement).value;await save(value=>{if(name)value.promisedTo=name;else delete value.promisedTo;});});
  return;
 }
 
}

type RelationDraft={noteEdited?:boolean;workspaceId:string;taskId:string;view:string;query:string;request:LinkRequest;preview?:RelationPreview};
export const relationDrafts=new Map<string,RelationDraft>();let relationLimit=20;
const relationKey=()=>JSON.stringify([workspaceView,local.workspace.id,selected]);
function relationTable(w:Workspace){return w.linkEdits?effectiveLinkState(w).snapshot:w.nativeLinks??{links:{},link_ops:{},contested:[],shadowed:[]};}
export function bindRelations():void{
 const key=relationKey(),w=local.workspace,id=selected??'workspace',view=workspaceView;
 const open=(request:LinkRequest)=>{if(!id)return;const draft:RelationDraft={workspaceId:w.id,taskId:id,view,query:'',request};if(request.kind==='remove')draft.preview=previewLinkEdit(w,request);relationDrafts.set(key,draft);render();};
 on('relation-new','click',()=>{if(selected&&w.tasks.some(t=>t.id===selected))open({kind:'set',from:id,to:id,type:'reference',blocking:false,lag:0,note:null});});
 document.querySelectorAll<HTMLButtonElement>('[data-relation-edit],[data-relation-remove],[data-relation-global-edit],[data-relation-global-remove]').forEach(button=>button.onclick=()=>{if(!button.isConnected||button.disabled)return;try{const lid=button.dataset.relationEdit??button.dataset.relationRemove??button.dataset.relationGlobalEdit??button.dataset.relationGlobalRemove!,r=relationTable(local.workspace).links[lid];if(!r)throw new Error('Relation changed; refresh first.');open(button.dataset.relationRemove||button.dataset.relationGlobalRemove?{kind:'remove',id:lid}:{kind:'edit',id:lid,from:r.from,to:r.to,type:r.type,blocking:r.blocking,lag:r.lag,note:r.note??null});}catch(e){error(e);}});
 const read=()=>{const d=relationDrafts.get(key),form=document.querySelector<HTMLFormElement>('#relation-form');if(!d||!form||d.request.kind==='remove')return d;const data=new FormData(form),old=d.request;d.request={kind:old.kind,...(old.kind==='edit'?{id:old.id}:{}),from:String(data.get('from')),to:String(data.get('to')),type:String(data.get('type'))as typeof old.type,blocking:!!data.get('blocking'),lag:Number(data.get('lag')),note:d.noteEdited?(String(data.get('note')??'').normalize('NFC')||null):old.note};d.query=(document.getElementById('relation-query')as HTMLInputElement).value;delete d.preview;return d;};
 for(const field of['from','to','type','blocking','lag','note'])on('relation-'+field,'input',()=>{const draft=relationDrafts.get(key);if(draft&&field==='note')draft.noteEdited=true;read();document.getElementById('relation-preview')?.remove();});
 on('relation-query','input',e=>{const d=relationDrafts.get(key);if(d)d.query=(e.target as HTMLInputElement).value;});
 on('relation-filter','click',()=>{read();render();});
 on('relation-form','submit',async()=>{const d=read();if(!d)return;await saveQueue;requireWorkspaceView(d.view);if(local.workspace.id!==d.workspaceId)throw new Error('Workspace changed.');d.preview=previewLinkEdit(local.workspace,d.request);render();});
 on('relation-cancel','click',()=>{relationDrafts.delete(key);render();});
 on('relation-more','click',()=>{relationLimit+=20;render();});
 on('relation-index-query','input',e=>{allRelationQuery=(e.target as HTMLInputElement).value;});
 on('relation-index-filter','click',()=>{allRelationLimit=20;render();document.querySelector('.relation-index')?.closest('section.tools')?.querySelectorAll<HTMLDetailsElement>('details').forEach(d=>{if(d.matches('.relation-index')||d.contains(document.querySelector('.relation-index')))d.open=true;});document.getElementById('relation-index-query')?.focus();});
 on('relation-index-more','click',()=>{allRelationLimit+=20;render();document.querySelector('.relation-index')?.closest('section.tools')?.querySelectorAll<HTMLDetailsElement>('details').forEach(d=>{if(d.matches('.relation-index')||d.contains(document.querySelector('.relation-index')))d.open=true;});});
 on('relation-confirm','click',async()=>{const draft=relationDrafts.get(key),preview=draft?.preview;if(!draft||!preview)return;const gone=preview.request.kind==='remove'?preview.request.id:null,save=(current:Local)=>{const workspace=applyLinkEdit(current.workspace,preview);return workspace?{...current,workspace,dirty:true}:null;};
  await(gone===null?commit(save,true,{view:draft.view}):undoable('removed a relation',selected,save,{publish:true,commit:{view:draft.view},step:before=>({label:'removed a relation',target:selected,tasks:[],kept:linkKept(before,gone)})}));
  if(relationDrafts.get(key)===draft)relationDrafts.delete(key);render();if(gone===null)message('Relation change saved. Original source and earlier local actions are retained.');else undoNotice('Relation removed.');});
}

let allRelationQuery='',allRelationLimit=20;
export function nativeLinksPanel(w:Workspace,taskId?:string,report?:DependencyReport):string{
 if(w.linkEdits)report=undefined;
 const rows=Object.entries(w.nativeLinks?.links??{}).filter(([,r])=>taskId===undefined||r.from===taskId||r.to===taskId);if(!rows.length)return '';
 const target=(id:string)=>{const t=w.tasks.find(t=>t.id===id);return t?`<a href="${esc(taskLink(w.id,id))}">${esc(t.title)}</a>`:`<span>Unavailable target: ${esc(id)}</span>`;};
 return `<details class="native-links-panel"><summary>Preserved native links (${rows.length})</summary><p>Historical source links are read-only. ${w.linkEdits?'Current relations, including local edits, are shown in Task relations.':''} References provide context; informational dependencies do not block Next. ${report?'Typed start constraints affect Next; finish constraints are warnings for deliberate completion.':''}</p>${rows.map(([id,r])=>`<article data-native-link="${esc(id)}"><p>${target(r.from)} → ${target(r.to)} · ${esc(r.type)}${report?.edges[id]?` · ${report.edges[id].flags.some(f=>['self_loop','dangling_predecessor','dangling_successor'].includes(f))?'Inert: missing endpoint or self-link':report.edges[id].effective_blocking?(r.type==='fs'||r.type==='ss'?'Start constraint':'Finish warning'):r.blocking?'Cycle repaired: informational':'Informational'}${report.edges[id].satisfied===false?' · Waiting':report.edges[id].satisfied===true?' · Satisfied':''}`:r.type!=='reference'&&r.blocking?(w.linkEdits?' · Blocking requested in preserved source':' · Inert: missing endpoint or self-link'):''}</p>${report?.edges[id]?.unblocks_at?`<p>Lag clears at ${esc(report.edges[id].unblocks_at!)}. Refresh readiness to check again.</p>`:''}${r.note===undefined?'':`<p>${esc(r.note)}</p>`}${w.nativeLinks!.contested.includes(id)?'<p>Also changed elsewhere; later source row retained.</p>':''}${w.nativeLinks!.shadowed.includes(id)?'<p>Duplicate ID; canonical owner retained.</p>':''}<details><summary>Source details</summary><p>Lag ${r.lag} seconds · authored ${esc(r.created_at)}</p><small>Link ${esc(id)} · producing record ${esc(w.nativeLinks!.link_ops[id])}</small></details></article>`).join('')}</details>`;
}
const overflowSheets=new Map<string,boolean>();
const sheetOpen=(t:Task,sheet:string)=>overflowSheets.get(JSON.stringify([workspaceView,local.workspace.id,t.id,sheet]))?'open':'';
function taskEvents(id:string){
  const key=JSON.stringify([local.workspace.id,id]);if(taskHistoryId!==key){taskHistoryId=key;taskHistoryLimit=20;}
  return (local.workspace.taskOperations??[]).filter(op=>op.taskId===id||op.changes.some(c=>c.taskId===id)).slice().reverse();
}
const operationTitle=(op:NonNullable<Workspace['taskOperations']>[number])=>op.kind==='reopen'?'Reopened task':op.kind==='abandon'?'Abandoned task':op.scope==='subtree'?'Completed task and descendants':'Completed task';
// Beta History: what happened to the task and the time logged on it, one sheet, absent while both are empty.
function betaHistory(t:Task):string{
  const events=taskEvents(t.id),time=timeLogEntries(t);if(!events.length&&!time)return '';
  return `<details id="task-history" ${sheetOpen(t,'task-history')}><summary>${I.history}History</summary>${events.slice(0,taskHistoryLimit).map(op=>{const limit=operationLimits.get(op.id)??20;return `<article class="task-operation"><h3>${operationTitle(op)}</h3><p><time datetime="${iso(op.at)}">${esc(localDisplay(op.at))}</time></p>${op.changes.length>1?`<ul>${op.changes.slice(0,limit).map(c=>`<li><a href="${esc(taskLink(local.workspace.id,c.taskId))}">${esc(c.title)}</a>: ${esc(c.before)} → ${esc(c.after)}</li>`).join('')}</ul>${op.changes.length>limit?`<button data-operation-more="${esc(op.id)}">Show more affected tasks</button>`:''}`:''}</article>`;}).join('')}${events.length>taskHistoryLimit?'<button id="task-history-more">Show earlier task actions</button>':''}${time}</details>`;
}
// The ⋯ menu body: the rare things done to a task. Delete keeps its confirmation, Archive its eligibility.
export function taskOverflow(w:Workspace,t:Task):string{
  if(taskLifecycleIntent?.taskId===t.id)return `<div class="task-overflow" role="group" aria-label="More">${lifecyclePanel(t)}</div>`;
  return `<div class="task-overflow" role="group" aria-label="More">${undoMenuItems()}${templateMenuItem(w,t)}${breadcrumbPanel(w,t.id).reveal}<details id="task-move" ${sheetOpen(t,'task-move')}><summary>${I.move}Move to</summary>${parentPicker('parent')}</details><details id="task-merge" ${sheetOpen(t,'task-merge')}><summary>${I.merge}Merge into…</summary>${parentPicker('merge')}</details>${manualTimePanel(t)}${betaHistory(t)}<hr>${lifecyclePanel(t)}${shakeMenuItem()}</div>`;
}
let nativePreview:{previewId:string;rootID:string;rootTitle:string;nodes:{id:string;title:string;depth:number;status:string;completable:boolean}[];unfinishedDescendants:string[]}|null=null;
let completionPage=0;
let completionSaving=false;
let completionProblem='';
export function completionPanel():string {
  if(!completionIntent)return '';
  const display={...local.workspace,tasks:completionIntent.tasks};
  const root=display.tasks.find(t=>t.id===completionIntent!.taskId);
  if(!root||local.workspace.id!==completionIntent.workspaceId)return '';
  const refusal=inNativeMode()?'':openStepsRefusal(core,display,root.id);
  const rows=inNativeMode()&&nativePreview?.rootID===root.id?nativePreview.nodes.map(n=>({t:{...display.tasks.find(t=>t.id===n.id)!,...n,state:n.status as Task['state']},depth:n.depth})):nativeCompletionRows(display,root.id),page=pageSlice(rows,completionPage);completionPage=page.page;
  // Beta: one question over the circles, Complete all filled, Cancel plain.
  return `<dialog id="completion-dialog" aria-labelledby="completion-dialog-title"><section class="completion-choice" role="group" aria-label="Completion choices"><h2 id="completion-dialog-title">Complete all?</h2>${completionProblem?`<p role="alert">${esc(completionProblem)}</p>`:''}<div class="completion-list">${page.items.map(({t,depth})=>`<div class="completion-descendant"><svg width="${(depth-1)*18}" height="1" aria-hidden="true"></svg><button type="button" data-completion-child="${esc(t.id)}" ${t.completable===false?'disabled':''} aria-label="${t.state==='done'?'Reopen':'Complete'} task: ${esc(t.title)}" aria-pressed="${t.state==='done'}"><span class="completion-circle${t.state==='done'?' completed':''}" aria-hidden="true">${t.state==='done'?'✓':''}</span></button><button type="button" data-completion-open="${esc(t.id)}">${esc(t.title)}</button></div>`).join('')}</div>${page.pages>1?`<div class="task-pages"><button data-completion-page="${page.page-1}" ${page.page===0?'disabled':''} aria-label="Previous subtasks" title="Previous subtasks">‹</button><span>${page.start+1}–${page.end} / ${page.total}</span><button data-completion-page="${page.page+1}" ${page.page+1===page.pages?'disabled':''} aria-label="Next subtasks" title="Next subtasks">›</button></div>`:''}<div class="completion-buttons"><button id="cancel-completion" class="plain" autofocus>Cancel</button>${inNativeMode()?'<button id="native-completion-refresh">Refresh</button>':''}${refusal?'':'<button id="complete-task" class="plain">Only this one</button>'}<button id="complete-subtree" class="primary">Complete all</button></div></section></dialog>`;
  
}
function refreshCompletionAfterError(intent:CompletionPreview):void {
  if(local.workspace.id!==intent.workspaceId||!local.workspace.tasks.some(t=>t.id===intent.taskId)){setCompletionIntent(null);completionProblem='';return;}
  const refreshed=completionPreview(local.workspace,intent.taskId);
  if(!sameChoices(intent,local.workspace)){setCompletionIntent(refreshed);completionProblem='This task subtree changed. Review the refreshed completion choices before continuing.';}
}
function disableCompletionDialog():void {document.querySelectorAll<HTMLButtonElement>('#completion-dialog button').forEach(b=>b.disabled=true);}
const completionLabel=(mode:CompletionMode,w:Workspace,id:string):string=>`${{task:'completed',subtree:'completed',reopen:'reopened',abandon:'abandoned'}[mode]} “${w.tasks.find(t=>t.id===id)?.title??''}”${mode==='subtree'?' and its subtasks':''}`;
async function finishCompletion(intent:CompletionPreview,mode:CompletionMode):Promise<void> {
  if(completionSaving)return;const focused=document.activeElement?.id;completionSaving=true;disableCompletionDialog();let changedState=false;
  try {
    if(inNativeMode()){
      const result=mode==='reopen'?await submitNativeControl('reopen-task',{node:intent.taskId}):await submitNativeControl('completion-confirm',{previewId:nativePreview?.previewId,choice:mode==='subtree'?'allDescendants':'parentOnly'});
      if(result.returnedDTO?.kind==='stale'){nativePreview=result.returnedDTO.preview;setCompletionIntent(completionPreview(local.workspace,intent.taskId));completionProblem='This task subtree changed. Review the refreshed Native choices before continuing.';return;}
      nativePreview=null;setCompletionIntent(null);completionProblem='';return;
    }
    await undoable(w=>completionLabel(mode,w,intent.taskId),intent.taskId,current=>{changedState=false;if(!sameChoices(intent,current.workspace))throw new Error('This task outline or timer changed. Review completion again.');if(mode==='task')refuseOpenSteps(current.workspace,intent.taskId);const workspace=applyCompletion(core,current.workspace,completionPreview(current.workspace,intent.taskId),mode,Date.now(),'native');if(!workspace)return null;changedState=true;return {...current,workspace,dirty:true};},{publish:true,commit:{view:workspaceView},repeats:true});
    setCompletionIntent(null);completionProblem='';
  }catch(e){if(!inNativeMode())refreshCompletionAfterError(intent);if(!completionProblem)completionProblem='Could not complete task. '+(e instanceof Error?e.message:String(e));throw e;}
  finally{completionSaving=false;render();if(completionIntent&&focused)document.getElementById(focused)?.focus({preventScroll:true});}
  if(changedState&&mode!=='reopen'&&!inNativeMode()&&await archiveFinishedGuide())return;
  message(changedState?{task:'Task completed.',subtree:'Task and its subtasks completed.',reopen:'Task reopened.',abandon:'Task abandoned.'}[mode]:'Nothing changed.');
}
export async function reopenTask(id:string):Promise<void>{const view=workspaceView;await settle();requireWorkspaceView(view);await finishCompletion(completionPreview(local.workspace,id),'reopen');}
async function changeCompletionChild(id:string):Promise<void> {
  const parent=completionIntent;if(!parent||completionSaving)return;
  completionSaving=true;disableCompletionDialog();completionProblem='';
  try {
    if(inNativeMode()){
      const child=nativePreview?.nodes.find(n=>n.id===id);if(!child||child.id===nativePreview?.rootID||!child.completable)throw Error('This Native descendant is unavailable.');
      const result=await submitNativeControl('completion-descendant',{previewId:nativePreview!.previewId,node:id,completed:child.status!=='done'});
      nativePreview=result.returnedDTO?.preview??null;setCompletionIntent(nativePreview?completionPreview(local.workspace,parent.taskId):null);
      if(result.returnedDTO?.kind==='stale')completionProblem='This subtree changed. Review the refreshed Native choices.';
      return;
    }
    await undoable(w=>completionLabel(w.tasks.find(t=>t.id===id)?.state==='done'?'reopen':'task',w,id),id,current=>{
      if(!sameChoices(parent,current.workspace))throw new Error('This task outline or timer changed. Review completion again.');
      const child=nativeCompletionRows(current.workspace,parent.taskId).find(row=>row.t.id===id)?.t;
      if(!child||child.completable===false)throw new Error('This completion choice is unavailable.');
      if(child.state!=='done')refuseOpenSteps(current.workspace,id);
      const workspace=applyCompletion(core,current.workspace,completionPreview(current.workspace,id),child.state==='done'?'reopen':'task',Date.now(),'native');
      return workspace?{...current,workspace,dirty:true}:null;
    },{publish:true,commit:{view:workspaceView}});
    const rows=nativeCompletionRows(local.workspace,parent.taskId);
    setCompletionIntent(rows.some(row=>row.t.state!=='done')?completionPreview(local.workspace,parent.taskId):null);
  }catch(e){if(!inNativeMode())refreshCompletionAfterError(parent);if(!completionProblem)completionProblem='Could not change the child completion. The parent choices remain open. '+(e instanceof Error?e.message:String(e));throw e;}
  finally{completionSaving=false;render();if(!completionIntent)restoreCompletionFocus();else [...document.querySelectorAll<HTMLButtonElement>('[data-completion-child]')].find(b=>b.dataset.completionChild===id)?.focus({preventScroll:true});}
}

export let available = 0;
function readinessView(w:Workspace,id:string,blockers:Map<string,number>,candidates:readonly NextCandidate[],now:number){const rank=candidates.findIndex(c=>c.task.id===id);return readinessDetails(w,id,blockers,available,rank,rank===0?nextReasonText(candidates[0],now,undefined,available):'',rank<0?nextWaits(core,w,taskEditorDraftIDs(),now,available,unkeptOwnerTasks(),currentStrategy().deadlineMargin,nextConversation()).get(id):undefined,candidates[rank]?.reason);}
let readinessChildren=20;let readinessDependencies=20;
// Beta: where the task stands for My next task, in one line for a chip's tooltip.
export function readinessStatus(w:Workspace,id:string,blockers:Map<string,number>,candidates:readonly NextCandidate[],now:number):string{
  const view=readinessView(w,id,blockers,candidates,now);
  return [view.summary,view.holdUntil===null?'':`Set aside until ${localDisplay(view.holdUntil)}`,...view.notices].filter(Boolean).map(line=>line.replace(/\.?$/,'.')).join(' ');
}
export async function changeTask(id:string|null,view:string,mutate:(w:Workspace,t:Task)=>void,undo?:string):Promise<void>{
  const workspaceId=local.workspace.id;
  const change=(current:Local)=>{const t=current.workspace.tasks.find(t=>t.id===id);if(current.workspace.id!==workspaceId||!t)throw new Error('This task is no longer available in the workspace. Review it before editing.');mutate(current.workspace,t);return{...current,dirty:true};};
  await(undo?undoable(w=>`${undo} “${w.tasks.find(t=>t.id===id)?.title??''}”`,id,change,{commit:{view}}):commit(change,false,{view}));
  render();
}
// Deadline's date and its Fixed box save the same from the task card and from a row of the outline (task-properties.ts rowEditor).
export async function saveDeadline(input:HTMLInputElement,fixed:boolean,id:string|null,view:string,undo?:string):Promise<void>{
  const value=input.value,due=value?new Date(value).getTime():null;
  // Reject before changeTask can publish a candidate in RAM. Invalid state
  // would also prevent backup recovery and later unrelated saves.
  if(due!==null && !timestamp(due)){input.setAttribute('aria-invalid','true');throw new Error('Choose a deadline within the supported UTC date range (1970–9999).');}
  input.removeAttribute('aria-invalid');
  await flushTaskEditor();await changeTask(id,view,(_w,t) => { if(!fixed)t.due = due;else if(due===null)delete t.hardDeadline;else t.hardDeadline=due; },undo);
  if(id)fixedIntent.delete(deadlineKey(id));
}
// Ticking or clearing Fixed moves the date between the two stored fields; with both set, they swap.
export async function saveDeadlineFixed(box:HTMLInputElement,id:string|null,view:string,undo?:string):Promise<void>{
  const t=local.workspace.tasks.find(t=>t.id===id);if(!t)return;
  if(shownDeadline(t).value===null){if(box.checked)fixedIntent.add(deadlineKey(t.id));else fixedIntent.delete(deadlineKey(t.id));return;}
  await changeTask(id,view,(_w,t) => { const due=occurrenceDue(t)??null,hard=t.hardDeadline;t.due=hard??null;if(due===null)delete t.hardDeadline;else t.hardDeadline=due; },undo);
  message('Saved.');
}
// Importance and Estimate save the same from the task card and, Importance, from a row of the outline (task-properties.ts rowEditor).
export async function saveQuantity(field:'priority'|'estimate',target:HTMLInputElement,id:string|null,view:string,undo?:string):Promise<void>{
  // The task is read before the wait for the typed title or notes: a press on another task can open it meanwhile.
  const text=target.value,input=(field==='estimate'?document.getElementById('edit-estimate'):target) as HTMLInputElement,unit=field==='estimate'?document.getElementById('edit-estimate-unit') as HTMLSelectElement|null:null;if(field==='priority')await flushTaskEditor();if(field==='priority'&&id&&taskEditorHasDraft(id)){input.value=String(local.workspace.tasks.find(t=>t.id===id)!.priority);throw new Error("Save or discard this task's draft before changing its importance.");}
    if((field==='estimate')&&input.value==='')return;
    if(field==='priority'&&local.workspace.priorityPolicy==='decimal-v1'){
      const parsed=input.value.trim()===''?{value:DEFAULT_PRIORITY,calculation:false}:parseImportance(input.value);
      if(parsed===null)throw new Error(IMPORTANCE_ERROR);
      const value=parsed.value;
      await changeTask(id,view,(_w,t)=>{t.priority=value;},undo);
      if(parsed.calculation){input.value=value;message(importanceNote(text,value));}
      return;
    }
    let value = Number(input.value);
    if(unit){const minutes=estimateMinutes(value,unit.value as EstimateUnit);if(minutes===null)throw new Error(`Choose an estimate from 1 minute to ${MAX_ESTIMATE_MINUTES.toLocaleString('en-GB')} minutes (10 years).`);value=minutes;if(id)rememberEstimateUnit(id,unit.value as EstimateUnit);}
    if (!Number.isInteger(value) || (field==='priority'&&local.workspace.priorityPolicy==='native-numeric-v1'?value<0||value>1000000:value<1||value>(field==='priority'?3:unit?MAX_ESTIMATE_MINUTES:1000000))) throw new Error('Choose a valid positive value.');
    if(inNativeMode()&&field==='priority'){await submitNativeControl('set-priority',{node:id,priority:value===1000000?null:value,expectedHead:nativeNodeHead(id!)});render();return;}
    await setQuantity(field,value,id,view,undo);
}
// The same once the value is known to be good, from What won't fit too (wont-fit.ts).
export async function setQuantity(field:'priority'|'estimate',value:number,id:string|null,view:string,undo?:string):Promise<void>{
    await changeTask(id,view,(w,t) => { const before=field==='priority'&&w.nativeCapacity?structuredClone(w):null;Object.assign(t, { [field]: value });if(field==='estimate')delete t.estimateDuration;if(before)trackNativeTaskTransaction(before,w,t.id,'priority'); },undo);
}
let lastOffered:{id:string;at:number;view:string}|null=null;
// A press on Next straight after this walks on from the task, as a quick second press does, so it is not offered again.
// A task's Start, from a row of the list (task-properties.ts); 0 makes it available now.
export async function saveStart(at:number,id:string,view:string,undo:string):Promise<void>{await flushTaskEditor();await changeTask(id,view,(w,t)=>{if(at>Date.now()&&w.timer?.taskId===t.id)stopTimer(w,core);t.holdUntil=at;},undo);}
export function moveOnFrom(id:string):void{lastOffered={id,at:Date.now(),view:workspaceView};}
provideMoveOn(moveOnFrom,archiveFinishedGuide);
providePress(()=>({available,passed:walked,anyTime:()=>{available=0;}}));
// The tasks Next has offered in the walk under way: presses within 3 s of the last offer, or one that moves on from an answer.
const walked=new Set<string>();
// The escalated tasks Next has offered since each was escalated; a task leaves it when its escalation ends.
const escalationsOffered=new Set<string>();
// Whether Next would still offer a task it chose, by this device's copy as it is now.
// Show them anyway: what one press leaves out of account, and the task it opened, which is not moved on from for that.
let past:'place'|'device'|null=null,anyway:string|null=null;
function stillOffered(id:string):boolean{
  if(id===anyway)return true;
  const now=Date.now(),drafts=taskEditorDraftIDs(),unkept=unkeptOwnerTasks(),margin=currentStrategy().deadlineMargin,conversation=nextConversation(),offered=nextCandidates(core,local.workspace,drafts,now,available,quickNow(now),unkept,margin,conversation);
  // An escalated task (nextReady) and a finished parent come from outside the candidates; an answer just passed is still offered.
  return offered.some(c=>c.task.id===id)||finishedParents(local.workspace,now,core).some(t=>t.id===id)||escalatedTasks().includes(id)&&!nextWaits(core,local.workspace,drafts,now,available,unkept,margin,conversation).has(id);
}
// Why it is not, in a word or two, for the line that says Next has moved on.
function goneWhy(id:string):string{
  const t=local.workspace.tasks.find(t=>t.id===id),now=Date.now();
  return!t?'deleted':t.state==='done'?'completed':t.state==='dropped'?'abandoned':t.holdUntil>now?`set aside until ${shortWhen(t.holdUntil,now)}`:'changed';
}
let saying:(()=>void)|null=null;
const chooseNext=(keepFocus:boolean,silent=false):void=>sharing(()=>choose(keepFocus,silent));
function choose(keepFocus:boolean,silent:boolean):void{
  saying?.();saying=null;
  const was=selected,now=sharedNow(),drafts=taskEditorDraftIDs();syncFocus(now);const offer=()=>energyOffers(nextCandidates(core,local.workspace,drafts,now,available,quickNow(now),unkeptOwnerTasks(),currentStrategy().deadlineMargin,nextConversation(),past==='device'?null:undefined,past==='place'?false:undefined),now);energyTouch(now);
  passReview(local.workspace.tasks.find(t=>t.id===was),now);
  // Next moves on from an answer waiting on screen: it is seen and takes its plain place on this page until a newer one comes
  // (passAnswer). A quick press, or one moving on from an answer, walks on to the first task not yet offered in this walk,
  // so the walk takes every waiting task and then the rest, each once, whatever the passing does to the order.
  let offered=offer();const shown=offered.find(c=>c.task.id===selected)?.answered;
  if(shown){leaveTask();passAnswer(selected!,shown.at);offered=offer();}
  const escalated=escalatedTasks();for(const id of escalationsOffered)if(!escalated.includes(id))escalationsOffered.delete(id);
  const unkept=unkeptOwnerTasks(),{tasks:ready,raised}=escalated.length?nextReady(offered,escalated,nextWaits(core,local.workspace,drafts,now,available,unkept,currentStrategy().deadlineMargin,nextConversation()),local.workspace,{skip:escalationsOffered,selected,now,unkept}):{tasks:offered.map(c=>c.task),raised:new Set<string>()},walking=!!shown||lastOffered?.view===workspaceView&&lastOffered.id===selected&&now>=lastOffered.at&&now-lastOffered.at<=3000;
  // A walk's memory ends with the walk: an answer opened by hand, not reached through Next, starts a new one.
  if(!walking||shown&&lastOffered?.id!==selected)walked.clear();
  // An urgent task this device cannot do is named on every press, whatever Next offers instead; it takes the notice.
  const warned=()=>urgentElsewhere(core,local.workspace,drafts,now,unkept,currentStrategy().deadlineMargin,nextConversation());
  // A task set aside past today and overdue is only named: it holds back none of the offers below, as one that needs another device does.
  const elsewhere=()=>warned().filter(c=>c.setAside===undefined);
  let next=walking?ready.find(t=>t.id!==selected&&!walked.has(t.id)):ready[0],noticed=false;
  // A walk that has offered every ready task reaches the end of My next task: ask "Still doing this?" before wrapping round.
  if(walking&&!next&&ready.length){lastOffered=null;if(!elsewhere().length&&askStillDoing(now))return;walked.clear();next=ready.find(t=>t.id!==selected)??ready[0];}
  const nothing=next||nextMode().kind!=='all'?null:nothingWhy(local.workspace,focusScope(local.workspace,now)?.ids??null,nextWaits(core,local.workspace,drafts,now,available,unkept,currentStrategy().deadlineMargin,nextConversation()),hereNames()),finished=next?undefined:withinEnergy(finishedParents(local.workspace,now,core),now)[0];if(next){walked.add(next.id);if(escalated.includes(next.id))escalationsOffered.add(next.id);}setRaisedByNext(next&&raised.has(next.id)?next.id:null);
  anyway=past&&next?next.id:null;lastOffered=next?{id:next.id,at:now,view:workspaceView}:null;nextChose(next?.id??null);
  // Another task's title shows before the rest of it is drawn.
  if(next&&next.id!==was&&!silent)showFirst(next,continued(go));else go();
  function go():void{
  if (next) {resetSearchView();const flags=personalMessageFlags(core,local.workspace),ask=offered.find(c=>c.task.id===next.id)?.answered,incoming=local.workspace.messages?.find(m=>m.taskId===next.id&&(((flags.get(m.id)??0)&1)||!!ask?.needs&&m.id===ask.id));selectTask(next.id,incoming?.id);
      // An answer there not yet read is why Next goes there: hidden messages show for this task.
      if((newAnswers(next.id)||ask?.needs))reveal('messages');} else if (finished) {resetSearchView();selectTask(finished.id);} else {const root=local.workspace.focus?.taskId;if(root&&selected&&!inFocus(selected)&&focusLimited())selectTask(root);else render();}
  if(keepFocus)document.getElementById('next')?.focus({preventScroll:true});
  const opened=next??finished;if(opened)tell(opened.title||'Untitled task');
  if (finished) {if(!elsewhere().length){noticed=true;offerFinishedParent(finished,()=>{if(selected!==finished.id)selectTask(finished.id);void requestTaskCompletion(finished.id,false).catch(error);},()=>{void openCapture(finished.id).catch(error);});}}
  else if (!next&&nothing) {
    noticed=true;toTop('next-none');
    offerPast(nothing,{at:place=>{setCurrentPlace(place);render();chooseNext(false);},anyway:()=>{past=nothing.kind;try{chooseNext(false,true);}finally{past=null;}}});
  }
  else if (!next&&offerFocusLeft(now,elsewhere())) {noticed=true;toTop('next-none');}
  else if (!next&&energyHeld()) {toTop('next-none');message(energyEmptyText());}
  else if (!next) {
    // Nothing ready: back to the top, so a phone shows the answer instead of the old task's details (walk-through 2).
    toTop('next-none');
    // Only time keeps every task out: say what the next task needs and offer to drop the limit.
    const conversation=nextConversation(),waits=nextWaits(core,local.workspace,drafts,now,available,unkept,currentStrategy().deadlineMargin,conversation),longer=[...waits.values()].includes('time')?nextCandidates(core,local.workspace,drafts,now,0,quickNow(now),unkept,currentStrategy().deadlineMargin,conversation)[0]?.task:undefined,text=emptyNextMessage(local.workspace,waits,available,longer);
    // A device mode of Next that leaves nothing says so, with the way back to All tasks.
    const clear=!elsewhere().length;if(clear&&offerAllTasks())noticed=true;else if(clear){if(longer){noticed=true;offerAnyTime(text,()=>{available=0;resetSearchView();selectTask(longer.id);});}else if(askStillDoing(now))noticed=true;else message(text);}
  }
  else { if(matchMedia('(min-width:760px)').matches)pageToTop('next');else pageToTask('next'); }
  if(silent)return;
  const view=workspaceView,open=selected,rest=()=>sharing(()=>say(now));
  if(next)saying=afterPaint(()=>{saying=null;if(workspaceView===view&&selected===open&&!document.querySelector('dialog[open]'))rest();});else rest();
  function say(now:number):void{
    const urgent=warned(),holding=noticed||!focusLimited()?null:holdingUp(local.workspace,offered,nextWaits(core,local.workspace,drafts,now,available,unkept,currentStrategy().deadlineMargin,nextConversation()),now),more=urgent.filter(c=>c.task.id!==holding?.task.id).length;
    const reviews=noticed||!next?[]:offered.filter(c=>c.review!==undefined&&c.task.id!==next.id);
    if(holding)warnElsewhere(`${holding.text}${more?` · ${more} more urgent`:''}`,()=>{resetSearchView();selectTask(holding.task.id);});
    else if(urgent.length&&!noticed)warnElsewhere(elsewhereText(local.workspace,urgent,now),()=>{resetSearchView();selectTask(urgent[0].task.id);});
    else if(reviews.length)warnElsewhere(`${reviewText(reviews[0].review!,now)}: ${reviews[0].task.title.trim().split('\n')[0]||'Untitled task'}${reviews.length>1?` · ${reviews.length-1} more to review`:''}`,()=>{resetSearchView();selectTask(reviews[0].task.id);});
    // Work that cannot all fit before its deadlines is named in the same place, when a task is offered and nothing else is said;
    // failing that, deadlines whose work has no estimate.
    else if(next){
      const conversation=nextConversation(),over=nextOverload(local.workspace,now,unkept,conversation),unknown=over?[]:nextUnestimated(local.workspace,now,unkept,conversation);
      const open=(id:string)=>()=>{resetSearchView();selectTask(id);};
      if(over)warnElsewhere(overloadText(over,now),open(over.miss[0].id),'',()=>void import('./wont-fit').then(m=>m.openWontFit()).catch(error));else if(unknown.length){const[lead,text]=unestimatedText(unknown.length);warnElsewhere(text,open(unknown[0].id),lead);}else{
        // The task already open is the answer: a press that changes nothing on screen says so.
        if(next.id===was)message(ready.length>1?'Still this one. Press again for another.':'Nothing else is ready to do.');
        energyNote();}
    }
  }
  }
}
export function bindTaskFields():void {
  on('next','click', e => {
    const keepFocus=document.activeElement?.id==='next'||e.isTrusted,view=workspaceView;
    return pressNext({
      choose:()=>chooseNext(keepFocus),
      correct:()=>{
        const chosen=lastOffered?.id,held=local.workspace,title=local.workspace.tasks.find(t=>t.id===chosen)?.title,touched=touches();
        return()=>{
          if(touched()||local.workspace===held||chosen===undefined||view!==workspaceView||document.querySelector('dialog[open]')||local.workspace.tasks.some(t=>t.id===chosen)&&(selected!==chosen||stillOffered(chosen)))return;
          moveOnFrom(chosen);chooseNext(false,true);
          if(selected&&selected!==chosen)message(`“${shortTitle(title??'')}” was ${goneWhy(chosen)} on another device, so Next moved on.`,{ms:10000});
        };
      },
    });
  });
  on('refresh-readiness','click',()=>render());
  on('readiness-prerequisites-more','click',()=>{readinessDependencies+=20;render();});
  on('readiness-children-more','click',()=>{readinessChildren+=20;render();});
  on('available','change', e => { available = Number((e.target as HTMLSelectElement).value); render(); });
  on('quick-first','change', e => { switchQuickFirst((e.target as HTMLInputElement).checked); });
  on('quick-run','change', e => { changeQuickRun((e.target as HTMLSelectElement).value); });
  on('quick-length','change', e => { changeQuickLength((e.target as HTMLSelectElement).value); });
  on('edit-kind','change',async e=>{const value=(e.target as HTMLInputElement).value;await changed((_w,t)=>{if(value)t!.kind=value;else delete t!.kind;},true,true);});
  for(const [id,field]of [['edit-completable','completable'],['edit-counts','countsInRollups']]as const)on(id,'change',async e=>{const value=(e.target as HTMLInputElement).checked;await changed((_w,t)=>{t![field]=value;},true,true);});
  const view=document.getElementById('action-view');
  if(view)view.onclick=e=>{if(!(e.target as Element).closest('a'))document.getElementById('edit-action')?.focus();};
  drawn(document.getElementById('edit-action'),local.workspace.tasks.find(t=>t.id===selected)?.action??'');
  on('edit-action','input',async e=>{const field=e.target as HTMLTextAreaElement,value=field.value,links=view&&document.getElementById('action-view'),show=(text:string)=>{if(links){links.innerHTML=plainLinks(text);links.hidden=!links.querySelector('a');}};show(value);let text=value;try{await changed((_w,t)=>{text=overStored(field,value,t!.action);t!.action=text;},false);}finally{settled(field,value,text);}if(text!==value)show(text);refreshSearch();refreshTaskEditorState();});
  // Beta: Make it a subtask moves the Next step text into a first subtask in one edit; Undo in the notice puts it back.
  on('next-step-subtask','click',async()=>{
    let made:MadeSubtask|undefined;await changed((w,t)=>{made=nextStepToSubtask(w,t!.id);});
    const notice=document.getElementById('notice'),undo=made!,view=workspaceView;
    document.querySelector<HTMLElement>(`[data-child-step="${undo.step.id}"]`)?.focus();
    if(!notice)return;
    notice.innerHTML='<span>Made it a subtask.</span><div class="next-prompt-actions"><button type="button" id="next-step-undo">Undo</button></div><button type="button" aria-label="Dismiss notice">×</button>';
    const [button,dismiss]=notice.querySelectorAll('button'),close=()=>notice.replaceChildren();
    dismiss.onclick=close;
    button.onclick=()=>{close();void commit(current=>{undoNextStepSubtask(current.workspace,undo);return{...current,dirty:true};},false,{view}).then(()=>render()).catch(error);};
  });
  for (const [field,control] of [['priority','edit-priority'],['estimate','edit-estimate'],['estimate','edit-estimate-unit']]as const) on(control,'change', e => saveQuantity(field,e.target as HTMLInputElement,selected,workspaceView));
  const parentTask=selected,parentView=workspaceView;
  const moveTo=async(pick:()=>string|null,focus:()=>HTMLElement|null)=>{
    if(!parentTask)return;requireWorkspaceView(parentView);if(selected!==parentTask)return;
    const parentIntent=movePreview(local.workspace,parentTask);
    const parent=pick();
    const redraw=()=>{if(workspaceView===parentView&&local.workspace.id===parentIntent.workspaceId&&selected===parentIntent.taskId)setRevealOutline(true);render();if(local.workspace.id===parentIntent.workspaceId&&selected===parentIntent.taskId){const field=focus();if(field){revealDetails(field);field.focus({preventScroll:true});}}};
    try{if(inNativeMode()){await moveNativeTask(parentIntent.taskId,{kind:'parent',parent});redraw();return;}await undoable(w=>`moved “${w.tasks.find(t=>t.id===parentIntent.taskId)?.title??''}”`,parentIntent.taskId,current=>{const workspace=moveTask(core,current.workspace,parentIntent,parent);if(!workspace)return null;
return {...current,workspace,dirty:true,...({})};},{publish:true,commit:{view:parentView}});redraw();message('Task location saved on this device.');}
    catch(e){redraw();throw e;}
  };
  on('edit-parent','change',e=>moveTo(()=>{const input=e.target as HTMLSelectElement;input.disabled=true;return input.value||null;},()=>document.querySelector<HTMLSelectElement>('#edit-parent')));
  document.querySelector<HTMLElement>('.task-picker[data-picker=parent]')?.addEventListener('click',e=>{const row=(e.target as Element).closest<HTMLButtonElement>('[data-parent-choice]');if(!row||row.disabled||row.getAttribute('aria-pressed')==='true')return;const id=row.dataset.parentChoice!;
    void moveTo(()=>{row.disabled=true;return id||null;},()=>document.querySelector<HTMLElement>(`[data-parent-choice="${CSS.escape(id)}"]`)).catch(error);});
  on('edit-due','change', e => saveDeadline(e.target as HTMLInputElement,(document.getElementById('edit-deadline-fixed') as HTMLInputElement|null)?.checked===true,selected,workspaceView));
  // Ticking or clearing Fixed moves the date between the two stored fields; with both set, they swap.
  on('edit-deadline-fixed','change', e => saveDeadlineFixed(e.target as HTMLInputElement,selected,workspaceView));
}
// One completion at a time, in the order pressed: a second task's press waits for the first.
let completing:Promise<void>=Promise.resolve();const asked=new Set<string>();
let completionOrigin:{view:string;id:string;row:boolean}|null=null;
function refuseOpenSteps(w:Workspace,id:string):void {const refusal=openStepsRefusal(core,w,id);if(refusal)throw new Error(refusal);}
function restoreCompletionFocus():void {
  const origin=completionOrigin;completionOrigin=null;
  if(origin?.view!==workspaceView)return;
  const control=origin.row?[...document.querySelectorAll<HTMLButtonElement>('[data-row-complete]')].find(b=>b.dataset.rowComplete===origin.id):document.getElementById('done');
  control?.focus({preventScroll:true});
}
async function requestTaskCompletion(id:string,row:boolean):Promise<void> {
  if(asked.has(id)||(row&&completionIntent))return;
  const clicked=local.workspace.tasks.find(t=>t.id===id);if(!clicked)return;
  const identity={workspaceId:local.workspace.id,state:clicked.state},view=workspaceView;
  const before=completing;let done=()=>{};completing=new Promise(r=>{done=r;});asked.add(id);
  try {
    await before;if(completionIntent)firstThings();await settle();requireWorkspaceView(view);
    const t=local.workspace.tasks.find(t=>t.id===id);
    if(local.workspace.id!==identity.workspaceId||!t)throw new Error(`“${shortTitle(clicked.title)}” is no longer here, so nothing was changed.`);
    if(t.state!==identity.state)throw new Error(`“${shortTitle(t.title)}” was changed meanwhile, so it was left as it is.`);
    const intent=completionPreview(local.workspace,id);
    completionOrigin={view,id,row};
    if(t.state==='done'){await finishCompletion(intent,'reopen');restoreCompletionFocus();return;}
    if(inNativeMode()){nativePreview=await nativeCompletionPreview(id);requireWorkspaceView(view);if(!row&&selected!==id)throw Error('Selected task changed. Review completion again.');completionPage=0;completionProblem='';if(!nativePreview!.unfinishedDescendants.length){await finishCompletion(intent,'task');restoreCompletionFocus();return;}setCompletionIntent(intent);render();return;}
    
    const rows=nativeCompletionRows(local.workspace,id);
    if(rows.some(row=>row.t.state!=='done')){completionPage=0;completionProblem='';setCompletionIntent(intent);render();return;}
    await finishCompletion(intent,'task');restoreCompletionFocus();
    if(row&&!document.querySelector(`[data-row-complete="${CSS.escape(id)}"],[data-step-complete="${CSS.escape(id)}"]`))undoNotice(`Completed “${shortTitle(clicked.title)}”.`);
  }finally{asked.delete(id);done();}
}
// The outline's task menu (outline-actions.ts), whose row a redraw may have taken away.
globalThis.document?.addEventListener?.('complete-task',e=>{void requestTaskCompletion((e as CustomEvent<string>).detail,true).catch(error);});
// The circle fills at the press; the drawing that follows the save says what came of it. Not where a question comes first.
function ticked(button:Element|null,id:string):boolean{
  const t=local.workspace.tasks.find(t=>t.id===id),circle=button?.querySelector('.completion-circle,.state-dot');
  if((!circle)||t?.state!=='open'||isMeeting(t)||nativeCompletionRows(local.workspace,id).some(row=>row.t.state!=='done'))return false;
  circle.classList.add(circle.matches('.state-dot')?'done':'completed');return true;
}
export function bindCompletion():void {
  // The beta names a task's status only once it is no longer open, and not when the filled check already says Completed; Abandoned is the outline row's ⊘.
  const status=selected&&task()?selectedCompletionStatus(local.workspace,selected):'';
  if(status&&(!['Open','Completed'].includes(status)))document.querySelector('.task-heading')?.insertAdjacentHTML('afterend',(status==='Abandoned')?`<p id="selected-completion-status" class="selected-completion-status"><button type="button" data-reopen-menu="${esc(selected!)}" aria-haspopup="menu" aria-expanded="false" aria-label="Abandoned, press to reopen" title="Abandoned. Press to reopen it.">${rowGlyph('dropped')}Abandoned</button></p>`:selectedCompletionStatusHTML(local.workspace,selected!));
  bindNativeControls();
  on('done','click',async()=>{const t=task();if(!t)return;await shownFirst(ticked(document.getElementById('done'),t.id),()=>requestTaskCompletion(t.id,false)).catch(e=>{render();throw e;});});
  document.querySelectorAll<HTMLButtonElement>('[data-step-complete]').forEach(button=>button.onclick=()=>{button.disabled=true;void shownFirst(ticked(button,button.dataset.stepComplete!),()=>requestTaskCompletion(button.dataset.stepComplete!,true)).catch(e=>{render();error(e);}).finally(reenable(button));});
  const outline=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]')!;
  outline.onclick=e=>{
    const button=(e.target as Element).closest<HTMLButtonElement>('[data-row-complete]');
    if(!button||button.disabled)return;
    button.disabled=true;
    void shownFirst(ticked(button,button.dataset.rowComplete!),()=>requestTaskCompletion(button.dataset.rowComplete!,true)).catch(e=>{render();error(e);}).finally(reenable(button));
  };
  on('native-completion-refresh','click',async()=>{if(completionIntent&&!completionSaving){const id=completionIntent.taskId,view=workspaceView;const preview=await nativeCompletionPreview(id);requireWorkspaceView(view);if(completionIntent?.taskId!==id)throw Error('Completion choices changed.');nativePreview=preview;completionProblem='Review these current Native choices before continuing.';render();}});
  on('complete-task','click',async()=>{if(completionIntent){await finishCompletion(completionIntent,'task');restoreCompletionFocus();}});
  on('complete-subtree','click',async()=>{if(completionIntent){await finishCompletion(completionIntent,'subtree');restoreCompletionFocus();}});
  const cancelCompletion=async()=>{if(completionSaving)return;completionSaving=true;disableCompletionDialog();try{if(inNativeMode()&&nativePreview)await cancelNativeCompletion(nativePreview.previewId);nativePreview=null;setCompletionIntent(null);completionProblem='';}finally{completionSaving=false;render();if(!completionIntent)restoreCompletionFocus();}};
  on('cancel-completion','click',cancelCompletion);
  const dialog=document.querySelector<HTMLDialogElement>('#completion-dialog');
  if(dialog){dialog.showModal();dialog.oncancel=e=>{e.preventDefault();void cancelCompletion().catch(error);};}
  document.querySelectorAll<HTMLButtonElement>('[data-completion-child]').forEach(b=>b.onclick=()=>{void changeCompletionChild(b.dataset.completionChild!).catch(error);});
  document.querySelectorAll<HTMLButtonElement>('[data-completion-open]').forEach(b=>b.onclick=()=>{if(!completionSaving)selectTask(b.dataset.completionOpen!);});
  document.querySelectorAll<HTMLButtonElement>('[data-completion-page]').forEach(b=>b.onclick=()=>{completionPage=Number(b.dataset.completionPage);render();});
  on('task-history-more','click',()=>{taskHistoryLimit+=20;render();(document.querySelector('#task-history') as HTMLDetailsElement).open=true;});
  document.querySelectorAll<HTMLButtonElement>('[data-operation-more]').forEach(b=>b.onclick=()=>{const id=b.dataset.operationMore!;operationLimits.set(id,(operationLimits.get(id)??20)+20);render();(document.querySelector('#task-history') as HTMLDetailsElement).open=true;});
  const setAside=async(until:number,said:string)=>{const id=selected,view=workspaceView;await flushTaskEditor();await changeTask(id,view,(w,t)=>{if(w.timer?.taskId===t.id)stopTimer(w,core);t.holdUntil=until;},'set aside');const stays=id!==null&&!nextWaits(core,local.workspace,taskEditorDraftIDs(),Date.now(),available,unkeptOwnerTasks(),currentStrategy().deadlineMargin,nextConversation()).has(id);resetSelection();render();document.getElementById('next')?.focus({preventScroll:true});const words=stays?'Set aside, but its deadline needs it sooner, so it stays in My next task.':said;undoNotice(words);};
  on('later','click',()=>{const until=Date.now()+3600000,title=local.workspace.tasks.find(t=>t.id===selected)?.title.trim()||'Untitled task';return setAside(until,`Set aside for an hour. Next leaves “${title.length>40?title.slice(0,39).trimEnd()+'…':title}” out until ${new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'}).format(until)}.`);});
  on('not-until-day','click',e=>{const b=(e.target as Element).closest<HTMLElement>('#not-until-day')!;return setAside(Number(b.dataset.until),`${b.textContent!.trim()}: Next leaves it out until then.`);});
  // Beta Start: My next task does not offer the task before this time; a cleared field makes it available now.
  on('date-holdUntil','change', async e => { const at=parseLocalInput((e.target as HTMLInputElement).value)??0,id=selected,view=workspaceView; await flushTaskEditor(); await changeTask(id,view,(w,t) => { if (at>Date.now()&&w.timer?.taskId===t.id) stopTimer(w,core); t.holdUntil = at; }); });
  on('block','click', async () => { const id=selected,view=workspaceView; await flushTaskEditor(); await changeTask(id,view,(w,t) => { if(t.state==='done'||t.state==='dropped')throw new Error('Reopen this task deliberately before blocking it.'); if (w.timer?.taskId === t.id) stopTimer(w,core); t.state = t.state === 'blocked' ? 'open' : 'blocked'; }); });
}
