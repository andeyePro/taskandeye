import{orderGlyph}from'./bar-glyphs';
import{COMMANDS,PLACES,PLACE_NAMES,chordCaps,chordKey,chordText,commandFor,commandKey,commandPins,commandShown,eventChord,searchCommands,setCommandPinned,shownPrefs,type Command,type Place}from'../commands';
import{afterPaint}from'../after-paint';
import{validate,type Workspace}from'../model';
import{applePlatform}from'../keyboard-shortcuts';
import{escapeHtml as esc}from'../plain-links';
import{focusField}from'./scroll-keeper';
import{canGoBack,stepBack}from'./task-history';
import{error,message}from'./dom';
import{pressedNow}from'./refused';
import{showList,toggleSidePanel}from'./native-sidebar';
import{reveal,togglePanel}from'./panels';
import{pressing,showPressed}from'./key-press';
import{wordsChosen}from'./markdown-field';
import{commit,local,render,selected,workspaceView}from'./state';
import'./commands.css';

const apple=applePlatform();
const caps=(chord:string|null)=>chord?chordCaps(chord,apple).map(k=>`<kbd>${esc(k)}</kbd>`).join(''):'';
// aria-keyshortcuts names keys as the event does: Meta and Control.
const ariaKeys=(chord:string)=>chord.split('+').map(p=>p==='Mod'?(apple?'Meta':'Control'):p==='Ctrl'?'Control':p.replace(/^Key|^Digit/,'')).join('+');
const keysOf=(c:Command):string|null=>local?.workspace?commandKey(local.workspace,c):c.key;
const shown=commandShown;
const visible=(e:Element)=>e.getClientRects().length>0;

// The control a command presses: of the selectors given, the first one shown, else the first there.
function target(c:Command):HTMLElement|null{
 if(!('click' in c.run))return null;
 const all=[...document.querySelectorAll<HTMLElement>(c.run.click)].filter(e=>!e.closest('.command-pins,.command-list'));
 return all.find(visible)??all[0]??null;
}
export function available(c:Command):boolean{
 if(!shown(c)||c.id==='show-archived'&&!local?.workspace?.tasks.some(t=>t.archivedAt!==undefined))return false;
 if('click' in c.run){const e=target(c);return !!e&&!e.hidden&&!(e as HTMLButtonElement).disabled&&!e.closest('[inert]');}
 if('press' in c.run)return !c.run.needs||!!document.querySelector(c.run.needs);
 // Focus takes the rows selected in the list, else the open task; End focus, a focus that is on.
 if(c.run.act==='focus')return !!selected||!!document.querySelector('#bulk-bar:not([hidden])');
 if(c.run.act==='end-focus')return !!local?.workspace?.focus;
 // Priority, Time and Needs, an open task's flag; Expand and Collapse all steps, the open task's row; Connect subtree, a Mac project link.
 if(c.run.act==='priority'||c.run.act==='task-time'||c.run.act==='task-needs')return !!document.getElementById('heading-priority');
 if(c.run.act==='expand-steps'||c.run.act==='collapse-steps')return !!selected&&local.workspace.tasks.some(t=>t.parent===selected);
 if(c.run.act==='back')return canGoBack();
 if(c.run.act==='to-diary')return !!document.querySelector('#message-to>option[value=diary]');
 if(c.run.act==='to-me')return !!document.querySelector('.reply-recipient:not([data-alone])>#message-to');
 if(c.run.act==='deny')return !!document.querySelector('#deny-chip,[data-reply-choice=deny]');
 if(c.run.act==='connect-subtree')return !!selected&&!!document.getElementById('native-project-connect');
 return true;
}
// Why a command cannot run here now, in All commands and as what a press of its keys says.
const CLOSED=new Set(['start-date','repeat','add-step','not-now','blocked','wait-steps','assign']);
const WHY:Readonly<Record<string,string>>={'end-focus':'No focus is on',back:'Nothing to go back to','show-archived':'Nothing is archived','app-more':'Only in a narrow window',
 'not-now':'Its steps are what Next offers','wait-steps':'It has no open steps','expand-steps':'It has no steps','collapse-steps':'It has no steps',template:'Only on a task in your Templates',
 history:'Nothing has happened to it yet',archive:'Finish or abandon it first','share-app':'This browser has no share menu','agent-project':'Needs an agent connected','connect-subtree':'Needs the Mac app',
 'open-email':'Only on a task made from an email','email-reply':'Only on a task made from an email','email-read':'Only on a task made from an email','email-waiting':'Only on a task made from an email',
 'note-to-self':'Only where a message could go to an agent','deny-if-wrong':'Only in a message to an agent',live:'Only in a message to an agent','to-diary':'Only in a message of your own'};
function whyNot(c:Command):string{
 const t=local?.workspace?.tasks.find(t=>t.id===selected);
 if(c.place!=='app'&&!t)return 'Open a task first';
 return CLOSED.has(c.id)&&t&&t.state!=='open'&&t.state!=='blocked'?'This task is closed':WHY[c.id]??'Not here now';
}
// Events this module sends, so it never takes its own keys back.
const sent=new WeakSet<Event>();
function press(chord:string):void{
 const parts=chord.split('+'),mod=parts.includes('Mod'),focused=document.activeElement,
  // All commands, just closed, can hold the focus still: a key sent there would be typing.
  at=focused instanceof HTMLElement&&visible(focused)?focused:document.body;
 const event=new KeyboardEvent('keydown',{key:chordKey(chord),code:parts.at(-1),bubbles:true,cancelable:true,composed:true,
  metaKey:apple&&mod,ctrlKey:apple?parts.includes('Ctrl'):mod,altKey:parts.includes('Alt'),shiftKey:parts.includes('Shift')});
 sent.add(event);at.dispatchEvent(event);
}
// The flag's panel, at one of its parts (task-properties.ts flagPanel).
function openFlag(part:string):void{
 const panel=document.getElementById('property-flag');if(panel?.hidden)document.getElementById('heading-priority')?.click();
 const first=panel?.querySelector<HTMLElement>(`[data-flag="${part}"] ${part==='importance'?'li:last-child ':''}button`);first?.focus({preventScroll:true});first?.scrollIntoView({block:'nearest'});
}
export function runCommand(c:Command):void{
 if(!available(c)){if(shown(c))message(`${c.name}: ${whyNot(c).replace(/^./,x=>x.toLowerCase())}.`,{at:pressedNow()});return;}
 // Its rows are drawn once it has a size, so what the command does to them waits for that.
 if(c.list&&showList()){requestAnimationFrame(()=>requestAnimationFrame(()=>runCommand(c)));return;}
 // The message box's own commands bring hidden messages back for this task.
 if(c.place==='message')reveal('messages');
 const run=c.run;
 if('click' in run){
  const e=target(c)!;
  // A control in a closed menu: the menu opens first, so what it shows next (a question, a sheet) is seen.
  for(let p=e.parentElement?.closest<HTMLElement>('[popover]');p;p=p.parentElement?.closest<HTMLElement>('[popover]')??null)if(!p.matches(':popover-open'))try{p.showPopover();}catch{/* Not shown: the press still counts. */}
  // The task's ⋯ and the list's own menu are no popovers: each opens as its button opens it, the ⋯ only for a part that opens in it.
  if(e.matches('summary')&&e.closest('#property-overflow[hidden]'))document.getElementById('task-more')?.click();
  if(e.closest('#outline-menu-popup[hidden]'))document.querySelector<HTMLElement>('.outline-menu-trigger')?.click();
  const now=e.isConnected?e:target(c);
  // On a phone who a message is to shows only while the box is in use.
  if(c.place==='message'&&!c.fixed&&now&&!visible(now)&&!now.matches('input'))focusField(document.getElementById('message-draft'),'command');
  // A part of the ⋯ left open stays open.
  if(!now?.matches('details[open]>summary'))now?.click();
  if(now?.matches('summary'))now.scrollIntoView({block:'nearest'});
 }
 else if('press' in run)press(run.press);
 else if(run.act==='palette')openPalette();
 else if(run.act==='back')stepBack();
 else if(run.act==='forward')history.forward();
 else if(run.act==='focus')void Promise.all([import('./focus'),import('./bulk-select')]).then(([f,b])=>{const ids=b.bulkChosen();if(ids.length||selected)f.openFocusSheet(ids.length?ids:selected!);}).catch(error);
 else if(run.act==='end-focus')void import('./focus').then(f=>f.stopFocus()).catch(error);
 else if(run.act==='priority'||run.act==='task-time'||run.act==='task-needs')openFlag(run.act==='priority'?'importance':run.act==='task-time'?'time':'needs');
 else if(run.act==='expand-steps'||run.act==='collapse-steps'){const id=selected!,open=run.act==='expand-steps';void import('./outline').then(m=>m.openBranch(id,open)).catch(error);}
 else if(run.act==='connect-subtree'){const id=selected!;void import('./native-project').then(m=>m.openNativeProject(id,true)).catch(error);}
 // Heard by app/diary.ts and app/conversation.ts: importing them here, even later, would move their stylesheets in the cascade.
 else if(run.act==='diary'||run.act==='to-diary'||run.act==='to-me'||run.act==='deny'||run.act==='new-task')document.dispatchEvent(new Event('command-'+run.act));
 else if(run.act==='panel-side')toggleSidePanel();
 else if(run.act==='panel-notes'||run.act==='panel-messages')togglePanel(run.act==='panel-notes'?'notes':'messages');
 else if(run.act==='wont-fit')void import('./wont-fit').then(m=>m.openWontFit()).catch(error);
 else{const act=run.act;void import('./settings').then(m=>act==='customize'?m.openSettings('commands/keys'):act==='check-denies'?m.openSettings('agents/deny-checks'):m.openSheet(act)).catch(error);}
}

const GLYPHS:Record<string,Parameters<typeof orderGlyph>[0]>={'view-tree':'tree','view-priority':'priority','view-importance':'importance','view-urgency':'urgency','view-blocked':'blocked',priority:'priority',live:'urgency'};
export const commandGlyph=(id:string):string=>GLYPHS[id]?orderGlyph(GLYPHS[id]):'';
let recorder:((e:KeyboardEvent)=>void)|null=null;
export function recordKeys(f:((e:KeyboardEvent)=>void)|null):void{recorder=f;}
let bound=false;
function keydown(e:KeyboardEvent):void{
 if(!bound||sent.has(e))return;
 if(recorder){e.stopImmediatePropagation();recorder(e);return;}
 if(e.defaultPrevented||!local?.workspace)return;
 const chord=eventChord(e,apple);if(!chord)return;
 const w=local.workspace,c=commandFor(w,chord);
 // ⌘K on words chosen in a note or a message makes a link of them.
 if(c?.id==='palette'&&chord===c.key&&wordsChosen(e.target))return;
 // A task's menu in the outline is open: its own item for the command does it to that row's task.
 const row=c&&document.querySelector<HTMLButtonElement>(`#outline-context-menu [data-row-command="${c.id}"]`);
 if(row){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat&&!row.disabled){const was=pressing(c!);row.click();showPressed(c!,{...was,seen:false});}return;}
 if(c&&!(c.legacy&&chord===c.key)){
  if(document.querySelector('dialog[open]')||!shown(c))return;
  // Option and a letter types a character in a text field (⌥L is @ on a German Mac), so there a task's ⌥-letter commands
  // leave it to the field; the message box's own (⌥M) still run.
  if(/^Alt\+Key[A-Z]$/.test(chord)&&c.place!=='message'&&(e.target as Element|null)?.closest?.('input:not([type=checkbox],[type=radio],[type=button],[type=submit]),textarea,select,[contenteditable]:not([contenteditable=false])'))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.repeat)return;
  const was=available(c)?pressing(c):null;runCommand(c);if(was)showPressed(c,was);
  return;
 }
 // An older handler answers these: what it took, it did. Enter is Send in the message box alone, and Next and the tired buttons, on screen,
 // turn themselves over (energy.ts flash).
 if(c&&!e.repeat&&(c.id!=='send'&&c.id!=='send-and-next'||(e.target as Element|null)?.id==='message-draft')){
  const was=pressing(c);setTimeout(()=>{if(e.defaultPrevented&&!(was.seen&&/^(next|tired-body|tired-mind)$/.test(c.id)))showPressed(c,was);});
 }
 if(!c&&COMMANDS.some(x=>x.legacy&&x.key===chord))e.stopImmediatePropagation();
}
if(typeof window!=='undefined')window.addEventListener('keydown',keydown,true);
// A key a phone's own keyboard has not (a modifier, Tab, Escape or an arrow): a keyboard is in use, so the keys show (commands.css).
// On its release, which no handler stops, as Escape's press is stopped by the sheets it closes.
if(typeof window!=='undefined')window.addEventListener('keyup',e=>{if(e.isTrusted&&(e.metaKey||e.ctrlKey||e.altKey||/^(Tab|Escape|Arrow|Meta|Control|Alt)/.test(e.key)))document.documentElement.setAttribute('data-keys','');},true);

function change(f:(w:Workspace)=>boolean):Promise<void>{
 const id=local.workspace.id,view=workspaceView;
 return commit(c=>{if(c.workspace.id!==id)return null;const next=structuredClone(c.workspace);return f(next)?{...c,workspace:validate(next),dirty:true}:null;},true,{view}).then(()=>render());
}

// All commands: every command by name, with its keys; Enter or a press runs it, where it can run now.
let palette:{dialog:HTMLDialogElement;back:Element|null}|null=null;
function openPalette():void{
 if(palette){palette.dialog.querySelector('input')?.focus();return;}
 for(const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]'))d.close();
 const dialog=document.createElement('dialog');dialog.id='command-palette';dialog.className='command-palette';dialog.setAttribute('aria-label','All commands');
 dialog.innerHTML=`<input id="command-search" type="search" placeholder="Run a command" aria-label="Run a command" autocomplete="off" spellcheck="false" enterkeyhint="go" role="combobox" aria-expanded="true" aria-controls="command-results"><ul id="command-results" role="listbox" aria-label="Commands"></ul><p class="command-palette-foot"><button type="button" data-command="customize">Change keys and buttons</button></p>`;
 const field=dialog.querySelector<HTMLInputElement>('input')!,list=dialog.querySelector<HTMLElement>('ul')!;
 palette={dialog,back:document.activeElement};
 let found:Command[]=[],at=0;
 const draw=()=>{
  found=searchCommands(field.value,COMMANDS.filter(shown));at=Math.min(at,Math.max(0,found.length-1));
  const ready=found.map(available);if(!ready[at]){const first=ready.indexOf(true);if(first>=0)at=first;}
  list.innerHTML=found.length?found.map((c,i)=>{const k=keysOf(c);return `<li role="option" id="command-option-${c.id}" data-run="${c.id}" aria-selected="${i===at}"${ready[i]?'':' aria-disabled="true"'}><span class="command-name">${commandGlyph(c.id)}${esc(c.name)}</span><small>${ready[i]?esc(PLACE_NAMES[c.place]):esc(whyNot(c))}</small><span class="command-keys"${k?` aria-label="${esc(chordText(k,apple))}"`:''}>${caps(k)}</span></li>`;}).join(''):'<li class="command-none">No command has those words.</li>';
  if(found.length)field.setAttribute('aria-activedescendant',`command-option-${found[at].id}`);else field.removeAttribute('aria-activedescendant');
  list.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'});
 };
 const go=(c:Command|undefined)=>{if(!c||!available(c))return;
  // Once the focus has gone back, so what the command focuses keeps it.
  dialog.addEventListener('close',()=>setTimeout(()=>runCommand(c)),{once:true});close();};
 const close=()=>{if(dialog.open)dialog.close();};
 field.addEventListener('input',()=>{at=0;draw();});
 field.addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const step=e.key==='ArrowDown'?1:-1;for(let i=at+step;i>=0&&i<found.length;i+=step)if(available(found[i])){at=i;break;}draw();}
  else if(e.key==='Enter'&&!e.isComposing){e.preventDefault();go(found[at]);}
 });
 list.addEventListener('click',e=>{const id=(e.target as Element).closest<HTMLElement>('[data-run]')?.dataset.run;go(COMMANDS.find(c=>c.id===id));});
 dialog.addEventListener('click',e=>{if(e.target===dialog)close();});
 dialog.addEventListener('close',()=>{const back=palette?.back;palette=null;dialog.remove();if(back instanceof HTMLElement&&back.isConnected)back.focus({preventScroll:true});},{once:true});
 document.body.append(dialog);draw();dialog.showModal();field.focus();
}

// The buttons pinned in a place, and its ⋯ menu: the commands of that place not already on screen there, each with its keys
// and a pin. Where the place has a ⋯ of its own (the task's, the phone's top bar), the list goes in it instead of a second ⋯.
const PIN='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 3h5l-1 5 3 3H5.5l3-3ZM10 11v6"/></svg>';
const MORE='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="4.5" cy="10" r="1.3"/><circle cx="10" cy="10" r="1.3"/><circle cx="15.5" cy="10" r="1.3"/></svg>';
function pinnedButtons(w:Workspace,place:Place):string{
 return COMMANDS.filter(c=>shown(c)&&commandPins(w,c).includes(place)).map(c=>{const k=commandKey(w,c);
  return `<button type="button" class="command-pinned" data-command="${c.id}"${available(c)?'':' hidden'} title="${esc(c.name)}${k?` (${esc(chordText(k,apple))})`:''}"${k?` aria-keyshortcuts="${ariaKeys(k)}"`:''}>${esc(c.name)}</button>`;}).join('');
}
// A command's own control already in the menu (Settings, Move to, Abandon, or New task's stand-in in a phone's ⋯): it is not
// listed a second time, and that control carries the pin instead (mountCommands).
function ownControl(c:Command,menu:Element|null):HTMLElement|null{
 if(!menu||!('click' in c.run))return null;
 const ids=c.run.click.split(',').map(s=>s.trim()).filter(s=>/^#[\w-]+$/.test(s)).map(s=>`[data-unfold="${s.slice(1)}"]`);
 return [...menu.querySelectorAll<HTMLElement>([c.run.click,...ids].join(','))].find(e=>!e.closest('.command-list')&&getComputedStyle(e).display!=='none')??null;
}
const pinButton=(w:Workspace,c:Command,place:Place,native=false)=>{const pinned=commandPins(w,c).includes(place);
 return `<button type="button" class="command-pin" data-pin="${c.id}" data-place="${place}"${native?' data-native=""':''} aria-pressed="${pinned}" aria-label="${pinned?'Unpin':'Pin'} ${esc(c.name)}" title="${pinned?'Unpin':`Pin here as a button`}">${PIN}</button>`;};
function listMarkup(w:Workspace,place:Place,within:Element,menu:Element|null):string{
 // A command whose control is an item of one of the title bar's own menus (the flag's panel, Share, the details) is
 // found there, with its keys, so the list leaves it out, as it does one whose own button is in view.
 const rows=COMMANDS.filter(c=>c.place===place&&shown(c)&&!c.fixed&&!ownControl(c,menu)).filter(c=>{const e=target(c)??(c.controls?document.querySelector<HTMLElement>(c.controls):null);return commandPins(w,c).includes(place)||available(c)&&!(e&&visible(e)&&!within.contains(e))&&!e?.closest('.property-menu,.flag-panel,#property-share,.property-details');});
 return `<div class="command-list" data-place="${place}" role="group" aria-label="${esc(PLACE_NAMES[place])} commands">${rows.map(c=>{const k=commandKey(w,c),ready=available(c);
  return `<div class="command-item"><button type="button" class="command-run" data-command="${c.id}"${ready?'':' disabled'}${k?` aria-keyshortcuts="${ariaKeys(k)}" title="${esc(c.name)} (${esc(chordText(k,apple))})"`:''}><span>${commandGlyph(c.id)}${esc(c.name)}</span><span class="command-keys">${caps(k)}</span></button>${pinButton(w,c,place)}</div>`;}).join('')}${place==='app'?'':`<button type="button" class="command-run command-all" data-command="palette"${commandKey(w,COMMANDS[0])?` aria-keyshortcuts="${ariaKeys(commandKey(w,COMMANDS[0])!)}" title="All commands (${esc(chordText(commandKey(w,COMMANDS[0])!,apple))})"`:''}><span>All commands</span><span class="command-keys">${caps(commandKey(w,COMMANDS[0]))}</span></button>`}</div>`;
}
// Where each place's pins and list go: the bar, and the ⋯ menu the place already has, if any.
function hosts(place:Place):{bar:HTMLElement|null;menu:HTMLElement|null}{
 if(place==='app'){const bar=document.querySelector<HTMLElement>('.workspace-toolbar-actions'),more=document.getElementById('native-toolbar-more');return{bar,menu:more&&!more.hidden?document.getElementById('native-toolbar-overflow'):null};}
 if(place==='task')return{bar:document.querySelector<HTMLElement>('section.focus>.task-heading'),menu:document.querySelector<HTMLElement>('#property-overflow>.task-overflow')??document.getElementById('property-overflow')};
 return{bar:document.querySelector<HTMLElement>('#message-form .message-form-actions'),menu:null};
}
let reopen:Place|null=null;
// After every redraw: a redraw replaces the bars, so the pins and lists go back in, and a menu open when a pin was pressed opens again.
// What only a menu shows goes in once the page is on screen (`later`), or at the press or key that comes first:
// finding which controls are in a menu already measures the page once for each command.
let menus:{fill:()=>void;off:()=>void}|null=null;
const fillMenus=():void=>{const m=menus;menus=null;m?.off();m?.fill();};
export function mountCommands(later=false):void{
 menus?.off();menus=null;const fills:(()=>void)[]=[];
 if(!bound||!local?.workspace)return;
 const w=local.workspace;shownPrefs.w=w;
 // A phone's top bar moves its controls into its ⋯ and back (native-toolbar.ts), so the pins beside them are placed afresh.
 for(const pin of document.querySelectorAll('.command-pin[data-native]'))pin.remove();
 for(const place of PLACES){
  const{bar,menu}=hosts(place);if(!bar)continue;
  if(bar.querySelector(':scope>.command-pins>[popover]:popover-open'))reopen=place;
  bar.querySelector(':scope>.command-pins')?.remove();menu?.querySelector(':scope>.command-list')?.remove();
  const pins=document.createElement('span');pins.className='command-pins';pins.dataset.place=place;pins.innerHTML=pinnedButtons(w,place);
  if(place!=='app'&&!menu)pins.insertAdjacentHTML('beforeend',`<button type="button" class="command-more" popovertarget="command-menu-${place}" aria-label="More ${esc(PLACE_NAMES[place].toLowerCase())} commands" title="More commands">${MORE}</button><div id="command-menu-${place}" class="command-menu" popover></div>`);
  fills.push(()=>{
   const own=menu?COMMANDS.filter(c=>c.place===place&&shown(c)&&!c.fixed).map(c=>[c,ownControl(c,menu)] as const):[],list=place==='app'?'':listMarkup(w,place,menu??bar,menu);
   for(const [c,e] of own)if(!e?.closest('.heading-folded'))(e?.matches('summary')?e.parentElement:e)?.insertAdjacentHTML('afterend',pinButton(w,c,place,true));
   (menu??pins.querySelector('.command-menu'))?.insertAdjacentHTML('beforeend',list);
  });
  // In either top bar its buttons go before its ⋯.
  const more=bar.querySelector(place==='app'?':scope>#native-toolbar-more':':scope>#task-more');
  // Nothing pinned and the place's own ⋯ holding the list: nothing is added to the bar.
  if(pins.childElementCount){if(more)more.before(pins);else bar.append(pins);}
  if(place==='message'){const own=pins.querySelector<HTMLElement>('.command-more'),pop=pins.querySelector<HTMLElement>('[popover]'),v=document.documentElement;
   pop?.addEventListener('beforetoggle',e=>{if((e as ToggleEvent).newState!=='open'||!own)return;const b=own.getBoundingClientRect();pop.style.inset=`auto ${Math.max(8,v.clientWidth-b.right)}px ${v.clientHeight-b.top+6}px auto`;pop.style.setProperty('position-try-fallbacks','none');});
   pop?.addEventListener('toggle',e=>{if((e as ToggleEvent).newState!=='open')return;const r=pop.getBoundingClientRect();if(r.left<8)pop.style.right=`${Math.max(8,v.clientWidth-r.width-8)}px`;});}
  if(reopen===place){reopen=null;later=false;const pop=menu?menu.closest<HTMLElement>('[popover]'):pins.querySelector<HTMLElement>('[popover]');try{pop?.showPopover();}catch{/* Not shown again: nothing lost. */}}
 }
 markKeys();
 menus={fill:()=>{for(const fill of fills)fill();},off:()=>{}};
 if(later)menus.off=afterPaint(fillMenus);else fillMenus();
}
const MENUS='[role=menu],[popover],.property-popover,.native-outline-actions';
export function markKeys(root:ParentNode=document):void{
 const w=local?.workspace;if(!w)return;
 // One look through the page for all of them, not one for each command.
 const rules=COMMANDS.filter(shown).map(c=>{const clicks='click' in c.run?c.run.click.split(',').map(x=>x.trim()):[];
  return{c,selector:[...clicks,...clicks.filter(x=>/^#[\w-]+$/.test(x)).map(x=>`[data-unfold="${x.slice(1)}"]`),...c.controls?[c.controls]:[],`[data-row-command="${c.id}"]`].join(',')};}),found=[...root.querySelectorAll<HTMLElement>(rules.map(r=>r.selector).join(','))];
 for(const {c,selector} of rules){
  const k=commandKey(w,c);
  for(const e of found){
   if(!e.matches(selector))continue;
   if(e.closest('.command-pins,.command-list'))continue;
   const before=e.dataset.keys,old=before?` (${chordText(before,apple)})`:'',now=e.getAttribute('title')??'',base=(old&&now.endsWith(old)?now.slice(0,-old.length):now)||c.name;
   e.querySelector(':scope>.command-keys[data-marked]')?.remove();
   // aria-keyshortcuts a control's own code gave it (My next task's two, Send and next's) stays as it is, and its tooltip, which
   // names those keys already.
   const ours=e.dataset.keysAria!==undefined||!e.hasAttribute('aria-keyshortcuts');
   if(!k){if(ours){e.removeAttribute('aria-keyshortcuts');delete e.dataset.keysAria;}delete e.dataset.keys;e.title=base;continue;}
   const shown=` (${chordText(k,apple)})`;
   if(ours){e.setAttribute('aria-keyshortcuts',ariaKeys(k));e.dataset.keysAria='';}
   e.dataset.keys=k;e.title=!ours||base.includes(chordText(k,apple))?base:base+shown;
   if(e.closest(MENUS)&&!e.querySelector(':scope>kbd,:scope>.command-keys'))e.insertAdjacentHTML('beforeend',`<span class="command-keys" data-marked="" aria-hidden="true">${caps(k)}</span>`);
  }
 }
}
export function bindCommands():void{
 if(bound)return;bound=true;
 for(const kind of ['pointerdown','keydown','click','contextmenu'])window.addEventListener(kind,fillMenus,true);
 document.addEventListener('row-menu',e=>markKeys((e as CustomEvent<Element>).detail));
 document.addEventListener('toolbar-adapted',()=>mountCommands());
 document.addEventListener('click',e=>{
  const el=e.target as Element,pin=el.closest<HTMLElement>('[data-pin]');
  if(pin){
   const id=pin.dataset.pin!,place=pin.dataset.place as Place,c=COMMANDS.find(x=>x.id===id)!,now=pin.getAttribute('aria-pressed')!=='true';
   reopen=place;void change(w=>setCommandPinned(w,c.id,place,now,Date.now())).catch(error);return;
  }
  const run=el.closest<HTMLElement>('[data-command]'),c=COMMANDS.find(x=>x.id===run?.dataset.command);if(!run||!c)return;
  const pop=run.closest<HTMLElement>('[popover]');if(pop?.matches(':popover-open'))pop.hidePopover();
  // The task's ⋯ is no popover: it closes as its own button closes it, so it is not left open behind what the command shows.
  if(run.closest('#property-overflow'))document.getElementById('task-more')?.click();
  // From a sheet (About's keyboard card, All commands): the sheet closes and gives focus back first.
  const sheet=run.closest('dialog');if(sheet){sheet.close();setTimeout(()=>runCommand(c));return;}
  runCommand(c);
 });
}
