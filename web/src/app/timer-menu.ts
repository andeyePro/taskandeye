import{trueNow}from'../clock';
import{toggleTimer}from'../model';
import{escapeHtml as esc}from'../plain-links';
import{awayAppsOn,awayIdleOn,awayIdleSupported,chooseAwayIdle,setAwayApps}from'./away';
import{focusTimeOn}from'./focus-setting';
import{notePressed,timeAndIKeeps}from'./time-and-i';
import{toggleFocusTime}from'./focus-time';
import{menuName}from'./hold-tip';
import{error,message}from'./dom';
import{timeOff}from'../time-off';
import{offWords}from'./timer';
import{browserDeviceId,commit,core,local,render}from'./state';
import{openTimeView}from'./time-view';
const MENU='timer-menu';
// Settings at the choice that keeps a task untracked; closing it goes back to the pill. Given by app.ts: imported here, Settings
// would bring its style sheets in ahead of style.css and change which rule wins.
let openChoice:(id:string,closed:()=>void)=>void=()=>{};
function openTracking(id:string):void{
 const off=timeOff(local.workspace,id);if(off)openChoice(off.by,()=>document.getElementById('timer')?.focus({preventScroll:true}));
}
const target=(e:EventTarget|null):HTMLElement|null=>e instanceof Element?e.closest<HTMLElement>('#timer.timer-pill,.active-timer-pill'):null;
const taskOf=(pill:HTMLElement):string|undefined=>pill.dataset.timerTask??local.workspace.timer?.taskId;
function markup(taskId:string):string{
 const w=local.workspace,timer=w.timer,off=timeOff(w,taskId),title=(id:string)=>w.tasks.find(t=>t.id===id)?.title||'Untitled task',here=timer?.taskId===taskId;
 const now=off&&!here?`Not tracking time: ${esc(offWords(w,taskId,off.by))}.`:!focusTimeOn()?'Not keeping time on this device.':timer?`Counting on ‘${esc(title(timer.taskId))}’, even after you leave.`:timeAndIKeeps()?'Time&amp;I is keeping time on this Mac.':'Counting on the task you’re in, while you work in it.';
 return `<p class="timer-menu-now">${now}</p>
<details open><summary>Keep time</summary><div class="timer-menu-body">${off&&!here?'<button type="button" data-timer-menu="branch">Change it in Settings</button><small>On every device.</small>':`<button type="button" data-timer-menu="away">${here?'Stop':'Keep running after I leave'}</button><small>${here?'Coming back to Task&I, on any device, stops it too.':'Even if this device turns off. Coming back shows what was counted.'}</small>`}<button type="button" data-timer-menu="keep">${focusTimeOn()?'Do not keep time':'Keep time'}</button><small>On this device.</small></div></details>
<details><summary>When I leave</summary><div class="timer-menu-body"><label><input type="checkbox" data-timer-menu="apps" ${awayAppsOn()?'checked':''}>Keep counting in other apps</label><small>Until this device sleeps or you come back. A link out of a task always counts.</small>${awayIdleSupported()?`<label><input type="checkbox" data-timer-menu="idle" ${awayIdleOn()?'checked':''}>Stop at screen lock</label><small>Chrome asks first.</small>`:''}</div></details>
<details><summary>Time reports</summary><div class="timer-menu-body"><button type="button" data-timer-menu="timeline">Timeline</button><button type="button" data-timer-menu="donut">Donut</button></div></details>`;
}
let menu:HTMLElement|null=null,from:HTMLElement|null=null;
function close(refocus=true):void{if(!menu)return;const m=menu;menu=null;try{m.hidePopover();}catch{/* Already closed. */}m.remove();if(refocus&&from?.isConnected)from.focus({preventScroll:true});}
// The menu closes itself: a press outside it, or Escape. A popover that closed itself would close on the right-click's own
// release.
const outside=(event:Event):void=>{if(menu&&!menu.contains(event.target as Node))close(false);};
const escape=(event:KeyboardEvent):void=>{if(menu&&event.key==='Escape'){event.preventDefault();close();}};
function openMenu(pill:HTMLElement):void{
 const taskId=taskOf(pill);if(!taskId||!local)return;close();from=pill;
 const m=document.createElement('div');m.id=MENU;m.className='timer-menu';m.setAttribute('popover','manual');m.setAttribute('role','dialog');m.setAttribute('aria-label','Timer options');
 m.innerHTML=menuName(pill)+markup(taskId);document.body.append(m);menu=m;
 m.showPopover();
 const r=pill.getBoundingClientRect(),w=m.offsetWidth,h=m.offsetHeight;
 m.style.left=`${Math.max(8,Math.min(r.left,innerWidth-w-8))}px`;m.style.top=`${r.bottom+h+8<=innerHeight?r.bottom+4:Math.max(8,r.top-h-4)}px`;
 m.querySelector<HTMLElement>('summary')?.focus({preventScroll:true});
 m.addEventListener('click',event=>{
  const b=(event.target as Element).closest<HTMLButtonElement>('button[data-timer-menu]');if(!b)return;
  const what=b.dataset.timerMenu;
  if(what==='timeline'||what==='donut'){close();openTimeView(what==='donut'?'spent':'timeline',pill);return;}
  if(what==='keep'){toggleFocusTime();close();return;}
  if(what==='branch'){close();openTracking(taskId);return;}
  if(what==='away'){
   close();const seen=structuredClone(local.workspace.timer),stop=seen?.taskId===taskId;
   void commit(c=>{const w=structuredClone(c.workspace);toggleTimer(w,core,taskId,browserDeviceId,seen,trueNow());notePressed(w);return{...c,workspace:w,dirty:true};},true)
    .then(()=>{render();message(stop?'Stopped counting.':'Keeps counting after you leave.');}).catch(error);
  }
 });
 m.addEventListener('change',event=>{
  const box=(event.target as Element).closest<HTMLInputElement>('input[data-timer-menu]');if(!box)return;
  if(box.dataset.timerMenu==='apps')setAwayApps(box.checked);else void chooseAwayIdle(box);
 });
}
let bound=false;
// Once, from app.ts. The menu takes the right-click before Settings' own (app/settings.ts), which leaves a handled one alone.
export function bindTimerMenu(settings:typeof openChoice):void{
 if(bound)return;bound=true;openChoice=settings;
 document.addEventListener('contextmenu',event=>{const pill=target(event.target);if(!pill)return;event.preventDefault();openMenu(pill);},true);
 document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);
 document.addEventListener('keydown',event=>{if(!(event.key==='ContextMenu'||event.key==='F10'&&event.shiftKey))return;const pill=target(document.activeElement);if(!pill)return;event.preventDefault();openMenu(pill);},true);
 // Press and hold, about half a second without moving; the press itself then does nothing.
 let hold:ReturnType<typeof setTimeout>|undefined,start:{x:number;y:number;id:number}|null=null,held=0;
 const cancel=():void=>{clearTimeout(hold);hold=undefined;start=null;};
 document.addEventListener('pointerdown',event=>{
  if(event.pointerType!=='touch')return;const pill=target(event.target);if(!pill)return;
  start={x:event.clientX,y:event.clientY,id:event.pointerId};hold=setTimeout(()=>{cancel();held=Date.now();openMenu(pill);},500);
 },{capture:true,passive:true});
 document.addEventListener('pointermove',event=>{if(start&&event.pointerId===start.id&&Math.hypot(event.clientX-start.x,event.clientY-start.y)>10)cancel();},{capture:true,passive:true});
 for(const end of['pointerup','pointercancel'])document.addEventListener(end,event=>{if((event as PointerEvent).pointerId===start?.id)cancel();},{capture:true,passive:true});
 document.addEventListener('click',event=>{
  const pill=target(event.target);if(!pill)return;
  if(Date.now()-held<1000){held=0;event.preventDefault();event.stopPropagation();return;}
  // A task whose branch is off starts no timer: the press opens the choice.
  const id=pill.dataset.timerTask;if(id&&local.workspace.timer?.taskId!==id&&timeOff(local.workspace,id)){event.preventDefault();event.stopPropagation();openTracking(id);}
 },true);
}
