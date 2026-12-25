import{declareFeatures,type Workspace}from'./model';
import type{MessageCheck}from'./message-checks';
import{withoutDeletedChats}from'./support-chats';
import type{Answer}from'./help-bot';
export type Asked={question:string;first?:true;urgent?:true;after?:string;about?:'help'|'thanks'}&Answer;
// What the person said of a part of the guide: y answered it, a partly, q not quite my question, n completely irrelevant, u didn't
// understand it, r too long to read. taps: by its address. opened: the addresses of those opened.
export type Tap='y'|'a'|'q'|'n'|'u'|'r';
export type HelpSaid=Asked&{id:string;task:string;at:number;sent:string[];taps:Record<string,Tap>;opened:string[]};
const PREFIX='help:',DELETED='deleted';
// The most characters they may take, since every save sends the whole workspace: about 150 questions. The oldest then go.
const HELP_LIMIT=100_000;
const mine=(r:MessageCheck):boolean=>r.message.startsWith(PREFIX);
function said(r:MessageCheck):Omit<HelpSaid,'sent'|'taps'|'opened'>|null{
 try{const x=JSON.parse(r.text) as Asked;return r.task&&typeof x?.question==='string'&&Array.isArray(x.found)?{...x,id:r.message.slice(PREFIX.length),task:r.task,at:r.line}:null;}catch{return null;}
}
type Judged=Pick<HelpSaid,'taps'|'opened'>;
const judged=(r:MessageCheck):Judged|null=>{try{const x=JSON.parse(r.text) as Partial<Judged>;return x?.taps&&typeof x.taps==='object'&&Array.isArray(x.opened)?{taps:x.taps,opened:x.opened}:null;}catch{return null;}};
const sentIn=(r:MessageCheck):string|null=>{try{const x=JSON.parse(r.text) as{sent?:unknown};return typeof x?.sent==='string'?x.sent:null;}catch{return null;}};
export function helpSaid(w:Pick<Workspace,'messageChecks'>):HelpSaid[]{
 const rows=withoutDeletedChats(w.messageChecks??[]).filter(r=>mine(r)&&r.line!==0).sort((a,b)=>a.line-b.line);
 return rows.flatMap(r=>{
  const x=said(r);if(!x)return[];
  const more=rows.filter(s=>s.message===r.message);return[{...x,sent:more.flatMap(s=>sentIn(s)??[]),...more.map(judged).filter(t=>t!==null).at(-1)??{taps:{},opened:[]}}];
 }).sort((a,b)=>a.at-b.at||(a.id<b.id?-1:1));
}
export const helpSaidOn=(w:Pick<Workspace,'messageChecks'>,task:string):HelpSaid[]=>helpSaid(w).filter(x=>x.task===task);
export function keepHelp(w:Workspace,id:string,task:string,asked:Asked,now:number):void{
 const tasks=new Set(w.tasks.map(t=>t.id)),row:MessageCheck={message:PREFIX+id,line:now,text:JSON.stringify(asked),who:'owner',at:now,task};
 const rows=withoutDeletedChats(w.messageChecks??[]).filter(r=>!mine(r)||r.line===0||tasks.has(r.task??''));
 let room=HELP_LIMIT-row.text.length;
 const kept=new Set(rows.filter(r=>mine(r)&&r.line!==0).sort((a,b)=>b.line-a.line).filter(r=>(room-=r.text.length)>=0));
 w.messageChecks=[...rows.filter(r=>!mine(r)||r.line===0||kept.has(r)),row];declareFeatures(w);
}
// A question with the ones it puts another way, the first asked first.
export function askedBefore(list:readonly HelpSaid[],id:string):HelpSaid[]{
 const out:HelpSaid[]=[];for(let x=list.find(x=>x.id===id);x&&!out.includes(x);x=list.find(y=>y.id===out[0]!.after))out.unshift(x);
 return out;
}
// The latest record of what was judged stands, so one a merge brings back is passed over.
export function keepJudged(w:Workspace,id:string,taps:HelpSaid['taps'],opened:string[],now:number):boolean{
 const asked=w.messageChecks?.find(r=>r.message===PREFIX+id&&r.line!==0&&said(r));if(!asked)return false;
 const was=w.messageChecks!.filter(r=>r.message===asked.message&&r.line!==0&&judged(r)),at=Math.max(now,asked.line+1,...was.map(r=>r.line+1));
 w.messageChecks=[...w.messageChecks!.filter(r=>!was.includes(r)),{message:asked.message,line:at,text:JSON.stringify({taps,opened}),who:'owner',at,...asked.task?{task:asked.task}:{}}];declareFeatures(w);return true;
}
export function keepSent(w:Workspace,id:string,conversation:string,now:number):void{
 const asked=w.messageChecks?.find(r=>r.message===PREFIX+id&&r.line!==0&&said(r));if(!asked)return;
 w.messageChecks=[...w.messageChecks!,{message:asked.message,line:now,text:JSON.stringify({sent:conversation}),who:'owner',at:now,...asked.task?{task:asked.task}:{}}];declareFeatures(w);
}
// Takes a question and its answer off every device, and gives what Undo puts back.
export function deleteHelp(w:Workspace,id:string,now:number):MessageCheck[]{
 const message=PREFIX+id,rows=(w.messageChecks??[]).filter(r=>r.message===message&&r.line!==0);if(!rows.length)return[];
 w.messageChecks=[...w.messageChecks!.filter(r=>r.message!==message),{message,line:0,text:DELETED,who:'owner',at:Math.max(now,...rows.map(r=>r.at+1)),on:true}];
 return rows;
}
export function undeleteHelp(w:Workspace,rows:readonly MessageCheck[],now:number):void{
 const message=rows[0]?.message,mark=w.messageChecks?.find(r=>r.message===message&&r.line===0);if(!mark)return;
 w.messageChecks=[...w.messageChecks!.filter(r=>r.message!==message),...rows,{...mark,at:Math.max(now,mark.at+1),on:false}];
}
