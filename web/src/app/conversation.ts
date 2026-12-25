import{nativeBatchComposer,nativeBatchComposerForced,bindNativeBatch,performNativeBatch}from'./native-batch';
import{inNativeMode,nativeNodeHead,renderNativeResult,submitNativeCommand}from'./native-owner';
import{bindTextareaField,showStoredText,textareaFieldText}from'../textarea-fields';
import{applePlatform,isPrimaryShortcut,isPlainEnter,coarsePointer,sendNextShortcut}from'../keyboard-shortcuts';
import{accountInfo,conflictWaiting}from'./sync-account';
import{breaksIn,focusOn,setBreakIn}from'./focus';
import{type Reply,allConnectionReplies,connectionReplies,connectionThreadMarks,liveOn,ownReply,postTask,repliesRead,setLive}from'./browser-agent-connection';
import{AGENT_GLYPH,announceWorking,drawnIn,ownerPost,participantAvatar,heldBy,askStatusNow,setStatusAsker,workingRow,workingSign}from'./agent-exchange';
import{recordStatusAsk}from'../status-asks';
import{hostedFailing}from'./hosted-chip';
import{answeredIn,awaitingIds,noReplyReceipt}from'./awaiting';
import{finishedChoice}from'./finished';
import{noReplyNeeded}from'../message-lifecycle';
import{CHOICE_NAMES,choiceNow,saidBy,type ReplyChoice,type Said as Wanted}from'../reply-choice';
import{bindReplyChoice,denyButton,refreshChoice,refreshDeny,replyChoice}from'./reply-choice';
import{canBeDiary,diaryTask,isDiary}from'../diary';
import{DIARY_GLYPH}from'./diary-mark';
import{PI,assignable,connectAgent}from'./task-properties';
import{type Shown,agentName,agentShown,connectedGrants,contactFor,grantName,healthText,ownerShown,personaShown}from'./agent-connections';
import{AGENT_PERSONAS,ASSISTANT,agentOf,connectionFor,defaultRecipient,personaName,recipientChoices,recipientOf,savedRecipient,usualRecipient}from'../agent-exchange';
import{addConversationBatchTarget,batchComposer,batchComposerSelected,bindBatchComposer,composerPicker,conversationComposerMode,showTaskComposer}from'./batch-reply';
import{trackNativeTaskSave}from'../native-capacity';
import{messageTimestamps}from'../message-details';
import{type Mark,type Placed,type Side,dayLabel,dayStarts,deliveryMark,namesShown,runStarts,sendFailed,statusPost,taken}from'../message-runs';
import{nativeConversationText}from'../native-visibility';
import{nativeReplyClosedIDs}from'../native-conversation-visibility';
import{error,message,on,reenable,listen}from'./dom';
import{nativeAmendmentPanel,nativeMessagePanel}from'./native';
import{activeEdit,activeHistory,backgroundRender,commit,conversationPage,conversationTask,core,draftBuffers,editKey,historyPage,local,messageKey,render,saveFailure,saveQueue,selectTask,selected,setActiveEdit,setActiveHistory,setConversationPage,setConversationTask,setDraftSave,setHistoryPage,setShowArchived,showArchived,viewCommit,workspaceView}from'./state';
import{moveOnFrom,refreshArchiveAvailability}from'./task-panel';
import{beginMessageEdit,deleteMessage,discardMessageEdit,draftFor,editDraftFor,isMessageArchived,messageDeleted,messagePreview,messageRevision,messageText,quoteReply,quoteSources,rebaseMessageEdit,replyQuote,setDraftDiary,setMessageArchived,setMessageBlocking,setMessageDraft,setMessageRecipient,setMessageWithdrawn,setThreadDone,submitMessageDraft,submitMessageEdit,updateMessageEdit,withAgentPosts,workedWithClaude,type AgentPost}from'../conversation';
import{repliesByMessage}from'../message-replies';
import{openWithin}from'./task-history';
import{doneThreads,threadRoots,toggleRange,toggleUnit}from'../thread-done';
import{DraftCoalescer,DraftDelay}from'../draft-queue';
import{SELF,participant}from'../participants';
import{orderGlyph}from'./bar-glyphs';
import{NEXT_GLYPH,markPostNext}from'./next-corner';
import{IMAGE_ACCEPT,attachStatus,attaching,bindConversationImages,attachStamp,endAttach,holdForAttach,draftImages,messageImages}from'./conversation-images';
import{declareFeatures,type Message,type MessageRecipient,type Workspace}from'../model';
import{mergedInto,merges}from'../merged-into';
import{type MoveValues,type MovedFrom,moveMessages,undoMove,unmovable,wholeConversations}from'../message-moves';
import{searchFold,searchNeedle}from'../search-occurrences';
import{nativeAmendmentHead,nativeAmendmentHistory,nativeHumanMessage}from'../native-amendments';
import{readTaskLink,shortTaskLink,taskLink}from'../navigation';
import{titleNamesTask}from'../window-title';
import{ackIntent,appendFixtureQuestion,enablePersonalFixture,personalMessageFlags,recordAcknowledgment,reviseFixtureQuestion}from'../personal';
import{fingerprint,nativeQuoteContext}from'../personal-schema';
import{readBy}from'../read-marks';
import{escapeHtml as esc}from'../plain-links';
import{type Local}from'../storage';
import{draftKept,editKept,messageKept,mostTyped,type Kept}from'../record-undo';
import{undoable,undoNotice}from'./undo';
import{iso,jsonHtml,localTime}from'../ui';
import{checkAgentReply,checkSendLength}from'../message-length';
import{bindLongMessages,collapseOnTaskChange,longBody,moreButton}from'./long-message';
import{isCloseAsk,isDeny}from'../message-intent';
import{AGAIN_POPUP,bindDeny,checkDenyWords,denialIds,denyMark,denyNoticed,setDeny}from'./deny';
import{painted}from'./show-first';
import{afterRender,beforeRender,focusField,holdStill,justSent,refocus,returnTo,revealContent,type KeptPlace}from'./scroll-keeper';
import{bindBoxResize,fit as fitBox}from'./box-resize';
import{bindMessageLook}from'./message-look';
import{ASSISTANT_GLYPH,askAssistant,assistantCost,assistantModels,assistantState}from'./assistant';
import{assistantOffered}from'./assistant-offer';
import{copyText}from'./copy-box';
import{messagesShown,reveal}from'./panels';
import{joinThreads,setJoins,splitThread,threadOf}from'../thread-join';
import{checkChoices,checkMenuItem,holdCheck,taskFromMessage}from'./message-checks';
import{HELP_NAME}from'../help-bot';
import{announceHelp,askHere,askingHelp,bindHelpCards,helpAvatar,helpCards,helpHello,keepAsked,setAskingHelp}from'./help-bot';
import{typingPause}from'../gather';
import{forgetTyped}from'./typed-log';
import{drawn,lastShown,overStored,sentElsewhere,settled,shows,unseen,writtenElsewhere}from'./typed-over';
import{diaryQuestion,readersHere,readersSay}from'./diary-readers';
const CLOCK='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3 2"/></svg>',SEND='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5"/></svg>',CLOSE='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>',LIVE=orderGlyph('urgency');
let nativeBatchSelected=true;
// The working card open across redraws, and whether Ask for an ETA held focus.
let workingCard:string|null=null,etaFocused=false;
let sendingMessage = false;
let draftSequence = 0;
let savingEdit = false;
let replyAim:{workspace:string;task:string;id:string;quote:string}|null=null;
const aimFor=(workspace:string,task:string)=>replyAim?.workspace===workspace&&replyAim.task===task?replyAim:null;
let toChoice:{workspace:string;task:string;to:MessageRecipient}|null=null;
// Beta: a message is edited in the box it was written in. The recipient chosen there goes with Save, and is dropped by Cancel.
let editTo:{message:string;to:MessageRecipient}|null=null;
const editedInBox=():string|undefined=>document.querySelector<HTMLFormElement>('#message-form')?.dataset?.editId;
// Whom a message can be to that is no agent, in the order offered; an agent's come after (toChoicesFor), and in the box the Assistant before those.
// Help (help-bot.ts) is no recipient: what is asked of it is no message, so it is offered in the box alone (withHelp).
type Choice=MessageRecipient|'help';
const OWN_CHOICES:readonly {to:'owner'|'diary'|'help';name:string}[]=[{to:'owner',name:'Myself'},{to:'diary',name:'Diary'},{to:'help',name:HELP_NAME}];
const withHelp=(options:readonly MessageRecipient[]):Choice[]=>[...options.filter(o=>!recipientOf(o)),'help',...options.filter(o=>recipientOf(o))];
const toChoicesFor=(w:Workspace,task:string,diary=true):MessageRecipient[]=>[...OWN_CHOICES.flatMap(({to})=>to==='help'||to==='diary'&&!diary?[]:[to]),...recipientChoices(w,connectedGrants(),task,assignable(w)).filter(to=>to!=='owner')];
// Myself or Diary is kept on this device for each task until another To is chosen (a default agent cannot be:
// where it is chosen follows who is connected): the task's id, after diary: for Diary.
const noteKey=(workspace:string)=>`taskandeye.note-to-self.${workspace}`;
const notedTasks=(workspace:string):string[]=>{try{const v:unknown=JSON.parse(localStorage.getItem(noteKey(workspace))??'[]');return Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'):[];}catch{return [];}};
const keepNote=(workspace:string,task:string,to:MessageRecipient)=>{const rest=notedTasks(workspace).filter(x=>x!==task&&x!=='diary:'+task);try{localStorage.setItem(noteKey(workspace),JSON.stringify(to==='owner'?[...rest,task].slice(-200):to==='diary'?[...rest,'diary:'+task].slice(-200):rest));}catch{/* Kept for this page only, by toChoice. */}};
const keptTo=(workspace:string,task:string):MessageRecipient|undefined=>{const kept=notedTasks(workspace);return draftFor(local.workspace,task)?.to??(kept.includes('diary:'+task)?'diary':kept.includes(task)?'owner':undefined);};
// A diary entry answers nothing, so while a reply is written Diary stands aside: words meant for an agent never go to the diary, nor back.
const answering=(workspace:string,task:string):boolean=>aimFor(workspace,task)!==null||(draftFor(local.workspace,task)?.replyTo??null)!==null;
const chosenTo=(workspace:string,task:string):MessageRecipient|undefined=>{
 const to=toChoice?.workspace===workspace&&toChoice.task===task?toChoice.to:keptTo(workspace,task);
 return to==='diary'&&answering(workspace,task)?undefined:to;
};
const ME_KEYS=/Mac|iP(hone|ad|od)/.test(globalThis.navigator?.platform??'')?'⌥M':'Alt+M';
// The To the composer shows when nothing is chosen: where the keys and the Myself button go back to.
let derivedTo:{workspace:string;task:string;to:MessageRecipient|undefined}|null=null;
const boxText=():string=>textareaFieldText(document.getElementById('message-draft') as HTMLTextAreaElement);
function pickTo(to:Choice,focus:string):void{
 const workspace=local.workspace.id,task=selected!,edited=editedInBox();
 const was=edited||askingHelp(workspace,task)||composerTo(workspace,task)==='diary'?null:choiceHere(workspace,task,boxText()),his=was!==null&&(was==='deny'||said.has(saidKey(workspace,task)));
 setAskingHelp(workspace,task,to==='help');if(to==='help'){render();focusField(document.getElementById(focus),'to-changed');return;}
 if(edited)editTo={message:edited,to};else{
  toChoice={workspace,task,to};keepNote(workspace,task,to);
  if(to==='diary'&&aimFor(workspace,task))replyAim=null;
  const d=draftFor(local.workspace,task);
  if(d&&(d.to!==undefined)!==(to==='diary'))void viewCommit(current=>current.workspace.id===workspace&&setDraftDiary(current.workspace,task,to==='diary')?{...current,dirty:true}:null).then(()=>render()).catch(error);
 }
 render();focusField(document.getElementById(focus),'to-changed');
 if(his&&!edited&&to!=='diary'){const now=choiceHere(workspace,task,boxText());if(now!==was)message(`To ${recipientName(to,task,false)}: ${CHOICE_NAMES[now]}.`);}
}
// Between Myself, or Diary, and the usual To (or, with none, the first agent offered; for Diary, Myself).
function toggleTo(own:'owner'|'diary',focus:string):void{
 const select=document.getElementById('message-to') as HTMLSelectElement|null;if(!select?.isConnected)return;
 const usual=derivedTo?.workspace===local.workspace.id&&derivedTo.task===selected?derivedTo.to:undefined,offered=[...select.options].map(o=>o.value).filter(v=>v&&v!=='connect'),agent=offered.find(v=>recipientOf(v)),back=usual&&usual!==own?usual:agent??(own==='diary'?'owner':offered.find(v=>v==='help'));
 const to=select.value===own?back:own;if(to&&offered.includes(to))pickTo(to as Choice,focus);
}
// The draft on a task is marked as for the diary while that is its To (conversation.ts setDraftDiary).
const keepDraftDiary=(w:Workspace,task:string):boolean=>setDraftDiary(w,task,composerTo(w.id,task)==='diary');
let toKeyBound=false;
function bindToKey():void{
 if(toKeyBound)return;toKeyBound=true;
 document.addEventListener('command-to-diary',()=>toggleTo('diary','message-draft'));
 addEventListener('keydown',e=>{
  if(e.code!=='KeyM'||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]'))return;
  if(!document.getElementById('message-to'))return;
  e.preventDefault();toggleTo('owner','message-draft');
 });
}
// Beta: how the connection a message goes to is doing, beside the To: listening, or not since when. One that is not listening says
// so above the box, before the message is sent: it will show as unanswered at once (app/awaiting.ts).
function toHealth(to:MessageRecipient|undefined,task:string):{line:string;warning:string}{
 const r=to&&to!=='owner'?recipientOf(to):null;if(!r)return{line:'',warning:''};
 const gid=r.gid??connectionFor(local.workspace,connectedGrants(),r.persona,task)?.gid,c=gid===undefined?undefined:contactFor(gid);
 if(!c)return{line:'',warning:''};
 const how=healthText(gid!,recipientName(to!,task,false),c);
 return c.listening?{line:`<span class="to-health" data-listening="true">${esc(how)}</span>`,warning:''}:{line:'',warning:`<p class="to-warning" role="status" data-not-listening>${esc(how)}. This will show as unanswered at once.</p>`};
}
// A recipient by name and picture: Myself, Diary, a persona (the connection that covers the task), or one connection by its grant.
const recipientName=(to:Choice,task:string,withWrote=true)=>{if(to===ASSISTANT)return'Assistant';const own=OWN_CHOICES.find(c=>c.to===to),r=recipientOf(to);return own?own.name:!r?'Myself':r.gid?grantName(r.gid,r.persona,withWrote):agentName(r.persona,task,withWrote);};
const recipientFace=(to:Choice,task:string)=>to==='help'?helpAvatar:to==='diary'?`<span class="reply-avatar diary-mark" aria-hidden="true">${DIARY_GLYPH}</span>`:avatar(recipientName(to,task),recipientShown(to,task));
const recipientShown=(to:MessageRecipient,task:string)=>{const r=to==='owner'?null:recipientOf(to);return !r?ownerShown():r.gid?agentShown(r.gid):personaShown(r.persona,task);};
// What the composer shows as To, saved with the message when the person has not chosen otherwise.
let shownTo:{workspace:string;task:string;to:MessageRecipient}|null=null;
const composerTo=(workspace:string,task:string)=>chosenTo(workspace,task)??(shownTo?.workspace===workspace&&shownTo.task===task?shownTo.to:undefined);
const said=new Map<string,Wanted>(),saidKey=(workspace:string,task:string)=>JSON.stringify([workspace,task]);
function noReplyAuto(workspace:string,task:string,text:string):boolean{
 if(composerTo(workspace,task)===ASSISTANT)return true;
 // An empty box is no message yet: it shows what one will do.
 if(toAgent(workspace,task)&&!toSend(task,text))return false;
 const w=local.workspace,last=[...(w.messages??[]).filter(m=>m.taskId===task&&m.withdrawnAt===undefined).map(m=>({at:m.createdAt,agent:agentOf(m.author)!==null,text:messageText(m)})),...connectionReplies(task).map(r=>({at:r.createdAt,agent:!ownReply(r),text:r.text}))].sort((a,b)=>b.at-a.at)[0];
 return noReplyNeeded({to:composerTo(workspace,task),text,previous:last?{agent:last.agent,text:last.text}:null});
}
// Assistant always answers, so nothing is asked about replies to it.
const toAgent=(workspace:string,task:string):boolean=>{const to=composerTo(workspace,task);return to!==ASSISTANT&&recipientOf(to)!==null;};
const noReplyOn=(workspace:string,task:string,text:string):boolean=>!toAgent(workspace,task)?noReplyAuto(workspace,task,text):isDeny(text)||(said.get(saidKey(workspace,task))?.noReply??noReplyAuto(workspace,task,text));
const blockingAuto=(workspace:string,task:string,text:string):boolean=>toAgent(workspace,task)&&!isDeny(text)&&!noReplyOn(workspace,task,text);
const blockingOn=(workspace:string,task:string,text:string):boolean=>toAgent(workspace,task)&&noReplyOn(workspace,task,text)?false:said.get(saidKey(workspace,task))?.blocking??blockingAuto(workspace,task,text);
const choiceHere=(workspace:string,task:string,text:string):ReplyChoice=>choiceNow({agent:toAgent(workspace,task),deny:isDeny(text),noReply:noReplyOn(workspace,task,text),blocking:blockingOn(workspace,task,text)});
const phone=():boolean=>!!globalThis.matchMedia?.('(max-width:759px)').matches;
// On a phone the message box is one row until it is typed in; it stays open until something outside it is pressed or focused, so
// a press on one of its own buttons never finds them moved.
let boxOpen:string|null=null,pressing=false,shut=false;
function openBox(target:EventTarget|null,typing:boolean):void{
 const form=document.querySelector<HTMLElement>('#message-form'),inside=!!form&&target instanceof Node&&form.contains(target);
 if(typing&&inside&&(target as Element).id==='message-draft')boxOpen=form!.dataset.conversationTask??null;else if(inside)return;
 // Nor does what is pressed elsewhere move from under the finger: the box shuts once the press is over.
 else if(pressing){shut=true;return;}else boxOpen=null;
 const was=!!form?.hasAttribute('data-open');form?.toggleAttribute('data-open',boxOpen!==null);
 // A row more or less under the box is that much less or more room for one made taller (box-resize.ts).
 if(form&&was!==(boxOpen!==null))fitBox();
}
globalThis.document?.addEventListener?.('focusin',e=>openBox(e.target,true),true);
globalThis.document?.addEventListener?.('pointerdown',e=>{pressing=true;shut=false;openBox(e.target,false);},true);
for(const end of ['pointerup','pointercancel'])globalThis.document?.addEventListener?.(end,()=>setTimeout(()=>{pressing=false;if(shut&&!document.activeElement?.closest('#message-form'))openBox(null,false);shut=false;},300),true);
globalThis.document?.addEventListener?.('focusout',e=>{if(!e.relatedTarget)setTimeout(()=>{if(!pressing&&!document.activeElement?.closest('#message-form'))openBox(null,false);},120);},true);
// Whether the box holds something the › beside it would send: words, a picture, or one still being added.
const toSend=(task:string,text:string):boolean=>!!text.trim()||!!draftFor(local.workspace,task)?.images?.length||attaching(task);
let replyPost:{key:string;aim:string;text:string;to:MessageRecipient|undefined;live:boolean;noReply:boolean;id:string}|null=null;
let opened=new Set<string>(),lineWords=new Map<string,{author:string;text:string}[]>(),lineOf=new Map<string,string>(),rootOf=new Map<string,string>();
// The conversations done on the task shown, and which of its conversations are joined into one thread (thread-join.ts).
let doneNow=new Set<string>(),threadNow:(root:string)=>string=root=>root;
// The lines opened, kept per task for the session (the 50 latest), so Back to a task finds the one read inside still open.
const openedLines=new Map<string,Set<string>>();
// Beta: the messages chosen for Archive or Restore on the task shown. anchor: where a Shift-click range starts; touch:
// choosing by tap, after a long press.
let picked={ids:new Set<string>(),anchor:null as string|null,touch:false};
// connect: in the hosted build the message box's own To ends with Connect an agent…, which opens Account's agents and leaves the To as it was.
const toSelect=(id:string,options:readonly Choice[],value:Choice|undefined,attr:string,task:string,withWrote=true,connect=false)=>`<select ${attr} id="${esc(id)}" aria-label="Send to">${value===undefined?'<option value="" selected disabled>Choose…</option>':''}${options.map(o=>`<option value="${esc(o)}"${o===value?' selected':''}>${esc(recipientName(o,task,withWrote))}</option>`).join('')}${globalThis.TASKANDEYE_HOSTED&&connect?'<option value="connect">Connect an agent…</option>':''}</select>`;
const sentTo=(to:MessageRecipient|undefined,task:string,editable?:{id:string;options:readonly MessageRecipient[]},quiet=false)=>{
 const arrow='<span class="avatar-arrow" aria-hidden="true">→</span>',name=to&&recipientName(to,task,false),diary=to==='diary',note=to==='owner'&&!quiet||diary,tag=(note?' data-note':'')+(diary?' data-diary':''),words=note?`<span class="message-note">${esc(name!)}</span>`:'';
 if(!editable)return to?`<span class="message-to"${quiet?' data-quiet':''}${tag} data-setting="agents" role="img" aria-label="To ${esc(name!)}" title="To ${esc(name!)}">${arrow}${recipientFace(to,task)}${words}</span>`:'';
 const pop='message-to-'+editable.id;
 return `<span class="message-to"${quiet?' data-quiet':''}${tag} data-setting="agents"><button type="button" class="message-to-button" popovertarget="${esc(pop)}" data-message-to-open="${esc(editable.id)}" aria-label="${to?`To ${esc(name!)}. Change who this message is for`:'Choose who this message is for'}" title="Change who this message is for">${arrow}${to?recipientFace(to,task):'<span class="message-to-choose" aria-hidden="true">Choose</span>'}${words}</button><div id="${esc(pop)}" class="message-to-popover" popover="auto" role="dialog" aria-label="Who this message is for">To ${toSelect(pop+'-select',editable.options,to,`data-message-to="${esc(editable.id)}"`,task,false)}</div></span>`;
};
const firstLine=(text:string)=>text.slice(0,500).split('\n').find(line=>line.trim())?.trim()??'';
const avatar=(author:string,shown?:Shown)=>shown?participantAvatar(shown):`<span class="reply-avatar" aria-hidden="true">${author==='Assistant'?ASSISTANT_GLYPH:AGENT_GLYPH[Object.keys(AGENT_PERSONAS).find(p=>AGENT_PERSONAS[p]===author.split(' · ')[0])??'']??PI.person}</span>`;
const replyLine=(author:string,text:string,shown?:Shown)=>`${avatar(author,shown)}<strong class="quote-author">${esc(shown?.name??author)}</strong><span class="native-quote-text">${esc(text)}</span>`;
const writerShown=(id:string,task:string,own:boolean)=>own?ownerShown():agentShown(connectionReplies(task).find(r=>r.id===id)?.gid);
// The words chosen inside one message's text, if the selection lies there.
function chosenIn(card:Element):string {
  const selection=getSelection(),text=card.querySelector(':scope>.message-text');
  return selection&&!selection.isCollapsed&&selection.rangeCount&&text?.contains(selection.getRangeAt(0).commonAncestorContainer)?selection.toString().trim():'';
}
// Saves the box: emptied (`full`: what was in it) it is a step, else a draft like any other.
const draftCommit=(full:string,task:()=>string,view:string,transform:(current:Local)=>Local|null):Promise<Local>=>(!full.trim())?viewCommit(transform)
 :undoable('cleared an unsent message',task(),transform,{commit:{view},step:(before,after)=>{const kept=draftKept(before,after,task(),full);return kept.length?{label:'cleared an unsent message',target:task(),tasks:[],kept}:null;}});
const draftSaves=new DraftCoalescer<Local>(()=>saveQueue),composerDrafts=new DraftDelay(()=>typingPause(local.workspace,600));
// Saves composer text still waiting for a pause in typing, as when the page is hidden.
export const flushMessageDrafts=():Promise<void>=>composerDrafts.flush();
setDraftSave(flushMessageDrafts);
function messageAuthor(m:Pick<Message,'author'|'model'|'sourceAttribution'|'assistant'>&{id?:string}):string {const agent=agentOf(m.author);return agent?(m.assistant?'Assistant':personaName(agent))+(m.model&&m.model.toLowerCase()!==agent?' · '+m.model:''):m.author==='imported'?`Imported source: ${m.sourceAttribution!.recordAuthor} · ${m.sourceAttribution!.actor}${m.sourceAttribution!.protocol?' · legacy answer · source-record time (original send time unknown)':''}${m.model?' · '+m.model:''}`:m.author==='fixture-agent'?'Local fixture agent · deterministic-local-fixture-v1':'Local author'+(local.workspace.nativeMessageDraftDecisions?.some(d=>d.kind==='stage'&&d.webDraftId===m.id)?' · started from native draft':'');}
// The beta has no personal fixture; it is a self-host engineering adapter.
function personalPanel(taskId:string):string {
  return '';
  
}
function acknowledgmentPanel(m:Message):string {
  const w=local.workspace;if(!m.actorId||!w.personal)return '';
  const a=(w.personalAcks??[]).filter(a=>a.messageId===m.id&&a.revisionId===messageRevision(m)&&a.fingerprint===fingerprint(w,m));
  const read=a.some(a=>a.kind==='read'),received=a.some(a=>a.kind==='received'),incorporated=a.some(a=>a.kind==='incorporated');
  const incoming=m.recipientId===w.personal.humanId;
  if(accountInfo?.localPrivate&&!incoming&&m.recipientId!==w.personal.importedAgentId)return '<p role="status">No agent delivery is recorded for this local message.</p>';
  if(!incoming&&m.recipientId===w.personal.importedAgentId)return '<p role="status">Imported agent routing. No live adapter receipt or incorporation is claimed here; original native receipts stay in preserved history.</p>';
  return `<p role="status">${incoming?(read?'You explicitly marked this revision read.':'This revision is not marked read.'):`Local fixture: ${received?'received':'no receipt'}; ${incorporated?'incorporated':'not incorporated'}.`}</p>${m.withdrawnAt!==undefined?'':incoming?`<button data-personal-ack="read" ${read?'disabled':''}>Mark this revision read</button>`:`<button data-personal-ack="received" ${received?'disabled':''}>Run fixture receipt</button><button data-personal-ack="incorporated" ${!received||incorporated?'disabled':''}>Run fixture incorporation</button>`}`;
}
export function bindAcknowledgments():void {
  document.querySelectorAll<HTMLElement>('[data-ack-panel]').forEach(panel=>{
    const view=workspaceView,wid=local.workspace.id,m=local.workspace.messages?.find(m=>m.id===panel.dataset.ackPanel);if(!m)return;
    panel.querySelectorAll<HTMLButtonElement>('[data-personal-ack]').forEach(button=>{
      const intent=ackIntent(local.workspace,m,button.dataset.personalAck as 'read'|'received'|'incorporated');
      button.onclick=()=>{if(!button.isConnected||button.disabled)return;const heldFocus=panel.contains(document.activeElement);button.disabled=true;
        void commit(current=>{if(current.workspace.id!==wid)throw new Error('Workspace changed. Review before acknowledging.');return recordAcknowledgment(core,current.workspace,intent)?{...current,dirty:true}:null;},true,{view}).then(()=>{
          if(panel.isConnected){const current=local.workspace.messages?.find(item=>item.id===m.id);if(current)panel.innerHTML=acknowledgmentPanel(current);bindAcknowledgments();const popup=panel.closest<HTMLElement>('[popover]');if(heldFocus&&popup?.matches(':popover-open')&&(document.activeElement===document.body||panel.contains(document.activeElement)))popup.focus({preventScroll:true});}
          message('Explicit acknowledgment saved on this device.');
        }).catch(error).finally(reenable(button));
      };
    });
  });
}
function replyPreview(target:Message,revision?:string):string {
  if(messageDeleted(target))return 'Deleted message';
  if(target.withdrawnAt!==undefined)return 'Message withdrawn.';
  if(!revision)return messagePreview(target);
  return (revision===target.id?target.text:target.revisions?.find(r=>r.id===revision)?.text??'Retained revision unavailable.').slice(0,240);
}
// Until each connection's record is read once, its posts show here only as their copies in the workspace. A reply to one, or
// its Done mark, is kept in that record: changed on the copy alone, it would come back, and the agent would still read it.
const STILL_LOADING='Your agent’s messages are still loading. Try again in a moment.';
const agentStillLoading=(id:string|null):boolean=>!!globalThis.TASKANDEYE_HOSTED&&connectedGrants().length>0&&!repliesRead()&&agentOf(local.workspace.messages?.find(m=>m.id===id)?.author)!==null;
const nativeQuoteAuthor=(m:Message):string=>m.assistant?'Assistant':agentOf(m.author)?personaName(agentOf(m.author)!):m.author==='local'||m.sourceAttribution?.actor==='local'?SELF:m.sourceAttribution?.actor==='astra'?('Agent'):m.author==='fixture-agent'?'Local fixture agent':messageAuthor(m);
const nativeQuoteText=nativeConversationText;
// A reply shown straight after what it answers does not say it again, unless it answers some words of it, or an earlier edit.
const justAbove=(id:string,quote:string|undefined,run:Run|undefined,current=true):boolean=>current&&!quote&&run?.after===id;
function quoteContext(w:Workspace,reply:Pick<Message,'taskId'|'replyRevision'>,target:Message,quote=''):string {
  const text=!w.nativeImport?replyPreview(target,reply.replyRevision):nativeQuoteText(target);
  return `<button type="button" class="reply-context native-quote-preview ${target.author==='local'||target.sourceAttribution?.actor==='local'?'quote-local':'quote-remote'}" data-native-quote="${esc(target.id)}"${' aria-description="Go to the original message"'} ${!w.nativeImport&&reply.replyRevision?`data-quote-revision="${esc(reply.replyRevision)}"`: ''} ${''}>${replyLine(nativeQuoteAuthor(target),quote||firstLine(text),writerShown(target.id,target.taskId,target.author==='local'||target.sourceAttribution?.actor==='local'))}</button>`;
}
function messageHistory(taskId: string, all: Message[]): string {
  const w=local.workspace, scope=activeHistory;
  const m=scope?.workspaceId===w.id && scope.taskId===taskId ? all.find(m=>m.id===scope.id) : undefined;
  if(!m) return '';
  if(m.withdrawnAt!==undefined) return '<section class="message-history"><h4>Revision history</h4><p>Restore this message to view its retained history.</p><button id="close-history">Close history</button></section>';
  const history=[m,...(m.revisions??[])],pages=Math.ceil(history.length/20);
  if(historyPage<0 || historyPage>=pages) setHistoryPage(pages-1);
  return `<section class="message-history" aria-label="Message revision history"><h4>Revision history</h4><p>Original text and edits in saved order. ${esc(messageAuthor(m))}; ${m.author==='imported'?'Native entries keep source-record times; local amendments use this device’s clock.':"Timestamps come from this device’s clock."}</p><div class="tool-actions"><button id="history-older" ${historyPage===0?'disabled':''}>Earlier revisions</button><span>Page ${historyPage+1} of ${pages}</span><button id="history-newer" ${historyPage===pages-1?'disabled':''}>Later revisions</button><button id="close-history">Close history</button></div>${history.slice(historyPage*20,historyPage*20+20).map((r,i)=>`<article class="message-revision"><strong>${historyPage*20+i===0?'Original':'Revision '+(historyPage*20+i)} · ${esc(messageAuthor(r))}</strong> <time datetime="${iso(r.createdAt)}">${esc(new Date(r.createdAt).toLocaleString())}</time><p class="message-text">${esc(r.text)}</p></article>`).join('')}</section>`;
}
type Editing={m:Message;text:string;stale:boolean;failed:boolean|undefined};
function editingOn(taskId:string,all:Message[]):Editing|null{
  const w=local.workspace,scope=activeEdit,m=scope?.workspaceId===w.id&&scope.taskId===taskId?all.find(m=>m.id===scope.id):undefined;
  if(!m)return null;
  const draft=editDraftFor(w,m.id),buffer=draftBuffers.get(editKey(w.id,m.id));
  if(!draft&&!buffer)return null;
  return{m,text:buffer?.text??draft?.text??'',failed:buffer&&!!buffer.failed,stale:draft!==undefined&&(draft.expectedRevision!==messageRevision(m)||draft.expectedText!==messageText(m)||nativeHumanMessage(w,m)&&draft.expectedAmendmentHead!==nativeAmendmentHead(w,m.id))};
}
const editScope=(w:Workspace,m:Message)=>`data-edit-workspace="${esc(w.id)}" data-edit-task="${esc(m.taskId)}" data-edit-id="${esc(m.id)}"`;
const AMENDS='<p>Local amendment to an imported human message. Original native text and attribution stay preserved; new edits use this device’s current time.</p>';
const rebaseButton=(w:Workspace,m:Message,label:string)=>`<button type="button" id="rebase-edit" data-current-amendment="${esc(JSON.stringify(nativeAmendmentHead(w,m.id)))}" data-current-revision="${esc(messageRevision(m))}" data-current-text="${esc(JSON.stringify(messageText(m)))}">${label}</button>`;
function messageEditor(taskId: string, all: Message[]): string {
  const w=local.workspace,e=editingOn(taskId,all);
  if(!e)return '';
  const {m}=e;
  if(m.withdrawnAt!==undefined) return '<p class="muted">Restore this message before editing it. Your edit draft is kept.</p>';
  return `<form id="edit-message-form" class="message-editor" ${editScope(w,m)}><h4>Edit message</h4>${nativeHumanMessage(w,m)?AMENDS:''}${e.stale?`<div class="edit-conflict"><p>The saved version changed. Compare it with your draft before saving.</p><strong>Current saved text</strong><p class="message-text">${esc(messageText(m))}</p>${rebaseButton(w,m,'Use this draft for current version')}</div>`:''}<label>Your edit<textarea id="edit-message-text" rows="4">${esc(e.text)}</textarea></label><p id="edit-draft-status" role="status">${e.failed===undefined?'Edit draft saved in this workspace.':e.failed?'Edit draft could not save. Keep this page open. Use Download unsaved text before reloading.':'Saving edit draft…'}</p><div class="tool-actions"><button type="submit" ${savingEdit||e.stale?'disabled':''}>Save edit</button><button type="button" id="discard-edit">Discard edit draft</button></div></form>`;
}
// Beta: the message box with the message being edited in it, in place of the draft, which comes back once the edit ends.
function editBox(e:Editing,done:string,toLine:string,agent:boolean):string{
  const w=local.workspace,{m}=e;
  return `<form id="message-form" data-conversation-workspace="${esc(w.id)}" data-conversation-task="${esc(m.taskId)}" ${editScope(w,m)}${boxOpen===m.taskId?' data-open':''}><div class="draft-reply edit-head"><p class="editing-what">Editing message</p>${nativeHumanMessage(w,m)?AMENDS:''}${e.stale?`<div class="edit-conflict"><p role="status">This message changed elsewhere. It now says:</p><p class="message-text">${esc(messageText(m))}</p>${rebaseButton(w,m,'Keep my version')}</div>`:''}</div>${done}${toLine}${agent?`<div class="reply-choice">${denyButton(isDeny(e.text))}</div>`:''}${RESIZE}<label${ownColour(w)}><span class="visually-hidden">Edit message</span><textarea id="message-draft" data-edit-id="${esc(m.id)}" data-conversation-workspace="${esc(w.id)}" data-conversation-task="${esc(m.taskId)}" rows="3" placeholder="Message">${esc(e.text)}</textarea>${LOOK}</label><p id="edit-draft-status" role="status"></p><div class="message-edit-actions"><button type="button" id="discard-edit">Cancel</button><button type="submit" class="primary" ${savingEdit||e.stale?'disabled':''}>Save</button></div></form>`;
}
const UNSAVED_DRAFT='Draft could not save. Keep this page open. Use Download unsaved text before reloading.';
// In the beta a line under the box would push it up as it is typed in: the notice says it all.
const draftUnsaved=(e:unknown):void=>error(e,'Keep this page open.');
const LOOK='<span class="message-look" aria-hidden="true"></span>',ownColour=(w:Workspace):string=>{const c=participant(w,'owner')?.colour;return c?` data-colour="${esc(c)}"`:'';};
const RESIZE='<div id="message-resize" class="message-resize" role="separator" aria-orientation="horizontal" aria-label="Resize message box" aria-controls="message-draft" tabindex="0" title="Drag to resize; double-click for automatic"></div>';
const nativeAmendmentChoices=new Set<string>();
const nativeAmendmentChoiceKey=(id:string)=>JSON.stringify([workspaceView,local.workspace.id,id]);
const canAmendMessage=(w:Workspace,m:Message)=>m.author==='local'||nativeHumanMessage(w,m)&&(inNativeMode()||nativeAmendmentChoices.has(nativeAmendmentChoiceKey(m.id))||nativeAmendmentHead(w,m.id)!==null||!!editDraftFor(w,m.id));
// The beta's action buttons are icons alone; the tooltip and the accessible name say what each does.
// A message's buttons. Each is marked, so that a style which depends on focus in the message (:has) names them alone: named as buttons,
// every button on the page is styled again at each change to it (tests/style-cost.test.mjs).
const messageActions=(buttons:string):string=>`<div class="tool-actions message-actions">${buttons.replaceAll('<button ','<button data-act ')}</div>`;
const actionLabel=(text:string):string=>'';
function messageActionIcon(name:'reply'|'edit'|'delete'|'archive'|'restore'|'share'|'done'|'move'|'task'|'copy'):string{
 const paths={reply:'M6 3 2 7l4 4M2 7h7a4 4 0 0 1 4 4v2',edit:'m10.5 2 3.5 3.5-8.8 8.8-3.7.7.7-3.7ZM8.5 4l3.5 3.5',delete:'M2 4h12M6 2h4M4 4l.5 10h7L12 4M6.5 6v6M9.5 6v6',archive:'M2 2h12v3H2ZM3 5v9h10V5M6 8h4',restore:'M5 3 2 6l3 3M2 6h7a4 4 0 0 1 0 8H7',share:'M5 6H2v8h12V6h-3M8 10V1M5 4l3-3 3 3',done:'M3 8.5 6.5 12 13 4.5',move:'M2 8h9M8 5l3 3-3 3M13.5 3v10',task:'M2.5 2.5h11v11h-11ZM8 5v6M5 8h6',copy:'M5.5 5.5h8v8h-8ZM10.5 5.5v-3h-8v8h3'};
 return `<svg class="message-action-icon" width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="${paths[name]}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
const makeTask=(id:string,text:string)=>`<button data-message-task="${esc(id)}" data-task-title="${esc(firstLine(text))}" aria-label="Make a task for me" title="Make a task for me">${messageActionIcon('task')}</button>`;
// Beta: Copy, on any message: the whole of it as it was typed, Markdown and all.
const copyMessage=(id:string)=>`<button data-message-copy="${esc(id)}" aria-label="Copy message" title="Copy message">${messageActionIcon('copy')}</button>`;
const threadDone=(root:string,done:boolean,connection:boolean)=>`<button class="thread-done" data-thread-done="${esc(root)}" data-done="${!done}"${connection?' data-connection':''} aria-label="${done?'Reopen this conversation':'Mark this conversation done'}" title="${done?'Reopen this conversation':'Mark this conversation done'}">${messageActionIcon(done?'restore':'done')}${actionLabel(done?'Reopen':'Done')}</button>`;
// A Deny carries its mark (deny.ts). An agent's Close? message gets a button that does what the task's own check does (so it is undoable)
// while the task is open.
const intentExtras=(text:string,fromAgent:boolean,taskId:string,id:string,createdAt:number):string=>denyMark(text,fromAgent,taskId,id,createdAt,shortTime)+(fromAgent&&isCloseAsk(text)&&local.workspace.tasks.find(t=>t.id===taskId)?.state==='open'?`<div class="tool-actions"><button type="button" class="close-task" data-close-task="${esc(taskId)}">Close task</button></div>`:'');
type Run={replied:string;side:Side;start:boolean;mark:Mark;quietTo:boolean;after?:string|undefined;colour?:string|undefined;pick?:string[]|undefined};
const pickAttribute=(pick:string[]|undefined)=>pick?` data-pick="${esc(JSON.stringify(pick))}"`:' data-no-pick';
const runAttributes=(run:Run|undefined,withdrawn=false)=>run?` data-side="${run.side}"${run.start?' data-run-start':''}${withdrawn?' data-withdrawn':''}${run.replied?' data-answered':''}${run.colour?` data-colour="${run.colour}"`:''}${pickAttribute(run.pick)}`:'';
// Beta: a done conversation folded to one line: its tick, who took part, its first words and how many messages it has. A
// press opens it in place, or folds it again; a resting mouse shows all of it.
type Said={author:string;text:string};
// folded: its messages, for the scroll keeper, which does not take them for new when they show again.
// controls: its Reopen, where its first message is not drawn here to offer it, and Split on one open that joins several.
function threadLine(root:string,first:string,faces:string[],ids:string[],own:boolean,open:boolean,holdsLink:boolean,pick:string[]|undefined,controls:string):string{
 const count=ids.length;
 return `<article class="thread-line ${own?'message-local':'message-remote'}" data-thread-line="${esc(root)}"${open?'':` data-folded="${esc(ids.join(' '))}"`}${pickAttribute(pick)}${holdsLink?' data-holds-link':''}><button type="button" class="thread-line-toggle" data-thread-toggle="${esc(root)}" aria-expanded="${open}" title="${open?'Fold this done conversation':'Open this done conversation'}">${messageActionIcon('done')}<span class="visually-hidden">Done conversation: </span><span class="thread-line-faces">${faces.slice(0,3).join('')}</span><span class="thread-line-text">${esc(firstLine(first))}</span><span class="thread-line-count">· ${count} message${count===1?'':'s'}</span></button>${controls}</article>`;
}
const personaOf=(name:string)=>Object.keys(AGENT_PERSONAS).find(p=>AGENT_PERSONAS[p]===name);
const denialsOpen=new Set<string>();
const denialLine=(id:string,face:string,who:string,text:string,open:boolean,about:string)=>`<article class="thread-line deny-line message-remote" data-deny-line="${esc(id)}" data-no-pick><button type="button" class="thread-line-toggle" data-deny-toggle="${esc(id)}" aria-expanded="${open}" title="${open?'Fold this reply to your Deny':'Open this reply to your Deny'}"><span class="thread-line-faces">${face}</span><span class="thread-line-text"><strong>${esc(who)} denies${about?` “${esc(about)}”`:''}:</strong> ${esc(firstLine(text))}</span></button></article>`;
const byline=(shown:ReturnType<typeof agentShown>,name:string,model='')=>shown?`${participantAvatar(shown)}<span class="author-name" data-colour="${shown.colour}">${esc(shown.name)}${model}</span>`:`${avatar(name)}<span class="author-name">${esc(name)}${model}</span>`;
const fullTime=(at:number)=>new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'});
function shortTime(at:number):string{
 const d=new Date(at),now=new Date(),time=d.toLocaleTimeString(undefined,{timeStyle:'short'});
 return d.toDateString()===now.toDateString()?time:`${d.toLocaleDateString(undefined,{day:'numeric',month:'short',...(d.getFullYear()!==now.getFullYear()?{year:'numeric'}:{})})} ${time}`;
}
const headerTime=(at:number)=>`<time datetime="${iso(at)}" title="${esc(fullTime(at))}"${/\s/.test(shortTime(at))?' data-dated':''}>${esc(shortTime(at))}</time>`;
const MARKS={delivered:['○','Delivered'],read:['✓','Read'],noreply:['✓','Read, no reply needed'],seen:['●','Seen by the agent'],failed:['✕','Could not be delivered'],pending:['◌','Not sent yet']} as const;
type StatusAsk={task:string;agent:string;message:string;gid?:string|undefined};
// Asks made in the same moment, one for each message that waits, are one save.
let asking:{asks:StatusAsk[];saved:Promise<void>}|null=null;
function askAgent(ask:StatusAsk):Promise<void>{
  if(asking){asking.asks.push(ask);return asking.saved;}
  const asks=[ask],save=async():Promise<void>=>{
    await Promise.resolve();asking=null;const workspaceId=local.workspace.id;
    await viewCommit(current=>{
      if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was asked.');
      const at=Date.now();for(const a of asks)recordStatusAsk(current.workspace,{message:a.message,taskId:a.task,agent:a.agent,at,gid:a.gid});return {...current,dirty:true};
    },true);backgroundRender();
  };
  asking={asks,saved:Promise.resolve()};return asking.saved=save();
}
setStatusAsker(askAgent);
const messageMeta=(at:number,run:Run|undefined,task:string)=>run?`<span class="message-meta">${headerTime(at)}${run.mark==='working'?workingSign(task):run.mark?`<span class="message-mark" data-mark="${run.mark}" role="img" aria-label="${MARKS[run.mark][1]}" title="${MARKS[run.mark][1]}">${MARKS[run.mark][0]}</span>`:''}</span>`:'';
function quoteElsewhere(w:Workspace,id:string,quote=''):string{
 const target=w.messages?.find(x=>x.id===id),task=target&&w.tasks.find(t=>t.id===target.taskId),words=quote?`: “${esc(quote)}”`:'';
 return task?`<a class="reply-context reply-elsewhere" href="${esc(shortTaskLink(w,task.id,id,titleNamesTask()))}">In reply to a message on ${esc(task.title)}${words}</a>`:`<p class="reply-context reply-elsewhere">In reply to a message no longer here${words}</p>`;
}
// Above the first of the messages one move brought here: where from, who moved them and when.
function movedLine(w:Workspace,f:MovedFrom):string{
 const from=w.tasks.find(t=>t.id===f.taskId),merged=from?undefined:merges(w).find(m=>m.record.id===f.taskId)?.record.title,who=f.by==='local'?SELF:personaName(agentOf(f.by)!);
 return `<p class="message-moved">Moved here from ${from?`<a href="${esc(shortTaskLink(w,from.id,undefined,titleNamesTask()))}">${esc(from.title)}</a>`:merged!==undefined?esc(merged):'a task no longer here'} by ${esc(who)}, ${headerTime(f.at)}</p>`;
}
function messageCard(w:Workspace,m:Message,taskId:string,target:string|undefined,byId:Map<string,Message>,thread?:{done:boolean},run?:Run):string{
 const quoted=m.replyTo&&m.withdrawnAt===undefined?replyQuote(messageText(m),quoteSources(w,m.replyTo)):null;
 const native=!!w.nativeImport,localAuthor=m.author==='local'||nativeHumanMessage(w,m),legacy=m.sourceAttribution?.protocol==='legacy-exchange-v1',visibleEdit=localAuthor&&(!native||!legacy)&&m.withdrawnAt===undefined;
 const diary=isDiary(m),canReply=!diary&&(!m.actorId||m.recipientId===w.personal?.humanId||nativeQuoteContext(w,w.personal?.humanId,w.personal?.importedAgentId,m)),editing=!!w.editDrafts?.some(e=>w.messages?.some(x=>x.id===e.messageId&&x.taskId===taskId));
 const others=toChoicesFor(w,taskId,false),toChoices=[...new Set<MessageRecipient>([...others.length>1&&canBeDiary(w,m)?toChoicesFor(w,taskId):others,...m.to?[m.to]:[]])];
 const detailsID='message-details-'+m.id,who=localAuthor?`${participantAvatar(ownerShown())}<span class="author-name">${esc(nativeQuoteAuthor(m))}</span>`:byline(undefined,nativeQuoteAuthor(m)),ownMessage=(m.author==='local')&&!native&&!inNativeMode()&&m.withdrawnAt===undefined&&(m.actorId===undefined||m.actorId===w.personal?.humanId);
 const edit=()=>`<button ${w.batchReply&&batchComposerSelected()?'disabled':''} data-edit-message="${esc(m.id)}" aria-label="${editDraftFor(w,m.id)?'Resume edit':'Edit message'}" title="${editDraftFor(w,m.id)?'Resume edit':'Edit message'}">${messageActionIcon('edit')}${actionLabel(native?'Edit':editDraftFor(w,m.id)?'Resume edit':'Edit message')}</button>`;
 const visibilityName=m.withdrawnAt!==undefined?'Restore message':native||true?'Delete message':'Withdraw message';
 const visibility=()=>`<button ${w.batchReply&&batchComposerSelected()?'disabled':''} data-message-visibility="${esc(m.id)}" data-withdraw="${m.withdrawnAt===undefined}" aria-label="${visibilityName}" title="${visibilityName}">${messageActionIcon(m.withdrawnAt===undefined?'delete':'restore')}${actionLabel(m.withdrawnAt!==undefined?'Restore message':native?'Delete':'Withdraw message')}</button>`;
 return `<article class="conversation-message ${localAuthor?'message-local':'message-remote'} ${m.id===target?'linked-message':''}" data-message="${esc(m.id)}"${runAttributes(run,m.withdrawnAt!==undefined)} tabindex="-1"><header>${canReply?`<button class="message-author" data-author-reply="${esc(m.id)}" ${editing?'disabled':''}>${who}</button>`:`<span class="message-author">${who}</span>`}${sentTo(m.to,m.taskId,ownMessage&&toChoices.length>1?{id:m.id,options:toChoices}:undefined,run?.quietTo)}</header>
 ${m.replyTo&&!justAbove(m.replyTo,quoted?.quote,run,m.replyRevision===undefined||m.replyRevision===messageRevision(byId.get(m.replyTo)??m))?byId.has(m.replyTo)?quoteContext(w,m,byId.get(m.replyTo)!,quoted?.quote):quoteElsewhere(w,m.replyTo,quoted?.quote):''}<div class="message-text">${m.withdrawnAt!==undefined?(native||true?'<em>Deleted message</em>':'<em>Message withdrawn.</em>'):longBody(w,m.id,quoted?.body??messageText(m),[],null,messageRevision(m))}</div>${m.withdrawnAt===undefined?moreButton(m.id,quoted?.body??messageText(m),messageRevision(m)):''}${m.withdrawnAt===undefined?intentExtras(messageText(m),agentOf(m.author)!==null,m.taskId,m.id,m.createdAt):''}${localAuthor?answeredNote(m.id):''}${finishedChoice(m.taskId,m.id)}${messageMeta(m.createdAt,run,m.taskId)}${m.wroteOn===undefined?'':`<p class="message-moved">Written on “${esc(m.wroteOn)}”, since deleted</p>`}${m.withdrawnAt===undefined&&m.images?messageImages(m.images):''}${run?.replied??''}${assistantCost(m)}${assistantState(w,m)}
 <div data-search-context="message" hidden></div>
 ${messageActions(`${canReply?`<button class="reply-message" data-reply="${esc(m.id)}" ${native&&(m.withdrawnAt!==undefined||editing)?'disabled':''} aria-label="Reply" title="Reply">${messageActionIcon('reply')}${actionLabel('Reply')}</button>`:''}${m.withdrawnAt===undefined?copyMessage(m.id):''}${m.withdrawnAt===undefined&&!native&&!inNativeMode()?makeTask(m.id,quoted?.body??messageText(m)):''}${visibleEdit?edit():''}${visibleEdit?visibility():''}${thread?threadDone(m.id,thread.done,false):''}<span class="message-action-spacer"></span><button data-message-archive="${esc(m.id)}" data-archive="${!isMessageArchived(m,w)}" aria-label="${isMessageArchived(m,w)?'Unarchive message':'Archive message'}" title="${isMessageArchived(m,w)?'Unarchive message':'Archive message'}">${messageActionIcon(isMessageArchived(m,w)?'restore':'archive')}${actionLabel(isMessageArchived(m,w)?'Restore':'Archive')}</button><button data-message-share="${esc(m.id)}" aria-label="Share message" title="Share message">${messageActionIcon('share')}</button><button data-message-details="${esc(m.id)}" popovertarget="${esc(detailsID)}" aria-label="Message details" title="Message details"><span aria-hidden="true">…</span></button>`)}
 <section id="${esc(detailsID)}" class="message-details" data-details-message="${esc(m.id)}" role="dialog" aria-label="Message details" popover="auto" tabindex="-1" autofocus><p data-stamp="created">Created: Unavailable</p><p data-stamp="edited">Last edited: Not edited</p><small data-stamp-origin hidden>This device’s local amendment time.</small>${inNativeMode()||unmovable(w,[m.id])?'':`<div class="tool-actions"><button type="button" data-message-move="${esc(m.id)}">${messageActionIcon('move')}Move to another task…</button></div>`}<details class="message-source-details"><summary>Source and history</summary><p>${esc(messageAuthor(m))}</p><a class="message-link" href="${esc(taskLink(w.id,taskId,m.id))}">${m.author==='imported'?'Source record time':'Device creation time'}: <time datetime="${iso(m.createdAt)}"></time></a>${m.replyTo&&m.author==='imported'&&!m.replyRevision?'<p>Native message-ID link; original target revision unknown.</p>':''}${nativeAmendmentHistory(w,m).length?`<details class="native-source-history"><summary>Local amendment history</summary><pre>${jsonHtml(nativeAmendmentHistory(w,m))}</pre></details>`:''}<div class="tool-actions">${nativeHumanMessage(w,m)&&!canAmendMessage(w,m)?`<button data-native-amend-enable="${esc(m.id)}">Review local amendment</button>`:''}${!visibleEdit&&canAmendMessage(w,m)?`${legacy&&m.withdrawnAt===undefined?edit():''}${visibility()}`:''}<button data-message-history="${esc(m.id)}">Revision history (${1+(m.revisions?.length??0)})</button></div><div data-ack-panel="${esc(m.id)}">${acknowledgmentPanel(m)}</div>${m.author==='fixture-agent'&&!accountInfo?.localPrivate?`<button data-revise-fixture="${esc(m.id)}">Revise fixture question</button>`:''}</details></section></article>`;
}
const answeredNote=(id:string):string=>{const note=answeredIn(id)?.note;return note?`<p class="answered-in">${esc(note)}</p>`:'';};
type Answer={id:string|null;taskId:string;at:number;who:string;shown:Shown|undefined};
function answersTo(w:Workspace,id:string,replied:readonly(Message|Reply)[],posts:ReadonlyMap<string,Reply>):Answer[]{
 const list=replied.map((x):Answer=>{
  const post=posts.get(x.id),m=x as Message,own=post?ownReply(post):m.author==='local'||nativeHumanMessage(w,m),shown=own?ownerShown():agentShown(post?.gid);
  return{id:x.id,taskId:x.taskId,at:x.createdAt,who:own?SELF:shown?.name??post?.author??nativeQuoteAuthor(m),shown};
 });
 const a=answeredIn(id);
 if(a&&!list.some(x=>x.id===a.where)){
  const task=w.tasks.some(t=>t.id===a.where),there=task?undefined:posts.get(a.where)??w.messages?.find(m=>m.id===a.where&&m.withdrawnAt===undefined),taskId=task?a.where:there?.taskId;
  if(taskId!==undefined)list.push({id:task?null:a.where,taskId,at:a.at,who:agentName(a.agent,taskId,false),shown:personaShown(a.agent,taskId)});
 }
 return list.sort((a,b)=>a.at-b.at);
}
const answerColour=(a:Answer):string=>esc(a.shown?drawnIn(a.shown):'graphite');
function repliedArrow(w:Workspace,here:string,list:readonly Answer[]):string{
 const first=list[0];if(!first)return '';
 const title=(a:Answer)=>w.tasks.find(t=>t.id===a.taskId)?.title||'Untitled task',others=list.filter(a=>a.who!==first.who),other=others.find(a=>a.who===SELF)??others[0]??first,more=list.length-3;
 const words=esc(list.slice(0,3).map(a=>`${a.who===SELF?`Reply from ${SELF},`:`${a.who} replied`} ${shortTime(a.at)}${a.taskId===here?'':` in “${title(a)}”`}`).join(', ')+(more>0?` and ${more} more`:'')),where=first.taskId===here?'':`<span class="replied-where">${esc(title(first))}</span>`;
 return `<button type="button" class="replied" data-colour="${answerColour(first)}" data-replied="${esc(JSON.stringify(list.map(a=>[a.taskId,a.id])))}" aria-label="${words}" title="${words}">${messageActionIcon('reply')}${where}${list.length>1?`<span class="replied-count" data-colour="${answerColour(other)}">${list.length}</span>`:''}</button>`;
}
function betaReplyHeader(r:Reply,own:boolean,quietTo=false):string{
 const model=r.model&&r.model.toLowerCase()!==r.author.toLowerCase()?' · '+esc(r.model):'';
 return `<header><span class="message-author">${own?`${participantAvatar(ownerShown())}<span class="author-name">${SELF}${model}</span>`:byline(agentShown(r.gid),r.author,model)}</span>${sentTo(r.to,r.taskId,undefined,quietTo)}</header>`;
}
function connectionReplyCard(r:Reply,answered:{id:string;author:string;text:string;sources:string[];shown:Shown|undefined}|undefined,thread?:{done:boolean},run?:Run):string{
 const own=ownReply(r),beta=true,quoted=beta&&answered?replyQuote(r.text,answered.sources):null;
 return `<article class="conversation-message connection-reply ${own?'message-local':'message-remote'}" data-connection-reply="${esc(r.id)}"${runAttributes(run)}${run?' tabindex="-1"':''}>${beta?betaReplyHeader(r,own,run?.quietTo):`<header><span class="message-author">${esc(own?SELF:r.author)}${r.model?' · '+esc(r.model):''}</span><span class="connection-reply-origin">Agent connection reply · ${localTime(r.createdAt)}</span></header>`}${answered===undefined||justAbove(answered.id,quoted?.quote,run)?'':beta?`<button type="button" class="reply-context native-quote-preview" data-native-quote="${esc(answered.id)}" aria-description="Go to the original message">${replyLine(answered.author,quoted?.quote||firstLine(answered.text),answered.shown)}</button>`:`<p class="reply-context">Reply to: ${esc(answered.text)}</p>`}<div class="message-text">${longBody(local.workspace,r.id,quoted?.body??r.text)}</div>${moreButton(r.id,quoted?.body??r.text)}${intentExtras(r.text,!own,r.taskId,r.id,r.createdAt)}${own?answeredNote(r.id):''}${beta?finishedChoice(r.taskId,r.id):''}${messageMeta(r.createdAt,run,r.taskId)}${run?.replied??''}${globalThis.TASKANDEYE_HOSTED?messageActions(`<button class="reply-message" data-reply-connection="${esc(r.id)}" aria-label="Reply" title="Reply">${messageActionIcon('reply')}${actionLabel('Reply')}</button>${copyMessage(r.id)}${makeTask(r.id,quoted?.body??r.text)}${thread?threadDone(r.id,thread.done,true):''}`):''}</article>`;
}
// Beta: who a message here goes to, shown only where it follows from what is saved: the author replied to, else the
// agent the task is assigned to, else the one other author on its thread, else the agent that added the task, else the agent whose
// connection covers the task (nearest scope above it, else the whole workspace).
function recipient(w:Workspace,taskId:string,target:string|null,replies:Reply[]):string|null {
  if(target&&target!==SELF)return target;
  return defaultRecipient(w,connectedGrants(),w.tasks.find(t=>t.id===taskId)!,replies.filter(r=>!ownReply(r)).map(r=>r.author));
}
// done: the task's Done button, first in the message box's row on a phone, or '' where it is beside the title.
export type Conversation={body:string;composer:(done:string)=>string;holdsDone:boolean;empty:boolean};
globalThis.document?.addEventListener?.('click',e=>{
  const button=e.target instanceof Element?e.target.closest<HTMLElement>('[data-message-copy]'):null;if(!button)return;
  const id=button.dataset.messageCopy!,m=local.workspace.messages?.find(m=>m.id===id),text=m?messageText(m):allConnectionReplies().find(r=>r.id===id)?.text;
  if(text!==undefined)copyText(text,button);
});
export function conversationPanel(taskId: string, routeChanged: boolean): Conversation {
 collapseOnTaskChange(taskId);
  const w = local.workspace, held = new Set(connectionReplies(taskId).map(r=>r.id)), task = (w.messages ?? []).filter(m=>m.taskId===taskId).sort((a,b)=>a.createdAt-b.createdAt), all = task.filter(m=>!held.has(m.id)&&!(messageDeleted(m))), draft = draftFor(w,taskId);
  const key = messageKey(w.id,taskId), buffer = draftBuffers.get(key);
  const forcedBatch=inNativeMode()&&nativeBatchComposerForced({workspaceId:w.id,view:workspaceView});
  const composerMode=inNativeMode()?(forcedBatch||nativeBatchSelected?'batch':'task'):conversationComposerMode(w,taskId,buffer?.text??draft?.text??'');
  if (conversationTask!==key) { setConversationTask(key); setConversationPage(-1); setShowArchived(false); opened=openedLines.get(key)??new Set(); openedLines.delete(key); openedLines.set(key,opened); if(openedLines.size>50)openedLines.delete(openedLines.keys().next().value!); picked={ids:new Set(),anchor:null,touch:false}; }
  const route = readTaskLink(location.hash,local.workspace), target = route.kind==='task' ? route.messageId : undefined;
  if(routeChanged && target && all.some(m=>m.id===target && isMessageArchived(m,w))) setShowArchived(true);
  // A conversation marked done stays where it is, agent replies included, until a reply reopens it: in the beta as one line,
  // elsewhere folded away with archived messages. A deleted message still holds its conversation together, so deleting the
  // first one leaves the rest done.
  const allReplies=connectionReplies(taskId),items=[...task.filter(m=>!held.has(m.id)),...allReplies],roots=threadRoots(items);
  const doneRoots=new Set(doneThreads(items,[...(w.threadsDone??[]).filter(d=>d.taskId===taskId&&!held.has(d.rootId)),...connectionThreadMarks(taskId)]).map(d=>d.rootId)),folded=(id:string)=>false;
  const flags=personalMessageFlags(core,w),closed=nativeReplyClosedIDs(w,taskId,flags,all),hidden=(m:Message)=>isMessageArchived(m,w)||closed.has(m.id)||folded(m.id);
  const byId = new Map(task.map(m=>[m.id,m])),archivedPost=(id:string)=>{const copy=byId.get(id);return !!copy&&isMessageArchived(copy,w);};
  const replyHidden=(r:Reply)=>folded(r.id)||(archivedPost(r.id));
  // The message a quote or an arrow goes to, or a link: its page, the archive and the line it is in are shown.
  const sought=flashing?.scroll&&flashing.until>Date.now()?flashing.id:routeChanged?target:undefined;
  // A link into a done conversation leaves it folded; the clock that holds it, or in the beta its line, is marked instead.
  if(sought&&(all.some(m=>m.id===sought&&hidden(m)&&!folded(m.id))||allReplies.some(r=>r.id===sought&&replyHidden(r)&&!folded(r.id))))setShowArchived(true);
  const linkFolded=!showArchived&&!!target&&[...all,...allReplies].some(m=>m.id===target&&folded(m.id));
  const archived=all.filter(hidden).length+allReplies.filter(replyHidden).length,visible=showArchived?all:all.filter(m=>!hidden(m)),pages=Math.max(1,Math.ceil(visible.length/50));
  if (conversationPage<0 || conversationPage>=pages) setConversationPage(pages-1);
  if (sought) { const index=visible.findIndex(m=>m.id===sought),post=index<0?allReplies.find(r=>r.id===sought):undefined; if(index>=0||post) setConversationPage(Math.floor(Math.max(0,post?visible.filter(m=>m.createdAt<=post.createdAt).length-1:index)/50)); }
  const shown = visible.slice(conversationPage*50,conversationPage*50+50);
  const editing=(!inNativeMode())?editingOn(taskId,all.filter(m=>m.withdrawnAt===undefined)):null;
  const original = !editing&&draft?.replyTo ? byId.get(draft.replyTo)??w.messages?.find(m=>m.id===draft.replyTo) : undefined;
  // The beta puts every message at its own time, the latest last; a reply only quotes what it answers. Elsewhere connection
  // replies follow the message or reply they answer, and the rest take their place by time among the messages, on the page
  // whose time span holds them.
  const replies=showArchived?allReplies:allReplies.filter(r=>!replyHidden(r));
  const answered=(r:Reply)=>{if(r.replyTo===null)return undefined;const m=byId.get(r.replyTo),x=allReplies.find(x=>x.id===r.replyTo);return m?{id:m.id,author:nativeQuoteAuthor(m),text:messagePreview(m),sources:quoteSources(w,m.id),shown:writerShown(m.id,taskId,m.author==='local'||nativeHumanMessage(w,m))}:x?{id:x.id,author:ownReply(x)?SELF:x.author,text:x.text.slice(0,240),sources:[x.text],shown:ownReply(x)?ownerShown():agentShown(x.gid)}:undefined;};
  // Each message in the order shown, placed for the beta's bubbles; its card is drawn once its run is known.
  // members: a done conversation's line's messages.
  type Entry=Placed&{id:string;own:boolean;face:string;said:Said;mark:Mark;quietTo:boolean;pick?:string[]|undefined;members?:string[];help?:true;html:(run?:Run)=>string};
  const base=new Set(local.syncBound?(local.base?.workspace.messages??[]).map(m=>m.id):[]),sent=(m:Message)=>base.has(m.id),inFlight=new Set((local.outgoing?.workspace.messages??[]).map(m=>m.id));
  const service=local.syncBound||!!local.syncScope||!!globalThis.TASKANDEYE_HOSTED,failing=service&&(saveFailure!=null||hostedFailing()||conflictWaiting()),saysDelivery=!inNativeMode()&&!w.nativeImport&&!(service&&!local.syncBound);
  const moveKey=(f:MovedFrom|undefined)=>f&&JSON.stringify([f.taskId,f.at,f.by]);
  const evidence=[...allReplies.filter(r=>!ownReply(r)).map(r=>({agent:personaOf(r.author),at:r.createdAt,move:moveKey(byId.get(r.id)?.movedFrom)})),...all.filter(m=>agentOf(m.author)).map(m=>({agent:m.assistant?'assistant':agentOf(m.author),at:m.createdAt,move:moveKey(m.movedFrom)}))];
  // The recipient a message here usually has, as the composer derives it: a message to it, or to no one, names no one.
  const usualName=recipient(w,taskId,null,[...allReplies,...all.filter(m=>agentOf(m.author)&&!m.assistant).map(m=>({...m,author:nativeQuoteAuthor(m)}))]),usualAgent=Object.keys(AGENT_PERSONAS).find(p=>AGENT_PERSONAS[p]===usualName);
  const usualTo=usualAgent?usualRecipient(w,connectedGrants(),taskId,usualAgent):undefined,quiet=(own:boolean,to:MessageRecipient|undefined)=>!to||(own&&usualAgent?to===usualTo||to===`agent:${usualAgent}`:to==='owner');
  const markOf=(at:number,to:MessageRecipient|undefined,synced:boolean,moved?:MovedFrom,sending=false)=>{
    const since=moved?evidence.filter(e=>e.at>moved.at||e.move===moveKey(moved)):evidence,reader=to==='owner'?'owner':undefined;
    return deliveryMark(synced,sendFailed(failing,sending,conflictWaiting()),taken(at,to===undefined?usualAgent:to==='owner'?undefined:to===ASSISTANT?'assistant':recipientOf(to)?.persona??null,since)||readBy(w,taskId,'owner',reader,moved?Math.max(at,moved.at):at)||!!moved&&readBy(w,moved.taskId,'owner',reader,at));
  };
  // An agent's no_reply receipt is a tick of its own, and a message still waiting for a reply is never ticked as read: the tick and
  // the Waiting badge never say two things about one message. What waits is worked out once for the page.
  const waitingNow=awaitingIds(),tick=(id:string,mark:Mark):Mark=>mark==='read'||mark==='delivered'?noReplyReceipt(id)?'noreply':mark==='read'&&waitingNow.has(id)?'delivered':mark:mark;
  const replyEntry=(r:Reply):Entry=>({id:r.id,own:ownReply(r),face:avatar(r.author,ownReply(r)?ownerShown():agentShown(r.gid)),said:{author:ownReply(r)?SELF:agentShown(r.gid)?.name??r.author,text:(answered(r)&&replyQuote(r.text,answered(r)!.sources)?.body)||r.text},side:ownReply(r)?'own':statusPost(r.author,r.text)?'system':'other',sender:ownReply(r)?SELF:agentShown(r.gid)?.name??r.author,to:r.to,at:r.createdAt,mark:ownReply(r)?tick(r.id,markOf(r.createdAt,r.to,true,byId.get(r.id)?.movedFrom)):'',quietTo:quiet(ownReply(r),r.to),html:run=>connectionReplyCard(r,answered(r),(r.replyTo===null)?{done:doneRoots.has(r.id)}:undefined,run)});
  const card=(r:Reply):Entry[]=>[replyEntry(r)];
  // A message starts a conversation here when it answers nothing on this task: nothing, or, moved, a message elsewhere.
  const startsHere=(m:Message)=>m.replyTo===null||!byId.has(m.replyTo)&&!allReplies.some(r=>r.id===m.replyTo);
  const tree=(m:Message):Entry[]=>{
    const own=m.author==='local'||nativeHumanMessage(w,m),sender=nativeQuoteAuthor(m);
    return [{id:m.id,own,face:avatar(sender,writerShown(m.id,taskId,own)),said:{author:sender,text:m.withdrawnAt!==undefined?'Deleted message':(m.replyTo&&replyQuote(messageText(m),quoteSources(w,m.replyTo))?.body)||messageText(m)},side:own?'own':agentOf(m.author)&&statusPost(sender,messageText(m))?'system':'other',sender,to:m.to,at:m.createdAt,mark:own&&!isDiary(m)&&saysDelivery&&m.withdrawnAt===undefined?tick(m.id,markOf(m.revisions?.at(-1)?.createdAt??m.createdAt,m.to,service?sent(m):true,m.movedFrom,inFlight.has(m.id))):'',quietTo:quiet(own,m.to),html:run=>messageCard(w,m,taskId,target,byId,(startsHere(m))&&!isDiary(m)?{done:doneRoots.has(m.id)}:undefined,run)},...([])];
  };
  const beta=true,from=conversationPage===0?-Infinity:shown[0]?.createdAt??-Infinity,until=visible[(conversationPage+1)*50]?.createdAt??Infinity;
  const loose=replies.filter(r=>(r.createdAt>=from)&&r.createdAt<until).sort((a,b)=>a.createdAt-b.createdAt);
  const before=(t:number)=>{const due=[];while(loose.length&&loose[0]!.createdAt<t)due.push(loose.shift()!);return due.flatMap(card);};
  const drawn=shown.flatMap(m=>[...before(m.createdAt),...tree(m)]).concat(before(Infinity));
  // What was asked of Help here, and its answers, each at its own time.
  if(beta&&!inNativeMode())for(const x of helpCards(w,taskId))if(x.at>=from&&x.at<until){
    const at=drawn.findIndex(e=>e.at>x.at);
    drawn.splice(at<0?drawn.length:at,0,{id:x.id,own:x.own,face:'',said:{author:x.from,text:x.text},side:x.own?'own':'other',sender:x.from,at:x.at,mark:'',quietTo:true,help:true,html:run=>x.html(`${participantAvatar(ownerShown())}<span class="author-name">You</span>`,messageMeta(x.at,run,taskId))});
  }
  const joinedIn=threadOf(beta?w.tasks.find(t=>t.id===taskId)?.joinedThreads:undefined),lead=new Map<string,string>();
  for(const {id} of [...items].sort((a,b)=>a.createdAt-b.createdAt))if(doneRoots.has(id)&&!lead.has(joinedIn(id)))lead.set(joinedIn(id),id);
  doneNow=doneRoots;threadNow=joinedIn;
  const rootIn=(e:{id:string})=>{const root=roots.get(e.id)!;return doneRoots.has(root)?lead.get(joinedIn(root))!:root;},whole=new Map<string,Entry[]>(),groups=new Map<string,Entry[]>(),denials=denialIds(w,taskId);
  const fold=(e:Entry):Entry[]=>denials.has(e.id)?[{...e,side:'system',mark:'',quietTo:true,html:run=>denialLine(e.id,e.face,e.sender,e.said.text,denialsOpen.has(e.id),run?.after===denials.get(e.id)!.id?'':firstLine(denials.get(e.id)!.text))},...denialsOpen.has(e.id)?[e]:[]]:[e];
  for(const e of [...visible.flatMap(tree),...replies.map(replyEntry)].sort((a,b)=>a.at-b.at))if(doneRoots.has(rootIn(e)))whole.set(rootIn(e),[...whole.get(rootIn(e))??[],e]);
for(const e of drawn)if(!e.help&&whole.has(rootIn(e)))groups.set(rootIn(e),[...groups.get(rootIn(e))??[],e]);
  rootOf=roots;
  // A link to a message in a done conversation opens its line, so the message shows and the link lands on it.
  if(sought&&groups.has(rootIn({id:sought})))opened.add(rootIn({id:sought}));
  if(sought&&denials.has(sought))denialsOpen.add(sought);
  lineWords=new Map([...whole].map(([root,g])=>[root,g.map(e=>e.said)]));
  lineOf=new Map([...groups].filter(([root])=>!opened.has(root)).flatMap(([root,g])=>g.map(e=>[e.id,root] as const)));
  const coverable=(ids:string[])=>ids.length&&ids.every(id=>byId.has(id))?ids:undefined;
  // Its first words: its first message's, archived or not; where that was deleted, the first that shows.
  const firstWords=(root:string,g:Entry[])=>{const r=allReplies.find(x=>x.id===root),m=byId.get(root);return r?replyEntry(r).said.text:m&&!messageDeleted(m)?tree(m)[0]!.said.text:g[0]!.said.text;};
  const entries=drawn.flatMap((e):Entry[]=>{
    const root=e.help?'':rootIn(e),g=groups.get(root);if(!g)return [{...e,pick:coverable([e.id])}];
    if(g[0]!==e)return [];
    const conv=whole.get(root)!,first=firstWords(root,conv),latest=conv.at(-1)!,open=opened.has(root),reopen=open&&!drawn.some(x=>x.id===root)?threadDone(root,true,allReplies.some(r=>r.id===root)):'',several=new Set(conv.map(x=>roots.get(x.id))).size,split=open&&several>1?`<button type="button" class="thread-split" data-thread-split="${esc(root)}" title="Back into ${several} conversations">Split</button>`:'';
    const line:Entry={id:root,own:latest.own,face:'',said:{author:'',text:first},side:'system',sender:'',at:e.at,mark:'',quietTo:true,members:conv.map(x=>x.id),html:()=>threadLine(root,first,[...new Map(conv.map(x=>[x.sender,x.face])).values()],conv.map(x=>x.id),latest.own,open,!open&&!!target&&g.some(x=>x.id===target),coverable(conv.map(x=>x.id)),split+reopen)};
    return [line,...open?g.map(x=>({...x,pick:coverable([x.id])})):[]];
  }).flatMap(fold);
  const starts=runStarts(entries),days=dayStarts(entries);
  const holder=(conversationPage===pages-1)?heldBy(taskId):null,busy=holder?holder.agent:null,busyGrant=holder?.gid,lastPost=Math.max(-Infinity,...evidence.filter(x=>x.agent===busy).map(x=>x.at));
  const carrier=busy?entries.reduce((c,e,i)=>e.side==='own'&&e.at>lastPost&&(e.mark==='delivered'||e.mark==='read')&&(e.to===undefined?usualAgent:e.to==='owner'?undefined:recipientOf(e.to)?.persona)===busy&&(e.to===undefined||e.to==='owner'||!busyGrant||(recipientOf(e.to)?.gid??busyGrant)===busyGrant)&&(c<0||e.at>=entries[c]!.at)?i:c,-1):-1;
  if(carrier>=0)entries[carrier]!.mark=deliveryMark(true,failing,entries[carrier]!.mark==='read',holder!.working,!holder!.working);
  const movesNamed=new Set<string>(),moved=(e:Entry)=>{for(const id of e.members??[e.id]){const f=byId.get(id)?.movedFrom,key=f&&JSON.stringify([f.taskId,f.at,f.by]);if(!f||movesNamed.has(key!))continue;movesNamed.add(key!);return movedLine(w,f);}return '';};
  const colour=participant(w,'owner')?.colour,above=(i:number)=>{const e=entries[i-1];return e&&!e.members&&e.side!=='system'?e.id:undefined;};
  // Worked out once for this drawing. An answer from someone else says a message was read, so the arrow stands for its ✓, and for its ○
  // once it waits for nothing more.
  const posts=new Map(beta?[...allConnectionReplies(),...allReplies].map(r=>[r.id,r] as const):[]),repliesOf=beta?repliesByMessage<Message|Reply>([...posts.values(),...(w.messages??[]).filter(m=>!posts.has(m.id))]):new Map<string,(Message|Reply)[]>();
  const answers=entries.map(e=>beta&&!e.members?answersTo(w,e.id,repliesOf.get(e.id)??[],posts):[]),markShown=(e:Entry,i:number):Mark=>answers[i]!.some(a=>a.who!==SELF)&&(e.mark==='read'||e.mark==='delivered'&&!waitingNow.has(e.id))?'':e.mark;
  const list=entries.map((e,i)=>(days[i]?`<p class="message-day">${esc(dayLabel(e.at))}</p>`:'')+moved(e)+e.html({replied:repliedArrow(w,taskId,answers[i]!),side:e.side,start:starts[i]!,mark:markShown(e,i),quietTo:e.quietTo,after:above(i),colour:e.side==='own'?colour:undefined,pick:e.pick})).join('')+(beta?helpHello(w,taskId):''),panels=nativeAmendmentPanel(taskId)+nativeMessagePanel(taskId)+personalPanel(taskId)+messageHistory(taskId,all)+(beta&&!inNativeMode()?'':messageEditor(taskId,all));
  // The beta drops an empty conversation, so the composer sits under the card's one rule.
  const typing=conversationPage===pages-1?workingRow(taskId,carrier>=0):'',empty=(!list)&&!typing&&!panels&&!archived&&!showArchived&&pages===1&&!w.personal;
  const aim=beta&&!editing?aimFor(w.id,taskId):null,aimed=aim&&!original?allReplies.find(r=>r.id===aim.id):undefined;
  const to=beta?recipient(w,taskId,original&&!original.assistant?nativeQuoteAuthor(original):aimed?(ownReply(aimed)?SELF:aimed.author):null,[...allReplies,...all.filter(m=>agentOf(m.author)&&!m.assistant).map(m=>({...m,author:nativeQuoteAuthor(m)}))]):null;
  const persona=to===null?undefined:Object.keys(AGENT_PERSONAS).find(p=>AGENT_PERSONAS[p]===to);
  const grants=connectedGrants(),replied=persona&&aimed&&!ownReply(aimed)&&aimed.gid?`agent:${persona}#${aimed.gid}` as MessageRecipient:undefined;
  const talk=original??(aimed?undefined:[...all.filter(m=>m.withdrawnAt===undefined&&!isDiary(m)),...allReplies].reduce<Message|Reply|undefined>((a,b)=>a&&a.createdAt>b.createdAt?a:b,undefined)),withAssistant=beta&&assistantOffered()&&!!talk&&('assistant' in talk||talk.to===ASSISTANT);
  const inDiary=to===null&&diaryTask(w)?.id===taskId&&!editing&&!original&&!aimed;
  const derivedToValue:MessageRecipient|undefined=inDiary?'diary':withAssistant?ASSISTANT:to===null?'owner':persona?(replied&&recipientChoices(w,grants,taskId,[persona]).includes(replied)?replied:usualRecipient(w,grants,taskId,persona)):undefined,toValue=(editing?(editTo?.message===editing.m.id?editTo.to:editing.m.to):chosenTo(w.id,taskId))??derivedToValue;
  const choices=beta&&toValue?toChoicesFor(w,taskId,!editing||canBeDiary(w,editing.m)):[];
  const toOptions=beta&&!inNativeMode()&&toValue&&(!editing||editing.m.author==='local')?[...new Set<MessageRecipient>([...choices.filter(o=>!recipientOf(o)),...assistantOffered()?[ASSISTANT]:[],...choices,derivedToValue??'owner',toValue])]:[];
  derivedTo={workspace:w.id,task:taskId,to:derivedToValue};
  // Help answers a question typed here, so it is no choice for a reply or an edit.
  const canAsk=beta&&toOptions.length>0&&!editing&&!answering(w.id,taskId),asking=canAsk&&askingHelp(w.id,taskId),shownChoices:Choice[]=canAsk?withHelp(toOptions):toOptions,shownChoice:Choice|undefined=asking?'help':toValue;
  if(!canAsk&&askingHelp(w.id,taskId))setAskingHelp(w.id,taskId,false);
  const saved=savedRecipient(toValue,toOptions.filter(o=>o!=='diary').length,workedWithClaude(w));
  shownTo=saved?{workspace:w.id,task:taskId,to:saved}:null;
  // Live is offered while the message goes to an agent, and stays to be switched off while it is on.
  const agentTo=toValue!==ASSISTANT&&recipientOf(toValue)!==null;
  const live=asking?'':agentTo||liveOn(taskId)||focusOn()?`<button type="button" id="live-mode" class="conversation-icon" aria-pressed="${liveOn(taskId)||breaksIn(taskId)}" aria-label="${focusOn()?'Urgent: waiting for the reply, and it breaks into your focus':'Live: waiting for the reply'}" title="${focusOn()?'Urgent: Next brings it first, even in a focus':'Live: Next brings the reply first'}">${LIVE}</button>`:'';
  const toShown=to===SELF?ownerShown():persona?personaShown(persona,taskId):undefined;
  const readers=toValue==='diary'&&!asking?readersHere(taskId):'',health=readers?{line:'',warning:`<p class="diary-readers" role="status" data-diary-readers>${esc(readers)}.</p>`}:beta&&!asking?toHealth(toValue,taskId):{line:'',warning:''},note=toValue==='owner'&&!asking,own=note||toValue==='diary'&&!asking,named=toOptions.some(o=>recipientOf(o)),toLine=(shownChoices.length>1?`<div class="reply-recipient"${own?' data-note':''}${named?'':' data-alone'} data-setting="agents" role="group" aria-label="To ${esc(recipientName(shownChoice!,taskId))}"><span class="to-word">To</span> ${recipientFace(shownChoice!,taskId)}${toSelect('message-to',shownChoices,shownChoice,'',taskId,true,true)}${health.line}${named?`<button type="button" id="to-me" class="to-me" aria-pressed="${note}" aria-keyshortcuts="Alt+M" title="${note?'To yourself, not sent to an AI. Press again to send to the agent':'Send this to yourself, not to an AI'} (${ME_KEYS})">${PI.person}<span>Myself</span></button>`:''}</div>`
    :to?`<p class="reply-recipient" data-setting="agents" aria-label="To ${esc(toShown?.name??to)}"><span class="to-word">To</span> ${avatar(to,toShown)}<span>${esc(toShown?.name??to)}</span>${health.line}</p>`:'')+health.warning;
  const cancel=beta?`<button type="button" id="cancel-reply" class="conversation-icon" aria-label="Remove reply target" title="Remove reply target">${CLOSE}</button>`:'<button type="button" id="cancel-reply">Remove reply target</button>';
  const replying=original?`<div class="draft-reply">${quoteContext(w,draft!,original,aim?.id===original.id?aim.quote:'')}${draft?.replyRevision&&draft.replyRevision!==messageRevision(original)?'<p role="status">The reply target has a newer revision. Review it and choose Reply again before saving. Your text is kept.</p>':''}${cancel}</div>`
    :aimed?`<div class="draft-reply"><p class="reply-context">${replyLine(ownReply(aimed)?SELF:aimed.author,aim!.quote||firstLine(aimed.text),ownReply(aimed)?ownerShown():agentShown(aimed.gid))}</p>${cancel}</div>`:'';
  return {body:`<section class="conversation${empty?' conversation-empty':''}" aria-label="Task conversation"${' id="messages-panel"'} data-shown-task="${esc(taskId)}"${entries.length?` data-newest="${entries.reduce((a,e)=>e.help?a:Math.max(a,e.at),denyNoticed(w,taskId))}"`:''}><header class="conversation-heading">${'<div class="message-pick-bar" role="toolbar" aria-label="Chosen messages" hidden></div>'}<div class="conversation-title">${''}${archived||showArchived?`<button id="toggle-archived" class="conversation-icon" type="button" aria-pressed="${showArchived}" aria-controls="conversation-messages" aria-label="Show archived messages" title="Show archived messages"${linkFolded?' data-holds-link':''}>${CLOCK}</button>`:''}</div></header>${(!w.personal)?'':`<p class="conversation-participants">${w.personal?.importedAgentId?(SELF+' · Agent'):w.personal?'You · Local fixture agent':SELF}</p>`}
    ${pages>1 ? `<div class="tool-actions"><button id="messages-older" ${conversationPage===0?'disabled':''}>Older messages</button><span>Page ${conversationPage+1} of ${pages}</span><button id="messages-newer" ${conversationPage===pages-1?'disabled':''}>Newer messages</button></div>` : ''}
    <div class="message-list" id="conversation-messages"${(namesShown(entries))?' data-names':''}>${list || ('')}${typing}</div>
    <div id="message-context-menu" class="message-context-menu" role="menu" aria-label="Message actions" popover="auto"></div>
    <div id="message-move-popover" class="message-move-popover" role="dialog" aria-label="Move to another task" popover="auto"></div>
    ${AGAIN_POPUP}
    <section id="native-quote-popover" class="native-quote-popover" popover="auto" role="dialog" aria-label="Original message" tabindex="-1"${''}></section>${panels}
    </section>`,empty:!!empty,holdsDone:(phone())&&messagesShown()&&!inNativeMode()&&composerMode!=='batch',composer:done=>(inNativeMode()?forcedBatch?'':`<div class="reply-composer-mode" role="group" aria-label="Reply composer mode"><button id="composer-batch" aria-pressed="${nativeBatchSelected}" ${w.editDrafts?.length?'disabled':''}>Batch</button><button id="composer-task" aria-pressed="${!nativeBatchSelected}" ${w.editDrafts?.length?'disabled':''}>This task</button></div>`:composerPicker(w))+(composerMode==='batch'?(inNativeMode()?nativeBatchComposer({workspaceId:w.id,view:workspaceView,selectedID:taskId,visibleHead:nativeNodeHead(taskId)}):batchComposer(w)):editing?editBox(editing,done,toLine,!inNativeMode()&&agentTo):`<form id="message-form" data-conversation-workspace="${esc(w.id)}" data-conversation-task="${esc(taskId)}"${boxOpen===taskId?' data-open':''}>${toValue==='diary'&&!asking?diaryQuestion():''}${replying}${done}${toLine}${toValue===ASSISTANT&&!asking?assistantModels():(!inNativeMode())&&toValue!==undefined&&toValue!=='diary'&&!asking?replyChoice(choiceHere(w.id,taskId,buffer?.text??draft?.text??''),recipientOf(toValue)!==null,recipientName(toValue,taskId,false)):''}${RESIZE}<label${beta?ownColour(w):''}>${beta?'<span class="visually-hidden">Message</span>':'Message'}<textarea id="message-draft" data-conversation-workspace="${esc(w.id)}" data-conversation-task="${esc(taskId)}" rows="3" placeholder="${asking?'Ask Help about Task&amp;I':'Message'}">${esc(buffer?.text ?? draft?.text ?? '')}</textarea>${beta?LOOK:''}</label>${inNativeMode()?'':draftImages(draft?.images)}${inNativeMode()?'':attachStatus(taskId)}<p id="draft-status" role="status">${''}</p><div class="message-form-actions">${`<button type="submit" class="primary post-message" aria-label="Post" title="Post" ${sendingMessage?'disabled':''}>${SEND}</button><button type="button" id="post-next" class="primary post-message" aria-label="Next" title="Next" data-send="Send and next (${applePlatform()?'⌘Return':'Ctrl+Enter'})" aria-keyshortcuts="${applePlatform()?'Meta':'Control'}+Enter"${!asking&&toSend(taskId,buffer?.text??draft?.text??'')?' data-sends=""':''}><svg class="next-up" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 17V4M4.5 9.5 10 4l5.5 5.5"/></svg>${NEXT_GLYPH}</button>${live}`}${inNativeMode()||w.nativeLive||asking?'':`<input type="file" id="message-image-input" class="visually-hidden" tabindex="-1" aria-hidden="true" aria-label="Add image" accept="${IMAGE_ACCEPT}" multiple>`}</div></form>`)};
}
export function bindPersonal():void {
  on('enable-personal','click',async()=>{await viewCommit(current=>enablePersonalFixture(current.workspace)?{...current,dirty:true}:null,true);render();});
  on('personal-assignment','change',async e=>{const value=(e.target as HTMLSelectElement).value,id=selected!;await viewCommit(current=>{const p=current.workspace.personal,t=current.workspace.tasks.find(t=>t.id===id);if(!p||!t)throw new Error('Personal task unavailable.');const before=current.workspace.nativeCapacity?structuredClone(current.workspace):null;t.assignedActorId=value==='human'?p.humanId:value==='fixture'?p.fixtureId:value==='imported'?p.importedAgentId:null;if(before)trackNativeTaskSave(before,current.workspace,id);return {...current,dirty:true};},true);render();});
  on('fixture-question-form','submit',async()=>{const text=(document.getElementById('fixture-question') as HTMLTextAreaElement).value,id=selected!;let saved='';await viewCommit(current=>{saved=appendFixtureQuestion(current.workspace,id,text).id;return {...current,dirty:true};},true);selectTask(id,saved);});
  document.querySelectorAll<HTMLButtonElement>('[data-revise-fixture]').forEach(button=>{
    const wid=local.workspace.id,view=workspaceView,m=local.workspace.messages!.find(m=>m.id===button.dataset.reviseFixture)!,revision=messageRevision(m),text=messageText(m);
    button.onclick=()=>{if(!button.isConnected||button.disabled)return;const proposed=prompt('New local fixture revision (retains history):',text);if(proposed===null||proposed===text)return;button.disabled=true;void commit(current=>{if(current.workspace.id!==wid)throw new Error('Workspace changed.');reviseFixtureQuestion(current.workspace,m.id,proposed,revision);return {...current,dirty:true};},true,{view}).then(()=>render()).catch(error).finally(reenable(button));};
  });
}
// The words sent stand at the end of the conversation at the press, plain, until the drawing that follows the save has the message itself. The
// box keeps them until then, so a send that fails loses nothing.
function showSending(text:string):void{
  const list=document.getElementById('conversation-messages');if(!list)return;
  const card=document.createElement('div'),words=document.createElement('div');card.dataset.side='own';card.dataset.sending='';words.textContent=text;card.append(words);
  list.closest('.conversation')?.classList.remove('conversation-empty');beforeRender();list.append(card);afterRender('sending');
}
// Beta: Reply keeps the words chosen in that message. A press can clear the selection before the click, so it is read
// as the press starts too.
function quoteOnPress(button:HTMLButtonElement):()=>string {
  const card=button.closest('.conversation-message');let pressed='';
  if(!card)return ()=>'';
  button.onpointerdown=()=>{pressed=chosenIn(card);};
  return ()=>chosenIn(card)||pressed;
}
// Beta: a quote above a reply goes to the message it quotes, which flashes; one hidden by archiving, a done conversation or
// another page is revealed first by the message link every message has.
let flashing:{id:string;until:number;scroll:boolean}|null=null,quoteTimer:ReturnType<typeof setTimeout>|undefined;
const cardOf=(id:string)=>document.querySelector<HTMLElement>(`[data-message="${CSS.escape(id)}"],[data-connection-reply="${CSS.escape(id)}"]`);
// A redraw during the flash puts it back on the redrawn message for what is left of it.
function showFlash():void {
  if(!flashing)return;
  const left=flashing.until-Date.now(),card=cardOf(flashing.id);
  if(left<=0){flashing=null;return;}
  if(!card)return;
  if(flashing.scroll){flashing.scroll=false;revealContent(card,'nearest','quote-flash');focusField(card,'quote-flash');}
  card.dataset.flash='';setTimeout(()=>delete card.dataset.flash,left);
}
// from: the message left, which Back returns to. False where there is nothing to go to.
function jumpTo(id:string,from:string|undefined):boolean {
  const w=local.workspace,m=w.messages?.find(m=>m.id===id&&!messageDeleted(m)),taskId=([...allConnectionReplies(),...connectionReplies(selected!)].find(r=>r.id===id)??m)?.taskId;
  if(taskId===undefined){message('That message is no longer here.');return false;}
  const go=()=>{flashing={id,until:Date.now()+1600,scroll:true};};go();
  if(taskId!==selected){selectTask(taskId,m&&id);go();showFlash();return true;}
  openWithin(taskId,{from,to:id});
  const back=document.getElementById('task-back');
  if(!back||!cardOf(id)){render();return true;}
  for(const name of ['aria-label','title'])back.setAttribute(name,'Back to the message');
  document.getElementById('task-forward')?.remove();showFlash();return true;
}
// The line under the title that says an agent needs an answer (task-view.ts): to what it asked, bringing hidden messages back for this task.
globalThis.document?.addEventListener?.('click',event=>{
  const id=(event.target as Element).closest?.<HTMLElement>('[data-why-message]')?.dataset.whyMessage;if(id){reveal('messages');jumpTo(id,undefined);}
});
// Back or Forward inside a task (task-history.ts): the message is shown as it was read, with the focus on it.
export function backWithin(id:string|undefined,place:KeptPlace|undefined):void {
  if(id!==undefined)flashing={id,until:Date.now()+1600,scroll:true};
  render();if(place)returnTo(place,'history');
}
// The arrow goes to the first reply; with several, a notice says which of them shows and has Next for the one after.
function goToReply(from:string,list:readonly (readonly [string,string|null])[],at:number):void {
  const [task,id]=list[at]!;message('');
  if(id===null)selectTask(task);else if(!jumpTo(id,from))return;
  if(list.length<2)return;
  const actions=document.createElement('div'),next=document.createElement('button');
  actions.className='next-prompt-actions';next.type='button';next.textContent='Next reply';if(at+1<list.length)actions.append(next);
  next.onclick=()=>goToReply(from,list,at+1);
  message(`Reply ${at+1} of ${list.length}`,{actions,ms:15000});
}
const messageOf=(e:Element):string|undefined=>{const card=e.closest<HTMLElement>('.conversation-message');return card?.dataset.message??card?.dataset.connectionReply;};
// The popover closes once neither the quote that opened it nor the popover is under the pointer or holds focus.
function settleQuote():void {
  clearTimeout(quoteTimer);
  quoteTimer=setTimeout(()=>{const popup=document.getElementById('native-quote-popover');if(popup?.matches(':popover-open')&&!popup.matches(':hover')&&!popup.contains(document.activeElement)&&!document.querySelector('.quote-anchor:is(:hover,:focus-visible)'))popup.hidePopover();},200);
}
function sentAway(workspaceId:string,taskId:string,messageId:string):void {
  const actions=document.createElement('div'),show=document.createElement('button');
  actions.className='next-prompt-actions';show.type='button';show.textContent='Show';actions.append(show);
  show.onclick=()=>{message('');if(local.workspace.id===workspaceId&&local.workspace.tasks.some(t=>t.id===taskId))selectTask(taskId,messageId);};
  message(`Sent on “${local.workspace.tasks.find(t=>t.id===taskId)?.title||'Untitled task'}”.`,{actions,ms:10000});
}
const CANNOT_PICK='An agent’s post not yet saved here can’t be archived.';
// Beta: what a press inside a message keeps for itself: links, its controls and pictures, the quote, the popovers.
const PICK_SKIPS='a,button,input,select,textarea,label,summary,img,[popover]';
const unitOf=(e:HTMLElement):string[]=>e.dataset.pick?JSON.parse(e.dataset.pick) as string[]:[];
const pickUnits=()=>[...document.querySelectorAll<HTMLElement>('#conversation-messages>[data-pick]')];
function pickClick(e:MouseEvent,unit:HTMLElement):boolean{
 const ids=unitOf(unit),one=applePlatform()?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey;
 if(!ids.length){if(unit.hasAttribute('data-no-pick')&&(e.shiftKey&&!e.altKey||one||picked.touch)){message(CANNOT_PICK);return true;}return false;}
 if(e.shiftKey&&!e.altKey&&extendsWords(e,unit))return false;
 if(e.shiftKey&&!e.altKey){
  const units=pickUnits(),to=units.indexOf(unit),from=units.findIndex(u=>unitOf(u).includes(picked.anchor??''));
  picked.ids=toggleRange(picked.ids,units.map(unitOf),from<0?to:from,to);picked.anchor=ids[0]!;
  const rows=[...document.querySelectorAll<HTMLElement>('#conversation-messages>article')],a=rows.indexOf(units[from<0?to:from]!),b=rows.indexOf(unit);
  if(rows.slice(Math.min(a,b),Math.max(a,b)+1).some(u=>u.hasAttribute('data-no-pick')))message(CANNOT_PICK);
 }else if(one||picked.touch){picked.ids=toggleUnit(picked.ids,ids);picked.anchor=ids[0]!;}
 else return false;
 paintPicks();return true;
}
// Shift-click chooses messages, not the text between them, unless it extends words selected in the same message: a selection
// already there, or one begun there and the click on its words.
const extendsWords=(e:MouseEvent,unit:HTMLElement)=>{const s=getSelection();return !unit.classList.contains('thread-line')&&!!s?.anchorNode&&unit.contains(s.anchorNode)&&(!s.isCollapsed||onWords(e.clientX,e.clientY));};
const shiftPicks=(unit:HTMLElement)=>(e:MouseEvent)=>{if(e.shiftKey&&unit.dataset.pick&&!extendsWords(e,unit)&&(unit.classList.contains('thread-line')||!(e.target as Element).closest(PICK_SKIPS)))e.preventDefault();};
function longPress(target:HTMLElement,down:PointerEvent,then:()=>void):void{
 const press=new AbortController(),timer=setTimeout(()=>{press.abort();then();},500),stop=()=>{clearTimeout(timer);press.abort();};
 for(const type of ['pointerup','pointercancel'])target.addEventListener(type,stop,{signal:press.signal});
 target.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)>6)stop();},{signal:press.signal});
}
// Whether a point is on a letter: a long press there selects words to quote, as it always has, so it chooses nothing.
function onWords(x:number,y:number):boolean{
 const at=typeof document.caretRangeFromPoint==='function'?document.caretRangeFromPoint(x,y):null,node=at?.startContainer;
 if(!at||!(node instanceof Text))return false;
 const letters=document.createRange();letters.setStart(node,Math.max(0,at.startOffset-1));letters.setEnd(node,Math.min(node.length,at.startOffset+1));
 return [...letters.getClientRects()].some(r=>x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom);
}
function startTouchPick(unit:HTMLElement):void{
 const ids=unitOf(unit);picked.touch=true;
 if(!ids.every(id=>picked.ids.has(id)))picked.ids=toggleUnit(picked.ids,ids);
 picked.anchor=ids[0]!;paintPicks();
}
function endPicks():void{picked={ids:new Set(),anchor:picked.anchor,touch:false};paintPicks();}
// The bar over the conversation while messages are chosen: how many, Archive (or under the clock, where every one chosen is
// archived, Restore), Move to another task, and Cancel, which a touch screen's choosing calls Done.
function paintPicks():void{
 const bar=document.querySelector<HTMLElement>('.message-pick-bar'),list=document.getElementById('conversation-messages');if(!bar||!list)return;
 const units=pickUnits(),shown=new Set(units.flatMap(unitOf));
 picked.ids=new Set([...picked.ids].filter(id=>shown.has(id)));
 for(const unit of units)unit.toggleAttribute('data-picked',unitOf(unit).every(id=>picked.ids.has(id)));
 const on=picked.ids.size>0||picked.touch;list.toggleAttribute('data-picking',on);bar.hidden=!on;
 if(!on){bar.replaceChildren();return;}
 const {restore,acting}=chosenNow(),n=acting.length,label=`${restore?'Restore':'Archive'} ${n} message${n===1?'':'s'}`,m=savedChosen().length,moving=`Move ${m} message${m===1?'':'s'} to another task…`,chosenRoots=pickedRoots(),several=new Set(chosenRoots.map(threadNow)).size>1,open=chosenRoots.some(r=>!doneNow.has(r)),ticking=!open?'Join into one thread':several?'Mark done, as one thread':'Mark done',ending=picked.touch?'Done choosing messages':'Cancel choosing messages';
 bar.innerHTML=`<span class="message-pick-count" role="status">${picked.ids.size} selected</span><button type="button" class="conversation-icon" data-pick-done aria-label="${ticking}" title="${ticking}"${several||open?'':' disabled'}>${messageActionIcon('done')}</button><button type="button" class="conversation-icon" data-pick-act aria-label="${label}" title="${label}"${n?'':' disabled'}>${messageActionIcon(restore?'restore':'archive')}</button><button type="button" class="conversation-icon" data-pick-move aria-label="${moving}" title="${moving}"${m?'':' disabled'}>${messageActionIcon('move')}</button><button type="button" class="message-pick-end" title="${ending}" aria-label="${ending}">${picked.touch?'Done':'Cancel'}</button>`;
 // Resolved again as it is pressed, against what the task holds then: a sync may have changed it since the bar was drawn.
 bar.querySelector<HTMLButtonElement>('[data-pick-act]')!.onclick=e=>{const button=e.currentTarget as HTMLButtonElement,now=chosenNow();button.disabled=true;void archiveChosen(now.acting,!now.restore,shownAs(now.acting)).catch(error).finally(reenable(button));};
 bar.querySelector<HTMLButtonElement>('[data-pick-done]')!.onclick=e=>{const button=e.currentTarget as HTMLButtonElement;button.disabled=true;void tickTogether(pickedRoots()).catch(error).finally(reenable(button));};
 bar.querySelector<HTMLButtonElement>('[data-pick-move]')!.onclick=()=>openMove(savedChosen(),false);
 bar.querySelector<HTMLButtonElement>('.message-pick-end')!.onclick=endPicks;
}
// The conversations the chosen messages are in, by their first messages.
const pickedRoots=()=>[...new Set([...picked.ids].flatMap(id=>rootOf.get(id)??[]))];
const lineNow=(root:string)=>document.querySelector<HTMLElement>(`#conversation-messages>[data-thread-line="${CSS.escape(lineOf.get(root)??root)}"]`);
function noticeUndo(words:string,title:string,run:()=>Promise<void>):void{
 const actions=document.createElement('div'),undo=document.createElement('button');
 actions.className='next-prompt-actions';undo.type='button';undo.textContent='Undo';undo.title=title;undo.setAttribute('aria-label',title);actions.append(undo);
 undo.onclick=()=>{message('');void run().catch(error);};
 message(words,{actions,ms:10000});
}
const stillIn=(w:Workspace,id:string)=>{if(w.id!==id)throw new Error('The workspace changed. Nothing was changed.');};
const markPosts=async(task:string,roots:readonly string[],done:boolean)=>{for(const root of roots)await ownerPost(local.syncScope!,{action:'thread-done',root,task:postTask(task,root),done});};
async function tickTogether(roots:readonly string[]):Promise<void>{
 const workspaceId=local.workspace.id,task=selected!,held=new Set(connectionReplies(task).map(r=>r.id)),open=roots.filter(r=>!doneNow.has(r));
 if(!roots.length)return;
 if(open.some(r=>!held.has(r)&&agentStillLoading(r))){message(STILL_LOADING);return;}
 const theirs=open.filter(r=>held.has(r));await markPosts(task,theirs,true);
 let pairs:string[]=[];
 await viewCommit(current=>{const w=current.workspace;stillIn(w,workspaceId);for(const root of open)if(!held.has(root))setThreadDone(w,task,root,true);pairs=joinThreads(w,task,roots,Date.now());return {...current,dirty:true};},true);
 picked={ids:new Set(),anchor:null,touch:false};
 const linked=readTaskLink(location.hash,local.workspace);
 if(selected===task&&linked.kind==='task'&&linked.messageId&&roots.includes(rootOf.get(linked.messageId)??''))history.replaceState(history.state,'',shortTaskLink(local.workspace,task,undefined,titleNamesTask()));
 for(const root of roots)opened.delete(lineOf.get(root)??root);
 const row=()=>lineNow(roots[0]!);holdStill(row()??cardOf(roots[0]!),render,'thread-done',row);if(selected===task)refocus(focusOf(row()),'thread-done');
 const untick=async()=>{
  await markPosts(task,theirs,false);
  await viewCommit(current=>{const w=current.workspace;stillIn(w,workspaceId);for(const root of open)if(!held.has(root))setThreadDone(w,task,root,false);setJoins(w,task,pairs,false,Date.now());return {...current,dirty:true};},true);
  render();
 };
 noticeUndo(pairs.length?'Joined into one thread.':'Conversation done.',pairs.length?'Undo this join':'Undo this tick',untick);
}
async function splitLine(root:string):Promise<void>{
 const workspaceId=local.workspace.id,task=selected!;
 let pairs:string[]=[];
 await viewCommit(current=>{stillIn(current.workspace,workspaceId);pairs=splitThread(current.workspace,task,root,Date.now());return pairs.length?{...current,dirty:true}:null;},true);
 opened.delete(root);
 const row=()=>lineNow(root);holdStill(row(),render,'thread-line',row);if(selected===task)refocus(focusOf(row()),'thread-line');
 const unsplit=async()=>{await viewCommit(current=>{stillIn(current.workspace,workspaceId);setJoins(current.workspace,task,pairs,true,Date.now());return {...current,dirty:true};},true);render();};
 noticeUndo('Split.','Undo this split',unsplit);
}
// With a mouse, one done line dragged onto another joins them. The page is watched, not the line, which a redraw may replace.
let dragging=false;
function dragLine(down:PointerEvent,root:string,began:()=>void):void{
 const watch=new AbortController(),task=selected,over=(e:PointerEvent)=>{const line=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('#conversation-messages>[data-thread-line]');return line&&line.dataset.threadLine!==root?line:null;};
 const paint=(target:HTMLElement|null)=>{document.querySelectorAll('[data-line-drag],[data-line-drop]').forEach(e=>{e.removeAttribute('data-line-drag');e.removeAttribute('data-line-drop');});if(dragging)lineNow(root)?.setAttribute('data-line-drag','');target?.setAttribute('data-line-drop','');};
 const end=()=>{watch.abort();dragging=false;paint(null);},on=(type:string,act:(e:Event)=>void)=>addEventListener(type,act,{signal:watch.signal,capture:true});
 on('pointermove',e=>{
  const at=e as PointerEvent;
  if(!dragging){if(Math.hypot(at.clientX-down.clientX,at.clientY-down.clientY)<=6)return;dragging=true;began();}
  paint(over(at));
 });
 on('pointerup',e=>{const line=dragging&&selected===task?over(e as PointerEvent):null;end();if(line)void tickTogether([line.dataset.threadLine!,root]).catch(error);});
 on('pointercancel',end);on('blur',e=>{if(e.target===window)end();});
 on('keydown',e=>{if(dragging&&(e as KeyboardEvent).key==='Escape'){e.preventDefault();e.stopPropagation();end();}});
}
// The saved messages chosen; under the clock, where every one is archived, they are restored, else those not yet archived go.
function chosenNow():{restore:boolean;acting:string[]}{
 const w=local.workspace,saved=[...picked.ids].map(id=>w.messages?.find(m=>m.id===id&&m.taskId===selected)).filter(m=>m!==undefined);
 const restore=saved.length>0&&saved.every(m=>isMessageArchived(m,w));
 return {restore,acting:(restore?saved:saved.filter(m=>!isMessageArchived(m,w))).map(m=>m.id)};
}
// The saved messages chosen on the task shown, archived or not.
const savedChosen=()=>[...picked.ids].filter(id=>local.workspace.messages?.some(m=>m.id===id&&m.taskId===selected));
const SEARCH='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="m13 13 4 4"/></svg>';
let moving:{ids:string[];whole:boolean;from:string}|null=null;
function moveChoices(query:string,from:string):string{
 const needle=searchNeedle(query),places=local.workspace.tasks.filter(t=>t.id!==from&&(t.state==='open'||t.state==='blocked')&&t.archivedAt===undefined&&(!needle||searchFold(t.title).includes(needle))).slice(0,30);
 return places.map(t=>`<button type="button" data-move-to="${esc(t.id)}">${esc(t.title)}</button>`).join('')||'<p class="muted">No open task matches.</p>';
}
function openMove(ids:string[],whole:boolean):void{
 const popup=document.getElementById('message-move-popover');if(!popup||!ids.length||!selected)return;
 moving={ids,whole,from:selected};
 const n=whole?wholeConversations(local.workspace,ids).length:ids.length;
 popup.innerHTML=`<p class="message-move-what">Move ${n} message${n===1?'':'s'} to</p><div class="task-picker"><div class="picker-search">${SEARCH}<input id="message-move-filter" type="search" placeholder="Search" aria-label="Find a task" autocomplete="off"></div><div class="parent-list" role="group" aria-label="Move to">${moveChoices('',selected)}</div></div>`;
 popup.showPopover();popup.querySelector<HTMLInputElement>('#message-move-filter')!.focus({preventScroll:true});
}
// One save, with Undo in the notice. What goes is worked out again as it is saved, against what the task holds then.
async function moveTo(ids:readonly string[],to:string,whole:boolean):Promise<void>{
 const workspaceId=local.workspace.id,from=selected!,done:{values?:MoveValues}={},before=local.workspace;
 await viewCommit(current=>{
  if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was moved.');
  const w=current.workspace,here=ids.filter(id=>w.messages?.some(m=>m.id===id&&m.taskId===from));
  done.values=moveMessages(w,whole?wholeConversations(w,here):here,to,'local',Date.now());declareFeatures(w);
  return {...current,dirty:true};
 },true);
 picked={ids:new Set(),anchor:null,touch:false};render();
 const values=done.values!,n=Object.keys(values.after.messages).length,title=local.workspace.tasks.find(t=>t.id===to)?.title??'another task';
 const actions=document.createElement('div'),undo=document.createElement('button');
 actions.className='next-prompt-actions';undo.type='button';undo.textContent='Undo';undo.title='Undo this move';undo.setAttribute('aria-label',undo.title);actions.append(undo);
 undo.onclick=()=>{message('');void viewCommit(current=>{
  if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was put back.');
  const why=undoMove(current.workspace,values,'local',Date.now());if(why)throw new Error(why);
  return {...current,dirty:true};
 },true).then(()=>{render();message('Move undone.');}).catch(error);};
 message(`${n} message${n===1?'':'s'} moved to “${title}”. ${readersSay(before,local.workspace)}`.trim(),{actions,ms:10000});
}
type Seen={revision:string;text:string;visibilityText:string};
const shownAs=(ids:string[]):Map<string,Seen>=>new Map(ids.flatMap(id=>{const m=local.workspace.messages?.find(m=>m.id===id);return m?[[id,{revision:messageRevision(m),text:messageText(m),visibilityText:nativeConversationText(m)}] as const]:[];}));
// Each row of the conversation: a message, or a done conversation's line; and where focus goes on it.
const rows=()=>[...document.querySelectorAll<HTMLElement>('#conversation-messages>article')];
const focusOf=(row:HTMLElement|null|undefined)=>row?.classList.contains('thread-line')?row.querySelector<HTMLElement>('.thread-line-toggle'):row;
const rowOf=(id:string)=>document.querySelector<HTMLElement>(`#conversation-messages>[data-thread-line="${CSS.escape(id)}"]`)??cardOf(id)?.closest<HTMLElement>('#conversation-messages>article')??undefined;
const rowKey=(row:HTMLElement)=>row.dataset.threadLine??row.dataset.message??row.dataset.connectionReply??'';
// The existing per-message archive for every message chosen, in one save. Archiving checks each against the revision shown
// (seen), so nothing changed since is archived unseen; restoring needs no check. Undo puts back exactly those this save
// changed, in one save too, on the task they are on, whatever a sync or another task opened did in between. What is read, the
// first row that stays whose top shows under the pinned title, stays where it is on screen; focus goes to the row now where
// the first archived one was, or to the first restored.
async function archiveChosen(ids:string[],archive:boolean,seen:ReadonlyMap<string,Seen>,scope={workspaceId:local.workspace.id,taskId:selected!},undoing=false):Promise<void>{
 const {workspaceId,taskId}=scope,here=()=>selected===taskId&&local.workspace.id===workspaceId,hit=(row:HTMLElement)=>unitOf(row).some(id=>ids.includes(id))||ids.includes(rowKey(row));
 const before=here()?rows():[],first=before.findIndex(hit),after=archive&&first>=0?[...before.slice(first),...before.slice(0,first).reverse()].find(row=>!hit(row)):undefined,stay=after&&rowKey(after);
 const under=document.querySelector('.focus>.task-heading')?.getBoundingClientRect().bottom??0,top=(row:HTMLElement)=>row.getBoundingClientRect().top,rest=Math.min(document.querySelector('.focus>#message-form')?.getBoundingClientRect().top??innerHeight,innerHeight),mid=(under+rest)/2,
  read=archive?before.find(row=>!hit(row)&&top(row)>=under):before.filter(row=>top(row)>=under&&top(row)<rest).sort((a,b)=>Math.abs(top(a)-mid)-Math.abs(top(b)-mid))[0],readKey=read&&rowKey(read);
 let changed:string[]=[];
 await viewCommit(current=>{
  if(current.workspace.id!==workspaceId)throw new Error(`The workspace changed. Nothing was ${archive?'archived':'restored'}.`);
  const there=ids.filter(id=>current.workspace.messages?.some(m=>m.id===id&&m.taskId===taskId));
  changed=there.filter(id=>setMessageArchived(current.workspace,taskId,id,archive,archive?seen.get(id):undefined));
  return changed.length?{...current,dirty:true}:null;
 },true);
 if(archive&&activeEdit?.workspaceId===workspaceId&&changed.includes(activeEdit.id))setActiveEdit(null);
 if(archive&&activeHistory?.workspaceId===workspaceId&&changed.includes(activeHistory.id))setActiveHistory(null);
 picked={ids:new Set(),anchor:null,touch:false};
 // The row read is found again after the save: a redraw during it (a sync, read marks) draws it anew.
 if(here()){
  const row=()=>readKey?rowOf(readKey)??null:null;holdStill(row(),render,archive?'archive':'restore',row);
  refocus(focusOf(archive?stay?rowOf(stay):undefined:rows().find(row=>unitOf(row).some(id=>changed.includes(id))||changed.includes(rowKey(row))))??document.getElementById('toggle-archived'),archive?'archive':'restore');
 }else render();
 const what=`${changed.length} message${changed.length===1?'':'s'}`,title=here()?'':local.workspace.tasks.find(t=>t.id===taskId)?.title,on=title?` on “${title}”`:'';
 if(!changed.length){message(archive?'Already archived.':'Already restored.');return;}
 if(undoing){message(archive?`Restore undone${on}.`:`Archive undone${on}.`);return;}
 const actions=document.createElement('div'),undo=document.createElement('button'),again=shownAs(changed);
 actions.className='next-prompt-actions';undo.type='button';undo.textContent='Undo';undo.title=archive?'Undo this archive':'Undo this restore';undo.setAttribute('aria-label',undo.title);actions.append(undo);
 undo.onclick=()=>{message('');void archiveChosen(changed,!archive,again,scope,true).catch(error);};
 message(archive?`${what} archived.`:`${what} restored.`,{actions,ms:10000});
}
// Escape ends choosing, once nothing nearer (a field, a dialog, a popover, the app's own keys on the window) takes it: bound on
// the window after the app's, by the first bindConversation.
let escapeBound=false;
function bindEscape():void{
 if(escapeBound)return;escapeBound=true;
 addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||!(picked.ids.size||picked.touch)||document.querySelector('dialog[open],:popover-open'))return;
  if((e.target as HTMLElement).closest?.('input,textarea,select,[contenteditable]'))return;
  e.preventDefault();endPicks();
 });
}
// Beta: a done conversation's line opens it in place when pressed, and folds it again; a resting mouse shows the whole
// conversation in the quote's popover, changing nothing.
function bindThreadLines():void{
 const view=workspaceView,wid=local.workspace.id,taskId=selected;
 document.querySelectorAll<HTMLButtonElement>('[data-thread-toggle]').forEach(button=>{
  const line=button.closest<HTMLElement>('.thread-line')!,root=button.dataset.threadToggle!;
  const show=()=>{
   const popup=document.getElementById('native-quote-popover'),said=lineWords.get(root);
   // Opened, its messages are there to read: the popover would lie over the first of them.
   if(!popup||!said||opened.has(root)||!button.isConnected||view!==workspaceView||local.workspace.id!==wid||selected!==taskId)return;
   popup.innerHTML=said.map(x=>`<strong class="native-quote-author">${esc(x.author)}</strong><p class="native-quote-body">${esc(x.text)}</p>`).join('');
   document.querySelectorAll('.quote-anchor').forEach(e=>e.classList.remove('quote-anchor'));button.classList.add('quote-anchor');
   if(popup.matches(':popover-open'))popup.hidePopover();popup.showPopover();
  };
  button.onpointerenter=e=>{if(e.pointerType==='touch'||coarsePointer()||dragging)return;clearTimeout(quoteTimer);quoteTimer=setTimeout(show,200);};
  button.onpointerleave=e=>{if(e.pointerType!=='touch')settleQuote();};
  button.onmousedown=shiftPicks(line);
  let pressed=false;
  button.onpointerdown=e=>{
   pressed=false;
   // The click that ends a drag opens nothing.
   if(e.pointerType==='mouse'&&e.button===0&&!e.shiftKey&&!e.metaKey&&!e.ctrlKey)dragLine(e,root,()=>{pressed=true;clearTimeout(quoteTimer);const popup=document.getElementById('native-quote-popover');if(popup?.matches(':popover-open'))popup.hidePopover();});
   if(e.pointerType!=='touch')return;
   longPress(button,e,()=>{pressed=true;if(line.dataset.pick)startTouchPick(line);else message(CANNOT_PICK);});
  };
  // Opened or folded, the line stays where it is on screen and keeps focus.
  button.onclick=e=>{
   clearTimeout(quoteTimer);if(pressed&&e.detail){pressed=false;return;}
   if(pickClick(e,line))return;
   const popup=document.getElementById('native-quote-popover');if(popup?.matches(':popover-open'))popup.hidePopover();
   if(!opened.delete(root))opened.add(root);
   const row=()=>lineNow(root);
   holdStill(line,render,'thread-line',row);refocus(focusOf(row()),'thread-line');
  };
 });
 document.querySelectorAll<HTMLButtonElement>('[data-thread-split]').forEach(button=>button.onclick=()=>{if(!button.isConnected||button.disabled||view!==workspaceView)return;button.disabled=true;void splitLine(button.dataset.threadSplit!).catch(error).finally(reenable(button));});
 paintPicks();
}
// The message box goes back to the draft it held before the edit.
function endEdit():void{editTo=null;setActiveEdit(null);render();}
// The message is opened first: under the pointer a closed one hides Edit, which then takes no focus.
const focusEdited=(id:string):void=>{
  const edit=document.querySelector<HTMLElement>(`[data-edit-message="${CSS.escape(id)}"]`),card=edit?.closest<HTMLElement>('.conversation-message');
  if(card){card.dataset.open='';card.focus({preventScroll:true});}
  focusField(edit,'edit-message');
};
function bindReplies(root:ParentNode):void {
  root.querySelectorAll<HTMLButtonElement>('[data-reply],[data-author-reply]').forEach(button=>{
    const id=selected!,workspaceId=local.workspace.id,view=workspaceView,replyTo=(button.dataset.reply??button.dataset.authorReply)!,shown=local.workspace.messages!.find(m=>m.id===replyTo)!,expected={revision:messageRevision(shown),text:messageText(shown)};
    const quote=quoteOnPress(button);
    button.onclick=()=>{if(!button.isConnected||button.disabled)return;button.disabled=true;replyAim={workspace:workspaceId,task:id,id:replyTo,quote:quote()};
      if(nativeBatchSelected&&inNativeMode()){void performNativeBatch({workspaceId,view},'batch-add',{node:id,messageID:replyTo,expectedHead:nativeNodeHead(id)}).then(()=>render()).catch(error).finally(reenable(button));return;}
      if(!inNativeMode()&&batchComposerSelected()){void addConversationBatchTarget(id,replyTo,expected,view).catch(error).finally(reenable(button));return;}
      void commit(current=>{if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Your draft has not been retargeted.');setMessageDraft(current.workspace,id,draftFor(current.workspace,id)?.text??'',replyTo,expected);return {...current,dirty:true};},true,{view}).then(()=>{render();if(selected===id)focusField(document.getElementById('message-draft'),'reply-target');}).catch(error).finally(reenable(button));
    };
  });
}
function bindConnectionReplies():void {
  document.querySelectorAll<HTMLButtonElement>('[data-reply-connection]').forEach(button=>{
    const id=selected!,workspaceId=local.workspace.id,view=workspaceView,quote=quoteOnPress(button);
    button.onclick=()=>{if(!button.isConnected||button.disabled)return;button.disabled=true;
      replyAim={workspace:workspaceId,task:id,id:button.dataset.replyConnection!,quote:quote()};
      void commit(current=>{if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Your draft has not been retargeted.');const d=draftFor(current.workspace,id);if(!d?.replyTo)return null;setMessageDraft(current.workspace,id,d.text,null);return {...current,dirty:true};},true,{view}).then(()=>{render();if(selected===id)focusField(document.getElementById('message-draft'),'reply-target');}).catch(error).finally(reenable(button));
    };
  });
}
export function bindConversation():void {
  const view=workspaceView;
  bindDeny(moveChoices,SEARCH);
  document.querySelectorAll<HTMLButtonElement>('[data-deny-toggle]').forEach(button=>button.onclick=()=>{
    const id=button.dataset.denyToggle!,line=()=>document.querySelector<HTMLElement>(`#conversation-messages>[data-deny-line="${CSS.escape(id)}"]`);
    if(!denialsOpen.delete(id))denialsOpen.add(id);
    holdStill(line(),render,'thread-line',line);refocus(focusOf(line()),'thread-line');
  });
  if(inNativeMode()){
   bindNativeBatch({workspaceId:local.workspace.id,view,selectedID:selected??undefined,visibleHead:selected?nativeNodeHead(selected):undefined},render,error);
   const workspaceId=local.workspace.id;
   const canSwitch=()=>view===workspaceView&&local.workspace.id===workspaceId&&!local.workspace.editDrafts?.length&&!nativeBatchComposerForced({workspaceId,view});
   on('composer-batch','click',()=>{if(!canSwitch())return;nativeBatchSelected=true;void performNativeBatch({workspaceId:local.workspace.id,view},'batch-state').then(()=>render()).catch(error);});
   on('composer-task','click',()=>{if(!canSwitch())return;nativeBatchSelected=false;showTaskComposer();render();});
  }else bindBatchComposer();
  document.querySelectorAll<HTMLElement>('[data-details-message]').forEach(popup=>{
    const view=workspaceView,id=popup.dataset.detailsMessage!,taskId=selected!;
    popup.onbeforetoggle=e=>{
      if(e.newState!=='open')return;
      const w=local.workspace,m=w.messages?.find(m=>m.id===id&&m.taskId===taskId);
      if(view!==workspaceView||!m){e.preventDefault();return;}
      const stamps=messageTimestamps(w,m),stamp=(value:number|null,fallback:string)=>value===null?fallback:`<time datetime="${iso(value)}">${esc(new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'}))}</time>`;
      popup.querySelector('[data-stamp="created"]')!.innerHTML='Created: '+stamp(stamps.created,'Unavailable');popup.querySelector('[data-stamp="edited"]')!.innerHTML='Last edited: '+stamp(stamps.edited,'Not edited');popup.querySelector<HTMLElement>('[data-stamp-origin]')!.hidden=stamps.edited===null||!stamps.localEdit;
      popup.querySelector('.message-link time')!.textContent=new Date(m.createdAt).toLocaleString();
    };
  });
  document.querySelectorAll<HTMLButtonElement>('[data-message-share]').forEach(button=>{
    const w=local.workspace,view=workspaceView,id=button.dataset.messageShare!,m=w.messages!.find(m=>m.id===id)!,url=new URL(taskLink(w.id,m.taskId,id),location.href).href;
    button.onclick=()=>{if(!button.isConnected||view!==workspaceView)return;const heldFocus=document.activeElement===button;button.disabled=true;void(async()=>{try{if(navigator.share)await navigator.share({url});else{if(!navigator.clipboard)throw new Error('Sharing is unavailable in this browser. The message link is available in Source and history.');await navigator.clipboard.writeText(url);message('Message link copied.');}}catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))error(e);}finally{reenable(button)();if(heldFocus&&button.isConnected&&view===workspaceView&&document.activeElement===document.body)button.focus({preventScroll:true});}})();};
  });
  document.querySelectorAll<HTMLButtonElement>('[data-message-task]').forEach(button=>{const view=workspaceView;button.onclick=()=>{if(!button.isConnected||button.disabled||view!==workspaceView)return;button.disabled=true;void taskFromMessage(button).finally(reenable(button));};});
  const menu=document.getElementById('message-context-menu');if(menu)document.querySelector('.focus')!.append(menu);
  document.querySelectorAll<HTMLElement>('.conversation-message').forEach(card=>{
    const view=workspaceView;
    const open=(origin:HTMLElement)=>{
      if(!menu||!card.isConnected||view!==workspaceView)return;
      const choices:[string,string][]=[['Message details','.message-actions [data-message-details]'],['Reply','.reply-message'],['Copy message','[data-message-copy]'],['Make a task for me','[data-message-task]'],['Edit message','.message-actions [data-edit-message]'],['Move to another task…','[data-message-move]'],['Delete message','.message-actions [data-message-visibility][data-withdraw="true"]'],['Delete question and answer','[data-help-delete]']];
      menu.replaceChildren();
      const box=origin.closest<HTMLElement>('.check-box'),made=box?checkChoices(box):[];
      for(const c of made)menu.append(checkMenuItem(c,menu,()=>view===workspaceView));
      if(!made.length)for(const[label,selector]of choices){const target=card.querySelector<HTMLButtonElement>(selector);if(!target)continue;const item=document.createElement('button');item.textContent=label;item.setAttribute('role','menuitem');item.tabIndex=-1;item.disabled=target.disabled;item.onclick=()=>{menu.hidePopover();if(target.isConnected&&view===workspaceView)target.click();};menu.append(item);}
      document.querySelectorAll('.message-menu-anchor').forEach(e=>e.classList.remove('message-menu-anchor'));origin.classList.add('message-menu-anchor');const returnFocus=origin.matches('button,a,[tabindex]')?origin:card;
      menu.showPopover();menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
      menu.onkeydown=e=>{const items=[...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')],at=items.indexOf(document.activeElement as HTMLButtonElement);if(e.key==='Escape'){e.preventDefault();e.stopPropagation();menu.hidePopover();if(returnFocus.isConnected&&view===workspaceView)returnFocus.focus({preventScroll:true});}else if(e.key==='Tab'){menu.hidePopover();returnFocus.focus({preventScroll:true});}else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();items[e.key==='Home'?0:e.key==='End'?items.length-1:(at+(e.key==='ArrowDown'?1:items.length-1))%items.length]?.focus({preventScroll:true});}};
    };
    card.oncontextmenu=e=>{
      if((e.target as Element).closest('[popover],[data-setting]'))return;e.preventDefault();const origin=e.target instanceof HTMLElement?e.target:card;
      if(!e.buttons){open(origin);return;}
      // A popover opened during button-down is dismissed by that same pointer-up.
      const release=new AbortController();
      window.addEventListener('pointerup',()=>{release.abort();open(origin);},{once:true,signal:release.signal});
      window.addEventListener('pointercancel',()=>release.abort(),{once:true,signal:release.signal});
      window.addEventListener('blur',()=>release.abort(),{once:true,signal:release.signal});
    };
    card.onkeydown=e=>{if(e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey){e.preventDefault();open(e.target instanceof HTMLElement?e.target:card);}};
    const openCard=()=>{card.dataset.open='';if(!card.contains(document.activeElement))card.focus({preventScroll:true});};
let pressed=false;
card.onclick=e=>{if(pressed){pressed=false;return;}if((e.target as Element).closest('[data-wide-open]'))return;if(!(e.target as Element).closest(PICK_SKIPS)&&pickClick(e,card))return;openCard();};
card.onmousedown=shiftPicks(card);
card.onpointerdown=e=>{
        pressed=false;if(e.pointerType!=='touch'||(e.target as Element).closest('[data-wide-open]'))return;
        const box=(e.target as Element).closest<HTMLElement>('.check-box');
        if(box){longPress(card,e,()=>{holdCheck();if(!menu?.matches(':popover-open'))open(box);});return;}
        const choose=!card.dataset.help&&!onWords(e.clientX,e.clientY)&&!(e.target as Element).closest(PICK_SKIPS);
        longPress(card,e,()=>{openCard();if(!choose)return;pressed=true;if(card.dataset.pick)startTouchPick(card);else message(CANNOT_PICK);});
      };
  });
  // HTML parsing replaces NUL; restore saved drafts through the text-area value.
  const composer=document.querySelector<HTMLTextAreaElement>('#message-draft');
  bindBoxResize();
  const boxEdit=composer?.dataset.editId;
  if(composer){const id=composer.dataset.conversationTask!,w=local.workspace,stored=boxEdit?draftBuffers.get(editKey(w.id,boxEdit))?.text??editDraftFor(w,boxEdit)?.text??'':draftBuffers.get(messageKey(w.id,id))?.text??draftFor(w,id)?.text??'';
    // A redraw keeps the box (app.ts): with focus, as typed; without, it shows what is stored, as one drawn afresh would.
    if(document.activeElement===composer)bindTextareaField(composer,stored);else if(showStoredText(composer,stored))shows(composer,stored);}
  bindMessageLook(composer);
  const editor=document.querySelector<HTMLTextAreaElement>('#edit-message-text');
  if(editor){const id=editor.closest('form')!.dataset.editId!,w=local.workspace;bindTextareaField(editor,draftBuffers.get(editKey(w.id,id))?.text??editDraftFor(w,id)?.text??'');}
  for(const input of [composer,editor])if(input){
    let composing=false;
    input.setAttribute('aria-keyshortcuts',coarsePointer()?'Meta+Enter Control+Enter':'Enter Meta+Enter Control+Enter');
    listen(input,'compositionstart',()=>{composing=true;});
    listen(input,'compositionend',()=>{composing=false;});
    input.onkeydown=e=>{
      if(input===composer&&!boxEdit&&e.key==='Escape'&&!composing){const cancel=document.getElementById('cancel-reply');if(cancel){e.preventDefault();cancel.click();}return;}
      // Escape closes Edit message as it ends a reply in the box: the edit draft is kept, and Edit on the message opens it again.
      if((input===editor||boxEdit)&&e.key==='Escape'&&!composing){e.preventDefault();const id=activeEdit?.id;void composerDrafts.flush();endEdit();if(id)focusEdited(id);return;}
      const sendNext=(input===composer&&!boxEdit)?document.querySelector<HTMLButtonElement>('#post-next'):null;
      if(sendNext&&!composing&&isPrimaryShortcut(e,'Enter')){if(sendNextShortcut(e)&&view===workspaceView&&input.isConnected){e.preventDefault();sendNext.click();}return;}
      if(composing||!(isPrimaryShortcut(e,'Enter')||isPlainEnter(e)&&!coarsePointer())||view!==workspaceView||!input.isConnected)return;
      const form=input.closest('form')!,button=form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if(!button||button.disabled)return;
      e.preventDefault();form.requestSubmit(button);
    };
  }
  document.querySelectorAll<HTMLButtonElement>('[data-native-quote]').forEach(button=>{
    const wid=local.workspace.id,taskId=selected!,id=button.dataset.nativeQuote!;
    // Fills the popover with the original and returns it, or null where that cannot be shown.
    const fill=():HTMLElement|null=>{
      if(!button.isConnected||view!==workspaceView||local.workspace.id!==wid||selected!==taskId)return null;
      const target=local.workspace.messages?.find(m=>m.id===id&&m.taskId===taskId),held=target?undefined:connectionReplies(taskId).find(r=>r.id===id);
      const popup=document.getElementById('native-quote-popover');if(!(target||held)||!popup)return null;
      if(held){popup.innerHTML=`<strong class="native-quote-author">${esc(ownReply(held)?SELF:held.author)}</strong><p class="native-quote-body">${esc(held.text)}</p><a href="${esc(taskLink(wid,taskId,id))}">Go to original message</a>`;return popup;}
      const revision=button.dataset.quoteRevision,changed=!!revision&&revision!==messageRevision(target!),withdrawn=target!.withdrawnAt!==undefined;
      const text=withdrawn?(local.workspace.nativeImport||messageDeleted(target!)?'Deleted message':'Message withdrawn.'):revision?(revision===target!.id?target!.text:target!.revisions?.find(r=>r.id===revision)?.text??'Retained revision unavailable.'):nativeQuoteText(target!);
      popup.innerHTML=`<strong class="native-quote-author">${esc(nativeQuoteAuthor(target!))}</strong>${changed&&!withdrawn?'<p>Quoted revision · the original has changed.</p>':''}<p class="native-quote-body">${esc(text)}</p>${changed&&!withdrawn?`<p>Current message</p><p class="native-quote-current">${esc(messageText(target!))}</p>`:''}<a href="${esc(taskLink(wid,taskId,target!.id))}">Go to original message</a><button type="button" data-reply="${esc(target!.id)}">Reply</button>`;
      bindReplies(popup);return popup;
    };
    
    // Beta: a click or tap goes to the original; a mouse resting on the quote, or keyboard focus on it, opens the original in place.
    const open=()=>{const popup=fill();if(!popup)return;document.querySelectorAll('.quote-anchor').forEach(e=>e.classList.remove('quote-anchor'));button.classList.add('quote-anchor');if(popup.matches(':popover-open'))popup.hidePopover();popup.showPopover();};
    button.onpointerenter=e=>{if(e.pointerType==='touch'||coarsePointer())return;clearTimeout(quoteTimer);quoteTimer=setTimeout(open,200);};
    button.onpointerleave=e=>{if(e.pointerType!=='touch')settleQuote();};
    button.onfocus=()=>{if(button.matches(':focus-visible'))open();};
    button.onblur=settleQuote;
    button.onclick=e=>{e.stopPropagation();clearTimeout(quoteTimer);const popup=document.getElementById('native-quote-popover');if(popup?.matches(':popover-open'))popup.hidePopover();jumpTo(id,messageOf(button));};
  });
  document.querySelectorAll<HTMLButtonElement>('[data-replied]').forEach(button=>button.onclick=e=>{e.stopPropagation();if(button.isConnected&&view===workspaceView)goToReply(messageOf(button)!,JSON.parse(button.dataset.replied!) as [string,string|null][],0);});
  const quotePopup=document.getElementById('native-quote-popover');if(quotePopup)quotePopup.onpointerleave=settleQuote;
  document.querySelectorAll<HTMLButtonElement>('[data-message-move]').forEach(button=>button.onclick=e=>{e.stopPropagation();button.closest<HTMLElement>('[popover]')?.hidePopover();openMove([button.dataset.messageMove!],true);});
  const movePopup=document.getElementById('message-move-popover');
  if(movePopup){
   const choose=(button:HTMLButtonElement|null|undefined)=>{if(!button||!moving)return;const m=moving;moving=null;movePopup.hidePopover();void moveTo(m.ids,button.dataset.moveTo!,m.whole).catch(error);};
   movePopup.oninput=e=>{const input=e.target as HTMLInputElement;if(input.id==='message-move-filter'&&moving)movePopup.querySelector('.parent-list')!.innerHTML=moveChoices(input.value,moving.from);};
   movePopup.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&(e.target as HTMLElement).id==='message-move-filter'){e.preventDefault();choose(movePopup.querySelector<HTMLButtonElement>('[data-move-to]'));}};
   movePopup.onclick=e=>choose((e.target as Element).closest<HTMLButtonElement>('[data-move-to]'));
  }
  bindThreadLines();
bindEscape();
bindToKey();
  showFlash();

  document.querySelectorAll<HTMLButtonElement>('[data-native-amend-enable]').forEach(button=>button.onclick=()=>{
    const id=button.dataset.nativeAmendEnable!,m=local.workspace.messages?.find(m=>m.id===id);if(!m||!nativeHumanMessage(local.workspace,m))return;
    if(!confirm('Create local amendments to this imported human message? Original native history stays preserved. This records your current local intent, not proof that you were the historical sender.'))return;
    nativeAmendmentChoices.add(nativeAmendmentChoiceKey(id));render();const card=document.querySelector<HTMLElement>(`[data-message="${CSS.escape(id)}"]`),edit=card?.querySelector<HTMLButtonElement>('.message-actions [data-edit-message]');if(edit)focusField(edit,'amendment-choice','nearest');else{const popup=card?.querySelector<HTMLElement>('.message-details'),source=popup?.querySelector<HTMLDetailsElement>('.message-source-details');if(popup){popup.showPopover();if(source)source.open=true;popup.querySelector<HTMLButtonElement>('[data-edit-message],[data-message-visibility]')?.focus({preventScroll:true});}}
  });
  document.querySelectorAll<HTMLButtonElement>('[data-edit-message]').forEach(button=>button.onclick=()=>{
    const target=local.workspace.messages?.find(m=>m.id===button.dataset.editMessage);
    if(target&&!inNativeMode()&&nativeHumanMessage(local.workspace,target)&&!canAmendMessage(local.workspace,target)){
      if(!confirm('Create local amendments to this imported human message? Original native history stays preserved. This records your current local intent, not proof that you were the historical sender.'))return;
      nativeAmendmentChoices.add(nativeAmendmentChoiceKey(target.id));
    }
    if(inNativeMode()&&nativeBatchComposerForced({workspaceId:local.workspace.id,view}))return;
    const scope={workspaceId:local.workspace.id,taskId:selected!,id:button.dataset.editMessage!};
    let editing=false;
    void viewCommit(current=>{
      if(view!==workspaceView||current.workspace.id!==scope.workspaceId) throw new Error('The workspace changed. Nothing was edited.');
      editing=beginMessageEdit(current.workspace,scope.taskId,scope.id)||!!editDraftFor(current.workspace,scope.id);return editing?{...current,dirty:true}:null;
    },true).then(()=>{if(!editing||view!==workspaceView||local.workspace.id!==scope.workspaceId)return;if(inNativeMode())nativeBatchSelected=false;showTaskComposer();if(editTo?.message!==scope.id)editTo=null;setActiveEdit(scope);render();const field=document.getElementById('edit-message-text')??document.getElementById('message-draft') as HTMLTextAreaElement|null;focusField(field,'edit-message','nearest');if(field?.dataset?.editId)(field as HTMLTextAreaElement).setSelectionRange(Infinity,Infinity);}).catch(error);
  });
  // The message being edited is in the box (beta), or in a form of its own.
  const editForm=boxEdit?'message-form':'edit-message-form',editField=boxEdit?'message-draft':'edit-message-text';
  on(editField,'input',async e=>{
    const input=e.target as HTMLTextAreaElement,form=input.closest('form')!;if(view!==workspaceView||!input.isConnected)return;
    const workspaceId=form.dataset.editWorkspace!,taskId=form.dataset.editTask!,id=form.dataset.editId!,text=textareaFieldText(input),key=editKey(workspaceId,id),sequence=++draftSequence;
    draftBuffers.set(key,{text,sequence,over:lastShown(input)});const status=document.getElementById('edit-draft-status');if(status)status.textContent=boxEdit?'':'Saving edit draft…';
    if(boxEdit)refreshDeny(isDeny(text));
    const saveEditDraft=async()=>{try {
      const saved=await draftSaves.save(key,text,latest=>viewCommit(current=>{
        if(view!==workspaceView||current.workspace.id!==workspaceId) throw new Error('The workspace changed. Keep a copy of your edit.');
        updateMessageEdit(current.workspace,taskId,id,overStored(input,latest(),editDraftFor(current.workspace,id)?.text??''));return {...current,dirty:true};
      }));
      if(draftBuffers.get(key)?.sequence===sequence){settled(input,text,editDraftFor(saved.workspace,id)?.text??text);draftBuffers.delete(key);const visible=document.querySelector<HTMLFormElement>('#'+editForm);if(visible?.dataset.editWorkspace===workspaceId && visible.dataset.editId===id)document.getElementById('edit-draft-status')!.textContent=boxEdit?'':'Edit draft saved in this workspace.';}
    }catch(e){if(draftBuffers.get(key)?.sequence===sequence)draftBuffers.get(key)!.failed=true;if(!boxEdit&&input.isConnected && status)status.textContent=UNSAVED_DRAFT;throw e;}};
    // The box saves after a pause in typing, as a draft does there.
    if(boxEdit)composerDrafts.schedule(key,()=>saveEditDraft().catch(draftUnsaved));else await saveEditDraft();
  });
  const submitEdit=async(e:Event)=>{
    if(savingEdit||view!==workspaceView||!(e.target as HTMLFormElement).isConnected)return;
    const form=e.target as HTMLFormElement,workspaceId=form.dataset.editWorkspace!,taskId=form.dataset.editTask!,id=form.dataset.editId!,key=editKey(workspaceId,id),sequence=draftSequence;
    const waiting=composerDrafts.take(key);let saved=false;
    savingEdit=true;const button=form.querySelector<HTMLButtonElement>('button[type="submit"]')!;button.disabled=true;
    const workingText=textareaFieldText(form.querySelector<HTMLTextAreaElement>('#'+editField)!);
    const to=boxEdit&&editTo?.message===id?editTo.to:undefined;
    let text='',changed=false,readdressed=false;
    try{
      if(!workingText.trim()){
        const d=editDraftFor(local.workspace,id),m=local.workspace.messages?.find(m=>m.id===id&&m.taskId===taskId);
        if(!d||!m||m.withdrawnAt!==undefined||d.expectedRevision!==messageRevision(m)||d.expectedText!==messageText(m)||nativeHumanMessage(local.workspace,m)&&d.expectedAmendmentHead!==nativeAmendmentHead(local.workspace,m.id))throw Error('Message changed. Compare your retained edit first.');
        if(!confirm(inNativeMode()?'Withdraw this message in Native? Replies and native history are retained.':local.workspace.nativeImport?'Delete this message? Its text will be replaced by a deletion marker. Replies and audit history will be preserved. This is a new local intent; original native source stays unchanged.':'Withdraw this message? Its original text is retained in the workspace and backups. Replies stay linked. You can restore it later.'))return;
        const expected={revision:d.expectedRevision,text:d.expectedText,withdrawnAt:m.withdrawnAt,...(nativeHumanMessage(local.workspace,m)?{amendmentHead:d.expectedAmendmentHead}:{})};
        if(inNativeMode()){
          await submitNativeCommand('withdraw-message',{node:taskId,expectedHead:nativeNodeHead(taskId),messageID:id},d);renderNativeResult();return;
        }
        await viewCommit(current=>{
          if(view!==workspaceView||current.workspace.id!==workspaceId)throw new Error('The workspace changed. Your edit was not submitted.');
          setMessageWithdrawn(current.workspace,taskId,id,true,Date.now(),expected);discardMessageEdit(current.workspace,taskId,id);return {...current,dirty:true};
        },true);saved=true;
        const buffer=draftBuffers.get(key);if(buffer&&buffer.sequence<=sequence&&buffer.text===workingText)draftBuffers.delete(key);
        endEdit();message('Message withdrawn. Original text and replies are retained.');return;
      }
      checkDenyWords(workingText,to??local.workspace.messages?.find(m=>m.id===id)?.to);
      if(inNativeMode()){
        const d=editDraftFor(local.workspace,id),m=local.workspace.messages?.find(m=>m.id===id&&m.taskId===taskId);
        if(!d||!m||m.withdrawnAt!==undefined||d.expectedRevision!==messageRevision(m)||d.expectedText!==messageText(m)||d.expectedAmendmentHead!==nativeAmendmentHead(local.workspace,m.id))throw Error('Message changed. Compare your retained edit first.');
        await submitNativeCommand('edit-message',{node:taskId,expectedHead:nativeNodeHead(taskId),messageID:id,text:workingText},{...d,text:workingText});renderNativeResult();return;
      }
      // An edit another tab or device changed meanwhile is not submitted: both texts go in the box to check first.
      const box=form.querySelector<HTMLTextAreaElement>('#'+editField)!,before=lastShown(box);let both='';
      await viewCommit(current=>{
        if(view!==workspaceView||current.workspace.id!==workspaceId)throw new Error('The workspace changed. Your edit was not submitted.');
        const kept=overStored(box,workingText,editDraftFor(current.workspace,id)?.text??'',before);both=kept===workingText?'':kept;
        updateMessageEdit(current.workspace,taskId,id,kept);text=workingText;changed=!both&&submitMessageEdit(current.workspace,taskId,id);readdressed=!both&&to!==undefined&&setMessageRecipient(current.workspace,taskId,id,to);return {...current,dirty:true};
      },true);saved=true;
      const buffer=draftBuffers.get(key);if(buffer && buffer.sequence<=sequence && buffer.text===text)draftBuffers.delete(key);
      if(both){settled(box,workingText,both);return;}
      if(boxEdit){if(draftBuffers.has(key))render();else{endEdit();focusEdited(id);}message(changed||readdressed?'Edit saved.':'Nothing changed.');return;}
      render();message(changed?'Edit saved. Previous revisions are retained.':'No text change. Edit draft closed.');
    }finally{savingEdit=false;if(waiting&&!saved&&!composerDrafts.has(key))composerDrafts.schedule(key,waiting);if(button.isConnected)button.disabled=false;const current=document.querySelector<HTMLButtonElement>(`#${editForm} button[type="submit"]`);if(current)current.disabled=current.closest('form')!.querySelector('.edit-conflict')!==null;}
  };
  on(editForm,'submit',submitEdit);
  on('discard-edit','click',async e=>{
    const form=(e.target as HTMLElement).closest('form')!,workspaceId=form.dataset.editWorkspace!,taskId=form.dataset.editTask!,id=form.dataset.editId!,sequence=draftSequence,key=editKey(workspaceId,id);
    composerDrafts.take(key);const typed=draftBuffers.get(key)?.text;let kept:Kept[]=[];
    await undoable('discarded an edit',taskId,current=>{if(view!==workspaceView||current.workspace.id!==workspaceId)throw new Error('The workspace changed. Your draft was not discarded.');discardMessageEdit(current.workspace,taskId,id);return {...current,dirty:true};},{publish:true,commit:{view},step:before=>{kept=editKept(before,id,typed);return kept.length?{label:'discarded an edit',target:taskId,tasks:[],edit:id,kept}:null;}});forgetTyped(['message'],taskId);
    if((draftBuffers.get(key)?.sequence??0)<=sequence)draftBuffers.delete(key);if(boxEdit){endEdit();focusEdited(id);}else render();if(kept.length)undoNotice('Edit discarded.');
  });
  on('rebase-edit','click',async e=>{
    const button=e.target as HTMLButtonElement,form=button.closest('form')!,workspaceId=form.dataset.editWorkspace!,taskId=form.dataset.editTask!,id=form.dataset.editId!,expected=button.dataset.currentRevision!,expectedText=JSON.parse(button.dataset.currentText!) as string;
    await viewCommit(current=>{if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Your draft is kept.');rebaseMessageEdit(current.workspace,taskId,id,expected,expectedText,JSON.parse(button.dataset.currentAmendment!));return {...current,dirty:true};},true);render();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-message-history]').forEach(button=>button.onclick=()=>{setActiveHistory({workspaceId:local.workspace.id,taskId:selected!,id:button.dataset.messageHistory!});setHistoryPage(-1);render();});
  on('close-history','click',()=>{setActiveHistory(null);render();});
  for(const direction of [-1,1])on(direction<0?'history-older':'history-newer','click',()=>{setHistoryPage(historyPage+direction);render();});
  document.querySelectorAll<HTMLButtonElement>('[data-message-archive]').forEach(button=>{
    const shown=local.workspace.messages!.find(m=>m.id===button.dataset.messageArchive)!;
    const expected={revision:messageRevision(shown),text:messageText(shown),visibilityText:nativeConversationText(shown)};
    button.onclick=()=>{
    const workspaceId=local.workspace.id,taskId=selected!,id=button.dataset.messageArchive!,archived=button.dataset.archive==='true';button.disabled=true;
    void viewCommit(current=>{if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was archived.');return setMessageArchived(current.workspace,taskId,id,archived,expected)?{...current,dirty:true}:null;},true).then(()=>{
      if(archived){if(activeEdit?.id===id && activeEdit.workspaceId===workspaceId)setActiveEdit(null);if(activeHistory?.id===id && activeHistory.workspaceId===workspaceId)setActiveHistory(null);}
      render();message(archived?'Message archived. Its content and history are retained.':'Message unarchived.');
    }).catch(error).finally(reenable(button));
    };
  });
  on('toggle-archived','click',()=>{setShowArchived(!showArchived);setConversationPage(-1);setActiveEdit(null);setActiveHistory(null);history.replaceState(history.state,'',shortTaskLink(local.workspace,selected!,undefined,titleNamesTask()));render();document.getElementById('toggle-archived')?.focus({preventScroll:true});});
  const box=document.querySelector<HTMLTextAreaElement>('#message-draft'),editing=document.querySelector<HTMLFormElement>('#edit-message-form');
  if(box&&!boxEdit){const to=(document.getElementById('message-to') as HTMLSelectElement|null)?.value;box.placeholder=to==='diary'?'Write in your diary':to==='help'?'Ask Help about Task&I':'Message';}
  if(box)drawn(box,draftBuffers.get(boxEdit?editKey(local.workspace.id,boxEdit):messageKey(local.workspace.id,box.dataset.conversationTask!))?.over??(boxEdit?editDraftFor(local.workspace,boxEdit):draftFor(local.workspace,box.dataset.conversationTask!))?.text??'');
  if(editing)drawn(editing.querySelector('#edit-message-text'),draftBuffers.get(editKey(local.workspace.id,editing.dataset.editId!))?.over??editDraftFor(local.workspace,editing.dataset.editId!)?.text??'');
  if(!boxEdit)on('message-draft','input', e => {
    const input=e.target as HTMLTextAreaElement;if(view!==workspaceView||!input.isConnected)return;
    const id=input.dataset.conversationTask!, workspaceId=input.dataset.conversationWorkspace!, text=textareaFieldText(input), sequence=++draftSequence;
    const wasPending=!!draftFor(local.workspace,id)?.text.trim();
    refreshChoice(choiceHere(workspaceId,id,text));markPostNext(toSend(id,text));
    const key=messageKey(workspaceId,id); draftBuffers.set(key,{text,sequence,over:lastShown(input)});
    const status=document.getElementById('draft-status'); if(status) status.textContent='';
    composerDrafts.schedule(key,async()=>{try {
      const full=mostTyped(key,draftFor(local.workspace,mergedInto(local.workspace,id))?.id,text);
      const saved=await draftSaves.save(key,text,latest=>draftCommit(full,()=>mergedInto(local.workspace,id),view,current=>{
        if(view!==workspaceView||current.workspace.id!==workspaceId) throw new Error('The workspace changed before this draft could save. Keep a copy of your text.');
        // Merged into another task on another device as it was typed: it is that one's draft.
        const into=mergedInto(current.workspace,id),d=draftFor(current.workspace,into);setMessageDraft(current.workspace,into,overStored(input,latest(),d?.text??''),d?.replyTo ?? null);keepDraftDiary(current.workspace,into); return {...current,dirty:true};
      }));
      if(draftBuffers.get(key)?.sequence===sequence) {
        settled(input,text,draftFor(saved.workspace,id)?.text??text);
        draftBuffers.delete(key);
        const visible=document.querySelector<HTMLTextAreaElement>('#message-draft');
        if(visible?.dataset.conversationTask===id && visible.dataset.conversationWorkspace===workspaceId) document.getElementById('draft-status')!.textContent='';
        if(selected===id&&local.workspace.id===workspaceId&&wasPending!==!!text.trim())refreshArchiveAvailability();
      }
    } catch(e) { if(selected===id&&local.workspace.id===workspaceId&&wasPending!==!!text.trim())refreshArchiveAvailability();if(draftBuffers.get(key)?.sequence===sequence) draftBuffers.get(key)!.failed=true;  draftUnsaved(e); }});
  });
  on('message-draft','blur',()=>void composerDrafts.flush());
  document.querySelectorAll<HTMLButtonElement>('[data-message-visibility]').forEach(button=>{
    const id=selected!,workspaceId=local.workspace.id,view=workspaceView,messageId=button.dataset.messageVisibility!,withdrawn=button.dataset.withdraw==='true';
    const shown=local.workspace.messages!.find(m=>m.id===messageId&&m.taskId===id)!;
    const expected={revision:messageRevision(shown),text:messageText(shown),withdrawnAt:shown.withdrawnAt,...(nativeHumanMessage(local.workspace,shown)?{amendmentHead:nativeAmendmentHead(local.workspace,shown.id)}:{})};
    button.onclick=()=>{
      if(!button.isConnected||button.disabled)return;
      if(inNativeMode()){
        if(!withdrawn){message('Native restoration is unsupported. Input retained.');return;}
        const m=local.workspace.messages?.find(m=>m.id===messageId&&m.taskId===id);
        if(!m||messageRevision(m)!==expected.revision||messageText(m)!==expected.text||m.withdrawnAt!==expected.withdrawnAt){message('Message changed; review before withdrawing.');return;}
        if(!confirm('Withdraw this message in Native? Replies and native history are retained.'))return;
        button.disabled=true;void submitNativeCommand('withdraw-message',{node:id,expectedHead:nativeNodeHead(id),messageID:messageId},expected).then(()=>renderNativeResult()).catch(error).finally(reenable(button));return;
      }
      if(withdrawn&&shown.author==='local'&&!local.workspace.nativeImport){
        if(agentStillLoading(shown.replyTo)){message(STILL_LOADING);return;}
        if(!confirm('Delete this message? Its words go from all your devices. Undo brings them back until you close or reload this tab.'))return;
        button.disabled=true;
        void undoable('deleted a message',id,current=>{
          if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was deleted.');
          deleteMessage(current.workspace,id,messageId,Date.now(),expected);
          return {...current,dirty:true};
        },{publish:true,commit:{view},step:(before,after)=>({label:'deleted a message',target:id,tasks:[],kept:messageKept(before,after,messageId)})}).then(()=>{render();undoNotice('Message deleted.');}).catch(error).finally(reenable(button));
        return;
      }
      if(withdrawn){if(!confirm(local.workspace.nativeImport?'Delete this message? Its text will be replaced by a deletion marker. Replies and audit history will be preserved. This is a new local intent; original native source stays unchanged.':'Withdraw this message? Its original text is retained in the workspace and backups. Replies stay linked. You can restore it later.'))return;}
      else if(nativeHumanMessage(local.workspace,shown)&&!confirm('Record a local restoration of this imported human message? Original native source stays preserved.'))return;
      if(nativeHumanMessage(local.workspace,shown))nativeAmendmentChoices.add(nativeAmendmentChoiceKey(shown.id));
      button.disabled=true;
      void commit(current=>{
        if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was withdrawn or restored.');
        if(!setMessageWithdrawn(current.workspace,id,messageId,withdrawn,Date.now(),expected))return null;
        return {...current,dirty:true};
      },true,{view}).then(()=>{render();message(withdrawn?'Message withdrawn. Original text is retained in backups.':'Message restored.');}).catch(error).finally(reenable(button));
    };
  });
  bindReplies(document);bindConnectionReplies();if(selected)bindHelpCards(selected);
  bindConversationImages(inNativeMode()||boxEdit?null:document.querySelector<HTMLFormElement>('#message-form'),keepDraftDiary);
  bindLongMessages();
  on('message-to','change',e=>{
    const select=e.target as HTMLSelectElement;if(view!==workspaceView||!select.isConnected)return;
    if(globalThis.TASKANDEYE_HOSTED&&select.value==='connect'){select.value=select.querySelector<HTMLOptionElement>('option[selected]')?.value??'';connectAgent();return;}
    pickTo(select.value as Choice,'message-to');
  });
  on('to-me','click',()=>{if(view===workspaceView)toggleTo('owner','to-me');});
  document.querySelectorAll<HTMLSelectElement>('[data-message-to]').forEach(select=>{
    const id=selected!,workspaceId=local.workspace.id,messageId=select.dataset.messageTo!;
    select.onchange=()=>{if(!select.isConnected||view!==workspaceView||!select.value)return;select.disabled=true;
      const to=select.value as MessageRecipient;
      void viewCommit(current=>{if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was changed.');return setMessageRecipient(current.workspace,id,messageId,to)?{...current,dirty:true}:null;},true)
        .then(()=>{render();message(to==='diary'?'Now in your diary.':`Message is now to ${recipientName(to,local.workspace.messages?.find(m=>m.id===messageId)?.taskId??id,false)}.`);}).catch(error).finally(reenable(select));
    };
  });
  document.querySelectorAll<HTMLButtonElement>('[data-close-task]').forEach(button=>button.onclick=()=>document.getElementById('done')?.click());
  document.querySelectorAll<HTMLButtonElement>('[data-thread-done]').forEach(button=>{
    const id=selected!,workspaceId=local.workspace.id,root=button.dataset.threadDone!,done=button.dataset.done==='true';
    button.onclick=()=>{if(!button.isConnected||button.disabled||view!==workspaceView)return;
      if(!button.hasAttribute('data-connection')&&agentStillLoading(root)){message(STILL_LOADING);return;}
      button.disabled=true;
      const saved=button.hasAttribute('data-connection')?ownerPost(local.syncScope!,{action:'thread-done',root,task:postTask(id,root),done})
        :viewCommit(current=>{if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was changed.');return setThreadDone(current.workspace,id,root,done)?{...current,dirty:true}:null;},true);
      // The conversation becomes its line where its first message was, or that message where the line was, and keeps focus. A
      // link to one of its messages, as the address names the reply just sent, would open it again: the address drops it.
      void saved.then(()=>{
        opened.delete(root);
        const row=()=>done?document.querySelector<HTMLElement>(`#conversation-messages>[data-thread-line="${CSS.escape(lineOf.get(root)??root)}"]`):cardOf(root),here=selected===id,linked=readTaskLink(location.hash,local.workspace);
        if(done&&here&&linked.kind==='task'&&linked.messageId&&rootOf.get(linked.messageId)===root)history.replaceState(history.state,'',shortTaskLink(local.workspace,id,undefined,titleNamesTask()));
        holdStill(cardOf(root)??document.querySelector(`#conversation-messages>[data-thread-line="${CSS.escape(root)}"]`),render,'thread-done',row);
        if(here)refocus(focusOf(row()),'thread-done');
        message(done?'Conversation done.':'Conversation reopened.');
      }).catch(error).finally(reenable(button));
    };
  });
  // Beta: an agent at work opens its details on a resting mouse or keyboard focus too, and closes once the mouse leaves. A
  // redraw (a sync, an agent round) puts back the card that was open, and focus on Ask for an ETA. A press opens no message.
  announceWorking(selected);
  document.querySelectorAll<HTMLButtonElement>('button.working-avatar').forEach(button=>{
    const popup=button.nextElementSibling as HTMLElement,eta=popup.querySelector<HTMLButtonElement>('[data-ask-eta]')!;let leaving:ReturnType<typeof setTimeout>|undefined;
    button.addEventListener('click',e=>e.stopPropagation());popup.onclick=e=>e.stopPropagation();
    popup.ontoggle=e=>{workingCard=(e as ToggleEvent).newState==='open'?popup.id:null;};
    eta.onfocus=()=>{etaFocused=true;};eta.onblur=()=>{if(eta.isConnected)etaFocused=false;};
    if(workingCard===popup.id){popup.showPopover();if(etaFocused)eta.focus({preventScroll:true});}
    const show=()=>{clearTimeout(leaving);if(!popup.matches(':popover-open'))popup.showPopover();},settle=(e:PointerEvent)=>{if(e.pointerType==='touch')return;clearTimeout(leaving);leaving=setTimeout(()=>{if(popup.matches(':popover-open')&&!popup.matches(':hover')&&!button.matches(':hover')&&!popup.contains(document.activeElement))popup.hidePopover();},300);};
    button.onpointerenter=e=>{if(e.pointerType!=='touch')show();};
    button.onfocus=()=>{if(button.matches(':focus-visible'))show();};
    button.onpointerleave=popup.onpointerleave=settle;
  });
  // A card a redraw removed (the work ended, another task opened) is not opened again by a later lease.
  if(workingCard&&!document.getElementById(workingCard)){workingCard=null;etaFocused=false;}
  // Ask for an ETA asks that agent at once, in the background: nothing goes in the conversation.
  document.querySelectorAll<HTMLButtonElement>('[data-ask-eta]').forEach(button=>{
    const id=button.dataset.askEta!;
    button.onclick=e=>{e.stopPropagation();if(!button.isConnected||button.disabled||view!==workspaceView)return;button.disabled=true;
      void askStatusNow(id).then(asked=>{workingCard=null;etaFocused=false;render();message(asked?'Asked for an ETA.':'Nobody is at work on this now.');}).catch(error).finally(reenable(button));
    };
  });
  on('cancel-reply','click', async()=>{
    const id=selected!, workspaceId=local.workspace.id;
    replyAim=null;
    if(!draftFor(local.workspace,id)?.replyTo){render();focusField(document.getElementById('message-draft'),'cancel-reply');return;}
    await viewCommit(current=>{
      if(current.workspace.id!==workspaceId) throw new Error('The workspace changed. Your draft is kept.');
      setMessageDraft(current.workspace,id,draftFor(current.workspace,id)?.text ?? '',null); return {...current,dirty:true};
    }); render();
  });
  const post=async(form:HTMLFormElement):Promise<boolean>=>{
    if(sendingMessage||view!==workspaceView||!form.isConnected)return false;
    const id=form.dataset.conversationTask!, workspaceId=form.dataset.conversationWorkspace!;
    if(holdForAttach(id))return false;
    const attachSince=attachStamp(id);
    sendingMessage=true; const button=form.querySelector<HTMLButtonElement>('button[type="submit"]')!; button.disabled=true;
    let savedId: string | null = null;
    const key=messageKey(workspaceId,id), sequenceAtSubmit=draftSequence,field=form.querySelector<HTMLTextAreaElement>('#message-draft')!,text=textareaFieldText(field),before=lastShown(field);
    const waiting=composerDrafts.take(key);
    // What was chosen for this message ends with it, but not what was chosen since, or for another task moved on to meanwhile.
    const choice=toChoice,saidAt=saidKey(workspaceId,id),chosen=said.get(saidAt);
    const chosenDone=(to:MessageRecipient|undefined)=>{if(said.get(saidAt)===chosen)said.delete(saidAt);if(to&&toChoice===choice&&choice?.workspace===workspaceId&&choice.task===id)toChoice=null;};
    // Enter posts with the cursor still in the box, and a redraw brings a focused box back as it was: empty it once sent.
    const sent=()=>{if(textareaFieldText(field)===text){field.value='';shows(field,'');markPostNext(false);}};
    let refused=false;
    try {
      // To Help: it answers here, and the box goes back to a note. The question is no message (help-said.ts).
      if(askingHelp(workspaceId,id)){
        if(!text.trim())throw new Error('Type a question for Help first.');
        if([...text].length>500)throw new Error('That is too long for Help. Try one short question.');
        if(draftFor(local.workspace,id)?.images?.length)throw new Error('Help can’t look at pictures. Take the picture off first; your question is kept.');
        const asked=await askHere(text.trim(),id);let kept='',others='';
        await viewCommit(current=>{
          if(view!==workspaceView||current.workspace.id!==workspaceId)throw new Error('The workspace changed. Your question was not asked.');
          others=unseen(field,text,draftFor(current.workspace,id)?.text??'');
          kept=keepAsked(current.workspace,id,asked);setMessageDraft(current.workspace,id,others,null);return{...current,dirty:true};
        },true);
        const typed=draftBuffers.get(key);if(typed&&typed.sequence<=sequenceAtSubmit&&typed.text===text)draftBuffers.delete(key);
        // The question is kept as Help's, not as a message, so it is not looked for among the messages (typed-log.ts).
        setAskingHelp(workspaceId,id,false);forgetTyped(['message'],id);sent();if(others&&!field.value){field.value=others;shows(field,others);}endAttach(id,attachSince);justSent(kept);render();announceHelp(asked);return true;
      }
      checkSendLength(text);checkDenyWords(text,composerTo(workspaceId,id));
      if(inNativeMode()){
        await viewCommit(current=>{setMessageDraft(current.workspace,id,text,draftFor(current.workspace,id)?.replyTo??null);return{...current,dirty:true};},true);
        const d=draftFor(local.workspace,id)!;const target=d.replyTo?local.workspace.messages?.find(m=>m.id===d.replyTo&&m.taskId===id):null;
        if(d.replyTo&&(!target||target.withdrawnAt!==undefined||d.replyRevision!==messageRevision(target)))throw Error('Reply target changed. Choose Reply again; text retained.');
        await submitNativeCommand('append-message',{node:id,expectedHead:nativeNodeHead(id),text,replyTo:d.replyTo},d);
        const buffer=draftBuffers.get(key);if(buffer&&buffer.sequence<=sequenceAtSubmit&&buffer.text===text)draftBuffers.delete(key);renderNativeResult();return true;
      }
      const aim=aimFor(workspaceId,id),replyTo=draftFor(local.workspace,id)?.replyTo??null,to=composerTo(workspaceId,id),live=liveOn(id),assistant=to===ASSISTANT,noReply=(to!==undefined)&&noReplyOn(workspaceId,id,text);
      const blocks=blockingOn(workspaceId,id,text),blocking=blocks===blockingAuto(workspaceId,id,text)?undefined:blocks;
      if(assistant&&!text.trim())throw new Error('Write your question first: Assistant can’t see pictures.');
      if(aim&&to!=='diary'&&!assistant&&replyTo===null&&connectionReplies(id).some(r=>r.id===aim.id)){
        if(!text.trim())throw new Error('Write a message before saving. Your draft is kept.');
        if(draftFor(local.workspace,id)?.images)throw new Error('A reply to an agent carries text only. Remove the images or the reply target; your draft is kept.');
        const body=quoteReply(aim.quote,text),was=draftFor(local.workspace,id)?.text??'';
        checkAgentReply(body);
        if(sentElsewhere(field,text,was)){refused=true;shows(field,was);throw new Error('Already sent or changed in another tab.');}
        const elsewhere=writtenElsewhere(field,text,was);
        if(replyPost?.key!==key||replyPost.aim!==aim.id||replyPost.text!==body||replyPost.to!==to||replyPost.live!==live||replyPost.noReply!==noReply)replyPost={key,aim:aim.id,text:body,to,live,noReply,id:crypto.randomUUID()};
        const posted:{receipt?:AgentPost}|undefined=await ownerPost(local.syncScope!,{action:'reply',id:replyPost.id,taskId:postTask(id,aim.id),replyTo:aim.id,text:body,...(to?{to}:{}),...(live?{live:true}:{}),...(noReply?{needsReply:false}:{})}).catch((e:{code?:string})=>{if(e.code!=='receipt_collision')throw e;});
        const postId=replyPost.id;
        let theirs='';
        await viewCommit(current=>{
          if(current.workspace.id!==workspaceId)return null;
          const receipt=posted?.receipt,copied=blocking===undefined||!receipt?null:withAgentPosts(current.workspace,[...connectionReplies(id),receipt],receipt.author)??current.workspace;
          const held=!!copied&&setMessageBlocking(copied,receipt!.id,blocking!);if(held)current={...current,workspace:copied,dirty:true};
          const draft=draftFor(current.workspace,id),stored=draft?.text??'';
          theirs=elsewhere||stored!==was&&stored!==text?stored:'';
          if(theirs||!draft)return held?current:null;
          setMessageDraft(current.workspace,id,'',null,undefined,draft.images??null);return {...current,dirty:true};
        },true);
        justSent(postId);replyPost=null;if(replyAim===aim)replyAim=null;chosenDone(to);if(liveOn(id))setLive(id,true);
        const buffered=draftBuffers.get(key);if(buffered&&buffered.sequence<=sequenceAtSubmit&&buffered.text===text)draftBuffers.delete(key);
        // Kept by the connection, not in the workspace.
        forgetTyped(['message'],id);sent();if(theirs&&!field.value){field.value=theirs;shows(field,theirs);}endAttach(id,attachSince);render();if(selected!==id)sentAway(workspaceId,id,postId);return true;
      }
      if((text.trim())&&selected===id){showSending(text);await painted();}
      // A draft another tab or device saved on this task meanwhile is not sent with this one: it stays, as the draft.
      let theirs='';
      await viewCommit(current=>{
        if(view!==workspaceView||current.workspace.id!==workspaceId) throw new Error('The workspace changed. Your message was not submitted.');
        const replyTo=draftFor(current.workspace,id)?.replyTo??null,under=draftFor(current.workspace,id)?.text??'';
        // The text stays in the box; the field now knows what is stored, so Send pressed again sends it.
        if(sentElsewhere(field,text,under)){refused=true;shows(field,under);throw new Error('Already sent or changed in another tab.');}
        theirs=unseen(field,text,under,before);
        setMessageDraft(current.workspace,id,replyTo!==null&&aim?.id===replyTo?quoteReply(aim.quote,text):text,replyTo);const saved=submitMessageDraft(current.workspace,id,Date.now(),to,live,noReply,blocking); savedId=saved.id;
        if(theirs)setMessageDraft(current.workspace,id,theirs,null,undefined,null);
        return {...current,dirty:true};
      },true);
      if((aim?.id===replyTo||assistant)&&replyAim===aim)replyAim=null;
      chosenDone(to);if(assistant&&savedId)void askAssistant(savedId);
      const buffered=draftBuffers.get(key); if(buffered && buffered.sequence<=sequenceAtSubmit && buffered.text===text) draftBuffers.delete(key);
      if(to!=='diary'&&liveOn(id))setLive(id,true);
      if(theirs&&textareaFieldText(field)===`${text}\n\n${theirs}`)field.value='';
      sent();if(theirs&&!field.value){field.value=theirs;shows(field,theirs);}endAttach(id,attachSince);if(savedId)justSent(savedId);if(selected===id && local.workspace.id===workspaceId) selectTask(id,savedId!); else render();
      if(selected!==id&&savedId&&!theirs)sentAway(workspaceId,id,savedId);
      else message(theirs?'Message saved on this device. The draft another tab or device wrote on this task is in the box.':'Message saved on this device.');return true;
    } catch(e) {document.querySelector('.message-list>[data-sending]')?.remove();if(waiting&&!refused&&!composerDrafts.has(key))composerDrafts.schedule(key,waiting);throw e;}
    finally {sendingMessage=false; if(button.isConnected) button.disabled=false; const currentButton=document.querySelector<HTMLButtonElement>('#message-form button[type="submit"]');if(currentButton)currentButton.disabled=false;}
  };
  if(!boxEdit)on('message-form','submit',e=>post(e.target as HTMLFormElement));
  // Pressing Send or Send and next leaves the box focused, so the keyboard stays up and the next words go in (R6).
  for(const button of document.querySelectorAll<HTMLButtonElement>('#message-form .post-message'))for(const kind of ['pointerdown','mousedown'])button.addEventListener(kind,e=>{if(document.activeElement?.id==='message-draft')e.preventDefault();});
  const choose=(c:ReplyChoice)=>{
    const field=document.getElementById('message-draft') as HTMLTextAreaElement,form=field.closest('form')!,id=form.dataset.conversationTask!,workspaceId=form.dataset.conversationWorkspace!,kept=saidBy(c);
    if(kept)said.set(saidKey(workspaceId,id),kept);else said.delete(saidKey(workspaceId,id));
    setDeny(field,c==='deny'&&toAgent(workspaceId,id));refreshChoice(choiceHere(workspaceId,id,textareaFieldText(field)));
  };
  bindReplyChoice(choose);
  // Pressed again, Deny goes back to what it was before: the usual.
  on('deny-chip','click',()=>{const field=document.getElementById('message-draft') as HTMLTextAreaElement,on=isDeny(textareaFieldText(field));if(boxEdit||on)setDeny(field,!on);else choose('deny');});
  on('live-mode','click',()=>{
    const id=document.querySelector<HTMLFormElement>('#message-form')!.dataset.conversationTask!,live=!(liveOn(id)||breaksIn(id));
    setLive(id,live);void setBreakIn(id,live).catch(error);render();document.getElementById('live-mode')?.focus({preventScroll:true});message(live?'Live for 30 minutes after your last message: Next brings the reply first.':'Live off.');
  });
  // Beta: the › beside the box posts what is there to send as the up arrow does, then presses Next; an empty box is just Next.
  on('post-next','click',async()=>{
    const form=document.querySelector<HTMLFormElement>('#message-form')!;
    if(holdForAttach(form.dataset.conversationTask!))return;
    if(askingHelp(form.dataset.conversationWorkspace!,form.dataset.conversationTask!)&&toSend(form.dataset.conversationTask!,textareaFieldText(form.querySelector<HTMLTextAreaElement>('#message-draft')!))){await post(form);return;}
    if(toSend(form.dataset.conversationTask!,textareaFieldText(form.querySelector<HTMLTextAreaElement>('#message-draft')!))){
      if(sendingMessage||view!==workspaceView)return;
      // The save can wait on storage or a queue of other saves: Next does not, and the task it leaves is not offered again.
      const sending=post(form);
      if(!sendingMessage){await sending;return;}
      sending.catch(error);
      moveOnFrom(form.dataset.conversationTask!);
    }
    document.getElementById('next')?.click();
  });
  for(const direction of [-1,1]) on(direction<0?'messages-older':'messages-newer','click',()=>{
    setConversationPage(conversationPage+direction); history.replaceState(history.state,'',shortTaskLink(local.workspace,selected!,undefined,titleNamesTask()));render();
  });
}
