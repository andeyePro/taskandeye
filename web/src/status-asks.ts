import{editedAt}from'./no-reply';
import{declareFeatures,timestamp,type Workspace}from'./model';
export type StatusAsk={message:string;taskId:string;agent:string;at:number;asked:number;gid?:string};
export const STATUS_STATES=['working','queued','blocked','not_mine'] as const;
export type StatusState=typeof STATUS_STATES[number];
export const STATUS_NOTE_MAX=200;
export type StatusAnswer={state:StatusState;at:number;eta?:number|undefined;note?:string|undefined};
// At most three asks about one message, each after twice the wait before it: 10, 20 and 40 minutes at the default.
export const STATUS_ASKS_MAX=3;
export const STATUS_AFTER_DEFAULT=10;
const id=(x:unknown)=>typeof x==='string'&&x.length>0&&x.length<=200;
export function validateStatusAsks(w:Pick<Workspace,'statusAsks'>):void{
 const list:unknown=w.statusAsks,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid status asks. Nothing has been replaced.');
 for(const a of list){
  const keys=a&&typeof a==='object'?Object.keys(a).sort().join():'';
  if(keys!=='agent,asked,at,message,taskId'&&keys!=='agent,asked,at,gid,message,taskId'||!id(a.message)||!id(a.taskId)||!/^[a-z]{1,40}$/.test(a.agent)||!timestamp(a.at)||!Number.isSafeInteger(a.asked)||a.asked<1||a.asked>99||a.gid!==undefined&&!id(a.gid)||seen.has(`${a.message}\n${a.agent}`))throw new Error('Invalid status ask. Nothing has been replaced.');
  seen.add(`${a.message}\n${a.agent}`);
 }
}
export const statusAskOf=(w:Pick<Workspace,'statusAsks'>,message:string,agent:string):StatusAsk|undefined=>w.statusAsks?.find(a=>a.message===message&&a.agent===agent);
// Counts one more ask about the message, now.
export function recordStatusAsk(w:Workspace,ask:{message:string;taskId:string;agent:string;at:number;gid?:string|undefined}):StatusAsk{
 const before=statusAskOf(w,ask.message,ask.agent),next:StatusAsk={message:ask.message,taskId:ask.taskId,agent:ask.agent,at:ask.at,asked:Math.min(99,(before?.asked??0)+1),...ask.gid!==undefined?{gid:ask.gid}:{}};
 w.statusAsks=[...(w.statusAsks??[]).filter(a=>a!==before),next];
 declareFeatures(w);return next;
}
export type AnsweredElsewhere={message:string;agent:string;where:string;at:number;note?:string};
export function validateAnsweredElsewhere(w:Pick<Workspace,'answeredElsewhere'>):void{
 const list:unknown=w.answeredElsewhere,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid answered-elsewhere records. Nothing has been replaced.');
 for(const a of list){
  const keys=a&&typeof a==='object'?Object.keys(a).sort().join():'';
  if(keys!=='agent,at,message,where'&&keys!=='agent,at,message,note,where'||!id(a.message)||!id(a.where)||!/^[a-z]{1,40}$/.test(a.agent)||!timestamp(a.at)||a.note!==undefined&&!statusNote(a.note)||seen.has(`${a.message}\n${a.agent}`))throw new Error('Invalid answered-elsewhere record. Nothing has been replaced.');
  seen.add(`${a.message}\n${a.agent}`);
 }
}
// One line of at most STATUS_NOTE_MAX characters, not blank.
export const statusNote=(x:unknown):x is string=>typeof x==='string'&&!!x.trim()&&!x.includes('\n')&&[...x].length<=STATUS_NOTE_MAX;
// False, changing nothing, when this agent has said so of the message as it is now already.
export function recordAnsweredElsewhere(w:Workspace,a:AnsweredElsewhere):boolean{
 const same=(x:AnsweredElsewhere)=>x.message===a.message&&x.agent===a.agent,edited=editedAt(w,a.message);
 if(w.answeredElsewhere?.some(x=>same(x)&&(x.at>=edited||x.at>=a.at)))return false;
 w.answeredElsewhere=[...(w.answeredElsewhere??[]).filter(x=>!same(x)),{message:a.message,agent:a.agent,where:a.where,at:a.at,...a.note!==undefined?{note:a.note}:{}}];
 declareFeatures(w);return true;
}
const MIN=60000;
export function nextStatusAsk(posted:number,ask:Pick<StatusAsk,'at'|'asked'>|undefined,answer:StatusAnswer|undefined,after:number|null):number|null{
 const asked=ask?.asked??0;
 if(after===null||asked>=STATUS_ASKS_MAX)return null;
 const last=ask?.at??posted,wait=after*MIN*2**asked;
 if(answer&&answer.at>=last){
  if(answer.state==='not_mine')return null;
  return answer.eta!==undefined?Math.max(answer.eta,last):answer.at+wait;
 }
 return last+wait;
}
// Whether the agent has let every ask go unanswered: the last was asked, and the first wait has passed since with no answer.
export const statusUnheard=(ask:Pick<StatusAsk,'at'|'asked'>|undefined,answer:StatusAnswer|undefined,after:number|null,now:number):boolean=>
 !!ask&&ask.asked>=STATUS_ASKS_MAX&&!(answer&&answer.at>=ask.at)&&now>=ask.at+(after??STATUS_AFTER_DEFAULT)*MIN;
// "~20 min", "~2 h": what is left of an ETA, as the spinner shows it; null once it has passed.
export function etaText(eta:number,now:number):string|null{
 const m=Math.ceil((eta-now)/MIN);
 return m<1?null:m<90?`~${m} min`:`~${Math.round(m/60)} h`;
}
