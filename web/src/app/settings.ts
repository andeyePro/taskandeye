import{aiHidden,mentionsAi}from'../hide-ai';
import{chooseHideAi}from'./no-ai';
import{error}from'./dom';
import{CATEGORIES,HIDE_AI,SCOPE_WORDS,SETTINGS,categoryOf,searchSettings,type Category,type Setting,type Sheet}from'../settings-registry';
import{bindStrategyRows,showStrategy,strategyExplain,strategyRow,watchStrategy}from'./strategy';
import{showAbout}from'./about';
import{openMoveIn}from'./move-in';
import{openBackupSchedule,openBackups}from'./workspace-tools';
import{risk,showKeepSafe}from'./keep-data';
import{closeTaskPopover}from'./task-properties';
import{setTitleNamesTask,titleNamesTask}from'../window-title';
import{importanceShown,setImportanceShown,setStepArrows,stepArrowsOn}from'./top-bar-setting';
import{coarsePointer}from'../keyboard-shortcuts';
import{isMac}from'../platform';
import{copyScrollLog,scrollLogOn,toggleScrollLog}from'./scroll-keeper';
import{focusTimeOn}from'./focus-setting';
import{messagesShown,notesShown,resetWidth,togglePanel,widthChosen}from'./panels';
import{setSidePanel,sidebarVisible}from'./native-sidebar';
import{reportsOn,setReports}from'../hosted/problem-report';
import{toggleFocusTime}from'./focus-time';
import{awayAppsOn,awayIdleOn,awayIdleSupported,chooseAwayIdle,setAwayApps}from'./away';
import{local,render,renderedHash}from'./state';
import{diaryReadable}from'../diary';
import{escapeHtml as esc}from'../plain-links';
import{hostedPastChats,hostedSupport,onHostedSupport}from'./hosted-chip';
import{nextCorner}from'./next-corner';
import{bindFolds,foldButton,foldOpen,markWords,openFoldOf}from'./sheet-folds';
import'./settings.css';
import{keepPanels}from'./panel-keeper';
import{chooseDiary}from'./diary-readers';

const icon=(paths:string)=>`<svg class="sheet-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">${paths}</svg>`;
const I={close:icon('<path d="M5 5l10 10M15 5 5 15"/>'),back:icon('<path d="M12.5 4 6.5 10l6 6"/>'),open:icon('<path d="m7.5 4 6 6-6 6"/>'),search:icon('<circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4"/>')};
const phone=()=>matchMedia('(max-width: 759px)').matches;
const shownWhen=(when:Setting['when']):boolean=>when===undefined||(when==='hosted'?!!globalThis.TASKANDEYE_HOSTED:when==='hosted-mac'?!!globalThis.TASKANDEYE_HOSTED&&isMac():when==='touch'?coarsePointer():when==='wide'?!phone():when==='logging'?scrollLogOn():when==='clearable'?risk()!==null:local.workspace.priorityPolicy==='decimal-v1');
// What a row says, and whether it is there, with AI hidden: only the switch that brings it back mentions it, and that only in a search.
const explained=(s:Setting):string=>aiHidden()?s.explain.replace(/ No AI\.$/,''):s.explain;
export const settingShown=(s:Setting):boolean=>shownWhen(s.when)&&(!aiHidden()||s.path===HIDE_AI||!mentionsAi(s.name,explained(s)))&&(s.control.kind!=='strategy'||strategyRow(s.control.row)!==null);
const shown=():Setting[]=>SETTINGS.filter(settingShown);
const categories=(list:readonly Setting[]):Category[]=>CATEGORIES.filter(c=>shownWhen(c.when)&&list.some(s=>categoryOf(s)===c));
const LEGACY:Partial<Record<string,string>>={'backups/download-restore':'open-workspace-tools','about/source':'open-about'};
const sidebarChosen=()=>{try{return localStorage.getItem('taskandeye.beta.sidebar-width.v1')!==null;}catch{return false;}};
function control(s:Setting):string{
 const c=s.control,id=`settings-${s.path.replace('/','-')}`;
 switch(c.kind){
  case 'strategy':{const parts=strategyRow(c.row)!;return `<div class="settings-control">${parts.control}</div>${parts.after??''}`;}
  case 'switch':{const on=c.id==='window-title'?titleNamesTask():c.id==='scroll-log'?scrollLogOn():c.id==='focus-time'?focusTimeOn():c.id==='away-apps'?awayAppsOn():c.id==='away-idle'?awayIdleOn():c.id==='step-arrows'?stepArrowsOn():c.id==='show-importance'?importanceShown():c.id==='problem-reports'?reportsOn():c.id==='diary-readable'?diaryReadable(local.workspace):c.id==='show-side-panel'?sidebarVisible():c.id==='hide-ai'?aiHidden():c.id==='show-notes'?notesShown():messagesShown();return `<div class="settings-control"><label class="b-switch"><input type="checkbox" role="switch" id="${id}" data-switch="${c.id}" aria-labelledby="${id}-name" aria-describedby="${id}-explain" ${on?'checked':''} ${c.id==='away-idle'&&!awayIdleSupported()?'disabled':''}></label></div>`;}
  case 'action':return `<div class="settings-control"><button type="button" class="settings-action" id="${id}" data-action="${c.id}" aria-describedby="${id}-name" ${c.id==='reset-sidebar'&&!sidebarChosen()||c.id==='reset-panels'&&!widthChosen()?'disabled':''}>${esc(c.label)}</button></div>`;
  case 'link':return `<div class="settings-control">${c.chat&&hostedPastChats()?'<button type="button" class="settings-action" data-past-chats>Past chats</button>':''}<a class="settings-open" href="${esc(c.href)}"${c.href==='/docs/'?'':' target="_blank" rel="noreferrer"'} data-link${c.chat?'="chat"':''} aria-labelledby="${id}-name" aria-describedby="${id}-explain">${I.open}</a></div>`;
  case 'editor':return `<div class="settings-editor settings-body" data-editor="${c.id}"></div>`;
  case 'sheet':return `<div class="settings-control"><button type="button" class="settings-open"${LEGACY[s.path]?` id="${LEGACY[s.path]}"`:''} data-open="${c.open}" aria-labelledby="${id}-name" aria-describedby="${id}-explain">${I.open}</button></div>`;
 }
}
// These arrows open the account's sheet, which signed out can only offer an account.
const NEEDS_ACCOUNT=new Set<string>(['agents','you','pair','passkeys','email','recovery','sign-out','delete-account'] satisfies Sheet[]);
function rowMarkup(s:Setting,crumb=false):string{
 const id=`settings-${s.path.replace('/','-')}`,name=s.control.kind==='strategy'?strategyRow(s.control.row)!.name:s.name;
 return `<div class="settings-row" data-path="${s.path}" data-setting="${s.path}" data-kind="${s.control.kind}"${s.control.kind==='strategy'?` data-strategy="${s.control.row}"`:''} tabindex="-1">
  <div class="settings-text">${crumb?`<span class="settings-crumb">${esc(categoryOf(s).name)}</span>`:''}<span class="settings-name" id="${id}-name">${esc(name)}</span>${s.control.kind==='strategy'?`<span class="settings-explain" id="${id}-explain">${strategyExplain(s.control.row,strategyRow(s.control.row)!,'span')}</span>`:`<span class="settings-explain" id="${id}-explain">${esc(explained(s))}</span>`}<span class="settings-scope">${esc(SCOPE_WORDS[s.scope])}${NEEDS_ACCOUNT.has(s.control.kind==='sheet'?s.control.open:'')&&!local.syncScope?'. Sign in first':''}</span></div>${control(s)}</div>`;
}
// Strategy's own sheet, from the category that holds its rows.
const usedIn=(c:Category)=>c.path==='strategy'?`<button type="button" class="settings-used-in" id="open-strategy" data-open="strategy">Strategy sheet${I.open}</button>`:'';
const group=(c:Category,list:readonly Setting[],open=foldOpen('settings',c.path,c.path==='strategy'))=>`<section class="settings-group" aria-labelledby="settings-group-${c.path}" data-setting="${c.path}"><div class="settings-group-head"><h3 id="settings-group-${c.path}">${foldButton(c.path,`settings-rows-${c.path}`,esc(c.name),open)}</h3>${usedIn(c)}</div><div class="settings-rows sheet-fold-body" id="settings-rows-${c.path}"${open?'':' hidden'}>${list.filter(s=>categoryOf(s)===c).map(s=>rowMarkup(s)).join('')}</div></section>`;

type View={query:string;category:string|null;hid?:true};
let open:{dialog:HTMLDialogElement;view:View;draw:(focus?:string)=>void;shut:()=>void}|null=null;
function body(view:View):{html:string;count?:number;title:string;back:boolean}{
 const list=shown();
 // A search shows the rows found: on a phone in one list, each under its category's name; otherwise in their categories, open.
 if(view.query.trim()){
  const found=searchSettings(view.query,list),rows=list.filter(s=>found.some(m=>m.setting===s));
  return{title:'Settings',back:false,count:found.length,html:!found.length?'<p class="settings-none">No settings match.</p>':phone()?`<div class="settings-rows settings-results" id="settings-results">${found.map(m=>rowMarkup(m.setting,true)).join('')}</div>`:categories(rows).map(c=>group(c,rows,true)).join('')};
 }
 // Just switched on, it stays until Settings is closed.
 const plain=aiHidden()&&!view.hid?list.filter(s=>s.path!==HIDE_AI):list,cats=categories(plain);
 if(!phone())return{title:'Settings',back:false,html:cats.map(c=>group(c,plain)).join('')};
 const c=cats.find(x=>x.path===view.category);
 if(!c)return{title:'Settings',back:false,html:`<nav class="settings-categories" aria-label="Settings">${cats.map(x=>`<button type="button" class="settings-category" data-category="${x.path}" data-setting="${x.path}"><span><strong>${esc(x.name)}</strong><small>${esc(x.explain)}</small></span>${I.open}</button>`).join('')}</nav>`};
 return{title:c.name,back:true,html:`<p class="settings-lead">${esc(c.explain)}</p>${usedIn(c)}<div class="settings-rows">${plain.filter(s=>categoryOf(s)===c).map(s=>rowMarkup(s)).join('')}</div>`};
}
const announce=(n:number)=>n===0?'No settings found':n===1?'1 setting found':`${n} settings found`;
// Where focus goes back to: the Settings button, or ⋯ when it holds it.
const opener=()=>{const b=document.getElementById('native-settings');return b?.getClientRects().length?b:document.getElementById('native-toolbar-more');};

export function openSettings(path='',closed?:()=>void):void{
 // Closed a moment ago, and its close not yet heard: it goes at once, so that this opens and is not lost in it.
 if(open&&!open.dialog.open)open.shut();
 if(open){go(path);return;}
 if(document.querySelector('dialog[open]'))return;
 const dialog=document.createElement('dialog');dialog.id='settings-dialog';dialog.className='task-help b-sheet strategy-dialog settings-dialog';dialog.setAttribute('aria-labelledby','settings-title');
 dialog.innerHTML=`<header class="settings-head"><button id="settings-back" type="button" class="settings-icon" aria-label="All settings" title="All settings" hidden>${I.back}</button><h2 id="settings-title" tabindex="-1">Settings</h2><button id="close-settings" type="button" class="settings-icon" aria-label="Close" title="Close">${I.close}</button></header>
  <div class="settings-search">${I.search}<input id="settings-search" type="search" placeholder="Search settings" aria-label="Search settings" autocomplete="off" spellcheck="false" enterkeyhint="search"></div><p id="settings-count" class="visually-hidden" role="status" aria-live="polite"></p><div id="settings-body" class="task-help-content settings-body"></div>${nextCorner('settings-next')}`;
 const field=dialog.querySelector<HTMLInputElement>('#settings-search')!,content=dialog.querySelector<HTMLElement>('#settings-body')!,count=dialog.querySelector<HTMLElement>('#settings-count')!;
 const view:View={query:'',category:null};
 const draw=(focus?:string)=>{
  const panels=keepPanels(document,false),b=body(view);content.innerHTML=b.html;panels();
  dialog.querySelector('#settings-title')!.textContent=b.title;dialog.querySelector<HTMLElement>('#settings-back')!.hidden=!b.back;
  for(const host of content.querySelectorAll<HTMLElement>('[data-editor]'))void(host.dataset.editor==='places'?import('./settings-places'):host.dataset.editor==='commands'?import('./settings-commands'):host.dataset.editor==='time-and-i'?import('./settings-time-and-i'):host.dataset.editor==='time'?import('./settings-time'):host.dataset.editor==='deny'?import('./settings-deny'):import('./settings-devices')).then(m=>{if(host.isConnected)m.mountSettings(host);});
  if(view.query.trim())for(const e of content.querySelectorAll('.settings-name,.settings-explain'))markWords(e,view.query);
  if(focus)content.querySelector<HTMLElement>(focus)?.focus();
 };
 field.addEventListener('input',()=>{view.query=field.value;content.scrollTop=0;draw();count.textContent=view.query.trim()?announce(body(view).count??0):'';});
 dialog.querySelector<HTMLButtonElement>('#close-settings')!.onclick=()=>dialog.close();
 dialog.querySelector<HTMLButtonElement>('#settings-back')!.onclick=()=>{const was=view.category;view.category=null;content.scrollTop=0;draw(`[data-category="${was}"]`);};
 bindStrategyRows(content,draw);bindFolds(content,'settings','.settings-row');
 const unwatch=watchStrategy(()=>{for(const box of content.querySelectorAll<HTMLElement>('.settings-row[data-strategy]'))if(!box.contains(document.activeElement)){const s=SETTINGS.find(x=>x.path===box.dataset.path)!;box.outerHTML=rowMarkup(s,!!box.querySelector('.settings-crumb'));}});
 onHostedSupport(()=>{const box=content.querySelector<HTMLElement>('.settings-row[data-path="about/help"]');if(!box)return;const held=box.contains(document.activeElement);box.outerHTML=rowMarkup(SETTINGS.find(s=>s.path==='about/help')!,!!box.querySelector('.settings-crumb'));if(held)content.querySelector<HTMLElement>('.settings-row[data-path="about/help"]')!.focus({preventScroll:true});});
 content.addEventListener('click',event=>{
  const target=event.target as Element,category=target.closest<HTMLElement>('[data-category]'),sheet=target.closest<HTMLElement>('[data-open]'),action=target.closest<HTMLButtonElement>('[data-action]'),chat=target.closest('[data-past-chats]')?hostedPastChats():target.closest('[data-link="chat"]')?hostedSupport():null;
  if(category){view.category=category.dataset.category!;content.scrollTop=0;draw();(content.querySelector<HTMLElement>('.settings-row'))?.focus();}
  else if(chat){event.preventDefault();open?.shut();chat();}
  else if(sheet)openSheet(sheet.dataset.open as Sheet,sheet.closest<HTMLElement>('[data-path]')?.dataset.path);
  else if(action?.dataset.action==='reset-sidebar'){
   // The sidebar's own reset is Escape on its divider (native-sidebar.ts); Settings presses the same key there.
   document.querySelector('.sidebar-separator')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));action.disabled=!sidebarChosen();
  }
  else if(action?.dataset.action==='reset-panels'){resetWidth();action.disabled=true;}
  else if(action?.dataset.action==='copy-scroll-log'){open?.shut();copyScrollLog();}
 });
 content.addEventListener('change',event=>{
  const box=(event.target as Element).closest<HTMLInputElement>('[data-switch]');if(!box)return;
  // The scroll log's switch shows or hides Copy scroll log under it.
  if(box.dataset.switch==='scroll-log'){if(box.checked!==scrollLogOn())toggleScrollLog();draw('[data-switch="scroll-log"]');}
  else if(box.dataset.switch==='focus-time'){if(box.checked!==focusTimeOn())toggleFocusTime();}
  else if(box.dataset.switch==='show-side-panel'){setSidePanel(box.checked);return;}
  // Notes or messages: one of them always shows, so switching off the last one switches the other on.
  else if(box.dataset.switch==='show-notes'||box.dataset.switch==='show-messages'){togglePanel(box.dataset.switch==='show-notes'?'notes':'messages');draw(`[data-switch="${box.dataset.switch}"]`);return;}
  else if(box.dataset.switch==='problem-reports'){if(!setReports(box.checked))box.checked=reportsOn();return;}
  else if(box.dataset.switch==='hide-ai'){view.hid=true;void chooseHideAi(box.checked).catch(error).finally(()=>{draw('[data-switch="hide-ai"]');render();});return;}
  else if(box.dataset.switch==='diary-readable'){void chooseDiary(box);return;}
  else if(box.dataset.switch==='away-apps')setAwayApps(box.checked);
  else if(box.dataset.switch==='away-idle'){void chooseAwayIdle(box);return;}
  else if(box.dataset.switch==='window-title')setTitleNamesTask(box.checked);else if(box.dataset.switch==='step-arrows')setStepArrows(box.checked);else if(box.dataset.switch==='show-importance')setImportanceShown(box.checked);render();
 });
 // Enter on a row presses its control, or its arrow; a row whose control is a choice takes focus into it.
 const activate=(row:HTMLElement)=>{const target=row.querySelector<HTMLElement>('[data-open],[data-action],[data-switch],[data-link]');if(target||row.matches('[data-category]'))(target??row).click();else row.querySelector<HTMLElement>('input,button,select')?.focus();};
 // Arrow keys move between headings and rows, or between the rows found (not inside a choice, whose arrows are its own).
 // Enter acts on a row, and in the search on the one setting found, or on the one arrow whose name was typed; Escape clears
 // the search, then closes.
 dialog.addEventListener('keydown',event=>{
  const active=document.activeElement as HTMLElement|null,rows=[...content.querySelectorAll<HTMLElement>(view.query.trim()?'.settings-row':'.sheet-fold,.settings-row,.settings-category')].filter(e=>e.getClientRects().length);
  if((event.key==='ArrowDown'||event.key==='ArrowUp')&&!event.altKey&&!event.metaKey&&!event.ctrlKey){
   const from=active===field?-1:rows.indexOf(active!);if(active!==field&&from<0)return;
   const next=event.key==='ArrowDown'?Math.min(from+1,rows.length-1):from-1;event.preventDefault();(next<0?field:rows[next])?.focus();
  }else if(event.key==='Enter'&&active?.matches('.settings-row,.settings-category')&&rows.includes(active)){event.preventDefault();activate(active);}
  else if(event.key==='Enter'&&active===field&&view.query.trim()){
   event.preventDefault();
   const found=searchSettings(view.query,shown()),named=found.filter(m=>m.named),only=found.length===1?found[0]:named.length===1&&['sheet','link'].includes(named[0]!.setting.control.kind)?named[0]:undefined;
   const row=only&&content.querySelector<HTMLElement>(`.settings-row[data-path="${only.setting.path}"]`);
   if(row){row.focus();activate(row);}else content.querySelector<HTMLElement>('.settings-row')?.focus();
  }
  else if(event.key==='Escape'&&!event.isComposing&&back()){event.preventDefault();event.stopPropagation();}
 });
 // Escape: the search first, then a phone's category, then Settings closes.
 const back=():boolean=>{if(field.value){field.value='';view.query='';draw();count.textContent='';}else if(phone()&&view.category){view.category=null;draw();}else return false;field.focus();return true;};
 dialog.addEventListener('cancel',event=>{if(back())event.preventDefault();});
 // A phone keeps the search field above the keyboard: the sheet is the visual viewport's height, at its top.
 const fit=()=>{const v=window.visualViewport;if(!v||!phone()){dialog.style.removeProperty('--settings-height');dialog.style.removeProperty('--settings-top');return;}dialog.style.setProperty('--settings-height',`${v.height}px`);dialog.style.setProperty('--settings-top',`${v.offsetTop}px`);};
 const layout=matchMedia('(max-width: 759px)'),relayout=()=>{fit();draw();};
 window.visualViewport?.addEventListener('resize',fit);window.visualViewport?.addEventListener('scroll',fit);layout.addEventListener('change',relayout);
 // Closing tears down at once, not at the close event a task later, so a sheet opened next never meets these rows' ids.
 const shut=()=>{if(open?.dialog!==dialog)return;open=null;onHostedSupport(()=>{});if(dialog.open)dialog.close();unwatch();window.visualViewport?.removeEventListener('resize',fit);window.visualViewport?.removeEventListener('scroll',fit);layout.removeEventListener('change',relayout);dialog.remove();};
 open={dialog,view,draw,shut};
 dialog.addEventListener('close',()=>{const mine=open?.dialog===dialog;shut();if(mine&&!document.querySelector('dialog[open]')){if(closed)closed();else opener()?.focus({preventScroll:true});}},{once:true});
 draw();fit();document.body.append(dialog);dialog.showModal();
 // A touch screen opens without its keyboard: the field takes focus when touched.
 if(path)go(path);else if(coarsePointer())dialog.querySelector<HTMLElement>('#settings-title')!.focus();else field.focus();
}
// Shows a category or setting: on a phone its category, then the row itself, focused and briefly marked.
function go(path:string):void{
 if(!open)return;const{dialog,view,draw}=open,field=dialog.querySelector<HTMLInputElement>('#settings-search')!;
 if(view.query){field.value='';view.query='';}
 const setting=SETTINGS.find(s=>s.path===path),category=setting?categoryOf(setting):CATEGORIES.find(c=>c.path===path);
 view.category=category?.path??null;draw();
 openFoldOf('settings',dialog.querySelector(setting?`.settings-row[data-path="${path}"]`:`.settings-group[data-setting="${category?.path}"] .settings-row`));
 const target=dialog.querySelector<HTMLElement>(setting?`.settings-row[data-path="${path}"]`:category&&!phone()?`#settings-group-${category.path}`:'.settings-row');
 if(!target){field.focus();return;}
 const row=target.closest<HTMLElement>('.settings-group')&&!setting?target.closest<HTMLElement>('.settings-group')!:target;
 row.scrollIntoView({block:'start'});(setting?target:dialog.querySelector<HTMLElement>(`.settings-group[data-setting="${category?.path}"] .settings-row`)??target).focus({preventScroll:true});
 if(setting){target.dataset.marked='';setTimeout(()=>delete target.dataset.marked,1600);}
}
// Each arrow closes Settings and opens the sheet that has the setting, as its own button would.
export function openSheet(sheet:Sheet,path?:string):void{
 open?.shut();const invoker=opener();
 switch(sheet){
  case 'backups':openBackups();break;
  case 'backups-more':openBackups(path==='workspace/name'?'workspace-name':'start-heading');break;
  case 'backup-plan':openBackupSchedule();break;
  case 'move-in':openMoveIn();break;
  case 'keep-safe':showKeepSafe();break;
  case 'strategy':showStrategy(invoker);break;
  case 'about':showAbout(invoker);break;
  case 'shortcuts':showAbout(invoker,'shortcuts');break;
  case 'how-to-connect':case 'help':void import('./help-bot').then(m=>m.openHelp(sheet==='help'?'':'How do I connect an agent?',()=>invoker?.focus({preventScroll:true})));break;
  default:hostedSheet(sheet);
 }
}
const hostedSheet:(sheet:Sheet)=>void=globalThis.TASKANDEYE_HOSTED?sheet=>{
 const show=(dialog:HTMLElement,focus:string,place=focus)=>{openFoldOf('account',dialog.querySelector(focus));dialog.querySelector(place)?.scrollIntoView({block:'center'});dialog.querySelector<HTMLElement>(focus)?.focus();};
 const account=(then?:(dialog:HTMLElement)=>void)=>{
  document.getElementById('hosted-status')?.click();if(!then)return;
  const until=Date.now()+8000,wait=()=>{const d=document.querySelector<HTMLElement>('#hosted-dialog[open]');if(d?.querySelector('.hosted-agents'))then(d);else if(Date.now()<until&&(!d||d.querySelector('.hosted-wait')))setTimeout(wait,50);};wait();
 };
 switch(sheet){
  case 'pair':account(d=>d.querySelector<HTMLButtonElement>('#hosted-pair')?.click());break;
  case 'passkeys':account(d=>show(d,'#hosted-add-passkey'));break;
  case 'email':account(d=>show(d,'#hosted-email-copy,#hosted-email-on','.hosted-email'));break;
  case 'recovery':account(d=>show(d,'#hosted-rotate-recovery','[data-way="recovery"]'));break;
  case 'sign-out':account(d=>show(d,'#hosted-signout'));break;
  case 'delete-account':account(d=>show(d,'#hosted-delete-account'));break;
  case 'agents':account(d=>show(d,'#hosted-agent-claude','.hosted-agents'));break;
  case 'time-and-i':account(d=>show(d,'#hosted-agent-timeandi'));break;
  case 'you':account(d=>d.querySelector<HTMLButtonElement>('.hosted-you [data-participant]')?.click());break;
  default:account();
 }
}:()=>{};

// Opens Settings at path from wherever it is marked: over the sheets Settings itself opens, which close first, and never over
// another dialog, a form being written.
const YIELDS='#strategy-dialog,#about-dialog,#workspace-tools';
// Only to a place this build shows: the static beta has no Agents, so its Assign keeps the browser's menu.
const shownPath=(path:string):boolean=>{const list=shown();return path===''||list.some(s=>s.path===path)||categories(list).some(c=>c.path===path);};
const canJump=(path:string):boolean=>shownPath(path)&&(!!open||[...document.querySelectorAll('dialog[open]')].every(d=>d.matches(YIELDS)));
// from: the marked element it was opened from, which gets focus back on closing; found again by its id or property if a
// redraw replaced it meanwhile, and the Settings button when it is gone or hidden.
function jump(path:string,from?:HTMLElement):void{
 if(!canJump(path))return;
 if(!open)for(const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]'))d.close();
 try{for(const p of document.querySelectorAll<HTMLElement>(':popover-open'))p.hidePopover();}catch{/* No popovers in this browser. */}
 const again=from?.id?`#${CSS.escape(from.id)}`:from?.dataset.property?`.property-chips [data-property="${CSS.escape(from.dataset.property)}"]`:null;
 const back=again?()=>{const e=from!.isConnected?from!:document.querySelector<HTMLElement>(again);if(e?.getClientRects().length)e.focus({preventScroll:true});else opener()?.focus({preventScroll:true});}:undefined;
 closeTaskPopover();openSettings(path,back);
}
const tagged=(target:EventTarget|null):HTMLElement|null=>target instanceof Element&&!target.closest('input:not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable]')?target.closest<HTMLElement>('[data-setting]'):null;
const HINT='settings-hint';
function describe():void{
 for(const e of document.querySelectorAll<HTMLElement>('[data-setting]')){const ids=(e.getAttribute('aria-describedby')??'').split(/\s+/).filter(Boolean);if(!ids.includes(HINT))e.setAttribute('aria-describedby',[...ids,HINT].join(' '));}
}
let bound=false;
// Once, from app.ts: the shortcut, the #settings link and the gestures on marked elements.
export function bindSettings():void{
 if(bound)return;bound=true;
 // The toolbar's Settings button, which a redraw replaces; on a phone it is in ⋯, which closes first.
 document.addEventListener('click',event=>{
  if(!(event.target as Element).closest?.('#native-settings'))return;
  const overflow=document.getElementById('native-toolbar-overflow');if(overflow?.matches(':popover-open'))overflow.hidePopover();openSettings();
 });
 // ⌘, or Ctrl+, where the browser lets the page have it (Safari keeps it).
 document.addEventListener('keydown',event=>{
  if(event.key!==','||!(event.metaKey||event.ctrlKey)||event.altKey||event.shiftKey||event.isComposing)return;
  if(open||document.querySelector('dialog[open]'))return;event.preventDefault();openSettings();
 });
 // #settings or #settings/<path> opens it there; the link then goes, so a reload does not open it again.
 const route=()=>{const m=/^#settings(?:\/(.*))?$/.exec(location.hash);if(!m)return;
  history.replaceState(history.state,'',renderedHash&&!renderedHash.startsWith('#settings')?renderedHash:location.pathname+location.search);
  const path=decodeURIComponent(m[1]??'');jump(path);};
 addEventListener('hashchange',route);route();
 // Right-click. An element whose own menu took the click (defaultPrevented) keeps it, and so do text fields.
 let held=0,keyed=false,timer:ReturnType<typeof setTimeout>|undefined,start:{x:number;y:number;id:number}|null=null;
 const cancel=()=>{clearTimeout(timer);timer=undefined;start=null;};
 document.addEventListener('contextmenu',event=>{
  keyed=false;cancel();
  if(Date.now()-held<1000){event.preventDefault();return;}
  const e=tagged(event.target);if(!e||event.defaultPrevented||!canJump(e.dataset.setting!))return;
  event.preventDefault();jump(e.dataset.setting!,e);
 });
 // Shift+F10 or the context menu key: a browser that turns it into a contextmenu event is handled above; otherwise here.
 document.addEventListener('keydown',event=>{if(!(event.key==='ContextMenu'||event.key==='F10'&&event.shiftKey))return;const e=tagged(document.activeElement);if(!e)return;keyed=true;
  const path=e.dataset.setting!;setTimeout(()=>{if(keyed){keyed=false;jump(path,e);}},150);});
 // Press and hold on a touch screen, about half a second, without moving: the press itself, the callout and any selection never happen.
 document.addEventListener('pointerdown',event=>{
  held=0;if(event.pointerType!=='touch')return;const e=tagged(event.target);if(!e)return;
  start={x:event.clientX,y:event.clientY,id:event.pointerId};const path=e.dataset.setting!;
  timer=setTimeout(()=>{timer=undefined;start=null;held=Date.now();getSelection()?.removeAllRanges();jump(path,e);},500);
 },{capture:true,passive:true});
 document.addEventListener('pointermove',event=>{if(start&&event.pointerId===start.id&&Math.hypot(event.clientX-start.x,event.clientY-start.y)>10)cancel();},{capture:true,passive:true});
 for(const end of['pointerup','pointercancel'])document.addEventListener(end,event=>{if((event as PointerEvent).pointerId===start?.id)cancel();},{capture:true,passive:true});
 document.addEventListener('click',event=>{if(Date.now()-held<1000){held=0;event.preventDefault();event.stopPropagation();}},true);
 // One hidden sentence describes every marked element, so nothing visible is added to any of them.
 const hint=document.createElement('span');hint.id=HINT;hint.className='visually-hidden';hint.textContent='Right-click or press and hold for its settings';document.body.append(hint);
 describe();new MutationObserver(describe).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-setting']});
}
