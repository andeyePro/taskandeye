import{type Counted,BEAT_MS,IDLE_THRESHOLD_MS,Presence,RETURN_MS,endTimer,keepAway,resumesAt,returned,sleptAt}from'../away';
import{declareFeatures,startTimer,type Workspace}from'../model';
import{timeOff}from'../time-off';
import{trueNow}from'../clock';
import{escapeHtml as esc}from'../plain-links';
import{loggedWords}from'../time-log';
import{message,on}from'./dom';
import{undoable,undoNotice}from'./undo';
import{timeKept}from'../record-undo';
import{carryFocus,endFocus,focusSession,onlyLooking,resumeFocus,taskOnScreen}from'./focus-time';
import{focusTimeOn}from'./focus-setting';
import{FOCUS_IDLE_MS}from'../focus-time';
import{noteWhichDevice,onTimeAndI,timeAndIKeeps}from'./time-and-i';
import{backgroundRender,browserDeviceId,commit,core,local,render,workspaceView}from'./state';
const STAMP='taskandeye-activity-v1',IDLE_KEY='taskandeye-away-idle-v1',APPS_KEY='taskandeye-away-apps-v1';
const stamps={
 read:():number|null=>{try{const at=Number(localStorage.getItem(STAMP));return at>0?at:null;}catch{return null;}},
 write:(at:number):void=>{try{localStorage.setItem(STAMP,String(at));}catch{ /* Without it each tab sees only its own activity. */ }},
};
const presence=new Presence(stamps);
const present=():boolean=>document.visibilityState==='visible'&&document.hasFocus();
export function awayAppsOn():boolean{try{return localStorage.getItem(APPS_KEY)==='on';}catch{return false;}}
export function setAwayApps(on:boolean):void{try{localStorage.setItem(APPS_KEY,on?'on':'off');}catch{ /* The choice lasts until the page is closed. */ }}
// A link out of the app, followed in the last few seconds: leaving now is for that link.
let linkAt=0;
const LINK_MS=3000;
type Carry={taskId:string;workspace:string;left:number;run:string|null};
let carrying:Carry|null=null,beat:number|null=null,beating:ReturnType<typeof setInterval>|undefined,handing:ReturnType<typeof setTimeout>|undefined;
function startBeat(now:number):void{beat=now;beating??=setInterval(()=>tick(),BEAT_MS);}
function stopBeat():void{clearInterval(beating);beating=undefined;beat=null;clearTimeout(handing);handing=undefined;}
let review:{counted:Counted;workspace:string;view:string}|null=null;
const runOf=(w:Workspace):string|null=>w.timer?.run?.id??null;
function leave(now:number):void{
 presence.left(now);
 if(carrying||local?.workspace.timer)return;
 const f=focusSession(),shown=taskOnScreen();
 if(!focusTimeOn()||timeAndIKeeps()||!f||f.taskId!==shown||!(now-linkAt<LINK_MS||awayAppsOn()))return;
 carrying={taskId:f.taskId,workspace:local.workspace.id,left:now,run:null};carryFocus();startBeat(now);
 handing=setTimeout(()=>tick(true),RETURN_MS);
}
// Still there, and tracked: tracking may have been switched off for it meanwhile, on another device.
const counts=(w:Workspace,id:string):boolean=>w.tasks.some(t=>t.id===id)&&!timeOff(w,id);
function handOff(c:Carry):void{
 endFocus(c.left);
 void commit(current=>{
  if(current.workspace.id!==c.workspace||current.workspace.timer||!counts(current.workspace,c.taskId))return null;
  const w=structuredClone(current.workspace);startTimer(w,core,c.taskId,browserDeviceId,c.left,true);noteWhichDevice(w);declareFeatures(w);
  return{...current,workspace:w,dirty:true};
 },true).then(saved=>{if(carrying===c)c.run=runOf(saved.workspace);}).catch(()=>{if(carrying===c){carrying=null;stopBeat();}});
}
// The device slept, or its screen locked with idle watching on: what it counted on its own stops at that moment.
function stopCarry(at:number):void{
 const c=carrying;if(!c)return;carrying=null;stopBeat();
 if(!c.run){endFocus(at);return;}
 if(runOf(local.workspace)!==c.run)return;
 void finish(at,c.run,true);
}
// due: the minute's own timeout, which hands over even where a fake or slowed clock reads a moment short of it.
function tick(due=false):void{
 const now=trueNow(),c=carrying;if(!c)return;
 const slept=sleptAt(beat,now);if(slept!==null){stopCarry(slept);return;}
 beat=now;
 if(!c.run&&(due||now-c.left>=RETURN_MS)&&!present()){clearTimeout(handing);handing=undefined;handOff(c);}
}
async function finish(at:number,run:string|null,show:boolean,moved?:string):Promise<void>{
 const view=workspaceView,wid=local.workspace.id;let counted:Counted|undefined;
 try{
  await commit(current=>{
   if(current.workspace.id!==wid||!current.workspace.timer||runOf(current.workspace)!==run)return null;
   const ended=endTimer(current.workspace,core,at);if(!ended)return null;counted=ended.counted;
   return{...current,workspace:ended.workspace,dirty:true};
  },true,{view});
 }catch{return;}
 if(!counted)return;
 // While Time&I keeps time on this Mac it asks about time away, so Task&I says nothing of it.
 if(show&&timeAndIKeeps()){backgroundRender();return;}
 if(show&&counted.end-counted.start>=RETURN_MS)review={counted,workspace:wid,view};
 else if(moved!==undefined){const t=local.workspace.tasks.find(x=>x.id===counted!.taskId)?.title||'Untitled task';message(`Stopped counting on ‘${t}’.`);}
 // Drawn again in every case, so the top bar no longer shows the ended timer running.
 backgroundRender();
}
function here():void{
 const now=trueNow();if(!present()){leave(now);return;}
 if(beat!==null){const slept=sleptAt(beat,now);if(slept!==null)stopCarry(slept);}
 const left=presence.here(now),c=carrying;
 if(c){
  carrying=null;stopBeat();
  if(!c.run){if(now-c.left<RETURN_MS){resumeFocus(now);return;}endFocus(c.left);void recordAway(c,now);return;}
  if(runOf(local.workspace)===c.run){void finish(now,c.run,true);return;}
 }
 const t=local?.workspace.timer;if(!t)return;
 const shown=taskOnScreen(),run=runOf(local.workspace);
 if(returned(left,t.startedAt,now))void finish(now,run,true);
 else if(shown!==null&&shown!==t.taskId&&focusTimeOn())void finish(now,run,false,shown);
}
let lastShown:string|null=null;
let timing:{run:string;workspace:string}|null=null;
function takeBack():void{
 const w=local?.workspace,t=w?.timer;if(!w)return;
 if(t){timing=t.run?.ownerDeviceId===browserDeviceId?{run:t.run.id,workspace:w.id}:null;return;}
 const was=timing;timing=null;
 const from=was&&was.workspace===w.id?resumesAt(w,was.run,stamps.read(),trueNow()):null;if(!from||!counts(w,from.taskId))return;
 void commit(current=>{
  if(current.workspace.id!==w.id||current.workspace.timer||!counts(current.workspace,from.taskId))return null;
  const next=structuredClone(current.workspace);startTimer(next,core,from.taskId,browserDeviceId,from.at,w.timerTerminals?.find(x=>x.id===was!.run)?.carried===true);declareFeatures(next);
  return{...current,workspace:next,dirty:true};
 },true).then(()=>backgroundRender()).catch(()=>{});
}
export function noteTaskInFront():void{
 takeBack();
 const shown=taskOnScreen(),moved=shown!==null&&lastShown!==null&&shown!==lastShown;if(shown!==null)lastShown=shown;
 const t=local?.workspace.timer;
 if((!moved)||!t||t.taskId===shown||!present()||!focusTimeOn()||carrying||(stamps.read()??0)<trueNow()-FOCUS_IDLE_MS)return;
 void finish(trueNow(),runOf(local.workspace),false,shown!);
}
// Back after the minute, before the timer took over or while it was being saved (a hidden page is slowed): the time away
// is recorded as that run, so it is shown the same way.
async function recordAway(c:Carry,now:number):Promise<void>{
 const ours=(w:Workspace):boolean=>w.timer?.taskId===c.taskId&&w.timer.startedAt===c.left;
 try{
  await commit(current=>{
   if(current.workspace.id!==c.workspace||ours(current.workspace)||current.workspace.timer||!counts(current.workspace,c.taskId))return null;
   const w=structuredClone(current.workspace);startTimer(w,core,c.taskId,browserDeviceId,c.left,true);noteWhichDevice(w);declareFeatures(w);
   return{...current,workspace:w,dirty:true};
  },true);
 }catch{return;}
 if(ours(local.workspace))await finish(now,runOf(local.workspace),true);
}
let seen=0;
const active=(event:Event):void=>{const now=trueNow();if(event.type!=='focus'&&event.type!=='visibilitychange'&&Math.abs(now-seen)<1000||onlyLooking(event))return;seen=now;here();};
// A link that leaves the app: another site, or a new tab or window.
function linkOut(event:Event):void{
 const a=(event.target as Element|null)?.closest?.<HTMLAnchorElement>('a[href]');if(!a)return;
 let url:URL;try{url=new URL(a.href,location.href);}catch{return;}
 if(url.origin!==location.origin||a.target==='_blank'||(event as MouseEvent).metaKey||(event as MouseEvent).ctrlKey||(event as MouseEvent).button===1)linkAt=trueNow();
}
// Once, from app.ts, before the focused-time clock, so a leave or a return is settled here before that clock reads it.
export function startAway():void{
 for(const type of['keydown','pointerdown','pointermove','wheel','touchstart'])addEventListener(type,active,{capture:true,passive:true});
 addEventListener('focus',active);document.addEventListener('visibilitychange',active);
 for(const type of['blur','pagehide'])addEventListener(type,()=>leave(trueNow()));
 for(const type of['click','auxclick'])document.addEventListener(type,linkOut,true);
 if(awayIdleOn())void watchIdle();
 // Time&I is back: what this device counts by itself stops here, and Time&I has the time from now.
 onTimeAndI(()=>{if(timeAndIKeeps())stopCarry(trueNow());});
}
type Detector={userState:string|null;screenState:string|null;addEventListener(type:'change',listener:()=>void):void;start(options:{threshold:number;signal:AbortSignal}):Promise<void>};
type DetectorClass={new():Detector;requestPermission():Promise<string>};
const detectorClass=():DetectorClass|undefined=>(globalThis as {IdleDetector?:DetectorClass}).IdleDetector;
export const awayIdleSupported=():boolean=>detectorClass()!==undefined;
export function awayIdleOn():boolean{try{return localStorage.getItem(IDLE_KEY)==='on';}catch{return false;}}
const setIdleSetting=(on:boolean):void=>{try{localStorage.setItem(IDLE_KEY,on?'on':'off');}catch{ /* The choice lasts until the page is closed. */ }};
let watching:AbortController|null=null;
async function watchIdle():Promise<void>{
 const Detect=detectorClass();if(!Detect||watching)return;
 const stop=new AbortController(),detector=new Detect();watching=stop;
 detector.addEventListener('change',()=>{
  const now=trueNow(),locked=detector.screenState==='locked';
  if(locked||detector.userState==='idle'){const since=locked?now:now-IDLE_THRESHOLD_MS;presence.idle(since);if(locked)stopCarry(since);}
  else if(present())here();
 });
 try{await detector.start({threshold:IDLE_THRESHOLD_MS,signal:stop.signal});}
 catch{if(watching===stop){watching=null;setIdleSetting(false);}}
}
export async function chooseAwayIdle(box:HTMLInputElement):Promise<void>{
 const want=box.checked;let on=false;
 if(!want){watching?.abort();watching=null;}
 else{
  const Detect=detectorClass();
  try{on=!!Detect&&await Detect.requestPermission()==='granted';}catch{on=false;}
  if(on){setIdleSetting(true);void watchIdle();}
  else message('Chrome did not allow it, so idle and screen lock stay unwatched.');
 }
 if(!on)setIdleSetting(false);
 box.checked=on;
}
const current=():NonNullable<typeof review>|null=>{
 if(review&&(review.workspace!==local.workspace.id||!local.workspace.entries.some(e=>e.id===review!.counted.entryId)))review=null;
 return review;
};
const clock=(at:number):string=>new Date(at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
const kept=(r:NonNullable<typeof review>):number=>{const e=local.workspace.entries.find(e=>e.id===r.counted.entryId)!;return e.end-e.start;};
export function awayPrompt():string{
 const r=current();if(!r)return'';
 const{counted}=r,title=local.workspace.tasks.find(t=>t.id===counted.taskId)?.title||'Untitled task',ms=kept(r);
 return `<section class="merged-notice away-prompt" role="status" aria-label="Counted while you were away"><div><strong>Counted <button type="button" id="away-amount" class="away-amount" data-away-ms="${ms}" aria-label="${esc(loggedWords(ms))} counted. Press to type minutes; drag down or left, or use the arrow keys, to lower it" title="Click to type minutes. Drag down or left to lower">${esc(loggedWords(ms))}</button> while you were away.</strong><span class="away-task">On ‘${esc(title)}’, from ${esc(clock(counted.start))}.</span></div><div class="away-actions"><button type="button" id="away-delete" title="Remove this time from ‘${esc(title)}’">Delete</button><button type="button" id="away-keep" title="Keep this time">Keep</button></div></section>`;
}
function close():void{
 review=null;document.querySelector('.away-prompt')?.remove();
 const heading=document.querySelector<HTMLElement>('.focus .task-title');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
}
async function keep(ms:number):Promise<void>{
 const r=current();if(!r)return;const{counted,view,workspace}=r;
 const label=ms<=0?'deleted time counted while away':'shortened time counted while away';
 await undoable(label,counted.taskId,c=>{
  if(c.workspace.id!==workspace)throw new Error('The workspace changed, so nothing was changed.');
  const w=keepAway(c.workspace,core,counted.entryId,ms);return w?{...c,workspace:w,dirty:true}:null;
 },{publish:true,commit:{view},step:(before,after)=>({label,target:counted.taskId,tasks:[],kept:timeKept(before,after)})});
 if(ms<=0){review=null;render();undoNotice(`Deleted ${loggedWords(counted.end-counted.start)} counted while you were away.`);}
 else render();
}
// Drag: every 6 px down or left lowers it by a step, a sixtieth of what was counted and at least a minute.
const STEP_PX=6,MIN=60000;
export function bindAway():void{
 const box=document.querySelector<HTMLElement>('.away-prompt'),amount=document.getElementById('away-amount') as HTMLButtonElement|null;if(!box||!amount)return;
 on('away-keep','click',close);
 on('away-delete','click',()=>keep(0));
 const recorded=Number(amount.dataset.awayMs),step=Math.max(MIN,Math.round(recorded/60/MIN)*MIN);
 let shown=recorded,drag:{x:number;y:number;id:number;moved:boolean}|null=null,wait:ReturnType<typeof setTimeout>|undefined;
 const show=(ms:number):void=>{shown=Math.max(0,Math.min(recorded,ms));amount.textContent=loggedWords(shown);};
 const later=():void=>{clearTimeout(wait);wait=setTimeout(()=>{if(shown!==recorded)void keep(shown);},700);};
 amount.addEventListener('pointerdown',event=>{if(event.button!==0)return;drag={x:event.clientX,y:event.clientY,id:event.pointerId,moved:false};amount.setPointerCapture(event.pointerId);});
 amount.addEventListener('pointermove',event=>{
  if(!drag||event.pointerId!==drag.id)return;
  const by=Math.max(event.clientY-drag.y,drag.x-event.clientX);if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>4)drag.moved=true;
  if(drag.moved)show(recorded-Math.floor(Math.max(0,by)/STEP_PX)*step);
 });
 amount.addEventListener('pointerup',event=>{if(!drag||event.pointerId!==drag.id)return;const moved=drag.moved;drag=null;if(moved){amount.dataset.dragged='1';if(shown!==recorded)void keep(shown);}});
 amount.addEventListener('pointercancel',()=>{drag=null;show(recorded);});
 amount.addEventListener('keydown',event=>{if(event.key==='ArrowDown'||event.key==='ArrowLeft'){event.preventDefault();show(shown-MIN);later();}});
 amount.addEventListener('wheel',event=>{if(event.deltaY<=0)return;event.preventDefault();show(shown-MIN);later();},{passive:false});
 // A press with no drag: type the minutes to keep.
 amount.addEventListener('click',()=>{
  if(amount.dataset.dragged){delete amount.dataset.dragged;return;}
  const field=document.createElement('input');field.type='number';field.id='away-minutes';field.className='away-minutes';field.min='0';field.max=String(Math.floor(recorded/MIN));field.step='1';field.inputMode='numeric';
  field.value=String(Math.floor(shown/MIN));field.setAttribute('aria-label','Minutes to keep');amount.replaceWith(field);field.select();field.focus();
  let done=false;
  const save=(apply:boolean):void=>{if(done)return;done=true;const n=Number(field.value);if(apply&&field.value.trim()!==''&&Number.isFinite(n)&&n>=0&&Math.min(n*MIN,recorded)!==recorded)void keep(Math.min(Math.round(n)*MIN,recorded));else{field.replaceWith(amount);amount.focus();}};
  field.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();save(true);}else if(event.key==='Escape'){event.preventDefault();save(false);}});
  field.addEventListener('blur',()=>save(true));
 });
}
