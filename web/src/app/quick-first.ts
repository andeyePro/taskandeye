import{QUICK_FIRST_KEY,QUICK_LENGTHS,QUICK_RUN_KEY,RUN_MINUTES,RUN_TASKS,chooseRun,quickFirstOn,quickFirstUntil,quickLeft,quickLength,readRun,runChoice,runText,setQuickFirst,settleRun,withQuickLength,type RunChoice,type RunEnd}from'../quick-first';
import type{Workspace}from'../model';
import type{NextCandidate}from'../priority-navigation';
import{currentStrategy,updateStrategy}from'../strategy';
import{option}from'../ui';
import{message}from'./dom';
import{withinEnergy}from'./energy';
import{backgroundRender,local,render}from'./state';
// Quick wins first (../quick-first.ts) as the clock shows it: the bolt it wears while they are on, and the switch in its panel, which
// reads as one sentence with how many, or how long, and how short: "Quick wins first: 3 tasks of up to 3 min", then "2 of 3 left".
export const BOLT='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M11.5 1.5 4 11.5h5L8 18.5 16 8h-5.5z" fill="currentColor"/></svg>';
const time=(until:number):string=>new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'}).format(until);
// What is left of it: "2 of 3 left" or "until 20:45"; '' while it is off.
export function quickFirstLeft():string{
 const until=quickFirstUntil(),count=until?null:quickLeft(local.workspace);
 return until?`until ${time(until)}`:count?`${count.left} of ${count.of} left`:'';
}
const runWords=({kind,n}:RunChoice):string=>kind==='tasks'?`${n} task${n===1?'':'s'}`:n===60?'1 hour':`${n} min`;
export function quickFirstRow():string{
 const left=quickFirstLeft(),length=quickLength(),choice=runChoice(),group=(label:string,kind:RunChoice['kind'],choices:readonly number[]):string=>`<optgroup label="${label}">${choices.map(n=>option(runText({kind,n}),runWords({kind,n}),kind===choice.kind&&n===choice.n)).join('')}</optgroup>`;
 return `<div class="quick-first"${left?' data-on':''}><label class="quick-first-switch">${BOLT}<span>Quick wins first</span><span class="b-switch"><input type="checkbox" role="switch" id="quick-first" aria-describedby="quick-first-says" ${left?'checked':''}></span></label><p id="quick-first-says"><select id="quick-run" aria-label="How many quick wins, or for how long">${group('Number of tasks','tasks',RUN_TASKS)}${group('Time','minutes',RUN_MINUTES)}</select> <span>${choice.kind==='tasks'?'of up to':'of tasks up to'}</span> <select id="quick-length" aria-label="The longest a quick win takes">${QUICK_LENGTHS.map(n=>option(n,`${n} min`,n===length)).join('')}</select>${left?` <span class="quick-first-left">${left}</span>`:''}</p></div>`;
}
export function switchQuickFirst(on:boolean):void{
 setQuickFirst(on);watch();render();
 // With none ready it has gone off again, and says so itself.
 if(on&&!quickFirstOn())return;
 const until=quickFirstUntil(),{n}=runChoice();
 message(!on?'Next goes by Priority again.':until?`Quick wins come before Priority until ${time(until)}.`:`Quick wins come before Priority until ${n===1?'1 is':`${n} are`} done.`);
}
// A choice in one menu leaves the panel open, as the other may be next.
function redraw(id:string):void{
 const open=!!document.querySelector('#time-available-menu:popover-open');render();
 if(open){const panel=document.getElementById('time-available-menu');if(panel&&!panel.matches(':popover-open'))panel.showPopover();document.getElementById(id)?.focus({preventScroll:true});}
}
export function changeQuickRun(value:string):void{chooseRun(readRun(value));watch();redraw('quick-run');}
export function changeQuickLength(value:string):void{updateStrategy(withQuickLength(currentStrategy(),Number(value)));redraw('quick-length');}
const wins=(n:number):string=>`${n} quick win${n===1?'':'s'} done`;
const endWords=({why,done}:RunEnd):string=>why==='done'?`${wins(done)}. Next goes by Priority again.`
 :why==='idle'?'No quick win done for an hour. Next goes by Priority again.'
 :done?`${wins(done)}, none left. Next goes by Priority again.`:'No quick wins are ready. Next goes by Priority.';
// Asked by every draw, with what Next offers: true when the run has just ended, said once the draw, and the notice of the press behind it, are over.
export function quickFirstOver(w:Workspace,offered:readonly NextCandidate[],now:number):boolean{
 const within=new Set(withinEnergy(offered.map(c=>c.task),now)),run=settleRun(w,offered.filter(c=>within.has(c.task)),now);if(!run)return false;
 const{end,idleAt}=run;if(!end){arm(idleAt);return false;}
 clearTimeout(timer);setTimeout(()=>message(endWords(end)));return true;
}
// Drawn again when the time is up, so the clock never shows a bolt that no longer counts, nor Next a task brought forward by one.
let timer:ReturnType<typeof setTimeout>|undefined;
function arm(at:number):void{clearTimeout(timer);timer=setTimeout(()=>{watch();backgroundRender();},at-Date.now()+50);}
function watch():void{clearTimeout(timer);const until=quickFirstUntil();if(until)arm(until);}
if(typeof window!=='undefined'){watch();addEventListener('storage',e=>{if(e.key===QUICK_FIRST_KEY||e.key===QUICK_RUN_KEY||e.key===null){watch();backgroundRender();}});
 // A page asleep past its end wakes to a timer still running.
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&document.getElementById('time-available')?.hasAttribute('data-quick')&&!quickFirstUntil())backgroundRender();});}
