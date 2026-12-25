import{applyNativeCapacity}from'./native-capacity';
import{validateNativeMessageText,validateNativeMessageWrite,nativeMessageTextEqual}from'./native-message-write';
import{messageArchived,nativeConversationText,setNativeTextArchived}from'./native-visibility';
import{nativeHumanMessage,nativeAmendmentHead,amendNativeMessage}from'./native-amendments';
import {currentRevision,currentText,nativeQuoteContext,type Routing} from './personal-schema';
import { declareFeatures, timestamp, type Workspace, type Message, type MessageDraft, type MessageRecipient } from './model';
import { AGENT_PERSONAS, ASSISTANT, recipientOf } from './agent-exchange';
import type { ThreadMark } from './thread-done';
import { mergedInto } from './merged-into';
import { isDeny } from './message-intent';
import { asDiary, canBeDiary, isDiary } from './diary';
import { MAX_DRAFT_BYTES, checkGrowth, checkSendLength } from './message-length';
import { MAX_MESSAGE_IMAGES, validateMessageImages, type MessageImage } from './message-images';
export function draftFor(w: Workspace, taskId: string): MessageDraft | undefined { return w.drafts?.find(d=>d.taskId===taskId); }
function checkContext(w: Workspace, taskId: string, replyTo: string | null): void {
  if (!w.tasks.some(t=>t.id===taskId)) throw new Error('This task is unavailable. Your draft is kept.');
  if (replyTo!==null && !w.messages?.some(m=>m.id===replyTo && (m.taskId===taskId||m.movedFrom?.taskId===taskId))) throw new Error('The original reply context is unavailable. Your draft is kept.');
}
export function setMessageDraft(w: Workspace, taskId: string, text: string, replyTo: string | null, expectedTarget?:{revision:string;text:string}, images:MessageImage[]|null=draftFor(w,taskId)?.images??null): void {
  checkContext(w,taskId,replyTo);
  checkGrowth(text,draftFor(w,taskId)?.text??'',MAX_DRAFT_BYTES,'draft');
  const existing = draftFor(w,taskId), others = (w.drafts ?? []).filter(d=>d.taskId!==taskId);
  let routing:Routing=existing?{...(existing.actorId?{actorId:existing.actorId,recipientId:existing.recipientId}:{}),...(existing.replyRevision?{replyRevision:existing.replyRevision}:{})}:{};
  const target=replyTo===null?null:w.messages?.find(m=>m.id===replyTo);
  const ownQuote=!!target&&nativeQuoteContext(w,w.personal?.humanId,w.personal?.importedAgentId,target);
  if(expectedTarget&&(!target||currentRevision(target)!==expectedTarget.revision||currentText(target)!==expectedTarget.text))throw new Error('The displayed reply target changed. Review it and choose Reply again.');
  if(target?.actorId!==undefined&&target.recipientId!==w.personal?.humanId&&!ownQuote)throw new Error('This routed message is not addressed to you.');
  if(target&&target.actorId===undefined)routing={};
  if(w.personal&&((!existing&&!target)||target?.actorId!==undefined)) {routing={actorId:w.personal.humanId,recipientId:ownQuote?w.personal.importedAgentId!:target?.actorId??w.personal.importedAgentId??w.personal.fixtureId,...(target?{replyRevision:expectedTarget?.revision??(existing?.replyTo===replyTo?existing.replyRevision:undefined)??currentRevision(target)}:{})};}
  if(replyTo===null)delete routing.replyRevision;
  w.drafts = !text && replyTo===null && !images ? others : [...others,{id:existing?.id ?? crypto.randomUUID(),taskId,text,...(images?{images}:{}),replyTo,...routing,...(existing?.to&&replyTo===null?{to:existing.to}:{})}];
}
// Whether what is being written is for the diary: kept with the draft, so another device shows it so, and never offers it to an agent.
export function setDraftDiary(w: Workspace, taskId: string, on: boolean): boolean {
  const d=draftFor(w,taskId);if(!d||(d.to!==undefined)===on)return false;
  if(on){d.to='diary';d.replyTo=null;delete d.replyRevision;}else delete d.to;
  declareFeatures(w);return true;
}
// Attached images live on the task's draft until it is saved; an empty list removes the field.
export function setDraftImages(w: Workspace, taskId: string, images: MessageImage[]): void {
  if(w.nativeLive)throw new Error('Images cannot be attached while the Mac app owns this workspace. Your draft is kept.');
  if(images.length>MAX_MESSAGE_IMAGES)throw new Error(`A message can carry up to ${MAX_MESSAGE_IMAGES} images. Your draft is kept.`);
  const unique=[...new Map(images.map(i=>[i.sha256,i])).values()];
  if(unique.length)validateMessageImages(unique);
  const existing=draftFor(w,taskId);
  setMessageDraft(w,taskId,existing?.text??'',existing?.replyTo??null,undefined,unique.length?unique:null);
}
export function submitMessageDraft(w: Workspace, taskId: string, now = Date.now(), to?: MessageRecipient, live = false, noReply = false, blocking?: boolean): Message {
  const draft = draftFor(w,taskId);
  if (!draft || (!w.nativeImport&&!draft.text.trim()&&!draft.images)) throw new Error('Write a message before saving. Your draft is kept.');
  checkContext(w,taskId,draft.replyTo);
  // New sends only: messages already saved are never held to the limit, so they stay loadable.
  checkSendLength(draft.text);
  if(w.nativeImport){validateNativeMessageText(draft.text);validateNativeMessageWrite(draft.text);}
  if (!timestamp(now)) throw new Error('The message timestamp is outside the supported range. Your draft is kept.');
  if (w.messages?.some(m=>m.id===draft.id)) throw new Error('This message identity is already saved. Your draft is kept.');
  if(draft.replyRevision!==undefined&&w.messages?.find(m=>m.id===draft.replyTo)&&currentRevision(w.messages.find(m=>m.id===draft.replyTo)!)!==draft.replyRevision)throw new Error('The reply target changed. Review its current revision and choose Reply again; your draft is retained.');
  const message: Message = {...(draft.actorId?{actorId:draft.actorId,recipientId:draft.recipientId}:{}),...(draft.replyRevision?{replyRevision:draft.replyRevision}:{}),id:draft.id,taskId,author:'local',model:null,createdAt:now,text:draft.text,...(draft.images?{images:draft.images}:{}),replyTo:draft.replyTo,...(to?{to}:{}),...(live?{live:true as const}:{}),...(noReply?{needsReply:false as const}:{}),...(blocking!==undefined?{blocking}:{})};
  // A diary entry answers nothing and waits for nobody.
  if(isDiary(message)){message.replyTo=null;delete message.replyRevision;asDiary(message);}
  const candidate={...w,messages:[...(w.messages??[]),message],drafts:(w.drafts??[]).filter(d=>d.id!==draft.id)};
  applyNativeCapacity(w,candidate,taskId);Object.assign(w,candidate);
  if(to||live||noReply)declareFeatures(w);
  return message;
}

// Reversible visibility for local-human messages; original content is retained.
// Saves `text` as a message of its own beside the draft on that task, which stays as it is, photos and all.
export function submitBesideDraft(w: Workspace, taskId: string, text: string): Message {
  const draft=draftFor(w,taskId);
  w.drafts=(w.drafts??[]).filter(d=>d!==draft);
  setMessageDraft(w,taskId,text,null,undefined,null);
  const sent=submitMessageDraft(w,taskId);
  if(draft)w.drafts=[...w.drafts,draft];
  return sent;
}
type MessageVisibilityVersion={revision:string;text:string;withdrawnAt:number|undefined;amendmentHead?:string|null};
export function setMessageWithdrawn(w: Workspace, taskId: string, messageId: string, withdrawn: boolean, now=Date.now(), expected?:MessageVisibilityVersion): boolean {
  const message=w.messages?.find(m=>m.id===messageId && m.taskId===taskId);
  if(!message) throw new Error('This message is unavailable. Nothing was changed.');
  if(message.author!=='local'&&!nativeHumanMessage(w,message))throw new Error('Only its author can withdraw this fixture message.');
  if(expected && (messageRevision(message)!==expected.revision || messageText(message)!==expected.text || message.withdrawnAt!==expected.withdrawnAt))throw new Error('This message changed. Review its current version before withdrawing or restoring it.');
  if(nativeHumanMessage(w,message)&&(!expected||expected.amendmentHead!==nativeAmendmentHead(w,message.id)))throw new Error('Local amendment history changed. Review again; nothing was withdrawn or restored.');
  if(!withdrawn&&messageDeleted(message))throw new Error('A deleted message cannot be restored.');
  if((message.withdrawnAt!==undefined)===withdrawn) return false;
  if(nativeHumanMessage(w,message)){amendNativeMessage(w,message.id,withdrawn?'withdraw':'restore',now,expected!.amendmentHead!);return true;}
  if(w.nativeImport){const candidate=structuredClone(w),target=candidate.messages!.find(m=>m.id===messageId)!;if(withdrawn){if(!timestamp(now))throw new Error('Invalid withdrawal timestamp.');target.withdrawnAt=now;}else delete target.withdrawnAt;applyNativeCapacity(w,candidate,taskId);Object.assign(w,candidate);return true;}
  if(withdrawn) {
    if(!timestamp(now)) throw new Error('The withdrawal timestamp is outside the supported range. Nothing was changed.');
    message.withdrawnAt=now;
  } else delete message.withdrawnAt;
  return true;
}
const DELETED_TEXT='Deleted message';
export const messageDeleted=(m:Message):boolean=>m.withdrawnAt!==undefined&&m.text===DELETED_TEXT&&!m.revisions?.length&&!m.images;
export function deleteMessage(w: Workspace, taskId: string, messageId: string, now=Date.now(), expected?:MessageVisibilityVersion): void {
  const message=w.messages?.find(m=>m.id===messageId && m.taskId===taskId);
  if(!message) throw new Error('This message is unavailable. Nothing was changed.');
  if(message.author!=='local'||w.nativeImport) throw new Error('Only the person who wrote a message can delete it here.');
  if(expected && (messageRevision(message)!==expected.revision || messageText(message)!==expected.text || message.withdrawnAt!==expected.withdrawnAt))throw new Error('This message changed. Review its current version before deleting it.');
  if(!timestamp(now)) throw new Error('The deletion timestamp is outside the supported range. Nothing was changed.');
  Object.assign(message,{text:DELETED_TEXT,withdrawnAt:message.withdrawnAt??now});
  delete message.images;delete message.revisions;delete message.archivedRevision;
  discardMessageEdit(w,taskId,messageId);
}
export function messagePreview(message: Message, limit=240): string {
  const images=message.images?.length;
  return messageDeleted(message) ? 'Deleted message.' : message.withdrawnAt!==undefined ? 'Message withdrawn.' : (messageText(message)||(images?(images===1?'1 image':`${images} images`):'')).slice(0,limit);
}
export const messageText = currentText, messageRevision = currentRevision;
// A reply that quotes words chosen from its target starts with them as a Markdown quote and a blank line. It is
// plain text, so an agent reads the quote too; the beta shows it as the reply's context line.
export function quoteReply(quote:string,text:string):string {
  const chosen=quote.trim();
  return chosen?chosen.split(/\r?\n/).map(line=>'> '+line).join('\n')+'\n\n'+text:text;
}
const plainWords=(text:string):string=>text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
export function replyQuote(text:string,sources?:readonly string[]):{quote:string;body:string}|null {
  const lines=text.split('\n'),end=lines.findIndex(line=>!line.startsWith('>'));
  if(end<1||lines[end]!=='')return null;
  const quote=lines.slice(0,end).map(line=>line.replace(/^> ?/,'')).join('\n');
  if(sources&&!sources.some(source=>plainWords(source).includes(plainWords(quote))))return null;
  return {quote,body:lines.slice(end+1).join('\n')};
}
// The saved texts of a message, current and retained revisions: what a quote of it may be taken from.
export const quoteSources=(w:Workspace,id:string|null):string[]=>{const m=id===null?undefined:w.messages?.find(x=>x.id===id);return m?[messageText(m),m.text,...(m.revisions??[]).map(r=>r.text)]:[];};
// The beta shows a reply's own words in its body, its quote being its context line.
export const replyBody=(m:Message,sources?:readonly string[]):string=>m.replyTo&&m.withdrawnAt===undefined?replyQuote(messageText(m),sources)?.body??messageText(m):messageText(m);
export const isMessageArchived = (m: Message,w?:Workspace): boolean => w?messageArchived(w,m):m.archivedRevision===messageRevision(m);
function savedMessage(w: Workspace, taskId: string, messageId: string): Message {
  const m=w.messages?.find(m=>m.id===messageId && m.taskId===taskId);
  if(!m) throw new Error('This message is unavailable. Your edit draft is kept.');
  return m;
}
export const editDraftFor = (w: Workspace, messageId: string) => w.editDrafts?.find(d=>d.messageId===messageId);
export function beginMessageEdit(w: Workspace, taskId: string, messageId: string): boolean {
  const m=savedMessage(w,taskId,messageId);
  if(m.author!=='local'&&!nativeHumanMessage(w,m))throw new Error('This fixture message must be revised by its fixture adapter.');
  if(m.withdrawnAt!==undefined) throw new Error('Restore this message before editing it.');
  if(editDraftFor(w,messageId)) return false;
  w.editDrafts=[...(w.editDrafts??[]),{messageId,expectedRevision:messageRevision(m),expectedText:messageText(m),text:messageText(m),...(nativeHumanMessage(w,m)?{expectedAmendmentHead:nativeAmendmentHead(w,m.id)}:{})}];
  return true;
}
export function updateMessageEdit(w: Workspace, taskId: string, messageId: string, text: string): void {
  const m=savedMessage(w,taskId,messageId);
  if(m.author!=='local'&&!nativeHumanMessage(w,m))throw new Error('This fixture message must be revised by its fixture adapter.');
  let draft=editDraftFor(w,messageId);
  checkGrowth(text,draft?.text??messageText(m),MAX_DRAFT_BYTES,'edit');
  if(!draft) { draft={messageId,expectedRevision:messageRevision(m),expectedText:messageText(m),text,...(nativeHumanMessage(w,m)?{expectedAmendmentHead:nativeAmendmentHead(w,m.id)}:{})};w.editDrafts=[...(w.editDrafts??[]),draft]; }
  draft.text=text;
}
export function discardMessageEdit(w: Workspace, taskId: string, messageId: string): void {
  savedMessage(w,taskId,messageId);
  w.editDrafts=(w.editDrafts??[]).filter(d=>d.messageId!==messageId);
}
export function rebaseMessageEdit(w: Workspace, taskId: string, messageId: string, expectedCurrent: string, expectedText: string,expectedAmendmentHead?:string|null): void {
  const m=savedMessage(w,taskId,messageId),draft=editDraftFor(w,messageId);
  if(nativeHumanMessage(w,m)&&expectedAmendmentHead!==nativeAmendmentHead(w,m.id))throw new Error('Local amendment history changed again. Review before rebasing.');
  if(!draft || messageRevision(m)!==expectedCurrent || messageText(m)!==expectedText) throw new Error('The saved version changed again. Compare before using your draft.');
  draft.expectedRevision=expectedCurrent;
  draft.expectedText=expectedText;
  if(nativeHumanMessage(w,m))draft.expectedAmendmentHead=nativeAmendmentHead(w,m.id);
}
export function submitMessageEdit(w: Workspace, taskId: string, messageId: string, now=Date.now()): boolean {
  const m=savedMessage(w,taskId,messageId),draft=editDraftFor(w,messageId);
  if(m.author!=='local'&&!nativeHumanMessage(w,m))throw new Error('This fixture message must be revised by its fixture adapter.');
  if(m.withdrawnAt!==undefined) throw new Error('Restore this message before editing it. Your draft is kept.');
  if(!draft || (!w.nativeImport&&!draft.text.trim())) throw new Error('Write some text before saving. Your edit draft is kept.');
  if(draft.text!==messageText(m))checkSendLength(draft.text);
  if(w.nativeImport)validateNativeMessageText(draft.text);
  if(nativeHumanMessage(w,m)&&draft.expectedAmendmentHead!==nativeAmendmentHead(w,m.id))throw new Error('Local amendment history changed. Compare it with your edit draft before saving.');
  if(draft.expectedRevision!==messageRevision(m) || draft.expectedText!==messageText(m)) throw new Error('The saved version changed. Compare it with your edit draft before saving.');
  if(!timestamp(now)) throw new Error('The edit timestamp is outside the supported range. Your draft is kept.');
  const changed=w.nativeImport?!nativeMessageTextEqual(draft.text,messageText(m)):draft.text!==messageText(m);
  if(changed&&w.nativeImport)validateNativeMessageWrite(draft.text);
  if(changed&&nativeHumanMessage(w,m))amendNativeMessage(w,m.id,'edit',now,draft.expectedAmendmentHead!,draft.text);
  else if(changed&&w.nativeImport){const candidate=structuredClone(w),target=candidate.messages!.find(item=>item.id===messageId)!;target.revisions=[...(target.revisions??[]),{id:crypto.randomUUID(),author:'local',model:null,createdAt:now,text:draft.text}];applyNativeCapacity(w,candidate,taskId);Object.assign(w,candidate);}
  else if(changed) m.revisions=[...(m.revisions??[]),{id:crypto.randomUUID(),author:'local',model:null,createdAt:now,text:draft.text}];
  if(changed&&m.needsReply===false&&isDeny(draft.expectedText)&&!isDeny(draft.text))delete m.needsReply;
  discardMessageEdit(w,taskId,messageId);
  return changed;
}
export function setMessageArchived(w: Workspace, taskId: string, messageId: string, archived: boolean, expected?: {revision:string;text:string;visibilityText?:string}): boolean {
  const m=savedMessage(w,taskId,messageId);
  if(w.nativeConversationVisibility)return setNativeTextArchived(w.nativeConversationVisibility,m.taskId,m.id,expected?.visibilityText??nativeConversationText(m),archived);
  if(expected && (messageRevision(m)!==expected.revision || messageText(m)!==expected.text)) throw new Error('This message changed before archiving. Review its current revision first.');
  if(isMessageArchived(m)===archived && (archived || m.archivedRevision===undefined)) return false;
  if(archived) m.archivedRevision=messageRevision(m); else delete m.archivedRevision;
  return true;
}
export function setThreadDone(w: Workspace, taskId: string, rootId: string, done: boolean, now=Date.now()): boolean {
  const root=w.messages?.find(m=>m.id===rootId&&m.taskId===taskId);
  // A message starts a conversation when it answers nothing on its task: nothing, or, moved, a message on another task.
  if(!root||root.replyTo!==null&&w.messages?.find(m=>m.id===root.replyTo)?.taskId===taskId) throw new Error('This conversation is unavailable. Nothing was changed.');
  const others=(w.threadsDone??[]).filter(d=>d.rootId!==rootId);
  if(!done&&others.length===(w.threadsDone?.length??0)) return false;
  if(done&&!timestamp(now)) throw new Error('The timestamp is outside the supported range. Nothing was changed.');
  w.threadsDone=done?[...others,{taskId,rootId,at:now,author:'local'}]:others;declareFeatures(w);
  return true;
}
export function setMessageRecipient(w: Workspace, taskId: string, messageId: string, to: MessageRecipient): boolean {
  const message=w.messages?.find(m=>m.id===messageId && m.taskId===taskId);
  if(!message) throw new Error('This message is unavailable. Nothing was changed.');
  if(message.author!=='local'||(message.actorId!==undefined&&message.actorId!==w.personal?.humanId)) throw new Error('Only the person who wrote a message can change who it is for.');
  if(message.to===to) return false;
  if(to==='diary'){
    if(!canBeDiary(w,message)) throw new Error('Only a message to yourself with no replies can go in your diary. Nothing was changed.');
    asDiary(message);w.threadsDone=w.threadsDone?.filter(d=>d.rootId!==messageId);if(!w.threadsDone)delete w.threadsDone;
    declareFeatures(w);return true;
  }
  delete message.wroteOn;
  if(message.to==='owner'||message.to===ASSISTANT)delete message.needsReply;
  // No agent owes the Assistant's messages a reply.
  if(to===ASSISTANT)message.needsReply=false;
  message.to=to;declareFeatures(w);
  return true;
}
export function setMessageBlocking(w: Workspace, messageId: string, blocking: boolean): boolean {
  const m=w.messages?.find(m=>m.id===messageId);
  if(!m||m.author!=='local'||m.blocking===blocking) return false;
  m.blocking=blocking;return true;
}
export const workedWithClaude=(w:Workspace):boolean=>w.tasks.some(t=>t.originSource==='agent:claude'||t.tags?.includes('agent:claude'))||(w.messages??[]).some(m=>m.author==='agent:claude'&&!m.assistant||m.to!==ASSISTANT&&recipientOf(m.to)?.persona==='claude');
const RECIPIENTS_SAVED=Date.UTC(2026,10,9,11,12,38);
export function withLegacyRecipients(w: Workspace, to: MessageRecipient): Workspace | null {
  const own=(m:Message)=>m.to===undefined&&m.createdAt<RECIPIENTS_SAVED&&m.author==='local'&&(m.actorId===undefined||m.actorId===w.personal?.humanId);
  if(!w.messages?.some(own))return null;
  const next:Workspace={...w,messages:w.messages.map(m=>own(m)?{...m,to}:m)};
  declareFeatures(next);
  return next;
}
// The older-messages change runs once per workspace on this device. The marker is versioned: `-2` runs it again for
// messages saved since the first run without a recipient (the composer did not save the To it showed). Nothing runs
// until Claude is involved, and a marked workspace is left alone. `mark` is called once the change is saved.
export const legacyRecipientsKey=(scope:string,workspace:string)=>`taskandeye.legacy-recipients-2.${scope}.${workspace}`;
export function legacyRecipientsRun(w: Workspace, scope: string, claude: boolean, store: Pick<Storage,'getItem'|'setItem'>): {next: Workspace | null; mark: () => void} | null {
  const key=legacyRecipientsKey(scope,w.id);
  try{if(store.getItem(key))return null;}catch{}
  if(!claude)return null;
  return {next:withLegacyRecipients(w,'agent:claude'),mark:()=>{try{store.setItem(key,'1');}catch{/* Running again changes nothing. */}}};
}
export type AgentPost={id:string;taskId:string;replyTo:string|null;text:string;author:string;model:string|null;createdAt:number;to?:MessageRecipient;live?:true;needsReply?:false;answers?:string[];needsYou?:boolean};
export function withAgentPosts(w: Workspace, posts: readonly AgentPost[], owner: string, marks: readonly ThreadMark[] = []): Workspace | null {
  const tasks=new Set(w.tasks.map(t=>t.id)),saved=new Map((w.messages??[]).map(m=>[m.id,m])),added:Message[]=[];
  // One written on a task since merged into another goes to that one.
  const homes=new Map([...new Set(posts.map(p=>p.taskId))].map(id=>[id,mergedInto(w,id)]));
  const revisionIds=new Set((w.messages??[]).flatMap(m=>(m.revisions??[]).map(r=>r.id)));
  let left=[...posts].sort((a,b)=>a.createdAt-b.createdAt),before=-1;
  while(left.length!==before){
    before=left.length;
    left=left.filter(p=>{
      const persona=Object.keys(AGENT_PERSONAS).find(k=>AGENT_PERSONAS[k]===p.author);
      if(saved.has(p.id)||revisionIds.has(p.id)||!tasks.has(homes.get(p.taskId)!)||p.author!==owner&&(!persona||!p.model))return false;
      const above=p.replyTo===null?undefined:saved.get(p.replyTo),taskId=above?.taskId??homes.get(p.taskId)!;
      if(p.replyTo!==null&&!above)return true;
      const m:Message={id:p.id,taskId,author:p.author===owner?'local':`agent:${persona}`,model:p.author===owner?null:p.model,createdAt:p.createdAt,text:p.text,replyTo:p.replyTo,...(p.to?{to:p.to}:{}),...(p.live&&p.author===owner?{live:true as const}:{}),...(p.needsReply===false&&p.author===owner?{needsReply:false as const}:{}),...(p.answers&&p.author!==owner?{answers:[...p.answers]}:{}),...(p.needsYou!==undefined&&p.author!==owner?{needsYou:p.needsYou}:{})};
      saved.set(m.id,m);added.push(m);return false;
    });
  }
  const latest=new Map<string,number>(),current=new Map((w.threadsDone??[]).map(d=>[d.rootId,d.at]));
  for(const d of marks)if(d.at>(latest.get(d.rootId)??-1))latest.set(d.rootId,d.at);
  // A root moved to another task keeps following the connection's mark there.
  const held=[...new Set(posts.filter(p=>p.replyTo===null&&saved.get(p.id)?.replyTo===null&&(saved.get(p.id)!.taskId===homes.get(p.taskId)||saved.get(p.id)!.movedFrom!==undefined)).map(p=>p.id))];
  const marked=held.some(id=>current.get(id)!==latest.get(id));
  if(!added.length&&!marked)return null;
  const next:Workspace={...w,messages:[...(w.messages??[]),...added]};
  if(marked)next.threadsDone=[...(w.threadsDone??[]).filter(d=>!held.includes(d.rootId)),...held.filter(id=>latest.has(id)).map(id=>({taskId:saved.get(id)!.taskId,rootId:id,at:latest.get(id)!,author:'local' as const}))];
  declareFeatures(next);
  return next;
}
