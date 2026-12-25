import{readTaskLink,taskLink,unavailableRoute}from'../navigation';
import{linkPlace}from'../app-links';
import{safariAddress,standalone}from'../platform';
import{message}from'./dom';
import{local}from'./state';
export function bindSafariLinks():void{
  document.addEventListener('click',e=>{
    const a=(e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
    if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.hasAttribute('download'))return;
    const hash=a.getAttribute('href')!;
    if(hash.startsWith('#')){inApp(hash,e,a);return;}
    const place=local?linkPlace(hash,local.workspace.id,local.workspace.tasks):null;
    if(place&&!place.external){
      if(place.href.startsWith('#')){inApp(place.href,e,a);if(!e.defaultPrevented){e.preventDefault();location.hash=place.href;}return;}
      // The Home Screen app has no Back of its own: there the page opens over it, and closing it returns.
      e.preventDefault();if(standalone())open(safariAddress(a.href,location.origin,true,navigator)??a.href,'_blank','noopener');else location.assign(a.href);return;
    }
    const to=safariAddress(a.href,location.origin,standalone(),navigator);
    if(to){e.preventDefault();open(to,'_blank','noopener,noreferrer');}
  });
}
function inApp(hash:string,e:Event,a:Element):void{
  // Settings, the time view and the diary open over the task, so Back needs no step for them.
  if(/^#(?:settings|time|diary)(?:\/|$)/.test(hash)){e.preventDefault();location.replace(hash);return;}
  if(!/^#(?:t\/|task=)/.test(hash)||!local)return;
  // A task that is not here is said where the link was pressed, which stays on screen; a message gone from a task here opens the task.
  const w=local.workspace,route=readTaskLink(hash,w),why=unavailableRoute(route,w);
  // The task opens under a sheet the link was in, which goes.
  if(!why){const sheet=a.closest<HTMLDialogElement>('dialog[open]');if(sheet)setTimeout(()=>{if(sheet.open)sheet.close();});return;}
  e.preventDefault();
  if(route.kind==='task'&&route.messageId&&!unavailableRoute({kind:'task',workspaceId:route.workspaceId,taskId:route.taskId},w))location.hash=taskLink(w.id,route.taskId);
  message(why);
}
