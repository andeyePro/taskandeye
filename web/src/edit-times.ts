import type{Task,Workspace}from'./model';
export type EditTimes=Record<string,number>;
type Row=Record<string,unknown>;
const same=(a:unknown,b:unknown):boolean=>a===b||JSON.stringify(a)===JSON.stringify(b);
// trackTime and mergedFrom keep their own times.
const UNTIMED=new Set(['id','edited','trackTime','mergedFrom']);
export function stampEdits(before:Workspace,after:Workspace,at:number):void{
 const was=new Map(before.tasks.map(t=>[t.id,t]));
 for(const t of after.tasks){
  const old=was.get(t.id) as Row|undefined,now=t as Row;if(!old||same(old,now))continue;
  for(const k of new Set([...Object.keys(old),...Object.keys(now)]))if(!UNTIMED.has(k)&&!same(old[k],now[k]))(t.edited??={})[k]=at;
 }
}
export const withoutEditTimes=(t:Task):Task=>{const{edited:_,...rest}=t;return rest;};
const times=(row:Row|undefined):EditTimes=>(row?.edited??{}) as EditTimes;
// When a side last changed a field; undefined where a build that keeps no times changed it, as its time is then still the base's.
export function editedAt(base:Row|undefined,side:Row,field:string):number|undefined{
 const at=times(side)[field];return at===undefined||at===times(base)[field]?undefined:at;
}
// Both devices' times for one task, the later of each.
export function laterTimes(l:unknown,r:unknown):EditTimes{
 const out:EditTimes={...l as EditTimes|undefined};
 for(const[k,at]of Object.entries((r??{}) as EditTimes))out[k]=Math.max(at,out[k]??0);
 return out;
}
