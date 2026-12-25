import{DISMISSED_KEY,dismissKey,freshUrgent,loadNotified,notificationNote,rememberNotified,saveNotified,undismissed,urgentQuestions,type NotificationAccess}from'../urgent-questions';
import{currentStrategy}from'../strategy';
import{taskLink}from'../navigation';
import{escapeHtml as esc}from'../plain-links';
import{taskEditorDraftIDs}from'./task-editor';
import{unkeptOwnerTasks}from'./agent-exchange';
import{core,local}from'./state';
import'../urgent-questions.css';

let notified:string[]|undefined,dismissed:string[]|undefined,tested:'shown'|'failed'|undefined;
export const notificationAccess=():NotificationAccess=>typeof Notification==='undefined'?'unsupported':Notification.permission;
const TESTED_KEY='taskandeye-notification-test-v1';
const remember=(result:'shown'|'failed'):void=>{tested=result;try{localStorage.setItem(TESTED_KEY,result);}catch{/* Kept for this page. */}};
export function notificationsWork(retry=false):boolean{
  if(retry){tested=undefined;try{localStorage.removeItem(TESTED_KEY);}catch{/* Tested again below. */}}
  if(notificationAccess()!=='granted')return false;
  if(tested===undefined)try{const value=localStorage.getItem(TESTED_KEY);if(value==='shown'||value==='failed')tested=value;}catch{/* Tested again below. */}
  if(tested===undefined)try{const n=new Notification('Task&I notifications are on',{body:'You will get one like this when an agent’s question becomes urgent.',tag:'taskandeye-notification-test'});n.onerror=()=>remember('failed');remember('shown');}catch{remember('failed');}
  return tested==='shown';
}
// Asks the browser for permission; resolves to what it then allows. Must run from the user's own gesture.
export async function requestNotificationAccess():Promise<NotificationAccess>{
  if(typeof Notification==='undefined')return 'unsupported';
  try{return(await Notification.requestPermission())??notificationAccess();}catch{return notificationAccess();}
}
// Whether a question becoming urgent is to be notified, so the minute's check runs while the page is hidden.
export const urgentNotificationsOn=():boolean=>currentStrategy().notifyUrgentQuestions&&notificationAccess()==='granted';
export function refreshUrgentQuestions(now=Date.now()):void{
  const box=document.getElementById('urgent-questions');if(!box)return;
  const w=local.workspace,urgent=urgentQuestions(core,w,taskEditorDraftIDs(),now,undefined,unkeptOwnerTasks()),on=currentStrategy().notifyUrgentQuestions,access=notificationAccess();
  const failed=on&&access==='granted'&&!notificationsWork();
  if(on&&access==='granted'&&!failed){
    notified??=loadNotified();
    const sent=freshUrgent(urgent,notified).filter(u=>{
      try{const n=new Notification(u.title,{body:u.body,tag:u.key});n.onclick=()=>{window.focus();location.hash=taskLink(w.id,u.taskId);n.close();};return true;}
      catch{remember('failed');return false;}
    });
    if(sent.length){notified=rememberNotified(notified,sent.map(u=>u.key));saveNotified(notified);}
  }
  const note=on&&access==='granted'&&tested==='failed'?'This browser shows notifications only from an installed app, which Task&I does not offer yet.':notificationNote(on,access);
  dismissed??=loadNotified(undefined,DISMISSED_KEY);
  const shown=note?undismissed(w,urgent,dismissed):[];
  const html=shown.length?`<h2>${shown.length===1?'An agent’s question needs you':`${shown.length} agent questions need you`}</h2><ul>${shown.map(u=>`<li><a href="${esc(taskLink(w.id,u.taskId))}">${esc(u.title)}</a> <span>${esc(u.body)}</span> <button type="button" data-urgent-dismiss="${esc(u.taskId)}" aria-label="Dismiss ${esc(u.title)}">Dismiss</button></li>`).join('')}</ul><p>${esc(note)}</p>`:'';
  if(box.innerHTML!==html)box.innerHTML=html;
  box.onclick=event=>{const id=(event.target as Element).closest<HTMLElement>('[data-urgent-dismiss]')?.dataset.urgentDismiss;if(id===undefined)return;dismissed=rememberNotified(dismissed??[],[dismissKey(w,id)]);saveNotified(dismissed,undefined,DISMISSED_KEY);refreshUrgentQuestions();document.getElementById('next')?.focus({preventScroll:true});};
  box.hidden=!html;
}
