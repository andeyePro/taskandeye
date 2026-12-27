// Press and hold any button on a touch screen and it says its name and what it does (../button-about.ts), as a pointer's tooltip does on a
// computer; the press it ends in does nothing. Where a long press already opens a menu or a setting, that opens instead, and the menu
// starts with the same two lines (menuName).
import{aiHidden,mentionsAi}from'../hide-ai';
import{ABOUT,buttonTip}from'../button-about';
import{commandById}from'../commands';
import{escapeHtml as esc}from'../plain-links';
import'./button-says.css';

const HOLD=500,STAYS=2500;
// What has a long press of its own: Next's and the tired buttons' menus, the timer's, a setting's, a row of the list, a message.
const OWN='#next,#post-next,#corner-next,.energy-btn,#timer,.active-timer-pill,[data-setting],[data-branch],.task-row,[data-pick] .message-text';
// A command pinned as a button says what the control it presses says.
export function aboutOf(e:Element):typeof ABOUT[number]|undefined{
 const c=e.matches('.command-pinned')?commandById((e as HTMLElement).dataset.command??''):undefined,click=c&&'click'in c.run?c.run.click:'';
 return click&&ABOUT.find(([s])=>s.split(',').includes(click))||ABOUT.find(([s])=>e.matches(s));
}
export const tipOf=(e:HTMLElement)=>{const field=e.matches('label')?e.querySelector<HTMLElement>('input'):null,from=field??e,is=field&&aboutOf(field)||aboutOf(e),says=is&&!(aiHidden()&&mentionsAi(is[1]))?is:undefined;return buttonTip({label:from.getAttribute('aria-label'),text:e.innerText??'',title:e.title||from.title,about:says?.[1],called:says?.[2]});};
export const menuName=(button:HTMLElement):string=>{const{name,line}=tipOf(button);return `<p class="menu-name"><strong>${esc(name)}</strong>${line?`<span>${esc(line)}</span>`:''}</p>`;};

let timer:ReturnType<typeof setTimeout>|undefined,gone:ReturnType<typeof setTimeout>|undefined,at={x:0,y:0},heldAt=0,tip:HTMLElement|null=null;
const hide=():void=>{clearTimeout(gone);tip?.remove();tip=null;};
function show(e:HTMLElement):void{
 const{name,line}=tipOf(e);if(!name&&!line)return;
 hide();heldAt=Date.now();getSelection()?.removeAllRanges();
 tip=document.createElement('div');tip.id='hold-tip';tip.setAttribute('role','tooltip');tip.setAttribute('popover','manual');
 tip.innerHTML=`<strong>${esc(name)}</strong>${line?`<span>${esc(line)}</span>`:''}`;
 // In the sheet that is open, if any: nothing outside it can be drawn over it.
 (e.closest('dialog')??document.body).append(tip);try{tip.showPopover();}catch{/* Shown where it stands. */}
 const b=e.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight,over=b.top-h-8;
 tip.style.top=`${Math.round(over>=8?over:Math.min(b.bottom+8,innerHeight-h-8))}px`;tip.style.left=`${Math.round(Math.max(8,Math.min(b.left+b.width/2-w/2,innerWidth-w-8)))}px`;
}
if(typeof document!=='undefined'){
 const cancel=():void=>clearTimeout(timer),opts={capture:true,passive:true};
 document.addEventListener('pointerdown',event=>{
  cancel();hide();heldAt=0;if(event.pointerType==='mouse')return;
  const e=(event.target as Element).closest?.<HTMLElement>('button,summary,[role=button],a.toolbar-icon,.panel-edge,#capture-link,#outline-order label');
  if(!e||e.closest(OWN))return;
  at={x:event.clientX,y:event.clientY};
  // A redraw meanwhile puts a new button in its place.
  timer=setTimeout(()=>{const now=e.isConnected?e:e.id?document.getElementById(e.id):null;if(now)show(now);},HOLD);
 },opts);
 document.addEventListener('pointermove',event=>{if(Math.hypot(event.clientX-at.x,event.clientY-at.y)>10){cancel();hide();}},opts);
 for(const end of['pointerup','pointercancel'])document.addEventListener(end,()=>{cancel();if(tip)gone=setTimeout(hide,STAYS);},opts);
 // The press that showed it presses nothing, and no menu of the browser's comes up over it.
 window.addEventListener('click',event=>{if(!heldAt||Date.now()-heldAt>8000)return;heldAt=0;event.preventDefault();event.stopImmediatePropagation();},true);
 document.addEventListener('contextmenu',event=>{if(tip||heldAt)event.preventDefault();},true);
}
