import{shortTaskLink}from'../navigation';
import{error,message,reenable}from'./dom';
import{local,selected,workspaceView}from'./state';
import{taskEditScope}from'./task-editor';

export function taskShareButton():string {
  return `<button id="share-task-link" class="task-share" type="button" ${'aria-haspopup="menu" aria-controls="property-share" aria-expanded="false" aria-label="Share" title="Share"'}><svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M6 7H4v10h12V7h-2M10 12V2m-3 3 3-3 3 3"/></svg></button>`;
}

export function taskUrl(taskId:string):string {
  const url=new URL(location.href),accountMode=url.searchParams.get('account')==='1'||local.syncBound&&local.syncScope?.startsWith('["account",');
  url.username='';url.password='';url.search=accountMode?'?account=1':'';url.hash=shortTaskLink(local.workspace,taskId,undefined,false);
  return url.href;
}

export function bindTaskShare():void {
  const button=document.getElementById('share-task-link') as HTMLButtonElement|null;
  if(!button||!selected)return;
  const view=workspaceView,scope=taskEditScope(),workspaceId=local.workspace.id,taskId=selected;
  const current=()=>button.isConnected&&view===workspaceView&&scope===taskEditScope()&&workspaceId===local.workspace.id&&taskId===selected;
  const send=(system:boolean)=>{
    if(!current())return;
    const url=taskUrl(taskId);
    const heldFocus=document.activeElement;
    button.disabled=true;
    void(async()=>{
      try{
        if(system&&navigator.share)await navigator.share({url:url});
        else{
          if(!navigator.clipboard)throw new Error('No clipboard');
          await navigator.clipboard.writeText(url);
          if(current())message('Task link copied.');
        }
      }catch(e){if(current()&&!(e instanceof DOMException&&e.name==='AbortError'))error(new Error(`This browser did not let Task&I copy or share the link. Copy it from here: ${url}`));}
      finally{
        reenable(button)();
        if(current()&&(document.activeElement===document.body||document.activeElement===heldFocus))button.focus({preventScroll:true});
      }
    })();
  };
  
  const copy=document.getElementById('share-task-copy'),other=document.getElementById('share-task-system');
  if(copy)copy.onclick=()=>send(false);
  if(other)other.onclick=()=>send(true);
}
