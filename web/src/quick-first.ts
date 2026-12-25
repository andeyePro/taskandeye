import{currentStrategy}from'./strategy';
export const QUICK_FIRST_KEY='taskandeye-quick-first-v1';
const QUICK_FIRST_MS=3600000;
let page=0;
export function quickFirstUntil(now=Date.now()):number{
  let until=page;try{until=Number(localStorage.getItem(QUICK_FIRST_KEY)??0);}catch{/* Kept for this page. */}
  return until>now&&until<=now+QUICK_FIRST_MS?until:0;
}
export function setQuickFirst(on:boolean,now=Date.now()):void{
  page=on?now+QUICK_FIRST_MS:0;
  try{if(on)localStorage.setItem(QUICK_FIRST_KEY,String(page));else localStorage.removeItem(QUICK_FIRST_KEY);}catch{/* Kept for this page. */}
}
// The minutes under which a task is a quick win. A setting saved as Off, from when it was the switch too, reads as the default.
export const quickLength=():number=>currentStrategy().quickWinMinutes||2;
// What nextCandidates is given: the minutes while the switch is on, else 0, which leaves Priority alone.
export const quickNow=(now=Date.now()):number=>quickFirstUntil(now)?quickLength():0;
