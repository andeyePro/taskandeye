import{declareFeatures,timestamp,type Workspace}from'./model';
export type NoReply={message:string;agent:string;at:number;reason:string};
export const NO_REPLY_REASON_MAX=200;
export function validateNoReplies(w:Pick<Workspace,'noReplyReceipts'>):void{
 const list:unknown=w.noReplyReceipts,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid no-reply receipts. Nothing has been replaced.');
 for(const r of list){
  if(!r||typeof r!=='object'||Object.keys(r).sort().join()!=='agent,at,message,reason'||typeof r.message!=='string'||!r.message||typeof r.agent!=='string'||!r.agent||!timestamp(r.at)||typeof r.reason!=='string'||!r.reason.trim()||r.reason.includes('\n')||[...r.reason].length>NO_REPLY_REASON_MAX||seen.has(`${r.message}\n${r.agent}`))throw new Error('Invalid no-reply receipt. Nothing has been replaced.');
  seen.add(`${r.message}\n${r.agent}`);
 }
}
export const editedAt=(w:Pick<Workspace,'messages'>,message:string):number=>w.messages?.find(m=>m.id===message)?.revisions?.at(-1)?.createdAt??-Infinity;
// False, changing nothing, when this agent has a receipt for the message as it is now already.
export function recordNoReply(w:Workspace,c:NoReply):boolean{
 const same=(r:NoReply)=>r.message===c.message&&r.agent===c.agent,edited=editedAt(w,c.message);
 if(w.noReplyReceipts?.some(r=>same(r)&&(r.at>=edited||r.at>=c.at)))return false;
 w.noReplyReceipts=[...(w.noReplyReceipts??[]).filter(r=>!same(r)),{message:c.message,agent:c.agent,at:c.at,reason:c.reason}];
 declareFeatures(w);return true;
}
