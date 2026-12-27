import{captureHasChanges}from'../device-capture';
import{coarsePointer}from'../keyboard-shortcuts';
import{textareaText}from'../textarea-source';
import{escapeHtml as esc}from'../plain-links';
import{searchNeedle}from'../search-occurrences';
import{NeedsFirst,downloadJson,error,message}from'./dom';
import{inNativeMode}from'./native-owner';
import{showList,showPhonePane}from'./native-sidebar';
import{currentBirth,destinationParent,draftDestination,enterPlace,keyboardDestination,outlineGraph,type OutlineBirth}from'./outline-keyboard';
import{listStays}from'./list-stays';
import{moveSince}from'../outline-moves';
import{firstThings,idle,ready,settle,shortTitle}from'./settle';
import{local,outlineMode,outlineOrder,render,requireWorkspaceView,resetSearchView,searchQuery,selectTask,saveFailure,selected,setOutlineOrder,taskEditorSaving,workspaceView}from'./state';
import{captureRecord,changeCaptureRecord,discardCaptureRecord,positionCaptureRecord,prepareOutlineCaptureRecord,recorded,retryCaptureRecord,saveCaptureRecord,taskEditExport,taskEditScope}from'./task-editor';
import{TYPED_DATE,showTypedDate}from'./typed-date-chip';
import{changeTask}from'./task-panel';
import'./row-naming.css';
type Hooks={reveal:(id:string)=>void;refresh?:()=>void;rekey?:(from:string,to:string)=>boolean;shown:()=>ReadonlySet<string>;focusRow:(id:string)=>void};
type Naming={row:string;view:string;scope:string;anchor:string|null;focus:boolean;saved:string|null;caret:number|null;ready?:true};
let naming:Naming|null=null,passing:string|null=null,hooks:Hooks|null=null,saving:Promise<string|null>|null=null,again=false,pointer=false,at:string|null=null;
// Tasks in tree order, all or the open ones, not searched: only there is "directly below" a place.
export const treeView=():boolean=>outlineOrder()==='tree'&&(outlineMode()==='not-completed'||outlineMode()==='all')&&!searchNeedle(searchQuery);
const here=(n:Naming):boolean=>n.view===workspaceView&&n.scope===taskEditScope();

// The draft and its place. One kept by an earlier version's New task box has no place of its own: last inside the task it was for.
export function namingDraft():{birth:OutlineBirth;draft:NonNullable<ReturnType<typeof captureRecord>['draft']>}|null{
 const draft=captureRecord().draft;if(!draft||!captureHasChanges(draft)||local.workspace.tasks.some(t=>t.id===draft.taskId))return null;
 // One with nothing in it is there only while it is being named. An empty workspace's first row, untouched, goes as tasks arrive (a sync, a
 // backup, a template), and none comes back with the page.
 if(!draft.title.trim()&&!draft.context.trim()){
  if(naming?.ready&&local.workspace.tasks.length&&document.activeElement!==fieldOf(naming.row))naming=null;
  if(naming?.row!==draft.taskId)return null;
 }
 const own=(draft as typeof draft&{outlineBirth?:OutlineBirth}).outlineBirth;
 if(own&&own.taskId===draft.taskId&&typeof own.graph==='string'&&['parent','before','after'].includes(own.to?.kind)){
  if(own.to.kind==='parent'||local.workspace.tasks.some(t=>t.id===(own.to as {sibling:string}).sibling))return{birth:own,draft};
  // What it was beside has gone: the nearest place still there.
  const {parent,birth}=currentBirth(local.workspace,own,draft.parent);return{birth,draft:{...draft,parent}};
 }
 const parent=local.workspace.tasks.some(t=>t.id===draft.parent)?draft.parent:null;
 return{birth:{taskId:draft.taskId,graph:outlineGraph(local.workspace),to:{kind:'parent',parent}},draft:{...draft,parent}};
}
export const isNaming=(row:string):boolean=>row===passing||naming?.row===row;
export const namingNow=():string|null=>naming&&here(naming)?naming.row:null;
// `asked`: whether anything has been pressed since the row began that is not for the row itself. list-stays.ts says what for.
let asked=false;
export const namingStays=(to:string|null):boolean=>listStays(naming&&here(naming)?{saved:naming.saved,asked}:null,to);
// Goes to the row once, as it starts; after that the list is the person's to scroll.
let seek=false;
export function seekNaming():string|undefined{const row=seek?naming?.row:undefined;seek=false;return row;}
// The same for a new row and one just saved, so the element, and with it the keyboard, stays through the save.
export const namingRow=(row:string,depth:number):string=>`<div class="outline-row row-naming" data-outline-provisional="${esc(row)}"><svg class="outline-indent" width="${depth*18}" height="1" aria-hidden="true"></svg><span class="branch-space" aria-hidden="true"></span><span class="row-completion" aria-hidden="true"><span class="state-dot open"></span></span><div class="row-name-box"><textarea id="row-name" class="row-name" data-naming="${esc(row)}" rows="1" aria-label="Task name" placeholder="Task name" autocomplete="off" autocapitalize="sentences"></textarea>${TYPED_DATE}</div></div>`;
const fieldOf=(row:string|null|undefined):HTMLTextAreaElement|null=>row?document.querySelector<HTMLTextAreaElement>(`textarea[data-naming="${CSS.escape(row)}"]`):null;
const nameIn=(field:HTMLTextAreaElement):string=>textareaText(field.value).replace(/\s*\n\s*/g,' ');
const savedName=(id:string):string=>local.workspace.tasks.find(t=>t.id===id)?.title??'';
function hint(field:HTMLTextAreaElement,n:Naming):void{field.enterKeyHint=n.saved?'next':'done';}
function fail(e:unknown):void{
 const problem=captureRecord().problem;
 error(problem?new NeedsFirst(`${problem} What you typed is still here.`,{label:'Download it',run:()=>downloadJson({draft:taskEditExport(taskEditScope())},'taskandeye-outline-draft.json')}):e,'',fieldOf(naming?.row));
}
const refresh=():void=>{hooks?.refresh?.();};

// Binds the field once it is drawn, and gives it the focus it had or is due. Called whenever rows are drawn.
export function bindNaming(nav:HTMLElement,on:Hooks):void{
 hooks=on;
 // Words kept from before, as by a page that closed: the row is there, waiting to be finished.
 if(!naming){const d=namingDraft();if(d)naming={row:d.draft.taskId,view:workspaceView,scope:taskEditScope(),anchor:null,focus:false,saved:null,caret:null};}
 const n=naming;if(!n)return;
 if(!here(n)){naming=null;return;}
 const field=nav.querySelector<HTMLTextAreaElement>(`textarea[data-naming="${CSS.escape(n.row)}"]`);if(!field)return;
 if(!field.dataset.bound){
  field.dataset.bound='';field.value=n.saved?savedName(n.saved):captureRecord().draft?.title??'';hint(field,n);
  if(n.caret!==null)field.setSelectionRange(n.caret,n.caret);
  field.oninput=()=>typed(field,n);
  field.onkeydown=e=>keys(e,field,n);
  field.onfocus=()=>{n.focus=true;};
  field.onblur=()=>void left(n);
  field.onselect=()=>{n.caret=field.selectionStart;};
  // Clicked in, it is typed in: a row's own drag and selection are not for it.
  for(const kind of ['click','dblclick','contextmenu','dragstart'])field.addEventListener(kind,e=>e.stopPropagation());
  dated(field,n);
 }
 if(n.focus&&document.activeElement!==field&&!document.querySelector('dialog[open]')){field.focus({preventScroll:true});inView(field);}
}
const inView=(field:HTMLElement):void=>field.closest('.outline-row')?.scrollIntoView({block:'nearest'});
function dated(field:HTMLTextAreaElement,n:Naming):void{
 const box=field.closest('.row-name-box');if(!box)return;
 showTypedDate(box,n.saved?undefined:captureRecord().draft,dateAsWords=>{const d=captureRecord().draft;if(d)void changeCaptureRecord(n.scope,{title:d.title,context:d.context,dateAsWords}).catch(fail);dated(field,n);field.focus({preventScroll:true});});
}
function typed(field:HTMLTextAreaElement,n:Naming):void{
 n.caret=field.selectionStart;
 // While it saves, and once it is saved, what is typed is a change of name, made when that is ended.
 if(saving||n.saved||!captureRecord().draft)return;
 void changeCaptureRecord(n.scope,{title:nameIn(field),context:captureRecord().draft!.context}).catch(fail);dated(field,n);
}
function keys(e:KeyboardEvent,field:HTMLTextAreaElement,n:Naming):void{
 if(e.isComposing||e.keyCode===229||e.defaultPrevented)return;
 if(e.key==='Escape'){e.preventDefault();e.stopPropagation();void leave(n,'row');return;}
 if(e.key==='Enter'&&!e.altKey){e.preventDefault();e.stopPropagation();if(!e.repeat)enter(field,n);return;}
 // Where it can go no further in or out, Tab moves on, so the keyboard is never held here.
 if(e.key==='Tab'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&canIndent(n,e.shiftKey)){e.preventDefault();e.stopPropagation();void indent(e.shiftKey);}
}
function enter(field:HTMLTextAreaElement,n:Naming):void{
 // Pressed again while the first is still saving: it starts the next one as soon as that is done.
 if(saving){again=true;return;}
 if(n.saved&&nameIn(field).trim()===savedName(n.saved).trim()){nameBelow(n.saved);return;}
 if(!nameIn(field).trim()&&!n.saved){void leave(n,'row');return;}
 void end(n).then(id=>{
  if(!id||naming!==n)return;
  if(again){again=false;nameBelow(id);return;}
  if(coarsePointer()){const now=fieldOf(n.row);if(now)hint(now,n);return;}
  naming=null;refresh();hooks?.focusRow(id);
 }).catch(fail);
}
// The name as it stands is kept: a new task saved where its row is, or one already saved given its new name. The id, or null where nothing was typed.
function end(n:Naming,open=true):Promise<string|null>{
 return saving??=(async()=>{
  const field=fieldOf(n.row),name=field?nameIn(field).trim():'';
  if(n.saved){if(name&&name!==savedName(n.saved).trim())await rename(n.saved,name);return n.saved;}
  firstThings();
  // What is on screen, should the last letter not have been kept yet.
  if(field&&captureRecord().draft&&nameIn(field)!==captureRecord().draft!.title)await changeCaptureRecord(n.scope,{title:nameIn(field),context:captureRecord().draft!.context});
  await retryCaptureRecord(n.scope);await settle();
  const d=namingDraft();if(!d||!d.draft.title.trim())return null;
  const result=await saveCaptureRecord(n.scope,d.birth);requireWorkspaceView(n.view);
  n.saved=result.taskId;if(open)selectTask(result.taskId);else render();
  // Typed on while it saved.
  const now=fieldOf(n.row),was=savedName(result.taskId);if(now&&d.draft.title!==nameIn(now)&&nameIn(now).trim())await rename(result.taskId,nameIn(now).trim());else if(now&&now.value!==was){now.value=was;now.setSelectionRange(was.length,was.length);}
  if(now)dated(now,n);
  return result.taskId;
 })().catch(e=>{again=false;throw e;}).finally(()=>{saving=null;});
}
const rename=(id:string,name:string):Promise<void>=>changeTask(id,workspaceView,(_w,t)=>{t.title=name;},'renamed');
// Ended by leaving it: Escape goes back to a row; a press elsewhere goes where it was pressed.
async function leave(n:Naming,to:'row'|'away'):Promise<void>{
 if(naming!==n)return;
 try{
  const id=await end(n,to==='row');if(naming!==n)return;
  // Nothing was typed: the row goes, but in an empty workspace, where it is what there is.
  if(!id&&captureRecord().draft){if(!local.workspace.tasks.length&&to==='away'){n.focus=false;return;}const d=captureRecord().draft!;if(!d.title.trim()&&!d.context.trim())await discardCaptureRecord(n.scope,d.revision);if(naming!==n)return;}
  naming=null;refresh();if(to==='row'){const back=id??n.anchor;if(back)hooks?.focusRow(back);else fieldOf(n.row)?.blur();}
  // The row pressed in leaving it has the focus still, though saving drew the list again since.
  else{const pressed=at;if(pressed&&!coarsePointer())setTimeout(()=>{if(document.activeElement===document.body&&!naming)hooks?.focusRow(pressed);});}
 }catch(e){fail(e);}
}
async function left(n:Naming):Promise<void>{
 // The press that took the focus lands first, on what is where it was pressed; and a redraw gives the focus back.
 if(pointer)await new Promise<void>(done=>{const go=()=>{removeEventListener('click',go,true);clearTimeout(late);setTimeout(done);},late=setTimeout(go,700);addEventListener('click',go,true);});
 else await new Promise(done=>setTimeout(done));
 const field=fieldOf(n.row);if(naming!==n||!document.hasFocus()||field&&document.activeElement===field||document.activeElement?.closest('.row-naming'))return;
 if(!field){n.focus=true;return;}
 n.focus=false;await leave(n,'away');
}
if((typeof document!=='undefined')&&typeof addEventListener==='function'){
 // Before what is pressed does its work: a press or a click off the row, a key with ⌘, ⌃ or ⌥, or a step through history.
 for(const kind of ['pointerdown','click'])addEventListener(kind,e=>{if(!(e.target as Element).closest?.('.row-naming'))asked=true;},true);
 addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey||e.altKey)asked=true;},true);addEventListener('popstate',e=>{if(e.state)asked=true;},true);
 // The keyboard has come up, and the list ends at it now (row-naming.css): the row stays in view.
 globalThis.visualViewport?.addEventListener('resize',()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const f=fieldOf(naming?.row);if(f&&document.activeElement===f)inView(f);})));
 addEventListener('pointerdown',e=>{pointer=true;at=(e.target as Element).closest?.<HTMLElement>('nav [data-task]')?.dataset.task??null;},true);for(const kind of ['pointerup','pointercancel'])addEventListener(kind,()=>setTimeout(()=>{pointer=false;},50),true);
}
const canIndent=(n:Naming,out:boolean):boolean=>{
 const d=namingDraft(),shown=hooks?.shown();
 return!!saving||!!(n.saved?keyboardDestination(local.workspace,n.saved,out,false,shown):d&&draftDestination(local.workspace,d.birth,d.draft.parent,out,shown));
};
// Tab and Shift+Tab: the row moves in under the one above it, or out beside its parent, and is still being named.
export async function indent(out:boolean):Promise<void>{
 const n=naming;if(!n||saving||!hooks)return;
 try{
  if(n.saved){
   const id=n.saved,to=keyboardDestination(local.workspace,id,out,false,hooks.shown()),seen=local.workspace;if(!to)return;
   await recorded(`${out?'outdented':'indented'} “${savedName(id)}”`,id,current=>{const workspace=moveSince(seen,current.workspace,id,to);return workspace?{...current,workspace,dirty:true}:null;},{publish:true,commit:{view:n.view}});
  }else{
   const d=namingDraft();if(!d)return;
   const to=draftDestination(local.workspace,d.birth,d.draft.parent,out,hooks.shown());if(!to)return;
   const storing=positionCaptureRecord(n.scope,destinationParent(local.workspace,to),{...d.birth,graph:outlineGraph(local.workspace),to});storing.catch(fail);
  }
  n.caret=fieldOf(n.row)?.selectionStart??null;seek=true;refresh();
 }catch(e){fail(e);}
}

type Place={below:string;open:boolean}|{inside:string|null};
// Words an undo brought back.
export function resumeNaming():void{
 const d=namingDraft();if(!d)return;if(!treeView()){resetSearchView();setOutlineOrder('tree');}
 naming={row:d.draft.taskId,view:workspaceView,scope:taskEditScope(),anchor:null,focus:true,saved:null,caret:null};seek=true;asked=false;if(matchMedia('(max-width: 759px)').matches)showPhonePane('outline');render();
}
export function nameBelow(id:string,open=false):void{begin({below:id,open},id);}
export function nameInside(parent:string|null):void{begin({inside:parent},parent??selected);}
function begin(at:Place,anchor:string|null):void{
 // In the press itself where nothing is being saved, so that a phone brings its keyboard up.
 const now=()=>{
  if(inNativeMode())throw Error('Task&I for Mac owns this workspace, so tasks are added there.');
  if(!treeView()){resetSearchView();setOutlineOrder('tree');if(outlineMode()!=='not-completed'&&outlineMode()!=='all')resetSearchView();}
  const place='inside'in at?{parent:at.inside,to:{kind:'parent',parent:at.inside}as const}:enterPlace(local.workspace,at.below,at.open);
  const storing=prepareOutlineCaptureRecord(place),draft=captureRecord().draft!;
  const last=naming,field=last&&fieldOf(last.row),was=last&&field&&document.activeElement===field?last.row:null;
  const stays=!!was&&last!.saved===was&&'below'in at&&at.below===was&&!!hooks?.rekey?.(was,draft.taskId);
  if(stays)delete field!.dataset.bound;
  passing=stays?null:was;naming={row:draft.taskId,view:workspaceView,scope:taskEditScope(),anchor,focus:true,saved:null,caret:null};seek=true;asked=false;
  if(matchMedia('(max-width: 759px)').matches)showPhonePane('outline');else showList();
  render();
  // Elsewhere the focus goes straight from one field to the other, and only then is the last row as any other.
  if(passing){passing=null;refresh();}
  storing.catch(fail);
 };
 const other=namingDraft(),written=!!other&&(!!other.draft.title.trim()||!!other.draft.context.trim());
 try{firstThings();if(!saving&&!written&&!taskEditorSaving&&!saveFailure&&!captureRecord().saving&&captureRecord().loaded){now();return;}}catch(e){error(e);return;}
 void(async()=>{
  await saving?.catch(()=>{});await ready();
  // Words left in another row are a task where that row was, before this one starts.
  if(written&&naming){const kept=other!.draft.title.trim();await end(naming,false);if(kept)message(`Draft saved as a task: ${shortTitle(kept)}`);}
  for(let i=0;i<100&&(!captureRecord().loaded||captureRecord().saving);i++)await new Promise(r=>setTimeout(r,30));
  now();
 })().catch(error);
}
// An empty workspace has its first row ready. The keyboard goes there only where nothing else has it, and never comes up by itself.
let readySoon:ReturnType<typeof setTimeout>|undefined;
export function readyRow():void{
 if(local.workspace.tasks.length||naming||namingDraft()||inNativeMode()||outlineOrder()==='tree'&&!treeView()||searchNeedle(searchQuery)||captureRecord().problem)return;
 // As the page opens, this device's drafts are still being read.
 if(!captureRecord().loaded||!idle()){clearTimeout(readySoon);readySoon=setTimeout(readyRow,150);return;}
 if(!treeView())setOutlineOrder('tree');
 const storing=prepareOutlineCaptureRecord({parent:null,to:{kind:'parent',parent:null}});storing.catch(()=>{});
 naming={row:captureRecord().draft!.taskId,view:workspaceView,scope:taskEditScope(),anchor:null,focus:!coarsePointer()&&(!document.activeElement||document.activeElement===document.body),saved:null,caret:null,ready:true};asked=false;
 if(matchMedia('(max-width: 759px)').matches)showPhonePane('outline');
 render();
}
// A command, the empty pane's button and a phone's ⋯.
globalThis.document?.addEventListener?.('command-new-task',()=>nameInside(null));
