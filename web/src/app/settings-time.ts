import{trueNow}from'../clock';
import{stopTimer}from'../model';
import{branches,named,setTracking,timeOff,type Branch}from'../time-off';
import{taskPath}from'../navigation';
import{escapeHtml as esc}from'../plain-links';
import{error}from'./dom';
import{commit,core,local,render,selected,workspaceView}from'./state';
import{undoable}from'./undo';
import'./settings-time.css';
const CHEVRON='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5"/></svg>';
// Rows drawn at a time, of thousands: Show more adds as many again.
const PAGE=100;
// The branch to show when the row next opens: the one the time pill named.
let wanted:string|null=null;
export function openTimeBranches(id:string,closed?:()=>void):void{wanted=id;void import('./settings').then(m=>m.openSettings('this-device/time-branches',closed)).catch(error);}
async function track(id:string,on:boolean):Promise<void>{
 const view=workspaceView,wid=local.workspace.id,at=trueNow(),name=local.workspace.tasks.find(t=>t.id===id)?.title??'';
 // A timer running where tracking goes off stops, keeping its time. On its own save, so Undo puts back the choice alone.
 if(!on)await commit(c=>{const t=c.workspace.timer;if(c.workspace.id!==wid||!t)return null;const next=structuredClone(c.workspace);setTracking(next,id,false,at);if(!timeOff(next,t.taskId))return null;stopTimer(c.workspace,core,at);return{...c,dirty:true};},true,{view});
 await undoable(`${on?'tracked time on':'stopped tracking time on'} “${name}”`,id,c=>{if(c.workspace.id!==wid)return null;setTracking(c.workspace,id,on,at);return{...c,dirty:true};},{publish:true,commit:{view}});
 render();
}
function says(b:Branch,among:boolean):string{
 const what=b.own?b.on?'On here and below':'Off here and below':b.on?'':`Off with “${named(b.from!)}”`,closed=b.task.state==='done'?'Done':b.task.state==='dropped'?'Abandoned':b.task.archivedAt!==undefined?'Archived':'';
 return[among?b.path():'',what,closed].filter(Boolean).join(' · ');
}
// among: listed out of its place in the tree, so the tasks above it are named.
function row(b:Branch,among:boolean):string{
 const name=named(b.task),id=esc(b.task.id),more=says(b,among),level=Math.min(b.depth,8);
 const twisty=among?'':b.steps?`<button type="button" class="branch-open" data-branch-open="${id}" aria-expanded="${b.open}" aria-label="Under “${esc(name)}”" title="${b.open?'Hide':'Show'} what is under it">${CHEVRON}</button>`:'<span class="branch-open"></span>';
 return `<li class="branch-row" data-branch="${id}" data-level="${level}">${twisty}<label><span class="branch-name">${esc(name)}</span>${more?`<small>${esc(more)}</small>`:''}<span class="b-switch"><input type="checkbox" role="switch" data-branch-switch="${id}" aria-label="${esc(`Track time on ${name}${b.path()?`, in ${b.path()}`:''}`)}"${more?` aria-description="${esc(says(b,false))}"`:''} ${b.on?'checked':''}></span></label></li>`;
}
const expanded=new Set<string>();
export function mountSettings(host:HTMLElement):void{
 let query='',limit=PAGE;
 const goal=wanted;wanted=null;
 host.innerHTML=`<div class="branch-chosen"></div><div class="picker-search"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4"/></svg><input id="branch-search" type="search" placeholder="Find a task" aria-label="Find a task to track time on, or not" autocomplete="off" spellcheck="false"></div><p class="visually-hidden" role="status"></p><ul class="branch-list" id="branch-tree" aria-label="All tasks"></ul><button type="button" class="settings-link" id="branch-more" hidden></button>`;
 const chosen=host.querySelector<HTMLElement>('.branch-chosen')!,tree=host.querySelector<HTMLElement>('#branch-tree')!,more=host.querySelector<HTMLButtonElement>('#branch-more')!,field=host.querySelector<HTMLInputElement>('#branch-search')!,status=host.querySelector<HTMLElement>('[role=status]')!;
 const draw=(counted=false):void=>{
  // The control in use is drawn again: focus goes back to it, in the same list, or to the search where its line has gone.
  const at=document.activeElement as HTMLElement|null,inside=!!at&&host.contains(at)&&at!==field,key=at?.dataset.branchSwitch!==undefined?`[data-branch-switch="${CSS.escape(at.dataset.branchSwitch)}"]`:at?.dataset.branchOpen!==undefined?`[data-branch-open="${CSS.escape(at.dataset.branchOpen)}"]`:null,list=at&&chosen.contains(at)?chosen:tree;
  const b=branches(local.workspace,query,expanded),rest=b.found.length-limit;
  chosen.innerHTML=b.chosen.length?`<ul class="branch-list" aria-label="Branches switched off or on">${b.chosen.map(x=>row(x,true)).join('')}</ul>`:'<p class="settings-note">Time is tracked on every task.</p>';
  tree.innerHTML=b.found.slice(0,limit).map(x=>row(x,!!query.trim())).join('');
  if(!b.found.length)tree.innerHTML=`<li class="settings-note">${query.trim()?'No task has those words.':'No tasks yet.'}</li>`;
  more.hidden=rest<=0;more.textContent=`Show ${Math.min(rest,PAGE)} more of ${rest}`;
  if(counted)status.textContent=query.trim()?b.found.length===1?'1 task found':`${b.found.length} tasks found`:'';
  if(inside&&key)(list.querySelector<HTMLElement>(key)??tree.querySelector<HTMLElement>(key)??field).focus({preventScroll:true});
 };
 // The open task shows in its place, with the tasks above it opened.
 if(selected)for(const t of taskPath(local.workspace,selected).slice(0,-1))expanded.add(t.id);
 draw();
 field.oninput=()=>{query=field.value;limit=PAGE;draw(true);};
 more.onclick=()=>{const first=tree.childElementCount;limit+=PAGE;draw();tree.children[first]?.querySelector<HTMLElement>('input')?.focus();};
 const unfold=(id:string,open:boolean):void=>{if(open)expanded.add(id);else expanded.delete(id);draw();};
 host.onclick=e=>{const b=(e.target as Element).closest<HTMLElement>('[data-branch-open]');if(b)unfold(b.dataset.branchOpen!,b.getAttribute('aria-expanded')!=='true');};
 host.onchange=e=>{const box=e.target as HTMLInputElement,id=box.dataset.branchSwitch;if(id===undefined)return;void track(id,box.checked).catch(error).finally(()=>{if(host.isConnected)draw();});};
 // As in the outline: up and down from line to line, right opens a branch, left closes it or goes to the one above.
 host.onkeydown=e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
  if(e.target===field){
   if(e.key==='Escape'&&field.value){e.preventDefault();e.stopPropagation();field.value=query='';draw(true);}
   else if(e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();tree.querySelector<HTMLElement>('input')?.focus();}
   return;
  }
  const line=(e.target as Element).closest<HTMLElement>('.branch-row');if(!line)return;
  const lines=[...host.querySelectorAll<HTMLElement>('.branch-row')],i=lines.indexOf(line),go=(to:HTMLElement|undefined)=>to?.querySelector<HTMLElement>('input')?.focus();
  const twisty=line.querySelector<HTMLElement>('[data-branch-open]'),open=twisty?.getAttribute('aria-expanded')==='true';
  if(e.key==='ArrowDown')go(lines[i+1]);
  else if(e.key==='ArrowUp'){if(line===tree.firstElementChild)field.focus();else go(lines[i-1]);}
  else if(e.key==='ArrowRight'&&twisty&&!open)unfold(line.dataset.branch!,true);
  else if(e.key==='ArrowLeft'&&open)unfold(line.dataset.branch!,false);
  else if(e.key==='ArrowLeft'&&!query.trim()){const up=local.workspace.tasks.find(t=>t.id===line.dataset.branch)?.parent;if(up)go(lines.find(l=>tree.contains(l)&&l.dataset.branch===up));}
  else return;
  e.preventDefault();e.stopPropagation();
 };
 if(goal){const line=chosen.querySelector<HTMLElement>(`[data-branch="${CSS.escape(goal)}"]`);line?.scrollIntoView({block:'center'});line?.querySelector<HTMLElement>('input')?.focus({preventScroll:true});}
}
