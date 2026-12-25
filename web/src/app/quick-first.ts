import{QUICK_FIRST_KEY,quickFirstUntil,quickLength,setQuickFirst}from'../quick-first';
import{QUICK_WIN_CHOICES}from'../strategy';
import{option}from'../ui';
import{message}from'./dom';
import{backgroundRender,render}from'./state';
// Quick wins first (../quick-first.ts) as the clock shows it: the bolt it wears while they are on, and the switch in its panel, which
// reads as one sentence with how short a task has to be: "Quick wins first: tasks under 2 min, until 20:45".
export const BOLT='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M11.5 1.5 4 11.5h5L8 18.5 16 8h-5.5z" fill="currentColor"/></svg>';
export const quickFirstTime=(until:number):string=>new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'}).format(until);
export function quickFirstRow():string{
 const until=quickFirstUntil(),length=quickLength();
 return `<div class="quick-first"${until?' data-on':''}><label class="quick-first-switch">${BOLT}<span>Quick wins first</span><span class="b-switch"><input type="checkbox" role="switch" id="quick-first" aria-describedby="quick-first-says" ${until?'checked':''}></span></label><p id="quick-first-says"><span>Tasks under</span> <select id="quick-length" aria-label="A quick win takes under">${QUICK_WIN_CHOICES.filter(n=>n>0).map(n=>option(n,`${n} min`,n===length)).join('')}</select> <span>${until?`until ${quickFirstTime(until)}`:'for an hour'}</span></p></div>`;
}
export function switchQuickFirst(on:boolean):void{
 setQuickFirst(on);watch();render();
 message(on?`Quick wins come before Priority until ${quickFirstTime(quickFirstUntil())}.`:'Next goes by Priority again.');
}
// Drawn again when the hour is up, so the clock never shows a bolt that no longer counts, nor Next a task brought forward by one.
let timer:ReturnType<typeof setTimeout>|undefined;
function watch():void{
 clearTimeout(timer);const until=quickFirstUntil();if(until)timer=setTimeout(()=>{watch();backgroundRender();},until-Date.now()+50);
}
if(typeof window!=='undefined'){watch();addEventListener('storage',e=>{if(e.key===QUICK_FIRST_KEY||e.key===null){watch();backgroundRender();}});
 // A page asleep past the hour wakes to a timer still running.
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&document.getElementById('time-available')?.hasAttribute('data-quick')&&!quickFirstUntil())backgroundRender();});}
