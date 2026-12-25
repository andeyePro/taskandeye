import type{Task}from'./model';
const KEY='taskandeye-reviewed-v1',MOST=500;
type Passed=Record<string,number>;
function passed():Passed{try{const v=JSON.parse(localStorage.getItem(KEY)??'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return{};}}
const dayStart=(at:number):number=>new Date(at).setHours(0,0,0,0);
export function reviewsDue(tasks:readonly Task[],now:number):Set<string>{
 const due=tasks.filter(t=>t.nextReviewAt!==undefined&&dayStart(t.nextReviewAt)<=now);if(!due.length)return new Set();
 const seen=passed();return new Set(due.filter(t=>seen[t.id]!==t.nextReviewAt).map(t=>t.id));
}
export function passReview(t:Task|undefined,now:number):void{
 if(!t||!reviewsDue([t],now).size)return;
 const kept=Object.entries(passed()).filter(([id])=>id!==t.id).slice(1-MOST);
 try{localStorage.setItem(KEY,JSON.stringify(Object.fromEntries([...kept,[t.id,t.nextReviewAt]])));}catch{/* Asked again at the next visit. */}
}
export function reviewText(at:number,now:number,locale?:string):string{
 return `You asked to review this ${dayStart(at)===dayStart(now)?'today':`on ${new Intl.DateTimeFormat(locale,{day:'numeric',month:'short'}).format(at)}`}`;
}
