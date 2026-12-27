import{type Message,type Workspace}from'../model';
import{type Reply,connectionReplies,ownReply}from'./browser-agent-connection';
import{agentOf,personaName}from'../agent-exchange';
import{DENY_RETURN_MS,askAgain,askedAgain,deniedAt,deniesIt,denyState,dueAgain,nextAgain,sentDeny,setCheckAgain,type CheckAgain}from'../deny-checks';
import{emptyDeny,isDeny,markDeny,statement}from'../message-intent';
import{messageText}from'../conversation';
import{mergedInto}from'../merged-into';
import{escapeHtml as esc}from'../plain-links';
import{shortWhen}from'../priority-navigation';
import{statusPost}from'../message-runs';
import{iso}from'../ui';
import{error,message}from'./dom';
import{inNativeMode}from'./native-owner';
import{backgroundRender,local,render,viewCommit}from'./state';

const TICK='<path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';
// The message box's Deny if wrong (reply-choice.ts) is on whenever the words begin as a Deny does: choosing it writes "Deny: " before them, or
// takes it away. The words change as typing them would, so the draft saves and the box's undo keeps them.
export function setDeny(box:HTMLTextAreaElement,on:boolean):void{
 const from=box.selectionStart,to=box.selectionEnd,was=box.value,text=markDeny(was,on),moved=text.length-was.length;
 box.focus({preventScroll:true});if(text===was)return;box.select();
 if(!document.execCommand('insertText',false,text)||box.value!==text){box.value=text;box.dispatchEvent(new Event('input',{bubbles:true}));}
 box.setSelectionRange(Math.max(0,from+moved),Math.max(0,to+moved));
}
export function checkDenyWords(text:string,to:string|undefined):void{if(sentDeny(text,to)&&emptyDeny(text))throw new Error('Say what you believe after “Deny:”. Your draft is kept.');}

// The agents' posts on a task, as the workspace and the connections hold them.
type Post={id:string;createdAt:number;replyTo:string|null;answers?:readonly string[]|undefined};
const posts=(w:Workspace,taskId:string):Post[]=>{
 const replies=connectionReplies(taskId),held=new Set(replies.map(r=>r.id));
 return [...replies.filter(r=>!ownReply(r)&&!statusPost(r.author,r.text)),...(w.messages??[]).filter(m=>{const by=agentOf(m.author);return m.taskId===taskId&&by!==null&&!held.has(m.id)&&m.withdrawnAt===undefined&&!statusPost(personaName(by),messageText(m));})];
};
const mine=(w:Workspace,taskId:string):{id:string;createdAt:number;text:string;to?:string|undefined;revisions?:readonly{createdAt:number}[]|undefined}[]=>{
 const kept=(w.messages??[]).filter(m=>m.taskId===taskId&&agentOf(m.author)===null&&m.withdrawnAt===undefined).map(m=>({id:m.id,createdAt:m.createdAt,text:messageText(m),to:m.to,revisions:m.revisions})),ids=new Set(kept.map(m=>m.id));
 return [...kept,...connectionReplies(taskId).filter((r:Reply)=>ownReply(r)&&!ids.has(r.id))].sort((a,b)=>a.createdAt-b.createdAt);
};
export function denialIds(w:Workspace,taskId:string):Map<string,{id:string;text:string}>{
 const all=posts(w,taskId).sort((a,b)=>a.createdAt-b.createdAt),own=mine(w,taskId),out=new Map<string,{id:string;text:string}>();
 own.forEach((m,i)=>{if(!sentDeny(m.text,m.to))return;const until=own[i+1]?.createdAt??Infinity,first=all.find(p=>deniesIt(w,m,p)&&(p.createdAt<until||p.replyTo===m.id||!!p.answers?.includes(m.id)));if(first&&!out.has(first.id))out.set(first.id,{id:m.id,text:statement(m.text)});});
 return out;
}
export function denialsOf(w:Workspace):(m:Message)=>readonly number[]{
 const held=new Map<string,Post[]>();
 return m=>{let list=held.get(m.taskId);if(!list)held.set(m.taskId,list=posts(w,m.taskId));return list.filter(p=>deniesIt(w,m,p)).map(p=>p.createdAt);};
}
export function denyNoticed(w:Workspace,taskId:string,now=Date.now()):number{
 const m=mine(w,taskId).at(-1);if(!m||!sentDeny(m.text,m.to))return -Infinity;
 return denyState(w,m,posts(w,taskId).filter(p=>deniesIt(w,m,p)).map(p=>p.createdAt),now).overdue?deniedAt(m)+DENY_RETURN_MS:-Infinity;
}

const icon=(body:string):string=>`<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">${body}</svg>`;
const RING='<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';
// A mark opened to read stays open through a redraw, which otherwise draws it closed under the person reading it.
const opened=new Set<string>();
export function denyMark(text:string,fromAgent:boolean,taskId:string,id:string,createdAt:number,time:(at:number)=>string):string{
 if(!isDeny(text))return '';
 if(fromAgent)return `<span class="deny-mark" data-deny="agent" role="img" aria-label="No reply needed unless wrong" title="No reply needed unless wrong">${icon(TICK)}</span>`;
 const w=local.workspace,m=w.messages?.find(m=>m.id===id);if(!sentDeny(text,m?m.to:connectionReplies(taskId).find(r=>r.id===id)?.to))return '';
 const deny={id,createdAt,revisions:m?.revisions},s=denyState(w,deny,posts(w,taskId).filter(p=>deniesIt(w,deny,p)).map(p=>p.createdAt),Date.now());
 if(s.state==='denied')return `<span class="deny-mark" data-deny="denied" role="img" aria-label="Denied: the agent says it is wrong" title="Denied: the agent says it is wrong">${icon(RING+'<path d="M4.5 11.5l7-7" stroke="currentColor" stroke-width="1.5"/>')}</span>`;
 const again=m?.checkAgain?`<span class="deny-label" data-deny-plan>Checks again ${esc(planned(w,m.checkAgain))}</span>`:'';
 const change=m&&!m.rechecks&&!inNativeMode()?`<button type="button" class="deny-again" data-deny-again="${esc(id)}">${m.checkAgain?'Change':'Check again…'}</button>${m.checkAgain||s.state!=='checked'?'':'<button type="button" class="deny-again" data-check-all-denies>Check all again…</button>'}`:'';
 const by=askedAgain(id)?'<span>Asked again for you. </span>':'';
 const details=(state:string,name:string,head:string,body:string)=>`<details class="deny-mark" data-deny="${state}" data-deny-for="${esc(id)}"${opened.has(id)?' open':''}><summary aria-label="${esc(name)}" title="${esc(name)}">${head}${again}</summary><p class="deny-why">${by}${body}</p>${change}</details>`;
 if(s.state==='checked'){
  const c=s.checks.reduce((a,b)=>b.at>=a.at?b:a),who=personaName(c.agent);
  return details('checked',`Nothing to deny. Checked by ${who}, ${time(c.at)}. Show why`,`<span class="deny-icon">${icon(TICK)}</span><span class="deny-label">Nothing to deny · <span data-deny-who>${esc(who)}</span>, <time data-deny-at datetime="${iso(c.at)}">${esc(time(c.at))}</time></span>`,`<span data-deny-reason>${esc(c.reason)}</span>`);
 }
 return details('unchecked',s.overdue?'Nobody checked this':'Not checked yet',`<span class="deny-icon">${icon(RING)}</span>${s.overdue?'<span class="deny-label">Nobody checked this</span>':''}`,s.overdue?'No agent has looked at it. Send it again, or to another agent.':'You get a tick if it’s right, a reply if it’s wrong.');
}
const planned=(w:Workspace,x:CheckAgain):string=>'at' in x?shortWhen(x.at,Date.now()):`once “${w.tasks.find(t=>t.id===mergedInto(w,x.task))?.title.trim().split('\n')[0]||'a deleted task'}” is closed`;

// Check again: on a day, or once a task closes. One sheet, opened from the mark.
export const AGAIN_POPUP='<div id="deny-again-popover" class="message-move-popover" role="dialog" aria-label="Check again" popover="auto"></div>';
type Choices=(query:string,from:string)=>string;
let asking:{id:string;task:string}|null=null;
const day=(at:number):string=>{const d=new Date(at);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const morning=(value:string):number=>{const[y,m,d]=value.split('-').map(Number);return new Date(y!,m!-1,d!,9).getTime();};
function openAgain(id:string,choices:Choices,search:string):void{
 const popup=document.getElementById('deny-again-popover'),m=local.workspace.messages?.find(m=>m.id===id);if(!popup||!m)return;
 asking={id,task:m.taskId};
 const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);const at=m.checkAgain&&'at' in m.checkAgain?m.checkAgain.at:tomorrow.getTime();
 popup.innerHTML=`<form class="deny-again-day"><label>Check again on <input type="date" min="${day(tomorrow.getTime())}" value="${day(at)}" required></label><button type="submit" class="primary">Set</button></form><p class="message-move-what">or once this is closed</p><div class="task-picker"><div class="picker-search">${search}<input id="deny-again-filter" type="search" placeholder="Search" aria-label="Find a task" autocomplete="off"></div><div class="parent-list" role="group" aria-label="Check again once this is closed">${choices('',m.taskId)}</div></div>${m.checkAgain?'<button type="button" data-deny-again-off>Don’t check again</button>':''}`;
 popup.showPopover();
}
export function bindDeny(choices:Choices,search:string):void{
 document.querySelectorAll<HTMLDetailsElement>('details[data-deny-for]').forEach(d=>d.ontoggle=()=>{if(d.open)opened.add(d.dataset.denyFor!);else opened.delete(d.dataset.denyFor!);});
 document.querySelectorAll<HTMLButtonElement>('[data-deny-again]').forEach(button=>button.onclick=e=>{e.stopPropagation();openAgain(button.dataset.denyAgain!,choices,search);});
 document.querySelectorAll<HTMLButtonElement>('[data-check-all-denies]').forEach(b=>b.onclick=e=>{e.stopPropagation();void import('./settings').then(m=>m.openSettings('agents/deny-checks')).catch(error);});
 const popup=document.getElementById('deny-again-popover');if(!popup)return;
 const save=(when:CheckAgain|null)=>{
  if(!asking)return;const{id}=asking,workspace=local.workspace.id;asking=null;popup.hidePopover();
  void viewCommit(current=>{
   if(current.workspace.id!==workspace)throw new Error('The workspace changed. Nothing was set.');
   return setCheckAgain(current.workspace,id,when)?{...current,dirty:true}:null;
  },true).then(()=>{render();const m=local.workspace.messages?.find(m=>m.id===id);message(m?.checkAgain?`This will be checked again ${planned(local.workspace,m.checkAgain)}.`:'This won’t be checked again.');}).catch(error);
 };
 popup.onsubmit=e=>{e.preventDefault();const value=popup.querySelector<HTMLInputElement>('input[type=date]')!.value;if(value)save({at:morning(value)});};
 popup.oninput=e=>{const input=e.target as HTMLInputElement;if(input.id==='deny-again-filter'&&asking)popup.querySelector('.parent-list')!.innerHTML=choices(input.value,asking.task);};
 popup.onclick=e=>{const at=e.target as Element,task=at.closest<HTMLElement>('[data-move-to]')?.dataset.moveTo;if(task)save({task});else if(at.closest('[data-deny-again-off]'))save(null);};
}
// Asks again the Denys whose time has come or whose task has closed, on whichever device sees it first; else waits for the next time.
let timer:ReturnType<typeof setTimeout>|undefined,sending=false;
export function armDenyAgain():void{
 clearTimeout(timer);if(sending||inNativeMode()||local.workspace.nativeLive)return;
 const now=Date.now(),due=dueAgain(local.workspace,now),workspace=local.workspace.id;
 if(!due.length){const next=nextAgain(local.workspace);if(next<Infinity)timer=setTimeout(armDenyAgain,Math.max(1000,Math.min(next-now+500,2**31-1)));return;}
 sending=true;
 void viewCommit(current=>{
  if(current.workspace.id!==workspace)return null;let any=false;
  for(const id of dueAgain(current.workspace,now))any=askAgain(current.workspace,id,now)||any;
  return any?{...current,dirty:true}:null;
 },true).then(()=>{sending=false;backgroundRender();},e=>{sending=false;error(e,'',null);});
}
