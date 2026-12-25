const pad=(n:number)=>String(n).padStart(2,'0');
function openingValue(type:string):string{
 const at=new Date(Math.ceil(Date.now()/300000)*300000),day=`${at.getFullYear()}-${pad(at.getMonth()+1)}-${pad(at.getDate())}`,time=`${pad(at.getHours())}:${pad(at.getMinutes())}`;
 return type==='date'?day:type==='time'?time:`${day}T${time}`;
}
const dateField=(e:EventTarget|null):e is HTMLInputElement=>e instanceof HTMLInputElement&&['date','datetime-local','time'].includes(e.type);
export function holdDateChanges(scope:Node,coarse:()=>boolean,released:()=>void):()=>boolean{
 const held=new Set<HTMLInputElement>();
 const opening=new Map<HTMLInputElement,string>();
 let focused:HTMLInputElement|null=null,touched:{key:string,at:number}|null=null,pressed:{target:EventTarget|null,at:number}|null=null;
 // Chromium reports no focused element for a moment as a full field moves from one part to the next, which is when it fires change.
 const active=()=>dateField(document.activeElement)?document.activeElement:focused;
 let typing=false;
 const holding=()=>{const input=active();return input!==null&&scope.contains(input)&&(coarse()||typing);};
 let resting:HTMLInputElement|null=null,gesture=0;
 // Only a field the person pressed or tabbed to is held: a redraw that puts focus back by script must not start a hold that postpones the next one.
 document.addEventListener('keydown',e=>{if(e.isTrusted&&(e as KeyboardEvent).key==='Tab')gesture=Date.now();},true);
 const waiting=()=>{const input=active();return holding()||input!==null&&input===resting&&scope.contains(input);};
 const keyOf=(input:HTMLInputElement)=>input.id||input.getAttribute?.('aria-label')||'';
 const seed=(input:HTMLInputElement)=>{if(input.value===''&&!input.readOnly&&!input.disabled){input.value=openingValue(input.type);opening.set(input,input.value);}};
 // A redraw that puts focus back on a field the person has just changed or cleared must not refill it, so a field edited a moment ago is not seeded.
 for(const type of['input','change'])scope.addEventListener(type,e=>{if(dateField(e.target))touched={key:keyOf(e.target),at:Date.now()};},true);
 const seedUnlessJustEdited=(input:HTMLInputElement)=>{if(!(touched&&touched.key!==''&&touched.key===keyOf(input)&&Date.now()-touched.at<1500))seed(input);};
 scope.addEventListener('focus',e=>{const input=e.target;if(!dateField(input))return;focused=input;if(Date.now()-gesture<300)resting=input;if(e.isTrusted)seedUnlessJustEdited(input);},true);
 scope.addEventListener('pointerdown',e=>{if(!e.isTrusted)return;if(dateField(e.target)){seedUnlessJustEdited(e.target);resting=e.target;}else resting=null;},true);
 for(const type of['input','change'])scope.addEventListener(type,e=>{if(e.target===resting)resting=null;},true);
 // Pressing "…" shows the field, which opens at today before it is touched.
 scope.addEventListener('click',e=>{if(e.isTrusted)pressed={target:e.target,at:Date.now()};},true);
 scope.addEventListener('toggle',e=>{const details=e.target;if(!(details instanceof HTMLDetailsElement)||!details.open||!pressed||Date.now()-pressed.at>500||!details.querySelector('summary')?.contains(pressed.target as Node))return;for(const input of details.querySelectorAll('input'))if(dateField(input))seed(input);},true);
 scope.addEventListener('change',e=>{if(e.isTrusted)opening.delete(e.target as HTMLInputElement);},true);
 // Only the person's own changes wait; a quick date or trash sets the field from script and saves at once.
 scope.addEventListener('change',e=>{if(e.isTrusted&&e.target===active()&&holding()){e.stopImmediatePropagation();held.add(e.target as HTMLInputElement);}},true);
 scope.addEventListener('focusout',e=>{const input=e.target;if(!dateField(input))return;typing=false;if(focused===input)focused=null;if(resting===input)resting=null;if(opening.get(input)===input.value)input.value='';opening.delete(input);if(held.delete(input))input.dispatchEvent(new Event('change',{bubbles:true}));released();},true);
 // Safari leaves the field focused through a press on a button beside it, so that press ends the hold: otherwise
 // Tomorrow, a plan day or a repeat's unit saves but the card waits for the field to lose focus before showing it. A click from
 // the keyboard (detail 0) comes from the button with focus, so a field focused by now is the one it just opened, and keeps it.
 scope.addEventListener('click',e=>{const input=document.activeElement as HTMLInputElement;if(e.isTrusted&&(e as MouseEvent).detail!==0&&waiting()&&e.target!==input&&!(e.target as Element).closest?.('label')?.contains(input))input.blur();},true);
 scope.addEventListener('keydown',e=>{const k=e as KeyboardEvent;if(e.isTrusted&&dateField(e.target)&&!k.ctrlKey&&!k.metaKey&&(k.key.length===1||['Backspace','Delete','ArrowUp','ArrowDown'].includes(k.key)))typing=true;},true);
 // WebKit sends the change that Enter makes after the keydown, so a field typed in is left once that change is held.
 scope.addEventListener('keydown',e=>{const input=e.target;if((e as KeyboardEvent).key!=='Enter'||!dateField(input))return;if(held.has(input))input.blur();else if(typing)setTimeout(()=>{if(held.has(input))input.blur();});},true);
 const saveHeld=()=>{for(const input of[...held]){held.delete(input);if(input.isConnected)input.dispatchEvent(new Event('change',{bubbles:true}));}};
 addEventListener('pagehide',saveHeld);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveHeld();});
 return waiting;
}
