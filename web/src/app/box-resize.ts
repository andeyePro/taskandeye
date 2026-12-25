import{boxDrag,resizeBox}from'./scroll-keeper';
import{conversationPane,fitTaskHeading}from'../ui';

const KEY='taskandeye.beta.message-box-height.v1',LEAST=44,THREAD=60,TAP=400;
let chosen:number|null=null,painted:number|null=null,started=false,tapAt=-Infinity;
let drag:{id:number;y:number;height:number;moved:boolean}|null=null;
const box=():HTMLElement|null=>document.getElementById('message-draft');
const height=():number=>Math.round(box()?.getBoundingClientRect().height??0);
const line=():number=>{const b=box();return b&&parseFloat(getComputedStyle(b).lineHeight)||20;};

// The tallest the box may be: what shows of the conversation, under the title where that is over it, else level with the task's own steps, whose rows the title keeps, less 60 px of thread and the composer's other rows.
function most():number{
 const b=box(),form=document.getElementById('message-form'),p=document.querySelector('.focus'),head=document.querySelector('.focus>.task-heading');
 if(!b||!form||!p||!head)return LEAST;
 const view=window.visualViewport,shown=p.getBoundingClientRect(),bottom=Math.min(shown.bottom,view?view.offsetTop+view.height:innerHeight),beside=conversationPane()!==p,
  top=beside?document.querySelector('.focus>.detail-scroll')!.getBoundingClientRect().top-THREAD:Math.max(shown.top,head.getBoundingClientRect().bottom);
 return Math.max(LEAST,Math.floor(bottom-top-THREAD-(form.getBoundingClientRect().height-b.getBoundingClientRect().height)));
}
const held=(value:number):number=>Math.round(Math.max(LEAST,Math.min(most(),value)));

function paint(value:number|null):void{
 const root=document.documentElement;painted=value;
 if(value===null){root.removeAttribute('data-box-height');root.style.removeProperty('--box-height');}
 else{root.style.setProperty('--box-height',`${value}px`);root.setAttribute('data-box-height','');}
}
function describe():void{
 const h=document.getElementById('message-resize');if(!h)return;
 const now=String(height());
 h.setAttribute('aria-valuemin',String(LEAST));h.setAttribute('aria-valuemax',String(most()));h.setAttribute('aria-valuenow',now);
 h.setAttribute('aria-valuetext',chosen===null?`Automatic, ${now} points`:`${now} points`);
}
function choose(value:number|null,reason:string):void{
 chosen=value===null?null:held(value);
 resizeBox(()=>paint(chosen),reason,true);
 if(value!==null){fitTaskHeading();const again=held(value);if(again!==chosen){chosen=again;resizeBox(()=>paint(chosen),reason,true);}}
 describe();
}
function keep():void{try{if(chosen===null)localStorage.removeItem(KEY);else localStorage.setItem(KEY,String(chosen));}catch{ /* The height lasts for this page. */ }}
// The keyboard rising or falling, the phone turning, the window resized: the chosen height, held to what fits now.
export function fit():void{if(chosen===null)return;const now=held(chosen);if(now!==painted)resizeBox(()=>paint(now),'fit',false);describe();}

// Each redraw draws a new handle; the height chosen stays on the root, held to what fits this pane.
export function bindBoxResize():void{
 if(!started){started=true;
  try{const v=Number(localStorage.getItem(KEY));if(v>=LEAST)chosen=Math.round(v);}catch{ /* Automatic. */ }
  window.visualViewport?.addEventListener('resize',fit);addEventListener('resize',fit);}
 const h=document.getElementById('message-resize');if(!h)return;
 if(chosen!==null&&held(chosen)!==painted)paint(held(chosen));
 describe();
 // No focus moves (the keyboard stays up), no selection or callout starts, nothing scrolls: touch-action and user-select (CSS).
 h.ontouchstart=e=>e.preventDefault();
 h.onpointerdown=e=>{
  if(e.button!==0)return;e.preventDefault();
  drag={id:e.pointerId,y:e.clientY,height:height(),moved:false};h.setPointerCapture(e.pointerId);boxDrag(true,drag.height);
 };
 h.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  const dy=e.clientY-drag.y;if(!drag.moved&&Math.abs(dy)<4)return;
  drag.moved=true;choose(drag.height-dy,'drag');
 };
 const stop=(e:PointerEvent)=>{
  if(drag?.id!==e.pointerId)return;
  const moved=drag.moved;drag=null;boxDrag(false,height());
  if(moved){tapAt=-Infinity;keep();return;}
  if(e.type!=='pointerup')return;
  // The handle reaches into the box: a tap there is a tap on the box.
  const typed=box();if(typed&&e.clientY>=typed.getBoundingClientRect().top)typed.focus({preventScroll:true});
  if(e.timeStamp-tapAt<TAP){tapAt=-Infinity;choose(null,'reset');keep();}else tapAt=e.timeStamp;
 };
 h.onpointerup=stop;h.onpointercancel=stop;h.onlostpointercapture=stop;
 h.onkeydown=e=>{
  const now=height(),to=e.key==='ArrowUp'?now+line():e.key==='ArrowDown'?now-line():e.key==='Home'?LEAST:e.key==='End'?Infinity:undefined;
  if(to!==undefined){e.preventDefault();choose(to,'key');keep();}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(null,'reset');keep();}
 };
}
