import{declareFeatures,timestamp,type Message,type MessageRecipient,type Workspace}from'./model';
import{personaName,recipientOf}from'./agent-exchange';
import{deniedAt,denyState,sentDeny,shut}from'./deny-checks';
import{statement}from'./message-intent';
import type{Weekday}from'./strategy';
const PREFIX='recheck:';
export const isRecheck=(m:Pick<Message,'rechecks'>):boolean=>m.rechecks!==undefined;
export const validRechecks=(x:unknown):boolean=>Array.isArray(x)&&x.length>0&&x.every(id=>typeof id==='string'&&!!id)&&new Set(x).size===x.length;
const words=(m:Message):string=>m.revisions?.at(-1)?.text??m.text;
type Denials=(m:Message)=>readonly number[];
export type Ticked={message:Message;says:string;by:string;at:number};
export function ticked(w:Pick<Workspace,'messages'|'tasks'|'denyChecks'>,denials:Denials,now=Date.now()):Ticked[]{
 const messages=w.messages??[];if(!w.denyChecks?.length)return [];
 const tasks=new Map(w.tasks.map(t=>[t.id,t])),ids=new Set(messages.map(m=>m.id)),all=messages.filter(m=>m.rechecks&&m.withdrawnAt===undefined);
 return messages.flatMap(m=>{
  if(m.author!=='local'||m.rechecks||m.withdrawnAt!==undefined||ids.has(m.id+':again')||shut(tasks.get(m.taskId))||!sentDeny(words(m),m.to))return [];
  const wrong=denials(m),s=denyState(w,m,wrong,now);if(s.state!=='checked')return [];
  let last=s.checks.reduce((a,b)=>b.at>=a.at?b:a);
  for(const r of all)if(r.rechecks!.includes(m.id)&&r.createdAt>=deniedAt(m))for(const c of w.denyChecks!)if(c.message===r.id&&c.at>last.at&&!wrong.some(t=>t>=r.createdAt&&t<=c.at))last=c;
  return[{message:m,says:statement(words(m)),by:last.agent,at:last.at}];
 }).sort((a,b)=>a.at-b.at);
}
// The connection that reads a message to this agent on this task, by its id; null: none does.
export type Reader=(to:{persona:string;gid?:string},task:string)=>string|null;
export type Ask={to:MessageRecipient;persona:string;key:string;items:Ticked[]};
// One request for each agent, and what nobody is connected to check.
export function asksFor(items:readonly Ticked[],reader:Reader):{asks:Ask[];unread:Ticked[]}{
 const asks=new Map<string,Ask>(),unread:Ticked[]=[];
 for(const x of[...items].sort((a,b)=>b.message.createdAt-a.message.createdAt)){
  const r=recipientOf(x.message.to)!,key=reader(r,x.message.taskId);if(key===null){unread.push(x);continue;}
  const at=`${r.persona}\n${key}`,ask=asks.get(at);
  if(ask)ask.items.push(x);else asks.set(at,{to:x.message.to!,persona:r.persona,key,items:[x]});
 }
 return{asks:[...asks.values()],unread};
}
const clip=(s:string,most:number):string=>{const one=s.replace(/\s+/g,' ').trim();return[...one].length>most?[...one].slice(0,most-1).join('')+'…':one;};
function recheckText(w:Pick<Workspace,'tasks'>,items:readonly Ticked[],link:(task:string,message:string)=>string):string{
 const title=(id:string)=>clip(w.tasks.find(t=>t.id===id)?.title||'Untitled task',80).replace(/[[\]]/g,'');
 return `Deny: ${items.length===1?'this is':'these are all'} still right.\n\n${items.map((x,i)=>`${i+1}. [${title(x.message.taskId)}](${link(x.message.taskId,x.message.id)}): ${clip(x.says,300)}`).join('\n')}\n\nIf one is wrong, answer that message on its own task, saying what is wrong. Then tick this one for the rest.`;
}
// slot: the scheduled time it is for, so that two devices that ask at once make one message; a press uses its own time.
export function askAll(w:Workspace,asks:readonly Ask[],slot:number,now:number,link:(task:string,message:string)=>string):number{
 let sent=0;
 for(const a of asks){
  const id=`${PREFIX}${slot}:${a.persona}${a.key?`:${a.key}`:''}`;if(w.messages!.some(m=>m.id===id))continue;
  const host=a.items[0]!.message;
  w.messages=[...w.messages!,{id,taskId:host.taskId,author:'local',model:null,createdAt:now,text:recheckText(w,a.items,link),replyTo:null,needsReply:false,to:a.to,rechecks:a.items.map(x=>x.message.id),...host.actorId!==undefined?{actorId:host.actorId,recipientId:host.recipientId}:{}} as Message];sent++;
 }
 if(sent)declareFeatures(w);return sent;
}
export function lastAsked(w:Pick<Workspace,'messages'|'denyChecks'>):{at:number;covers:number;waiting:string[]}|null{
 const all=(w.messages??[]).filter(m=>m.rechecks&&m.withdrawnAt===undefined);if(!all.length)return null;
 const at=Math.max(...all.map(m=>m.createdAt)),those=all.filter(m=>at-m.createdAt<60000);
 return{at,covers:those.reduce((n,m)=>n+m.rechecks!.length,0),waiting:those.filter(m=>!w.denyChecks?.some(c=>c.message===m.id)).map(m=>personaName(recipientOf(m.to)!.persona))};
}

export type DenySchedule={at:number;days:Weekday[];time:number};
const DEFAULT_TIME=9*60;
export function validateDenySchedule(w:Pick<Workspace,'denySchedule'>):void{
 const s:unknown=w.denySchedule;if(s===undefined)return;const o=s as Record<string,unknown>;
 if(!s||typeof s!=='object'||Object.keys(o).sort().join()!=='at,days,time'||!timestamp(o.at)||!Array.isArray(o.days)||new Set(o.days).size!==o.days.length||o.days.some(d=>!Number.isInteger(d)||d<0||d>6)||!Number.isInteger(o.time)||(o.time as number)<0||(o.time as number)>=1440)throw new Error('Invalid Deny schedule. Nothing has been replaced.');
}
export function setDenySchedule(w:Workspace,days:readonly Weekday[],time:number,now:number):boolean{
 const before=w.denySchedule,next=[...new Set(days)].sort((a,b)=>a-b);if((before?before.time===time&&before.days.join()===next.join():!next.length&&time===DEFAULT_TIME))return false;
 w.denySchedule={at:before?Math.max(now,before.at+1):now,days:next,time};declareFeatures(w);return true;
}
const at=(s:DenySchedule,now:number,day:number):number|null=>{const d=new Date(now),x=new Date(d.getFullYear(),d.getMonth(),d.getDate()+day,Math.floor(s.time/60),s.time%60);return s.days.includes(x.getDay() as Weekday)?x.getTime():null;};
export function lastDue(s:DenySchedule|undefined,now:number):number|null{
 if(!s?.days.length)return null;
 for(let day=0;day>-8;day--){const t=at(s,now,day);if(t!==null&&t<=now)return t>s.at?t:null;}
 return null;
}
export function nextDue(s:DenySchedule|undefined,now:number):number|null{
 if(!s?.days.length)return null;
 for(let day=0;day<8;day++){const t=at(s,now,day);if(t!==null&&t>now)return t;}
 return null;
}
// What a due time asks about: only what was last checked before it, so nothing is asked twice, by whichever device or by a press since.
export const dueThen=(items:readonly Ticked[],slot:number,w:Pick<Workspace,'messages'>):readonly Ticked[]=>(w.messages??[]).some(m=>m.rechecks&&m.withdrawnAt===undefined&&m.createdAt>=slot)?[]:items.filter(x=>x.at<slot);
