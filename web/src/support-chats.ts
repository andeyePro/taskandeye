import{declareFeatures,type Workspace}from'./model';
import type{MessageCheck}from'./message-checks';
export type Exchange={at:number;you:string;ai:string;notice?:string;person?:true};
export type KeptChat={conversation:string;at:number;exchanges:Exchange[]};
const PREFIX='support-chat:',DELETED='deleted';
// The most characters all the chats may take, since every save sends the whole workspace: well over a hundred usual chats.
const CHATS_LIMIT=500_000;
const idOf=(r:MessageCheck):string|null=>r.message.startsWith(PREFIX)?r.message.slice(PREFIX.length):null;
const size=(rows:readonly MessageCheck[]):number=>rows.reduce((n,r)=>n+r.text.length,0);
// Kept and deleted alike: these chats, and the questions asked of Help (help-said.ts).
const KEPT=/^(?:support-chat|help):/;
// When each deleted chat was. What a device adds to it after that shows; what it held before never does.
function deletions(rows:readonly MessageCheck[]):Map<string,number>{
 return new Map(rows.flatMap(r=>KEPT.test(r.message)&&r.line===0&&r.text===DELETED&&r.on?[[r.message,r.at] as const]:[]));
}
// A merge of two copies brings back the lines of a chat only one of them deleted: this leaves them out again.
export function withoutDeletedChats(rows:MessageCheck[]):MessageCheck[]{
 const gone=deletions(rows);
 return gone.size?rows.filter(r=>r.line===0||r.at>(gone.get(r.message)??-1)):rows;
}
function exchange(r:MessageCheck):Exchange|null{
 try{const x=JSON.parse(r.text) as Exchange;return typeof x?.you==='string'&&typeof x.ai==='string'?{...x,at:r.at}:null;}catch{return null;}
}
// Newest first, each in the order it was said.
export function supportChats(w:Pick<Workspace,'messageChecks'>):KeptChat[]{
 const chats=new Map<string,Exchange[]>();
 for(const r of withoutDeletedChats(w.messageChecks??[])){const id=idOf(r),x=id===null||r.line===0?null:exchange(r);if(x)chats.set(id!,[...chats.get(id!)??[],x]);}
 return [...chats].map(([conversation,list])=>{const exchanges=list.sort((a,b)=>a.at-b.at||(a.you<b.you?-1:1));return{conversation,at:exchanges.at(-1)!.at,exchanges};}).sort((a,b)=>b.at-a.at);
}
// Adds what the workspace lacks of a chat. False, changing nothing, where the chats would pass their limit.
export function addToChat(w:Workspace,conversation:string,exchanges:readonly Exchange[]):boolean{
 const message=PREFIX+conversation,rows=withoutDeletedChats(w.messageChecks??[]),had=new Set(rows.filter(r=>r.message===message).map(r=>`${r.line}\n${r.text}`)),gone=deletions(rows).get(message)??-1;
 const added=exchanges.filter(x=>x.at>gone).map(({at,...said}):MessageCheck=>({message,line:at,text:JSON.stringify(said),who:'owner',at})).filter(r=>!had.has(`${r.line}\n${r.text}`));
 if(!added.length)return true;
 if(size(rows.filter(r=>idOf(r)!==null))+size(added)>CHATS_LIMIT)return false;
 w.messageChecks=[...rows,...added];declareFeatures(w);return true;
}
// Deletes a chat, and gives what Undo puts back.
export function deleteChat(w:Workspace,conversation:string,now:number):MessageCheck[]{
 const message=PREFIX+conversation,mine=(w.messageChecks??[]).filter(r=>r.message===message),lines=mine.filter(r=>r.line!==0);
 if(lines.length)w.messageChecks=[...w.messageChecks!.filter(r=>r.message!==message),{message,line:0,text:DELETED,who:'owner',at:Math.max(now,...mine.map(r=>r.at+1)),on:true}];
 return lines;
}
export function undeleteChat(w:Workspace,lines:readonly MessageCheck[],now:number):void{
 const message=lines[0]?.message,mark=w.messageChecks?.find(r=>r.message===message&&r.line===0);if(!mark)return;
 const since=w.messageChecks!.filter(r=>r.message===message&&r.line!==0&&!lines.some(l=>l.line===r.line&&l.text===r.text));
 w.messageChecks=[...w.messageChecks!.filter(r=>r.message!==message),...lines,...since,{...mark,at:Math.max(now,mark.at+1),on:false}];
}
