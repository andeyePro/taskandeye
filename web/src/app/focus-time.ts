import{declareFeatures}from'../model';
import{mergedInto}from'../merged-into';
import{timeOff}from'../time-off';
import{trueNow}from'../clock';
import{large}from'../gather';
import{FocusClock,type FocusInput,type FocusSpan}from'../focus-time';
import{error,message}from'./dom';
import{browserDeviceId,commit,local}from'./state';
import{focusTimeOn,setFocusTime}from'./focus-setting';
import{noteWhichDevice,onTimeAndI,startTimeAndI,timeAndIKeeps}from'./time-and-i';
export function toggleFocusTime():void{
 const on=!focusTimeOn();setFocusTime(on);update();message(on?'Keeping time on this device.':'Not keeping time on this device.');
}
let shown:string|null=null;
// A phone showing the outline has the task out of sight, so it is not being worked on there.
const onScreen=():string|null=>document.querySelector('.layout[data-phone-pane=outline]')&&matchMedia('(max-width: 759px)').matches?null:shown;
export const taskOnScreen=():string|null=>onScreen();
let carried=false;
const input=():FocusInput=>{const timer=local?.workspace.timer,taskId=onScreen();return{taskId,enabled:focusTimeOn()&&!timeAndIKeeps()&&(taskId===null||!timeOff(local.workspace,taskId)),present:document.visibilityState==='visible'&&document.hasFocus(),timerStart:timer&&(timer.taskId===taskId)?timer.startedAt:null,carry:carried};};
// Looking through a few tasks makes a session on each: in a large workspace they are saved together, SPANS_MS after the first, as a
// send begins, or as the page is left.
const SPANS_MS=15_000,spans=new Map<string,FocusSpan>();
let spansTimer:ReturnType<typeof setTimeout>|undefined;
function record(span:FocusSpan):void{
 const before=spans.get(span.id);spans.set(span.id,before?{...before,end:span.end}:span);
 if(!large(local.workspace)||document.visibilityState==='hidden')saveSpans();else spansTimer??=setTimeout(saveSpans,SPANS_MS);
}
function saveSpans():void{
 clearTimeout(spansTimer);spansTimer=undefined;if(!spans.size)return;
 const saving=[...spans.values()];spans.clear();
 commit(current=>{
  const w=current.workspace;let kept=false;
  for(const span of saving){
   // Time on a task just merged into another is that one's.
   const taskId=mergedInto(w,span.taskId),entry=w.entries.find(e=>e.id===span.id);
   if(!w.tasks.some(t=>t.id===taskId)||!entry&&span.continued)continue;
   if(entry)entry.end=span.end;
   else w.entries.push({id:span.id,taskId,start:span.start,end:span.end,source:'focus',device:browserDeviceId});
   kept=true;
  }
  if(!kept)return null;
  noteWhichDevice(w);
  declareFeatures(w);return{...current,dirty:true};
 },true).catch(error);
}
const clock=new FocusClock(record);
// The clock is read every second only while a session is open: an idle page, or one not logging, keeps no timer running.
let ticking:ReturnType<typeof setInterval>|undefined;
function keepTicking():void{if(clock.open)ticking??=setInterval(update,1000);else if(ticking!==undefined){clearInterval(ticking);ticking=undefined;}}
// Whatever shows focused time live (the task's pill, the Time window) repaints after each reading of the clock.
const painters=new Set<()=>void>();
export function onFocusChange(paint:()=>void):()=>void{painters.add(paint);return()=>painters.delete(paint);}
const paint=():void=>{for(const p of painters)p();};
// The session gathering now on this device, if any.
export const focusSession=():{id:string;taskId:string;start:number;saved:number|null}|null=>clock.current;
function update():void{clock.update(trueNow(),input());keepTicking();paint();}
export function noteShownTask(id:string|null):void{shown=id;update();}
export function carryFocus():void{carried=true;update();}
// Back within the minute: the session goes on from where it was, as one.
export function resumeFocus(now:number):void{if(!carried)return;clock.activity(now,input());carried=false;keepTicking();paint();}
// Away longer, asleep, or the timer takes over: the session ends at the given moment.
export function endFocus(at:number):void{carried=false;clock.end(at);update();}
// A pointer that only moves is no action on a timer another device started: a nudged desk takes nothing from the phone.
export const onlyLooking=(event:Event):boolean=>{const run=local?.workspace.timer?.run;return event.type==='pointermove'&&!!run&&run.ownerDeviceId!==browserDeviceId;};
let seen=0;
const active=(event:Event):void=>{const now=trueNow();if(event.type!=='focus'&&event.type!=='visibilitychange'&&Math.abs(now-seen)<1000||onlyLooking(event))return;seen=now;clock.activity(now,input());keepTicking();paint();};
export function startFocusTime():void{
 for(const type of['keydown','pointerdown','pointermove','wheel','touchstart'])addEventListener(type,active,{capture:true,passive:true});
 document.addEventListener('sending',saveSpans);addEventListener('focus',active);document.addEventListener('visibilitychange',active);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveSpans();});document.addEventListener('phone-pane',update);
 for(const type of['blur','pagehide'])addEventListener(type,()=>{update();saveSpans();});
 onTimeAndI(update);startTimeAndI();
}
