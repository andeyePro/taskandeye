// Beta multi-select in the outline and the side panel's other orders, and the bar that edits every selected task at once.
// Cmd/Ctrl-click toggles a row, Shift-click selects a range, Cmd/Ctrl+A selects every row shown, Escape clears.
// A long touch on a row starts selecting, with a check on each row, and a tap on a row or its check then toggles it; in a phone's list a long
// touch selects the one row (row-bar.ts), whose menu has Select several.
// Each bar action is one edit of the workspace, so it syncs as any edit does; its notice offers one Undo for all of it.
import'../bulk-edit.css';
import{SELF}from'../participants';
import{keptText}from'../diary';
import{asksBeforeDelete}from'../task-delete';
import{type BulkResult,bulkAssign,bulkCompletion,bulkDeadline,bulkDelete,bulkEstimate,bulkMove,bulkMoveParents,bulkMoveTo,bulkPriority,bulkRestore,bulkRoots,bulkTags}from'../bulk-edit';
import{type Workspace,timestamp}from'../model';
import type{OutlineDestination}from'../outline-moves';
import{agentOf,personaName}from'../agent-exchange';
import{DEFAULT_PRIORITY,IMPORTANCE_ERROR,importanceNote,parseImportance}from'../decimal-priority';
import{metadata}from'../task-metadata';
import{searchFold,searchNeedle}from'../search-occurrences';
import{escapeHtml as esc}from'../plain-links';
import{AGENT_GLYPH}from'./agent-exchange';
import{orderGlyph}from'./bar-glyphs';
import{agentName}from'./agent-connections';
import{flushTaskEditor}from'./task-editor';
import{inNativeMode}from'./native-owner';
import{commit,core,local,render,requireWorkspaceView,saveDrafts,selected,workspaceView}from'./state';
import{error,message}from'./dom';
import{undoable,undoNotice}from'./undo';
import{recordStep,type Step}from'../undo-history';
import{FOCUS_ICON}from'./focus';
type ViewBar={html:(ids:readonly string[])=>string;run:(name:string,ids:readonly string[])=>Promise<void>};
type Hooks={rows:()=>readonly string[];refresh:()=>void;focus:(id:string)=>void;bar?:ViewBar;hold?:(id:string)=>boolean};
// The task card's icons, Assign's choices and quick dates come from task-properties.ts, which hands them over as it
// loads: importing it here would bundle its stylesheets ahead of the outline's and change which rules win.
type Parts=Pick<typeof import('./task-properties'),'PI'|'assignable'>&{quickDate:(days:number)=>number};
let parts:Parts;
export function provideBulkParts(p:Parts):void{parts=p;}
type Panel='priority'|'assign'|'deadline'|'estimate'|'tags'|'move'|'delete';
// Before an iPhone lifts a held row to drag it, at about half a second.
const LONG_PRESS=350;
let chosen=new Set<string>(),anchor:string|null=null,picking=false,scope='',panel:Panel|null=null,moveQuery='',hooks:Hooks|undefined;
// A selection belongs to one workspace on screen: another workspace, or a replaced one, starts with none.
function current():void{const now=JSON.stringify([workspaceView,local?.workspace.id]);if(now!==scope){scope=now;chosen=new Set();anchor=null;picking=false;panel=null;}}
export function bulkSelected(id:string):boolean{current();return chosen.has(id);}
export function bulkPicking():boolean{current();return picking;}
// Rows chosen, or a choosing begun: a reload would drop them.
export function bulkHolding():boolean{current();return chosen.size>0||picking;}
export function keepShown(ids:readonly string[]):void{current();const shown=new Set(ids),before=chosen.size;chosen=new Set([...chosen].filter(id=>shown.has(id)));if(anchor&&!shown.has(anchor))anchor=null;if(before&&!chosen.size)picking=false;}
const plural=(n:number)=>`${n} task${n===1?'':'s'}`;
function changed(focus?:string):void{hooks?.refresh();if(focus)hooks?.focus(focus);paint(true);}
function clear():void{chosen=new Set();anchor=null;picking=false;panel=null;}
function clearBulk():void{current();if(!chosen.size&&!picking)return;clear();changed();}
export function bulkToggle(id:string):void{current();if(chosen.has(id))chosen.delete(id);else chosen.add(id);anchor=id;changed(id);}
// The rows chosen, in the order chosen.
export function bulkChosen():string[]{current();return[...chosen];}
// Choosing several begins with one, as from a row's menu on a phone.
export function bulkStart(id:string):void{current();picking=true;chosen=new Set([id]);anchor=id;changed(id);}
export function bulkAdd(ids:readonly string[]):void{current();chosen=new Set([...chosen,...ids]);changed();}
// A press on a row: true when it changed the selection rather than opening the task.
export function bulkClick(e:MouseEvent,id:string):boolean{
 current();const rows=hooks?.rows()??[];
 if(e.shiftKey&&!e.altKey){
  const from=anchor??(selected&&rows.includes(selected)?selected:id),[a,b]=[rows.indexOf(from),rows.indexOf(id)].sort((x,y)=>x-y);
  if(a<0)return false;anchor=from;chosen=new Set([...(e.metaKey||e.ctrlKey?chosen:[]),...rows.slice(a,b+1)]);changed(id);return true;
 }
 if(e.metaKey||e.ctrlKey||picking){
  // The task already open counts as selected when a second one is added to it.
  if(!chosen.size&&!picking&&selected&&selected!==id&&rows.includes(selected))chosen.add(selected);
  if(chosen.has(id))chosen.delete(id);else chosen.add(id);anchor=id;changed(id);return true;
 }
 if(chosen.size)clear();
 return false;
}
// A drag from one of several selected rows carries them all; the drop is one Move to.
export function bulkDragging(id:string):boolean{current();return chosen.size>=2&&chosen.has(id);}
// A drop that changes nothing says nothing, as one row dropped in place does.
export async function bulkDrop(to:OutlineDestination):Promise<void>{
 if(bulkMoveTo(local.workspace,[...chosen],to).changed)await apply((w,ids)=>bulkMoveTo(w,ids,to),n=>`Moved ${plural(n)}.`,'[data-bulk-panel="move"]');
}
const bindings=new WeakMap<HTMLElement,AbortController>();
let timer=0,start:[number,number,number]|null=null,swallow=false,undo:{id:string;chosen:Set<string>;anchor:string|null;picking:boolean;moved:boolean}|null=null;
const cancel=()=>{clearTimeout(timer);start=null;};
const pick=(id:string)=>{cancel();swallow=true;if(hooks?.hold?.(id))return;undo={id,chosen:new Set(chosen),anchor,picking,moved:false};picking=true;chosen.add(id);anchor=id;changed(id);};
const restore=()=>{if(!undo?.moved)return;({chosen,anchor,picking}=undo);undo=null;changed();};
export function bindBulkRows(nav:HTMLElement,h:Hooks):void{
 hooks=h;current();mountBar();
 bindings.get(nav)?.abort();const binding=new AbortController(),signal=binding.signal;bindings.set(nav,binding);
 nav.addEventListener('keydown',e=>{
  const row=(e.target as HTMLElement).closest<HTMLElement>('[data-task]');
  if(e.key.toLowerCase()==='a'&&(e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&!e.isComposing){e.preventDefault();chosen=new Set(h.rows());changed(row?.dataset.task);return;}
  if(e.key==='Escape'&&(chosen.size||picking)){e.preventDefault();e.stopPropagation();clear();changed(row?.dataset.task);}
 },{signal});
 // A long touch selects the row; the click or menu the same touch ends with does nothing more.
 nav.addEventListener('pointerdown',e=>{
  cancel();swallow=false;undo=null;const row=(e.target as Element).closest<HTMLElement>('[data-task]');if(e.pointerType!=='touch'||!row)return;
  start=[e.clientX,e.clientY,e.pointerId];timer=window.setTimeout(()=>pick(row.dataset.task!),LONG_PRESS);
  // A redraw can take the row out of the page mid-touch; the touch's end may then go to it alone, never reaching nav.
  // The same listener added again to one row is not added twice.
  for(const kind of['pointerup','pointercancel'])row.addEventListener(kind,cancel);
 },{signal});
 // Only the touch's own moves count: WebKit sends a mouse move after a layout change, from wherever the mouse last was.
 nav.addEventListener('pointermove',e=>{if(start&&e.pointerId===start[2]&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>10)cancel();},{signal});
 for(const kind of['pointerup','pointercancel'])nav.addEventListener(kind,cancel,{signal});
 // A long touch that becomes a drag selects nothing: once the drag leaves its row, the drop or the drag's end puts the
 // selection back as it was. Lifted on its own row, the drag leaves the row selected. The drag's end goes to the row it
 // started from, which a redraw mid-drag can have taken out of the page, so the row itself hears it.
 nav.addEventListener('dragstart',e=>{const row=(e.target as Element).closest<HTMLElement>('[data-outline-task]');if(start&&row&&hooks?.hold)pick(row.dataset.outlineTask!);else cancel();(e.target as Element).addEventListener('dragend',restore);},{signal});
 nav.addEventListener('dragover',e=>{if(undo&&(e.target as Element).closest<HTMLElement>('[data-outline-task]')?.dataset.outlineTask!==undo.id)undo.moved=true;},{signal});
 nav.addEventListener('drop',restore,{signal});
 nav.addEventListener('contextmenu',e=>{
  const row=(e.target as Element).closest<HTMLElement>('[data-task]');
  if(start&&row){e.preventDefault();e.stopPropagation();pick(row.dataset.task!);}else if(swallow||picking){e.preventDefault();e.stopPropagation();}
 },{signal,capture:true});
 // The check beside a row is not a button: a tap on it toggles the row, as a tap on the row does.
 nav.addEventListener('click',e=>{
  if(swallow){swallow=false;e.preventDefault();e.stopPropagation();return;}
  const check=(e.target as Element).closest('.bulk-check');if(check)bulkToggle(check.closest<HTMLElement>('[data-outline-task]')!.dataset.outlineTask!);
 },{signal,capture:true});
 // Shift-click selects rows, not their text.
 nav.addEventListener('mousedown',e=>{if(e.shiftKey&&(e.target as Element).closest('[data-task]'))e.preventDefault();},{signal});
}
// Escape outside the outline clears too, once nothing nearer (a dialog, a menu, a popover) takes it.
if(typeof document!=='undefined')document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented||!(chosen.size||picking)||document.querySelector('dialog[open],#outline-context-menu,:is(.task-properties,.row-edit)>.property-popover:not([hidden])'))return;
 const target=e.target as HTMLElement;if(target.closest?.('input,textarea,select,[contenteditable]')&&!bar.contains(target))return;
 e.preventDefault();clearBulk();
});

export const icon=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
const I={complete:icon('<path d="M4 10.5l4 4 8-9"/>'),reopen:icon('<path d="M4 10a6 6 0 1 1 1.8 4.3M4 15.5V12h3.5"/>'),move:icon('<path d="M5 3v8a3 3 0 0 0 3 3h8M13 11l3 3-3 3"/>'),search:icon('<circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4"/>')};
export const menuIcon=(name:keyof typeof I):string=>I[name];
const bar=typeof document==='undefined'?null!:document.createElement('div');
let painted='',lastFocus:HTMLElement|null=null;
const tasks=()=>local.workspace.tasks.filter(t=>chosen.has(t.id));
const action=(name:string,glyph:string,label:string)=>`<button type="button" data-bulk="${name}" aria-label="${label}" title="${label}">${glyph}</button>`;
const opener=(name:Panel,glyph:string,label:string,extra='')=>`<button type="button" class="${extra}" data-bulk-panel="${name}" aria-controls="bulk-panel-${name}" aria-expanded="${panel===name}" aria-label="${label}" title="${label}">${glyph}</button>`;
const segment=(attr:string,value:string,name:string,content:string)=>`<button type="button" ${attr}="${esc(value)}" title="${esc(name)}">${content}</button>`;
const foot=(remove:string)=>`<div class="property-foot"><button type="button" class="property-remove" data-bulk-remove aria-label="${remove}" title="${remove}">${parts.PI.trash}</button></div>`;
function moveChoices(w:Workspace):string{
 const allowed=bulkMoveParents(w,[...chosen]),needle=searchNeedle(moveQuery),places=w.tasks.filter(t=>allowed.has(t.id)&&(!needle||searchFold(t.title).includes(needle))).slice(0,30);
 return [`<button type="button" data-bulk-parent="">Top level</button>`,...places.map(t=>`<button type="button" data-bulk-parent="${esc(t.id)}">${esc(t.title||'Untitled task')}</button>`)].join('');
}
// The agent the chosen tasks all go to, by name, or its persona's name when they go to different connections of it.
const bulkAgentName=(p:string)=>{const names=new Set(tasks().map(t=>agentName(p,t.id)));return names.size===1?[...names][0]:personaName(p);};
function body(w:Workspace,name:Panel):string{
 const n=chosen.size;
 if(name==='priority')return w.priorityPolicy==='decimal-v1'?`<div class="property-segments" role="group" aria-label="Importance"><input id="bulk-priority" type="text" inputmode="text" autocomplete="off" placeholder="${DEFAULT_PRIORITY}" aria-label="Importance" title="Bigger comes first. 0 is no importance."></div>${foot('Remove importance')}`
  :`<div class="property-segments" role="group" aria-label="Importance">${([['1',parts.PI.now,'Now'],['2',parts.PI.priority,'Next'],['3',parts.PI.later,'Later']]as const).map(([value,glyph,label])=>segment('data-bulk-priority',value,label,`${glyph}<span>${label}</span>`)).join('')}</div>`;
 if(name==='assign'){const me=w.personal?.humanId??'',choices:[string,string,string][]=[[me,parts.PI.person,SELF],...(w.personal?[['',parts.PI.nobody,'Nobody']as [string,string,string]]:[]),...parts.assignable(w).map(p=>['agent:'+p,AGENT_GLYPH[p],bulkAgentName(p)]as [string,string,string])];
  return `<div class="property-segments" role="group" aria-label="Assign to">${choices.map(([value,glyph,label])=>segment('data-bulk-assign',value,label,`${glyph}<span>${esc(label)}</span>`)).join('')}</div>`;}
 if(name==='deadline')return `<div class="date-pick"><div class="property-segments" role="group" aria-label="Quick dates">${([[0,'Today'],[1,'Tomorrow'],[7,'Next week']]as const).map(([days,label])=>segment('data-bulk-date',String(days),label,label)).join('')}</div><details class="date-more"><summary aria-label="Choose a date" title="Choose a date">…</summary><div class="date-field">${parts.PI.deadline}<input id="bulk-due" type="datetime-local" aria-label="Deadline"></div></details></div>${foot('Remove deadline')}`;
 if(name==='estimate')return `<div class="property-segments" role="group" aria-label="Estimate">${[5,15,30,60].map(m=>segment('data-bulk-estimate',String(m),`${m} minutes`,String(m))).join('')}<input id="bulk-estimate" type="number" min="1" max="1000000" placeholder="min" aria-label="Minutes" title="Minutes"></div>${foot('Remove estimate')}`;
 if(name==='tags'){const tags=[...new Set(tasks().flatMap(t=>(metadata(t).tags??[]).filter(tag=>agentOf(tag)===null)))];
  return `<div class="tag-editor">${tags.map(tag=>`<span class="tag-chip"><span>${esc(tag)}</span><button type="button" data-bulk-untag="${esc(tag)}" aria-label="Remove tag ${esc(tag)}" title="Remove tag">${parts.PI.remove}</button></span>`).join('')}<input id="bulk-tag" aria-label="Add tag" placeholder="Add tag" autocomplete="off"></div>`;}
 if(name==='move')return `<div class="task-picker"><div class="picker-search">${I.search}<input id="bulk-move-filter" type="search" value="${esc(moveQuery)}" placeholder="Search" aria-label="Find a place" autocomplete="off"></div><div class="parent-list" role="group" aria-label="Move to">${moveChoices(w)}</div></div>`;
 const kept=keptText(w,[...chosen],'delete'),branches=bulkRoots(w,[...chosen]).some(id=>w.tasks.some(t=>t.parent===id));
 return `<section class="lifecycle-choice"><p class="lifecycle-question">Delete ${plural(n)}${branches?' and everything under them':''}?</p>${kept?`<p data-diary-kept>${kept}</p>`:''}<div class="lifecycle-buttons"><button type="button" class="plain" data-bulk-cancel>Cancel</button><button type="button" class="destructive-fill" data-bulk="delete">Delete</button></div></section>`;
}
const LABELS:Record<Panel,string>={priority:'Importance',assign:'Assign',deadline:'Deadline',estimate:'Estimate',tags:'Tags',move:'Move to',delete:'Delete'};
function barHtml():string{
 if(hooks?.bar)return `<span class="bulk-count" role="status">${chosen.size}<span class="visually-hidden"> selected</span></span><div class="bulk-actions" role="group" aria-label="Decide selected lines">${hooks.bar.html([...chosen])}</div>${action('clear',parts.PI.remove,'Clear selection')}`;
 const w=local.workspace,n=chosen.size,agents=parts.assignable(w).length>0;
 if(panel==='assign'&&!agents)panel=null;
 return `<span class="bulk-count" role="status">${n}<span class="visually-hidden"> selected</span></span><div class="bulk-actions" role="group" aria-label="Change selected tasks">${action('complete',I.complete,'Complete')}${action('reopen',I.reopen,'Reopen')}${action('focus',icon(FOCUS_ICON),'Focus on these')}${opener('priority',orderGlyph('importance'),'Importance')}${agents?opener('assign',parts.PI.person,'Assign'):''}${opener('deadline',parts.PI.deadline,'Deadline')}${opener('estimate',parts.PI.estimate,'Estimate')}${opener('tags',parts.PI.tag,'Tags')}${opener('move',I.move,'Move to')}${opener('delete',parts.PI.trash,'Delete','destructive')}</div>${action('clear',parts.PI.remove,'Clear selection')}${panel&&n?`<div id="bulk-panel-${panel}" class="property-popover" role="dialog" aria-label="${LABELS[panel]}">${body(w,panel)}</div>`:''}`;
}
// The bar is one element kept across renders, so an open popover keeps its typing and focus through a background redraw.
function paint(force=false):void{
 if(!bar)return;const shown=chosen.size>=(hooks?.bar?1:2)||picking;bar.hidden=!shown;
 if(!shown){panel=null;painted='';bar.replaceChildren();return;}
 const typing=bar.contains(document.activeElement)&&(document.activeElement as HTMLElement).matches('input');
 const html=barHtml();if(html===painted||typing&&!force)return;painted=html;bar.innerHTML=html;
}
function mountBar():void{
 if(!bar)return;const shell=document.querySelector('.workspace-shell');if(!shell)return;
 if(!bar.id)setupBar();
 const lost=!bar.isConnected&&(document.activeElement===document.body||!document.activeElement);
 if(bar.parentElement!==shell)shell.append(bar);paint();
 if(lost&&lastFocus&&bar.contains(lastFocus))lastFocus.focus({preventScroll:true});
}
function open(name:Panel|null):void{
 panel=panel===name?null:name;if(name==='move'&&panel)moveQuery='';paint(true);
 if(!panel){bar.querySelector<HTMLElement>(`[data-bulk-panel="${name}"]`)?.focus({preventScroll:true});return;}
 const popover=bar.querySelector<HTMLElement>('.property-popover');
 popover?.querySelector<HTMLElement>('input:not([type=hidden]),button')?.focus({preventScroll:true});
}
// Undo of a change to several tasks opens none of them: on a phone that would leave the list.
const several=(step:Step|null):Step|null=>step&&{...step,target:null};
async function apply(edit:(w:Workspace,ids:readonly string[])=>BulkResult,say:(n:number)=>string,back:string):Promise<void>{
 if(inNativeMode())throw Error('Change Mac app tasks one at a time.');
 const ids=[...chosen],view=workspaceView;if(!ids.length)return;
 await flushTaskEditor();await saveDrafts();
 let before:Workspace|undefined,result:BulkResult|undefined,step:Step|null=null;
 const label=()=>{const said=say(result!.changed);return said[0]!.toLowerCase()+said.slice(1).replace(/\.$/,'');};
 const saved=await undoable(label,ids[0]!,current=>{before=structuredClone(current.workspace);result=edit(current.workspace,ids);return result.changed?{...current,workspace:result.workspace,dirty:true}:null;},
  {publish:true,commit:{view},step:(was,now)=>step=result!.deleted?{label:label(),target:result!.deleted.roots[0]!,tasks:[],deleted:result!.deleted}:several(recordStep(was,now,label(),ids[0]!,undefined,true))});
 requireWorkspaceView(view);panel=null;render();
 if(!bar.hidden)bar.querySelector<HTMLElement>(back)?.focus({preventScroll:true});
 const skipped=result!.skipped?` ${result!.skipped} still ${result!.skipped===1?'has':'have'} open steps.`:'';
 if(!result!.changed){message(skipped?skipped.trim():'Nothing changed.');return;}
 const text=say(result!.changed)+skipped,done=step as Step|null;
 if(done&&!done.blocked)undoNotice(text);else offerUndo(text,before!,saved.workspace,view);
}
// One notice, one Undo, for the whole change; it puts every task back while nothing has changed since. It leaves after 10 s.
// `more`: a second button beside Undo, which stays twice as long.
export function offerUndo(text:string,before:Workspace,after:Workspace,view:string,more?:{label:string;run:()=>void}):void{
 const actions=document.createElement('div');actions.className='next-prompt-actions';actions.innerHTML='<button type="button" id="bulk-undo">Undo</button>';
 actions.firstElementChild!.addEventListener('click',()=>{message('');void commit(current=>{
  if(JSON.stringify(current.workspace)!==JSON.stringify(after))throw Error('These tasks have changed since, so Undo is no longer available.');
  return{...current,workspace:bulkRestore(before,current.workspace),dirty:true};
 },true,{view}).then(()=>{requireWorkspaceView(view);render();message('Changes undone.');}).catch(error);});
 if(more){const b=document.createElement('button');b.type='button';b.textContent=more.label;b.onclick=more.run;actions.append(b);}
 message(text,{actions,ms:more?20000:10000});
}
function setupBar():void{
 bar.id='bulk-bar';bar.className='bulk-bar';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','Selected tasks');
 bar.addEventListener('focusin',e=>{lastFocus=e.target as HTMLElement;});
 // Focus goes back to the bar button the change came from.
 let origin='';
 const run=(edit:(w:Workspace,ids:readonly string[])=>BulkResult,say:(n:number)=>string)=>void apply(edit,say,panel?`[data-bulk-panel="${panel}"]`:origin).catch(error);
 bar.addEventListener('click',e=>{
  const target=e.target as Element,button=target.closest<HTMLButtonElement>('button');if(!button||button.disabled)return;
  const d=button.dataset;origin=`[data-bulk="${d.bulk}"]`;
  if(d.bulkPanel==='delete'&&panel!=='delete'&&!asksBeforeDelete(local.workspace,[...chosen])){run(bulkDelete,n=>`Deleted ${plural(n)}.`);return;}
  if(d.bulkPanel){open(d.bulkPanel as Panel);return;}
  if(d.bulkCancel!==undefined){open('delete');return;}
  if(d.bulk==='clear'){clearBulk();return;}
  if(d.bulkView&&hooks?.bar){void hooks.bar.run(d.bulkView,[...chosen]).catch(error);return;}
  // Focus on these: the sheet (app/focus.ts) asks for the end and starts it; the selection has done its work.
  if(d.bulk==='focus'){const ids=[...chosen];clearBulk();document.dispatchEvent(new CustomEvent('focus-tasks',{detail:ids}));return;}
  if(d.bulk==='complete')run((w,ids)=>bulkCompletion(core,w,ids,false),n=>`Completed ${plural(n)}.`);
  else if(d.bulk==='reopen')run((w,ids)=>bulkCompletion(core,w,ids,true),n=>`Reopened ${plural(n)}.`);
  else if(d.bulk==='delete')run(bulkDelete,n=>`Deleted ${plural(n)}.`);
  else if(d.bulkPriority)run((w,ids)=>bulkPriority(w,ids,Number(d.bulkPriority) as 1|2|3),n=>`Importance set on ${plural(n)}.`);
  else if(d.bulkAssign!==undefined)run((w,ids)=>bulkAssign(w,ids,d.bulkAssign||null),n=>`Assigned ${plural(n)}.`);
  else if(d.bulkDate)run((w,ids)=>bulkDeadline(w,ids,parts.quickDate(Number(d.bulkDate))),n=>`Deadline set on ${plural(n)}.`);
  else if(d.bulkEstimate)run((w,ids)=>bulkEstimate(w,ids,Number(d.bulkEstimate)),n=>`Estimate set on ${plural(n)}.`);
  else if(d.bulkUntag!==undefined){const tag=d.bulkUntag;run((w,ids)=>bulkTags(w,ids,tag,false),n=>`Tag removed from ${plural(n)}.`);}
  else if(d.bulkParent!==undefined){const parent=d.bulkParent||null;run((w,ids)=>bulkMove(w,ids,parent),n=>`Moved ${plural(n)}.`);}
  else if(d.bulkRemove!==undefined){
   if(panel==='priority')run((w,ids)=>bulkPriority(w,ids,DEFAULT_PRIORITY),n=>`Importance removed from ${plural(n)}.`);
   else if(panel==='deadline')run((w,ids)=>bulkDeadline(w,ids,null),n=>`Deadline removed from ${plural(n)}.`);
   else if(panel==='estimate')run((w,ids)=>bulkEstimate(w,ids,15),n=>`Estimate removed from ${plural(n)}.`);
  }
 });
 bar.addEventListener('change',e=>{
  const input=e.target as HTMLInputElement;
  if(input.id==='bulk-due'){const due=input.value?new Date(input.value).getTime():NaN;if(!timestamp(due)){input.setAttribute('aria-invalid','true');return;}run((w,ids)=>bulkDeadline(w,ids,due),n=>`Deadline set on ${plural(n)}.`);}
  else if(input.id==='bulk-estimate'){const minutes=Number(input.value);if(!Number.isInteger(minutes)||minutes<1||minutes>1000000){input.setAttribute('aria-invalid','true');return;}run((w,ids)=>bulkEstimate(w,ids,minutes),n=>`Estimate set on ${plural(n)}.`);}
 });
 bar.addEventListener('input',e=>{const input=e.target as HTMLInputElement;if(input.id!=='bulk-move-filter')return;moveQuery=input.value;const list=bar.querySelector('.parent-list');if(list)list.innerHTML=moveChoices(local.workspace);painted=barHtml();});
 bar.addEventListener('keydown',e=>{
  const input=e.target as HTMLInputElement;
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(panel)open(panel);else clearBulk();return;}
  if(e.key!=='Enter'||e.isComposing)return;
  if(input.id==='bulk-priority'){e.preventDefault();const parsed=input.value.trim()===''?{value:DEFAULT_PRIORITY,calculation:false}:parseImportance(input.value);if(parsed===null){input.setAttribute('aria-invalid','true');error(Error(IMPORTANCE_ERROR));return;}const value=parsed.value,typed=input.value;run((w,ids)=>bulkPriority(w,ids,value),n=>parsed.calculation?`${importanceNote(typed,value)} (${plural(n)})`:`Importance set on ${plural(n)}.`);}
  else if(input.id==='bulk-tag'){e.preventDefault();const tag=input.value.trim();if(tag)run((w,ids)=>bulkTags(w,ids,tag,true),n=>`Tagged ${plural(n)}.`);}
 });
 // A press outside the bar closes its popover.
 document.addEventListener('pointerdown',e=>{if(panel&&!bar.contains(e.target as Node)){panel=null;paint(true);}});
}
