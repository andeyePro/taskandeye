const PIECE=8,QUIET=1000,PRESS=500,MOST=20_000;
let typedAt=-Infinity,pressedAt=-Infinity,since=0,woken:(()=>void)[]=[];
const page=():boolean=>typeof document!=='undefined'&&typeof HTMLElement!=='undefined';
// The next turn of the page, after any letter that waits. A timer, not a message: Safari goes on through message after message, a second and
// more, before it looks for a key.
const turn=():Promise<void>=>new Promise(resolve=>{setTimeout(resolve,0);});
// Whether this piece has gone on long enough; then `await breathe()`. Nothing happens outside a page, or where nobody sees it.
export const due=():boolean=>page()&&performance.now()-since>=PIECE&&document.visibilityState!=='hidden';
export async function breathe():Promise<void>{if(!page()||document.visibilityState==='hidden')return;await turn();since=performance.now();}
// How long until what cannot be cut into pieces may begin: `gap` after a letter, and a moment after a press, whose own drawing goes first.
export const typingFor=(gap=QUIET):number=>page()&&document.visibilityState!=='hidden'?Math.max(0,typedAt+gap-performance.now(),pressedAt+PRESS-performance.now()):0;
export async function whenQuiet(gap=QUIET,most=MOST):Promise<void>{
 if(!typingFor(gap))return;
 const until=performance.now()+most;
 for(let left;(left=Math.min(typingFor(gap),until-performance.now()))>0;)await new Promise<void>(resolve=>{const timer=setTimeout(resolve,left);woken.push(()=>{clearTimeout(timer);resolve();});});
}
const stopped=():void=>{typedAt=pressedAt=-Infinity;for(const wake of woken.splice(0))wake();};
export function watchTyping():void{
 document.addEventListener('input',e=>{const f=e.target;if(f instanceof HTMLTextAreaElement||f instanceof HTMLInputElement&&['text','search'].includes(f.type))typedAt=performance.now();},true);
 const pressed=():void=>{typedAt=-Infinity;pressedAt=performance.now();};
 for(const kind of['pointerdown','click'])document.addEventListener(kind,pressed,true);
 document.addEventListener('keydown',e=>{if(e.key==='Enter'||e.metaKey||e.ctrlKey)pressed();},true);
 document.addEventListener('visibilitychange',stopped);
}
