import'./styles';
import'./app/event-gate';
import{settleHideAi}from'./app/no-ai';
import{settleGuide}from'./app/guide-end';
import{count,keepBusy,timed}from'./busy';
import{applePlatform,coarsePointer,energyShortcut,sendNextShortcut,workspaceShortcut}from'./keyboard-shortcuts';
import{flash,pressEnergy}from'./app/energy';
import{textareaFieldText}from'./textarea-fields';
import{newAnswers,nextConversation,seeShown}from'./app/browser-agent-connection';
import{bindAgentExchange,unkeptOwnerTasks}from'./app/agent-exchange';
import{outlineDraftPanel,pauseOutlineDraft}from'./app/outline-create';
import{namingStays}from'./app/row-naming';
import{TaskContentPreferences,bindTaskContentPreferences,taskContentState}from'./task-content-preferences';
import{bindNativeProject}from'./app/native-project';
import{bindTaskShare}from'./app/task-share';
import{bindTaskDragLink}from'./app/task-drag-link';
import{bindNativeToolbar}from'./app/native-toolbar';
import{armAwaiting,bindAwaiting,refreshAwaitingList}from'./app/awaiting';
import{armDenyAgain}from'./app/deny';
import{armRecheck}from'./app/deny-recheck';
import{bindHelp,showHelp}from'./app/help';
import{keys,showAbout}from'./app/about';
import{bindCapture,captureResumePanel}from'./app/capture';
import{bindTemplates}from'./app/templates';
import{bindDeviceDraftRecovery}from'./app/draft-recovery';
import{nextCandidates}from'./priority-navigation';
import{bindTaskEditor,catchUpTaskEdits,flushTaskEditor,taskEditorValue,taskRevertPanel,taskEditorDraftIDs,taskEditorDraftsReady}from'./app/task-editor';
import{onOtherTabSave,onStorageWaiting}from'./storage';
import{draftFor,editDraftFor,setMessageDraft}from'./conversation';
import{keepThisBuild}from'./app/keep-build';
import{type HeldDraft,beforeNewerBuild,heldBeforeUpdate,keepHeld,idleWhen,needsNewerBuild,newerWorkspace,releaseHeld,reloadingIntoNewer,showNewerBuild}from'./app/newer-build';
import{bindManualPlanning}from'./app/manual-planning';
import {holdsUnsavedInput} from './unsaved-input';
import{headScrolled,panelFocus,pinTaskHeading,restorePanelFocus}from'./ui';
import{afterRender,beforeRender,focusField,leavingPlace,openTask,paintKeeping,paneShown,returnTo,revealContent,toTop,trackScroll}from'./app/scroll-keeper';
import{noteShownTask,onFocusChange,startFocusTime,taskOnScreen}from'./app/focus-time';
import{bindTimeView}from'./app/time-view';
import{bindTimerMenu}from'./app/timer-menu';
import{awayPrompt,bindAway,noteTaskInFront,startAway}from'./app/away';
import { analyze } from './core';
import { shortTaskLink, readTaskLink, unavailableRoute } from './navigation';
import './style.css';
import './native-sidebar.css';
import{bindReferenceShell}from'./app/native-reference-shell';
import{bindNativeSidebar,bindPhonePane,currentPhonePane,keepPaneScroll,paneSwitched,renderedSidebarWidth,showList,showPhonePane}from'./app/native-sidebar';
import{fitToolbar,workspaceToolbar}from'./app/workspace-toolbar';
import{EDGE_TIPS,bindPanels,messagesShown,openPanels,panelEdge,panelRail,reveal,shownPanels}from'./app/panels';
import{sidebarHead,sidebarStatus}from'./app/sidebar-head';
import{taskView}from'./app/task-view';
import{paintWhy}from'./app/why-next';
import{emptyPane}from'./app/welcome';
import{markPostNext,nextCorner}from'./app/next-corner';
import{bindNotes}from'./app/notes-view';
import{visitNotes}from'./app/tell-notes';
import{bindOutlineMenu}from'./app/outline-menu';
import{mountBrand}from'./brand';
import{dockNotice,measureNotice,error,forgetBindings,leavePage,message,on,plainError,root}from'./app/dom';
import{holdDateChanges}from'./app/date-hold';
import{holdOpenControls}from'./app/open-control-hold';
import{trackKeyboardInset}from'./app/keyboard-inset';
import{bindSwipeBack}from'./app/swipe-back';
import{bindPullSearch}from'./app/pull-search';
import{bindAnchored}from'./app/anchored';
import{bindSafariLinks}from'./app/safari-links';
import{arriveEntry,newestIncoming,notePlace,noteTask,ownsHistoryKeys,startHistory,stepBack,takeArrival}from'./app/task-history';
import{activeEdit,completionIntent,searchQuery,taskLifecycleIntent,adoptNewerSave,unsavedBeyondDrafts,browserDeviceId,changed,commit,core,draftBuffers,holdUnsaved,keepUnsavedApart,loadState,local,onReplacedElsewhere,onSaved,noteReplacedElsewhere,onStorageRecovered,onUnreadableSave,pendingWrites,saveQueue,renderedHash,resetOccurrences,retrySave,saveFailure,selected,setCompletionIntent,setRender,setRenderedHash,setWorkspaceReady,setRevealOutline,setSelected,setTaskLifecycleIntent,task,workspaceView}from'./app/state';
import{bindCopies,bindSync,conflictPanel,recoveryPanel,refreshAccount}from'./app/sync-account';
import{bindWorkspaceTools,checkFolder,checkRetention,folderWorking,heldInput,workspaceBackupsContent}from'./app/workspace-tools';
import{activeTimerDuration,activeTimerPanel,bindActiveTimer,bindTaskTimer,loggedOverEstimate,loggedSummary,paintTimerPill,placeActiveTimer,trackedDuration,untilNextSecond}from'./app/timer';
import{bindNativeAmendments,bindNativeCapture,bindNativeDrafts,bindNativeMessageDrafts,bindNativeMigration,bindNativeOrphans,bindNativeRawTasks,nativeCapturePanel,nativeHistoricalTimePanel,nativeOrphanPanel,nativeRawTaskPanel}from'./app/native';
import{showStorageFailure}from'./app/storage-failure';
import{bindCrumbImportance}from'./app/crumb-importance';
import{syncFocus}from'./app/focus';
import{bindBreadcrumb,bindOccurrences,bindOutline,bindPickers,bindPrerequisites,bindSearch,breadcrumbPanel,collapseOutline,outline,outlineQuiet,outlineShell,setOutlineAll}from'./app/outline';
import{bindRepeat}from'./app/repeat';
import{bulkHolding}from'./app/bulk-select';
import{available,bindAgentProject,bindBasicDates,bindCompletion,bindEstimate,bindLifecycle,bindMetadata,bindRelations,bindTaskFields}from'./app/task-panel';
import{backWithin,bindAcknowledgments,bindConversation,bindPersonal,conversationPanel,flushMessageDrafts}from'./app/conversation';
import{currentStrategy}from'./strategy';
import{sharedNow,sharing}from'./share-work';
import{quickNow}from'./quick-first';
import{quickFirstOver}from'./app/quick-first';
import{showStrategy}from'./app/strategy';
import{keepPanels}from'./app/panel-keeper';
import{refreshUrgentQuestions,urgentNotificationsOn}from'./app/urgent-questions';
import{titleNamesTask,windowTitle}from'./window-title';
import{bindUndo,keepUndoScope}from'./app/undo';
import{bindSettings}from'./app/settings';
import{applyArrival}from'./app/places';
import{markSetUp}from'./hosted/marker';
import{afterSave,startCard}from'./app/keep-data';
import{startTypedLog}from'./app/typed-log';
// Imported last: its imports would otherwise bring other modules' stylesheets in ahead of style.css and so reorder the cascade.
import{bindCommands,mountCommands}from'./app/commands';
import'./app/help-bot.css';
import{bindDiary}from'./app/diary';
import'./layout.css';
import'./app/panels.css';
import'./app/wide.css';
import'./app/controls.css';
import'./app/copy-box';
import{typingFor,watchTyping}from'./pace';
import{markWide}from'./app/wide';
import'./app/notice.css';
import'./app/touch.css';

const taskContentPreferences=new TaskContentPreferences();
let renderedTask: string | undefined,renderedNavShell='';
let renderedContentScope: string | undefined;
let renderedContentView: string | undefined;
let renderedConflict='';
let composingDraftScope:string|null=null,deferredDraftRender=false;
root.addEventListener('compositionstart',e=>{if((e.target as HTMLElement).closest('#outline-birth,.row-name,#message-draft,#edit-message-text'))composingDraftScope=JSON.stringify([workspaceView,local.syncScope??null,local.workspace.id]);});
root.addEventListener('compositionend',()=>{composingDraftScope=null;if(deferredDraftRender){deferredDraftRender=false;setTimeout(render,0);}});
const TYPING_PAUSE=3000;
let typedAt=0,heldRender:ReturnType<typeof setTimeout>|undefined,backgroundDraw=false;
root.addEventListener('input',()=>{typedAt=Date.now();});
// Nor under a finger: while the page is touched or has just scrolled, a redraw waits, so it never restores a place mid-gesture.
const SCROLL_PAUSE=250,DRAG_PAUSE=1000;
let touches=0,pressed=false,scrolledAt=0;
// The lift goes to the element the touch began on; a redraw may have removed it, so it is heard there as well as here.
document.addEventListener('touchstart',e=>{touches=e.touches.length;for(const end of ['touchend','touchcancel'])e.target?.addEventListener(end,ev=>{touches=(ev as TouchEvent).touches.length;},{once:true,passive:true});},{capture:true,passive:true});
for(const end of ['touchend','touchcancel'])document.addEventListener(end,e=>{touches=(e as TouchEvent).touches.length;},{capture:true,passive:true});
document.addEventListener('scroll',()=>{scrolledAt=Date.now();},{capture:true,passive:true});
// Nor during a mouse or pen press: one between its down and its up replaces what it pressed, so the click never comes (a Save
// pressed straight from a field, whose leaving releases a held redraw). A move with no button down ends a press missed.
document.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')pressed=true;},{capture:true,passive:true});
for(const end of ['pointerup','pointercancel'])document.addEventListener(end,()=>{pressed=false;},{capture:true,passive:true});
document.addEventListener('pointermove',e=>{if(!e.buttons)pressed=false;},{capture:true,passive:true});
let draggedAt=0;
for(const kind of ['dragstart','dragenter','dragover'])document.addEventListener(kind,()=>{draggedAt=Date.now();},{capture:true,passive:true});
for(const end of ['dragend','drop'])document.addEventListener(end,()=>{draggedAt=0;pressed=false;},{capture:true,passive:true});
// Nor under words chosen to copy: a redraw replaces the text, the selection with it, and Cmd-C then copies nothing new. Fields keep their own selection.
const choosingText=():boolean=>{const s=getSelection();return !!s&&!s.isCollapsed&&!!s.anchorNode&&root.contains(s.anchorNode);};
document.addEventListener('selectionchange',()=>{if(heldRender!==undefined&&!choosingText())setTimeout(backgroundRender,0);});
root.addEventListener('focusout',()=>{if(heldRender!==undefined)setTimeout(backgroundRender,0);});
// A page nobody sees is not redrawn: what changed is drawn once, when it is shown. What a hidden page still does, it does.
let unseenDraw=false;
function unseen():boolean{
  if(document.visibilityState!=='hidden'||location.hash!==renderedHash)return false;
  unseenDraw=true;paintTitle();armAwaiting();refreshUrgentQuestions();return true;
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&unseenDraw){unseenDraw=false;if(local&&core)backgroundRender();}});
// The search field comes back from a redraw as a new one, without the keyboard, and the letters typed next go nowhere: whatever would
// redraw waits until it is left.
const searching=():boolean=>document.activeElement?.id==='search';
// One round of the agents asks for several: what comes within a second of the last is drawn together.
const TOGETHER=1000;let drewAt=0;
const drewJustNow=():number=>drewAt+TOGETHER-Date.now();
function backgroundRender(): void {
  clearTimeout(heldRender);heldRender=undefined;if(unseen())return;
  // It goes over every message, so it too waits out a letter being typed.
  if(!typingFor())refreshAwaitingList();
  const field=document.activeElement,wait=searching()?TYPING_PAUSE:typedAt+TYPING_PAUSE-Date.now();
  if(wait>0&&root.contains(field)&&(field instanceof HTMLTextAreaElement||field instanceof HTMLInputElement&&['text','search'].includes(field.type))&&renderedContentView===workspaceView){heldRender=setTimeout(backgroundRender,wait);return;}
  const moving=Math.max(touches||pressed?SCROLL_PAUSE:scrolledAt+SCROLL_PAUSE-Date.now(),draggedAt+DRAG_PAUSE-Date.now(),outlineQuiet(),drewJustNow());
  if(moving>0){heldRender=setTimeout(backgroundRender,moving);return;}
  if(choosingText()){heldRender=setTimeout(backgroundRender,SCROLL_PAUSE);return;}
  // Backups, open over the page, is drawn again too: not while it asks something, or a name is being typed in it.
  const sheet=document.querySelector('body>dialog#workspace-tools[open]');
  if(sheet&&(sheet.querySelector('.tool-confirming')||sheet.contains(field)&&field instanceof HTMLInputElement&&field.type==='text')){heldRender=setTimeout(backgroundRender,TYPING_PAUSE);return;}
  backgroundDraw=true;render();
}
let ringHeld:ReturnType<typeof setTimeout>|undefined,ringEnding=false;
function ringRender(ending=false): void {
  clearTimeout(ringHeld);ringHeld=undefined;ringEnding||=ending;if(unseen())return;
  if(searching()){ringEnding=false;backgroundRender();return;}
  const moving=Math.max(touches||pressed?SCROLL_PAUSE:scrolledAt+SCROLL_PAUSE-Date.now(),draggedAt+DRAG_PAUSE-Date.now(),outlineQuiet(),typingFor());
  if(moving>0||!ringEnding&&document.querySelector('.working-popover:popover-open')){ringHeld=setTimeout(ringRender,Math.max(moving,SCROLL_PAUSE));return;}
  ringEnding=false;backgroundDraw=true;render();
}
let arrivalHeld:ReturnType<typeof setTimeout>|undefined;
function arrivalRender(): void {
  clearTimeout(arrivalHeld);if(unseen())return;
  if(searching()){backgroundRender();return;}
  const wait=touches||pressed?SCROLL_PAUSE:Math.max(typingFor(TYPING_PAUSE),drewJustNow());if(wait>0){arrivalHeld=setTimeout(arrivalRender,wait);return;}
  backgroundDraw=true;render();
}
// A phone's date wheel closes when its field is redrawn, so render waits for the field to lose focus.
const holdingDate=holdDateChanges(root,coarsePointer,()=>{if(deferredDraftRender){deferredDraftRender=false;setTimeout(render,0);}});
// Through backgroundRender, so a press still down (focus leaving a field for a button) is not drawn out from under its click.
const holdingOpen=holdOpenControls(root,()=>{if(deferredDraftRender){deferredDraftRender=false;setTimeout(backgroundRender,0);}});
watchTyping();trackKeyboardInset();trackScroll(message);
// A reload into a newer release on its own (app/newer-build.ts reloadWhenIdle) waits for a minute without a press, key or touch,
// and for nothing to be open or held only in this page: a control, a selection, a message being edited, a search typed, a
// completion or removal being chosen, a new row, a repeat not yet saved (the beta saves each choice at once).
let inputAt=0;
for(const kind of['pointerdown','keydown','touchstart','wheel'])document.addEventListener(kind,()=>{inputAt=Date.now();},{capture:true,passive:true});
idleWhen(()=>Date.now()-inputAt>=60_000&&!touches&&!pressed&&composingDraftScope===null&&!holdingOpen()&&!holdingDate()&&!bulkHolding()&&!activeEdit&&!completionIntent&&!taskLifecycleIntent&&!searchQuery&&!document.getElementById('outline-birth'));
bindAnchored();
bindPullSearch(()=>{const field=document.getElementById('search') as HTMLInputElement|null;field?.focus({preventScroll:true});field?.select();});
bindSwipeBack(id=>local.workspace.tasks.find(t=>t.id===id)?.title||null);
for(const f of [pinTaskHeading,()=>{if(placeActiveTimer())fitToolbar();}]){document.addEventListener('scroll',f,{capture:true,passive:true});addEventListener('resize',f);}
document.addEventListener('phone-pane',e=>{if(paneSwitched(e)&&placeActiveTimer())fitToolbar();});
bindSafariLinks();
// On a phone the list and the task each keep their place: the list its page scroll, the task what was read in it if it is the
// same task (scroll-keeper.ts); another opens at its last message.
let outlineTop=0,leftTask:{workspace:string;task:string|null}|null=null;
const phonePage=():Element|null=>matchMedia('(max-width:759px)').matches?document.scrollingElement:null;
keepPaneScroll({
  leave:pane=>{const page=phonePage();if(!page)return;if(pane==='task'){leftTask={workspace:local.workspace.id,task:selected};if(location.hash===renderedHash)notePlace(selected,leavingPlace());}else outlineTop=page.scrollTop;},
  show:pane=>{const page=phonePage();if(!page)return;if(pane==='outline')page.scrollTop=outlineTop;else{markWide();paneShown(leftTask?.workspace===local.workspace.id&&leftTask.task===selected);}},
});
// The task on screen's id is in the title from every redraw and every change of a phone's pane, for a time tracker to read.
function paintTitle():void{if(local)document.title=windowTitle(local.workspace,taskOnScreen(),browserDeviceId,titleNamesTask());}
function render(): void {count('draw');timed(()=>sharing(draw));}
function draw(): void {
  const background=backgroundDraw;backgroundDraw=false;if(background)drewAt=Date.now();
  clearTimeout(heldRender);heldRender=undefined;keepUndoScope();keepTimerTicking();
  if(composingDraftScope===JSON.stringify([workspaceView,local.syncScope??null,local.workspace.id])||(holdingDate()||background&&holdingOpen())&&location.hash===renderedHash){deferredDraftRender=true;return;}
  const openWorkspacePanels=['workspace-backups','native-import-panel','account-panel'].filter(id=>document.getElementById(id)?.hasAttribute('open'));
  applyArrival();
  const w = local.workspace;
  const routeChanged = location.hash!==renderedHash;
  const route = readTaskLink(location.hash,w), unavailable = unavailableRoute(route,w);
  // Back from a task opened from the phone's list shows the list again, as the list's own back does.
  const arrival=routeChanged?takeArrival(route.kind==='task'?route.taskId:null):null;
  if(routeChanged){setTaskLifecycleIntent(null);setCompletionIntent(null);setRevealOutline(true);showPhonePane(arrival?.outline||namingStays(route.kind==='task'?route.taskId:null)?'outline':'task');leavePage();openPanels(route.kind==='task'&&route.messageId?'messages':null);}
  const renderNow=sharedNow();syncFocus(renderNow);const analysis=analyze(core,w,available,renderNow),deviceDrafts=taskEditorDraftIDs(),offers=(quick:number)=>nextCandidates(core,w,deviceDrafts,renderNow,available,quick,unkeptOwnerTasks(),currentStrategy().deadlineMargin,nextConversation()),withQuick=offers(quickNow(renderNow)),candidates=quickFirstOver(w,withQuick,renderNow)?offers(0):withQuick,nextCandidate=candidates[0]??null,next=nextCandidate?.task??null;
  if (unavailable) setSelected(null);
  else if (route.kind==='task') setSelected(route.taskId);
  else if (!selected || !w.tasks.some(t => t.id===selected)) setSelected(next?.id ?? w.tasks[0]?.id ?? null);
  if (!location.hash && selected) history.replaceState(history.state,'',shortTaskLink(w,selected,undefined,titleNamesTask()));
  noteTask(selected);
  const t = task(),editor=t?taskEditorValue(w,t):null;
  
  if(!t)resetOccurrences();
  const contentScope=JSON.stringify([local.syncScope??null,w.id]),contentView=workspaceView;
  // A device that joins the workspace its account has elsewhere keeps the view under another workspace id (sync-account.ts mergeOntoService).
  const joined=!!local.syncScope&&!!renderedContentScope&&JSON.parse(renderedContentScope)[0]===local.syncScope;
  const sameTask=renderedTask===t?.id&&(joined||renderedContentScope===contentScope)&&renderedContentView===contentView;
  const contentState=sameTask?taskContentState(document.querySelector('.focus')):undefined;
  const titleInput=document.activeElement instanceof HTMLTextAreaElement&&document.activeElement.id==='edit-title'?document.activeElement:null;
  const titleSelection=sameTask&&titleInput?[titleInput.selectionStart,titleInput.selectionEnd] as const:null;
  const typed=document.activeElement instanceof HTMLTextAreaElement&&(document.activeElement.id==='message-draft'||document.activeElement.id==='edit-message-text'||((document.activeElement.id==='edit-action'||document.activeElement.id==='edit-context'||document.activeElement.id==='edit-title'||document.activeElement.hasAttribute('data-ask-text')||document.activeElement.hasAttribute('data-keep-typed'))))?document.activeElement:null;
  const typing=sameTask&&typed?{id:typed.id,edit:typed.form?.dataset.editId,draft:typed.closest<HTMLElement>('#outline-birth')?.dataset.draftId,start:typed.selectionStart,end:typed.selectionEnd,direction:typed.selectionDirection,top:typed.scrollTop}:null;
  const conversation=t?conversationPanel(t.id,routeChanged):null;
  const breadcrumbs=t?breadcrumbPanel(w,t.id):null;
  const editFocus = sameTask ? panelFocus(document.querySelector('details.edit'),document.activeElement) : null;
  const messageId=(card:HTMLElement|null|undefined)=>card?.dataset.message??card?.dataset.connectionReply,cardFor=(id:string)=>document.querySelector<HTMLElement>(`.conversation-message:is([data-message="${CSS.escape(id)}"],[data-connection-reply="${CSS.escape(id)}"])`);
  // A message opened by a tap, its header and To showing while focus is in it, stays open through a redraw, as sync makes every few seconds.
  // So does one opened by keyboard focus on a control in it, which gets the focus back.
  const openCard=sameTask?document.activeElement?.closest<HTMLElement>('.conversation-message:is([data-open],:has(:focus-visible))'):null,openMessage=messageId(openCard);
  const cardControls=(card:HTMLElement)=>[...card.querySelectorAll<HTMLElement>('a,button,input,textarea,select,summary')],openControl=openCard?cardControls(openCard).indexOf(document.activeElement as HTMLElement):-1,openCount=openCard?cardControls(openCard).length:0;
  // One under the pointer keeps the buttons a hover shows: WebKit sees the pointer over the new one only some frames later.
  const underPointer=sameTask?messageId(document.querySelector<HTMLElement>('.conversation-message:is(:hover,[data-hovered])')):undefined;
  if(sameTask)beforeRender();
  const panels=sameTask?keepPanels(root,background):null;
  // A menu open through the redraw is whole at once; one that is shut can wait (mountCommands).
  const menuOpen=!!panels&&!!document.querySelector('.property-popover:not([hidden]),.command-menu:popover-open,#native-toolbar-overflow:popover-open');
  // Hosted syncs every 2 s: an open conflict sheet that has not changed keeps its scroll and focus, as the same element.
  const conflict=conflictPanel(),shownConflict=conflict&&conflict===renderedConflict?document.querySelector<HTMLElement>('.conflict-panel'):null;
  const conflictFocus=shownConflict?.contains(document.activeElement)?document.activeElement as HTMLElement:null,conflictTop=shownConflict?.scrollTop??0;
  const retainedDraft=document.getElementById('outline-birth');
  // A button the keyboard is on is drawn afresh: the new one takes the focus. A property's panel sees to its own.
  const at=sameTask?document.activeElement:null,pressed=at instanceof HTMLElement&&(at.matches('.command-pin,[name=outline-order],.property-chips [data-property]')||at.matches('button,summary')&&!!at.id&&!at.closest('.property-popover'))?at:null,
   again=!pressed?'':pressed.matches('.property-chips [data-property]')?`.property-chips [data-property="${pressed.dataset.property}"]`:pressed.matches('[name=outline-order]')?`[name=outline-order][value="${(pressed as HTMLInputElement).value}"]`:pressed.matches('.command-pin')?`.command-pin[data-pin="${pressed.dataset.pin}"][data-place="${pressed.dataset.place}"]`:`#${CSS.escape(pressed.id)}`;
  const retainedFocus=retainedDraft?.contains(document.activeElement)?document.activeElement as HTMLTextAreaElement:null;
  if(retainedDraft&&renderedTask!==t?.id)pauseOutlineDraft();
  const draftPanel=outlineDraftPanel();
  const navHtml=outline(w),navShell=outlineShell(navHtml),oldNav=(navShell===renderedNavShell)?document.querySelector<HTMLElement>('nav[aria-label="Task outline"]'):null,navTop=oldNav?.scrollTop??0;
  const keepNav=oldNav?[oldNav,(fresh:ParentNode)=>fresh.querySelector('nav[aria-label="Task outline"]')] as const:undefined;
  const showTask=!draftPanel&&t,pane=draftPanel||(t?taskView({w,t,editor:editor!,analysis,candidates,deviceDrafts,renderNow,breadcrumbs:breadcrumbs!,conversation:conversation!}):emptyPane(unavailable));
  const html = `
    <div class="workspace-shell">${workspaceToolbar(w,activeTimerPanel(showTask?t.id:undefined))}
    ${''}${''}<section id="urgent-questions" class="urgent-questions" aria-label="Urgent questions" hidden></section>${awayPrompt()}
    <div class="layout" data-sidebar-visible="true" data-sidebar-width="${renderedSidebarWidth()}" ${`data-phone-pane="${currentPhonePane()}" data-show="${shownPanels()}"`}><aside id="task-sidebar" class="outline" aria-label="Tasks">${sidebarHead(w)}<nav aria-label="Task outline">${navHtml}</nav>${captureResumePanel()}${sidebarStatus(w)}</aside><div class="sidebar-separator panel-edge" role="separator"${` title="${EDGE_TIPS.side}"`} aria-label="Side panel width" aria-orientation="vertical" tabindex="0"><i></i></div>${panelRail('side')}
    <div class="task-pane">${panelRail('notes')}<section class="focus" aria-label="Selected task"${sameTask&&headScrolled?' data-scrolled':''}${pane.includes('<form id="message-form"')?' data-composer':''}>${pane}
    </section>${panelRail('messages',showTask&&!messagesShown()?newAnswers(t.id):0)+panelEdge()}</div></div>${nextCorner('corner-next')}</div>
    ${''}${nativeHistoricalTimePanel()}${nativeOrphanPanel()}${nativeRawTaskPanel()}${nativeCapturePanel()}
    ${taskRevertPanel()}${'<dialog class="tools tools-sheet" id="workspace-tools" aria-labelledby="workspace-tools-title">'}${'<header class="tools-header"><h2 id="workspace-tools-title" tabindex="-1">Backups</h2><button id="close-workspace-tools" type="button" aria-label="Close" title="Close"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button></header>'}<details id="workspace-backups"><summary>${'Backups'}</summary>${workspaceBackupsContent(analysis.dependencies)}</details>
    ${''}${recoveryPanel()}${'</dialog>'}${conflict}`;
  // The beta draws a redraw of the same task around the field typed in, else around the pane, so neither leaves the document
  // (scroll-keeper.ts paintKeeping): the field keeps its focus, caret and keyboard, the pane its scroll.
  const keepField=typing&&!typed!.closest('#outline-birth')?typed:null;
  // The message box is kept too when it is not the field typed in, so it keeps its caret, selection, scroll and undo.
  const box=document.getElementById('message-draft');
  // Only while it holds the same thing: the draft, or the same message being edited.
  const sameBox=(fresh:ParentNode)=>{const next=fresh.querySelector<HTMLElement>('#message-draft');return next?.dataset.editId===box?.dataset.editId?next:null;};
  const kept=sameTask?paintKeeping(root,html,[keepField&&[keepField,keepField===box?sameBox:fresh=>fresh.querySelector('#'+CSS.escape(keepField.id)),true],box!==keepField&&[box,sameBox,true],keepNav&&[...keepNav,true],[document.querySelector('.focus .notes-view'),fresh=>fresh.querySelector('.focus .notes-view[data-same]'),true],[document.querySelector('.focus>.detail-scroll'),fresh=>fresh.querySelector('.focus>.detail-scroll'),false],[document.querySelector('.focus>.conversation'),fresh=>fresh.querySelector('.focus>.conversation'),false],[document.querySelector('.focus'),fresh=>fresh.querySelector('.focus'),false]],forgetBindings):null;
  const keptField=!!keepField&&!!kept?.includes(keepField);
  if(!kept)paintKeeping(root,html,[keepNav&&[...keepNav,true]],forgetBindings,false);
  if(oldNav&&!oldNav.isConnected){const fresh=document.querySelector('nav[aria-label="Task outline"]');if(fresh){fresh.replaceWith(oldNav);oldNav.scrollTop=navTop;}}
  renderedNavShell=navShell;
  noteShownTask(showTask?t.id:null);noteTaskInFront();paintTitle();
  keepToolsSheet();
  dockNotice();
  for(const id of openWorkspacePanels)document.getElementById(id)?.setAttribute('open','');
  const freshDraft=document.getElementById('outline-birth');
  if(retainedDraft&&freshDraft&&retainedDraft.dataset.draftView===freshDraft.dataset.draftView&&retainedDraft.dataset.draftScope===freshDraft.dataset.draftScope&&retainedDraft.dataset.draftId===freshDraft.dataset.draftId){freshDraft.replaceWith(retainedDraft);retainedFocus?.focus({preventScroll:true});}
  const contentPanel=document.querySelector('.focus');
  if(contentPanel)bindTaskContentPreferences(contentPanel,contentScope,taskContentPreferences,()=>contentPanel.isConnected&&contentView===workspaceView&&contentScope===JSON.stringify([local.syncScope??null,local.workspace.id]),contentState);
  mountBrand();
  refreshAwaitingList();
armAwaiting();
armDenyAgain();
armRecheck();
  setRenderedHash(location.hash); renderedTask = t?.id; renderedContentScope=contentScope; renderedContentView=contentView;
  // What of the conversation is in view; moving on from it makes an agent's answer there no longer fresh in Next.
  seeShown();
  restorePanelFocus(editFocus,document.querySelector('details.edit'),editFocus&&document.getElementById(editFocus.id));
  if(openMessage&&!openCard!.isConnected&&(!document.activeElement||document.activeElement===document.body)){const card=cardFor(openMessage);
    // Drawn open at once (data-redrawn): opening again by its transition, it shut and opened, and moved what is below, at every redraw.
    if(card){card.dataset.open='';card.dataset.redrawn='';const controls=cardControls(card);(controls.length===openCount?controls[openControl]:undefined)?.focus({preventScroll:true});if(!card.contains(document.activeElement))card.focus({preventScroll:true});}}
  const hovered=underPointer?cardFor(underPointer):null;
  if(hovered&&!hovered.matches(':hover')){hovered.dataset.hovered='';for(const type of ['pointerover','pointermove'])document.addEventListener(type,()=>{delete hovered.dataset.hovered;},{once:true,passive:true});}
  if(titleSelection&&!keptField){const field=document.getElementById('edit-title') as HTMLTextAreaElement|null;field?.focus({preventScroll:true});if(titleSelection[0]!==null&&titleSelection[1]!==null)field?.setSelectionRange(...titleSelection);}
  bind();if((globalThis.TASKANDEYE_HOSTED))bindAgentExchange(showTask?t:null,!sameTask);bindAcknowledgments();bindLifecycle();bindNativeMigration();bindNativeDrafts();bindNativeRawTasks();bindNativeOrphans();bindNativeCapture();bindNativeAmendments();bindNativeMessageDrafts();refreshUrgentQuestions(renderNow);
  // After bind(), so the kept sheet keeps the listeners it already has.
  if(shownConflict){document.querySelector('.conflict-panel')?.replaceWith(shownConflict);shownConflict.scrollTop=conflictTop;conflictFocus?.focus({preventScroll:true});}
  renderedConflict=conflict;
  // After bind(), so the field typed in comes back as the same element with the listeners and text it has: a new one,
  // or its value set again, resets the iPhone keyboard's autocorrect. A new row's title has the saved title's id, so
  // the field comes back only into the same new row, or the same saved task: never a saved title into a new row.
  if(typing&&!keptField){const field=document.getElementById(typing.id) as HTMLTextAreaElement|null;if(field&&field.form?.dataset.editId===typing.edit&&field.closest<HTMLElement>('#outline-birth')?.dataset.draftId===typing.draft){field.replaceWith(typed!);typed!.focus({preventScroll:true});typed!.setSelectionRange(typing.start,typing.end,typing.direction);typed!.scrollTop=typing.top;}}
  markWide();
  const linked=routeChanged&&route.kind==='task'&&route.messageId?[...document.querySelectorAll<HTMLElement>('[data-message],[data-connection-reply]')].find(e=>(e.dataset.message??e.dataset.connectionReply)===route.messageId):undefined;
  // A message from someone else newer than when the task was left opens it there instead, as a task opened afresh does.
  const place=arrival?.kept&&arrival.kept.incoming===newestIncoming()?arrival.kept.place:undefined;
  // Back to the phone's list: the task behind it shows where it was left when it is shown again, else opens afresh.
  if(arrival?.outline){leftTask=t&&place?{workspace:w.id,task:t.id}:null;if(t&&place)returnTo(place,'history');}
  else if(t&&place)returnTo(place,'history');
  else if(linked){if(!sameTask)openTask('link');else if(sameTask)afterRender('link');
    // Sent from the box, the box keeps focus and the keyboard stays up (R6); the message shows, announced by its notice.
    // A message just sent, or opened by its link, never takes the focus from a field being typed in.
    if(!document.getElementById('message-form')?.contains(document.activeElement)&&!document.activeElement?.matches('textarea,input'))focusField(linked,'message-link');revealContent(linked,'nearest','message-link');}
  else if(t&&!sameTask)openTask('render');
  // Last, once everything is bound and in the same task as the redraw, so the first paint already shows the place.
  else if(sameTask)afterRender(routeChanged?'route':'redraw');
  placeActiveTimer();
mountCommands(!menuOpen);
markPostNext();
fitToolbar();
pinTaskHeading();
if(placeActiveTimer())fitToolbar();
measureNotice();
  keepNextHint();panels?.();
  if(pressed&&!pressed.isConnected&&(!document.activeElement||document.activeElement===document.body))[...document.querySelectorAll<HTMLElement>(again)].find(e=>e.getClientRects().length)?.focus({preventScroll:true});
}
// Backups is one modal dialog kept on the body, so a redraw while it is open swaps its content but never its place in the top layer.
function keepToolsSheet(): void {
  const fresh=root.querySelector<HTMLDialogElement>('dialog#workspace-tools'),kept=document.querySelector<HTMLDialogElement>('body>dialog#workspace-tools');if(!fresh)return;
  if(!kept){document.body.append(fresh);return;}
  const focused=kept.contains(document.activeElement)?document.activeElement?.id:'',panels=keepPanels(document.body,true);
  kept.replaceChildren(...fresh.childNodes);fresh.remove();
  if(!kept.open)return;
  panels();if(!kept.contains(document.activeElement))(focused&&document.getElementById(focused)||document.getElementById('workspace-tools-title'))?.focus({preventScroll:true});
}
function bindBetaShell(): void {
  const sheet=document.getElementById('workspace-tools') as HTMLDialogElement|null;
  if(sheet)sheet.onclose=()=>{for(const details of sheet.querySelectorAll('details'))details.open=false;const settings=document.getElementById('native-settings');(settings?.getClientRects().length?settings:document.getElementById('native-toolbar-more'))?.focus({preventScroll:true});};
  on('open-workspace-tools','click',()=>{const backups=document.getElementById('workspace-backups') as HTMLDetailsElement|null;if(!backups||!sheet||sheet.open)return;backups.open=true;sheet.showModal();document.getElementById('workspace-tools-title')?.focus();});
  on('close-workspace-tools','click',()=>sheet?.close());
  on('jump-notes','click',e=>{reveal('notes');
    if((e as MouseEvent).detail){toTop('notes');return;}
    // By key the notes are ready to type in. Safari nudges the pane as they take the focus, which would end a glide begun before it.
    document.getElementById('edit-context')?.focus({preventScroll:true});requestAnimationFrame(()=>toTop('notes'));});
  on('open-about','click',()=>showAbout(document.getElementById('native-settings')));
  bindPhonePane();
}
function bind(): void {
  bindNativeToolbar();bindNativeProject();bindHelp();on('open-strategy','click',()=>showStrategy(document.getElementById('native-settings')));
  bindBetaShell();
  bindMetadata();bindBasicDates();bindAgentProject();bindManualPlanning();bindEstimate();bindRepeat();
  bindRelations();
  bindPersonal();
  bindAwaiting();

  bindPickers();
  bindActiveTimer();bindAway();
  bindOccurrences();
  bindBreadcrumb();bindCrumbImportance();
  bindConversation();
  bindSearch();bindReferenceShell();
  bindOutline();
  const outlineMenuScope=JSON.stringify([workspaceView,local.syncScope,local.workspace.id]);
  bindOutlineMenu({isCurrent:()=>outlineMenuScope===JSON.stringify([workspaceView,local.syncScope,local.workspace.id]),developmentAvailable:()=>false,run:command=>{
    if(command==='collapse')collapseOutline();else setOutlineAll(true);
  }});
  bindNativeSidebar();bindPanels();
  if(globalThis.TASKANDEYE_HOSTED)bindSync();else bindCopies();
  bindTaskFields();paintWhy();
  bindTaskShare();
  bindTaskEditor();bindNotes();
visitNotes();bindDeviceDraftRecovery();
  bindPrerequisites();
  on('resume','click', async () => { await changed((_w,t) => { t!.holdUntil = 0; }); });
  bindTaskTimer();
  bindCompletion();
  bindCapture();bindTemplates();
  bindWorkspaceTools();
}

// Before reloading into a newer release (app/newer-build.ts), typed text is saved; a message draft that cannot be
// saved here (this build cannot read the newer record) waits in this tab's session with the field that had focus, and
// the newer build puts it back. Anything else unsaved keeps the page from reloading.
onUnreadableSave(e=>void newerWorkspace(e));
beforeNewerBuild(async()=>{
 if(!local||!core)return [];
 await flushMessageDrafts().catch(()=>{});await flushTaskEditor().catch(()=>{});await saveQueue;
 const drafts:HeldDraft[]=[],other=new Map<string,unknown>();
 for(const [key,b] of draftBuffers){const [kind,workspaceId,taskId]=JSON.parse(key) as string[];if(kind==='message')drafts.push({workspaceId,taskId,text:b.text});else if(!b.failed||editDraftFor(local.workspace,taskId)?.text!==b.text)other.set(key,b);}
 if(folderWorking||holdsUnsavedInput({...heldInput(),draft:other})||pendingWrites)return null;
 // A failed save would be lost by the reload, unless all it holds is the message drafts held here.
 if(unsavedBeyondDrafts(drafts))await holdUnsaved();
 return drafts;
});
async function restoreHeld():Promise<void>{
 const held=heldBeforeUpdate();if(!held)return;
 const lost=held.drafts.filter(d=>d.workspaceId!==local.workspace.id||!local.workspace.tasks.some(t=>t.id===d.taskId));
 for(const d of held.drafts){
  if(lost.includes(d))continue;
  // Text saved before the reload is the start of the held text; anything else saved since is kept before it.
  await commit(current=>{const prior=draftFor(current.workspace,d.taskId);if(prior?.text===d.text)return null;setMessageDraft(current.workspace,d.taskId,prior?.text&&!d.text.startsWith(prior.text)?prior.text+'\n\n'+d.text:d.text,prior?.replyTo??null);return{...current,dirty:true};});
 }
 keepHeld(lost);
 if(held.drafts.length>lost.length)render();
 const offered=lost.map(d=>d.text),field=held.focus?document.getElementById(held.focus):null;
 if(field instanceof HTMLTextAreaElement||field instanceof HTMLInputElement){
  field.focus({preventScroll:true});field.setSelectionRange?.(field.value.length,field.value.length);
  if(held.value&&!field.value.includes(held.value)&&!offered.includes(held.value))offered.push(held.value);
 }
 if(!offered.length)return;
 const actions=document.createElement('div'),copy=document.createElement('button');actions.className='next-prompt-actions';copy.type='button';copy.textContent='Copy';actions.append(copy);
 copy.onclick=()=>void navigator.clipboard.writeText(offered.join('\n\n')).then(()=>{releaseHeld();message('Copied.');},error);
 message(lost.length?`Before the update you typed this, and its task is no longer here: “${offered.join('” “')}”`:`Before the update this field held: “${held.value}”`,{sticky:true,actions});
}
// Only a running timer changes these between redraws: while one runs and the page is shown they repaint from its timestamps
// as each shown second turns, and at once when the page is shown again, so the time shown is never a second behind.
let timerTick:ReturnType<typeof setTimeout>|undefined;
function keepTimerTicking():void{
  if(local?.workspace.timer&&document.visibilityState==='visible'){if(timerTick===undefined)tickTimer();}
  else{clearTimeout(timerTick);timerTick=undefined;}
}
function tickTimer():void{paintTimer();timerTick=local?.workspace.timer?setTimeout(tickTimer,untilNextSecond(local.workspace.timer.taskId)):undefined;}
document.addEventListener('visibilitychange',()=>{clearTimeout(timerTick);timerTick=undefined;keepTimerTicking();});
function paintTimer():void {
  if(!local?.workspace.timer)return;
  const t = task(); const output = document.getElementById('elapsed');
  if (t && output) output.textContent = trackedDuration(local.workspace,t.id);
  const summary=document.getElementById('logged-summary');if(t&&summary){summary.textContent=loggedSummary(local.workspace,t);const over=loggedOverEstimate(local.workspace,t);summary.hidden=!over;}
  const active=document.getElementById('active-timer-elapsed');if(active)active.textContent=activeTimerDuration();
}
setRender(render,backgroundRender,ringRender,arrivalRender);setWorkspaceReady(taskEditorDraftsReady);
// Keys, All commands and pinned buttons (app/commands.ts), from the first drawing.
bindCommands();
try {
  await loadState();await settleHideAi();if(!local.syncBound)await settleGuide();await taskEditorDraftsReady();
  render();startHistory();checkRetention();void restoreHeld().catch(error);
  // Settings: its ⌘, shortcut, its #settings link and the right-click or press and hold on anything marked data-setting.
  bindSettings();
  onSaved(afterSave);
startCard(document.cookie);
startTypedLog();
  // A workspace is open here, so task.andeye.com opens the app on this device from now on.
  if(globalThis.TASKANDEYE_HOSTED)markSetUp();
  if(globalThis.TASKANDEYE_HOSTED)void import('./app/hosted').then(m=>m.startHosted()).catch(error);
  const accountReturn=null;
  if(accountReturn==='1'||accountReturn==='error')void refreshAccount().catch(error);
  if(accountReturn==='error')message('Sign-in could not be completed. Local work is unchanged. Open Account & sync to sign in again; provider recovery must return the same identity.');
  void keepThisBuild();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => message('Offline installation is unavailable in this browser context.'));
} catch(e) { void newerWorkspace(e).then(reloading=>{if(reloading)return;if(needsNewerBuild(e))showNewerBuild(root);else showStorageFailure(root, e);}); }
startAway();startFocusTime();onFocusChange(paintTimerPill);
bindTimeView();
bindDiary();
bindTimerMenu((id,closed)=>void import('./app/settings-time').then(m=>m.openTimeBranches(id,closed)).catch(error));
// A phone's list and task take turns on screen without a redraw, as they do when the window crosses the phone's width.
document.addEventListener('phone-pane',paintTitle);matchMedia('(max-width: 759px)').addEventListener('change',()=>{paintTitle();render();});
// iOS may end a hidden Home Screen app without another event: typed text waiting for a pause, and a save that failed, save now.
const saveTyped=():void=>{if(!local||!core)return;void flushMessageDrafts();void flushTaskEditor();void retrySave();};
window.addEventListener('pagehide',saveTyped);window.addEventListener('pagehide',keepBusy);
// Another tab of this browser saved: this one carries on from that save when shown again, and at once when the other
// says so, so a tab left open never writes over a newer save or refuses its own next one. Reading that save is held while the
// tree pane is swiped: the main thread busy, Safari shows the pane where it was a moment before.
let catchUpHeld:ReturnType<typeof setTimeout>|undefined;
const catchUp=():void=>{clearTimeout(catchUpHeld);if(!local||!core)return;const quiet=outlineQuiet();if(quiet>0){catchUpHeld=setTimeout(catchUp,quiet);return;}void Promise.all([adoptNewerSave(),catchUpTaskEdits()]).then(([adopted,drafts])=>{if(adopted||drafts)backgroundRender();}).catch(error);};
// A save that failed is written again as soon as the page is back, without the person asking.
const resumed=():void=>{if(local&&core&&saveFailure)void retrySave();};
for(const type of['pageshow','focus','online'])window.addEventListener(type,resumed);
// A page brought back by Back, or a phone that slept, heard nothing of what other tabs saved meanwhile.
window.addEventListener('pageshow',e=>{if(e.persisted)catchUp();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){saveTyped();keepBusy();}else{resumed();catchUp();}});
const WAITING='Waiting for this device’s storage…';
onStorageRecovered(()=>{
 // The draft a failed save left only on screen went in with the save that has now landed.
 for(const[key,b]of draftBuffers){const[kind,,id]=JSON.parse(key) as string[];if(b.failed&&(kind==='message'?draftFor(local.workspace,id):editDraftFor(local.workspace,id))?.text===b.text)draftBuffers.delete(key);}
 if(document.getElementById('notice')?.textContent?.startsWith('Not saved yet'))message('Saved.',{quiet:true});});
onStorageWaiting(waiting=>{if(waiting)message(WAITING,{sticky:true,quiet:true});else if(document.getElementById('notice')?.textContent?.startsWith(WAITING))message('');});
onOtherTabSave(replaced=>{if(replaced)noteReplacedElsewhere();else catchUp();});
// This page can do nothing more on a workspace that is gone, so it waits for one press; what is typed or unsaved here goes
// into Saved conflict copies meanwhile.
onReplacedElsewhere(()=>{
 const dialog=document.createElement('dialog'),said=document.createElement('p'),actions=document.createElement('div'),on=document.createElement('button');
 dialog.id='replaced-elsewhere';dialog.setAttribute('aria-labelledby','replaced-said');said.id='replaced-said';said.setAttribute('role','status');said.textContent='Another tab replaced this workspace.';
 actions.className='tool-actions';on.type='button';on.className='primary';on.textContent='Carry on';actions.append(on);dialog.append(said,actions);
 const keep=async():Promise<boolean>=>{
  await flushMessageDrafts().catch(()=>{});await flushTaskEditor().catch(()=>{});
  try{if(await keepUnsavedApart())said.textContent='Another tab replaced this workspace. What this tab had not saved is in Backups › Saved conflict copies.';return true;}
  catch(e){said.textContent=`Another tab replaced this workspace. What this tab had not saved is still only here: ${plainError(e).message}`;return false;}
 };
 on.onclick=()=>void keep().then(kept=>{if(kept)location.reload();});
 dialog.oncancel=e=>e.preventDefault();
 document.body.append(dialog);dialog.showModal();void keep();
});
// Starting the waiting composer save first counts it in pendingWrites, so leaving warns while it runs.
window.addEventListener('beforeunload', e => { void flushMessageDrafts(); if (reloadingIntoNewer()) return; if (folderWorking || saveFailure || pendingWrites || holdsUnsavedInput(heldInput())) { e.preventDefault(); e.returnValue = ''; } });

for (const event of ['popstate','hashchange']) window.addEventListener(event, () => {
  // Browser history can emit both events for one fragment navigation. Ignore
  // ordinary in-page anchors so they cannot recreate a form being edited.
  if (!local || !core) return;
  // An entry that names no task (an address another part of the app cleared, an in-page anchor) is passed over as a missing
  // task is, without a word, so one Back is one task.
  const route=readTaskLink(location.hash,local.workspace),step=arriveEntry(selected,route.kind==='none'||!!unavailableRoute(route,local.workspace));
  if(step==='skipped'&&route.kind!=='none')message('Skipped a task that is no longer here.');
  if(step!=='arrived')return;
  if (location.hash===renderedHash) {const step=takeArrival(selected);if(step?.within)backWithin(step.within.message,step.kept?.place);return;}
  if (location.hash && route.kind==='none') {takeArrival(null);return;}
  render();
});

// Session undo is the beta's: its title and notes save as typed, which the history relies on.
bindUndo();
bindTaskDragLink();
let nextHint:HTMLElement|null=null;
const dropNextHint=():void=>{nextHint?.remove();nextHint=null;};
function showNextHint(form:HTMLElement):void{
  const mod=applePlatform()?'⌘':'Ctrl',plus=mod==='⌘'?'':'+',hint=document.createElement('div');
  hint.id='next-hint';hint.dataset.task=form.dataset.conversationTask;hint.setAttribute('role','group');hint.setAttribute('aria-label','Unsent message');
  hint.innerHTML=`<button type="button" data-press="post-next">${keys(mod)}${plus}${keys(mod==='⌘'?'↩':'Enter')} Send and next</button><button type="button" data-press="next">${keys(mod)}${plus}<kbd class="key-faces"><span>&gt;</span><span>.</span></kbd> Next, keep draft</button>`;
  hint.addEventListener('mousedown',e=>e.preventDefault());
  hint.addEventListener('click',e=>{const press=(e.target as Element).closest<HTMLElement>('[data-press]')?.dataset.press;if(!press)return;dropNextHint();document.getElementById(press)?.click();});
  form.prepend(nextHint=hint);
}
// A redraw rebuilds the message form: the offer moves to the new one, or goes with its task.
function keepNextHint():void{
  if(!nextHint)return;
  const form=document.querySelector<HTMLElement>('#message-form');
  if(form?.dataset.conversationTask===nextHint.dataset.task)form!.prepend(nextHint);else dropNextHint();
}
document.addEventListener('input',dropNextHint,true);
document.addEventListener('pointerdown',e=>{if(!nextHint?.contains(e.target as Node))dropNextHint();},true);
// One global binding delegates to the same button as touch/click. Never consume
// editing/composition keys. Custom hosts may contain a closed shadow editor.
// Captured on the window, so no field, menu or message selection under it can take the chords first.
window.addEventListener('keydown',event=>{
  if(document.querySelector('dialog[open]'))return;
  if(!local||!core)return;
  if(nextHint&&(event.key==='Escape'||sendNextShortcut(event))){
    event.preventDefault();event.stopImmediatePropagation();dropNextHint();
    if(event.key==='Enter')document.getElementById('post-next')?.click();
    return;
  }
  const energy=energyShortcut(event);
  // Option-, and Option-/ say the task shown is too much for the body or the mind. Like Option-M they work in a text box.
  if(energy==='body'||energy==='mind'){event.preventDefault();void pressEnergy(energy).catch(error);return;}
  const shortcut=workspaceShortcut(event)??(energy==='next'?'next':null);if(!shortcut)return;
  if(shortcut==='help'){event.preventDefault();showHelp();return;}
  if(shortcut==='done'){
    event.preventDefault();
    let popover=false;try{popover=!!document.querySelector(':popover-open');}catch{/* No popovers in this browser. */}
    const done=document.querySelector<HTMLButtonElement>('#done');if(!popover&&done&&!done.disabled)done.click();return;
  }
  if(document.designMode.toLowerCase()==='on')return;
  const editing=event.composedPath().some(node=>node instanceof Element&&(
    ['INPUT','TEXTAREA','SELECT'].includes(node.tagName.toUpperCase())||
    (node instanceof HTMLElement&&node.isContentEditable)||node.tagName.includes('-')||
    ['textbox','combobox','spinbutton'].includes(node.getAttribute('role')??'')));
  // My next task and Back and Forward are chords no field types, and a draft is kept as it is on any move; the list's
  // own keys stay with the fields.
  if(editing&&shortcut==='outline-next')return;
  // Collapse all leaves a field its own word selection; the row under it does not also fold or move.
  if(shortcut==='collapse-all'){if(editing)return;event.preventDefault();event.stopPropagation();showList();collapseOutline();return;}
  if(shortcut==='back'||shortcut==='forward'){if(!ownsHistoryKeys())return;event.preventDefault();if(shortcut==='back')stepBack();else history.forward();return;}
  const next=document.querySelector<HTMLButtonElement>(shortcut==='outline-next'?'#outline-next':'#next');
  if(!next||next.disabled)return;
  event.preventDefault();
  const box=document.querySelector<HTMLTextAreaElement>('#message-draft');
  if(shortcut==='next'&&!nextHint&&box&&document.getElementById('post-next')&&textareaFieldText(box).trim()){showNextHint(box.form!);return;}
  dropNextHint();next.click();flash(next.id);
},true);

// The list can hold hundreds of stops before the task.
document.getElementById('skip-to-task')?.addEventListener('click',()=>{const pane=document.querySelector<HTMLElement>('.focus');if(pane){pane.tabIndex=-1;pane.focus({preventScroll:true});}});

let minuteChecks:ReturnType<typeof setInterval>|undefined;
function keepMinuteChecks():void{
  if(document.visibilityState==='visible'||urgentNotificationsOn())minuteChecks??=setInterval(()=>{void checkFolder();if(local&&core){refreshUrgentQuestions();}},60000);
  else{clearInterval(minuteChecks);minuteChecks=undefined;}
}
keepMinuteChecks();
document.addEventListener('visibilitychange',()=>{keepMinuteChecks();if(document.visibilityState==='visible')void checkFolder();});
