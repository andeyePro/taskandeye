import{AGENT_PERSONAS,agentOf,connectionFor,recipientChoices,recipientOf,taskAssignee,taskAuthor,usualRecipient}from'../agent-exchange';
import{AWAITING_ESCALATE_LIVE_MS,AWAITING_ESCALATE_MS,closedContext,ownerClosed,type Receipt}from'../message-lifecycle';
import{awaitingMessages,dismissAwaiting,escalation,needsHim,taskClosedAt,type Awaiting,type Escalation,type Post,type Said}from'../awaiting';
import{messageDeleted,messageText,replyQuote,setMessageDraft,setMessageRecipient,submitMessageDraft}from'../conversation';
import{MODEL_LATE_MS}from'../agent-model';
import type{MessageRecipient,Workspace}from'../model';
import{taskLink}from'../navigation';
import{escapeHtml as esc}from'../plain-links';
import'./awaiting.css';
import{agentName,agentShown,allowModel,modelFor,connectedGrants,connectedPersonas,contactFor,grantName,listeningText,permissionAsk,wakingFor,type Contact,type Waking}from'./agent-connections';
import{waitingText}from'../agent-permission';
import{AGENT_GLYPH,agentJournal,busyLease,ownerPost,participantAvatar,askAwaiting,statusUnheardOn,workingOf}from'./agent-exchange';
import{allConnectionReplies,allThreadMarks,allUnread,ownReply,postTask,readAll,repliesRead}from'./browser-agent-connection';
import{error,message}from'./dom';
import{undoable,undoNotice}from'./undo';
import{awaitingKept}from'../record-undo';
import{backgroundRender,local,viewCommit,workspaceView}from'./state';
import{keepPanels}from'./panel-keeper';
import{sharedNow,sharing}from'../share-work';

export type Item=Awaiting&{reason:Escalation|null;name:string;contact:Contact|undefined;waiting?:string;wake?:Waking;busy?:{task:string;title:string};stopped?:{since:number;until:number}};
const firstLine=(text:string)=>text.split('\n').find(l=>l.trim())?.trim()??'';
const clock=(ms:number)=>new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'}).format(ms);
// "3 min", "2 h", "4 d": the age of a message waiting.
function ageText(ms:number):string{
 const m=Math.max(1,Math.floor(ms/60000));
 return m<60?`${m} min`:m<48*60?`${Math.floor(m/60)} h`:`${Math.floor(m/1440)} d`;
}
export{AWAITING_ESCALATE_LIVE_MS,AWAITING_ESCALATE_MS};
const same=(a:readonly unknown[],b:readonly unknown[])=>a.length===b.length&&a.every((k,i)=>k===b[i]);
type AnsweredIn={message:string;agent:string;where:string;at:number;note?:string|undefined};
let receiptMemo:{key:unknown[];value:{noReplies:Receipt[];answers:AnsweredIn[];all:Receipt[]}}|null=null;
function lists():{noReplies:Receipt[];answers:AnsweredIn[];all:Receipt[]}{
 const w=local.workspace,actions=agentJournal()?.actions,key=[w.noReplyReceipts,w.answeredElsewhere,actions];
 if(receiptMemo&&same(receiptMemo.key,key))return receiptMemo.value;
 const pending=(kind:string)=>(actions??[]).filter(a=>a.kind===kind&&typeof a.fields?.message==='string');
 const noReplies=[...(w.noReplyReceipts??[]).map(r=>({message:r.message,agent:r.agent,at:r.at})),...pending('no_reply').map(a=>({message:String(a.fields!.message),agent:a.agent,at:a.at}))];
 const answers=[...w.answeredElsewhere??[],...pending('answered').filter(a=>typeof a.fields?.where==='string'&&!w.answeredElsewhere?.some(r=>r.message===a.fields!.message&&r.agent===a.agent)).map(a=>({message:String(a.fields!.message),agent:a.agent,where:String(a.fields!.where),at:a.at,...typeof a.fields?.note==='string'?{note:a.fields.note}:{}}))];
 receiptMemo={key,value:{noReplies,answers,all:[...noReplies,...answers]}};return receiptMemo.value;
}
const receipts=():Receipt[]=>lists().all;
export const noReplyReceipt=(id:string):Receipt|undefined=>lists().noReplies.find(r=>r.message===id);
// Where an agent said it answered a message elsewhere: the message or task that holds the answer, shown as "Answered in" beneath it.
// The agents' `answered {message, where}` records, which close their messages as no_reply receipts do.
const answeredMarks=():AnsweredIn[]=>lists().answers;
export const answeredIn=(id:string):AnsweredIn|undefined=>answeredMarks().find(r=>r.message===id);
// What waits, before escalation: worked out again only when the messages, the replies, the connections, the receipts or the dismissals change.
let memo:{key:unknown[];value:Awaiting[]}|null=null;
function waiting(now:number):Awaiting[]{
 const w=local.workspace,replies=allConnectionReplies(),grants=connectedGrants(),got=receipts(),acts=agentJournal()?.actions,key=[w.messages,w.tasks,w.awaitingDismissals,w.threadsDone,replies,got,acts,allThreadMarks(),grants.map(g=>`${g.gid} ${g.root}`).join(),Math.floor(now/60000)];
 if(memo&&same(memo.key,key))return memo.value;
 const humanId=w.personal?.humanId,held=new Set(replies.map(r=>r.id)),tasks=new Map(w.tasks.map(t=>[t.id,t]));
 const persona=(name:string)=>Object.keys(AGENT_PERSONAS).find(p=>AGENT_PERSONAS[p]===name);
 const posts:Post[]=[
  ...replies.filter(r=>!ownReply(r)).flatMap(r=>{const p=persona(r.author);return p?[{id:r.id,taskId:r.taskId,createdAt:r.createdAt,persona:p,gid:r.gid,sentAt:r.sentAt,answers:r.answers}]:[];}),
  ...(w.messages??[]).filter(m=>!held.has(m.id)&&!m.assistant).flatMap(m=>{const p=agentOf(m.author);return p?[{id:m.id,taskId:m.taskId,createdAt:m.createdAt,persona:p,answers:m.answers}]:[];}),
 ];
 const written=new Set((w.messages??[]).map(m=>m.id)),postById=new Map(posts.map(p=>[p.id,p])),owner:Said[]=[
  ...(w.messages??[]).filter(m=>m.author==='local'&&(m.actorId===undefined||m.actorId===humanId)&&!messageDeleted(m)).map(m=>{const rev=m.revisions?.at(-1);return{id:m.id,taskId:m.taskId,replyTo:m.replyTo,createdAt:m.createdAt,text:replyQuote(messageText(m))?.body??messageText(m),to:m.to,needsReply:m.needsReply,live:m.live,withdrawnAt:m.withdrawnAt,...rev?{editedAt:rev.createdAt,revision:rev.id}:{}};}),
  ...replies.filter(r=>ownReply(r)&&!written.has(r.id)).map(r=>({id:r.id,taskId:r.taskId,replyTo:r.replyTo,createdAt:r.createdAt,text:replyQuote(r.text)?.body??r.text,to:r.to,needsReply:r.needsReply,live:r.live})),
 ];
 const poster=new Map<string,Set<string>>();
 for(const p of posts){if(!poster.has(p.taskId))poster.set(p.taskId,new Set());poster.get(p.taskId)!.add(p.persona);}
 const derive=(m:Said)=>{
  const t=tasks.get(m.taskId),post=m.replyTo===null?undefined:postById.get(m.replyTo);
  if(post)return{persona:post.persona,...post.gid!==undefined?{gid:post.gid}:{}};
  const seen=[...poster.get(m.taskId)??[]],agent=t?(agentOf(taskAssignee(t))??(t&&taskAuthor(t))??(seen.length===1?seen[0]!:null)):null;
  return agent?recipientOf(usualRecipient(w,grants,m.taskId,agent)):null;
 };
 const closed=closedContext({closedTasks:ownerClosed(taskClosedAt(w),(acts??[]).filter(a=>a.by!=='owner'&&a.applied_at!==null).flatMap(a=>[a.task,...Array.isArray(a.after?.closed)?a.after.closed as string[]:[]].map(task=>({kind:a.kind,task,at:a.at})))),items:[...(w.messages??[]).map(m=>({id:m.id,taskId:m.taskId,replyTo:m.replyTo,createdAt:m.createdAt})),...replies.map(r=>({id:r.id,taskId:r.taskId,replyTo:r.replyTo,createdAt:r.createdAt}))],marks:[...(w.threadsDone??[]),...allThreadMarks()]});
 const value=awaitingMessages({owner,posts,dismissed:w.awaitingDismissals??[],receipts:got,closed,derive});
 memo={key,value};
 return value;
}
let itemsMemo:{key:unknown[];value:Item[]}|null=null;
export function awaitingItems(now=sharedNow()):Item[]{
 const w=local.workspace,grants=connectedGrants(),found=waiting(now),journal=agentJournal();
 // The first full read of the connections' replies, and their leases: before it nothing is judged, so what was answered while this page was shut is not flagged as it opens.
 const ready=grants.length===0||repliesRead()&&journal!==null;
 const waitingOn=(gid:string|undefined,c:Contact|undefined)=>{const a=gid!==undefined&&c&&!c.listening?permissionAsk(gid):undefined;return a?{waiting:a.task}:{};};
 const key=[found,w.tasks,journal,ready,grants.map(g=>{const c=contactFor(g.gid);return `${c?`${c.listening}${c.at}`:'-'}${wakingFor(g.gid,now)?.text??''}`;}).join(),Math.floor(now/10000)];
 if(itemsMemo&&same(itemsMemo.key,key))return itemsMemo.value;
 const value=found.filter(a=>w.tasks.some(t=>t.id===a.taskId)).map(a=>{
  const lease=workingOf(a.taskId),mine=lease&&lease.agent===a.persona&&(a.gid===undefined||lease.gid===undefined||lease.gid===a.gid)?lease:null;
  const gid=a.gid??connectionFor(w,grants,a.persona,a.taskId)?.gid,contact=gid===undefined?undefined:contactFor(gid);
  // A live lease on another task is alive: it is busy there, not deaf.
  const other=mine?undefined:busyLease(a.persona,gid,a.taskId),busy=other?{task:other.task,title:w.tasks.find(t=>t.id===other.task)?.title||'Untitled task'}:undefined;
  const wake=gid===undefined?undefined:wakingFor(gid,now),listening=grants.length?(gid===undefined?false:wake?!wake.failed:contact?.listening):undefined;
  const reason=wake?.next!==undefined&&wake.next>now?null:escalation(a,{now,working:mine?{state:mine.state,until:mine.until}:null,listening,busy:!!busy,ready,unheard:mine?.state==='working'&&statusUnheardOn(a.taskId,a.persona,now)});
  return{...a,reason,name:a.gid!==undefined?grantName(a.gid,a.persona,false):agentName(a.persona,a.taskId,false),contact,...wake?{wake}:{},...waitingOn(gid,contact),...busy?{busy}:{},...mine?.state==='stopped'?{stopped:{since:mine.since,until:mine.until}}:{}};
 });
 itemsMemo={key,value};
 return value;
}
export const awaitingIds=():ReadonlySet<string>=>new Set(awaitingItems().map(i=>i.id));
const escalated=(items=awaitingItems())=>needsHim(items);
export const escalatedTasks=():string[]=>[...new Set(escalated().map(i=>i.taskId))];
export function escalatedBy(taskId:string):{name:string;ask:string}|undefined{
 const i=escalated().find(i=>i.taskId===taskId);
 return i&&{name:i.name,ask:i.waiting!==undefined?`${i.name} is waiting for your answer before it can read your message.`:i.reason==='not-listening'?`${i.name} isn’t listening, so it can’t answer you. Start it, or send your message to another agent.`:i.reason==='stopped'?`${i.name} stopped without answering you. Send your message again, or to another agent.`:`${i.name} is not responding. Send your message again, or to another agent.`};
}
export const awaitingCount=():number=>awaitingItems().length;

const waitingWords=(i:Item,now:number)=>`Waiting for ${i.name} · ${ageText(now-i.createdAt)}${i.busy?` · Busy on ${i.busy.title}`:i.wake?` · ${i.wake.text}`:''}`;
// "Waiting for Claude · 12 min": the oldest message waiting on the task, in the task panel.
export function awaitingBadge(taskId:string,now=Date.now()):string{
 const i=awaitingItems(now).find(x=>x.taskId===taskId);
 return i?`<span class="awaiting-badge"${i.reason?' data-escalated':''} data-awaiting-task="${esc(taskId)}">${esc(waitingWords(i,now))}</span>`:'';
}
export function awaitingGlyph(taskId:string,now=Date.now()):string{
 const i=awaitingItems(now).find(x=>x.taskId===taskId);if(!i)return '';
 const shown=agentShown(i.gid??connectionFor(local.workspace,connectedGrants(),i.persona,i.taskId)?.gid),words=waitingWords(i,now);
 return `<span class="awaiting-glyph"${i.reason?' data-escalated':''}${now-i.createdAt>30_000?' data-still=""':''}${shown?` data-colour="${shown.colour}"`:''} data-awaiting-task="${esc(taskId)}" title="${esc(words)}">${shown?participantAvatar(shown):`<span class="reply-avatar" aria-hidden="true">${AGENT_GLYPH[i.persona]??''}</span>`}<span class="visually-hidden">${esc(words)}</span></span>`;
}
const why=(i:Item,now:number):string=>i.stopped&&i.reason==='stopped'?`${i.name} stopped without replying (${clock(i.stopped.since)}–${clock(i.stopped.until)})`
 :i.reason==='unanswered'?`${i.name} has not answered Task&I’s 3 asks for an ETA`:i.reason==='not-listening'?(i.waiting!==undefined?waitingText(i.name):i.wake?i.wake.text:i.contact?listeningText(i.contact,now):'Not listening'):`No reply for ${ageText(now-i.createdAt)}${i.busy?` · Busy on ${i.busy.title}`:''}`;
// The sheet's choices for Send to…: every other connection that can see the task, by name, with how it is doing.
function sendChoices(i:Item):{to:MessageRecipient;label:string}[]{
 const w=local.workspace,grants=connectedGrants(),here=i.gid!==undefined?`agent:${i.persona}#${i.gid}`:null;
 const all=recipientChoices(w,grants,i.taskId,[...new Set(connectedPersonas())]).filter(to=>to!=='owner'),other=all.filter(to=>to!==here&&!(here===null&&recipientOf(to)?.persona===i.persona&&recipientOf(to)?.gid===undefined));
 // With no other connection the same one is offered, so Send to… is always there to use once one is.
 return(other.length?other:all.length?all:[here??`agent:${i.persona}` as MessageRecipient]).map(to=>{
  const r=recipientOf(to)!,gid=r.gid??connectionFor(w,grants,r.persona,i.taskId)?.gid,c=gid===undefined?undefined:contactFor(gid);
  return{to:to as MessageRecipient,label:`${r.gid?grantName(r.gid,r.persona,false):agentName(r.persona,i.taskId,false)}${c&&!c.listening&&!wakingFor(gid!)?' (not listening)':''}`};
 });
}
let sending=new Set<string>(),chosen=new Map<string,string>();
// A connection that is not listening cannot be sent to again: it would only join the queue it already ignores.
const deaf=(i:Item)=>i.contact!==undefined&&!i.contact.listening&&!i.busy;
// What a message is about, on one line: no code, no Markdown marks. The whole of it is one press away.
const brief=(text:string):string=>firstLine(text).replace(/\x60[^\x60]*\x60?/g,'').replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/[*_#]+/g,'').replace(/\s+/g,' ').trim();
const titleOf=(taskId:string):string=>local.workspace.tasks.find(t=>t.id===taskId)?.title||'Untitled task';
// One line for the task, one for what was said, both cut to fit; the whole row opens the message.
const row=(taskId:string,id:string,text:string):string=>`<a class="awaiting-row" href="${esc(taskLink(local.workspace.id,taskId,id))}" data-awaiting-open="${esc(id)}"><strong>${esc(titleOf(taskId))}</strong><span>${esc(brief(text)||'Message')}</span></a>`;
function escalationCard(i:Item,now=Date.now()):string{
 const choices=sendChoices(i),pick=chosen.get(i.id)??choices[0]?.to;
 return `<section class="awaiting-card" data-awaiting-card="${esc(i.id)}" data-reason="${i.reason}" aria-label="${esc(`${i.name} hasn’t answered`)}">${row(i.taskId,i.id,i.text)}<p class="awaiting-meta">${esc(i.name)} · <span class="awaiting-why">${esc(why(i,now))}${i.waiting!==undefined?` <a class="awaiting-open" href="${esc(taskLink(local.workspace.id,i.waiting))}">Answer it</a>`:''}</span></p><div class="awaiting-actions"><button type="button" data-awaiting-action="resend" data-awaiting-id="${esc(i.id)}"${sending.has(i.id)||deaf(i)?' disabled':''}${deaf(i)?' title="Not listening: send it again once it is"':''}>Resend</button>${choices.length?`<details class="awaiting-sendto" data-awaiting-id="${esc(i.id)}"${chosen.has(i.id)?' open':''}><summary>Send to…</summary><select aria-label="Send to" data-awaiting-select="${esc(i.id)}">${choices.map(c=>`<option value="${esc(c.to)}"${c.to===pick?' selected':''}>${esc(c.label)}</option>`).join('')}</select><button type="button" data-awaiting-action="send" data-awaiting-id="${esc(i.id)}"${sending.has(i.id)?' disabled':''}>Send</button></details>`:''}${resolvedButton(i)}</div></section>`;
}
const BULBS='M4 1.75h12V5c0 2.9-4.9 3.6-4.9 5s4.9 2.1 4.9 5v3.25H4V15c0-2.9 4.9-3.6 4.9-5S4 7.9 4 5z';
export const GLASS=`<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${BULBS}"/></svg>`;
const hourglass=(n:number):string=>n?`<svg viewBox="0 0 20 20" aria-hidden="true"><defs><mask id="awaiting-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="20" height="20"><rect width="20" height="20" fill="#fff"/><text class="awaiting-count" x="10" y="${n>99?8.4:7.9}"${n>99?' data-many=""':''} text-anchor="middle" fill="#000">${n>99?'∞':n}</text></mask></defs><g mask="url(#awaiting-cut)"><path d="${BULBS}"/><path class="awaiting-sand" d="M4 1.75h12V5c0 2.9-4.9 3.6-4.9 5H8.9C8.9 8.6 4 7.9 4 5z"/></g></svg>`
 :`<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${BULBS}"/><path class="awaiting-sand" d="M4 18.25h12V15c0-2.9-4.9-3.6-4.9-5H8.9c0 1.4-4.9 2.1-4.9 5z"/></svg>`;
const resolvedButton=(i:Item)=>`<button type="button" data-awaiting-action="resolve" data-awaiting-id="${esc(i.id)}">Resolved</button>`;
const problem=(items:readonly Item[]):Item|undefined=>items.find(i=>i.reason==='stopped'||i.reason==='not-listening'||i.reason==='unanswered');
const lesser=(now=Date.now())=>connectedGrants().flatMap(g=>{const m=modelFor(g.gid,now);return m?.late?[{gid:g.gid,persona:g.personas[0]!,words:`${agentShown(g.gid)?.name??'An agent'} is on ${m.text}`}]:[];});
export function awaitingButton():string{
 const items=awaitingItems(),n=items.length,bad=problem(items),low=lesser(),label=(n?`Waiting for replies: ${n}${bad?`. ${bad.name} ${bad.reason==='stopped'?'stopped without replying':'is not listening'}`:''}`:'Waiting for replies: none')+low.map(l=>`. ${l.words}`).join('');
 return n||talksToAgents()?`<button id="awaiting-open" class="toolbar-icon awaiting-open" type="button" data-awaiting-action="list"${items.some(i=>i.reason)?' data-escalated':''}${bad||low.length?' data-problem':''}${n?'':' data-run-through=""'} aria-label="${esc(label)}" title="${esc(label)}">${hourglass(n)}</button>`:'';
}
function refreshAwaitingCount():void{
 const b=document.getElementById('awaiting-open');if(!b)return;
 const t=document.createElement('template');t.innerHTML=awaitingButton();
 const next=t.content.firstElementChild,old=b.getAttribute('aria-label')??'';
 const now=next?.getAttribute('aria-label')??'';if(!next||now===old)return;
 b.innerHTML=next.innerHTML;b.setAttribute('aria-label',now);
 // commands.ts may have added its keys after the words.
 b.title=b.title.startsWith(old)?now+b.title.slice(old.length):now;
 for(const x of['data-escalated','data-problem','data-run-through'])b.toggleAttribute(x,next.hasAttribute(x));
}
// An agent is connected, or a message here was ever sent to one or written by one.
let talkMemo:{messages:unknown;value:boolean}|null=null;
function talksToAgents():boolean{
 const messages=local.workspace.messages;if(connectedGrants().length)return true;
 if(!talkMemo||talkMemo.messages!==messages)talkMemo={messages,value:!!messages?.some(m=>recipientOf(m.to)!==null||agentOf(m.author)!==null)};
 return talkMemo.value;
}
let restOpen=false;
function lesserHtml(now:number):string{
 const low=lesser(now);
 return low.length?`<h3>Lesser model <span>${low.length}</span></h3><ol class="awaiting-items" data-lesser-models>${low.map(l=>`<li data-lesser-model="${esc(l.gid)}"><p class="awaiting-lesser">${esc(l.words)}</p>${l.persona==='claude'?'<p class="awaiting-meta">To put it back, type /model in its window.</p>':''}<div class="awaiting-actions"><button type="button" data-awaiting-action="allow-model" data-awaiting-id="${esc(l.gid)}">Allow</button></div></li>`).join('')}</ol>`:'';
}
function unreadHtml(now:number):string{
 const w=local.workspace,all=[...allUnread()].filter(([id])=>w.tasks.some(t=>t.id===id)).sort(([,a],[,b])=>b.at-a.at),needs=all.filter(([,a])=>a.needs),rest=all.filter(([,a])=>!a.needs);
 const items=(list:typeof all,name:string)=>`<ol class="awaiting-items" ${name}>${list.map(([id,a])=>`<li data-unread-answer="${esc(a.id)}">${row(id,a.id,a.text)}<p class="awaiting-meta">${esc(a.agent)} · ${ageText(now-a.at)}</p></li>`).join('')}</ol>`;
 return `${needs.length?`<h3>Needs you <span>${needs.length}</span></h3>${items(needs,'data-needs-you')}`:''}${rest.length?`<div class="awaiting-rest"><button type="button" data-awaiting-action="rest" aria-expanded="${restOpen}">Other unread answers <span>${rest.length}</span></button><button type="button" data-awaiting-action="read-all">Mark all read</button></div>${restOpen?items(rest,'data-unread-answers'):''}`:''}`;
}
// The list of every message waiting in the workspace, oldest first, each with a link to it.
function listHtml(now:number):string{
 const items=awaitingItems(now);
 return `<header class="tools-header"><h2 id="awaiting-list-title" tabindex="-1">Waiting for replies${items.length?` <span>${items.length}</span>`:''}</h2><button type="button" data-awaiting-action="close-list" aria-label="Close" title="Close"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button></header>${items.length?`<ol class="awaiting-items">${items.map(i=>`<li data-awaiting-item="${esc(i.id)}"${i.reason?' data-escalated':''}>${i.reason?escalationCard(i,now):`${row(i.taskId,i.id,i.text)}<p class="awaiting-meta">${esc(i.name)} · ${ageText(now-i.createdAt)}</p><div class="awaiting-actions">${resolvedButton(i)}</div>`}</li>`).join('')}</ol>`:'<p class="muted">Nothing is waiting for a reply.</p>'}${lesserHtml(now)}${unreadHtml(now)}`;
}
function listDialog():HTMLDialogElement{
 let d=document.getElementById('awaiting-list') as HTMLDialogElement|null;
 if(!d){d=document.createElement('dialog');d.id='awaiting-list';d.className='tools tools-sheet awaiting-list';d.setAttribute('aria-labelledby','awaiting-list-title');document.body.append(d);}
 return d;
}
// An open list follows the page: drawn again after each render, and closed once nothing waits.
let drawnList='';
export const refreshAwaitingList=():void=>sharing(drawAwaitingList);
function drawAwaitingList():void{
 refreshAwaitingCount();
 const d=document.getElementById('awaiting-list') as HTMLDialogElement|null;
 if(!d?.open)return;
 const html=listHtml(Date.now());if(drawnList===html&&d.childElementCount)return;
 // The control in use keeps the keyboard, in its message's row; where that message has gone, the title takes it.
 const at=d.contains(document.activeElement)?document.activeElement as HTMLElement:null,item=at?.closest<HTMLElement>('[data-awaiting-item]')?.dataset.awaitingItem,action=at?.dataset.awaitingAction;
 const panels=keepPanels(document.body,true);d.innerHTML=drawnList=html;panels();
 if(at&&!d.contains(document.activeElement))(d.querySelector<HTMLElement>(`${item?`[data-awaiting-item="${CSS.escape(item)}"] `:''}${action?`[data-awaiting-action="${CSS.escape(action)}"]`:'a'}`)??document.getElementById('awaiting-list-title'))?.focus({preventScroll:true});
}
// The next redraw that changes anything shown: when the oldest message not yet escalated reaches its time; else, every minute
// while anything waits, the ages shown are brought up to date where they stand, without redrawing the page. Hidden, nothing is
// shown, so nothing runs until the page is shown again.
let tick:ReturnType<typeof setTimeout>|undefined;
export function armAwaiting():void{
 clearTimeout(tick);tick=undefined;
 const now=Date.now(),items=awaitingItems(now);
 askAwaiting(items);
 const soon=connectedGrants().flatMap(g=>{const m=modelFor(g.gid,now);return m?.behind&&!m.late?[m.since+MODEL_LATE_MS-now]:[];});
 if(!items.length&&!soon.length||document.visibilityState==='hidden')return;
 const escalates=Math.min(Infinity,...soon,...items.filter(i=>!i.reason).map(i=>i.createdAt+(i.live?AWAITING_ESCALATE_LIVE_MS:AWAITING_ESCALATE_MS)-now));
 tick=setTimeout(escalates<=60000?backgroundRender:refreshAges,Math.max(1000,Math.min(60000,escalates)+500));
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){clearTimeout(tick);tick=undefined;}else if(local)refreshAges();});
// A badge's words, a row's tooltip, a card's reason and the open list, each with its age as of now. Anything else changed
// since the last redraw, or a reason holding more than words, and the page is redrawn instead.
function refreshAges():void{
 const now=Date.now(),items=awaitingItems(now);let redraw=false;
 for(const e of document.querySelectorAll<HTMLElement>('.awaiting-badge[data-awaiting-task],.awaiting-glyph[data-awaiting-task]')){
  const i=items.find(x=>x.taskId===e.dataset.awaitingTask);if(!i||e.hasAttribute('data-escalated')!==!!i.reason){redraw=true;break;}
  const words=waitingWords(i,now),hidden=e.querySelector('.visually-hidden');
  if(hidden){e.title=words;hidden.textContent=words;}else e.textContent=words;
 }
 if(document.getElementById('awaiting-open')?.hasAttribute('data-problem')===!(problem(items)||lesser(now).length))redraw=true;
 for(const card of document.querySelectorAll<HTMLElement>('.awaiting-card[data-awaiting-card]')){
  const i=items.find(x=>x.id===card.dataset.awaitingCard),reason=card.querySelector('.awaiting-why');
  if(!i||card.dataset.reason!==String(i.reason)||!reason||reason.children.length){redraw=true;break;}
  reason.textContent=why(i,now);
 }
 if(redraw){backgroundRender();return;}
 refreshAwaitingList();armAwaiting();
}
async function act(action:string,id:string):Promise<void>{
 if(action==='allow-model'){await allowModel(id,true);backgroundRender();return;}
 const i=awaitingItems().find(x=>x.id===id);
 if(!i){backgroundRender();return;}
 const workspaceId=local.workspace.id;
 if(action==='resolve'){
  const label='marked a reply resolved';
  await undoable(label,i.taskId,current=>current.workspace.id===workspaceId&&dismissAwaiting(current.workspace,id,Date.now())?{...current,dirty:true}:null,{publish:true,commit:{view:workspaceView},step:()=>({label,target:i.taskId,tasks:[],kept:awaitingKept(id)})});
  backgroundRender();undoNotice('Resolved.');return;
 }
 const own=local.workspace.messages?.find(m=>m.id===id),kept=own?undefined:allConnectionReplies().find(r=>r.id===id);
 const to=(action==='resend'?(i.gid!==undefined?`agent:${i.persona}#${i.gid}`:own?.to??kept?.to??usualRecipient(local.workspace,connectedGrants(),i.taskId,i.persona)):chosen.get(id)??sendChoices(i)[0]?.to) as MessageRecipient|undefined;
 if(!to){message('Choose who to send it to.');return;}
 if(sending.has(id))return;
 if(action==='resend'&&deaf(i))return;
 sending.add(id);
 const again=`${id}:${action==='resend'?'resent':'sent'}`;
 try{
  if(kept){
   if(!local.workspace.messages?.some(m=>m.id===again)&&!allConnectionReplies().some(r=>r.id===again))await ownerPost(local.syncScope!,{action:'reply',id:again,taskId:postTask(i.taskId,kept.replyTo??id),replyTo:kept.replyTo,text:kept.text,to,...kept.live?{live:true}:{},...kept.needsReply===false?{needsReply:false}:{}}).catch((e:{code?:string})=>{if(e.code!=='receipt_collision')throw e;});
   await viewCommit(current=>current.workspace.id===workspaceId&&dismissAwaiting(current.workspace,id,Date.now())?{...current,dirty:true}:null,true);
  }else await viewCommit(current=>{
   if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was sent.');
   const w:Workspace=current.workspace,src=w.messages?.find(m=>m.id===id);
   if(!src)throw new Error('This message is no longer here. Nothing was sent.');
   if(!w.messages?.some(m=>m.id===again)){
    const draft=w.drafts?.find(d=>d.taskId===i.taskId);
    w.drafts=(w.drafts??[]).filter(d=>d.taskId!==i.taskId);
    let target=src.replyTo;
    try{setMessageDraft(w,i.taskId,messageText(src),target,undefined,src.images??null);}catch{target=null;setMessageDraft(w,i.taskId,messageText(src),null,undefined,src.images??null);}
    const d=w.drafts.find(x=>x.taskId===i.taskId)!;d.id=again;
    submitMessageDraft(w,i.taskId,Date.now(),to,src.live===true,src.needsReply===false,src.blocking);
    if(draft)w.drafts=[...w.drafts??[],draft];
   }
   dismissAwaiting(w,id,Date.now());
   return{...current,dirty:true};
  },true);
  chosen.delete(id);message(action==='resend'?'Sent again.':'Sent.');
 }catch(e){error(e);}finally{sending.delete(id);backgroundRender();}
}
export async function readdressGone(grants:readonly{gid:string}[]):Promise<void>{
 const granted=new Set(grants.map(g=>g.gid)),w=local.workspace.id;
 const gone=awaitingItems().filter(i=>i.gid!==undefined&&!granted.has(i.gid));
 if(!gone.length)return;
 await viewCommit(current=>{
  if(current.workspace.id!==w)return null;
  let changed=false;
  for(const i of gone){const m=current.workspace.messages?.find(x=>x.id===i.id);if(m&&m.author==='local'&&setMessageRecipient(current.workspace,m.taskId,m.id,`agent:${i.persona}`))changed=true;}
  return changed?{...current,dirty:true}:null;
 },true);
}
// One listener serves the toolbar button and every card in the list.
let bound=false;
export function bindAwaiting():void{
 if(bound)return;bound=true;
 document.addEventListener('click',e=>{
  const target=e.target as Element,open=target.closest<HTMLElement>('[data-awaiting-open]');
  if(open){document.getElementById('awaiting-list')?.hasAttribute('open')&&(document.getElementById('awaiting-list') as HTMLDialogElement).close();return;}
  const button=target.closest<HTMLElement>('[data-awaiting-action]');if(!button)return;
  const action=button.dataset.awaitingAction!;
  if(action==='list'){const d=listDialog();d.innerHTML=listHtml(Date.now());if(!d.open)d.showModal();(d.querySelector('#awaiting-list-title') as HTMLElement|null)?.focus();return;}
  if(action==='rest'){restOpen=!restOpen;refreshAwaitingList();return;}
  if(action==='read-all'){void readAll().then(refreshAwaitingList);return;}
  if(action==='close-list'){(document.getElementById('awaiting-list') as HTMLDialogElement|null)?.close();return;}
  void act(action,button.dataset.awaitingId!);
 });
 document.addEventListener('change',e=>{const s=(e.target as Element).closest<HTMLSelectElement>('[data-awaiting-select]');if(s)chosen.set(s.dataset.awaitingSelect!,s.value);});
 document.addEventListener('toggle',e=>{const d=e.target as HTMLDetailsElement;if(d.classList?.contains('awaiting-sendto')&&d.open&&!chosen.has(d.dataset.awaitingId!)){const s=d.querySelector('select');if(s)chosen.set(d.dataset.awaitingId!,s.value);}},true);
}
