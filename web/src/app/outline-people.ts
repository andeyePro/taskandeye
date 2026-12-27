import{aiHidden,mentionsAi}from'../hide-ai';
import{SELF}from'../participants';
import{NO_PEOPLE_FILTER,UNAVAILABLE,filtering,type PeopleFilter}from'../outline-filters';
import{nextWaits,type NextWait}from'../priority-navigation';
import{sharedNow}from'../share-work';
import{currentStrategy}from'../strategy';
import type{Task}from'../model';
import{completedLabel}from'../completed-window';
import{escapeHtml as esc}from'../plain-links';
import{personaName}from'../agent-exchange';
import{AGENT_GLYPH,PERSON_GLYPH,participantAvatar,peopleOf}from'./agent-exchange';
import{ownerShown,participantsShown}from'./agent-connections';
import{completedWindow,core,local,outlineMode,peopleFilter,setPeopleFilter}from'./state';
import{unkeptOwnerTasks}from'./agent-exchange';
import{nextConversation}from'./browser-agent-connection';
import{taskEditorDraftIDs}from'./task-editor';
import{reopenOutlineMenu}from'./outline-menu';
const NOBODY='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="6.5" r="3"/><path d="M4 17c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M3 3l14 14"/></svg>';
const FUNNEL='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 4.5h13l-5 6v5l-3-1.5v-3.5z"/></svg>';
let open=false;
function person(key:string):{name:string;picture:string}{
 if(key==='owner')return {name:SELF,picture:participantAvatar(ownerShown())};
 if(key==='nobody')return {name:'Nobody',picture:`<span class="reply-avatar" aria-hidden="true">${NOBODY}</span>`};
 const shown=participantsShown().find(s=>s.id===key),persona=key.startsWith('agent:')?key.slice(6):shown?.persona;
 return {name:shown?.name??(persona?personaName(persona):'Agent'),picture:shown?participantAvatar(shown):`<span class="reply-avatar" aria-hidden="true">${persona?AGENT_GLYPH[persona]??PERSON_GLYPH:PERSON_GLYPH}</span>`};
}
// Each filter's people, in the order they are listed; a choice still made for someone no longer listed stays, so it can be undone.
function choices():{setBy:string[];assignedTo:string[]}{
 const people=local.workspace.tasks.map(peopleOf),agents=(keys:Iterable<string>)=>[...new Set(keys)].filter(k=>k!=='owner'&&k!=='nobody'&&k!=='other');
 return {
  setBy:['owner',...agents([...people.map(p=>p.setBy),...peopleFilter.setBy])],
  assignedTo:['owner',...local.workspace.personal?['nobody']:[],...agents([...participantsShown().slice(1).map(s=>s.id),...people.map(p=>p.assignedTo),...peopleFilter.assignedTo])],
 };
}
const said=(key:string)=>key==='owner'?SELF:key==='nobody'?'nobody':person(key).name;
const hidden=(f:PeopleFilter)=>UNAVAILABLE.filter(u=>f.unavailable?.includes(u.key));
const words=(f:PeopleFilter)=>[f.setBy.length?`set by ${f.setBy.map(said).join(' or ')}`:'',f.assignedTo.length?`assigned to ${f.assignedTo.map(said).join(' or ')}`:'',hidden(f).length===UNAVAILABLE.length?'available now':hidden(f).length?`hiding ${hidden(f).map(u=>u.label.toLowerCase()).join(' or ')}`:''].filter(Boolean);
const VIEW_NAMES:Record<string,string>={'not-completed':'Open',all:'All',completed:'Completed',priority:'Open by Priority',importance:'Open by Importance',urgency:'Open by Urgency',blocked:'Blocked'};
// The menu button's name while a filter is on: the view, then what is filtered ("Open, set by Claude, assigned to you").
export function peopleTitle():string|undefined{
 const mode=outlineMode();if(!filtering(peopleFilter)||mode==='review')return undefined;
 return [mode==='completed-today'?completedLabel(completedWindow):VIEW_NAMES[mode],...words(peopleFilter)].join(', ');
}
export const peopleFiltering=():boolean=>peopleTitle()!==undefined;
type Node='set-by'|'assigned-to'|'available';
const NODES:Record<Node,string>={'set-by':'Set by','assigned-to':'Assigned to',available:'Available'};
const ORDER:Node[]=['set-by','assigned-to','available'];
const BOX='<svg class="filter-box" viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3" width="14" height="14" rx="3.5"/><path class="tick" d="M6.8 10.2l2.2 2.2 4.2-4.6"/><path class="dash" d="M6.8 10h6.4"/></svg>';
const PIN='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 3.5h5l-.8 4.5 2.8 2.7H5.5L8.3 8zM10 10.7v5.8"/></svg>';
const CHEVRON='<svg class="people-chevron" viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5"/></svg>';
const PINS_KEY='taskandeye-filter-pins-v1';
const expanded=new Set<Node>();
let pins:string[]|undefined;
const pinned=():string[]=>{
 if(!pins){pins=[];try{const stored=JSON.parse(localStorage.getItem(PINS_KEY)??'[]');if(Array.isArray(stored))pins=stored.filter((k):k is string=>typeof k==='string');}catch{/* No pins kept. */}}
 return pins;
};
function setPinned(key:string):void{
 const list=pinned();pins=list.includes(key)?list.filter(k=>k!==key):[...list,key];
 try{localStorage.setItem(PINS_KEY,JSON.stringify(pins));}catch{/* Kept for this page only. */}
}
type Option={key:string;name:string;picture:string};
const chosenOf=(f:PeopleFilter,n:Node):readonly string[]=>n==='set-by'?f.setBy:n==='assigned-to'?f.assignedTo:f.unavailable??[];
const withChosen=(f:PeopleFilter,n:Node,list:readonly string[]):PeopleFilter=>n==='set-by'?{...f,setBy:list}:n==='assigned-to'?{...f,assignedTo:list}:{...f,unavailable:list};
function optionsOf(n:Node):Option[]{
 if(n==='available')return UNAVAILABLE.filter(u=>!aiHidden()||!mentionsAi(u.label)).map(u=>({key:u.key,name:u.label,picture:''}));
 const c=choices();return (n==='set-by'?c.setBy:c.assignedTo).map(key=>({key,...person(key)}));
}
function stateOf(f:PeopleFilter,n:Node):'true'|'false'|'mixed'{
 const keys=optionsOf(n).map(o=>o.key),on=keys.filter(k=>chosenOf(f,n).includes(k)).length;
 return !on?'false':on===keys.length?'true':'mixed';
}
const tickAll=(f:PeopleFilter,n:Node):PeopleFilter=>withChosen(f,n,stateOf(f,n)==='true'?[]:optionsOf(n).map(o=>o.key));
const flipOne=(f:PeopleFilter,n:Node,key:string):PeopleFilter=>withChosen(f,n,chosenOf(f,n).includes(key)?chosenOf(f,n).filter(k=>k!==key):[...chosenOf(f,n),key]);
// A pin is "set-by:<person>", "assigned-to:<person>", "available:<reason>" or "available" for the whole parent.
function pinTarget(key:string):{node:Node;option?:string;label:string}|undefined{
 const [head,...rest]=key.split(':'),n=ORDER.find(n=>n===head),value=rest.join(':');if(!n)return undefined;
 if(n==='available'){if(!value)return {node:n,label:NODES[n]};const u=UNAVAILABLE.find(u=>u.key===value);return u&&{node:n,option:value,label:`${NODES[n]}: ${u.label}`};}
 return value?{node:n,option:value,label:`${NODES[n]}: ${person(value).name}`}:undefined;
}
const pinState=(key:string):'true'|'false'|'mixed'=>{const t=pinTarget(key);return !t?'false':t.option===undefined?stateOf(peopleFilter,t.node):chosenOf(peopleFilter,t.node).includes(t.option)?'true':'false';};
const pinFlip=(f:PeopleFilter,key:string):PeopleFilter=>{const t=pinTarget(key);return !t?f:t.option===undefined?tickAll(f,t.node):flipOne(f,t.node,t.option);};
const pinButton=(key:string,label:string,on:boolean)=>`<button type="button" role="menuitemcheckbox" tabindex="-1" class="filter-pin" aria-checked="${on}" data-pin="${esc(key)}" aria-label="${esc(on?`Remove from main menu: ${label}`:`Show in main menu: ${label}`)}" title="${on?'Remove from main menu':'Show in main menu'}">${PIN}</button>`;
function pinnedRows():string{
 const rows=pinned().flatMap(key=>{const t=pinTarget(key);return t?[`<div class="filter-row"><button type="button" role="menuitemcheckbox" tabindex="-1" class="filter-option" aria-checked="${pinState(key)}" data-pinned="${esc(key)}">${BOX}<span>${esc(t.label)}</span></button>${pinButton(key,t.label,true)}</div>`]:[];});
 return rows.length?rows.join('')+'<div role="separator"></div>':'';
}
function branch(n:Node):string{
 const name=NODES[n],state=stateOf(peopleFilter,n),set=chosenOf(peopleFilter,n).length>0,open=expanded.has(n),attr={'set-by':'data-set-by','assigned-to':'data-assigned-to',available:'data-unavailable'}[n];
 const options=optionsOf(n).map(o=>{
  const on=chosenOf(peopleFilter,n).includes(o.key),label=n==='available'?`Hide ${o.name.toLowerCase()}`:`${name} ${o.name}`;
  return `<div class="filter-row"><button type="button" role="menuitemcheckbox" tabindex="-1" class="filter-option" aria-checked="${on}" ${attr}="${esc(o.key)}" aria-label="${esc(label)}">${BOX}${o.picture}<span>${esc(o.name)}</span></button>${pinButton(`${n}:${o.key}`,`${name}: ${o.name}`,pinned().includes(`${n}:${o.key}`))}</div>`;
 }).join('');
 return `<div class="filter-branch"${set?' data-set':''}><div class="filter-row"><button type="button" role="menuitem" tabindex="-1" class="filter-expand" aria-expanded="${open}" aria-controls="filter-${n}" data-branch-open="${n}">${CHEVRON}<span>${name}</span></button><button type="button" role="menuitemcheckbox" tabindex="-1" class="filter-all" aria-checked="${state}" data-branch-all="${n}" aria-label="${name}: ${n==='available'?'hide every unavailable task':'every option'}">${BOX}</button>${n==='available'?pinButton('available',name,pinned().includes('available')):''}</div><div id="filter-${n}" class="filter-options" role="group" aria-label="${name}"${open?'':' hidden'}>${options}</div></div>`;
}
function section():string{
 return `${ORDER.map(branch).join('')}<button type="button" role="menuitem" tabindex="-1" id="outline-people-clear"${filtering(peopleFilter)?'':' hidden'}>Clear filters</button>`;
}
const toggle=()=>`<button type="button" role="menuitem" tabindex="-1" id="outline-people-toggle" aria-expanded="${open}" aria-controls="outline-people"${filtering(peopleFilter)?' data-on':''}>${FUNNEL}<span>Filter</span>${CHEVRON}</button>`;
// Available makes the menu worth showing even for one person, so Filter is always there.
export function peopleMenu():string{
 return `<div id="outline-pins" class="filter-pins" role="group" aria-label="Pinned filters"${pinnedRows()?'':' hidden'}>${pinnedRows()}</div>${toggle()}<div id="outline-people" class="people-filters"${open?'':' hidden'}>${section()}</div><div role="separator"></div>`;
}
// Why each task is unavailable now, from the rule My next task uses with no time limit; read only while Available filters.
export const openWaits=():ReadonlyMap<string,NextWait>=>nextWaits(core,local.workspace,taskEditorDraftIDs(),sharedNow(),0,unkeptOwnerTasks(),currentStrategy().deadlineMargin,nextConversation());
export function unavailableWaits():(t:Task)=>NextWait|undefined{const waits=openWaits();return t=>waits.get(t.id);}
// An empty tree under a filter says what is filtered, offers Clear, and says Next is not filtered. Next keeps the filters:
// a task it opens that they hide is simply not selected in the tree.
export function peopleEmpty():string{
 const mode=outlineMode(),noun=mode==='blocked'?'blocked tasks':mode==='all'?'tasks':mode==='completed'?'completed tasks':mode==='completed-today'?`tasks ${completedLabel(completedWindow).replace(/^Completed/,'completed')}`:'open tasks';
 return `<div class="people-empty" role="status"><p>No ${noun} ${words(peopleFilter).join(', ')}.</p><p>Next still picks from all your tasks.</p><button type="button" data-people-clear>Clear filters</button></div>`;
}
export function bindPeopleFilters(refresh:()=>void):void{
 const redraw=()=>{
  const body=document.getElementById('outline-people'),shelf=document.getElementById('outline-pins');
  if(body)body.innerHTML=section();
  if(shelf){shelf.innerHTML=pinnedRows();shelf.hidden=!shelf.innerHTML;}
  document.getElementById('outline-people-toggle')?.toggleAttribute('data-on',filtering(peopleFilter));
  bindPeopleFilters(refresh);
 };
 // A choice redraws the tree, which closes the menu: it opens again on the same choice, so several can be made in turn.
 const reopen=(focus:string)=>{const item=document.querySelector<HTMLElement>(focus);if(item)reopenOutlineMenu(item);};
 const choose=(next:PeopleFilter,focus:string)=>{setPeopleFilter(next);refresh();redraw();reopen(focus);};
 const toggler=document.getElementById('outline-people-toggle'),body=document.getElementById('outline-people');
 if(toggler&&body)toggler.onclick=()=>{open=!open;body.hidden=!open;toggler.setAttribute('aria-expanded',String(open));};
 document.querySelectorAll<HTMLButtonElement>('#outline-people [data-branch-open]').forEach(b=>b.onclick=()=>{
  const n=b.dataset.branchOpen as Node,options=document.getElementById(`filter-${n}`)!;
  if(!expanded.delete(n))expanded.add(n);options.hidden=!expanded.has(n);b.setAttribute('aria-expanded',String(expanded.has(n)));
 });
 document.querySelectorAll<HTMLButtonElement>('#outline-people [data-branch-all]').forEach(b=>b.onclick=()=>choose(tickAll(peopleFilter,b.dataset.branchAll as Node),`#outline-people [data-branch-all="${b.dataset.branchAll}"]`));
 for(const [n,attr] of [['set-by','setBy'],['assigned-to','assignedTo'],['available','unavailable']] as const)
  document.querySelectorAll<HTMLButtonElement>(`#outline-people [data-${n==='available'?'unavailable':n}]`).forEach(b=>b.onclick=()=>choose(flipOne(peopleFilter,n,b.dataset[attr]!),`#outline-people [data-${n==='available'?'unavailable':n}="${CSS.escape(b.dataset[attr]!)}"]`));
 document.querySelectorAll<HTMLButtonElement>('#outline-pins [data-pinned]').forEach(b=>b.onclick=()=>choose(pinFlip(peopleFilter,b.dataset.pinned!),`#outline-pins [data-pinned="${CSS.escape(b.dataset.pinned!)}"]`));
 // Pinning changes no filter. Unpinned from the top, focus goes to the same option in the tree, or to Filter where that is closed.
 document.querySelectorAll<HTMLButtonElement>('#outline-menu-popup [data-pin]').forEach(b=>b.onclick=()=>{
  const key=b.dataset.pin!;setPinned(key);redraw();
  const there=document.querySelector<HTMLElement>(`#outline-people [data-pin="${CSS.escape(key)}"]`);
  reopen(there&&!there.closest('[hidden]')?`#outline-people [data-pin="${CSS.escape(key)}"]`:'#outline-people-toggle');
 });
 const clear=document.getElementById('outline-people-clear');if(clear)clear.onclick=()=>choose(NO_PEOPLE_FILTER,'#outline-people-toggle');
 document.querySelectorAll<HTMLButtonElement>('[data-people-clear]').forEach(b=>b.onclick=()=>{setPeopleFilter(NO_PEOPLE_FILTER);refresh();redraw();document.querySelector<HTMLElement>('.outline-head .outline-menu-trigger')?.focus({preventScroll:true});});
}
