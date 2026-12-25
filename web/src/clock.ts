const KEY='taskandeye-clock-v1',DRIFT_MS=60_000;
let offset:number|undefined;
function kept():number{if(offset===undefined)try{const n=Number(localStorage.getItem(KEY));offset=Number.isSafeInteger(n)?n:0;}catch{offset=0;}return offset;}
export function noteServiceTime(date:string|null,now=Date.now()):void{
 const at=Date.parse(date??'');if(!Number.isFinite(at))return;
 const off=Math.abs(at-now)>DRIFT_MS?at-now:0,was=kept();
 // A second either way is the answer's rounding, not a clock that moved.
 if(off===was||off!==0&&Math.abs(off-was)<=DRIFT_MS)return;
 offset=off;try{localStorage.setItem(KEY,String(off));}catch{/* Known for as long as the page is open. */}
}
export const trueNow=():number=>Date.now()+kept();
