import{nextCandidates,nextReasonText,type NextCandidate,type NextCore}from'./priority-navigation';
import{resolveTaskDates}from'./basic-dates';
import type{Workspace}from'./model';
type UrgentQuestion={taskId:string;key:string;title:string;body:string};
export type NotificationAccess='granted'|'denied'|'default'|'unsupported';
type StorageAccess=()=>Pick<Storage,'getItem'|'setItem'>;
export const NOTIFIED_KEY='taskandeye-urgent-questions-v1';
// Questions dismissed from the banner on this device, by workspace and question.
export const DISMISSED_KEY='taskandeye-urgent-dismissed-v1';
const NOTIFIED_LIMIT=500;
// One key per question and urgency: a deadline that moves makes the question urgent again under a new key.
const urgencyKey=(w:Workspace,c:NextCandidate):string=>JSON.stringify(c.needed?[w.id,c.task.id,c.needed.at,c.needed.for.id]:[w.id,c.task.id,resolveTaskDates(c.task).value]);
const URGENT_REASONS:readonly string[]=['needed-by','needed-overdue','overdue','overdue-longer'];
export function urgentQuestions(core:NextCore,w:Workspace,deviceDrafts:Iterable<string>,now:number,locale?:string,unkept:ReadonlySet<string>=new Set()):UrgentQuestion[]{
  if(!w.tasks.some(t=>t.agentAsk!==undefined&&t.state==='open'))return [];
  return nextCandidates(core,w,deviceDrafts,now,0,0,unkept,undefined,undefined,null,null,null).filter(c=>c.task.agentAsk!==undefined&&URGENT_REASONS.includes(c.reason)&&(c.deadlineFrom===undefined||c.needed!==undefined)).map(c=>({taskId:c.task.id,key:urgencyKey(w,c),title:c.task.title.trim().split('\n')[0],body:nextReasonText(c,now,locale)}));
}
// The urgent questions not yet notified on this device: the ones that have just become urgent.
export const freshUrgent=(urgent:readonly UrgentQuestion[],notified:readonly string[]):UrgentQuestion[]=>{const seen=new Set(notified);return urgent.filter(u=>!seen.has(u.key));};
// Newest last, oldest dropped past the limit.
export const rememberNotified=(notified:readonly string[],keys:readonly string[]):string[]=>[...notified.filter(k=>!keys.includes(k)),...keys].slice(-NOTIFIED_LIMIT);
export const dismissKey=(w:Workspace,taskId:string):string=>JSON.stringify([w.id,taskId]);
// The urgent questions the banner shows: every one not dismissed on this device.
export const undismissed=(w:Workspace,urgent:readonly UrgentQuestion[],dismissed:readonly string[]):UrgentQuestion[]=>{const gone=new Set(dismissed);return urgent.filter(u=>!gone.has(dismissKey(w,u.taskId)));};
export function loadNotified(storage:StorageAccess=()=>localStorage,key=NOTIFIED_KEY):string[]{
  try{const value:unknown=JSON.parse(storage().getItem(key)??'[]');if(Array.isArray(value)&&value.every(k=>typeof k==='string'))return value;}
  catch{/* A blocked store or an unreadable value starts empty. */}
  return [];
}
export function saveNotified(notified:readonly string[],storage:StorageAccess=()=>localStorage,key=NOTIFIED_KEY):void{
  try{storage().setItem(key,JSON.stringify(notified));}
  catch{/* The caller keeps the list for this page. */}
}
// What stops a notification, in plain words, or '' when one can be shown.
export function notificationNote(on:boolean,access:NotificationAccess):string{
  if(!on)return 'Notifications for urgent questions are off. You can turn them on in Settings, Strategy.';
  if(access==='unsupported')return 'This browser cannot show notifications from Task&I. On iPhone or iPad, add Task&I to your Home Screen and open it from there.';
  if(access==='denied')return 'This browser blocks notifications from Task&I. Allow them in the browser’s settings for this site.';
  if(access==='default')return 'Task&I has not been allowed to show notifications yet. Allow notifications for this site in your browser’s settings, then turn this on again in Settings, Strategy.';
  return '';
}
