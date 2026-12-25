import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import type {Workspace,Message,MessageDraft} from './model';
export const FIXTURE_MODEL='deterministic-local-fixture-v1' as const;
export type PersonalConfig={version:1;humanId:string;fixtureId:string;importedAgentId?:string};
export type Routing={actorId?:string;recipientId?:string;replyRevision?:string};
export function nativeQuoteContext(w:Pick<Workspace,'nativeImport'|'personal'>,actorId:string|undefined,recipientId:string|undefined,target:Pick<Message,'actorId'|'recipientId'>):boolean{
  const p=w.personal;return !!w.nativeImport&&!!p?.importedAgentId&&actorId===target.actorId&&recipientId===target.recipientId&&
    (actorId===p.humanId&&recipientId===p.importedAgentId||actorId===p.importedAgentId&&recipientId===p.humanId);
}
export type PersonalAck={id:string;kind:'read'|'received'|'incorporated';actorId:string;messageId:string;revisionId:string;fingerprint:string;at:number;receiptId?:string};
const id=(s:unknown):s is string=>typeof s==='string'&&s.length>0;
export const digest=(value:unknown):string=>bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(value))));
export const currentRevision=(m:Message):string=>m.revisions?.at(-1)?.id??m.id;
export const currentText=(m:Message):string=>m.revisions?.at(-1)?.text??m.text;
export function envelope(w:Workspace,m:Message,revisionId=currentRevision(m)):unknown {
  const r=revisionId===m.id?m:m.revisions?.find(r=>r.id===revisionId);
  if(!r)throw new Error('That exact message revision is unavailable.');
  return ['taskandeye-personal-v1',w.id,m.taskId,m.id,revisionId,m.actorId,m.recipientId,r.author==='imported'?r.sourceAttribution:r.author,r.model,r.text,m.replyTo,m.replyRevision??null];
}
export const fingerprint=(w:Workspace,m:Message,revisionId=currentRevision(m)):string=>digest(envelope(w,m,revisionId));
export function validatePersonal(w:Workspace):void {
  const p=w.personal,messages=new Map((w.messages??[]).map(m=>[m.id,m]));
  const fail=():never=>{throw new Error('Invalid personal actor, routing, revision or acknowledgment. Nothing was replaced.');};
  if(p!==undefined&&(p?.version!==1||!id(p.humanId)||!id(p.fixtureId)||p.humanId===p.fixtureId||(p.importedAgentId!==undefined&&(!id(p.importedAgentId)||[p.humanId,p.fixtureId].includes(p.importedAgentId)))))fail();
  const routed=(m:Message|MessageDraft):void=>{
    if(m.actorId===undefined&&m.recipientId===undefined&&m.replyRevision===undefined)return;
    if(!p||!id(m.actorId)||!id(m.recipientId)||m.actorId===m.recipientId||![p.humanId,p.fixtureId,p.importedAgentId].includes(m.actorId)||![p.humanId,p.fixtureId,p.importedAgentId].includes(m.recipientId))fail();
    if(m.replyTo!==null){const target=messages.get(m.replyTo);if(!target)return fail();if((target.actorId!==m.recipientId||target.recipientId!==m.actorId)&&!nativeQuoteContext(w,m.actorId,m.recipientId,target))fail();if(!('author' in m&&m.author==='imported'&&m.replyRevision===undefined)&&(!id(m.replyRevision)||!(m.replyRevision===target.id||target.revisions?.some(r=>r.id===m.replyRevision))))fail();}
    else if(m.replyRevision!==undefined)fail();
  };
  for(const t of w.tasks)if(t.assignedActorId!==undefined&&t.assignedActorId!==null&&(!p||![p.humanId,p.fixtureId,p.importedAgentId].includes(t.assignedActorId)))fail();
  for(const m of w.messages??[]){
    routed(m);
    if(m.author==='imported'){const a=m.sourceAttribution;if(!a)return fail();if(!w.nativeImport||a.sourceSHA256!==w.nativeImport.sourceSHA256||!['local','astra'].includes(a.actor)||!id(a.recordAuthor)||!id(a.operationId)||!Number.isSafeInteger(a.generation)||a.generation<0||m.actorId!==(a.actor==='local'?p?.humanId:p?.importedAgentId))fail();for(const r of m.revisions??[])if(r.author==='imported'&&(!r.sourceAttribution||r.sourceAttribution.sourceSHA256!==a.sourceSHA256||r.sourceAttribution.actor!==a.actor||!id(r.sourceAttribution.operationId)))fail();}
    if(m.author==='fixture-agent'&&(!p||m.actorId!==p.fixtureId||m.recipientId!==p.humanId||m.model!==FIXTURE_MODEL))fail();
    if(m.author==='local'&&m.actorId!==undefined&&m.actorId!==p?.humanId)fail();
  }
  for(const d of w.drafts??[]){routed(d);if(d.actorId!==undefined&&d.actorId!==p?.humanId)fail();}
  for(const d of w.editDrafts??[])if(!(messages.get(d.messageId)?.author==='local'||messages.get(d.messageId)?.author==='imported'&&messages.get(d.messageId)?.sourceAttribution?.actor==='local'&&messages.get(d.messageId)?.actorId===p?.humanId))fail();
  if(w.personalAcks!==undefined&&!Array.isArray(w.personalAcks))fail();
  const seen=new Map<string,PersonalAck>(),content=new Set<string>();
  for(const m of w.messages??[]){content.add(m.id);for(const r of m.revisions??[])content.add(r.id);}for(const d of w.drafts??[])content.add(d.id);
  for(const a of w.personalAcks??[]){
    if(!p||!a||![a.id,a.actorId,a.messageId,a.revisionId,a.fingerprint].every(id)||content.has(a.id)||seen.has(a.id)||!Number.isSafeInteger(a.at)||a.at<0||a.at>253402300799999||!['read','received','incorporated'].includes(a.kind))fail();
    const m=messages.get(a.messageId);if(!m||m.actorId===undefined||a.actorId!==m.recipientId||a.fingerprint!==fingerprint(w,m,a.revisionId))fail();
    if(a.kind==='read'&&a.actorId!==p!.humanId)fail();
    if(a.kind!=='read'&&a.actorId!==p!.fixtureId)fail();
    if(a.kind==='incorporated'){const receipt=seen.get(a.receiptId??'');if(!receipt||receipt.kind!=='received'||receipt.actorId!==a.actorId||receipt.messageId!==a.messageId||receipt.revisionId!==a.revisionId||receipt.fingerprint!==a.fingerprint)fail();}
    else if(a.receiptId!==undefined)fail();
    seen.set(a.id,a);
  }
}
