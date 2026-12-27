import {accountRequest,accountScope} from '../account';
import {agentJournal,awaitingOk,latestAgentName,setSeenMessages,workingTasks} from './agent-exchange';
import {AGENT_PERSONAS,agentOf} from '../agent-exchange';
import {DENY_RETURN_MS,deniedAt,sentDeny} from '../deny-checks';
import {currentText} from '../personal-schema';
import {escapeHtml as esc} from '../plain-links';
import {localTime} from '../ui';
import {accountInfo,busy as syncBusy,refreshAccount,runSync} from './sync-account';
import {pendingWrites,saveFailure,taskEditorSaving} from './state';
import {taskEditStorageFailed} from './task-editor';
import {arrivalRender,backgroundRender,commit,local,render,selected,workspaceView} from './state';
import {ReadQueue,markRead,readUpTo} from '../read-marks';
import {large} from '../gather';
import {once,sharedNow} from '../share-work';
import type {ThreadMark} from '../thread-done';
import type {Message,MessageRecipient} from '../model';
import type {SearchReply} from '../search-occurrences';
import {replyQuote} from '../conversation';
import {postHome} from '../message-moves';
import {messagesShown} from './panels';
import {LIVE_MS,OnScreen,agentItems,mergeLive,mergeSeen,pruneSeen,startSeen,unreadAnswers,type LiveRecord,type NextConversation,type SeenRecord,type Unread} from '../priority-navigation';

export type Reply={id:string;taskId:string;replyTo:string|null;text:string;author:string;model:string|null;createdAt:number;to?:MessageRecipient;live?:true;needsReply?:false;answers?:string[];needsYou?:boolean;sentAt?:number;gid?:string;postedOn?:string};
type Snapshot={connection:string;workspace:string;root:string|null;fingerprint:string;replies:Reply[];messages:{id:string;taskId:string;text:string}[];tasks:{id:string;title:string}[]};
const activeConnections=new Map<string,string>();
const connectionKey=(scope:string,workspace:string)=>JSON.stringify(['taskandeye-browser-agent-active',scope,workspace]);
function rememberBrowserAgent(scope:string,workspace:string,connection:string):void {
 const key=connectionKey(scope,workspace);activeConnections.set(key,connection);
 try{localStorage.setItem(key,connection);}catch{/* Consent remains active in this page only. */}
}
type Shown={scope:string;workspace:string;replies:Reply[];owner?:string;threads?:ThreadMark[];partial?:true};
let shownReplies:Shown|null=null;
export function showReplies(scope:string,workspace:string,replies:Reply[],owner?:string,threads?:ThreadMark[],partial=false):void {
 const next={scope,workspace,replies,...(owner?{owner}:{}),...(threads?.length?{threads}:{}),...(partial?{partial:true as const}:{})};if(JSON.stringify(next)===JSON.stringify(shownReplies))return;
 shownReplies=next;arrivalRender();
}
export const postTask=(taskId:string,post:string):string=>globalThis.TASKANDEYE_HOSTED?taskId:connectionReplies(taskId).find(r=>r.id===post)?.postedOn??taskId;
export const replyOwner=():string=>shownReplies?.owner??accountInfo?.account?.accountId??'';
export const ownReply=(r:Reply):boolean=>r.author===(shownReplies?.owner??accountInfo?.account?.accountId);
// Every reply the connections hold, on the task each shows on (homed), once they are all loaded; none before.
// With none, the same empty list each time: awaiting.ts works out what waits again only when these change, and a new one had
// it worked out for every outline row of every render, a pass over every message each time.
const NONE:readonly never[]=[];
export const allConnectionReplies=():readonly Reply[]=>allReplies()??NONE;
// Whether every connection's replies have been read once, so nothing that depends on them is judged before then.
export const repliesRead=():boolean=>allReplies()!==null;
// Every conversation's done marks, where each shows now.
export const allThreadMarks=():readonly ThreadMark[]=>shownHere()?.threads??NONE;
export function connectionReplies(taskId:string):Reply[] {
 return shownHere()?.replies.filter(r=>r.taskId===taskId)??[];
}
let homed:{from:Shown;messages:unknown;value:Shown}|null=null;
function shownHere():Shown|null{
 if(!shownReplies||shownReplies.scope!==local.syncScope||shownReplies.workspace!==local.workspace.id)return null;
 if(homed?.from!==shownReplies||homed.messages!==local.workspace.messages){
  const home=postHome(local.workspace,shownReplies.replies),replies=shownReplies.replies.map(r=>{const taskId=home(r);return taskId===r.taskId?r:{...r,taskId,postedOn:r.taskId};}),byId=new Map(replies.map(r=>[r.id,r]));
  homed={from:shownReplies,messages:local.workspace.messages,value:{...shownReplies,replies,...(shownReplies.threads?{threads:shownReplies.threads.map(m=>{const root=byId.get(m.rootId);return root&&root.taskId!==m.taskId?{...m,taskId:root.taskId}:m;})}:{})}};
 }
 return homed.value;
}
// The words a reply's card shows (conversation.ts connectionReplyCard): in the beta, a reply to a message or reply found on
// its task shows its own words, its quote being its context line.
function replyShown(r:Reply,all:readonly Reply[]=shownHere()?.replies??[]):string{
 const found=r.replyTo!==null&&(all.some(x=>x.id===r.replyTo&&x.taskId===r.taskId)||!!local.workspace.messages?.some(m=>m.id===r.replyTo&&m.taskId===r.taskId));
 return found?replyQuote(r.text)?.body??r.text:r.text;
}
// The replies shown in this workspace, for search, in the words their cards show.
export const searchReplies=():SearchReply[]=>{const all=shownHere()?.replies??[];return all.map(r=>({id:r.id,taskId:r.taskId,text:replyShown(r,all),own:ownReply(r)}));};
// Every connection reply and done mark in this workspace, for My next task, with what this device has shown and its live tasks.
export const nextConversation=():NextConversation=>once(['conversation',local.workspace,shownHere(),seenRecord(),deviceRecord('live',local.workspace.id,isLive),passes],readConversation);
function readConversation():NextConversation {
 const shown=shownHere(),seen=seenRecord(),live=Object.entries(deviceRecord<LiveRecord>('live',local.workspace.id,isLive)??{}).filter(([,x])=>x[1]);
 return{replies:(shown?.replies??[]).map(r=>({...r,own:ownReply(r)})),marks:shown?.threads??[],awaiting:awaitingOk(),review:agentJournal()!==null,working:workingTasks(),...(seen?{seen:{base:seen.base,tasks:new Map(Object.entries(seen.tasks))}}:{}),live:new Map(live.map(([id,[at]])=>[id,at])),passed:new Map(passed)};
}
// The answers Next moved on from in this page (NextConversation passed).
const passed=new Map<string,number>();let passes=0;
export const passAnswer=(task:string,at:number):void=>{passed.set(task,at);passes++;};
const sorted=new WeakMap<readonly Message[],ReadonlyMap<string,Message[]>>();
function said():ReadonlyMap<string,Message[]>{
 const all=local?.workspace.messages??NONE,known=sorted.get(all);if(known)return known;
 const by=new Map<string,Message[]>();for(const m of all){const list=by.get(m.taskId);if(list)list.push(m);else by.set(m.taskId,[m]);}
 sorted.set(all,by);return by;
}
const taskItems=(task:string)=>{const replies=connectionReplies(task),held=new Set(replies.map(r=>r.id));return [...replies.map(r=>({at:r.createdAt,agent:!ownReply(r),id:r.id,...(r.gid?{gid:r.gid}:{})})),...(said().get(task)??[]).filter(m=>!held.has(m.id)).map(m=>({at:m.createdAt,agent:agentOf(m.author)!==null,id:m.id}))];};
setSeenMessages(taskItems);
const records=new Map<string,unknown>(),deviceKey=(kind:'seen'|'live',w:string)=>JSON.stringify([`taskandeye-${kind}`,w]);
const isTimes=(v:unknown,ok:(x:unknown)=>boolean):boolean=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.values(v).every(ok);
const isSeen=(v:unknown):v is SeenRecord=>!!v&&typeof (v as SeenRecord).base==='number'&&typeof (v as SeenRecord).replies==='boolean'&&isTimes((v as SeenRecord).tasks,x=>typeof x==='number');
const isLive=(v:unknown):v is LiveRecord=>isTimes(v,x=>Array.isArray(x)&&typeof x[0]==='number'&&typeof x[1]==='boolean');
// Nothing stored is kept as undefined, so it is not read again until this page or another tab writes.
function deviceRecord<T>(kind:'seen'|'live',w:string,valid:(v:unknown)=>v is T):T|undefined {
 const key=deviceKey(kind,w);if(records.has(key))return records.get(key) as T|undefined;
 let stored:unknown;try{stored=JSON.parse(localStorage.getItem(key)??'null');}catch{/* Unreadable: start afresh. */}
 const value=valid(stored)?stored:undefined;records.set(key,value);return value;
}
function keep<T>(kind:'seen'|'live',w:string,value:T,valid:(v:unknown)=>v is T,merge:(a:T,b:T)=>T,tidy:(v:T)=>T):T {
 const key=deviceKey(kind,w);records.delete(key);
 const stored=deviceRecord(kind,w,valid),next=tidy(stored?merge(stored,value):value);records.set(key,next);
 try{localStorage.setItem(key,JSON.stringify(next));}catch{/* Kept for this page only. */}
 return next;
}
addEventListener('storage',e=>{if(e.key===null)records.clear();else if(!records.delete(e.key))return;backgroundRender();});
const allReplies=()=>{const shown=shownHere();return shown&&!shown.partial?shown.replies:null;};
const tidySeen=(r:SeenRecord):SeenRecord=>pruneSeen(r,agentItems(local.workspace,(allReplies()??[]).map(x=>({...x,own:ownReply(x)}))),allReplies()!==null);
// This workspace has a browser agent connection on this device, whose first snapshot is still to come while none is shown,
// unless the snapshot was refused for good or failed SNAPSHOT_TRIES times in a row on this page (snapshotFailures).
function snapshotAwaited():boolean {
 if(!local.syncScope||snapshotFailures>=SNAPSHOT_TRIES)return false;
 const key=connectionKey(local.syncScope,local.workspace.id);if(activeConnections.has(key))return true;
 try{return localStorage.getItem(key)!==null;}catch{return false;}
}
function seenRecord():SeenRecord|undefined {
 const w=local.workspace.id,replies=allReplies(),record=deviceRecord('seen',w,isSeen);
 if(record&&(record.replies||!replies))return record;
 const next=startSeen(record,(local.workspace.messages??[]).map(m=>({at:m.createdAt})),replies&&replies.map(r=>({at:r.createdAt})),snapshotAwaited(),!globalThis.TASKANDEYE_HOSTED);
 return next&&keep('seen',w,next,isSeen,mergeSeen,tidySeen);
}
const screen=new OnScreen((w,task,at)=>{const record=deviceRecord('seen',w,isSeen);if(record)keep('seen',w,{...record,tasks:{...record.tasks,[task]:at}},isSeen,mergeSeen,w===local.workspace.id?tidySeen:r=>r);noteRead(w,task,at);},(w,task,at)=>noteRead(w,task,at));
// After each render, a phone pane switch (native-sidebar.ts) and the page shown again: the task whose conversation is in
// view, if any, and the newest item drawn there (never the data, which a held render has not drawn yet). It is in view
// while the page is visible in a window in front, the task pane shows (a phone shows one pane), and its latest page is shown.
export function seeShown():void {
 const section=document.querySelector<HTMLElement>('.focus .conversation[data-shown-task]'),outline=!!document.querySelector('.layout[data-phone-pane=outline]')&&matchMedia('(max-width: 759px)').matches||!messagesShown();
 const task=document.visibilityState==='visible'&&document.hasFocus()&&section&&!outline&&!document.querySelector('#messages-newer:not(:disabled)')?section.dataset.shownTask!:null;
 screen.see(local.workspace.id,task,Number(section?.dataset.newest??-Infinity));
 read.due();
 const was=inView;inView=task;if(task!==null&&task!==was&&unread().has(task))setTimeout(backgroundRender,0);
}
let inView:string|null=null,unreadMemo:{key:unknown[];value:ReadonlyMap<string,Unread>}|null=null;
function unread():ReadonlyMap<string,Unread>{
 const w=local.workspace,key=[w.messages,w.tasks,w.threadsDone,w.awaitingDismissals,w.noReplyReceipts,w.answeredElsewhere,w.readMarks,w.personal,w.nativeConversationVisibility,shownHere(),seenRecord(),[...passed].join()];
 if(unreadMemo&&key.every((k,i)=>k===unreadMemo!.key[i]))return unreadMemo.value;
 unreadMemo={key,value:unreadAnswers(w,nextConversation(),sharedNow())};return unreadMemo.value;
}
// How many answers on a task this person has not had in view on any device, for the strip its hidden messages leave (panels.ts).
export function newAnswers(task:string):number{
 const w=local.workspace,seen=seenRecord(),upTo=Math.max(seen?.base??-Infinity,seen?.tasks[task]??-Infinity,readUpTo(w,'owner',task));
 return new Set((agentItems(w,(allReplies()??[]).map(r=>({...r,own:ownReply(r)}))).get(task)??[]).filter(at=>at>upTo)).size;
}
export const unreadAnswer=(task:string):string|undefined=>task===inView?undefined:unread().get(task)?.agent;
// Every one of them, by task, for the list in one place (awaiting.ts).
export const allUnread=():ReadonlyMap<string,Unread>=>unread();
export async function readAll():Promise<void>{
 const w=local.workspace.id,marks=[...unread()].filter(([,a])=>!a.needs).map(([task,a])=>[task,a.at] as const),record=deviceRecord('seen',w,isSeen);
 if(record)keep('seen',w,{...record,tasks:{...record.tasks,...Object.fromEntries(marks)}},isSeen,mergeSeen,tidySeen);
 if(local.syncBound)await commit(c=>{
  if(c.workspace.id!==w)return null;let moved=false;
  for(const[task,at]of marks)if(c.workspace.tasks.some(t=>t.id===task)&&markRead(c.workspace,'owner',task,at))moved=true;
  return moved?{...c,dirty:true}:null;
 });
 backgroundRender();
}
let readIn='';
async function keepRead(marks:ReadonlyMap<string,number>):Promise<void>{
 const w=readIn;
 await commit(c=>{
  if(c.workspace.id!==w)return null;let moved=false;
  for(const[task,at]of marks)if(c.workspace.tasks.some(t=>t.id===task)&&markRead(c.workspace,'owner',task,at))moved=true;
  return moved?{...c,dirty:true}:null;
 }).catch(()=>{});
}
// In a large workspace a change can wait for its send (../send-pace.ts), so there the marks go as the send begins.
const read=new ReadQueue(keepRead,()=>!!local?.dirty&&!(globalThis.TASKANDEYE_HOSTED&&large(local.workspace)));
document.addEventListener('sending',()=>void read.flush());
function noteRead(w:string,task:string,at:number):void{
 if((!local.syncBound)||w!==local.workspace.id)return;
 if(readIn!==w){read.clear();readIn=w;}
 const from=Math.max(readUpTo(local.workspace,'owner',task),deviceRecord('seen',w,isSeen)?.base??Infinity);
 if(taskItems(task).some(x=>x.agent&&x.at>from&&x.at<=at)||(local.workspace.messages??[]).some(m=>m.taskId===task&&agentOf(m.author)===null&&sentDeny(currentText(m),m.to)&&deniedAt(m)+DENY_RETURN_MS>from&&deniedAt(m)+DENY_RETURN_MS<=at))read.add(task,at);
}
// Leaving the page: what it showed is kept at once, and the hosted build sends it (app/hosted.ts), as this page may not run again.
const leavePage=():void=>{screen.hide();void read.flush().then(wrote=>{if(wrote)document.dispatchEvent(new Event('read-marks-kept'));});};
export const leaveTask=():void=>screen.leave();
addEventListener('pagehide',leavePage);
for(const type of['focus','blur'])addEventListener(type,()=>{if(local)seeShown();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')leavePage();else if(local)seeShown();});
document.addEventListener('phone-pane',seeShown);
export const liveOn=(task:string):boolean=>{const x=deviceRecord('live',local.workspace.id,isLive)?.[task];return !!x&&x[1]&&Date.now()-x[0]<LIVE_MS;};
export function setLive(task:string,on:boolean):void {
 const w=local.workspace.id,now=Date.now();
 keep('live',w,{...deviceRecord('live',w,isLive),[task]:[now,on]},isLive,mergeLive,r=>Object.fromEntries(Object.entries(r).filter(([,[at]])=>now-at<LIVE_MS)));
}
export function connectionThreadMarks(taskId:string):ThreadMark[] {
 return (shownHere()?.threads??[]).filter(m=>m.taskId===taskId);
}
function forgetBrowserAgent(scope:string,workspace:string):void {
 const key=connectionKey(scope,workspace);activeConnections.delete(key);if(conversationShown===workspace)conversationShown=null;if(shownReplies?.workspace===workspace){shownReplies=null;render();}
 try{localStorage.removeItem(key);}catch{}
}
// Refusals that retrying will not clear; they leave the connection stored (only revoked or changed forgets it).
const SNAPSHOT_TRIES=6;
let snapshotFailures=0;
// Once the wait stops, a redraw begins the seen record from the workspace.
const pausedSync=new Set<string>();
async function browserAgentDraft(key:string,value?:unknown):Promise<any>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open('taskandeye-browser-agent-drafts',1);request.onupgradeneeded=()=>request.result.createObjectStore('drafts');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('Connection draft storage unavailable. Keep this text.'));});
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction('drafts',value===undefined?'readonly':'readwrite'),store=tx.objectStore('drafts'),request=value===undefined?store.get(key):store.put(value,key);let result:unknown;request.onsuccess=()=>{result=request.result;};tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(Error('Connection draft was not saved. Keep this text.'));});}finally{db.close();}
}
// The connection is not bound to one agent: each agent names itself (agent: claude|codex) when it replies or
// adds a task. Labels use the latest name seen here: a connection reply, else the newest question, added task,
// completion or time from the exchange, else an agent:<name> tag; neutral wording until there is one (walk-throughs 1 and 2, M8).
const PERSONA_NAMES=Object.values(AGENT_PERSONAS);
let persona:{workspace:string;name:string}|null=null;
// The workspace whose connection last answered, so a re-render keeps the conversation label.
let conversationShown:string|null=null;
function agentPersona():string|null{
 if(persona?.workspace===local.workspace.id)return persona.name;
 const exchanged=latestAgentName();if(exchanged)return exchanged;
 const tag=local.workspace.tasks.flatMap(t=>t.tags??[]).reverse().find(tag=>tag.startsWith('agent:'))?.slice(6),name=PERSONA_NAMES.find(n=>n.toLowerCase()===tag);
 return name??null;
}
const onboardingKey='taskandeye-codex-onboarding';
function openBrowserAgentOnboarding():void {
 const w=local.workspace.id,view=workspaceView,focus=document.activeElement;
 const dialog=document.createElement('dialog');dialog.setAttribute('aria-labelledby','browser-agent-heading');
 let working=false,closed=false;
 const status=()=>dialog.querySelector<HTMLElement>('[role=status]')!;
 const keepIntent=()=>sessionStorage.setItem(onboardingKey,w);
 const current=()=>{if(closed||local.workspace.id!==w||workspaceView!==view)throw Error('Workspace changed. Close and reopen the agent connection.');};
 const close=()=>{if(working)return;closed=true;try{sessionStorage.removeItem(onboardingKey);}catch{}dialog.close();dialog.remove();if(focus instanceof HTMLElement&&focus.isConnected)focus.focus({preventScroll:true});};
 const run=(action:()=>Promise<void>)=>{if(working)return;working=true;dialog.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=true);void action().catch(e=>{if(!closed)status().textContent=e instanceof Error?e.message:String(e);}).finally(()=>{working=false;if(!closed)dialog.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=false);});};
 const show=()=>{
  const info=accountInfo,a=info?.account;
  dialog.innerHTML=`<h2 id="browser-agent-heading">Connect an agent</h2><p>1. Sign in · 2. Sync saved tasks · 3. Choose what to share</p><p>Your Task&amp;I login protects the workspace${info?.localPrivate?' on this Mac':''}. It is separate from ChatGPT and does not create a new ChatGPT account or subscription. Your local tasks and unsent drafts stay here.</p>${!info?'<p>The account service could not be reached. Check the connection to continue.</p><button data-onboarding-check>Try again</button>':!a?`${info.localPrivate?`<p>${info.enrollmentAvailable?'This Mac has no Task&I owner yet. Choose your own account name and passphrase to protect it.':'This Mac already has a Task&I owner. Sign in with your existing account name and passphrase.'}</p><form data-onboarding-login><label>Account name<input name="username" autocomplete="username" required maxlength="256"></label><label>Passphrase<input name="password" type="password" autocomplete="${info.enrollmentAvailable?'new-password':'current-password'}" required minlength="12" maxlength="1024"></label><p>Use at least 12 characters. Keep these details privately: this local login has no email or password recovery.</p><button type="submit">${info.enrollmentAvailable?'Create Task&I login and continue':'Sign in and continue'}</button></form>`:info.fixture?'<p>This is a disposable test service. Use Account &amp; sync to select a labelled test identity.</p>':'<p>Continue to your configured sign-in provider, then return here. Use your existing identity.</p><form data-onboarding-login><button type="submit">Sign in and continue</button></form>'}`:`<p>Signed in. Next, connect this local workspace and sync its saved tasks. Unsent drafts are kept on this device and are not shared with the agent. Nothing is shared until you confirm the scope in step 3.</p><button data-onboarding-sync>Sync saved tasks and continue</button>`}<p role="status" aria-live="polite"></p><button data-onboarding-close>Close</button>`;
  dialog.querySelector('[data-onboarding-close]')!.addEventListener('click',close);
  dialog.querySelector('[data-onboarding-check]')?.addEventListener('click',()=>run(async()=>{await refreshAccount();current();show();}));
  dialog.querySelector<HTMLFormElement>('[data-onboarding-login]')?.addEventListener('submit',e=>{e.preventDefault();run(async()=>{
   current();keepIntent();
   const form=dialog.querySelector<HTMLFormElement>('form')!,password=form.querySelector<HTMLInputElement>('[name=password]');
   let result;
   try{result=await accountRequest('/auth/login',info?.localPrivate?{subject:form.querySelector<HTMLInputElement>('[name=username]')!.value,password:password!.value,create:info.enrollmentAvailable===true}:{});}
   catch{throw Error('Sign-in did not complete. Check your account name and passphrase, or the configured sign-in service, then try again. Your local work is kept.');}
   finally{if(password)password.value='';}
   current();const url=new URL(result.redirect,location.origin);if(!['http:','https:'].includes(url.protocol))throw Error('Invalid sign-in redirect.');location.assign(url.href);
  });});
  dialog.querySelector('[data-onboarding-sync]')?.addEventListener('click',()=>run(async()=>{
   current();if(syncBusy||pendingWrites||taskEditorSaving||saveFailure||taskEditStorageFailed())throw Error('Wait for saved changes, or recover unsaved changes, before continuing. Your drafts are kept.');
   const owner=a!.accountId;await refreshAccount();current();const fresh=accountInfo?.account;
   if(!fresh||fresh.accountId!==owner)throw Error('Sign-in changed or expired. Close and reopen the agent connection to sign in again.');
   if(fresh.workspaceRevoked)throw Error('Workspace access was revoked. Your local work is kept. Contact the service operator before continuing.');
   if(local.syncScope&&local.syncScope!==accountScope({...fresh,workspaceId:w}))throw Error('This workspace belongs to another sync account. Keep a backup and resolve that connection in Account & sync before continuing.');
   if(local.outgoing&&local.syncScope!==accountScope(fresh))throw Error('A saved sync operation needs its original account receipt. Resolve it in Account & sync first.');
   await accountRequest('/auth/workspace',{workspaceId:w,onboard:true},accountScope(fresh));await refreshAccount();current();
   const bound=accountInfo?.account;if(!bound||bound.accountId!==owner||bound.workspaceId!==w)throw Error('Account changed. Close and reopen the agent connection.');
   const scope=accountScope(bound);
   if(!local.syncBound&&!local.outgoing){
    const remote=await accountRequest('/api/workspace',undefined,scope);current();
    if(remote.scope!==scope)throw Error('Account changed. Reopen the agent connection.');
    if(remote.workspace!==null)throw Error('This account already has a saved copy of this workspace. Nothing was replaced or shared. Keep a backup and compare copies in Account & sync before continuing.');
   }
   dialog.close();
   try{if(local.dirty||local.outgoing||!local.syncBound)await runSync('sync','',scope);current();if(local.dirty&&!local.outgoing)await runSync('sync','',scope);}
   finally{if(!closed&&dialog.isConnected&&!dialog.open)dialog.showModal();}
   current();if(local.dirty||local.outgoing||local.syncScope!==scope)throw Error('Sync needs review or an explicit retry before sharing. Your local work is kept.');
   sessionStorage.removeItem(onboardingKey);closed=true;dialog.close();dialog.remove();openBrowserAgentConnection();
  }));
 };
 show();document.body.append(dialog);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.showModal();
 try{keepIntent();}catch{status().textContent='This browser cannot resume sign-in after a redirect. Enable session storage before continuing.';}
}
function openBrowserAgentConnection():void {
 if(local.workspace.nativeLive||document.querySelector('dialog[open]'))return;
 if(!accountInfo?.account||accountInfo.account.workspaceId!==local.workspace.id||local.syncScope!==accountScope(accountInfo.account)||!local.syncBound){openBrowserAgentOnboarding();return;}
 const view=workspaceView,focus=document.activeElement,a=accountInfo?.account,w=local.workspace.id,scope=a?accountScope(a):null,root=selected;
 const dialog=document.createElement('dialog');dialog.setAttribute('aria-labelledby','browser-agent-heading');
 dialog.innerHTML=`<h2 id="browser-agent-heading">Build with ${esc(agentPersona()??'an agent')}</h2><p>Share saved tasks, notes, edits and conversations in this workspace or selected subtree. Unsent drafts are not shared with the agent. Agent replies are saved separately from portable task backups.</p><p>While connected, saved changes sync automatically and replies refresh here. A running agent must read the shared input; this connection does not wake an idle agent. Failed or uncertain writes wait for your explicit retry.</p>${'<label>Scope<select data-agent-root><option value="workspace">Whole workspace</option>'+ (root?`<option value="subtree" selected>Selected subtree: ${esc(local.workspace.tasks.find(t=>t.id===root)?.title??root)}</option>`:'')+'</select></label><label><input type="checkbox" data-agent-consent> Share this scope with anyone holding the private connection file.</label><button data-agent="grant" aria-describedby="browser-agent-consent-reason">'+(accountInfo?.browserAgentDescriptorAvailable?'Connect an agent':'Create private connection file')+'</button><p id="browser-agent-consent-reason" class="muted">Tick the box above to confirm sharing.</p><button data-agent="install" hidden>Finish connection</button><button data-agent="refresh">Load connection replies</button><button data-agent="export">Download connection conversation</button><button data-agent="revoke">Revoke connection</button><section data-agent-replies aria-label="Agent conversation"></section><label>Reply to<select data-agent-target></select></label><label>Your reply<textarea data-agent-text></textarea></label><button data-agent="reply">Save reply</button>'}<p role="status" aria-live="polite"></p><button data-agent-close>Close</button>`;
 document.body.append(dialog);let alive=true,busy=false,composing=false,connection:string|null=null,descriptorInstalled=false,snapshot:Snapshot|null=null,pending:Record<string,unknown>|null=null;
 const draftKey=JSON.stringify([scope,w]),textInput=dialog.querySelector<HTMLTextAreaElement>('[data-agent-text]');
 let draftQueue:Promise<unknown>=Promise.resolve();
 const persist=()=>{const value={text:textInput?.value??'',pending,replyTo:dialog.querySelector<HTMLSelectElement>('[data-agent-target]')?.value??''};draftQueue=draftQueue.catch(()=>{}).then(()=>browserAgentDraft(draftKey,value));return draftQueue;};
 textInput?.addEventListener('compositionstart',()=>{composing=true;});textInput?.addEventListener('compositionend',()=>{composing=false;void persist().catch(e=>{status.textContent=String(e);});});
 textInput?.addEventListener('input',()=>{if(!composing)void persist().catch(e=>{status.textContent=String(e);});});
 const status=dialog.querySelector<HTMLElement>('[role=status]')!;
 const current=()=>{if(!alive||!dialog.isConnected||local.workspace.id!==w||workspaceView!==view||!accountInfo?.account||accountScope(accountInfo.account)!==scope||local.syncScope!==scope)throw Error('Account or workspace changed. Reopen the connection.');};
 const post=async(input:unknown)=>{current();const response=await fetch('/api/browser-agent-owner',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Taskandeye-Scope':scope!},body:JSON.stringify(input),signal:AbortSignal.timeout(15000)});current();const value=await response.json();if(!response.ok){const definitive=['stale_context','connection_changed','connection_revoked'].includes(value?.error);throw Object.assign(Error(definitive?'Saved context or connection changed. Load replies and explicitly send again; your text is kept.':'Connection action failed. Keep this text and retry the same operation.'),{definitive});}if(value.scope!==scope)throw Error('Account changed.');return value.result;};
 const show=()=>{
  const target=dialog.querySelector<HTMLSelectElement>('[data-agent-target]'),replies=dialog.querySelector<HTMLElement>('[data-agent-replies]');if(!target||!replies||!snapshot)return;
  const items=snapshot.replies;
  replies.innerHTML=items.map(m=>`<article><h3>${esc(snapshot!.tasks.find(t=>t.id===m.taskId)?.title??'Task')}</h3><p>${esc(m.author===a?.accountId?'You':m.author)}${m.model?' · '+esc(m.model):''} · ${localTime(m.createdAt)}</p>${m.replyTo?`<p>Reply to ${esc([...snapshot!.messages,...snapshot!.replies].find(r=>r.id===m.replyTo)?.text??'Earlier message')}</p>`:''}<pre>${esc(m.text)}</pre></article>`).join('')||'<p>No connection replies for this task yet.</p>';
  const previous=target.value;target.innerHTML=snapshot.tasks.map(t=>`<option value="task:${esc(t.id)}">${esc(t.title)}</option>`).join('')+snapshot.messages.map(m=>`<option value="message:${esc(m.id)}">Message: ${esc(m.text.slice(0,80))}</option>`).join('')+items.map(m=>`<option value="reply:${esc(m.id)}">${esc(m.author===a?.accountId?'You':m.author)}: ${esc(m.text.slice(0,80))}</option>`).join('');target.value=pending?(pending.replyTo===null?'task:'+pending.taskId:(snapshot.messages.some(m=>m.id===pending!.replyTo)?'message:':'reply:')+pending.replyTo):previous;if(!target.value)target.selectedIndex=0;
 };
 const controls=()=>{const install=dialog.querySelector<HTMLButtonElement>('[data-agent=install]');if(install)install.hidden=!accountInfo?.browserAgentDescriptorAvailable||!connection||descriptorInstalled;if(textInput)textInput.disabled=busy;const consented=!!dialog.querySelector<HTMLInputElement>('[data-agent-consent]')?.checked,reason=dialog.querySelector<HTMLElement>('#browser-agent-consent-reason'),grant=dialog.querySelector<HTMLButtonElement>('[data-agent=grant]');if(reason)reason.hidden=consented;if(grant){if(consented)grant.removeAttribute('aria-describedby');else grant.setAttribute('aria-describedby','browser-agent-consent-reason');}dialog.querySelectorAll<HTMLButtonElement>('[data-agent]').forEach(b=>{b.disabled=busy||(b.dataset.agent==='grant'?!consented:b.dataset.agent==='export'?false:!connection);});};
 const run=(fn:()=>Promise<void>)=>{if(busy)return;busy=true;controls();void fn().catch(e=>{if(alive)status.textContent=e instanceof Error?e.message:String(e);}).finally(()=>{busy=false;if(alive)controls();});};
 const read=async()=>{const state=await post({action:'status'});connection=state.connection;descriptorInstalled=state.descriptorInstalled===true;if(connection&&state.authorized){if(descriptorInstalled)rememberBrowserAgent(scope!,w,connection);snapshot=await post({action:'snapshot',connection});show();showReplies(scope!,w,snapshot!.replies);}status.textContent=connection?(state.authorized?(accountInfo?.browserAgentDescriptorAvailable&&!descriptorInstalled?'Connection saved. Choose Finish connection to complete private installation.':'Connection active. Saved does not mean read.'):'Connection expired. Create a new private connection file.'):'No active connection.';};
 dialog.querySelector('[data-agent-consent]')?.addEventListener('change',controls);
 dialog.querySelectorAll<HTMLButtonElement>('[data-agent]').forEach(button=>button.onclick=()=>run(async()=>{
  current();const action=button.dataset.agent;
  if(action==='grant'){
   if(!dialog.querySelector<HTMLInputElement>('[data-agent-consent]')?.checked)throw Error('Confirm sharing first.');
   const installed=accountInfo?.browserAgentDescriptorAvailable===true;
   let descriptor;try{descriptor=await post({action:'grant',expectedConnection:connection,root:dialog.querySelector<HTMLSelectElement>('[data-agent-root]')!.value==='subtree'?root:null,...(installed?{installDescriptor:true}:{})});}
   catch(problem){try{await read();}catch{}throw problem;}
   if(typeof descriptor.connection!=='string')throw Error('Invalid connection response.');
   connection=descriptor.connection;
   if(installed){
    descriptorInstalled=descriptor.descriptorInstalled===true;
    if(descriptorInstalled){rememberBrowserAgent(scope!,w,connection!);await read();status.textContent='Connected. Saved input syncs automatically; replies refresh while this page is open. An active agent still needs to read the shared input.';}
    else status.textContent='Connection saved. Choose Finish connection to retry private installation without creating another grant.';
   }else{
    if(descriptor.protocol!=='taskandeye-browser-agent-v1'||descriptor.origin!==location.origin||descriptor.workspace!==w||typeof descriptor.token!=='string')throw Error('Invalid connection descriptor.');
    const url=URL.createObjectURL(new Blob([JSON.stringify(descriptor)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='taskandeye-browser-connection.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    rememberBrowserAgent(scope!,w,connection!);
    status.textContent='Next: give the private file to the project agent. Store it in a private directory (0700), file mode 0600. It grants only this scope. No agent delivery is confirmed.';
   }
  }else if(action==='install'){
   const result=await post({action:'install-descriptor',connection});descriptorInstalled=result.descriptorInstalled===true;
   if(descriptorInstalled){rememberBrowserAgent(scope!,w,connection!);await read();}else status.textContent='Private installation is still unavailable. Your scope grant is retained; retry Finish connection.';
  }else if(action==='revoke'){await post({action:'revoke',connection});forgetBrowserAgent(scope!,w);connection=null;snapshot=null;await persist();status.textContent='Revoked. Previously downloaded files no longer work.';}
  else if(action==='export'){await persist();const history=await post({action:'export'});const draft=await browserAgentDraft(draftKey);current();const url=URL.createObjectURL(new Blob([JSON.stringify({...history,draft})],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='taskandeye-connection-conversation.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  else if(action==='refresh'){pausedSync.delete(connectionKey(scope!,w));await read();}
  else if(action==='reply'){
   if(composing)throw Error('Finish text composition before sending.');if(!snapshot)throw Error('Load replies first.');
   const text=dialog.querySelector<HTMLTextAreaElement>('[data-agent-text]')!,choice=dialog.querySelector<HTMLSelectElement>('[data-agent-target]')!.value,kind=choice.slice(0,choice.indexOf(':')),id=choice.slice(choice.indexOf(':')+1),target=kind==='task'?snapshot.tasks.find(t=>t.id===id):kind==='message'?snapshot.messages.find(m=>m.id===id):snapshot.replies.find(m=>m.id===id);
   if(!target)throw Error('Choose a shared task or reply.');
   if(pending&&pending.text!==text.value)throw Error('Retry the original reply before editing its text.');
   pending??={action:'reply',connection,id:crypto.randomUUID(),taskId:'taskId' in target?target.taskId:target.id,replyTo:kind==='task'?null:id,expected:snapshot.fingerprint,text:text.value,model:null};
   await persist();let result;try{result=await post({...pending,connection});}catch(e){if((e as {definitive?:boolean}).definitive){pending=null;await persist();}throw e;}if(result.receipt?.id!==pending.id||result.receipt.text!==pending.text)throw Error('Receipt mismatch. Keep this text and retry.');pending=null;text.value='';await persist();await read();status.textContent='Reply saved. The agent has not necessarily read it.';
  }controls();
 }));
 dialog.querySelector('[data-agent-target]')?.addEventListener('change',()=>{void persist().catch(e=>{status.textContent=String(e);});});
 const update=()=>{if(!busy&&!composing&&!pending&&document.activeElement!==textInput)run(read);};
 dialog.addEventListener('browser-agent-update',update);
 const close=()=>{if(busy){status.textContent='Wait for this operation or retry the original reply before closing.';return;}alive=false;dialog.close();dialog.remove();if(focus instanceof HTMLElement&&focus.isConnected)focus.focus({preventScroll:true});};
 dialog.querySelector<HTMLButtonElement>('[data-agent-close]')!.onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.showModal();controls();if(a&&a.workspaceId===w&&local.syncScope===scope)run(async()=>{const saved=await browserAgentDraft(draftKey);current();if(saved&&typeof saved.text==='string'&&textInput){textInput.value=saved.text;pending=saved.pending??null;}await read();if(!pending&&saved?.replyTo)dialog.querySelector<HTMLSelectElement>('[data-agent-target]')!.value=saved.replyTo;if(pending)status.textContent='A saved reply needs its receipt. Press Save reply to retry its exact operation.';});
}
