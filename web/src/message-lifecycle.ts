import{recipientOf}from'./agent-exchange';
import{isDeny}from'./message-intent';
export{agrees,isCloseAsk,isDeny,isTldr}from'./message-intent';
import{doneThreads,threadRoots,type ThreadItem,type ThreadMark}from'./thread-done';
export const AWAITING_RELEASE_AT=Date.UTC(2026,11,11,18,20);
export const AWAITING_ESCALATE_MS=15*60*1000;
export const AWAITING_ESCALATE_LIVE_MS=3*60*1000;
export type Party={persona:string;gid?:string|undefined};
export type Said={id:string;taskId:string;replyTo:string|null;createdAt:number;text:string;editedAt?:number|undefined;revision?:string|undefined;to?:string|undefined;needsReply?:false|undefined;live?:true|undefined;withdrawnAt?:number|undefined};
export type Post={id:string;taskId:string;createdAt:number;persona:string;gid?:string|undefined;sentAt?:number|undefined;answers?:readonly string[]|undefined};
export type Receipt={message:string;agent:string;at:number};
export type Open={id:string;taskId:string;createdAt:number;editedAt?:number;revision?:string;text:string;persona:string;gid?:string;live:boolean;expects:boolean;deny:boolean};
export const sameParty=(who:Party,by:Party):boolean=>by.persona===who.persona&&(who.gid===undefined||by.gid===undefined||by.gid===who.gid);
export const expectsReply=(m:Pick<Said,'createdAt'|'text'|'to'|'needsReply'>):boolean=>m.createdAt>=AWAITING_RELEASE_AT&&m.needsReply!==false&&m.to!=='owner'&&m.to!=='diary'&&!isDeny(m.text);
const SHORT_WORDS=5;
const ACK=new Set(['thanks','thank','thankyou','thx','ta','cheers','ok','okay','great','perfect','good','nice','lovely','brilliant','excellent','noted','super','cool','fine','agreed','got','understood','you','it','that','this','works','very','much','so','all','a','lot','for','is','looks','sounds','done','job','work','well','indeed','yes','yep']);
const ACK_FIRST=new Set(['thanks','thank','thankyou','thx','ta','cheers','ok','okay','great','perfect','good','nice','lovely','brilliant','excellent','noted','super','cool','fine','agreed','got','understood']);
export function noReplyNeeded(x:{to:string|undefined;text:string;previous:{agent:boolean;text:string}|null}):boolean{
 if(x.to==='owner'||x.to==='diary')return true;
 if(recipientOf(x.to)===null)return false;
 if(isDeny(x.text))return true;
 const text=x.text.trim(),words=text.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean);
 // A message of no words at all (an emoji, a thumbs up) is an acknowledgement too.
 return !!x.previous?.agent&&!x.previous.text.includes('?')&&!text.includes('?')&&words.length<=SHORT_WORDS&&(words.length?ACK_FIRST.has(words[0])&&words.every(w=>ACK.has(w)):[...text].length<=4);
}
// Whether what was written is closed by where it is: its task done, abandoned or archived after it was written, or its conversation
// marked Done. `closedTasks`: each closed task with when it closed (Infinity when that is not known and it is to count as closed for
// everything on it); a set closes everything on its tasks. A message written on a task already closed is not closed by it: it is
// an instruction about finished work, and reaches the agent as any other does.
export function closedContext(x:{closedTasks:ReadonlySet<string>|ReadonlyMap<string,number>;items:readonly ThreadItem[];marks:readonly ThreadMark[]}):(m:{id:string;taskId:string;createdAt?:number;editedAt?:number|undefined})=>boolean{
 const roots=threadRoots(x.items),done=new Set(doneThreads(x.items,x.marks).map(d=>d.rootId)),tasks=x.closedTasks;
 const closedTask=(m:{taskId:string;createdAt?:number;editedAt?:number|undefined}):boolean=>{
  if(tasks instanceof Set)return tasks.has(m.taskId);
  const at=(tasks as ReadonlyMap<string,number>).get(m.taskId);
  return at!==undefined&&Math.max(m.createdAt??-Infinity,m.editedAt??-Infinity)<=at;
 };
 return m=>closedTask(m)||done.has(roots.get(m.id)??m.id);
}
export const AGENT_CLOSING:readonly string[]=['close','abandon','close_branch','archive'];
export function ownerClosed(closedTasks:ReadonlyMap<string,number>,agentActions:readonly{kind:string;task:string;at:number}[]):Map<string,number>{
 const last=new Map<string,number>();
 for(const a of agentActions)if(AGENT_CLOSING.includes(a.kind))last.set(a.task,Math.max(last.get(a.task)??-Infinity,a.at));
 return new Map([...closedTasks].filter(([id,at])=>!((last.get(id)??-Infinity)>=at)));
}
const edited=(m:Said)=>Math.max(m.createdAt,m.editedAt??-Infinity);
export function openMessages(x:{owner:readonly Said[];posts:readonly Post[];dismissed:readonly{message:string}[];receipts?:readonly Receipt[];closed?:(m:Said)=>boolean;derive:(m:Said)=>Party|null}):Open[]{
 const dismissed=new Set(x.dismissed.map(d=>d.message)),out:Open[]=[],legacy=new Map<string,Post[]>(),named=new Map<string,Post[]>();
 const add=(map:Map<string,Post[]>,key:string,p:Post)=>{const list=map.get(key);if(list)list.push(p);else map.set(key,[p]);};
 for(const p of x.posts){if(p.answers===undefined)add(legacy,p.taskId,p);else for(const id of p.answers)add(named,id,p);}
 for(const m of x.owner){
  if(m.withdrawnAt!==undefined||dismissed.has(m.id)||m.to==='owner'||x.closed?.(m))continue;
  const who=m.to===undefined?x.derive(m):recipientOf(m.to);
  if(!who)continue;
  const at=edited(m);
  if(x.receipts?.some(r=>r.message===m.id&&r.agent===who.persona&&r.at>=at))continue;
  if(named.get(m.id)?.some(p=>p.persona===who.persona&&(m.editedAt===undefined?p.createdAt:p.sentAt??p.createdAt)>=at)||legacy.get(m.taskId)?.some(p=>sameParty(who,p)&&(p.sentAt??p.createdAt)>at))continue;
  out.push({id:m.id,taskId:m.taskId,createdAt:m.createdAt,...m.editedAt!==undefined?{editedAt:m.editedAt}:{},...m.revision!==undefined?{revision:m.revision}:{},text:m.text,persona:who.persona,...who.gid!==undefined?{gid:who.gid}:{},live:m.live===true,expects:expectsReply(m),deny:isDeny(m.text)});
 }
 return out.sort((a,b)=>a.createdAt-b.createdAt||(a.id<b.id?-1:1));
}
// What a rung message needs of the agent that has not read it before: the key under which the agent remembers having read it, so
// an edit (a new revision) is read as new.
export const readKey=(m:{id:string;revision?:string|undefined}):string=>m.revision===undefined||m.revision===m.id?m.id:`${m.id}@${m.revision}`;

export type Escalation='stopped'|'not-listening'|'unanswered'|'silent';
export function escalation(a:{createdAt:number;live?:boolean|undefined},ctx:{now:number;working:{state:'working'|'stopped';until?:number}|null;listening:boolean|undefined;busy?:boolean|undefined;ready?:boolean|undefined;unheard?:boolean|undefined}):Escalation|null{
 if(ctx.ready===false)return null;
 const w=ctx.working;
 if(w?.state==='stopped'&&(w.until??Infinity)>=a.createdAt)return 'stopped';
 if(w?.state==='working')return ctx.unheard?'unanswered':null;
 if(ctx.listening===false&&ctx.busy!==true)return 'not-listening';
 return ctx.now-a.createdAt>=(a.live?AWAITING_ESCALATE_LIVE_MS:AWAITING_ESCALATE_MS)?'silent':null;
}
