const PANELS='.property-popover,.outline-menu-popup,dialog,[popover]';
// Popovers a redraw closes that hold no more than their markup, so they can be opened again. The others are filled as they open.
const REOPENED='.time-available-menu,.choice-menu,.native-toolbar-overflow,.message-details,.message-to-popover,.info-tip-text';
const isOpen=(p:Element):boolean=>p.hasAttribute('popover')?p.matches(':popover-open'):p instanceof HTMLDialogElement?p.open:!(p as HTMLElement).hidden;
type Field=HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement;
const isField=(e:Element):e is Field=>e instanceof HTMLInputElement||e instanceof HTMLTextAreaElement||e instanceof HTMLSelectElement;
const ticked=(e:Field):e is HTMLInputElement=>e instanceof HTMLInputElement&&(e.type==='checkbox'||e.type==='radio');
const CONTROLS='a[href],button,input,select,textarea,summary,[tabindex]';
// What says an element drawn again is the one it was: its id, or its kind and the names it was given, and which of those alike it is.
const sign=(e:Element):string=>e.id?`#${e.id}`:JSON.stringify([e.tagName,e.classList[0]??'',e.getAttribute('name'),ticked(e as Field)?(e as HTMLInputElement).value:null,{...(e as HTMLElement).dataset},e.getAttribute('aria-controls'),e.getAttribute('aria-label')]);
type Mark={sign:string;tag:string;nth:number};
const like=(within:ParentNode,m:Pick<Mark,'sign'|'tag'>):Element[]=>m.sign[0]==='#'?[...within.querySelectorAll('#'+CSS.escape(m.sign.slice(1)))]:[...within.querySelectorAll(m.tag)].filter(e=>sign(e)===m.sign);
const markOf=(within:ParentNode,e:Element):Mark=>{const m={sign:sign(e),tag:e.tagName.toLowerCase()};return{...m,nth:like(within,m).indexOf(e)};};
const again=(within:ParentNode,m:Mark):Element|undefined=>like(within,m)[m.nth];
const drawnValue=(e:Field):string=>e instanceof HTMLSelectElement?[...e.options].filter(o=>o.defaultSelected).map(o=>o.value).join('\n'):ticked(e)?String(e.defaultChecked):e.defaultValue;
const valueOf=(e:Field):string=>ticked(e)?String(e.checked):e.value;
type Kept={panel:Element;mark:Mark;scrolls:{mark:Mark|null;top:number;left:number}[];focus:{mark:Mark;at:number;range:[number,number]|null}|null;fields:{mark:Mark;drawn:string;value:string}[];folds:{mark:Mark;open:boolean}[]};
export function keepPanels(within:ParentNode,unasked:boolean):()=>void{
 const active=document.activeElement,panels:Kept[]=[...within.querySelectorAll(PANELS)].filter(p=>isOpen(p)).map(panel=>{
  const inside=[...panel.querySelectorAll<HTMLElement>('*')];
  return{panel,mark:markOf(within,panel),
   scrolls:[panel as HTMLElement,...inside].filter(e=>e.scrollTop||e.scrollLeft).map(e=>({mark:e===panel?null:markOf(panel,e),top:e.scrollTop,left:e.scrollLeft})),
   focus:active&&active!==panel&&panel.contains(active)?{mark:markOf(panel,active),at:[...panel.querySelectorAll(CONTROLS)].indexOf(active),range:rangeOf(active)}:null,
   fields:unasked?inside.filter(isField).filter(e=>!(e instanceof HTMLInputElement&&['file','hidden'].includes(e.type))&&valueOf(e)!==drawnValue(e)&&!(e instanceof HTMLSelectElement&&!drawnValue(e)&&!e.selectedIndex)).map(e=>({mark:markOf(panel,e),drawn:drawnValue(e),value:valueOf(e)})):[],
   folds:unasked?inside.filter(e=>e instanceof HTMLDetailsElement).map(e=>({mark:markOf(panel,e),open:(e as HTMLDetailsElement).open})):[]};
 });
 if(!panels.length)return()=>{};
 return()=>{for(const k of panels){
  const panel=k.panel.isConnected?k.panel:again(within,k.mark);if(!panel)continue;
  if(!isOpen(panel)){if(!unasked||!panel.matches(REOPENED))continue;(panel as HTMLElement).showPopover();}
  for(const f of k.folds){const e=again(panel,f.mark);if(e instanceof HTMLDetailsElement)e.open=f.open;}
  for(const f of k.fields){const e=again(panel,f.mark);if(e&&isField(e)&&drawnValue(e)===f.drawn){if(ticked(e))e.checked=f.value==='true';else e.value=f.value;}}
  // Before the scroll, so that nothing the focus shows moves it after.
  const now=document.activeElement;
  if(k.focus&&(!now||now===document.body||now===panel||now===document.documentElement)){
   const e=(again(panel,k.focus.mark)??(unasked?panel.querySelectorAll(CONTROLS)[k.focus.at]:undefined)) as HTMLElement|undefined;
   if(e?.getClientRects().length){e.focus({preventScroll:true});if(k.focus.range)try{(e as HTMLInputElement).setSelectionRange(...k.focus.range);}catch{/* No caret in this one. */}}
  }
  for(const s of k.scrolls){const e=s.mark?again(panel,s.mark):panel;if(e){e.scrollTop=s.top;e.scrollLeft=s.left;}}
 }};
}
function rangeOf(e:Element):[number,number]|null{try{const f=e as HTMLInputElement;return typeof f.selectionStart==='number'&&typeof f.selectionEnd==='number'?[f.selectionStart,f.selectionEnd]:null;}catch{return null;}}
