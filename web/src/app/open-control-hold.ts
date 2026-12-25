export const OPEN_HOLD_MS=60000;
// The toolbar's Time available popover and, on a phone, its ⋯ menu are drawn afresh, closed, by every redraw too.
const POPOVERS='.message-to-popover,.message-details,.message-context-menu,.message-move-popover,.choice-menu,.time-available-menu,.native-toolbar-overflow';
const field=(e:EventTarget|null):e is HTMLElement=>e instanceof HTMLSelectElement||e instanceof HTMLInputElement&&(e.classList.contains('crumb-importance-input')||e.id==='away-minutes');
const PROPERTY='.property-popover:not([hidden])';
const open=(p:Element):boolean=>{try{return p.matches(':popover-open');}catch{return false;}};
export function holdOpenControls(scope:Element,released:()=>void,now:()=>number=Date.now):()=>boolean{
 let since=0,modalSince=0,held:EventTarget|null=null,acted:EventTarget|null=null;const actedPopovers=new WeakSet<Element>(),touched=new Map<string,number>();
 const propertyOf=(t:EventTarget|null)=>t instanceof Element?t.closest('.property-popover'):null;
 const begin=(t:EventTarget|null)=>{held=t;acted=null;since=now();};
 // A select is open when the person pressed it or opened it from the keyboard, not when a script or a closing dialog gave it focus
 // (a focused select left behind would hold every redraw). The importance field is only ever focused to be typed in.
 scope.addEventListener('pointerdown',e=>{if(e.target instanceof HTMLSelectElement)begin(e.target);},true);
 scope.addEventListener('keydown',e=>{const k=(e as KeyboardEvent).key;if(e.target instanceof HTMLSelectElement&&[' ','ArrowDown','ArrowUp','Enter'].includes(k))begin(e.target);if(k==='Enter'&&field(e.target))acted=e.target;},true);
 scope.addEventListener('focusin',e=>{if(e.target instanceof HTMLInputElement&&field(e.target))begin(e.target);});
 scope.addEventListener('focusout',e=>{if(e.target===held){held=null;acted=null;released();}});
 scope.addEventListener('change',e=>{if(field(e.target))acted=e.target;},true);
 scope.addEventListener('click',e=>{const t=e.target;if(!(t instanceof Element)||!t.closest('button,a,summary'))return;const p=t.closest(POPOVERS);if(p)actedPopovers.add(p);},true);
 for(const type of['pointerdown','input'])scope.addEventListener(type,e=>{const p=propertyOf(e.target);if(p?.id&&!(e.target instanceof Element&&e.target.closest('button,a')))touched.set(p.id,now());},true);
 scope.addEventListener('change',e=>{const p=propertyOf(e.target);if(p&&touched.delete(p.id))released();},true);
 scope.addEventListener('click',e=>{const t=e.target,p=propertyOf(t);if(p&&t instanceof Element&&t.closest('button,a')&&touched.delete(p.id))released();},true);
 scope.addEventListener('focusout',e=>{if(propertyOf(e.target))released();});
 scope.addEventListener('toggle',e=>{const p=e.target;if(!(p instanceof Element)||!p.matches(POPOVERS))return;if(open(p)){actedPopovers.delete(p);since=now();}else released();},true);
 scope.addEventListener('swipe-end',()=>released());
 return()=>{
  if(scope.querySelector('.swipe-peek'))return true;
  for(const[id,at0]of[...touched])if(now()-at0>=OPEN_HOLD_MS||!scope.querySelector(PROPERTY+'#'+CSS.escape(id)))touched.delete(id);
  if(touched.size)return true;
  // A modal drawn with the task (Complete all?, Revert to last save?) is shown again by a redraw, its focus back on Cancel and its
  // list at the top: one tabbed to Complete all would take Return as Cancel. Its own buttons and Escape redraw at once.
  if(!scope.querySelector('dialog[open]'))modalSince=0;else if(now()-(modalSince||=now())<OPEN_HOLD_MS)return true;
  if(now()-since>=OPEN_HOLD_MS)return false;
  const at=document.activeElement;
  if(held!==null&&at===held&&at!==acted&&scope.contains(at))return true;
  return[...scope.querySelectorAll(POPOVERS)].some(p=>open(p)&&!actedPopovers.has(p)&&!(acted instanceof Node&&p.contains(acted)));
 };
}
