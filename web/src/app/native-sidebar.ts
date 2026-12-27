import{bindEdge,dropEdge}from'./edges';
import{taskPageGlyph,treeGlyph}from'./bar-glyphs';
const KEY='taskandeye.native-sidebar.layout.v1';
export const sidePanelName=(shown:boolean):string=>shown?'Hide side panel':'Show side panel';
// Native NavigationSplitView opens the sidebar at 197 points; the beta gives titles a little more room.
const SIDEBAR_IDEAL=240;
const MIN=180,MAX=600,DETAIL_ROOM=320;
// Hidden or not, for a new window on this device; each window keeps its own over a reload (KEY).
const HIDDEN_KEY='taskandeye-side-panel-hidden-v1';
// Beta: until a width is dragged, the sidebar grows with a wide window; a dragged width is this device's, across reloads.
const BETA_WIDTH_KEY='taskandeye.beta.sidebar-width.v1';
let chosen=false;
const wanted=()=>chosen?layout.width:Math.max(SIDEBAR_IDEAL,Math.min(360,Math.round(innerWidth*.24)));
type Layout={visible:boolean;width:number};
let persistLayout=true;
let layout:Layout={visible:true,width:SIDEBAR_IDEAL},observed:HTMLElement|null=null;
function read():void {readSession();readDevice();}
function readSession():void {
  try {const raw=sessionStorage.getItem(KEY);if(raw===null)return;persistLayout=false;const value:unknown=JSON.parse(raw);if(!value||typeof value!=='object')return;
    const v=value as Record<string,unknown>;if(Object.keys(v).some(key=>key!=='visible'&&key!=='width')||typeof v.visible!=='boolean'||typeof v.width!=='number'||!Number.isInteger(v.width)||v.width<MIN||v.width>MAX)return;
    layout={visible:v.visible,width:v.width};persistLayout=true;
  } catch { /* Keep the default layout without replacing an unknown value. */ }
}
function readDevice():void {
  try{if(sessionStorage.getItem(KEY)===null&&localStorage.getItem(HIDDEN_KEY)!==null)layout.visible=false;}catch{ /* It shows. */ }
  try{const width=Number(localStorage.getItem(BETA_WIDTH_KEY));if(Number.isInteger(width)&&width>=MIN&&width<=MAX){layout.width=width;chosen=true;}}catch{ /* The window decides the width. */ }
}
read();
// Each render draws the layout at the width last applied, so rows are never measured at another width first.
let applied:number|undefined;
export const sidebarVisible=():boolean=>layout.visible;
export const renderedSidebarWidth=()=>applied??wanted();
function maxWidth(target:HTMLElement):number {return Math.max(MIN,Math.min(MAX,target.clientWidth-DETAIL_ROOM));}
const opener=():HTMLElement|null=>document.getElementById('sidebar-toggle')??document.getElementById('side-rail');
let shutting=false;
function apply(target:HTMLElement,separator:HTMLElement):void {
  const button=document.getElementById('sidebar-toggle');
  const visible=layout.visible,width=Math.floor(Math.min(wanted(),maxWidth(target)));
  const resizable=visible&&!matchMedia('(max-width: 759px)').matches;
  if(!resizable&&!shutting){
    if(document.activeElement===separator)opener()?.focus({preventScroll:true});
    dropEdge(separator);
  }
  applied=width;target.dataset.sidebarVisible=String(visible);target.dataset.sidebarWidth=String(width);separator.dataset.sidebarWidth=String(width);
  if(button){button.setAttribute('aria-expanded',String(visible));button.setAttribute('aria-controls','task-sidebar');button.setAttribute('aria-label',sidePanelName(visible));button.title=sidePanelName(visible);}
  separator.setAttribute('aria-controls','task-sidebar');separator.setAttribute('aria-valuemin',String(MIN));separator.setAttribute('aria-valuemax',String(maxWidth(target)));
  separator.setAttribute('aria-valuenow',String(width));separator.setAttribute('aria-valuetext',`${chosen?'':'Automatic, '}${width} pixels`);
  separator.setAttribute('aria-hidden',String(!resizable));separator.tabIndex=resizable?0:-1;
}
function save():void {if(!persistLayout)return;try{sessionStorage.setItem(KEY,JSON.stringify(layout));}catch{ /* Layout remains usable for this page. */ }}
export function ensureSidebarVisible():void {if(layout.visible)return;layout.visible=true;const target=document.querySelector<HTMLElement>('.layout'),separator=document.querySelector<HTMLElement>('.sidebar-separator');if(target&&separator)apply(target,separator);save();}
// Shown or hidden for this window and the next (HIDDEN_KEY). from: what had the focus, which goes to its bar where the panel held it: true then.
export function setSidePanel(visible:boolean,from:Element|null=document.activeElement):boolean {
  const target=document.querySelector<HTMLElement>('.layout'),separator=document.querySelector<HTMLElement>('.sidebar-separator');if(!target||!separator||layout.visible===visible)return false;
  const held=!visible&&(from===separator||!!from&&!!target.querySelector('.outline')?.contains(from));
  layout.visible=visible;apply(target,separator);save();
  try{if(visible)localStorage.removeItem(HIDDEN_KEY);else localStorage.setItem(HIDDEN_KEY,'1');}catch{ /* The choice lasts for this window. */ }
  if(held)opener()?.focus({preventScroll:true});
  return held;
}
// Its keys and its row in Settings: on a phone the list takes the task's place.
export function toggleSidePanel():void {if(document.querySelector('.layout[data-phone-pane]')&&matchMedia('(max-width: 759px)').matches)showPhonePane(phonePane==='task'?'outline':'task');else setSidePanel(!layout.visible);}
// The list on screen: a hidden side panel opens, and a phone turns to its list. True where it was not there.
export function showList():boolean {const list=document.getElementById('task-sidebar'),hidden=!list?.getClientRects().length;ensureSidebarVisible();if(document.querySelector('.layout[data-phone-pane]')&&matchMedia('(max-width: 759px)').matches)showPhonePane('outline');return hidden;}
export function bindNativeSidebar():void {
  const target=document.querySelector<HTMLElement>('.layout'),button=document.getElementById('sidebar-toggle') as HTMLButtonElement|null,separator=document.querySelector<HTMLElement>('.sidebar-separator');
  if(!target||!separator)return;
  apply(target,separator);
  separator.onblur=event=>{
    if(event.relatedTarget!==null||!matchMedia('(max-width: 759px)').matches)return;
    // CSS can blur the hidden separator before either resize callback runs.
    queueMicrotask(()=>{if(document.activeElement===document.body&&matchMedia('(max-width: 759px)').matches)(button??document.getElementById('phone-pane'))?.focus({preventScroll:true});});
  };
  if(button){
    let pointerFocus:Element|null=null;
    button.onpointerdown=()=>{pointerFocus=document.activeElement;};
    button.onclick=event=>{const pointer=event.detail>0,active=pointer?pointerFocus:document.activeElement;pointerFocus=null;if(!setSidePanel(!layout.visible,active)&&pointer&&active instanceof HTMLElement&&active.isConnected)active.focus({preventScroll:true});};
  }
  let was={width:layout.width,chosen};
  bindEdge(separator,{
    movable:()=>layout.visible&&!matchMedia('(max-width: 759px)').matches,min:MIN,max:()=>maxWidth(target),
    now:()=>Math.floor(Math.min(wanted(),maxWidth(target))),
    set:value=>{layout.width=Math.max(MIN,Math.min(maxWidth(target),Math.round(value)));chosen=true;apply(target,separator);},
    keep:()=>{save();try{localStorage.setItem(BETA_WIDTH_KEY,String(layout.width));}catch{ /* The width lasts for this page. */ }},
    reset:()=>{
      chosen=false;
try{localStorage.removeItem(BETA_WIDTH_KEY);}catch{ /* Forgotten for this page only. */ }
      apply(target,separator);
    },
    ends:['before'],begin:()=>{was={width:layout.width,chosen};},
    // Closed as it would be, with the edge still under the hand; back, it is the width the hand is at.
    shut:end=>{shutting=!!end;if(end)target.dataset.edgeShut='side';else delete target.dataset.edgeShut;layout.visible=!end;apply(target,separator);},
    close:()=>{shutting=false;target.removeAttribute('data-edge-shut');layout.width=was.width;chosen=was.chosen;layout.visible=true;setSidePanel(false,separator);},
  });
  observer??=bindWindow();
  if(observed!==target){observer.disconnect();observer.observe(target);observed=target;}
}
// Window-wide listeners start with the first sidebar, so a module that only needs the phone pane state loads without a DOM.
let observer:ResizeObserver|undefined;
function bindWindow():ResizeObserver {
  const refit=()=>{const target=observed,separator=document.querySelector<HTMLElement>('.sidebar-separator');if(target&&separator)apply(target,separator);};
  window.addEventListener('resize',refit,{passive:true});
  matchMedia('(min-width:760px)').addEventListener('change',event=>{
    const active=document.activeElement;if(!(active instanceof HTMLElement)||!active.closest('.workspace-shell'))return;
    if(event.matches)window.scrollTo({top:0});else active.scrollIntoView({block:'nearest'});
  });
  // Beta: ⌘F (Ctrl+F) opens search, on a phone from the list pane, where the field lives.
  document.addEventListener('keydown',event=>{
    if(event.key.toLowerCase()!=='f'||!(event.metaKey||event.ctrlKey)||event.altKey||event.shiftKey||event.isComposing||document.querySelector('dialog[open]'))return;
    const field=document.getElementById('search') as HTMLInputElement|null;if(!field)return;
    event.preventDefault();showList();field.focus();field.select();
  });
  return new ResizeObserver(refit);
}

// Beta phone layout shows one pane at a time and leads with the task.
let phonePane:'task'|'outline'='task';
// The page keeps each pane's place (app.ts): told as one is left and as the other shows.
type PaneScroll={leave:(pane:'task'|'outline')=>void;show:(pane:'task'|'outline')=>void};
let paneScroll:PaneScroll|null=null;
export function keepPaneScroll(hooks:PaneScroll):void{paneScroll=hooks;}
export function currentPhonePane():'task'|'outline' {return phonePane;}
export function showPhonePane(pane:'task'|'outline'):void {
  const switching=pane!==phonePane;
  if(switching)paneScroll?.leave(phonePane);
  phonePane=pane;
  const button=document.getElementById('phone-pane'),layout=document.querySelector<HTMLElement>('.layout');
  if(button&&layout){layout.dataset.phonePane=phonePane;const shown=phonePane==='outline';button.setAttribute('aria-expanded',String(shown));button.setAttribute('aria-label',sidePanelName(shown));button.title=sidePanelName(shown);if(switching)button.innerHTML=shown?taskPageGlyph():treeGlyph();}
  if(switching)paneScroll?.show(pane);
  // After a render that switched the pane has drawn the task it switched to.
  queueMicrotask(()=>document.dispatchEvent(new CustomEvent('phone-pane',{detail:switching})));
}
// Whether what is on screen changed with it: opening another task in the pane already shown moves nothing a redraw has not measured itself.
export const paneSwitched=(e:Event):boolean=>(e as CustomEvent).detail!==false;
export function bindPhonePane():void {
  const pane=document.getElementById('phone-pane');
  if(pane)pane.onclick=()=>showPhonePane(phonePane==='task'?'outline':'task');
}
