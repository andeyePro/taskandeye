import{openTaskPopover}from'../task-content-preferences';
import{bindOutlineKeyboard}from'./outline-create';
import{isNaming,namingDraft,namingRow,seekNaming,treeView}from'./row-naming';
import{bindOutlineActions}from'./outline-actions';
import{holdRow}from'./row-bar';
import{error,message,on}from'./dom';
import{undoable,undoNotice}from'./undo';
import{OutlineView,type OutlineRow}from'../outline-view';
import{foldState,writeFolds}from'../folds';
import{OutlineViewport}from'./outline-window';
import{taskEditorOutlineValues}from'./task-editor';
import{priorityLabel}from'../core';
import{crumbNotes,rankingTexts}from'../decimal-priority';
import{bookendHTML,bookendMarks}from'../rank-bookends';
import{ruleReason,strategyFor}from'../strategy';
import{showFirst,soon}from'./show-first';
import{dateFormat,sharedNow,sharing}from'../share-work';
import{peopleOf,unkeptOwnerTasks,workingAvatar}from'./agent-exchange';
import{awaitingGlyph}from'./awaiting';
import{NO_PEOPLE_FILTER,filtering,narrowPeople}from'../outline-filters';
import{bindPeopleFilters,peopleEmpty,peopleFiltering,peopleTitle,unavailableWaits}from'./outline-people';
import{blockedNow,blockerButton,blockerWords}from'./blocked-rows';
import{commit,completedWindow,completionIntent,core,lifecycleView,local,occurrenceActive,peopleFilter,occurrenceIndex,occurrenceInput,occurrenceScope,outlineMode,outlineOrder,outlineStatus,prioritySums,render,resetOccurrences,resetSearchView,followSelection,dismissSearchScope,revealOutline,searchFilters,searchQuery,selectTask,selected,setOccurrenceActive,setOccurrenceIndex,setOccurrenceInput,setOccurrenceScope,setCompletedWindow,setOutlineOrder,setOutlineStatus,setPeopleFilter,setPrioritySums,setRenderedHash,setRevealOutline,setSearchFilters,setSearchQuery,searchWithin,showArchivedBranches,task,taskEditDisplay,workspaceView}from'./state';
import type{BlockedBy}from'../blocked';
import{Lifecycle,lifecycleFlags}from'../lifecycle';
import{completedRange}from'../completed-window';
import{bindCompletedWhen,completedViewTitle,markCompletedWhen}from'./completed-when';
import{newTask,type Task,type Workspace}from'../model';
import{mergeTargets}from'../task-merge';
import{hiddenMatches,searchTasks as searchAll,searchWithin as withinSubtree,taskLink,taskPath}from'../navigation';
import{PAGE_SIZE,type Page,TaskPage}from'../paging';
import{escapeHtml as esc}from'../plain-links';
import{setPrerequisite}from'../prerequisites';
import{openBlockers}from'../blockers';
import{isStepOf}from'../wait-steps';
import{offerWaitForSteps}from'./wait-for-steps';
import{type SearchOccurrence,occurrenceExcerpt,occurrenceExcerpts,occurrenceMatches,occurrenceSources,reconcileOccurrenceIndex,sameSources,searchFold,searchNeedle}from'../search-occurrences';
import{type OutlineStatus,type SearchAuthor,type SearchOptions,type SearchScope,searchPolicy}from'../search-policy';
import{searchReplies,unreadAnswer}from'./browser-agent-connection';
import{parentChoices}from'../task-tree';
import{option,revealDetails}from'../ui';
import{revealContent}from'./scroll-keeper';
import{paneSwitched,showList}from'./native-sidebar';
import{messagesShown,notesShown,reveal}from'./panels';
import{bindBulkRows,bulkClick,bulkPicking,bulkSelected,keepShown}from'./bulk-select';
import{bindReview,reviewList}from'./agent-review';
import{markOutlineFilter,refreshOutlineMenu}from'./outline-menu';
import{longBody}from'./long-message';
import{importanceShown}from'./top-bar-setting';
import{quoteSources,replyBody}from'../conversation';
import{doableHere,dueLabel,focusLimited,hereNames,inFocus,needLabel,needText,ownNeeds,priorityFactors,priorityFigures,ownFigures,priorityTip,sumText,unlinkedTie,urgencyFigures,importanceFigures,waitsWords,shortWhen,urgencyTip}from'../priority-navigation';
import{SCHEDULE_GLYPH,orderGlyph}from'./bar-glyphs';
import{NEED_GLYPHS}from'./need-glyphs';
import{focusFoot,othersInFocus,othersShown,othersTwisty,showOthers,showUnfocused,unfocusedShown,unfocusedTwisty}from'./focus';
import type{FlatOrder,Order}from'../orders';
import{orderedBy,type Ordered}from'../priority-orders';
import{needsFirst}from'../focus';
import{resolveTaskDates}from'../basic-dates';
import{ruleText}from'../repeats';
import{localDisplay}from'./local-date-input';
import{LEAST_NAME,fitNames}from'../crumb-fit';
const tinted=(id:string):string=>'';
let breadcrumbScope='';
let breadcrumbLimit=4;
let crumbsAll=false;
let crumbScoresOpen=false;
// Shown on outline rows and beside the reason for the next task: deadlines in local time.
// The beta's is a quiet calendar glyph and the date, with the words in its tooltip.
// Beta rows: the element is a button for the popover that edits what it shows (task-properties.ts), a tap on the rest of the row opening the task.
export const rowEdit=(property:'deadline'|'aim'|'priority'|'device'|'assign',label:string)=>` data-row-edit="${property}" role="button" tabindex="0" aria-label="${esc(label)}"`;
export function dueChip(t:Task,now=Date.now(),editable=false):string{
 const due=dueLabel(t,now);if(!due)return '';
 const {kind,value:at}=resolveTaskDates(t),short=due.overdue?pastDay(at!,now):due.text.replace(/^(Due|Target) /,'');
 return `<span class="due-chip${due.overdue?' overdue':''}" title="${esc(`${due.text} · ${localDisplay(at!)}`)}"${editable?rowEdit(kind==='softTarget'?'aim':'deadline',`${kind==='softTarget'?'Target':'Deadline'} ${localDisplay(at!)}, edit`):''}><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4.5" width="14" height="12" rx="2"/><path d="M3 8.5h14M7 2.5v4M13 2.5v4"/></svg>${esc(short)}</span>`;
}
const pastDay=(at:number,now:number):string=>dateFormat(undefined,{day:'numeric',month:'short',...(new Date(at).getFullYear()===new Date(now).getFullYear()?{}:{year:'numeric'})}).format(at);
// In the Urgency list a row shows the date that gives it its place, which may be a parent's, or the day a task that needs it first has
// to have it by: an arrow says it is not the task's own, and the tooltip whose it is.
function urgencyChip(t:Task,{factors}:Ordered,now:number):string{
 const d=factors.get(t.id)?.deadline,whose=d?.needed??d?.from;if(!d||!whose)return dueChip(t,now,true);
 const day=d.passed?pastDay(d.at,now):shortWhen(d.at,now),name=whose.title.trim().split('\n')[0]||'Untitled task',words=`${d.passed?'Overdue since':d.needed?'Needed by':'Due'} ${localDisplay(d.at)}, ${d.needed?'for':'from'} ${name}`;
 return `<span class="due-chip due-from${d.passed?' overdue':''}" title="${esc(words)}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 16H9a3 3 0 0 1-3-3V4M2.5 7.5 6 4l3.5 3.5"/></svg>${esc(day)}<span class="visually-hidden">, ${esc(`${d.needed?'for':'from'} ${name}`)}</span></span>`;
}
// importance: the same levels for the flag's panel (task-properties.ts flagPanel), numbers shown whatever the trail's setting, ending in
// the Importance they multiply to; '' where importances are not numbers.
export function breadcrumbPanel(w:Workspace,id:string,panel=false):{navigation:string,reveal:string,importance:string} {
  const path=taskPath(w,id),scope=JSON.stringify([workspaceView,w.id,path.map(t=>t.id)]);
  if(scope!==breadcrumbScope){breadcrumbScope=scope;breadcrumbLimit=4;crumbScoresOpen=false;crumbsAll=false;}
  const hidden=0,visible=path.slice(hidden);
  const excluded=!searchTasks(outlineWorkspace(w),searchQuery,searchFilters,outlineStatus).visible.has(id);
  // The beta names only the tasks above this one, as links; a top-level task has no trail.
  const crumbs=visible.filter(t=>t.id!==id),earlier=hidden?`<li><button id="breadcrumb-earlier" type="button">Show earlier context (${hidden})</button></li>`:'';
  const ranking=strategyFor(w).priorityRanking,numbers=w.priorityPolicy==='decimal-v1'&&(panel||importanceShown()),notes=numbers?crumbNotes(w.tasks,ranking,path):{marks:[],total:''};
  const leaf=path.at(-1)!,always=numbers,multiplied=ranking==='multiplicative';
  const factors=always?priorityFactors(w,leaf.id,sharedNow(),unkeptOwnerTasks()):null,plain=!factors||!factors.rise&&factors.status===1&&factors.urgency===1;
  const leafMark=(always?multiplied?` ×${leaf.priority}`:` · ${leaf.priority}`:multiplied?notes.marks.at(-1)??'':notes.total).trim(),total=(factors&&(multiplied||!plain)?`= ${priorityFigures(factors)}`:always?'':multiplied?notes.total:'').trim();
  const factor=(text:string,tip:string)=>` <span class="crumb-factor" title="${esc(tip)}">${esc(text)}</span>`;
  const extra=factors?(factors.urgency!==1?factor(`× Urgency ${urgencyFigures(factors)}`,urgencyTip(factors)):'')+(factors.rise?` <span class="crumb-total">= ${ownFigures(factors)}</span> <span class="crumb-factor crumb-waits" title="${esc(`From “${factors.rise.from.title}”, ${waitsWords(factors)}`)}">+ ${factors.rise.figure} from <a href="${esc(taskLink(w.id,factors.rise.from.id))}">${esc(factors.rise.from.title.trim()||'Untitled task')}</a></span>`:''):'';
  const scheduled=factors?.rule&&(factors.status!==1||factors.rule.rule.effect==='off')?`<li class="crumb-schedule"><span class="crumb-factor" title="${esc(`Schedule: ${ruleReason(factors.rule.context,factors.rule.rule,true)}`)}">${SCHEDULE_GLYPH}<span class="visually-hidden">Schedule </span>${factors.status===1?'Off':`×${factors.status}`}</span></li>`:'';
  const edit=(t:Task,text:string)=>text?` <button type="button" class="crumb-importance" data-crumb-importance="${esc(t.id)}" aria-label="Edit importance of ${esc(t.title)}, ${esc(text)}" title="Edit importance">${esc(text)}</button>`:'';
  const markOf=(t:Task)=>t===leaf?leafMark:(notes.marks[path.indexOf(t)]??'').trim(),mark=(t:Task)=>edit(t,markOf(t));
  // Beta: the › after a level edits that level's importance too, so one at 1, which shows no number, can be set from the trail. Its
  // glyph is the style sheet's; data-mark is what the phone's open list, which has no ›, shows there instead.
  const edits=always&&crumbs.length>0,next=(t:Task)=>{if(!edits)return '';const words=esc(`Edit importance of ${t.title}, now ${t.priority}`);return `<button type="button" class="crumb-next" data-crumb-importance="${esc(t.id)}"${markOf(t)?'':` data-mark="${multiplied?'×':'· '}${esc(String(t.priority))}"`} aria-label="${words}" title="${words}"></button>`;};
  const name=(t:Task)=>`<span class="crumb-name" title="${esc(t.title)}"${tinted(t.id)}>${esc(t.title)}</span>`,sum='';
  const own=(crumbs.length||always)&&(leafMark||total)?`<li><span class="crumb-own">${name(leaf)}${edit(leaf,leafMark)}${extra}${total?` <span class="crumb-total"${factors?` title="${esc(priorityTip(factors))}"`:''}>${total}</span>`:''}</span></li>`:'';
  if(panel)return{navigation:'',reveal:'',importance:!factors?'':`<ol class="flag-trail crumb-edits">${crumbs.map(t=>`<li><a href="${esc(taskLink(w.id,t.id))}">${name(t)}</a>${mark(t)}${next(t)}</li>`).join('')}<li>${name(leaf)}${edit(leaf,leafMark)} <span class="crumb-total">= ${esc(importanceFigures(factors))}</span></li></ol>`};
  // The phone's closed trail ends with the task's score alone, the button that opens every level's (style.css).
  const score=own?(total||leafMark).replace(/^[=·]\s*/,''):'',scores=score?`<button id="crumb-scores" class="crumb-scores" type="button" aria-expanded="${crumbScoresOpen}" aria-label="${factors?'Priority':'Importance'} ${esc(score)}: ${crumbScoresOpen?'hide':'show'} each level’s importance" title="${crumbScoresOpen?'Hide':'Show'} each level’s importance">${esc(score)}</button>`:'';
  const parent=path.at(-2),review=parent&&lifecycleFlags(core,lifecycleView(w)).get(parent.id)!&Lifecycle.parentReview?parent.id:'';
  return {navigation:(!crumbs.length)&&!own?'<div class="task-navigation" hidden></div>':`<div class="task-navigation${always||notes.total||notes.marks.some(Boolean)?' crumb-maths':''}${edits?' crumb-edits':''}"${scores&&crumbScoresOpen?' data-scores-open':''}${crumbsAll?' data-all':''}><nav aria-label="Task ancestry"><ol>${''}${own&&scheduled}${earlier}${crumbs.map(t=>`<li>${t.id===id?`<span aria-current="page">${name(t)}</span>`:t.id===review?`<a id="review-parent-link" class="review-parent" href="${esc(taskLink(w.id,t.id))}" aria-label="Review parent: ${esc(t.title)}" title="Review parent: ${esc(t.title)}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 6 4 10l4 4M4 10h7a5 5 0 0 1 5 5"/></svg>${name(t)}</a>`:`<a href="${esc(taskLink(w.id,t.id))}">${name(t)}</a>`}${mark(t)}${t===leaf?sum:''}${next(t)}</li>`).join('')}${own}</ol>${scores}</nav></div>`,reveal:`<button id="reveal-task" type="button">${'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 5h9M7.5 10h9M7.5 15h9M3.5 5h.01M3.5 10h.01M3.5 15h.01"/></svg>'}${excluded?'Clear search and show in outline':'Show in outline'}</button>`,importance:''};
}
export const importanceTrail=(w:Workspace,id:string):string=>breadcrumbPanel(w,id,true).importance;
let crumbRoom={scope:'',room:false};
function notesHaveRoom():boolean{
 const at=document.activeElement;
 if(crumbRoom.scope===breadcrumbScope&&at instanceof HTMLElement&&at.matches('textarea,input,[contenteditable]')&&at.closest('.focus'))return crumbRoom.room;
 const focus=document.querySelector<HTMLElement>('.focus'),notes=document.getElementById('notes-panel');let room=false;
 if(focus&&notes&&notesShown()){
  const own=getComputedStyle(notes).overflowY==='auto';
  // In one column with the messages, everything shows, or the notes and all that is above them take no more than the first half.
  room=own?notes.scrollHeight<=notes.clientHeight:focus.scrollHeight<=focus.clientHeight||messagesShown()&&notes.getBoundingClientRect().bottom-focus.getBoundingClientRect().top+focus.scrollTop<=focus.clientHeight/2;
 }
 crumbRoom={scope:breadcrumbScope,room};return room;
}
let crumbWidth=0,crumbTimer=0;
// The edge beside the notes, or the list's, moved: fitted again once it rests.
const crumbWatch=(typeof ResizeObserver==='function')?new ResizeObserver(([e])=>{const w=e!.target.clientWidth;if(w===crumbWidth)return;crumbWidth=w;clearTimeout(crumbTimer);crumbTimer=setTimeout(fitBreadcrumb,120) as unknown as number;}):null;
function fitBreadcrumb():void{
 const nav=document.querySelector<HTMLElement>('.task-navigation'),ol=nav?.querySelector('ol');
 if(!nav||!ol||!nav.getClientRects().length)return;
 crumbWatch?.disconnect();crumbWidth=nav.clientWidth;crumbWatch?.observe(nav);
 ol.querySelector(':scope>.crumb-earlier')?.remove();delete nav.dataset.tight;nav.style.removeProperty('--crumb-max');
 const crumbs=[...ol.children].filter((li):li is HTMLElement=>!li.matches('.crumb-schedule')&&!li.querySelector('.crumb-own'));
 for(const li of crumbs)li.hidden=false;
 if(nav.hasAttribute('data-all')||nav.hasAttribute('data-scores-open')||!crumbs.length)return;
 const lines=[...ol.children].filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return r.top+r.bottom;});
 if(Math.max(...lines)-Math.min(...lines)<=8&&![...ol.querySelectorAll<HTMLElement>('li>*,.crumb-name')].some(e=>e.getClientRects().length&&(e.scrollWidth>e.clientWidth+1||e.getClientRects().length>1)))return;
 if(notesHaveRoom())return;
 const more=document.createElement('li'),button=document.createElement('button'),product=document.createElement('span');
 more.className='crumb-earlier';button.id='breadcrumb-earlier';button.type='button';product.className='crumb-factor';more.append(button);
 button.onclick=()=>{crumbsAll=true;render();};
 const say=(n:number)=>{
  const words=`Show ${n} more level${n===1?'':'s'}`;button.textContent=`…(${n})`;button.setAttribute('aria-label',words);button.title=words;
  const times=crumbs.slice(1,1+n).reduce((all,li)=>all*Number(/^×([\d.]+)$/.exec(li.querySelector('.crumb-importance')?.textContent??'')?.[1]??1),1);
  if(times===1)product.remove();else{product.textContent=`×${times.toLocaleString('en',{useGrouping:false,maximumSignificantDigits:6})}`;button.after(' ',product);}
 };
 // 1: the task's own name, which the title under it says, goes. 2: so does the sum's middle, before any level does.
 let fit={cap:Infinity,hidden:0};
 for(const tight of ['1','2']){
  nav.dataset.tight=tight;if(crumbs.length>2){say(crumbs.length-2);crumbs[0]!.after(more);}
  const gap=parseFloat(getComputedStyle(ol).columnGap)||0,wide=(e:Element)=>e.getBoundingClientRect().width,names=crumbs.map(li=>wide(li.querySelector('.crumb-name')!)),beside=crumbs.map((li,i)=>wide(li)-names[i]!+gap),others=[...ol.children].filter(e=>e!==more&&!crumbs.includes(e as HTMLElement)&&e.getClientRects().length).reduce((all,e)=>all+wide(e)+parseFloat(getComputedStyle(e).marginRight)+gap,0);
  fit=fitNames(names,beside,ol.clientWidth-others-1,more.isConnected?wide(more)+gap:0);
  if(!fit.hidden&&fit.cap>=LEAST_NAME)break;
 }
 if(fit.hidden){say(fit.hidden);for(const li of crumbs.slice(1,1+fit.hidden))li.hidden=true;}else more.remove();
 if(fit.cap<Infinity)nav.style.setProperty('--crumb-max',`${Math.max(24,Math.floor(fit.cap))}px`);
}
// The trail as drawn, before fitBreadcrumb hid anything: what a redraw compares with.
function unfitted(navigation:Element):Node{
 const copy=navigation.cloneNode(true) as Element;copy.removeAttribute('data-tight');copy.removeAttribute('style');
 copy.querySelector('ol>.crumb-earlier')?.remove();for(const li of copy.querySelectorAll<HTMLElement>('ol>li'))li.hidden=false;
 return copy;
}
if(typeof window!=='undefined')for(const [target,type] of [[window,'resize'],[document,'phone-pane']]as const)target.addEventListener(type,e=>{if((e.type==='resize'||paneSwitched(e)))fitBreadcrumb();});
export function refreshBreadcrumb():void {
  const navigation=document.querySelector('.task-navigation');if(!navigation||!selected)return;
  const template=document.createElement('template');template.innerHTML=breadcrumbPanel(local.workspace,selected).navigation;
  if(!unfitted(navigation).isEqualNode(template.content.firstElementChild)){navigation.replaceWith(template.content);bindBreadcrumb();}
}
function revealSelected():void {
  if(!selected)return;showList();setRevealOutline(true);if(outlineOrder()!=='tree')setOutlineOrder('tree');
  // A closed task is not among the open ones: the list shows all.
  const closed=['done','dropped'].includes(local.workspace.tasks.find(t=>t.id===selected)?.state??'');if(closed&&outlineStatus==='not-completed')setOutlineStatus('all');
  // A task outside the focus is under the unfocused twisty, which opens to show it.
  if(!inFocus(selected))showUnfocused();
  const found=searchTasks(outlineWorkspace(local.workspace),searchQuery,searchFilters,outlineStatus);
  if(!found.visible.has(selected))resetSearchView();
  if(!searchTasks(outlineWorkspace(local.workspace),searchQuery,searchFilters,outlineStatus).visible.has(selected))setPeopleFilter(NO_PEOPLE_FILTER);
  refreshSearch();
  const row=treeRows().find(row=>row.dataset.task===selected);
  if(!row)return;row.focus({preventScroll:true});
  const outline=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]')!,behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
  const top=outline.scrollTop+row.getBoundingClientRect().top-outline.getBoundingClientRect().top-outline.clientHeight/3;
  outline.scrollTo({top,behavior});
  const toolbar=document.querySelector<HTMLElement>('.workspace-toolbar')!;
  window.scrollTo({top:Math.max(0,window.scrollY+outline.closest('.outline')!.getBoundingClientRect().top-toolbar.offsetHeight),behavior});
}
const outlineViewport=new OutlineViewport();let outlineScope='',outlineSelection:string|null=null;
// The tree pane's markup without its rows: while this stays the same, a redraw keeps the pane itself (app.ts).
export const outlineShell=(html:string):string=>outlineViewport.shell(html);
export const outlineQuiet=():number=>outlineViewport.quiet();
const outlineViews=new Map<string,OutlineView>();let visibleRows:OutlineRow[]=[],rankedView=false,fixedView=false;
// In a focus with the whole tree open below it, a focused task is listed twice: its copy in the tree takes the row id TREE+id, and
// shownRow is the row last gone to, so the list stays on the copy pressed rather than jumping to the other.
const TREE='tree:';let shownRow:string|undefined;
const rowOf=(id:string):string=>shownRow!==undefined&&visibleRows.some(row=>row.id===shownRow&&row.t.id===id)?shownRow:id;
// What is folded stays as the person left it across the views, a reload and a replaced workspace on this device: it belongs to the workspace, not to what is drawn of it.
const foldKey=(ranked:boolean)=>`taskandeye-fold-v1:${local.workspace.id}${ranked?':ranked':''}`;
function outlineView():OutlineView {
 const ranked=outlineOrder()!=='tree',key=foldKey(ranked);let view=outlineViews.get(key),created=false,unsent=false;
 if(!view){view=new OutlineView();created=true;try{const saved=JSON.parse(localStorage.getItem(key)??'null');view.restore(saved,local.workspace.tasks);unsent=saved?.unsent===true;}catch{/* A fold that cannot be read starts closed. */}outlineViews.set(key,view);}
 if(!ranked)adoptFolds(view,created,unsent);
 return view;
}
// The folds of the workspace itself (folds.ts) are the same on every device: what another device changed is taken up here, and the
// folds this device had before the workspace had any are uploaded. The flat orders share folds of their own, kept on this device only.
let foldedRef:unknown,foldTimer=0;
globalThis.addEventListener?.('pagehide',()=>{if(foldTimer){clearTimeout(foldTimer);saveFolds();}});const foldedSig=new Map<string,string>();
function adoptFolds(view:OutlineView,created:boolean,unsent=false):void{
 
 const w=local.workspace;if(foldTimer||!created&&foldedRef===w.folds)return;
 // A fold made just before the page went was kept here but not yet in the workspace: it is sent, not replaced by the workspace's.
 if(unsent){foldTimer=window.setTimeout(saveFolds,0);return;}
 foldedRef=w.folds;const sig=JSON.stringify(w.folds??null);if(!created&&foldedSig.get(w.id)===sig)return;
 foldedSig.set(w.id,sig);
 if(w.folds!==undefined){view.restore(foldState(w),w.tasks);keepFold(false);}
 else if(created){const saved=view.snapshot();if(saved.open.length||saved.shut.length)foldTimer=window.setTimeout(saveFolds,0);}
}
// A fold is an ordinary edit, saved and synced as one; a run of clicks makes one.
function saveFolds():void{
 foldTimer=0;const view=outlineViews.get(foldKey(false));if(!view)return;const state=view.snapshot();
 void commit(current=>writeFolds(current.workspace,state,Date.now())?{...current,dirty:true}:null,false,{view:workspaceView}).then(()=>{foldedRef=local.workspace.folds;foldedSig.set(local.workspace.id,JSON.stringify(local.workspace.folds??null));if(!foldTimer)keepFold(false);}).catch(e=>{console.error(e);});
}
function keepFold(upload=true):void{
 const ranked=outlineOrder()!=='tree';upload&&=true;
 try{localStorage.setItem(foldKey(ranked),JSON.stringify({...outlineViews.get(foldKey(ranked))?.snapshot(),...upload&&!ranked?{unsent:true}:{}}));}catch{/* Storage full or refused: the fold lasts this visit. */}
 if(upload&&!ranked){clearTimeout(foldTimer);foldTimer=window.setTimeout(saveFolds,400);}
}
type PickerKind='parent'|'prerequisite'|'merge';
type PickerState={scope:string;query:string;window:TaskPage};
const pickerStates=new Map<PickerKind,PickerState>();
function pickerState(kind:PickerKind):PickerState {
  const scope=JSON.stringify([workspaceView,local.workspace.id,kind,selected]);let state=pickerStates.get(kind);
  if(!state||state.scope!==scope){state={scope,query:'',window:new TaskPage()};pickerStates.set(kind,state);}return state;
}
function pageControls(kind:string,page:Page<unknown>,show=true):string {
  if(!show)return '';
  const labels:Record<string,string>={outline:'Task outline',parent:'Parent choices',prerequisite:'Tasks that could block this one'},label=labels[kind];
  return `<div class="task-pages" aria-label="${label} pages"><span role="status">${page.total?`${page.start+1}–${page.end} of ${page.total} tasks`:'No matching tasks'}</span>${page.pages>1?`<button type="button" data-task-page="${kind}" data-page="${page.page-1}" aria-label="${label}: previous page" ${page.page===0?'disabled':''}>Previous</button><button type="button" data-task-page="${kind}" data-page="${page.page+1}" aria-label="${label}: next page" ${page.page+1===page.pages?'disabled':''}>Next</button>`:''}</div>`;
}
// Beta Set by, Assigned to and Available then keep the tasks they allow, with their ancestors as context (outline-filters.ts).
function searchTasks(w:Workspace,query:string,options:SearchOptions,status:OutlineStatus):ReturnType<typeof searchAll> {
 const found=viewTasks(w,query,options,status),people=filtering(peopleFilter)&&outlineMode()!=='review'?narrowPeople(w.tasks,found,peopleFilter,peopleOf,peopleFilter.unavailable?.length?unavailableWaits():undefined):found;
 return searchWithin&&searchNeedle(query)&&w.tasks.some(t=>t.id===searchWithin)?withinSubtree(w,people,searchWithin):people;
}
// The chip in front of the query while a search is narrowed to one task's subtree; Backspace in an empty field or ✕ widens it.
export function withinChip():string {
 const t=searchWithin&&local.workspace.tasks.find(t=>t.id===searchWithin);
 return t?`<span id="search-within" class="search-within"><span class="search-within-title" title="${esc(t.title)}">In: ${esc(t.title)}</span><button type="button" id="clear-search-within" aria-label="Search all tasks, not only in ${esc(t.title)}" title="Search all tasks"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8m0-8-8 8"/></svg></button></span>`:'';
}
export function searchPlaceholder():string {
 const t=searchWithin&&local.workspace.tasks.find(t=>t.id===searchWithin);if(!t)return 'Search your tasks';
 const title=t.title||'Untitled task';return `Search within ${title.length>40?title.slice(0,39)+'…':title}`;
}
// Completed today keeps the Completed matches finished in its time window (since local midnight unless another is chosen),
// with their ancestors as context.
function viewTasks(w:Workspace,query:string,options:SearchOptions,status:OutlineStatus):ReturnType<typeof searchAll> {
 const found=searchAll(w,query,options,status,searchNeedle(query)?searchReplies():[]);if(outlineMode()!=='completed-today')return found;
 const byId=new Map(w.tasks.map(t=>[t.id,t])),doneAt=new Map<string,number>(),[from,to]=completedRange(completedWindow,sharedNow());
 for(const op of w.taskOperations??[])for(const c of op.changes)if(c.after==='done')doneAt.set(c.taskId,op.at);
 const matches=new Set([...found.matches].filter(id=>{const t=byId.get(id)!,at=t.completedAt?Date.parse(t.completedAt):doneAt.get(id);return at!==undefined&&at>=from&&at<=to;})),visible=new Set<string>();
 for(const id of matches){let t=byId.get(id);while(t&&!visible.has(t.id)){visible.add(t.id);t=t.parent?byId.get(t.parent):undefined;}}
 return {matches,visible,messageHits:new Map([...found.messageHits].filter(([id])=>matches.has(id)))};
}
// Beta twisties: done and counted descendants of every task; abandoned tasks are not counted.
function branchProgress(tasks:readonly Task[]):Map<string,[number,number]> {
 const children=new Map<string|null,Task[]>(),progress=new Map<string,[number,number]>(),ordered:Task[]=[];
 for(const t of tasks){const group=children.get(t.parent)??[];group.push(t);children.set(t.parent,group);}
 const stack=[...(children.get(null)??[])];while(stack.length){const t=stack.pop()!;ordered.push(t);for(const child of children.get(t.id)??[])stack.push(child);}
 for(let i=ordered.length-1;i>=0;i--){
  const t=ordered[i];if(t.parent===null)continue;
  const [done,total]=progress.get(t.id)??[0,0],own=t.state==='dropped'?[0,0]:[+(t.state==='done'),1],parent=progress.get(t.parent)??[0,0];
  progress.set(t.parent,[parent[0]+done+own[0],parent[1]+total+own[1]]);
 }
 return progress;
}
// How far a task with steps is: its circle fills as they are done.
const pie=([done,total]:[number,number]):string=>`<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="3.75" pathLength="100" stroke-width="7.5" stroke-dasharray="${total?Math.round(done/total*100):0} 100"/></svg>`;
function twisty(t:Task,expanded:boolean,[done,total]:[number,number]):string {
 return `<button type="button" class="branch-toggle" data-branch="${esc(t.id)}" aria-expanded="${expanded}" aria-label="${expanded?'Collapse':'Expand'} ${esc(t.title||'Untitled task')}" title="${done} of ${total} done"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 5l5 5-5 5"/></svg></button>`;
}
function outlineWorkspace(w:Workspace):Workspace {
 const drafts=taskEditorOutlineValues();return {...w,tasks:w.tasks.map(t=>{const d=drafts.get(t.id);return d?{...t,...d}:t})};
}
// Beta rows mark a draft, an archived or an abandoned task with a glyph that names it on hover.
const ROW_GLYPHS={draft:['Draft, not saved','<path d="M4.5 15.5l1-3.8 7.8-7.8 2.8 2.8-7.8 7.8zM11.8 5.4l2.8 2.8"/>'],archived:['Archived','<path d="M3.5 4.5h13v3h-13zM4.5 7.5v8h11v-8M8 10.5h4"/>'],dropped:['Abandoned','<circle cx="10" cy="10" r="6"/><path d="M5.8 14.2l8.4-8.4"/>']} as const;
export const rowGlyph=(kind:keyof typeof ROW_GLYPHS)=>`<svg class="row-glyph" viewBox="0 0 20 20" role="img" aria-label="${ROW_GLYPHS[kind][0]}"><title>${ROW_GLYPHS[kind][0]}</title>${ROW_GLYPHS[kind][1]}</svg>`;
// The Abandoned mark is a button (abandoned-menu.ts): pressed, it offers Reopen. In a row it sits inside the row's own button, so it is a span.
const abandonedMark=(id:string)=>`<span class="row-reopen" data-reopen-menu="${esc(id)}" role="button" tabindex="0" aria-haspopup="menu" aria-expanded="false" aria-label="Abandoned, press to reopen" title="Abandoned. Press to reopen it.">${rowGlyph('dropped')}</span>`;
// Beta: an open task that repeats carries the repeat glyph, its rule in the tooltip.
function repeatGlyph(t:Task):string{
 if(!t.repeat||t.state!=='open'&&t.state!=='blocked')return '';const label=esc(`Repeats: ${ruleText(t.repeat.rule)}`);
 return `<svg class="row-glyph row-repeat" viewBox="0 0 20 20" role="img" aria-label="${label}"><title>${label}</title><path d="M4 9V8a3 3 0 0 1 3-3h9M13.5 2.5 16 5l-2.5 2.5M16 11v1a3 3 0 0 1-3 3H4M6.5 17.5 4 15l2.5-2.5"/></svg>`;
}
function answerGlyph(t:Task):string{
 const who=unreadAnswer(t.id);if(!who)return '';const label=esc(`Answer waiting from ${who}`);
 return `<svg class="row-glyph row-answer" viewBox="0 0 20 20" role="img" aria-label="${label}" data-answer-waiting="${esc(t.id)}"><title>${label}</title><path d="M3 3.5h14v10H10l-4.5 3.5v-3.5H3z"/><circle cx="10" cy="8.5" r="2"/></svg>`;
}
// Beta: a task found by its notes alone says so with the notes glyph, the matching words in its tooltip.
function notesGlyph(t:Task):string{
 const needle=searchNeedle(searchQuery);if(!needle||searchFold(t.title).includes(needle)||!searchPolicy(searchFilters)('context'))return '';
 const match=occurrenceMatches([{kind:'context',id:t.id,text:t.context}],searchQuery)[0];if(!match)return '';
 const e=occurrenceExcerpt(match),label=esc(`Notes: ${e.before}${e.match}${e.after}`);
 return `<svg class="row-glyph notes-hit" viewBox="0 0 20 20" role="img" aria-label="${label}"><title>${label}</title><path d="M4 5.5h12M4 10h12M4 14.5h7"/></svg>`;
}
// A flat order (priority-orders.ts): open tasks, the first of it first; by Importance a task lists once its open ancestors are expanded here; by Priority or Urgency, or while searching, every one lists, with no twisties.
function rankedRows(tasks:readonly Task[],order:readonly string[],shown:(t:Task)=>boolean,isOpen?:(id:string)=>boolean):OutlineRow[]{
 const byId=new Map(tasks.map(t=>[t.id,t])),listed=new Set(tasks.filter(t=>shown(t)&&(t.state==='open'||t.state==='blocked')).map(t=>t.id)),above=new Set<string>();
 if(isOpen)for(const id of listed)for(let p=byId.get(id)!.parent;p&&!above.has(p);p=byId.get(p)?.parent??null)above.add(p);
 const hidden=(t:Task)=>{for(let p=t.parent;p;p=byId.get(p)?.parent??null)if(listed.has(p)&&!isOpen!(p))return true;return false;};
 return order.map(id=>byId.get(id)!).filter(t=>listed.has(t.id)&&!(isOpen&&hidden(t))).map(t=>({id:t.id,t,depth:0,hasChildren:above.has(t.id),expanded:!!isOpen&&isOpen(t.id),unfinished:false}));
}
// The flat order, worked out again only when the workspace, the minute or the order changes.
let flatMemo:{w:Workspace;minute:number;by:FlatOrder;unkept:string;value:Ordered}|null=null;
function flatOrder(w:Workspace,by:FlatOrder,blocked:ReadonlyMap<string,BlockedBy>|null):Ordered{
 if(blocked)return orderedBy(w,by,t=>blocked.has(t.id),sharedNow(),unkeptOwnerTasks());
 const minute=Math.floor(sharedNow()/60000),unkept=unkeptOwnerTasks(),key=[...unkept].join();
 if(flatMemo?.w===w&&flatMemo.minute===minute&&flatMemo.by===by&&flatMemo.unkept===key)return flatMemo.value;
 const value=orderedBy(w,by,t=>t.state==='open'||t.state==='blocked',sharedNow(),unkept);flatMemo={w,minute,by,unkept:key,value};return value;
}
// The Priority or the Urgency a row is placed by, its factors in the tooltip.
function scoreMark(by:Order,{factors}:Ordered,id:string):string{
 const f=factors.get(id);if(!f)return '';
 return by==='urgency'?`<span class="task-row-priority" title="${esc(urgencyTip(f))}">${orderGlyph('urgency')}<span class="visually-hidden">Urgency </span>${esc(urgencyFigures(f))}</span>`:`<span class="task-row-priority" title="${esc(priorityTip(f))}">${orderGlyph('priority')}<span class="visually-hidden">Priority </span>${esc(priorityFigures(f))}</span>`;
}
// The sum behind the row's Priority, under its title, where the list's menu shows sums.
const rowSum=(by:Order,{factors}:Ordered,id:string):string=>{const f=by==='priority'&&prioritySums?factors.get(id):undefined;return f?`<span class="row-sum" title="${esc(priorityTip(f))}">${esc(sumText(f))}</span>`:'';};
// Why a task is blocked, under its row in the Blocked view, each task it needs first a link.
function blockedLine(w:Workspace,t:Task,why:BlockedBy):string{
 return `<p class="row-blocked">${why.map(b=>b.kind==='needs'?`Blocked by task${b.tasks.length>1?'s':''}: ${b.tasks.slice(0,2).map(n=>`<a href="${esc(taskLink(w.id,n.id))}">${esc(n.title.trim()||'Untitled task')}</a>`).join(', ')}${b.tasks.length>2?` and ${b.tasks.length-2} more`:''}`:esc(blockerWords(w,t,b))).join(' · ')}</p>`;
}
export function outline(w: Workspace,shown?:ReturnType<typeof searchTasks>): string {
  if(outlineMode()==='review'){visibleRows=[];return reviewList(w);}
  const archived=lifecycleFlags(core,lifecycleView(w)),path=new Set(selected?taskPath(w,selected).map(t=>t.id):[]);
  const display=outlineWorkspace(w);
  const found=shown??searchTasks(display,searchQuery,searchFilters,outlineStatus),view=outlineView(),active=treeView()?namingDraft():null;
  const included=new Set(w.tasks.filter(t=>found.visible.has(t.id)&&(!(archived.get(t.id)!&Lifecycle.inArchive)||showArchivedBranches||!!searchNeedle(searchQuery)||path.has(t.id))).map(t=>t.id));
  if(active){
    const {birth,draft}=active,anchor=birth.to.kind==='parent'?birth.to.parent:birth.to.sibling;
    for(const id of new Set([anchor,draft.parent]))if(id&&w.tasks.some(t=>t.id===id)){
      for(const t of taskPath(w,id))included.add(t.id);
      view.reveal(w.tasks,id);if(id===draft.parent)view.toggle(id,true);
    }
  }
  if(revealOutline&&selected)view.reveal(w.tasks,selected);
  // A flat order shows on each row the value it goes by. Only Importance can be changed by moving a row (rank-bookends.ts).
  const by=w.priorityPolicy==='decimal-v1'?outlineOrder():'tree',held=blockedNow(!shown),blocked=by==='blocked'?held:null,flat=by==='tree'?null:flatOrder(w,by,blocked);
  rankedView=by==='importance';fixedView=!!flat&&!rankedView;
  const texts=rankedView?rankingTexts(display.tasks,strategyFor(w).priorityRanking):[],ranks=rankedView?new Map(display.tasks.map((t,i)=>[t.id,texts[i]])):undefined;
  const focusing=(focusLimited())&&!searchNeedle(searchQuery),force=!!searchNeedle(searchQuery)||outlineStatus!=='all'||filtering(peopleFilter);
  let rows:OutlineRow[],unfocused=0,lastFocused:string|undefined,lastMine:string|undefined,others:Task[]=[],marked=new Set<string>();
  if(!focusing)rows=flat?rankedRows(display.tasks,flat.ids,t=>included.has(t.id)&&found.matches.has(t.id),searchNeedle(searchQuery)||fixedView?undefined:id=>view.isOpen(id)):view.project(display.tasks,included,force);
  else{
   const listed=(t:Task)=>included.has(t.id)&&found.matches.has(t.id)&&(!blocked||blocked.has(t.id)),byId=new Map(display.tasks.map(t=>[t.id,t]));
   const away=othersInFocus(display.tasks.filter(t=>inFocus(t.id)));if(revealOutline&&selected&&away.has(selected))showOthers();
   others=display.tasks.filter(t=>away.has(t.id)&&listed(t));
   const part=(theirs:boolean)=>flat?rankedRows(display.tasks,flat.ids,t=>listed(t)&&inFocus(t.id)&&away.has(t.id)===theirs):view.project(needsFirst(display.tasks.filter(t=>inFocus(t.id)&&away.has(t.id)===theirs).map(t=>t.parent!==null&&(!inFocus(t.parent)||away.has(t.parent)!==theirs)?{...t,parent:null}:t)),included,force).map(row=>({...row,t:byId.get(row.id)!}));
   const mine=part(false),theirs=others.length&&othersShown()?part(true):[];
   lastMine=mine.at(-1)?.id;lastFocused=theirs.at(-1)?.id??lastMine;
   unfocused=display.tasks.filter(t=>listed(t)&&!inFocus(t.id)&&(!flat||t.state==='open'||t.state==='blocked')).length;
   const tree=(unfocused&&unfocusedShown()?flat?rankedRows(display.tasks,flat.ids,listed,fixedView?undefined:id=>view.isOpen(id)):view.project(display.tasks,included,force):[]).map(row=>inFocus(row.id)?{...row,id:TREE+row.id}:row);
   marked=new Set(tree.filter(row=>row.id!==row.t.id).map(row=>row.id));rows=[...mine,...theirs,...tree];
  }
  visibleRows=[...rows];
  const marks=ranks&&!(focusing&&!rows.some(row=>ranks.get(row.t.id)==='1'))?bookendMarks(rows.map(row=>row.id),rows.map(row=>ranks.get(row.t.id)!)):undefined;
  keepShown(rows.map(row=>row.t.id));
  if(active){
    const {birth,draft}=active,parent=rows.find(row=>row.id===draft.parent),to=birth.to,anchor=to.kind==='parent'?parent:rows.find(row=>row.id===to.sibling);
    let index=anchor?rows.indexOf(anchor):rows.length;
    // A first child whose siblings are hidden (its parent is closed) shows directly below the parent.
    if(!anchor&&to.kind==='before'&&parent)index=rows.indexOf(parent)+1;
    if(anchor&&(to.kind==='parent'||to.kind==='after')){
      index++;while(index<rows.length&&rows[index].depth>anchor.depth)index++;
    }
    // This row uses the capture's reserved identity only in the viewport, never in the workspace.
    const source=anchor?.t??display.tasks[0]??(newTask('',null,w));
    if(source)rows.splice(index,0,{id:draft.taskId,t:{...source,id:draft.taskId,title:draft.title},depth:parent?parent.depth+1:0,hasChildren:false,expanded:false,unfinished:false});
  }
  const scope=JSON.stringify([workspaceView,w.id,searchNeedle(searchQuery),searchFilters.scope,searchFilters.author,outlineMode(),peopleFilter]),changed=scope!==outlineScope;
  let reveal=revealOutline||selected!==outlineSelection?selected??undefined:undefined;outlineScope=scope;outlineSelection=selected;
  if(changed&&selected&&found.matches.has(selected))reveal=selected;
  else if(changed&&(searchNeedle(searchQuery)||outlineStatus!=='all'||filtering(peopleFilter)))reveal=rows.find(row=>found.matches.has(row.id))?.id;
  reveal=seekNaming()??(reveal&&rowOf(reveal));
  setRevealOutline(false);
  const now=sharedNow(),progress=branchProgress(display.tasks),picking=bulkPicking(),here=hereNames();
  const rowBody=({id,t,depth,hasChildren,expanded,unfinished}:OutlineRow)=>{if((id===active?.draft.taskId||isNaming(id)))return namingRow(id,depth);if(id===active?.draft.taskId)return `<div class="outline-row selected" data-outline-provisional="${esc(id)}"><svg class="outline-indent" width="${depth*18}" height="1" aria-hidden="true"></svg><span class="branch-space" aria-hidden="true"></span><span class="row-completion" aria-hidden="true">＋</span><button type="button" class="task-row selected" data-outline-draft="${esc(id)}" aria-pressed="true"><span class="task-row-copy"><span class="task-row-title">${esc(active.draft.title||'Untitled task')}</span><span class="task-row-meta">Draft · Not saved</span></span></button></div>`;const hit=found.messageHits.get(t.id),why=held?.get(t.id),due=by==='urgency'&&flat?urgencyChip(t,flat,now):dueChip(t,now,true),flag=false,rank=ranks?.get(t.id),score=flat&&scoreMark(by,flat,t.id),added='',bulk=bulkSelected(t.id),needs=t.state==='done'||t.state==='dropped'?[]:ownNeeds(t,w),need=here&&!doableHere(needs,here)?`<span class="task-row-need${needs.some(n=>n.startsWith('device:')&&unlinkedTie(w,n.slice(7)))?' unlinked':''}" title="${esc(`Needs ${needText(needs,w)}`)}"${rowEdit('device',`Needs ${needText(needs,w)}, edit device`)}>${esc(needs.map(n=>needLabel(w,n)).join(' or '))}</span>`:'';return `<div data-outline-task="${esc(t.id)}" class="outline-row ${(selected===t.id)?'selected':''}${bulk?' bulk-selected':''}${marked.has(id)?' in-focus':''}"${rank==='1'?' data-rank-one':''}${hasChildren?' data-parent':''}${why?' data-blocked':''}><svg class="outline-indent" width="${depth*18}" height="1" aria-hidden="true"></svg>${hasChildren&&progress?twisty(t,expanded,progress.get(t.id)??[0,0]):hasChildren?`<button type="button" class="branch-toggle ${unfinished?'unfinished':''}" data-branch="${esc(t.id)}" aria-expanded="${expanded}" aria-label="${expanded?'Collapse':'Expand'} ${esc(t.title||'Untitled task')}"><span aria-hidden="true">${expanded?(unfinished?'▽':'▼'):(unfinished?'▷':'▶')}</span></button>`:'<span class="branch-space" aria-hidden="true"></span>'}${picking?`<span class="bulk-check" aria-hidden="true">${bulk?'<svg viewBox="0 0 20 20"><path d="M5 10.5l3.5 3.5 6.5-7.5"/></svg>':''}</span>`:`<button type="button" class="row-completion" data-row-complete="${esc(t.id)}" aria-label="${t.state==='done'?'Reopen':'Complete'} task: ${esc(t.title||'Untitled task')}" aria-pressed="${t.state==='done'}" ${completionIntent?'disabled':''}><span class="state-dot ${t.state}" aria-hidden="true">${t.state==='done'?'✓':(t.state==='blocked')?'⊘':(t.state==='open')&&progress?.has(t.id)?pie(progress.get(t.id)!):''}</span></button>`}${why?blockerButton(w,t,why):''}<button class="task-row ${!found.matches.has(t.id)?'ancestor-context':''} ${(selected===t.id)?'selected':''}" data-task="${esc(t.id)}" aria-pressed="${!active&&selected===t.id}" ${rank?'aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" ':''}${hasChildren?`aria-expanded="${expanded}"`:''} title="${esc(t.title||'Untitled task')}"><span class="task-row-copy">${bulk?'<span class="visually-hidden">Selected: </span>':''}<span class="task-row-title"${tinted(t.id)}>${esc(t.title||'Untitled task')}${''}</span>${(flag||rank||score||due||need||added)?`<span class="task-row-meta">${flag?`<span class="task-row-priority"><span aria-hidden="true">⚑</span> ${esc(priorityLabel(t.priority))}</span>`:''}${rank?`<span class="task-row-priority" title="Ranks at ${esc(rank)}"${rowEdit('priority',`Ranks at ${rank}, edit importance`)}>${orderGlyph('importance')}${esc(rank)}</span>`:''}${score||''}${due}${need}${added}${''}</span>`:''}${flat?rowSum(by,flat,t.id):''}</span>${`${answerGlyph(t)}${workingAvatar(t,true)||awaitingGlyph(t.id)}${notesGlyph(t)}${repeatGlyph(t)}${t.archivedAt!==undefined?rowGlyph('archived'):''}${t.state==='dropped'?abandonedMark(t.id):''}`}</button></div>${hit?`<div class="search-message-hit"><a href="${esc(taskLink(w.id,t.id,hit.reply?undefined:hit.id))}" data-message-hit="${esc(hit.id)}">Message: ${esc(hit.excerpt)}</a></div>`:''}${blocked?.has(t.id)?blockedLine(w,t,blocked.get(t.id)!):''}`;};
  // Importance: the priority-1 bookends ride inside the row beside them, so the windowed list keeps one item per task.
  // The With others and unfocused twisties ride in the last row's item before them, as the bookends do, so the windowed list keeps one item per task.
  const toUnfocused=focusing?unfocusedTwisty(unfocused):'',toOthers=focusing?othersTwisty(others):'';
  const rowHTML=(row:OutlineRow)=>{const mark=marks?.get(row.id),body=rowBody(row)+(row.id===lastMine?toOthers:'')+(row.id===lastFocused?toUnfocused:'');return mark?(mark.before?bookendHTML(mark.before):'')+body+(mark.after?bookendHTML(mark.after):''):body;};
  const html=(focusing&&!lastMine?toOthers:'')+(focusing&&!lastFocused?toUnfocused:'')+outlineViewport.html(rows,JSON.stringify([workspaceView,w.id]),rowHTML,reveal,scope)+(focusFoot(w));
  // Beta: an empty outline says nothing, except a faint tick when every task is done, or what a filter left out.
  if((!rows.length)&&peopleFiltering())return html+peopleEmpty();
  if(blocked&&!rows.length&&!searchQuery.trim())return html+'<p class="outline-none">Nothing is blocked.</p>';
  return html+(rows.length||searchQuery.trim()||outlineStatus!=='not-completed'||!w.tasks.some(t=>t.state==='done')?'':'<p class="outline-done" role="img" aria-label="All done" title="All done">✓</p>');
  
}
function pickerData(kind:PickerKind) {
  const state=pickerState(kind),t=task(),all=kind==='merge'?(t?mergeTargets(local.workspace,t.id):[]):kind==='parent'?(t?parentChoices(core,local.workspace,t.id).map(i=>local.workspace.tasks[i]):[]):local.workspace.tasks.filter(x=>kind!=='prerequisite'||x.id!==t?.id);
  const value=kind==='parent'?(t?.parent??''):'',needle=searchNeedle(state.query),matches=needle?all.filter(t=>searchFold(t.title).includes(needle)):all;
  const page=state.window.show(matches,JSON.stringify([state.scope,needle]),kind==='prerequisite'?null:value||null),current=all.find(t=>t.id===value);
  const options=kind==='prerequisite'?'':`<option value="" ${!value?'selected':''}>${kind==='parent'?'No parent (top level)':'Workspace root'}</option>${current&&!page.items.some(t=>t.id===current.id)?`<option value="${esc(current.id)}" selected>Current: ${esc(current.title)}</option>`:''}${page.items.map(t=>option(t.id,t.title,t.id===value)).join('')}`;
  // Beta Move to: a list to press, the current place marked, in place of a dropdown.
  const rows=kind==='merge'?page.items.map(x=>`<button type="button" data-merge-into="${esc(x.id)}">${esc(x.title||'Untitled task')}</button>`).join('')||'<p class="muted">No open task matches.</p>':(kind!=='parent')?'':[{id:'',title:'Top level'},...(current&&!page.items.some(t=>t.id===current.id)?[current]:[]),...page.items].map(x=>`<button type="button" data-parent-choice="${esc(x.id)}" aria-pressed="${x.id===value}">${esc(x.title||'Untitled task')}</button>`).join('');
  const checks=kind!=='prerequisite'?'':page.items.map(x=>`<label class="prerequisite-row"><input type="checkbox" data-prerequisite="${esc(x.id)}" ${t?.dependencies.includes(x.id)?'checked':''}><span>${esc(x.title)}${x.state==='done'||x.state==='dropped'?` <small><span aria-hidden="true">${x.state==='done'?'✓':'⊘'}</span><span class="visually-hidden">${x.state==='done'?'Done':'Abandoned'}</span></small>`:''}</span></label>`).join('')||'<p>No matching tasks.</p>';
  return {state,all,page,options,rows,checks,controls:pageControls(kind,page,all.length>PAGE_SIZE||!!needle)};
}
const SEARCH='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4"/></svg>';
function pickerFilter(kind:PickerKind,data:ReturnType<typeof pickerData>):string {
  // Beta: a search field with a magnifier and a placeholder, and no label.
  return `<div class="picker-search">${SEARCH}<input id="${kind}-filter" data-picker-filter="${kind}" type="search" value="${esc(data.state.query)}" placeholder="Search" aria-label="${kind==='prerequisite'?'Find a task that blocks this one':kind==='merge'?'Find a task':'Find a parent'}" autocomplete="off"></div>`;
  
}
export function parentPicker(kind:'parent'|'merge'):string {
  const data=pickerData(kind);return `<div class="task-picker" data-picker="${kind}">${pickerFilter(kind,data)}<div class="parent-list" role="group" aria-label="${kind==='merge'?'Merge into':'Move to'}">${data.rows}</div><div data-pager-for="${kind}">${data.controls}</div></div>`;
  
}
function prerequisitesOf(t:Task):{open:Task[];done:Task[]} {
  const w=local.workspace,byId=new Map(w.tasks.map(x=>[x.id,x])),open=openBlockers(w,t,byId),ids=new Set(open.map(b=>b.id));
  const ranked=w.priorityPolicy==='decimal-v1'&&open.length>1?orderedBy(w,'priority',x=>ids.has(x.id),sharedNow(),unkeptOwnerTasks()).ids.map(id=>byId.get(id)!):open;
  return{open:needsFirst(ranked.map(b=>({...b,parent:null}))),done:[...new Set(t.dependencies)].flatMap(id=>{const b=byId.get(id);return b&&!ids.has(id)?[b]:[];})};
}
// word: a task's only blocker says what it is, shorter on a phone (task-details.css); of two, the names have the room and the words are read out.
const needItem=(b:Task,word:'shown'|'read'|''=''):string=>{
  const title=b.title.trim()||'Untitled task',ended=b.state==='done'?['✓','Done']:b.state==='dropped'?['⊘','Abandoned']:null;
  return `<li${ended?' data-ended=""':''} title="${word?'Blocked by task: ':''}${esc(title)}${ended?` · ${ended[1]}`:''}">${NEED_GLYPHS.needs}${word==='shown'?'<span class="blocked-word">Blocked by<span> task</span>:</span>':''}<a href="${esc(taskLink(local.workspace.id,b.id))}"${word==='read'?` aria-label="Blocked by task: ${esc(title)}"`:''}>${esc(title)}</a>${ended?`<small><span aria-hidden="true">${ended[0]}</span><span class="visually-hidden">${ended[1]}</span></small>`:''}<button type="button" data-remove-prerequisite="${esc(b.id)}" aria-label="Stop ${esc(title)} blocking this task" title="Remove"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8"/></svg></button></li>`;
};
const needList=(t:Task,items:readonly Task[],chips=false):string=>items.length?`<ul class="needs-first" data-dependency-workspace="${esc(local.workspace.id)}" data-dependency-task="${esc(t.id)}">${items.map(b=>needItem(b,!chips?'':items.length===1?'shown':'read')).join('')}</ul>`:'';
const NEEDS_SHOWN=2;
export function prerequisiteChips(t:Task):{chips:string;more?:{label:string;name:string}} {
  const{open,done}=prerequisitesOf(t),more=open.length-NEEDS_SHOWN,chips=needList(t,open.slice(0,NEEDS_SHOWN),true);
  return more>0?{chips,more:{label:`+${more+done.length}`,name:`${more} more blocking this${done.length?`, ${done.length} done`:''}`}}:{chips};
}
// Beta: the Needs first popover: every one the task has, then the search and tick list that adds more.
export function prerequisitesPopoverBody(t:Task):string {
  const w=local.workspace,data=pickerData('prerequisite'),{open,done}=prerequisitesOf(t);
  return `${needList(t,[...open,...done])}<div class="prerequisites-picker" data-picker="prerequisite" data-dependency-workspace="${esc(w.id)}" data-dependency-task="${esc(t.id)}">${pickerFilter('prerequisite',data)}<div class="prerequisite-list">${data.checks}</div><div data-pager-for="prerequisite">${data.controls}</div></div>`;
}
export function refreshPicker(kind:PickerKind):void {
  const group=document.querySelector<HTMLElement>(`[data-picker="${kind}"]`);if(!group)return;const data=pickerData(kind);
  if(kind==='prerequisite'){group.querySelector('.prerequisite-list')!.innerHTML=data.checks;bindPrerequisites();}
  else group.querySelector('.parent-list')!.innerHTML=data.rows;
  group.querySelector(`[data-pager-for="${kind}"]`)!.innerHTML=data.controls;bindPages(group);
}
function bindPages(root:ParentNode=document):void {
  root.querySelectorAll<HTMLButtonElement>('[data-task-page]').forEach(button=>button.onclick=()=>{
    const kind=button.dataset.taskPage!,page=Number(button.dataset.page);const picker=kind as PickerKind;pickerState(picker).window.page=page;refreshPicker(picker);
  });
}
export function bindPickers():void {
  document.querySelectorAll<HTMLInputElement>('[data-picker-filter]').forEach(input=>{
    const kind=input.dataset.pickerFilter as PickerKind,state=pickerState(kind);
    input.oninput=()=>{if(state!==pickerState(kind))return;state.query=input.value;refreshPicker(kind);};
  });
  bindPages();
}
let searchMatches:SearchOccurrence[]=[];
let searchExcerpts:ReturnType<typeof occurrenceExcerpts>=[],searchLiteral='';
let searchSegmenter=Intl.Segmenter;
const occurrenceLabels={title:'Title',action:'Next step',context:'Notes',message:'Message',tag:'Tag',promisedTo:'Promised to',originSource:'Origin source',hardDeadline:'Hard deadline',softTarget:'Target',nextReviewAt:'Review date',estimateDuration:'Estimate duration'};
export function occurrencePanel():string {
  setOccurrenceActive(null);
  if(!selected||!searchNeedle(searchQuery)){resetOccurrences();searchMatches=[];return '';}
  const draft=taskEditDisplay.get(JSON.stringify([workspaceView,local.workspace.id,selected])),display=draft?{...local.workspace,tasks:local.workspace.tasks.map(t=>t.id===selected?{...t,...draft}:t)}:local.workspace;
  const sources=occurrenceSources(display,selected,searchFilters,searchReplies()),scope=JSON.stringify([workspaceView,local.workspace.id,selected,searchQuery.trim(),searchFilters.scope,searchFilters.author]);
  const scopeChanged=scope!==occurrenceScope,changed=scopeChanged||!sameSources(sources,occurrenceInput);
  if(scopeChanged)setOccurrenceIndex(0);
  if(changed||searchLiteral!==searchQuery.trim()||searchSegmenter!==Intl.Segmenter){
    const updated=occurrenceMatches(sources,searchQuery);
    if(changed&&!scopeChanged)setOccurrenceIndex(reconcileOccurrenceIndex(searchMatches,updated,occurrenceIndex));
    searchMatches=updated;searchExcerpts=occurrenceExcerpts(searchMatches);searchLiteral=searchQuery.trim();searchSegmenter=Intl.Segmenter;
  }
  setOccurrenceScope(scope);setOccurrenceInput(sources);
  if(occurrenceIndex>=searchMatches.length)setOccurrenceIndex(0);
  const active=searchMatches[occurrenceIndex]??null;setOccurrenceActive(active);
  if(!active)return '';
  const label=occurrenceLabels[active.source.kind];
  // Beta: a lone match needs no stepping, and the title, next action and notes are already on the card.
  if(searchMatches.length===1)return '';
  return `<div class="tool-actions"><span role="status">${''}${occurrenceIndex+1} of ${searchMatches.length}</span><button id="occurrence-previous" aria-label="Previous match" ${occurrenceIndex===0?'disabled':''}>↑</button><button id="occurrence-next" aria-label="Next match" ${occurrenceIndex+1>=searchMatches.length?'disabled':''}>↓</button>${(onCard(active))?'':`<button id="occurrence-source">${active.source.kind==='message'?'Open message':'Show '+label.toLowerCase()}</button>`}</div>${!active.highlight?'<p>Highlighting is unavailable in this browser. Open the source to review its text.</p>':''}`;
}
const onCard=(match:SearchOccurrence):boolean=>['title','action','context'].includes(match.source.kind);
const renderedSearchHtml=new WeakMap<HTMLElement,string>();
function refreshOccurrenceContexts():void {
  document.getElementById('edit-context')?.toggleAttribute('data-search-hit',searchMatches.some(match=>match.source.kind==='context'));
  const messageMatches=new Map<string,SearchOccurrence[]>();
  for(const match of searchMatches)if(match.source.kind==='message'){const matches=messageMatches.get(match.source.id)??[];matches.push(match);messageMatches.set(match.source.id,matches);}
  const messages=new Map((local.workspace.messages??[]).map(m=>[m.id,m]));
  document.querySelectorAll<HTMLElement>('[data-message]').forEach(card=>{
    const m=messages.get(card.dataset.message!),body=card.querySelector<HTMLElement>(':scope > .message-text');
    if(!m||!body||m.withdrawnAt!==undefined)return;
    const html=longBody(local.workspace,m.id,replyBody(m,quoteSources(local.workspace,m.replyTo)),messageMatches.get(m.id),occurrenceActive);
    if((renderedSearchHtml.has(body)||messageMatches.has(m.id))&&renderedSearchHtml.get(body)!==html){body.innerHTML=html;renderedSearchHtml.set(body,html);}
  });
  const replies=new Map(searchReplies().map(r=>[r.id,r.text]));
  document.querySelectorAll<HTMLElement>('[data-connection-reply]').forEach(card=>{
    const id=card.dataset.connectionReply!,text=replies.get(id),body=card.querySelector<HTMLElement>(':scope > .message-text');if(text===undefined||!body)return;
    const html=longBody(local.workspace,id,text,messageMatches.get(id),occurrenceActive);
    if((renderedSearchHtml.has(body)||messageMatches.has(id))&&renderedSearchHtml.get(body)!==html){body.innerHTML=html;renderedSearchHtml.set(body,html);}
  });
  const groups=new Map<string,string[]>();
  for(const [index,match]of searchMatches.entries()){
    // Beta: a match on the card or in a message is marked where it is read; any other is shown once, named on hover.
    if((onCard(match)||match.source.kind==='message'))continue;
    const {source}=match,key=source.kind==='message'?'message:'+source.id:['title','context'].includes(source.kind)?source.kind:'additional',excerpt=searchExcerpts[index],active=index===occurrenceIndex;
    const row=`<p class="occurrence-text" data-occurrence-index="${index}" ${active?'aria-current="true"':''}${` title="${esc(occurrenceLabels[source.kind])}"`}>${''}<span class="occurrence-copy">${esc(excerpt.before)}${match.highlight?`<mark>${esc(excerpt.match)}</mark>`:''}${esc(excerpt.after)}</span></p>`;
    const rows=groups.get(key)??[];rows.push(row);groups.set(key,rows);
  }
  document.querySelectorAll<HTMLElement>('[data-search-context]').forEach(container=>{
    const kind=container.dataset.searchContext!,key=kind==='message'?'message:'+container.closest<HTMLElement>('[data-message]')!.dataset.message:kind;
    container.innerHTML=(groups.get(key)??[]).join('');container.hidden=!container.childElementCount;
  });
}
function revealOccurrence(focus=false,scroll=true):void {
  const active=occurrenceActive,id=selected;if(!active||!id)return;
  // On a phone the list shows while words are typed: the task behind it waits for its own press.
  const shown=focus||matchMedia('(min-width:760px)').matches;
  if(shown)if(active.source.kind==='message')reveal('messages');else if(active.source.kind==='context'||active.source.kind==='action')reveal('notes');
  if(active.source.kind==='message'){
    // A connection reply has no message link, so it is looked for only where it is drawn.
    const find=()=>[...document.querySelectorAll<HTMLElement>('[data-message],[data-connection-reply]')].find(e=>(e.dataset.message??e.dataset.connectionReply)===active.source.id);
    let card=find();
    if((focus||!card&&(shown))&&local.workspace.messages?.some(m=>m.id===active.source.id)){setRenderedHash(null);selectTask(id,active.source.id);card=find();}
    else if(!card){if(focus)message('That reply is on another page of this conversation, or in one marked done.');return;}
    const target=focus?card:card?.querySelector<HTMLElement>('mark[aria-current="true"]');
    if(target){if(focus)target.focus({preventScroll:true});if(scroll)revealContent(target,'center','search-match');}return;
  }
  // The beta's card keeps these in popovers of its own.
  const property=focus?{tag:'property-tags',promisedTo:'property-promised',hardDeadline:'property-deadline',softTarget:'property-aim',nextReviewAt:'property-review',estimateDuration:'property-estimate'}[active.source.kind as string]:undefined,popover=property?document.getElementById(property):null;
  if(property&&popover){openTaskPopover(document.querySelector('.focus')!,property);popover.querySelector<HTMLElement>('input,select,button:not(.flag-back)')?.focus({preventScroll:true});return;}
  const row=document.querySelector<HTMLElement>(`[data-occurrence-index="${occurrenceIndex}"]`);
  const target=focus||(onCard(active))?document.querySelector<HTMLElement>({title:'#edit-title',action:'.next-action',context:'#edit-context',tag:'.task-metadata',promisedTo:'.task-metadata',originSource:'.task-metadata',hardDeadline:'.basic-dates',softTarget:'.basic-dates',nextReviewAt:'.basic-dates',estimateDuration:'.estimate-duration'}[active.source.kind]):row;
  if(target){revealDetails(target);if(focus){if(!target.matches('input,textarea,button'))target.tabIndex=-1;target.focus({preventScroll:true});}if(scroll)revealContent(target,'center','search-match');}
}
export function bindOccurrences():void {
  refreshOccurrenceContexts();
  const move=(index:number,button:string)=>{const fromButton=document.activeElement?.id===button;setOccurrenceIndex(index);refreshOccurrences();revealOccurrence();const control=document.getElementById(button) as HTMLButtonElement|null;if(fromButton)(control?.disabled?document.getElementById('occurrence-source'):control)?.focus({preventScroll:true});};
  const previous=document.getElementById('occurrence-previous'),next=document.getElementById('occurrence-next');
  if(previous)previous.onclick=()=>move(Math.max(0,occurrenceIndex-1),'occurrence-previous');
  if(next)next.onclick=()=>move(Math.min(searchMatches.length-1,occurrenceIndex+1),'occurrence-next');
  const source=document.getElementById('occurrence-source');if(source)source.onclick=()=>revealOccurrence(true);
}
function refreshOccurrences():void {const panel=document.getElementById('search-occurrences');if(panel){panel.innerHTML=occurrencePanel();panel.hidden=!searchNeedle(searchQuery);bindOccurrences();}}
export function searchStatus(found=searchTasks(outlineWorkspace(local.workspace),searchQuery,searchFilters,outlineStatus)): string {
  const outside='';
  // A count only answers a search; a status filter alone just says when the open task is filtered out.
  if(!searchQuery.trim())return outside;
  const count=found.matches.size;
  // Beta: the filtered outline already shows what matched; an empty one says so in two words.
  return count?'':'No matches';
  
}
export const outlineRowsShown=():Set<string>=>new Set(visibleRows.map(row=>row.t.id));
// Beta: the top-level row that takes a deleted row's place in the outline, the one after it or else the one before.
export function outlineNeighbour(id:string):string|undefined {const i=visibleRows.findIndex(row=>row.t.id===id);if(i<0)return undefined;return (visibleRows.slice(i+1).find(row=>row.depth===0)??visibleRows.slice(0,i).reverse().find(row=>row.depth===0))?.t.id;}
export function revealInOutline(id:string):void {outlineView().reveal(local.workspace.tasks,id);refreshSearch();focusOutline(id);}
export const treeRows=():HTMLButtonElement[]=>[...document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Task outline"] [data-task]')];
export function focusOutline(id:string):void {const at=rowOf(id);outlineViewport.reveal(at);const rows=treeRows(),row=rows.find(b=>rowItem(b)===at)??rows.find(b=>b.dataset.task===id);row?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest',inline:'nearest'});}
const rowItem=(b:HTMLElement):string|undefined=>b.closest<HTMLElement>('[data-window-task]')?.dataset.windowTask;
function goToRow(row:OutlineRow):void {shownRow=row.id;selectTask(row.t.id,undefined,true);focusOutline(row.t.id);}
function nextOutlineItem():void {
  if(!visibleRows.length)return;const index=selected?visibleRows.findIndex(row=>row.id===rowOf(selected!)):-1,row=visibleRows[(index+1)%visibleRows.length];shownRow=row.id;selectTask(row.t.id,undefined,true);document.getElementById('outline-next')?.focus({preventScroll:true});
}
export function setOutlineAll(open:boolean):void {outlineView().all(local.workspace.tasks,open);keepFold();refreshSearch();document.querySelector<HTMLElement>('.outline-menu-trigger')?.focus({preventScroll:true});}
// Collapse all (the outline menu, ⌥⇧←): every branch shut and the tree back at its top, a clean slate. The open task stays
// open; the tree's focus goes to its row if that is on screen, else to the first row.
export function collapseOutline():void {
 const nav=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]');if(!nav)return;
 outlineView().all(local.workspace.tasks,false);keepFold();outlineViewport.home();refreshSearch();
 const box=nav.getBoundingClientRect(),rows=treeRows(),onScreen=(row:HTMLElement)=>{const r=row.getBoundingClientRect();return r.top>=box.top&&r.bottom<=box.bottom;};
 (rows.find(row=>row.dataset.task===selected&&onScreen(row))??rows[0])?.focus({preventScroll:true});
}
export const phoneOutline=():boolean=>!!document.querySelector('.layout[data-phone-pane]')&&matchMedia('(max-width:759px)').matches;
function bindOutlineRows(): void {
  if(outlineMode()==='review'){bindReview(refreshSearch);return;}
  bindOutlineActions({ranked:()=>rankedView?[...new Set(visibleRows.map(row=>row.t.id).reverse())].reverse():null,fixed:()=>fixedView,refresh:refreshSearch,reveal:revealInOutline,branch:openBranch,levels:()=>visibleRows.map(r=>({id:r.t.id,depth:r.depth}))});
  document.querySelectorAll<HTMLButtonElement>('[data-branch]').forEach(b=>b.onclick=()=>{outlineViewport.keep(b.dataset.branch!);outlineView().toggle(b.dataset.branch!,b.getAttribute('aria-expanded')!=='true');keepFold();refreshSearch();[...document.querySelectorAll<HTMLButtonElement>('[data-branch]')].find(x=>x.dataset.branch===b.dataset.branch)?.focus({preventScroll:true});});
  treeRows().forEach(b=>{
    // Beta phone layout (walkthrough M6): a tap opens the task, as double-click or Enter does on a
    // desktop, even on the row already selected; a long press selects it (bulk-select.ts).
    b.onclick=e=>{const id=b.dataset.task!;if(bulkClick(e,id))return;const item=rowItem(b),open=()=>{shownRow=item;selectTask(id);if(!phoneOutline()){focusOutline(id);return;}const pane=document.getElementById('phone-pane');if(document.querySelector('.layout[data-phone-pane="outline"]'))pane?.click();pane?.focus({preventScroll:true});},t=local.workspace.tasks.find(t=>t.id===id);if(t&&id!==selected)showFirst(t,open);else open();};
    b.onkeydown=e=>{
      const index=visibleRows.findIndex(r=>r.id===rowItem(b)),row=visibleRows[index];if(!row)return;
      let target:OutlineRow|undefined;
      if(e.key==='ArrowDown')target=visibleRows[index+1];
      else if(e.key==='ArrowUp')target=visibleRows[index-1];
      else if(e.key==='Home')target=visibleRows[0];
      else if(e.key==='End')target=visibleRows.at(-1);
      else if(e.key==='ArrowRight'){
        if(row.hasChildren&&!row.expanded){shownRow=row.id;outlineView().toggle(row.t.id,true);keepFold();refreshSearch();focusOutline(row.t.id);}
        else if(row.hasChildren)target=visibleRows[index+1];
      }else if(e.key==='ArrowLeft'){
        if(row.hasChildren&&row.expanded){shownRow=row.id;outlineView().toggle(row.t.id,false);keepFold();refreshSearch();focusOutline(row.t.id);}
        else if(row.t.parent!==null){const parent=row.t.parent;e.preventDefault();const shown=visibleRows.slice(0,index).reverse().find(r=>r.t.id===parent);if(shown)goToRow(shown);else{selectTask(parent,undefined,true);focusOutline(parent);}return;}
      }else return;
      e.preventDefault();if(target)goToRow(target);
    };
  });
  const keyboardNav=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]');if(keyboardNav)bindOutlineKeyboard(keyboardNav,{refresh:refreshSearch,reveal:revealInOutline,rekey:(from,to)=>outlineViewport.rekey(from,to)});
  // Selecting focuses the row where it is: scrolling it into place moved the rows under a phone's long press, which went
  // on to drag the row that arrived there.
  if(keyboardNav)bindBulkRows(keyboardNav,{rows:()=>visibleRows.map(row=>row.t.id),refresh:refreshSearch,hold:holdRow,focus:id=>keyboardNav.querySelector<HTMLElement>(`[data-task="${CSS.escape(id)}"]`)?.focus({preventScroll:true})});
}
export function bindOutline():void {
  outlineViewport.bind(bindOutlineRows);bindOutlineRows();bindPeopleFilters(refreshSearch);
  const review=document.querySelector<HTMLButtonElement>('[data-review-open]');if(review)review.onclick=()=>{setOutlineStatus('review');resetOccurrences();render();};
  const next=document.getElementById('outline-next');if(next)next.onclick=nextOutlineItem;
  const nav=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]');if(nav)nav.onkeydown=e=>{if(e.target!==nav)return;const index=selected?visibleRows.findIndex(row=>row.id===rowOf(selected!)):-1,row=e.key==='Home'?visibleRows[0]:e.key==='End'?visibleRows.at(-1):e.key==='ArrowDown'?visibleRows[index+1]:e.key==='ArrowUp'?visibleRows[Math.max(0,index-1)]:undefined;if(row){e.preventDefault();goToRow(row);}};
}
export const refreshSearch=():void=>{clearTimeout(listTimer);listTimer=undefined;sharing(drawSearch);};
// The list follows what is typed in the search or a title, but goes over every task to: it waits for a pause between letters, which show at
// once. A key in the search that is no letter, as Enter, has it drawn first, so what it acts on is what was typed.
const LIST_PAUSE=250;
let listTimer:ReturnType<typeof setTimeout>|undefined,pressing=false,listening=false;
export function listSoon():void{
 
 if(!listening){
  listening=true;document.addEventListener('pointerdown',()=>{pressing=true;},true);for(const end of['pointerup','pointercancel'])document.addEventListener(end,()=>setTimeout(()=>{pressing=false;}),true);
  document.addEventListener('keydown',e=>{if(listTimer!==undefined&&(e.target as Element|null)?.id==='search'&&(e.key.length>1&&!['Backspace','Delete','Shift'].includes(e.key)||e.metaKey||e.ctrlKey))refreshSearch();},true);
 }
 clearTimeout(listTimer);listTimer=setTimeout(drawList,LIST_PAUSE);
}
// Not under a press, whose click would be lost with the row it began on, and a row the keyboard is on keeps it.
function drawList():void{
 if(pressing){listTimer=setTimeout(drawList,LIST_PAUSE);return;}
 const on=document.activeElement?.closest<HTMLElement>('nav[aria-label="Task outline"] [data-task]')?.dataset.task;
 refreshSearch();if(on)focusOutline(on);
}
function drawSearch():void {
  refreshOutlineMenu();followSelection();
  const search=document.getElementById('search') as HTMLInputElement|null;if(search)search.placeholder=searchPlaceholder();
  const slot=document.getElementById('search-within-slot'),chip=withinChip();if(slot&&slot.innerHTML!==chip)slot.innerHTML=chip;
  document.querySelector<HTMLElement>('.search-filters')!.hidden=!searchQuery.length;
  
  const order=outlineOrder();document.querySelectorAll<HTMLInputElement>('[name="outline-status"]').forEach(input=>{input.checked=input.value===(order==='tree'?outlineMode():'not-completed');});
  document.querySelectorAll<HTMLInputElement>('[name="outline-order"]').forEach(input=>{input.checked=outlineMode()!=='review'&&input.value===order;});
  const sums=document.getElementById('show-sums');if(sums){sums.hidden=order!=='priority';sums.setAttribute('aria-checked',String(prioritySums));}
  markOutlineFilter(outlineMode(),peopleTitle()??completedViewTitle(),peopleFiltering());
markCompletedWhen();
document.querySelector('.search-scope')?.classList.toggle('scoped',searchFilters.scope!=='all');
  // One search serves the rows, the status and the reveal button: each is a pass over every task.
  const found=searchTasks(outlineWorkspace(local.workspace),searchQuery,searchFilters,outlineStatus);
  document.querySelector('nav[aria-label="Task outline"]')!.innerHTML = outline(local.workspace,found);
  const status=document.getElementById('search-status')!,text=searchStatus(found);
  status.textContent=text;
  // A search that the Open view, a filter or an In: scope narrows says what it leaves out, even when it finds something here, and one tap searches everything.
  // The Open view hides only finished tasks, so alone it needs the second pass only when nothing was found.
  const narrowed=!!searchWithin||peopleFiltering()||outlineStatus==='completed'||outlineStatus!=='all'&&!found.matches.size;
  if((searchQuery.trim())&&narrowed){
   const display=outlineWorkspace(local.workspace),hidden=hiddenMatches(display,found.matches,searchAll(display,searchQuery,searchFilters,'all',searchNeedle(searchQuery)?searchReplies():[]).matches);
   if(hidden){
    const button=document.createElement('button');button.type='button';button.id='search-everything';button.textContent='Search everything';
    button.onclick=()=>{dismissSearchScope();setPeopleFilter(NO_PEOPLE_FILTER);setOutlineStatus('all');resetOccurrences();render();document.getElementById('search')?.focus();};
    status.replaceChildren(Object.assign(document.createElement('span'),{textContent:found.matches.size?`${hidden} more elsewhere. `:`No matches here, ${hidden} elsewhere. `}),button);
   }
  }
  // Nothing found for words that read as a question: Help may know.
  if((!found.matches.size)&&/\S\s+\S/.test(searchQuery.trim())){
   const ask=document.createElement('button');ask.type='button';ask.id='search-help';ask.textContent='Ask Help';ask.dataset.askHelp=searchQuery.trim();
   status.append(' ',ask);
  }
  bindOutline();bindPages(document.querySelector('nav[aria-label="Task outline"]')!);
  const field=document.activeElement as HTMLInputElement|null,searchFocused=field&&['search','search-scope','search-author'].includes(field.id),selection=field?.id==='search'?[field.selectionStart,field.selectionEnd]:null;
  refreshOccurrences();
  if(searchFocused){revealOccurrence(false,matchMedia('(min-width:760px)').matches);const restored=document.getElementById(field.id) as HTMLInputElement|null;restored?.focus({preventScroll:true});window.scrollTo({top:0});restored?.scrollIntoView({block:'nearest'});if(selection&&selection[0]!==null&&selection[1]!==null)restored?.setSelectionRange(selection[0],selection[1]);}
  const reveal=document.getElementById('reveal-task');if(reveal&&selected)reveal.textContent=found.visible.has(selected)?'Show in outline':'Clear search and show in outline';
}
function savePrerequisite(group:HTMLElement,id:string,checked:boolean,focus:()=>HTMLElement|undefined):void {
  const scope={workspaceId:group.dataset.dependencyWorkspace!,taskId:group.dataset.dependencyTask!,id,checked,view:workspaceView};
  const redraw=()=>{render();if(local.workspace.id===scope.workspaceId&&selected===scope.taskId){const field=focus();if(field){revealDetails(field);field.focus({preventScroll:true});}}};
  if(checked&&isStepOf(local.workspace,id,scope.taskId)){redraw();offerWaitForSteps(scope.taskId,scope.view);return;}
  void undoable(w=>`${checked?'added':'removed'} a task that blocks “${w.tasks.find(t=>t.id===scope.taskId)?.title??''}”`,scope.taskId,current=>{
    if(current.workspace.id!==scope.workspaceId)throw new Error('The workspace changed. Review what blocks this task again.');
    const workspace=setPrerequisite(current.workspace,scope.taskId,scope.id,scope.checked);
    return workspace?{...current,workspace,dirty:true}:null;
  },{publish:true,commit:{view:scope.view},repeats:true}).then(()=>{redraw();if(checked)message('Saved.');else undoNotice('No longer blocks this task.');}).catch(e=>{redraw();error(e);});
}
export function bindPrerequisites():void {
  document.querySelectorAll<HTMLInputElement>('[data-prerequisite]').forEach(input=>input.onchange=()=>savePrerequisite(input.closest<HTMLElement>('[data-dependency-task]')!,input.dataset.prerequisite!,input.checked,()=>[...document.querySelectorAll<HTMLInputElement>('[data-prerequisite]')].find(e=>e.dataset.prerequisite===input.dataset.prerequisite)));
  document.querySelectorAll<HTMLButtonElement>('[data-remove-prerequisite]').forEach(button=>button.onclick=()=>savePrerequisite(button.closest<HTMLElement>('[data-dependency-task]')!,button.dataset.removePrerequisite!,false,()=>document.getElementById('prerequisite-filter')??undefined));
}
// Expand all or Collapse all on a row: the task and every step under it, at any depth. The commands do it to the open task.
export function openBranch(id:string,open:boolean):void {
  const children=new Map<string|null,string[]>();for(const t of local.workspace.tasks){const group=children.get(t.parent)??[];group.push(t.id);children.set(t.parent,group);}
  const stack=[id],seen=new Set<string>();while(stack.length){const next=stack.pop()!;if(seen.has(next))continue;seen.add(next);outlineView().toggle(next,open);for(const child of children.get(next)??[])stack.push(child);}
  keepFold();refreshSearch();focusOutline(id);
}
export function bindBreadcrumb():void {
  const earlier=document.getElementById('breadcrumb-earlier'),reveal=document.getElementById('reveal-task');
  if(earlier)earlier.onclick=()=>{void Promise.resolve().then(()=>{crumbsAll=true;render();}).catch(error);};
  if(reveal)reveal.onclick=()=>{void Promise.resolve().then(()=>revealSelected()).catch(error);};
  const scores=document.getElementById('crumb-scores');
  if(scores)scores.onclick=()=>{crumbScoresOpen=!crumbScoresOpen;refreshBreadcrumb();document.getElementById('crumb-scores')?.focus({preventScroll:true});};
  fitBreadcrumb();
}
export function bindSearch():void {
  on('search','input', e => { setSearchQuery((e.target as HTMLInputElement).value); listSoon(); });
  on('search-within-slot','click',e=>{if(!(e.target as Element).closest('#clear-search-within'))return;dismissSearchScope();resetOccurrences();refreshSearch();document.getElementById('search')!.focus();});
  on('search','keydown',e=>{const key=e as KeyboardEvent;if(key.key!=='Backspace'||key.isComposing||!searchWithin||(key.target as HTMLInputElement).value)return;key.preventDefault();document.getElementById('clear-search-within')?.click();});
  on('clear-search','click', () => { resetSearchView(); refreshSearch(); document.getElementById('search')!.focus(); });
  on('outline-status','change',e=>{setOutlineStatus((e.target as HTMLInputElement).value as OutlineStatus);resetOccurrences();refreshSearch();});
  on('outline-order','change',e=>{setOutlineOrder((e.target as HTMLInputElement).value as Order);resetOccurrences();soon(()=>{refreshSearch();
    // A list without the open task starts at its top, where what matters most is, not as far down as the tree was.
    const list=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]');if(list&&!visibleRows.some(r=>r.t.id===selected))list.scrollTop=0;});});
  on('show-sums','click',()=>{setPrioritySums(!prioritySums);refreshSearch();});
  bindCompletedWhen(w=>{setCompletedWindow(w);setOutlineStatus('completed-today');resetOccurrences();refreshSearch();});
  on('search-scope','change',e=>{setSearchFilters({...searchFilters,scope:(e.target as HTMLSelectElement).value as SearchScope});resetOccurrences();refreshSearch();});
  on('search-author','change',e=>{setSearchFilters({...searchFilters,author:(e.target as HTMLSelectElement).value as SearchAuthor});resetOccurrences();refreshSearch();});
}
