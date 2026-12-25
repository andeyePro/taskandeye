// Work that what is on screen does not wait for: run once the next frame has been drawn, or shortly where none will be (a hidden page).
// Returns what calls it off.
export function afterPaint(run:()=>void):()=>void{
 let over=false;const go=()=>{if(over)return;over=true;clearTimeout(limit);run();},limit=setTimeout(go,200);
 globalThis.requestAnimationFrame?.(()=>setTimeout(go,0));
 return()=>{over=true;clearTimeout(limit);};
}
