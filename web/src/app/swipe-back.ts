import{neighbour,stepTask}from'./task-history';
export const EDGE=32,LOCK=10,HOLD=800;
// Whether a touch that has moved this far is a swipe, a scroll or a selection, or not yet either.
export function swipeStarts(dx:number,dy:number,held:number):'swipe'|'other'|null{
 if(Math.max(Math.abs(dx),Math.abs(dy))<LOCK)return held>HOLD?'other':null;
 return held<=HOLD&&Math.abs(dx)>1.5*Math.abs(dy)?'swipe':'other';
}
// Let go here, it goes: a third of the way across, or a flick of 48 px still moving that way (speed in px per ms).
export const swipeGoes=(dx:number,speed:number,width:number):boolean=>Math.abs(dx)>=width/3||Math.abs(dx)>=48&&speed*Math.sign(dx)>=0.4;
const ARROW='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 10H4M9 5l-5 5 5 5"/></svg>';
type Drag={id:number;x:number;y:number;at:number;pane:HTMLElement;on:boolean;dx:number;track:[number,number][]};
export function bindSwipeBack(titleOf:(id:string)=>string|null):void{
 let drag:Drag|null=null,peek:HTMLElement|null=null;
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches,width=()=>document.documentElement.clientWidth;
 // Not from a field, a slider, a sheet or a menu, nor from what scrolls sideways itself, nor within 32 px of an edge, where the
 // swipe is the system's own; a zoomed page pans.
 const counts=(target:Element,x:number):boolean=>{
  if(!matchMedia('(max-width:759px)').matches||(window.visualViewport?.scale??1)>1||x<EDGE||x>width()-EDGE||!target.closest('.focus')||target.closest('input,textarea,select,[contenteditable],[role=slider],[role=separator],dialog,[popover],.property-popover')||document.querySelector('dialog[open]'))return false;
  for(let e:Element|null=target;e&&e!==document.body;e=e.parentElement)if(e.scrollWidth>e.clientWidth&&/auto|scroll/.test(getComputedStyle(e).overflowX))return false;
  return true;
 };
 const way=(dx:number):-1|1=>dx>0?-1:1;
 const speed=(d:Drag):number=>{const [x,at]=d.track[0],[x2,at2]=d.track.at(-1)!;return at2>at?(x2-x)/(at2-at):0;};
 // With reduced motion the task stays still: the name shows at the edge, over it, only once letting go would go there.
 function follow(d:Drag):void{
  const to=neighbour(way(d.dx)),goes=!!to&&swipeGoes(d.dx,0,width()),still=reduced(),shift=to?d.dx:Math.sign(d.dx)*Math.min(32,Math.abs(d.dx)/4);
  if(!still)d.pane.style.transform=`translateX(${shift}px)`;
  if(!to||still&&!goes){peek?.remove();peek=null;return;}
  if(!peek?.isConnected){peek=document.createElement('div');peek.className='swipe-peek';peek.setAttribute('aria-hidden','true');peek.innerHTML=ARROW+'<span></span>';d.pane.before(peek);}
  const top=document.querySelector('.layout')!.getBoundingClientRect().top,name=to.id?titleOf(to.id):null;
  peek.toggleAttribute('data-still',still);if(!still){peek.style.top=`${top}px`;peek.style.width=`${Math.abs(shift)}px`;}
  peek.dataset.side=d.dx>0?'left':'right';peek.toggleAttribute('data-goes',goes);peek.querySelector('span')!.textContent=name??(d.dx>0?'Back':'Forward');
 }
 const keep=():void=>{const d=drag;if(!d?.on)return;const pane=d.pane.isConnected?d.pane:document.querySelector<HTMLElement>('.focus');if(pane&&(pane!==d.pane||peek&&!peek.isConnected)){d.pane=pane;follow(d);}requestAnimationFrame(keep);};
 function settle(d:Drag):void{
  const from=d.pane.style.transform;d.pane.style.transform='';peek?.remove();peek=null;d.pane.dispatchEvent(new Event('swipe-end',{bubbles:true}));
  if(from&&!reduced())d.pane.animate([{transform:from},{transform:'none'}],{duration:180,easing:'ease-out'});
 }
 function go(d:Drag):void{
  const dir=way(d.dx),side=Math.sign(d.dx),from=d.pane.style.transform;peek?.remove();peek=null;d.pane.style.transform='';
  if(reduced()){stepTask(dir);return;}
  const out=d.pane.animate([{transform:from},{transform:`translateX(${side*width()}px)`}],{duration:120,easing:'ease-in',fill:'forwards'});
  const arrive=()=>{clearTimeout(late);removeEventListener('popstate',arrive);requestAnimationFrame(()=>{out.cancel();document.querySelector('.focus')?.animate([{transform:`translateX(${-side*32}px)`,opacity:0},{transform:'none',opacity:1}],{duration:160,easing:'ease-out'});});};
  let late=0;
  void out.finished.then(()=>{addEventListener('popstate',arrive);late=window.setTimeout(arrive,700);stepTask(dir);},()=>{});
 }
 const stop=()=>{const d=drag;drag=null;if(d?.on)settle(d);};
 document.addEventListener('pointerdown',e=>{
  if(drag){stop();return;}
  if(e.pointerType!=='touch'||!e.isPrimary||!counts(e.target as Element,e.clientX))return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,pane:(e.target as Element).closest<HTMLElement>('.focus')!,on:false,dx:0,track:[[e.clientX,e.timeStamp]]};
 },{passive:true});
 document.addEventListener('pointermove',e=>{
  const d=drag;if(!d||e.pointerId!==d.id)return;
  if(!d.on){
   const kind=swipeStarts(e.clientX-d.x,e.clientY-d.y,e.timeStamp-d.at);if(!kind)return;
   if(kind==='other'||!getSelection()?.isCollapsed){drag=null;return;}
   d.on=true;requestAnimationFrame(keep);
  }
  d.dx=e.clientX-d.x;d.track.push([e.clientX,e.timeStamp]);while(d.track.length>2&&e.timeStamp-d.track[0][1]>80)d.track.shift();
  follow(d);
 },{passive:true});
 document.addEventListener('pointerup',e=>{
  const d=drag;if(!d||e.pointerId!==d.id)return;drag=null;if(!d.on)return;
  // A finger that has stopped before it lifts is not flicking.
  const quick=e.timeStamp-d.track.at(-1)![1]<60?speed(d):0;
  if(neighbour(way(d.dx))&&swipeGoes(d.dx,quick,width()))go(d);else settle(d);
 },{passive:true});
 document.addEventListener('pointercancel',stop,{passive:true});
}
