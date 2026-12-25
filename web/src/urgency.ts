import type{Task,Workspace}from'./model';
import{resolveTaskDates}from'./basic-dates';
import{planningMinutes,type NeededBy}from'./blockers';
import type{DeadlineMargin,Weekday,WorkingHours}from'./strategy';
const DAY=86400000,MAX_DAYS=366;
const closed=(t:Task):boolean=>t.state==='done'||t.state==='dropped';
// Working minutes from now until a time: its overlap with the working hours, by local day so a daylight-saving change counts
// as the clock does, at most MAX_DAYS ahead. Hours that run past midnight belong to the day they start on; time two ranges
// cover counts once.
export function workingTime(hours:readonly WorkingHours[],now:number):(until:number)=>number{
  const d=new Date(now),limit=now+MAX_DAYS*DAY,spans:[number,number][]=[],starts:number[]=[],ends:number[]=[],before:number[]=[];let total=0;
  for(const{weekdays,from,to}of hours)for(let k=-1;k<=MAX_DAYS;k++){
    const y=d.getFullYear(),m=d.getMonth(),day=d.getDate()+k;if(!weekdays.includes(new Date(y,m,day).getDay() as Weekday))continue;
    const a=Math.max(now,new Date(y,m,day,from).getTime()),b=Math.min(limit,new Date(y,m,day+(from<to?0:1),to).getTime());
    if(b>a)spans.push([a,b]);
  }
  for(const[a,b]of spans.sort((x,y)=>x[0]-y[0])){
    if(ends.length&&a<=ends[ends.length-1]){if(b>ends[ends.length-1]){total+=b-ends[ends.length-1];ends[ends.length-1]=b;}continue;}
    starts.push(a);ends.push(b);before.push(total);total+=b-a;
  }
  return until=>{let lo=0,hi=starts.length;while(lo<hi){const mid=(lo+hi)>>1;if(starts[mid]<until)lo=mid+1;else hi=mid;}return lo?Math.floor((before[lo-1]+Math.min(ends[lo-1],until)-starts[lo-1])/60000):0;};
}
// The open planning minutes under a task, its own included, as minutes counts each: the work its deadline must leave room for
// (walk-through 2, M-a). Every step under one deadline asks for the same total, so the tree is indexed once and each total kept.
export function openWork(w:Workspace,minutes:(t:Task)=>number=planningMinutes):(root:Task)=>number{
  const children=new Map<string,Task[]>(),totals=new Map<string,number>();for(const t of w.tasks)if(t.parent!==null){const list=children.get(t.parent);if(list)list.push(t);else children.set(t.parent,[t]);}
  return root=>{
    let total=totals.get(root.id);if(total!==undefined)return total;
    total=0;for(const stack=[root];stack.length;){const t=stack.pop()!;if(!closed(t))total+=minutes(t);stack.push(...children.get(t.id)??[]);}
    totals.set(root.id,total);return total;
  };
}
export type Slack={at:number;left:number;work:number;urgency:number;margin?:number;unknown?:true;from?:Task;needed?:NeededBy};
export const URGENCY_MAX=1000;
const DAY_MINUTES=480;
const urgencyOf=(left:number,due:number,day:number):number=>left<=due?URGENCY_MAX:URGENCY_MAX**((due+day)/(left+day));
export const noSlack=(s:Slack|null|undefined):boolean=>!!s&&s.left<=s.work;
export const rushedBy=(s:Slack|null|undefined):boolean=>!!s&&s.left<=s.work+(s.margin??0);
// The time a task must be finished by for a deadline: a needed-by date for a hard deadline that needs it, else the deadline.
export const latestFinish=(s:Slack):number=>s.needed?.at??s.at;
const moreUrgent=(a:Slack,b:Slack):boolean=>a.urgency>b.urgency||a.urgency===b.urgency&&latestFinish(a)<latestFinish(b);
function deadlinesAbove(w:Workspace,unkept:ReadonlySet<string>):{above:(i:number)=>readonly Task[];dates:Map<Task,number>}{
  const index=new Map(w.tasks.map((t,i)=>[t.id,i])),lists:Task[][]=[],dates=new Map<Task,number>();
  return{dates,above:start=>{
    const path:number[]=[];let i:number|undefined=start;
    while(i!==undefined&&!lists[i]){path.push(i);const parent:string|null=w.tasks[i].parent;i=parent===null?undefined:index.get(parent);}
    let list=i===undefined?[]:lists[i];
    for(const k of path.reverse()){
      const t=w.tasks[k],at=closed(t)||unkept.has(t.id)?null:resolveTaskDates(t).value;
      if(at!==null)dates.set(t,at);list=closed(t)?[]:at===null?list:[...list,t];lists[k]=list;
    }
    return lists[start];
  }};
}
// The working minutes of the longest day the hours give.
const workingDay=(hours:readonly WorkingHours[]):number=>Math.min(1440,Math.max(0,...[0,1,2,3,4,5,6].map(d=>hours.filter(h=>h.weekdays.includes(d as Weekday)).reduce((n,h)=>n+(h.from<h.to?h.to-h.from:24-h.from+h.to)*60,0))));
// The same for Urgency's B: a day with no hours chosen counts as eight hours.
export const urgencyDay=(hours:readonly WorkingHours[]):number=>workingDay(hours)||DAY_MINUTES;
export function slacks(w:Workspace,now:number,hours:readonly WorkingHours[],needed:ReadonlyMap<string,NeededBy>,unkept:ReadonlySet<string>,minutes:(t:Task)=>number,margin:DeadlineMargin=0):(i:number)=>Slack|null{
  const left=workingTime(hours,now),under=openWork(w,minutes),{above,dates}=deadlinesAbove(w,unkept),found=new Map<number,Slack|null>();
  // Working minutes, and never more than one working day's: a day early is a working day, not the three that 24 working hours make.
  const day=workingDay(hours),pull=urgencyDay(hours);
  const facing=(at:number,work:number,known:number):Slack=>{const m=Math.min(day,margin==='auto'?Math.min(1440,Math.max(15,work)):margin),l=left(at),s:Slack={at,left:l,work,urgency:urgencyOf(l,work+m,pull)};if(m)s.margin=m;if(!known)s.unknown=true;return s;};
  return i=>{
    if(found.has(i))return found.get(i)!;
    const t=w.tasks[i],own=minutes(t);if(closed(t)||unkept.has(t.id)){found.set(i,null);return null;}
    const list=above(i).map(p=>{const s=facing(dates.get(p)!,under(p),own);if(p!==t)s.from=p;return s;});
    const n=needed.get(t.id);if(n){const at=resolveTaskDates(n.for).value??n.at;const s=facing(at,Math.round((at-n.at)/60000)+own,own);s.needed=n;list.push(s);}
    const most=list.reduce<Slack|null>((a,b)=>!a||moreUrgent(b,a)?b:a,null);found.set(i,most);return most;
  };
}
// Priority as a whole number: Importance, already whole at a scale every task shares, times Urgency to twelve places. Urgency 1
// and URGENCY_MAX are exact, so equal Priorities compare equal and no size of Importance loses a digit.
export const priorityOf=(importance:bigint,s:Slack|null):bigint=>importance*BigInt(Math.round((s?.urgency??1)*1e12));
// One task Next offers. importance (hierarchical, the ranking mode's value, times its context's schedule) and own (its own
// number), each a whole number at one scale for all tasks; priority: priorityOf, and what it takes from what waits for it (blockers.ts rises); pressed:
// that is out of time; finish: the time its most urgent deadline must
// be met by, Infinity without one; off: in a context switched off; quick: a quick win by the core's rule; live and answered: a
// fresh agent answer.
export type Offer={importance:bigint;own:bigint;priority:bigint;urgency:number;finish:number;quick:boolean;off:boolean;blocking:boolean;answered:boolean;live:boolean;delegated:boolean;outline:number;pressed?:boolean};
// Where an offer stands in Next, in this order.
const BANDS=['lead','quick','live','rest','last'] as const;
export type Band=typeof BANDS[number];
const up=<T extends number|bigint>(x:T,y:T):number=>x<y?-1:x>y?1:0,first=(x:boolean,y:boolean):number=>Number(y)-Number(x),out=(o:Offer):boolean=>o.urgency===URGENCY_MAX||!!o.pressed;
function byPriority(a:Offer,b:Offer):number{
  return first(!a.delegated,!b.delegated)||first(!!a.priority,!!b.priority)||first(!a.off||out(a),!b.off||out(b))||up(b.priority,a.priority)
    ||(a.priority?up(a.finish,b.finish):0)||first(a.blocking&&out(a),b.blocking&&out(b))||first(a.answered,b.answered)||up(b.own,a.own)||up(a.outline,b.outline);
}
export function orderOffers<T>(offers:readonly(readonly[T,Offer])[]):[T,Band][]{
  const sorted=[...offers].sort((a,b)=>byPriority(a[1],b[1])),bands:Record<Band,[T,Band][]>={lead:[],quick:[],live:[],rest:[],last:[]};let run=true;
  for(const[t,o]of sorted){
    run&&=!o.delegated&&!!o.priority&&out(o);
    const band=run?'lead':o.delegated?'last':o.quick?'quick':o.live?'live':'rest';bands[band].push([t,band]);
  }
  return BANDS.flatMap(b=>bands[b]);
}
export type DueWork={task:Task;work:number;at:number;from?:Task;needed?:Task};
export type Overload={at:number;work:number;left:number;miss:Task[];unknown:number;rows:DueWork[];unsized:Task[]};
export function overload(w:Workspace,now:number,hours:readonly WorkingHours[],needed:ReadonlyMap<string,NeededBy>,unkept:ReadonlySet<string>,importance:readonly bigint[],counts:(t:Task)=>number):Overload|null{
  const left=workingTime(hours,now),{above,dates}=deadlinesAbove(w,unkept),due=new Map<number,number>(),source=new Map<number,Pick<DueWork,'from'|'needed'>>();
  w.tasks.forEach((t,i)=>{
    if(closed(t)||unkept.has(t.id)||!counts(t))return;
    const need=needed.get(t.id),at=above(i).reduce((a,p)=>Math.min(a,dates.get(p)!),need?.at??Infinity);if(at<=now||at===Infinity)return;
    const from=above(i).filter(p=>dates.get(p)===at).at(-1);due.set(i,at);source.set(i,!from?{needed:need!.for}:from===t?{}:{from});
  });
  const order=[...due.keys()].sort((a,b)=>due.get(a)!-due.get(b)!),work=(i:number)=>counts(w.tasks[i]),miss:Task[]=[];let total=0,first:Overload|null=null;
  // The tasks still kept, as a heap with the least important (ties: the most work, then the first in the list) on top.
  const heap:number[]=[],before=(a:number,b:number)=>importance[a]<importance[b]||importance[a]===importance[b]&&(work(a)>work(b)||work(a)===work(b)&&a<b);
  const swap=(x:number,y:number)=>{[heap[x],heap[y]]=[heap[y],heap[x]];};
  order.forEach((i,k)=>{
    total+=work(i);heap.push(i);for(let c=heap.length-1;c>0&&before(heap[c],heap[(c-1)>>1]);c=(c-1)>>1)swap(c,(c-1)>>1);
    const at=due.get(i)!;if(k+1<order.length&&due.get(order[k+1])===at)return;
    const room=left(at),over=total>room&&!first?{at,work:total,left:room}:null;
    while(total>room){
      const out=heap[0],last=heap.pop()!;if(heap.length){heap[0]=last;for(let c=0;;){const l=2*c+1,m=[c,l,l+1].reduce((x,y)=>y<heap.length&&before(heap[y],heap[x])?y:x);if(m===c)break;swap(c,m);c=m;}}
      total-=work(out);miss.push(w.tasks[out]);
    }
    if(over)first={...over,miss:[...miss],unknown:0,rows:order.slice(0,k+1).map(j=>({task:w.tasks[j],work:work(j),at:due.get(j)!,...source.get(j)})),unsized:[]};
  });
  return first;
}
export function unestimated(w:Workspace,now:number,unkept:ReadonlySet<string>,counts:(t:Task)=>boolean):{task:Task;at:number}[]{
  const{above,dates}=deadlinesAbove(w,unkept),parents=new Set(w.tasks.flatMap(t=>closed(t)||t.parent===null?[]:[t.parent]));
  return w.tasks.flatMap((t,i)=>{
    if(closed(t)||unkept.has(t.id)||parents.has(t.id)||planningMinutes(t)||!counts(t))return [];
    const at=above(i).reduce((a,p)=>Math.min(a,dates.get(p)!),Infinity);return at>now&&at<Infinity?[{task:t,at}]:[];
  }).sort((a,b)=>a.at-b.at);
}
