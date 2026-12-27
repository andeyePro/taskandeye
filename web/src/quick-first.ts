import{planningMinutes}from'./blockers';
import type{Workspace}from'./model';
import{nextMode}from'./next-mode';
import{assignedAway,type NextCandidate}from'./priority-navigation';
import{QUICK_LENGTHS,currentStrategy,type Strategy}from'./strategy';
export const QUICK_FIRST_KEY='taskandeye-quick-first-v1',QUICK_RUN_KEY='taskandeye-quick-run-v1';
const MIN=60000;
const QUICK_FIRST_MS=60*MIN;
export type RunChoice={kind:'tasks'|'minutes';n:number};
export const RUN_TASKS=[1,2,3,5,10] as const,RUN_MINUTES=[15,30,60] as const;
// A run by time is when it goes off, as it was kept before there was a choice. One by number keeps when it began, how short a quick win
// was then, how many are wanted, and those done before the length changed. What is done is read from the tasks, so an undone one does not
// count, and a reload or another tab finds the same.
type CountedRun={since:number;length:number;count:number;kept:string[]};
type Run=number|CountedRun;
let page:string|null=null,pageChoice:string|null=null;
const read=(key:string,fallback:string|null):string|null=>{try{return localStorage.getItem(key);}catch{return fallback;}};
const write=(key:string,value:string|null):void=>{try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{/* Kept for this page. */}};
export const runText=(c:RunChoice):string=>`${c.n} ${c.kind}`;
export function readRun(text:string|null):RunChoice{
  const[n,kind]=(text??'').split(' '),choices:readonly number[]=kind==='tasks'?RUN_TASKS:kind==='minutes'?RUN_MINUTES:[];
  return choices.includes(Number(n))?{kind:kind as RunChoice['kind'],n:Number(n)}:{kind:'tasks',n:3};
}
export const runChoice=():RunChoice=>readRun(read(QUICK_RUN_KEY,pageChoice));
function save(run:Run|null):void{page=run===null?null:JSON.stringify(run);write(QUICK_FIRST_KEY,page);}
function current(now:number):Run|null{
  let run:Run|null=null;try{run=JSON.parse(read(QUICK_FIRST_KEY,page)??'null');}catch{/* Unreadable: off. */}
  if(typeof run==='number')return run>now&&run<=now+QUICK_FIRST_MS?run:null;
  return run&&run.since<=now&&run.length>0&&run.count>0&&Array.isArray(run.kept)?run:null;
}
export const quickFirstOn=(now=Date.now()):boolean=>current(now)!==null;
// When a run by time goes off; 0 for one by number, or none.
export function quickFirstUntil(now=Date.now()):number{const run=current(now);return typeof run==='number'?run:0;}
export function setQuickFirst(on:boolean,now=Date.now()):void{
  const{kind,n}=runChoice();save(!on?null:kind==='minutes'?now+n*MIN:{since:now,length:quickLength(),count:n,kept:[]});
}
// Changed while it is on, another number keeps what is done; anything else begins again from now.
export function chooseRun(choice:RunChoice,now=Date.now()):void{
  pageChoice=runText(choice);write(QUICK_RUN_KEY,pageChoice);
  const run=current(now);if(run!==null&&typeof run!=='number'&&choice.kind==='tasks')save({...run,count:choice.n});else if(run!==null)setQuickFirst(true,now);
}
export const quickLength=(s:Strategy=currentStrategy()):number=>s.quickWinUpTo??(s.quickWinMinutes>2?s.quickWinMinutes:3);
// quickWinMinutes is written too, for a version of the app that knows no other and refuses 3.
export const withQuickLength=(s:Strategy,n:number):Strategy=>({...s,quickWinUpTo:n,quickWinMinutes:n===3?2:n});
export{QUICK_LENGTHS};
// What nextCandidates is given: the minutes a quick win is under, so one more than the most it takes, while the switch is on, else 0,
// which leaves Priority alone.
export const quickNow=(now=Date.now()):number=>quickFirstOn(now)?quickLength()+1:0;
const short=(minutes:number,length:number):boolean=>minutes>0&&minutes<=length;
function wins(w:Workspace,run:CountedRun):{ids:Set<string>;last:number}{
  const byId=new Map(w.tasks.map(t=>[t.id,t])),ids=new Set(run.kept.filter(id=>byId.get(id)?.state==='done'));let last=run.since;
  for(const op of w.taskOperations??[]){
    const t=byId.get(op.taskId);if(op.kind!=='complete'||op.at<run.since||t?.state!=='done'||assignedAway(w,t)||!short(planningMinutes(t),run.length))continue;
    ids.add(t.id);last=Math.max(last,op.at);
  }
  return{ids,last};
}
// How many are still to do in a run by number; null for one by time, or none.
export function quickLeft(w:Workspace,now=Date.now()):{left:number;of:number}|null{
  const run=current(now);return run===null||typeof run==='number'?null:{left:Math.max(0,run.count-wins(w,run).ids.size),of:run.count};
}
export type RunEnd={why:'done'|'none'|'idle';done:number};
// Ends a run by number that is over, and says why; else null, with when it would end were nothing more done. offered: what Next offers now.
export function settleRun(w:Workspace,offered:readonly NextCandidate[],now=Date.now()):{end:RunEnd|null;idleAt:number}|null{
  const run=current(now);if(run===null||typeof run==='number')return null;
  const{ids,last}=wins(w,run),length=quickLength(),done=ids.size,idleAt=last+QUICK_FIRST_MS;
  const quick=(c:NextCandidate):boolean=>c.reason==='quick'||c.band==='quick'||c.band==='lead'&&short(planningMinutes(c.task),length);
  // Unblock agents offers no quick wins, however many there are.
  const why=done>=run.count?'done':now>=idleAt?'idle':nextMode().kind!=='unblock'&&!offered.some(quick)?'none':null;
  if(why){save(null);return{end:{why,done},idleAt};}
  if(length!==run.length)save({...run,since:now,length,kept:[...ids]});
  return{end:null,idleAt};
}
