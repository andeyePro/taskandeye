import {inNativeMode,nativeActionBinding} from './native-owner';
import {ownerPost} from '../native-owner';
import {accountInfo} from './sync-account';
import {local,selected} from './state';
import {escapeHtml as esc} from '../plain-links';
import{error as reportError}from'./dom';
import '../native-project.css';

export const nativeProjectAvailable=()=>inNativeMode()&&accountInfo?.localPrivate===true&&accountInfo.nativeOwner?.projects===true;
let projectRevision=0;
let dismiss:(()=>void)|undefined;
export function bindNativeProject():void {
 dismiss?.();
 const options=document.getElementById('native-project-options'),connect=document.getElementById('native-project-connect');
 if(options)options.onclick=()=>openNativeProject(selected,false);
 if(connect){(connect as HTMLButtonElement).disabled=!selected;connect.onclick=()=>openNativeProject(selected,true);}
}
export function openNativeProject(root:string|null,connecting=true):void {
 if(!nativeProjectAvailable()||document.querySelector('dialog[open]'))return;
 let binding:ReturnType<typeof nativeActionBinding>;
 try{binding=nativeActionBinding();binding.check();}catch(error){reportError(error);return;}
 const title=local.workspace.tasks.find(t=>t.id===root)?.title;
 if(connecting&&(!root||title===undefined))return;
 const focus=document.activeElement,selection=focus instanceof HTMLTextAreaElement||focus instanceof HTMLInputElement?[focus.selectionStart,focus.selectionEnd]as const:null;
 const dialog=document.createElement('dialog');dialog.className='native-project-dialog';dialog.setAttribute('aria-labelledby','native-project-title');
 dialog.innerHTML=`<h2 id="native-project-title">${connecting?'Connect selected subtree':'Connection options'}</h2>${connecting?`<p>Selected item: <strong>${esc(title!)}</strong></p><p>The agent may read this item and all current and future descendants, add question children, and respond to assignments and explicit messages. Connecting replaces the current connection and rotates its access key.</p><label><input type="checkbox" data-project-confirm> Share this subtree with anyone holding its private descriptor.</label><button type="button" data-project="grant">Connect subtree</button>`:''}<p data-project-current></p><button type="button" data-project="descriptor">Download private descriptor</button><button type="button" data-project="revoke">Revoke connection</button><p data-project-destination></p><p role="status" aria-live="polite"></p><button type="button" data-project-close>Close</button>`;
 document.body.append(dialog);
 let alive=true,busy=false,activeRoot:string|null=null;
 const status=dialog.querySelector<HTMLElement>('[role=status]')!,confirmation=dialog.querySelector<HTMLInputElement>('[data-project-confirm]');
 const destination=dialog.querySelector<HTMLElement>('[data-project-destination]')!;
 const folderPicker=typeof(window as Window & {showDirectoryPicker?:unknown}).showDirectoryPicker==='function';
 const capability:{reason:'browser-picker-unavailable'|'native-bookmark-unavailable'}={reason:folderPicker?'native-bookmark-unavailable':'browser-picker-unavailable'};
 destination.textContent=(capability.reason==='browser-picker-unavailable'?'This browser has no directory picker. ':'')+'Download the private file, then place taskandeye-connection.json in your chosen project’s .vibe folder. Your browser controls the download destination. No macOS folder bookmark or agent connection is confirmed.';
 const current=()=>{binding.check();if(!alive||!dialog.isConnected)throw Error('The connection dialog closed.');};
 const controls=()=>{dialog.querySelectorAll<HTMLButtonElement|HTMLInputElement>('[data-project],input').forEach(el=>{el.disabled=busy||(el.dataset.project==='grant'?!confirmation?.checked:!!el.dataset.project&&!activeRoot);});};
 const show=()=>{
  current();const tasks=local.workspace.tasks,task=tasks.find(t=>t.id===activeRoot),shared=new Set<string>();
  if(task){
   const children=new Map<string,string[]>();for(const t of tasks)if(t.parent!==null){const ids=children.get(t.parent)??[];ids.push(t.id);children.set(t.parent,ids);}
   const pending=[task.id];while(pending.length){const id=pending.pop()!;if(shared.has(id))continue;shared.add(id);pending.push(...children.get(id)??[]);}
  }
  dialog.querySelector<HTMLElement>('[data-project-current]')!.textContent=activeRoot?`Shared: ${task?.title??'Unavailable subtree'} · ${shared.size} tasks · including descendants`:'No active project connection.';controls();
 };
 const read=async()=>{const value=await ownerPost({action:'project-status'},binding.scope);current();if(!value||Object.keys(value).sort().join(',')!=='activeRoot,connected'||typeof value.connected!=='boolean'||(value.connected?typeof value.activeRoot!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.activeRoot):value.activeRoot!==null))throw Error('Invalid connection status.');activeRoot=value.activeRoot;};
 const close=()=>{if(!alive)return;alive=false;dialog.close();dialog.remove();if(dismiss===close)dismiss=undefined;if(focus instanceof HTMLElement&&focus.isConnected){const target=focus.closest('#native-toolbar-overflow')&&!focus.getClientRects().length?document.getElementById('native-toolbar-more'):focus;target?.focus({preventScroll:true});if(target===focus&&selection&&(focus instanceof HTMLTextAreaElement||focus instanceof HTMLInputElement)&&selection[0]!==null&&selection[1]!==null)focus.setSelectionRange(selection[0],selection[1]);}};
 dismiss=close;dialog.querySelector<HTMLButtonElement>('[data-project-close]')!.onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 confirmation?.addEventListener('change',controls);
 const run=(operation:()=>Promise<void>)=>{if(busy)return;busy=true;controls();void(async()=>{current();await operation();current();show();})().catch(error=>{if(alive&&dialog.isConnected)status.textContent=error instanceof Error?error.message:String(error);}).finally(()=>{busy=false;if(alive&&dialog.isConnected)controls();});};
 dialog.querySelectorAll<HTMLButtonElement>('[data-project]').forEach(button=>{button.onclick=()=>run(async()=>{
  const action=button.dataset.project!;
  if(action==='grant'&&(!confirmation?.checked||!root))throw Error('Confirm the selected subtree first.');
  const target=action==='grant'?root:activeRoot;if(!target)throw Error('No active project connection.');
  if(action==='grant'||action==='revoke')projectRevision++;
  const result=await ownerPost({action:'project-'+action,root:target},binding.scope);current();
  if(action==='descriptor'){
   if(result?.binding?.account!==binding.a.accountId||result.binding.workspace!==binding.c.workspaceId||result.binding.source!==binding.c.epoch||result.binding.root!==target||result.protocolVersion!=='taskandeye-local-node-v2'||result.scope!=='subtree'||typeof result.token!=='string'||!/^[\x21-\x7e]{32,256}$/.test(result.token)||!Number.isInteger(result.macPort)||result.macPort<1||result.macPort>65535)throw Error('Project descriptor binding changed.');
   const descriptor={protocol:result.protocolVersion,scope_mode:result.scope,workspace:result.binding.workspace,capabilities:[result.protocolVersion],task:target,mac_port:result.macPort,token:result.token};
   const url=URL.createObjectURL(new Blob([JSON.stringify(descriptor)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='taskandeye-connection.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   status.textContent='Private descriptor downloaded. No folder permission or agent connection is confirmed.';
  }else{await read();status.textContent=action==='grant'?'Subtree granted. Download its private descriptor explicitly.':'Connection revoked; previous descriptors no longer work.';}
 });});
 dialog.showModal();run(read);
}
