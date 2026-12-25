import{declareFeatures,timestamp,type Workspace}from'./model';
import{AWAITING_ESCALATE_MS,escalation,openMessages,type Escalation,type Open,type Party,type Post,type Receipt,type Said}from'./message-lifecycle';
export{AWAITING_ESCALATE_MS,escalation};
export type{Escalation,Post,Said};
export type Awaiting={id:string;taskId:string;createdAt:number;text:string;persona:string;gid?:string;live?:true;revision?:string};
export function needsHim<T extends{taskId:string;persona:string;gid?:string|undefined;reason:Escalation|null}>(items:readonly T[]):T[]{
 const deaf=new Set<string>();
 return items.filter(i=>{
  if(i.reason===null||i.reason==='silent')return false;
  if(i.reason!=='not-listening')return true;
  const who=i.gid??i.persona;if(deaf.has(who))return false;deaf.add(who);return true;
 });
}
// When each closed task (done, abandoned or archived) closed: the latest of its archiving, its completion time and the record of
// its being completed or abandoned. Infinity for one with no record of when: it counts as closed for everything on it.
export function taskClosedAt(w:Pick<Workspace,'tasks'|'taskOperations'>):Map<string,number>{
 const at=new Map<string,number>();
 for(const op of w.taskOperations??[])for(const c of op.changes)if(c.after!=='open')at.set(c.taskId,Math.max(at.get(c.taskId)??-Infinity,op.at));
 return new Map(w.tasks.filter(t=>t.state==='done'||t.state==='dropped'||t.archivedAt!==undefined).map(t=>{
  const when=Math.max(t.archivedAt??-Infinity,t.completedAt===undefined?-Infinity:Date.parse(t.completedAt),at.get(t.id)??-Infinity);
  return[t.id,Number.isFinite(when)?when:Infinity];
 }));
}
// A message with no recipient waits on whoever `derive` says it was for; none, and it waits on nobody.
export function awaitingMessages(x:{owner:readonly Said[];posts:readonly Post[];dismissed:readonly{message:string}[];receipts?:readonly Receipt[];closed?:(m:Said)=>boolean;derive:(m:Said)=>Party|null}):Awaiting[]{
 return openMessages(x).filter((m:Open)=>m.expects).map(m=>({id:m.id,taskId:m.taskId,createdAt:m.createdAt,text:m.text,persona:m.persona,...m.gid!==undefined?{gid:m.gid}:{},...m.live?{live:true as const}:{},...m.revision!==undefined?{revision:m.revision}:{}}));
}
export type Dismissal={message:string;at:number};
export function validateDismissals(w:Pick<Workspace,'awaitingDismissals'>):void{
 const list:unknown=w.awaitingDismissals,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid dismissed replies. Nothing has been replaced.');
 for(const r of list){
  if(!r||typeof r!=='object'||Object.keys(r).sort().join()!=='at,message'||typeof r.message!=='string'||!r.message||!timestamp(r.at)||seen.has(r.message))throw new Error('Invalid dismissed reply. Nothing has been replaced.');
  seen.add(r.message);
 }
}
export function dismissAwaiting(w:Workspace,message:string,at:number):boolean{
 if(w.awaitingDismissals?.some(r=>r.message===message))return false;
 w.awaitingDismissals=[...w.awaitingDismissals??[],{message,at}];
 declareFeatures(w);return true;
}
