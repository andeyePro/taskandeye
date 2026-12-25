import type{Workspace}from'./model';
import{taskPath}from'./navigation';
const APP_TITLE='Task&I';
const line=(text:string):string=>text.replace(/\s+/g,' ').trim()||'Untitled task';
export function windowTitle(w:Workspace,shown:string|null,deviceId:string,named=true):string{
 const id=shown!==null&&/^[0-9a-f]{8}-/.test(shown)&&w.tasks.some(t=>t.id===shown)?` · ${shown.slice(0,8)}`:'';if(!named)return APP_TITLE+id;
 const timer=w.timer,timed=timer&&(!timer.run||timer.run.ownerDeviceId===deviceId)?timer.taskId:null;
 const path=timed?taskPath(w,timed):[];if(!path.length&&shown)path.push(...taskPath(w,shown));
 const t=path.pop();if(!t)return APP_TITLE+id;const parents=path.map(p=>line(p.title));
 return `${[line(t.title),...parents.length?[parents.join(' › ')]:[]].join(' · ')} — ${APP_TITLE}${id}`;
}
// Off unless this browser was opened once at #window-title=on (#window-title=off undoes it): a title naming a task
// reaches the browser's history and anything else on the computer that reads window titles.
export function titleNamesTask():boolean{
 try{const m=/^#window-title=(on|off)$/.exec(location.hash);if(m){setTitleNamesTask(m[1]==='on');history.replaceState(history.state,'',location.pathname+location.search);}
  return localStorage.getItem('taskandeye-window-title-v1')==='on';}catch{return false;}
}
// The Settings switch; the hash above does the same.
export function setTitleNamesTask(on:boolean):void{try{localStorage.setItem('taskandeye-window-title-v1',on?'on':'off');}catch{ /* Off, as when storage is blocked. */ }}
