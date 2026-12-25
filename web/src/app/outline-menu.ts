type OutlineMenuCommand='expand'|'collapse'|'development';
type Options={isCurrent:()=>boolean;developmentAvailable:()=>boolean;run:(command:OutlineMenuCommand)=>void};
type Binding={root:HTMLElement;trigger:HTMLButtonElement;popup:HTMLElement;options:Options;focused?:HTMLElement};
let active:Binding|undefined,outsideBound=false;
const MODE_TITLES:Record<string,string>={'not-completed':'Showing open tasks',all:'Showing all tasks',completed:'Showing completed tasks','completed-today':'Showing tasks completed today',priority:'Showing open tasks by Priority',importance:'Showing open tasks by Importance',urgency:'Showing open tasks by Urgency',review:'Showing what agents did and asked for'};
const tick='<path class="mark" d="M6.8 10.2l2.2 2.2 4.2-4.6"/>',dot='<circle class="fill" cx="10" cy="10" r="7"/>';
const MODE_ICONS:Record<string,string>={'not-completed':'<circle cx="10" cy="10" r="6.5"/>',completed:dot+tick,'completed-today':`${dot}<path class="mark" d="M10 6v4.2l2.8 1.8"/>`,all:'<circle cx="7" cy="10" r="5.5"/><g transform="translate(11 0)">'+dot+tick+'</g>',review:'<path d="M3 11.5h4.5l1.5 2h2l1.5-2H17M3 11.5l2-7h10l2 7v4H3z"/>'};
// While Set by or Assigned to filters the tree, a filled funnel fills the button beside the view's badge.
const PEOPLE_MARK='<svg class="people-mark" viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 4.5h13l-5 6v5l-3-1.5v-3.5z"/></svg>';
export const modeIcon=(mode:string):string=>`<svg class="mode-icon${mode==='all'?' mode-all':''}" viewBox="0 0 ${mode==='all'?31:20} 20" aria-hidden="true">${MODE_ICONS[mode]??MODE_ICONS['not-completed']}</svg>`;
export function outlineMenu(extra='',lead='',status='',after='',title=MODE_TITLES[status],people=false):string {
 return `<div class="outline-menu"><button type="button" class="outline-menu-trigger" aria-label="${title}" aria-haspopup="menu" aria-expanded="false" aria-controls="outline-menu-popup"${` title="${title}"${people?' data-people-filter':''}`}>${modeIcon(status)+(people?PEOPLE_MARK:'')}</button><div id="outline-menu-popup" class="outline-menu-popup" role="menu" aria-label="Outline actions" hidden>${lead}${''}${extra}</div>${after}</div>`;
}
function close(binding:Binding,restore=false):void {
 binding.trigger.setAttribute('aria-expanded','false');binding.popup.hidden=true;
 if(restore&&binding.root.isConnected&&binding.options.isCurrent())binding.trigger.focus({preventScroll:true});
}
function current(binding:Binding):boolean{return active===binding&&binding.root.isConnected&&binding.options.isCurrent();}
// A redraw of the outline closes the menu; a choice that should leave it open opens it again on the item chosen.
export function reopenOutlineMenu(item:HTMLElement):void {
 if(!active||!current(active)||!active.popup.contains(item))return;
 active.trigger.setAttribute('aria-expanded','true');active.popup.hidden=false;focusItem(item as HTMLButtonElement);
}
// Beta: the button's name says what Set by and Assigned to filter.
export function markOutlineFilter(mode:string,title=MODE_TITLES[mode],people=false):void {
 const trigger=document.querySelector('.outline-head .outline-menu-trigger');if(!trigger)return;trigger.toggleAttribute('data-people-filter',people);if(trigger.getAttribute('aria-label')===title)return;
 trigger.setAttribute('title',title);trigger.setAttribute('aria-label',title);trigger.innerHTML=modeIcon(mode)+(people?PEOPLE_MARK:'');
 // Its keys go back in the new tooltip (commands.ts).
 document.dispatchEvent(new CustomEvent<Element>('row-menu',{detail:trigger.parentElement!}));
}
export function refreshOutlineMenu():void {
 if(!active)return;close(active,!active.popup.hidden&&active.popup.contains(document.activeElement));
 const development=active.popup.querySelector<HTMLButtonElement>('[data-outline-all="development"]');
 if(development){development.disabled=!current(active)||!active.options.developmentAvailable();development.title=development.disabled?'Task&I development is unavailable in this workspace.':'';}
}
export function bindOutlineMenu(options:Options):void {
 const prior=active,reopen=!!prior&&!prior.popup.hidden&&!prior.root.isConnected&&prior.options.isCurrent();
 const restore=!!active&&!active.popup.hidden&&!active.root.isConnected&&!!active.focused&&active.popup.contains(active.focused)&&active.options.isCurrent()&&document.activeElement===document.body;
 if(active)close(active);
 const root=document.querySelector<HTMLElement>('.outline-menu'),trigger=root?.querySelector<HTMLButtonElement>('.outline-menu-trigger'),popup=root?.querySelector<HTMLElement>('.outline-menu-popup');
 active=undefined;if(!root||!trigger||!popup)return;
 const binding:Binding={root,trigger,popup,options};active=binding;
 const items=()=>[...popup.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled):not([hidden]):not([hidden] *)')];
 const show=()=>{trigger.setAttribute('aria-expanded','true');popup.hidden=false;popup.classList.remove('opens-above');const bounds=root.getBoundingClientRect(),height=popup.getBoundingClientRect().height,below=innerHeight-bounds.bottom-8,above=bounds.top-8;popup.classList.toggle('opens-above',below<height&&above>below);};
 const open=(last=false)=>{if(!current(binding)||document.querySelector('dialog[open]'))return;refreshOutlineMenu();show();const controls=items();focusItem(controls[last?controls.length-1:0]);};
 trigger.onclick=()=>{if(!current(binding))return;if(popup.hidden)open();else close(binding,true);};
 trigger.onkeydown=e=>{
  if(e.isComposing||!['Enter',' ','ArrowDown','ArrowUp'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();if(!e.repeat)open(e.key==='ArrowUp');
 };
 popup.onkeydown=e=>{
  if(!current(binding)||popup.hidden||e.isComposing)return;
  if(e.key==='Enter'&&(e.target as HTMLElement).getAttribute('role')==='menuitemradio'){e.preventDefault();(e.target as HTMLElement).click();}
  else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(binding,true);}
  else if(e.key==='Tab')close(binding,true);
  else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   e.preventDefault();e.stopPropagation();const controls=items(),index=controls.indexOf(document.activeElement as HTMLButtonElement);
   const next=e.key==='Home'?0:e.key==='End'?controls.length-1:(index+(e.key==='ArrowDown'?1:controls.length-1))%controls.length;
   focusItem(controls[next]);
  }
 };
 popup.querySelectorAll<HTMLInputElement>('[role="menuitemradio"]').forEach(item=>item.onclick=()=>close(binding,true));
 popup.querySelectorAll<HTMLButtonElement>('[data-outline-all]').forEach(item=>item.onclick=()=>{
  if(!current(binding)||popup.hidden||item.disabled)return;
  const command=item.dataset.outlineAll as OutlineMenuCommand;close(binding);
  options.run(command);
  
 });
 if(!outsideBound){
  document.addEventListener('pointerdown',event=>{if(active&&!active.root.contains(event.target as Node))close(active);});
  document.addEventListener('focusin',event=>{if(!active)return;if(active.root.contains(event.target as Node))active.focused=event.target as HTMLElement;else{active.focused=undefined;close(active);}});
  outsideBound=true;
 }
 refreshOutlineMenu();
 if(reopen&&!document.querySelector('dialog[open]')){
  show();
  if(restore){const all=(p:HTMLElement)=>[...p.querySelectorAll<HTMLElement>('[role^="menuitem"]')];(all(popup)[all(prior.popup).indexOf(prior.focused!)]??trigger).focus({preventScroll:true});}
 }else if(restore)trigger.focus({preventScroll:true});
}

function focusItem(item:HTMLButtonElement|undefined):void {item?.focus({preventScroll:true});item?.scrollIntoView({block:'nearest',inline:'nearest'});}
