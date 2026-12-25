import{trackNativeDeviceAcknowledgment}from'./native-capacity';
import{messageArchived}from'./native-visibility';
import{nativeDraftChanged}from'./native-drafts';
import {timestamp,type Workspace,type Message} from './model';
import {currentRevision,currentText,fingerprint,digest,FIXTURE_MODEL,nativeQuoteContext,type PersonalAck} from './personal-schema';
import type {TimeCore} from './time-core';
export type PersonalCore=TimeCore&{
  pick_personal_lifecycle_task(tasks:number,count:number,deps:number,depCount:number,messages:number,messageCount:number,metadata:number,nowLow:number,nowHigh:number,available:number,modes:number):number;
  personal_visibility(messages:number,count:number,tasks:number,out:number):number;
  pick_personal_task(tasks:number,count:number,deps:number,depCount:number,messages:number,messageCount:number,metadata:number,nowLow:number,nowHigh:number,available:number,modes:number):number;
  personal_ack_allowed(actor:number,recipient:number,kind:number,receiptMatches:number,current:number,withdrawn:number):number;
};
export function personalDraftTaskIDs(w:Workspace,extra:Iterable<string>=[]):Set<string>{
    const changed=new Set((w.drafts??[]).filter(d=>d.text.trim()).map(d=>d.taskId));
    for(const d of w.editDrafts??[]){const m=w.messages?.find(m=>m.id===d.messageId);if(m&&d.text.trim()&&d.text!==currentText(m))changed.add(m.taskId);}
    for(const d of w.nativeAmendmentDrafts??[])if(d.operation==='withdraw'||d.text.trim())changed.add(d.taskId);
    for(const d of w.nativeMessageDrafts??[])if(d.text.trim())changed.add(d.taskId);
    for(const d of w.nativeTaskDrafts??[])if(nativeDraftChanged(w,d.key))changed.add(d.key);
    for(const id of extra)changed.add(id);
    return changed;
}
export function withPersonal<T>(core:PersonalCore,w:Workspace,run:(table:{messages:number;count:number;metadata:number;modes:number;flags:number;ids:string[]})=>T):T{
  const allById=new Map(w.messages?.map(m=>[m.id,m]));
  const messages=(w.messages??[]).filter(m=>m.actorId!==undefined),n=w.tasks.length,count=messages.length,words=count*9+n*3;
  if(words>6_000_000)throw new Error('Personal selection exceeds this device allocation bound.');
  const p=words?core.allocate(words):0;if(words&&!p)throw new Error('Personal selection memory unavailable.');
  try{
    const rows=new Uint32Array(core.memory.buffer,p,words),tasks=new Map(w.tasks.map((t,i)=>[t.id,i])),indices=new Map(messages.map((m,i)=>[m.id,i])),revisions=new Map<string,number>();
    for(const m of w.messages??[]){revisions.set(m.id,revisions.size);for(const r of m.revisions??[])revisions.set(r.id,revisions.size);}
    messages.forEach((m,i)=>{
      const target=m.replyTo===null?undefined:allById.get(m.replyTo),quote=!!target&&nativeQuoteContext(w,m.actorId,m.recipientId,target);
      // Native quote context is independent of the ABI's reciprocal reply edge.
      rows.set([tasks.get(m.taskId)??0xffffffff,m.actorId===w.personal?.humanId?0:1,m.recipientId===w.personal?.humanId?0:1,revisions.get(currentRevision(m))??0xffffffff,m.replyTo===null||quote?0xffffffff:indices.get(m.replyTo)??0xffffffff,m.replyTo===null||quote?0xffffffff:revisions.get(m.replyRevision??(m.author==='imported'?(target?currentRevision(target):''):''))??0xffffffff,Number(messageArchived(w,m)),Number(m.withdrawnAt!==undefined)],i*8);
    });
    const changed=personalDraftTaskIDs(w);
    w.tasks.forEach((t,i)=>rows.set([t.assignedActorId==null?0xffffffff:t.assignedActorId===w.personal?.humanId?0:1,Number(changed.has(t.id))],count*8+i*2));
    rows.fill(0xffffffff,count*8+n*2,count*8+n*3);
    return run({messages:p,count,metadata:p+count*32,modes:p+(count*8+n*2)*4,flags:p+(count*8+n*3)*4,ids:messages.map(m=>m.id)});
  }finally{if(words)core.release(p,words);}
}
export function personalMessageFlags(core:PersonalCore,w:Workspace):Map<string,number>{
  if(!w.personal)return new Map();
  return withPersonal(core,w,t=>{if((core.personal_visibility(t.messages,t.count,w.tasks.length,t.flags)>>>0)!==0)throw new Error('Invalid personal visibility graph.');const flags=new Uint32Array(core.memory.buffer,t.flags,t.count);return new Map(t.ids.map((id,i)=>[id,flags[i]]));});
}
export function enablePersonalFixture(w:Workspace):boolean{
  if(w.personal)return false;w.personal={version:1,humanId:crypto.randomUUID(),fixtureId:crypto.randomUUID()};return true;
}
export function appendFixtureQuestion(w:Workspace,taskId:string,text:string,now=Date.now()):Message{
  if(!w.personal||!w.tasks.some(t=>t.id===taskId)||!text.trim()||!timestamp(now))throw new Error('Enable the local fixture and provide valid question text.');
  const m:Message={id:crypto.randomUUID(),taskId,author:'fixture-agent',model:FIXTURE_MODEL,actorId:w.personal.fixtureId,recipientId:w.personal.humanId,createdAt:now,text,replyTo:null};w.messages=[...(w.messages??[]),m];return m;
}
export function reviseFixtureQuestion(w:Workspace,messageId:string,text:string,expected:string,now=Date.now()):void{
  const m=w.messages?.find(m=>m.id===messageId);if(!w.personal||m?.author!=='fixture-agent'||m.actorId!==w.personal.fixtureId||currentRevision(m)!==expected||!text.trim()||!timestamp(now))throw new Error('The fixture message changed or the proposed revision is invalid.');
  if(text===currentText(m))return;m.revisions=[...(m.revisions??[]),{id:crypto.randomUUID(),author:'fixture-agent',model:FIXTURE_MODEL,createdAt:now,text}];
}
type AckIntent={id:string;kind:PersonalAck['kind'];actorId:string;messageId:string;revisionId:string;fingerprint:string;receiptId?:string};
export function ackIntent(w:Workspace,m:Message,kind:PersonalAck['kind']):AckIntent{
  if(!w.personal||!m.actorId)throw new Error('This message has no personal routing.');
  const actorId=kind==='read'?w.personal.humanId:w.personal.fixtureId,revisionId=currentRevision(m),fp=fingerprint(w,m),receiptId=kind==='incorporated'?w.personalAcks?.find(a=>a.kind==='received'&&a.actorId===actorId&&a.messageId===m.id&&a.revisionId===revisionId&&a.fingerprint===fp)?.id:undefined;
  return {id:'ack:'+digest([kind,actorId,m.id,revisionId,fp,receiptId??null]),kind,actorId,messageId:m.id,revisionId,fingerprint:fp,...(receiptId?{receiptId}:{})};
}
export function recordAcknowledgment(core:PersonalCore,w:Workspace,intent:AckIntent,now=Date.now()):boolean{
  const p=w.personal,m=w.messages?.find(m=>m.id===intent.messageId);
  if(!p||!m||!intent.id||!['read','received','incorporated'].includes(intent.kind))throw new Error('Personal acknowledgment target unavailable.');
  if(intent.kind!=='incorporated'&&intent.receiptId!==undefined)throw new Error('This acknowledgment kind cannot refer to a receipt.');
  const old=w.personalAcks?.find(a=>a.id===intent.id);
  if(old){const {at,...saved}=old;if((['id','kind','actorId','messageId','revisionId','fingerprint','receiptId'] as const).some(k=>saved[k]!==intent[k]))throw new Error('Acknowledgment operation ID was reused for different content.');return false;}
  const receipt=w.personalAcks?.find(a=>a.id===intent.receiptId);
  const matches=receipt?.kind==='received'&&receipt.actorId===intent.actorId&&receipt.messageId===intent.messageId&&receipt.revisionId===intent.revisionId&&receipt.fingerprint===intent.fingerprint;
  const current=currentRevision(m)===intent.revisionId&&fingerprint(w,m)===intent.fingerprint;
  const actor=intent.actorId===p.humanId?0:intent.actorId===p.fixtureId?1:0xffffffff,recipient=m.recipientId===p.humanId?0:m.recipientId===p.fixtureId?1:0xffffffff;
  if(core.personal_ack_allowed(actor,recipient,['read','received','incorporated'].indexOf(intent.kind),Number(matches),Number(current),Number(m.withdrawnAt!==undefined))!==1||!timestamp(now))throw new Error('The exact incoming revision changed, or its prerequisite receipt is missing. Review before acknowledging.');
  const before=w.nativeCapacity?structuredClone(w):null;w.personalAcks=[...(w.personalAcks??[]),{...intent,at:now}];if(before)trackNativeDeviceAcknowledgment(before,w,m.taskId);return true;
}
