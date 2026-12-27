import{nativeProjectAvailable,openNativeProject}from'./native-project';
import{inNativeMode,nativeNodeHead}from'./native-owner';
import{phoneOutline,refreshPicker}from'./outline';
import{bulkChosen,bulkDragging,bulkDrop,bulkSelected,icon,menuIcon}from'./bulk-select';
import{submitNativeControl,moveNativeTask}from'./native-control';
import{applyOutlinePriority,applyRankDrop,moveSince,outlineMoveParents,type OutlineDestination}from'../outline-moves';
import{rankingTexts,rescaleSubtasks,shownImportance}from'../decimal-priority';
import{bookendDrop,rankStep,rowDrop,type RankTarget}from'../rank-bookends';
import{pageSlice}from'../paging';
import{strategyFor}from'../strategy';
import{searchFold,searchNeedle}from'../search-occurrences';
import{type Task,type Workspace}from'../model';
import{type Local}from'../storage';
import{openCapture}from'./capture';
import{retryCaptureRecord,taskEditScope,taskEditorDraftWaits,taskEditorDraftsLoading,taskEditStorageFailed,refreshTaskEditorState}from'./task-editor';
import{commit,local,requireWorkspaceView,selectTask,selected,workspaceView}from'./state';
import{NeedsFirst,error,message}from'./dom';
import{firstThings,ready,shortTitle,stillHere}from'./settle';
import{undoable}from'./undo';
import{TASK_DRAG_TYPE}from'../drag-link';
import{carryTaskLink}from'./task-drag-link';
import{taskUrl}from'./task-share';
import{FOCUS_ICON,openFocusSheet}from'./focus';
import{bindRowBar,dropSlide,endSlide,holdRow,overSlide,selectSeveral,sliding,startSlide}from'./row-bar';
import'../native-outline-actions.css';
// ranked: the Importance order while it shows, else null. fixed: an order worked out from more than importance, where a row's place
// cannot be chosen by moving it.
const FIXED='The order here is worked out: change a task’s importance or its deadline to move it.';
type Hooks={refresh:()=>void;branch:(id:string,open:boolean)=>void;reveal:(id:string)=>void;ranked:()=>string[]|null;fixed:()=>boolean;levels:()=>readonly{id:string;depth:number}[]};
// What an action was asked of: the task, and the workspace as the person saw it.
type Scope={view:string;account:string;id:string;seen:Workspace};
// Every item in the task menu carries one of these, so the menu reads at a glance.
const GLYPH={
 connect:icon('<path d="M8.5 11.5l3-3M7 9l-1.5 1.5a2.5 2.5 0 0 0 3.5 3.5L10.5 12.5M13 11l1.5-1.5A2.5 2.5 0 0 0 11 6L9.5 7.5"/>'),
 child:icon('<rect x="3.5" y="3.5" width="13" height="13" rx="3"/><path d="M10 7v6M7 10h6"/>'),root:icon('<path d="M10 4v12M4 10h12"/>'),
 importance:icon('<path d="M10 2.25l2.1 5.6 6 .25-4.7 3.75 1.6 5.8-5-3.35-5 3.35 1.6-5.8L1.9 8.1l6-.25z"/>'),
 expand:icon('<path d="m5 4 5 5 5-5M5 11l5 5 5-5"/>'),collapse:icon('<path d="m5 9 5-5 5 5M5 16l5-5 5 5"/>'),
 back:icon('<path d="M12 4 6 10l6 6"/>'),next:icon('<path d="m8 4 6 6-6 6"/>'),rescale:icon('<path d="M4 10h12M7 7l-3 3 3 3M13 7l3 3-3 3"/>'),
 focus:icon(FOCUS_ICON),several:icon('<path d="M3 5.5l1.5 1.5L7 4.5M3 13.5L4.5 15 7 12.5M10 6h7M10 14h7"/>'),top:icon('<path d="M4 4h12M10 8v8M7 11l3-3 3 3"/>'),task:icon('<circle cx="10" cy="10" r="5.5"/>'),
move:menuIcon('move'),complete:menuIcon('complete'),reopen:menuIcon('reopen')
};
let dismiss:((restore?:boolean)=>void)|undefined;
let menuCurrent:(()=>boolean)|undefined;
let drag:Scope|undefined;
// The row a press began on, which is the row a drag from that press carries (see bindOutlineActions).
let pressed:string|undefined;
// Whether that press was a touch, and whether the drag it began carries every selected row.
let touched=false,carrying=false,pressX=0;
// A press that ends without a drag must not name the row for a later drag; a right-click's release lands on the menu, outside the nav.
// Bound once for the page: the outline nav is rebuilt on every render.
globalThis.document?.addEventListener('pointerup',()=>{pressed=undefined;touched=false;},{capture:true});
function snapshot(id:string):Scope{
 if(!local.workspace.tasks.some(t=>t.id===id))throw Error('This task is unavailable.');
 if(!waiting)mine.clear();return{view:workspaceView,account:taskEditScope(),id,seen:local.workspace};
}
// The same account and workspace, with the task still in it: all that Copy link, Focus and folding need.
function still(s:Scope,current:Local=local):Task{
 requireWorkspaceView(s.view);
 if(JSON.stringify([current.syncScope??null,current.workspace.id])!==s.account||taskEditScope()!==s.account)throw Error('The account or workspace changed, so nothing was done here.');
 const t=current.workspace.tasks.find(t=>t.id===s.id);if(!t)throw Error('This task is no longer here, so nothing was done.');
 return t;
}
// Each task as the actions still under way when it was seen have left it: a change the person made is not someone else's.
const mine=new Map<string,Task>();let waiting=0;
function made(ids:Iterable<string>):void{for(const id of ids){const t=local.workspace.tasks.find(t=>t.id===id);if(t)mine.set(id,t);}}
function sameImportance(s:Scope,t:Task):void{
 if(![s.seen.tasks.find(x=>x.id===s.id)?.priority,mine.get(s.id)?.priority].includes(t.priority))throw Error(`The importance of “${shortTitle(t.title)}” was changed meanwhile, so it was left as it is.`);
}
// Actions that change tasks run one after another in the order asked, each once what was being saved has been. `here`: whether
// the person is still where they asked.
let last:Promise<void>=Promise.resolve();
function act(s:Scope,action:(here:()=>boolean)=>Promise<void>):void{
 try{firstThings();}catch(e){error(e);return;}
 const here=stillHere();waiting++;last=last.then(async()=>{await ready();still(s);await action(here);}).catch(error).finally(()=>{waiting--;});
}
function priorityBlocked(id:string):boolean{return taskEditorDraftsLoading()||taskEditStorageFailed()||taskEditorDraftWaits(id);}
function typedFirst(ids:Iterable<string>):void{
 const id=[...ids].find(priorityBlocked);if(id===undefined)return;
 if(taskEditStorageFailed())throw new NeedsFirst('What you typed is not saved on this device yet.',{label:'Save again',run:()=>void retryCaptureRecord(taskEditScope()).then(()=>message('Saved.')).catch(error)});
 throw new NeedsFirst(`“${shortTitle(local.workspace.tasks.find(t=>t.id===id)?.title??'')}” has typing that is not saved. Save or discard it first.`,{label:'Open it',run:()=>selectTask(id)});
}
// `said`: what to say once it has moved; the phone's list offers Undo after a drag, and says nothing after a word of its bar, whose move is seen.
async function move(s:Scope,to:OutlineDestination,hooks:Hooks,here:()=>boolean,select=false,said=()=>message('Task location saved on this device.')):Promise<void>{
 let moved=false;
 if(inNativeMode()){await moveNativeTask(s.id,to);requireWorkspaceView(s.view);if(select)selectTask(s.id);hooks.reveal(s.id);hooks.refresh();refreshPicker('parent');refreshTaskEditorState();return;}
 await undoable(w=>`moved “${w.tasks.find(t=>t.id===s.id)!.title}”`,s.id,current=>{
  const workspace=moveSince(s.seen,current.workspace,s.id,to,id=>mine.get(id)?.parent);if(!workspace)return null;moved=true;
  return{...current,workspace,dirty:true,...({})};
 },{publish:true,commit:{view:s.view}});
 made([s.id]);requireWorkspaceView(s.view);if(taskEditScope()!==s.account)throw Error('The account changed after saving. Review the current workspace.');
 if(here()){if(select)selectTask(s.id);hooks.reveal(s.id);}else hooks.refresh();
 refreshPicker('parent');refreshTaskEditorState();if(moved)said();
}
// A drop in the rank view renumbers the moved task (and a tie above it, if it must) so it lands where it was dropped, which
// `place` finds in the order as it is once saved. Null: it says why itself.
// A keyboard move (select) keeps the task selected and focused, and announces where it now ranks.
async function rank(s:Scope,shown:readonly string[],place:(order:readonly string[])=>RankTarget|null,hooks:Hooks,here:()=>boolean,select=false):Promise<void>{
 if(local.workspace!==s.seen)hooks.refresh();
 const now=hooks.ranked(),order=now?.includes(s.id)?now:shown.filter(id=>local.workspace.tasks.some(t=>t.id===id)),to=place(order);if(to===null)return;
 let changes:ReadonlyMap<string,string>=new Map();
 await commit(current=>{
  sameImportance(s,still(s,current));changes=bookendDrop(current.workspace.tasks,strategyFor(current.workspace).priorityRanking,order.filter(id=>id!==s.id),s.id,to);
  typedFirst(changes.keys());
  const workspace=applyRankDrop(current.workspace,changes);return workspace?{...current,workspace,dirty:true}:null;
 },true,{view:s.view});
 made(changes.keys());requireWorkspaceView(s.view);refreshTaskEditorState();
 if(!select||!here()){hooks.refresh();message('Importance saved on this device.');return;}
 selectTask(s.id);hooks.reveal(s.id);
 const tasks=local.workspace.tasks;message(`Importance saved on this device. Ranks at ${shownImportance(rankingTexts(tasks,strategyFor(local.workspace).priorityRanking)[tasks.findIndex(t=>t.id===s.id)])}.`);
}
// Each task's ranking value, as the rank view shows it.
function rankValues():(id:string)=>string{const tasks=local.workspace.tasks,texts=rankingTexts(tasks,strategyFor(local.workspace).priorityRanking),by=new Map(tasks.map((t,i)=>[t.id,texts[i]]));return id=>by.get(id)!;}
export function bindOutlineActions(hooks:Hooks):void{
 if(!menuCurrent?.())dismiss?.(false);
 const nav=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]');if(!nav)return;
 const boundView=workspaceView,boundAccount=taskEditScope();
 const current=()=>boundView===workspaceView&&boundAccount===taskEditScope()&&nav.isConnected;
 const open=(row:HTMLElement,origin:HTMLElement,point?:{x:number;y:number},first:'main'|'priority'='main')=>{
  if(!current()||document.querySelector('dialog[open]'))return;
  dismiss?.(false);const id=row.dataset.outlineTask!;let s:Scope;try{s=snapshot(id);}catch(e){error(e);return;}
  const menu=document.createElement('div');menu.id='outline-context-menu';menu.className='native-outline-actions';menu.setAttribute('popover','manual');menu.setAttribute('role','menu');menu.setAttribute('aria-label','Task actions');
  const box=origin.getBoundingClientRect(),at=point??{x:box.left,y:box.bottom},above=point?point.y:box.top;document.body.append(menu);
  let level:'main'|'priority'|'move'=first,page=0,query='',placement:'parent'|'before'|'after'='parent';const allowed=outlineMoveParents(local.workspace,id);
  const close=(restore=true)=>{menu.remove();document.removeEventListener('wheel',scrolled,true);window.removeEventListener('resize',resized);document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);if(dismiss===close){dismiss=undefined;menuCurrent=undefined;}if(restore&&current()&&origin.isConnected)origin.focus({preventScroll:true});};
  const scrolled=(e:Event)=>{if(e.target instanceof Node&&!menu.contains(e.target))close(false);},resized=()=>close(false);
  const outside=(e:PointerEvent)=>{if(!menu.contains(e.target as Node))close(false);};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}};
  dismiss=close;menuCurrent=()=>current()&&origin.isConnected;document.addEventListener('wheel',scrolled,{capture:true,passive:true});window.addEventListener('resize',resized);document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);
  // What changes no task runs at once, in the press itself, as a copy to the clipboard must; the rest takes its turn (act).
  const run=(action:()=>void|Promise<void>)=>{close();try{still(s);void Promise.resolve(action()).catch(error);}catch(e){error(e);}};
  const change=(action:(here:()=>boolean)=>Promise<void>)=>{close();act(s,action);};
  const button=(label:string,glyph:string,action:()=>void,disabled=false,command='')=>{const b=document.createElement('button');if(command)b.dataset.rowCommand=command;b.type='button';b.classList.add('has-icon');b.innerHTML=glyph;b.append(Object.assign(document.createElement('span'),{textContent:label}));b.setAttribute('role','menuitem');b.disabled=disabled;b.onclick=action;menu.append(b);return b;};
  const fit=()=>{if(!menu.matches(':popover-open'))return;const{width,height}=menu.getBoundingClientRect(),edge=8,px=(v:number)=>Math.max(0,Math.min(4095,Math.round(v)));
   const x=px(Math.max(edge,Math.min(at.x,innerWidth-width-edge))),y=px(at.y+height<=innerHeight-edge?at.y:above-height>=edge?above-height:Math.max(edge,innerHeight-height-edge));
   Object.assign(menu.dataset,{x:String(x>>6),dx:String(x&63),y:String(y>>6),dy:String(y&63)});};
  const focusFirst=()=>menu.querySelector<HTMLElement>('button:not(:disabled)')?.focus({preventScroll:true});
  const paint=()=>{
   menu.replaceChildren();
   if(level!=='main')button('Back to task actions',GLYPH.back,()=>{level='main';paint();fit();focusFirst();});
   if(level==='main'){
    if(nativeProjectAvailable())button('Connect subtree…',GLYPH.connect,()=>{close();openNativeProject(id,true);},false,'connect-subtree');
    button('New child',GLYPH.child,()=>run(()=>{if(selected!==id)selectTask(id);return openCapture(id);}),false,'add-step').dataset.captureChild='';
    button('New root task',GLYPH.root,()=>run(()=>openCapture(null)),false,'new-task').dataset.captureRoot='';
    const blocked=priorityBlocked(id),p=button('Importance',GLYPH.importance,()=>{level='priority';paint();fit();focusFirst();},blocked,'priority');
    p.setAttribute('aria-haspopup','menu');if(blocked)p.title="Save or discard this task's draft before changing its importance.";
    // On one of several selected rows, Focus takes them all.
    button('Focus',GLYPH.focus,()=>run(()=>openFocusSheet(bulkSelected(id)?bulkChosen():id)),false,'focus');
    button('Select several',GLYPH.several,()=>run(()=>selectSeveral(id)));
    button('Copy link',GLYPH.connect,()=>run(async()=>{await navigator.clipboard.writeText(taskUrl(id));message('Task link copied.');}),false,'copy-link');
    button('Move to',GLYPH.move,()=>{level='move';paint();fit();focusFirst();},false,'move').setAttribute('aria-haspopup','menu');
    const t=local.workspace.tasks.find(t=>t.id===id)!;
    button(t.state==='done'?'Reopen task':'Complete task',t.state==='done'?GLYPH.reopen:GLYPH.complete,()=>run(()=>{firstThings();document.dispatchEvent(new CustomEvent('complete-task',{detail:id}));}),false,'done');
    if(row.querySelector('[data-branch]'))for(const [label,value]of [['Expand all',true],['Collapse all',false]]as const)button(label,value?GLYPH.expand:GLYPH.collapse,()=>run(()=>hooks.branch(id,value)),false,value?'expand-steps':'collapse-steps');
   }else if(level==='priority'){
    // Decimal priorities offer the values the old words became; any other number is typed on the task.
    const choices:readonly(readonly[string,1|2|3|null|string])[]=local.workspace.priorityPolicy==='decimal-v1'?[['Importance 3','3'],['Importance 2','2'],['Importance 1','1'],['Importance 0','0']]:[['Now',1],['Next',2],['Later',3],['Unset',null]];
    for(const[label,value]of choices)button(label,GLYPH.importance,()=>change(async()=>{
     typedFirst([id]);
     if(inNativeMode()){await submitNativeControl('set-priority',{node:id,priority:value,expectedHead:nativeNodeHead(id)});requireWorkspaceView(s.view);hooks.refresh();refreshTaskEditorState();return;}
     await commit(current=>{sameImportance(s,still(s,current));typedFirst([id]);const workspace=applyOutlinePriority(current.workspace,id,value);return workspace?{...current,workspace,dirty:true}:null;},true,{view:s.view});
     made([id]);requireWorkspaceView(s.view);hooks.refresh();refreshTaskEditorState();message('Importance saved on this device.');
    }));
    // Rescale Subtasks: every group of open siblings under this task becomes average 1, between 0.5 and 1.5.
    if(local.workspace.priorityPolicy==='decimal-v1'&&!inNativeMode()&&local.workspace.tasks.some(t=>t.parent===id))button('Rescale Subtasks',GLYPH.rescale,()=>change(async()=>{
     let count=0,changed:string[]=[];
     await commit(current=>{
      still(s,current);const changes=rescaleSubtasks(current.workspace.tasks,id,t=>t.state==='open'||t.state==='blocked');changed=[...changes.keys()];count=changes.size;
      if(!count)return null;
      typedFirst(changed);
      const workspace=applyRankDrop(current.workspace,changes);return workspace?{...current,workspace,dirty:true}:null;
     },true,{view:s.view});
     made(changed);requireWorkspaceView(s.view);hooks.refresh();refreshTaskEditorState();
     message(count?`Rescaled ${count} ${count===1?'subtask':'subtasks'}: each group now averages 1, from 0.5 to 1.5.`:'Nothing to rescale: the subtasks already average 1.');
    }));
   }else{
    button('Top level',GLYPH.top,()=>change(here=>move(s,{kind:'parent',parent:null},hooks,here)));
    const positionLabel=document.createElement('label');positionLabel.textContent='Position';const position=document.createElement('select');for(const [value,text]of [['parent','Inside parent'],['before','Before sibling'],['after','After sibling']]as const){const option=document.createElement('option');option.value=value;option.textContent=text;position.append(option);}position.value=placement;positionLabel.append(position);menu.append(positionLabel);
    const label=document.createElement('label');label.textContent='Find destination by title';const input=document.createElement('input');input.type='search';input.value=query;input.autocomplete='off';label.append(input);menu.append(label);
    const choices=document.createElement('div');menu.append(choices);
    const parents=()=>{choices.replaceChildren();const needle=searchNeedle(query),items=local.workspace.tasks.filter(t=>allowed.has(t.id)&&(!needle||searchFold(t.title).includes(needle))),result=pageSlice(items,page,30);page=result.page;
     for(const t of result.items){const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.classList.add('has-icon');b.innerHTML=GLYPH.task;b.append(Object.assign(document.createElement('span'),{textContent:t.title}));b.onclick=()=>{const to:OutlineDestination=placement==='parent'?{kind:'parent',parent:t.id}:{kind:placement,sibling:t.id};change(here=>move(s,to,hooks,here));};choices.append(b);}
     const status=document.createElement('p');status.setAttribute('role','status');status.textContent=`${result.total?result.start+1:0}–${result.end} of ${result.total} parents`;choices.append(status);
     for(const[label,delta,disabled]of [['Previous parents',-1,page===0],['Next parents',1,page+1===result.pages]]as const){const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.classList.add('has-icon');b.innerHTML=delta<0?GLYPH.back:GLYPH.next;b.append(Object.assign(document.createElement('span'),{textContent:label}));b.disabled=disabled;b.onclick=()=>{page+=delta;parents();fit();choices.querySelector<HTMLElement>('button:not(:disabled)')?.focus();};choices.append(b);}
    };position.onchange=()=>{placement=position.value as typeof placement;parents();fit();};input.oninput=()=>{query=input.value;page=0;parents();fit();};parents();
   }
   // commands.ts puts each item's keys on it (markKeys) before the menu is measured.
   if(level==='main')document.dispatchEvent(new CustomEvent<Element>('row-menu',{detail:menu}));
   fit();
  };
  menu.onkeydown=e=>{
   if(e.key==='Tab'){
    const controls=[...menu.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled)')],index=controls.indexOf(document.activeElement as HTMLElement),next=index+(e.shiftKey?-1:1);e.preventDefault();
    if(next>=0&&next<controls.length)controls[next].focus({preventScroll:true});else close();return;
   }
   if(e.key==='ArrowLeft'&&level!=='main'&&!(e.target instanceof HTMLInputElement)){e.preventDefault();level='main';paint();fit();focusFirst();return;}
   if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return;
   const buttons=[...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')],i=buttons.indexOf(document.activeElement as HTMLButtonElement);
   let next:number|undefined;if(e.key==='ArrowDown')next=(i+1)%buttons.length;else if(e.key==='ArrowUp')next=(i-1+buttons.length)%buttons.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=buttons.length-1;
   if(next!==undefined){e.preventDefault();buttons[next]?.focus({preventScroll:true});}
  };
  paint();menu.showPopover();fit();focusFirst();
 };
 let held=false;
 nav.oncontextmenu=e=>{const target=e.target as HTMLElement,row=target.closest<HTMLElement>('[data-outline-task]');if(held){e.preventDefault();return;}if(row){e.preventDefault();if(touched&&holdRow(row.dataset.outlineTask!)){held=true;return;}open(row,target.closest<HTMLElement>('button')??row.querySelector<HTMLElement>('[data-task]')!,{x:e.clientX,y:e.clientY});}};
 const signal=bindingSignal(nav);
 // A long touch on a twisty opens its menu where the browser sends no contextmenu for it; the click that ends the touch does not fold it.
 let hold=0,from:[number,number]|null=null;
 nav.addEventListener('pointerdown',e=>{
  clearTimeout(hold);held=false;const twisty=(e.target as Element).closest<HTMLElement>('[data-branch]');if(e.pointerType!=='touch'||!twisty)return;
  from=[e.clientX,e.clientY];hold=window.setTimeout(()=>{held=true;if(holdRow(twisty.closest<HTMLElement>('[data-outline-task]')!.dataset.outlineTask!))return;open(twisty.closest<HTMLElement>('[data-outline-task]')!,twisty,{x:e.clientX,y:e.clientY});},450);
 },{signal});
 nav.addEventListener('pointermove',e=>{if(e.pointerType==='touch'&&from&&Math.hypot(e.clientX-from[0],e.clientY-from[1])>10)clearTimeout(hold);},{signal});
 for(const kind of['pointerup','pointercancel'])nav.addEventListener(kind,()=>clearTimeout(hold),{signal});
 nav.addEventListener('click',e=>{if(held){held=false;e.preventDefault();e.stopPropagation();}},{signal,capture:true});
 nav.addEventListener('keydown',e=>{if(e.key!=='ContextMenu'&&!(e.shiftKey&&e.key==='F10'))return;const target=e.target as HTMLElement,row=target.closest<HTMLElement>('[data-outline-task]');if(row){e.preventDefault();e.stopPropagation();open(row,target);}}, {signal});
 // Rank view: Alt+Up / Alt+Down drops the row just above the row above or just below the row below, as a drag there would;
 // a priority-1 bookend counts as a step.
 // Captured before the row's own arrow keys, which move the selection.
 nav.addEventListener('keydown',e=>{
  const ranked=hooks.ranked(),target=e.target as HTMLElement;
  if(!ranked&&!hooks.fixed()||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing||e.key!=='ArrowUp'&&e.key!=='ArrowDown'||!target.matches('[data-task]'))return;
  e.preventDefault();e.stopPropagation();if(e.repeat||!current()||document.querySelector('dialog[open]'))return;
  if(!ranked){message(FIXED);return;}
  const id=target.dataset.task!,up=e.key==='ArrowUp';
  const place=(order:readonly string[])=>{const to=rankStep(order,rankValues(),id,up);if(to===null)message(up?'This task is already at the top.':'This task is already at the bottom.');return to;};
  try{const s=snapshot(id);act(s,here=>rank(s,ranked,place,hooks,here,true));}catch(err){error(err);}
 },{signal,capture:true});
 // A browser starts a drag from whatever row is under the press point when the drag begins, not when the press did.
 // Anything that moves the rows in between can bring a neighbour there, so the drag carries the row pressed.
 const press=(e:Event)=>{pressed=(e.target as Element).closest<HTMLElement>('[data-outline-task]')?.dataset.outlineTask;};
 nav.addEventListener('pointerdown',e=>{press(e);touched=e.pointerType==='touch';pressX=e.clientX;},{signal});
 // WebKit sends no pointerdown for the press after a drag, whose pointer it cancelled and never released.
 nav.addEventListener('mousedown',press,{signal});
 nav.querySelectorAll<HTMLButtonElement>('[data-task]').forEach(b=>{
  b.draggable=true;
  b.ondragstart=e=>{try{if(!current())return;drag=snapshot(pressed??b.dataset.task!);dismiss?.(false);carrying=(!touched)&&!hooks.ranked()&&!inNativeMode()&&bulkDragging(drag.id);
   // Marked a moment later, so the drag image still shows the rows as they were: a selection drag fades its rows, a touch drag hides the tick.
   const lifted=carrying?'.bulk-selected[data-outline-task]':touched?`[data-outline-task="${CSS.escape(drag.id)}"]`:'',mark=carrying?'data-outline-carried':'data-outline-lifted';
   if(touched&&!inNativeMode())startSlide(drag.id,pressX,hooks.levels());
   if(lifted&&!(sliding()))setTimeout(()=>nav.querySelectorAll(lifted).forEach(r=>r.setAttribute(mark,'')));
   carryTaskLink(e.dataTransfer!,drag.id);}catch(err){drag=undefined;e.preventDefault();error(err);}};
  b.ondragend=()=>{endSlide();drag=undefined;carrying=false;pressed=undefined;nav.querySelectorAll('[data-outline-drop],[data-outline-lifted],[data-outline-carried]').forEach(e=>{e.removeAttribute('data-outline-drop');e.removeAttribute('data-outline-lifted');e.removeAttribute('data-outline-carried');});};
 });
 for(const kind of['dragenter','dragover']as const)nav.addEventListener(kind,e=>{if(!sliding()||!current())return;overSlide(e);},{signal,capture:true});
nav.addEventListener('drop',e=>{if(!sliding())return;drag=undefined;if(current())dropSlide(e);else endSlide();},{signal,capture:true});
bindRowBar(nav,{menu:(row,origin,level)=>open(row,origin,undefined,level),ranked:()=>!!hooks.ranked(),
   move:(id,to,said)=>{try{const s=snapshot(id);act(s,here=>move(s,to,hooks,here,false,said));}catch(e){error(e);}},
   step:(id,up)=>{const ranked=hooks.ranked();if(!ranked)return;try{const s=snapshot(id);act(s,here=>rank(s,ranked,order=>rankStep(order,rankValues(),id,up),hooks,here));}catch(e){error(e);}}},signal);
 nav.querySelectorAll<HTMLElement>('[data-outline-task]').forEach(row=>{
  // The rank view has no parent drop: the upper half lands before the row, the lower half after it.
  const destination=(e:DragEvent):OutlineDestination=>{const id=row.dataset.outlineTask!,box=row.getBoundingClientRect(),fraction=(e.clientY-box.top)/box.height;if(hooks.ranked())return{kind:fraction<.5?'before':'after',sibling:id};return fraction<.22?{kind:'before',sibling:id}:fraction>.78?{kind:'after',sibling:id}:{kind:'parent',parent:id};};
  // WebKit sends a drop only to a target that has accepted the drag, and a drag that enters a new element is not followed by a dragover until the next mouse move.
  row.ondragenter=e=>{if(sliding())return;if(drag&&current())e.preventDefault();};
  row.ondragover=e=>{if(!drag||!current()||(sliding()))return;e.preventDefault();if(hooks.fixed())return;const to=destination(e);if(!(carrying&&row.classList.contains('bulk-selected')))row.dataset.outlineDrop=hooks.ranked()&&row.hasAttribute('data-rank-one')?'parent':to.kind;e.dataTransfer!.dropEffect='move';};
  row.ondragleave=()=>row.removeAttribute('data-outline-drop');
  row.ondrop=e=>{const s=drag,all=carrying;drag=undefined;carrying=false;row.removeAttribute('data-outline-drop');if(!s||!current())return;e.preventDefault();if(hooks.fixed()){message(FIXED);return;}if(e.dataTransfer?.getData(TASK_DRAG_TYPE)!==s.id||!all&&row.dataset.outlineTask===s.id)return;const to=destination(e),ranked=hooks.ranked();
   if(all){void bulkDrop(to).catch(error);return;}
   if(!ranked){act(s,here=>move(s,to,hooks,here,!phoneOutline()));return;}
   if(to.kind==='parent')return;
   const place=(shown:readonly string[])=>{const order=shown.filter(id=>id!==s.id);if(!order.includes(to.sibling))throw Error('The task you chose is no longer here, so nothing was moved.');return rowDrop(order,rankValues(),to.sibling,to.kind);};
   act(s,here=>rank(s,ranked,place,hooks,here));};
 });
 // The priority-1 bookends: above the top one is more than 1, below the bottom one less, between them exactly 1.
 nav.querySelectorAll<HTMLElement>('[data-rank-bookend]').forEach(bar=>{
  const to:RankTarget=bar.dataset.rankBookend==='top'?'above':bar.dataset.rankBookend==='bottom'?'below':'inside';
  bar.ondragenter=e=>{if(drag&&current())e.preventDefault();};
  bar.ondragover=e=>{if(!drag||!current())return;e.preventDefault();bar.dataset.outlineDrop=to;e.dataTransfer!.dropEffect='move';};
  bar.ondragleave=()=>bar.removeAttribute('data-outline-drop');
  bar.ondrop=e=>{const s=drag,ranked=hooks.ranked();drag=undefined;bar.removeAttribute('data-outline-drop');if(!s||!ranked||!current())return;e.preventDefault();if(e.dataTransfer?.getData(TASK_DRAG_TYPE)!==s.id)return;act(s,here=>rank(s,ranked,()=>to,hooks,here));};
 });
}
const bindings=new WeakMap<HTMLElement,AbortController>();
function bindingSignal(nav:HTMLElement):AbortSignal{bindings.get(nav)?.abort();const binding=new AbortController();bindings.set(nav,binding);return binding.signal;}
