import type{Task,Workspace}from'./model';
import{outlinePlaces,rankOrder}from'./decimal-priority';
import{priorityFactors,type PriorityFactors}from'./priority-navigation';
import{sharing}from'./share-work';
import{strategyFor}from'./strategy';
import type{FlatOrder}from'./orders';
// The side panel's flat orders (orders.ts), each read from the same factors as the task's flag shows.
export type Ordered={ids:string[];factors:ReadonlyMap<string,PriorityFactors>};
export function orderedBy(w:Workspace,by:FlatOrder,open:(t:Task)=>boolean,now=Date.now(),unkept:ReadonlySet<string>=new Set()):Ordered{
  const ranked=rankOrder(w.tasks,strategyFor(w).priorityRanking);if(by==='importance')return{ids:ranked,factors:new Map()};
  const factors=new Map<string,PriorityFactors>();
  sharing(()=>{for(const t of w.tasks)if(open(t)){const f=priorityFactors(w,t.id,now,unkept);if(f)factors.set(t.id,f);}});
  if(by==='urgency'){
    const places=outlinePlaces(w.tasks),place=new Map(w.tasks.map((t,i)=>[t.id,places[i]])),at=(id:string)=>factors.get(id)!.deadline?.at??Infinity,up=(a:number,b:number)=>a===b?0:a<b?-1:1;
    return{ids:[...factors.keys()].sort((a,b)=>up(factors.get(b)!.urgency,factors.get(a)!.urgency)||up(at(a),at(b))||place.get(a)!-place.get(b)!),factors};
  }
  const key=by==='blocked'?'priority':by,off=(f:PriorityFactors)=>key==='priority'&&f.rule?.rule.effect==='off'&&!f.pressed?1:0,down=<T extends number|bigint>(a:T,b:T)=>a===b?0:b>a?1:-1;
  const ids=ranked.filter(id=>factors.has(id)).sort((a,b)=>{const x=factors.get(a)!,y=factors.get(b)!;return off(x)-off(y)||(key==='priority'?down(x.rank,y.rank):down(x[key],y[key]));});
  return{ids,factors};
}
