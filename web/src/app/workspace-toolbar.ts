import type{Workspace}from'../model';
import{brandMounted}from'../brand';
import{taskEditorDraftsLoading}from'./task-editor';
import{nativeToolbarPanel}from'./native-toolbar';
import{SIDE_PANEL_GLYPH,currentPhonePane,paneSwitched,sidePanelName}from'./native-sidebar';
import{available}from'./task-panel';
import{quickFirstUntil}from'../quick-first';
import{BOLT,quickFirstTime}from'./quick-first';
import{PIN,whereButton}from'./places';
import{reviewChip}from'./focus';
import{energyButtons,flashing}from'./energy';
import{HELP_ICON}from'./help-button';
import{GLASS,awaitingButton,awaitingCount}from'./awaiting';
import{newTaskButtonOn}from'./top-bar-setting';
import{panelRows}from'./panels';

const clock='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3 2"/></svg>';
// Beta: Time available sits beside My next task, which it filters; app/native-reference-shell.ts moves the existing control into its popover.
// While quick wins come before Priority it wears a bolt, filled, so that nobody forgets why small tasks come first.
const timeAvailable=():string=>{
 const until=quickFirstUntil(),name=[available?`Time available: ${available} min`:'Time available',...until?[`quick wins first until ${quickFirstTime(until)}`]:[]].join(', ');
 return `<button id="time-available" class="toolbar-icon" type="button" popovertarget="time-available-menu"${until?' data-quick=""':''} aria-label="${name}" title="${name}">${clock}${available?`<span class="time-available-badge" aria-hidden="true">${available}m</span>`:''}${until?`<span class="quick-first-badge">${BOLT}</span>`:''}</button><div id="time-available-menu" class="time-available-menu" popover></div>`;
};

const FOLDS=['ask-help','capture-link','where-i-am','time-available','awaiting-open'];
// Help's stand-in is the first line of ⋯.
const unfold=(id:string,icon:string,label:string):string=>`<button type="button" class="toolbar-unfold" data-unfold="${id}">${icon}${label}</button>`;
const folded=():string=>unfold('capture-link','<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>','New task')+unfold('where-i-am',PIN,'Where I am')+unfold('time-available',clock,'Time available')+unfold('awaiting-open',GLASS,`Waiting for replies${awaitingCount()?`: ${awaitingCount()}`:''}`);

export function workspaceToolbar(w:Workspace,timer=''):string {
  const capture='<a id="capture-link" href="#capture" aria-label="New task">＋ <span>New task</span></a>',next=`<button id="next" ${flashing('next')}${taskEditorDraftsLoading()?'disabled':''} aria-describedby="next-shortcut" aria-keyshortcuts="Meta+. Control+." ${'aria-label="Next" '}title="${'Next'} (⌘. or Ctrl+.${', Option-.'})">${''}<span aria-hidden="true">›</span></button>`;
  const actions=`<div class="next-group" role="group" aria-label="Go to another task">${next}${energyButtons(w)}</div>${whereButton(w)}${reviewChip()}${timeAvailable()}${awaitingButton()}${capture}${timer}`;
  return `<header class="workspace-toolbar"${(!newTaskButtonOn())?' data-no-new-task=""':''}><div class="workspace-primary-actions">${actions}</div>${''}${`<button id="phone-pane" class="phone-pane-switch" type="button" aria-controls="task-sidebar" aria-expanded="${currentPhonePane()==='outline'}" aria-label="${sidePanelName(currentPhonePane()==='outline')}" title="${sidePanelName(currentPhonePane()==='outline')}">${SIDE_PANEL_GLYPH}</button>`}<h1 class="brand"><span id="brand-logo">${brandMounted()?'':'<img src="./icon.svg" alt="" aria-hidden="true" width="31" height="20">'}</span><span class="brand-name">Task&I</span></h1>${''}<div class="workspace-toolbar-actions">${unfold('ask-help',HELP_ICON,'Help')}${nativeToolbarPanel()}${folded()+panelRows()}${''}<button id="outline-next" type="button" aria-keyshortcuts="${"Meta+' Control+'"}" title="Next in list (${"⌘' or Ctrl+'"})">Next in list</button>${''}</div><p id="next-shortcut" class="visually-hidden">Keyboard outside text fields: ⌘ + . or Ctrl + .</p>${''}</header>`;
}

export function fitToolbar():void{
 const row=document.querySelector<HTMLElement>('.workspace-primary-actions'),bar=row?.closest<HTMLElement>('.workspace-toolbar');if(!row||!bar)return;
 const shown=(e:HTMLElement)=>e.getClientRects().length>0&&e.offsetWidth>2;
 // By the controls' own edges: a count badge standing out past the last one (Time available's "15m") is no overflow.
 const holds=()=>{const tops=[...bar.querySelectorAll<HTMLElement>('button,a')].filter(shown).map(e=>e.getBoundingClientRect().top),end=Math.max(...([...row.children] as HTMLElement[]).filter(shown).map(e=>e.getBoundingClientRect().right));return end<=row.getBoundingClientRect().right+.5&&Math.max(...tops)-Math.min(...tops)<=6;};
 const phone=innerWidth<760;
 delete bar.dataset.fold;row.dataset.energy='';
 // On a phone Help leaves before anything is drawn closer for it, or would touch.
 const gone:string[]=[],leaves=(id:string)=>{if(id==='time-available'&&quickFirstUntil()||!document.getElementById(id)?.getClientRects().length)return false;gone.push(id);bar.dataset.fold=gone.join(' ');return holds();},[help,...others]=FOLDS;
 const apart=()=>{const at=[...bar.querySelectorAll<HTMLElement>(':scope>#phone-pane,.workspace-primary-actions>*,#native-toolbar-more')].filter(shown).map(e=>e.getBoundingClientRect()).sort((a,b)=>a.left-b.left);return at.every((r,i)=>!i||r.left-at[i-1]!.right>=2);};
 if(phone){row.dataset.fit='2';if(holds()&&apart()||leaves(help))return;}
 for(const fit of phone?['3']:['0','1','2','3']){row.dataset.fit=fit;if(holds())return;}
 if(!phone)return;
 for(const id of others)if(leaves(id))return;
 delete row.dataset.energy;
}
if(typeof window!=='undefined')addEventListener('resize',fitToolbar);
if(typeof document!=='undefined')document.addEventListener('click',e=>{const b=(e.target as Element).closest?.<HTMLElement>('[data-unfold]');
 // As it was pressed: `detail` tells a finger from a key, and Go to notes puts the cursor in the notes only for a key.
 if(b)document.getElementById(b.dataset.unfold!)?.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:e.detail}));});
// A pane switch can change the room the row has (the timer's pill): measure again before the next frame.
if(typeof document!=='undefined')document.addEventListener('phone-pane',e=>{if(paneSwitched(e))fitToolbar();});
