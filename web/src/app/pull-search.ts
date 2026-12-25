export const LOCK=8,MARK=72,HOLD=500;
// What a touch that has moved this far on the list is: the pull, or the browser's; not yet either while it has hardly moved.
export function pullStarts(dx:number,dy:number,top:number,held:number):'pull'|'other'|null{
 if(top>0||held>HOLD||dy<0&&-dy>=2)return 'other';
 if(Math.max(Math.abs(dx),Math.abs(dy))<LOCK)return Math.abs(dx)>Math.abs(dy)&&Math.abs(dx)>=4?'other':null;
 return dy>1.5*Math.abs(dx)?'pull':'other';
}
// The list gives way less the further it is pulled.
export const pulled=(dy:number):number=>dy<=0?0:Math.round(96*(1-Math.exp(-dy/110)));
type Pull={id:number;x:number;y:number;at:number;list:HTMLElement;on:boolean;dy:number};
export function bindPullSearch(open:()=>void):void{
 let pull:Pull|null=null,hint:HTMLElement|null=null;
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 function follow(p:Pull):void{
  const goes=p.dy>=MARK,still=reduced();
  if(!still)p.list.style.transform=`translateY(${pulled(p.dy)}px)`;
  if(still&&!goes||p.dy<=0){hint?.remove();hint=null;return;}
  if(!hint){hint=document.createElement('div');hint.className='pull-search';hint.setAttribute('aria-hidden','true');hint.innerHTML='<svg viewBox="0 0 20 20"><circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4"/></svg><span>Search</span>';p.list.before(hint);hint.style.top=`${p.list.offsetTop}px`;}
  hint.toggleAttribute('data-goes',goes);if(!still)hint.style.height=`${pulled(p.dy)}px`;
 }
 function settle(p:Pull):void{
  const from=p.list.style.transform;p.list.style.transform='';hint?.remove();hint=null;
  if(from&&!reduced())p.list.animate([{transform:from},{transform:'none'}],{duration:180,easing:'ease-out'});
 }
 const stop=()=>{const p=pull;pull=null;if(p?.on)settle(p);};
 const touchOf=(e:TouchEvent,p:Pull)=>[...e.changedTouches].find(t=>t.identifier===p.id);
 document.addEventListener('touchstart',e=>{
  if(pull||e.touches.length!==1){stop();return;}
  const target=e.target as Element,list=target.closest<HTMLElement>('nav[aria-label="Task outline"]'),t=e.touches[0];
  if(!list||!matchMedia('(max-width:759px)').matches||(window.visualViewport?.scale??1)>1||list.scrollTop>0||target.closest('input,textarea,select')||document.querySelector('dialog[open],[popover]:popover-open'))return;
  pull={id:t.identifier,x:t.clientX,y:t.clientY,at:e.timeStamp,list,on:false,dy:0};
 },{passive:true});
 // Not passive, so the list can be kept from bouncing under the finger once the touch is the pull; until then nothing is prevented.
 document.addEventListener('touchmove',e=>{
  const p=pull,t=p&&touchOf(e,p);if(!p||!t)return;
  if(!p.on){
   const kind=pullStarts(t.clientX-p.x,t.clientY-p.y,p.list.scrollTop,e.timeStamp-p.at);if(!kind)return;
   if(kind==='other'||!e.cancelable||!p.list.isConnected){pull=null;return;}
   p.on=true;
  }
  e.preventDefault();p.dy=t.clientY-p.y;follow(p);
 },{passive:false});
 // Search takes the focus inside the touch's own event: a phone raises its keyboard only then.
 document.addEventListener('touchend',e=>{const p=pull;if(!p||!touchOf(e,p))return;pull=null;if(!p.on)return;e.preventDefault();settle(p);if(p.dy>=MARK)open();},{passive:false});
 document.addEventListener('touchcancel',stop,{passive:true});
}
