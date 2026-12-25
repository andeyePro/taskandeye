import{declareFeatures,timestamp,type Message,type Workspace}from'./model';
import{recipientOf}from'./agent-exchange';
import{isDeny}from'./message-intent';
import{mergedInto}from'./merged-into';
export const sentDeny=(text:string,to:string|undefined):boolean=>recipientOf(to)!==null&&isDeny(text);
export type DenyCheck={message:string;agent:string;at:number;reason:string};
export const DENY_RETURN_MS=2*60*60*1000;
export const DENY_REASON_MAX=200;
export function validateDenyChecks(w:Pick<Workspace,'denyChecks'>):void{
 const list:unknown=w.denyChecks,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid Deny checks. Nothing has been replaced.');
 for(const r of list){
  if(!r||typeof r!=='object'||Object.keys(r).sort().join()!=='agent,at,message,reason'||typeof r.message!=='string'||!r.message||typeof r.agent!=='string'||!r.agent||!timestamp(r.at)||typeof r.reason!=='string'||!r.reason.trim()||r.reason.includes('\n')||[...r.reason].length>DENY_REASON_MAX||seen.has(`${r.message}\n${r.agent}`))throw new Error('Invalid Deny check. Nothing has been replaced.');
  seen.add(`${r.message}\n${r.agent}`);
 }
}
export function recordDenyCheck(w:Workspace,c:DenyCheck,since=-Infinity):boolean{
 const before=w.denyChecks?.find(r=>r.message===c.message&&r.agent===c.agent);
 if(before&&before.at>=since)return false;
 w.denyChecks=[...(w.denyChecks??[]).filter(r=>r!==before),{message:c.message,agent:c.agent,at:c.at,reason:c.reason}];
 declareFeatures(w);return true;
}
export function deniesIt(w:Pick<Workspace,'denyChecks'>,deny:{id:string;createdAt:number},post:{createdAt:number;replyTo?:string|null|undefined;answers?:readonly string[]|undefined}):boolean{
 if(post.createdAt<=deny.createdAt)return false;
 if(post.replyTo===deny.id||post.answers?.includes(deny.id))return true;
 return !post.answers?.length&&!w.denyChecks?.some(r=>r.message===deny.id&&r.at<=post.createdAt);
}
// When the statement was last written: an edit is a new statement, to be checked again.
export const deniedAt=(m:{createdAt:number;revisions?:readonly{createdAt:number}[]|undefined}):number=>Math.max(m.createdAt,m.revisions?.at(-1)?.createdAt??-Infinity);
// unchecked: no record and no denial since it was written; checked: a record no later denial follows; denied: an agent has said it is wrong
// (`denials`: when, see deniesIt).
type DenyState={state:'unchecked'|'checked'|'denied';checks:readonly DenyCheck[];overdue:boolean};
export function denyState(w:Pick<Workspace,'denyChecks'>,message:{id:string;createdAt:number;revisions?:readonly{createdAt:number}[]|undefined},denials:readonly number[],now:number):DenyState{
 const written=deniedAt(message),checks=(w.denyChecks??[]).filter(r=>r.message===message.id&&r.at>=written),checked=Math.max(-Infinity,...checks.map(r=>r.at)),replied=Math.max(-Infinity,...denials.filter(t=>t>written));
 const state=replied>checked?'denied':checks.length?'checked':'unchecked';
 return{state,checks,overdue:state==='unchecked'&&now-written>=DENY_RETURN_MS};
}
export type CheckAgain={at:number}|{task:string};
export const validCheckAgain=(x:unknown):x is CheckAgain=>{
 if(!x||typeof x!=='object')return false;const keys=Object.keys(x).join(),v=x as Record<string,unknown>;
 return keys==='at'?timestamp(v.at):keys==='task'&&typeof v.task==='string'&&!!v.task;
};
// The new message's id comes from the old one's, so two devices that ask at once make one message.
const againId=(id:string):string=>id+':again';
export const askedAgain=(id:string):boolean=>id.endsWith(':again')||id.startsWith('recheck:');
export function setCheckAgain(w:Workspace,id:string,when:CheckAgain|null):boolean{
 const m=w.messages?.find(m=>m.id===id);
 if(!m||m.author!=='local'||w.messages!.some(x=>x.id===againId(id)))return false;
 if(when)m.checkAgain=when;else if(m.checkAgain)delete m.checkAgain;else return false;
 return true;
}
export const shut=(t:{state:string;archivedAt?:number|undefined}|undefined):boolean=>!t||t.state==='done'||t.state==='dropped'||t.archivedAt!==undefined;
export function dueAgain(w:Pick<Workspace,'messages'|'tasks'>,now:number):string[]{
 const waiting=(w.messages??[]).filter(m=>m.checkAgain&&m.withdrawnAt===undefined&&sentDeny(m.revisions?.at(-1)?.text??m.text,m.to));
 if(!waiting.length)return [];
 const tasks=new Map(w.tasks.map(t=>[t.id,t])),ids=new Set(w.messages!.map(m=>m.id));
 return waiting.filter(m=>!shut(tasks.get(m.taskId))&&!ids.has(againId(m.id))&&('at' in m.checkAgain!?m.checkAgain.at<=now:shut(tasks.get(mergedInto(w,m.checkAgain!.task))))).map(m=>m.id);
}
// When the next one asked by time is due; Infinity for none.
export const nextAgain=(w:Pick<Workspace,'messages'>):number=>Math.min(Infinity,...(w.messages??[]).flatMap(m=>m.checkAgain&&'at' in m.checkAgain&&m.withdrawnAt===undefined?[m.checkAgain.at]:[]));
export function askAgain(w:Workspace,id:string,now:number):boolean{
 if(!dueAgain(w,now).includes(id))return false;
 const m=w.messages!.find(m=>m.id===id)!,{checkAgain:_,...rest}=m;
 const text=m.revisions?.at(-1)?.text??m.text,next:Message={id:againId(id),taskId:m.taskId,author:'local',model:null,createdAt:now,text,replyTo:null,needsReply:false,...rest.to?{to:rest.to}:{},...rest.actorId!==undefined?{actorId:rest.actorId,recipientId:rest.recipientId}:{}};
 w.messages=[...w.messages!.map(x=>x===m?rest:x),next];
 declareFeatures(w);return true;
}
