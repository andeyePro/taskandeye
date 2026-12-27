import{aiHidden}from'../hide-ai';
import{choosableDevices,deviceName,hereNames,ownDevices}from'../priority-navigation';
import{nextMode,setNextMode,type NextMode}from'../next-mode';
import{deviceLabel}from'../platform';
import{escapeHtml as esc}from'../plain-links';
import{local,render}from'./state';
import{pressEnergy}from'./energy';
import{askUntil,reopenReview,reviewPending}from'./decks';
import{openUnblock}from'./unblock';
import{menuName}from'./hold-tip';
import'./next-mode.css';

// A phone toolbar too crowded for the tired body and brain buttons (fitToolbar) offers them here instead.
const energyHidden=():boolean=>{const b=document.getElementById('energy-body');return!!b&&getComputedStyle(b).display==='none';};
// "↗": heading out with that device.
const LEAVING='↗';
function hereName():string|null{
 const own=ownDevices(),kinds=hereNames();
 return !kinds?null:own?deviceName(local.workspace,own.here):deviceLabel(kinds[1]??kinds[0]);
}
const others=()=>{const here=ownDevices()?.here;return choosableDevices(local.workspace).filter(d=>d.id!==here);};
// The mode in force: one naming a device no longer offered, or with no name for this one, is All tasks.
function inForce():{mode:NextMode;name:string}|null{
 const mode=nextMode(),here=hereName();
 if(mode.kind==='unblock')return{mode,name:'Unblock'};
 if(!here||mode.kind==='all')return null;
 if(mode.kind==='only')return{mode,name:here};
 const other=others().find(d=>d.id===mode.device);
 return other?{mode,name:other.name}:null;
}
export function drawNext(button:HTMLElement,chevron:string):void{
 const on=inForce();
 button.setAttribute('aria-haspopup','menu');
 if(!on){button.removeAttribute('data-mode');button.setAttribute('aria-label','Next');button.innerHTML=chevron;return;}
 const leaving=on.mode.kind==='before',unblock=on.mode.kind==='unblock';
 button.dataset.mode=on.mode.kind;
 button.innerHTML=`<span class="next-mode-name">${leaving?`<span aria-hidden="true">${LEAVING}</span>`:''}${esc(on.name)}</span>${chevron}`;
 button.setAttribute('aria-label',unblock?'Next, only what agents are waiting on you for':`Next, ${leaving?'before leaving with':'only for'} ${on.name}`);
 button.title=unblock?'Next: only what agents are waiting on you for. Right-click to change':`Next: ${leaving?`before leaving with ${on.name}`:`only for ${on.name}`}. Right-click to change`;
}
// What Next says when the mode leaves nothing, with the way back to All tasks; false with no mode in force.
export function offerAllTasks():boolean{
 const on=inForce(),notice=document.getElementById('notice');if(!on||!notice)return false;
 notice.innerHTML=`<span>${esc(on.mode.kind==='unblock'?'No agent is waiting on you':on.mode.kind==='only'?`Nothing here needs ${on.name}`:`Nothing here would hold you up on ${on.name}`)}</span><div class="next-prompt-actions"><button type="button" id="next-all-tasks">All tasks</button></div><button type="button" aria-label="Dismiss notice">×</button>`;
 const[all,dismiss]=notice.querySelectorAll('button'),close=()=>notice.replaceChildren();
 all.onclick=()=>{close();choose({kind:'all'});};
 dismiss.onclick=close;
 return true;
}
function choose(mode:NextMode):void{setNextMode(mode);render();document.getElementById('next')?.focus({preventScroll:true});}

let menu:HTMLElement|null=null,opener='next';
function closeMenu(focus:boolean):void{menu?.remove();menu=null;const b=document.getElementById(opener);b?.setAttribute('aria-expanded','false');if(focus)b?.focus({preventScroll:true});}
function openMenu(button:HTMLElement):void{
 const here=hereName();
 closeMenu(false);opener=button.id;
 const on=inForce()?.mode??{kind:'all'},item=(m:NextMode,label:string)=>`<button type="button" role="menuitemradio" aria-checked="${JSON.stringify(m)===JSON.stringify(on)}" data-next-mode='${esc(JSON.stringify(m))}'>${esc(label)}</button>`;
 const away=others();
 menu=document.createElement('div');menu.id='next-mode-menu';menu.className='next-mode-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','What Next offers');
 const modes=here?item({kind:'all'},'All tasks')+item({kind:'only'},`Only ${here}`)+(away.length?`<div class="next-mode-group" role="group" aria-label="Before leaving with"><p aria-hidden="true">Before leaving with ▸</p>${away.map(d=>item({kind:'before',device:d.id},d.name)).join('')}</div>`:'')+'<hr>':on.kind==='unblock'?item({kind:'all'},'All tasks')+'<hr>':'';
 menu.innerHTML=menuName(button)+modes+(energyHidden()?'<button type="button" role="menuitem" data-next-energy="body">Too tired in the body for this</button><button type="button" role="menuitem" data-next-energy="mind">Too tired in the mind for this</button><hr>':'')+`<button type="button" role="menuitem" data-next-decks>${reviewPending()?'Back to the review':'Clear the decks…'}</button>`+(aiHidden()?'':'<button type="button" role="menuitem" data-next-unblock>Unblock agents…</button>')+'<button type="button" role="menuitem" data-next-settings>Settings for Next…</button>';
 document.body.append(menu);
 const r=button.getBoundingClientRect(),below=r.bottom+6;menu.style.top=`${Math.round(below+menu.offsetHeight<=innerHeight-8?below:Math.max(8,r.top-6-menu.offsetHeight))}px`;menu.style.left=`${Math.round(Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8)))}px`;
 button.setAttribute('aria-expanded','true');
 (menu.querySelector<HTMLElement>('[aria-checked=true]')??menu.querySelector<HTMLElement>('button'))!.focus({preventScroll:true});
 menu.addEventListener('click',e=>{
  const b=(e.target as Element).closest<HTMLElement>('button');if(!b)return;
  if(b.dataset.nextEnergy){closeMenu(false);void pressEnergy(b.dataset.nextEnergy as 'body'|'mind');return;}
  if(b.hasAttribute('data-next-decks')){closeMenu(false);if(reviewPending())reopenReview();else askUntil();return;}
  if(b.hasAttribute('data-next-unblock')){closeMenu(false);openUnblock();return;}
  if(b.hasAttribute('data-next-settings')){closeMenu(false);location.hash='#settings/strategy';return;}
  closeMenu(false);choose(JSON.parse(b.dataset.nextMode!) as NextMode);
 });
 menu.addEventListener('keydown',e=>{
  const items=[...menu!.querySelectorAll<HTMLElement>('button')],at=items.indexOf(document.activeElement as HTMLElement);
  if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();e.stopPropagation();closeMenu(true);return;}
  const to={ArrowDown:at+1,ArrowUp:at-1,Home:0,End:items.length-1}[e.key];if(to===undefined)return;
  e.preventDefault();items[(to+items.length)%items.length].focus();
 });
}
if(typeof document!=='undefined'){
 const onNext=(e:Event)=>(e.target as Element).closest?.('#next,#post-next,#corner-next') as HTMLElement|null;
 let held:ReturnType<typeof setTimeout>|undefined,heldAt={x:0,y:0},swallow=false;
 document.addEventListener('contextmenu',e=>{const b=onNext(e);if(!b)return;e.preventDefault();clearTimeout(held);if(!menu)openMenu(b);});
 // A held press on a touch screen: the click it ends in must not press Next.
 document.addEventListener('pointerdown',e=>{
  clearTimeout(held);swallow=false;
  if(menu&&!(e.target as Element).closest?.('#next-mode-menu,#next,#post-next,#corner-next'))closeMenu(false);
  const b=onNext(e);if(!b||e.pointerType==='mouse')return;
  heldAt={x:e.clientX,y:e.clientY};held=setTimeout(()=>{swallow=true;openMenu(b);},500);
 });
 document.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-heldAt.x,e.clientY-heldAt.y)>10)clearTimeout(held);});
 for(const type of['pointerup','pointercancel'])document.addEventListener(type,()=>clearTimeout(held));
 window.addEventListener('click',e=>{if(!swallow||!onNext(e))return;swallow=false;e.preventDefault();e.stopImmediatePropagation();},true);
 document.addEventListener('keydown',e=>{const b=onNext(e);if(!b||!(e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey))return;e.preventDefault();e.stopPropagation();openMenu(b);});
}
