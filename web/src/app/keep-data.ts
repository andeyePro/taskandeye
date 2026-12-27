import{asksPerson,browserName,deviceWord,goneCard,isWebKit,storageRisk,usedBefore,type Risk}from'../keep-data';
import{onlySample,withoutSample}from'../sample';
import{StorageRetention}from'../storage-retention';
import{standalone}from'../platform';
import{escapeHtml as esc}from'../plain-links';
import{error,message,root}from'./dom';
import{hostedFailing}from'./hosted-chip';
import{local,render}from'./state';
import{plusLine}from'./plus';
import{lastBackup,openBackupSchedule,openBackups}from'./workspace-tools';
import'./keep-data.css';

export const retention=new StorageRetention(window.isSecureContext?navigator.storage:undefined);
export const risk=():Risk=>storageRisk({nav:navigator,installed:standalone(),synced:local.syncBound&&!hostedFailing(),persistent:retention.state==='persistent'});
const who=()=>browserName();
const appInstead=()=>isWebKit()&&!standalone();
const TOLD='taskandeye-keep-safe-told-v1',GONE='taskandeye-tasks-gone-v1';
const kept=(key:string):boolean=>{try{return localStorage.getItem(key)!==null;}catch{return false;}};
const keep=(key:string)=>{try{localStorage.setItem(key,'1');}catch{/* Said again next time. */}};

// The browser is asked to keep this site's data once the person has changed something of their own, never on opening. Its answer is
// its own to remember: persisted() is read at each opening. Tasks worth keeping, and no promise: that is said once, when they pause.
const WORTH=3,PAUSE=20_000,BUSY=5_000,READ=8_000;
let asked=false,waiting:ReturnType<typeof setTimeout>|undefined,typed=0;
export function afterSave():void{
 if(!asked&&!retention.busy&&!asksPerson()&&retention.canRequest&&retention.state!=='persistent'&&!onlySample(local.workspace)){asked=true;void retention.run(true);}
 if(!waiting&&risk()==='clears'&&!kept(TOLD))waiting=setTimeout(tell,PAUSE);
}
addEventListener('keydown',()=>{typed=Date.now();},true);
// The guide has its own step about this, so it is not said over it.
function tell():void{
 waiting=undefined;
 if(risk()!=='clears'||kept(TOLD)||withoutSample(local).tasks.length<WORTH)return;
 if(Date.now()-typed<BUSY||document.visibilityState!=='visible'||document.querySelector('dialog[open],:popover-open')||document.getElementById('notice')?.firstChild||document.querySelector('.guide-step')){waiting=setTimeout(tell,BUSY);return;}
 const actions=document.createElement('div');actions.className='next-prompt-actions';actions.innerHTML='<button type="button" id="keep-safe-go">Keep them</button>';
 actions.querySelector('button')!.onclick=()=>{message('');showKeepSafe();};
 message(`${who()} can clear your tasks after about a month without Task&I.`,{sticky:true,actions});
 // Told once it has been on screen long enough to read, or was answered; a notice another one replaced at once does not count.
 document.querySelector('#notice>[aria-label="Dismiss notice"]')?.addEventListener('click',()=>keep(TOLD));
 setTimeout(()=>{if(actions.isConnected)keep(TOLD);},READ);
}

// The quiet line in Backups.
export const keepSafeLine=():string=>{const r=risk();return r?`<p class="backup-last" id="keep-safe-line">${r==='clears'?`${who()} can clear these tasks after about a month without Task&amp;I.`:'These tasks are only in this browser.'} <button type="button" data-keep-safe>Keep them safe</button></p>`:'';};
document.addEventListener('click',e=>{if((e.target as Element).closest?.('[data-keep-safe]'))showKeepSafe();});

// One way through, in order: the app on the Home Screen or in the Dock starts with none of the browser's tasks, so they go in a backup.
export function showKeepSafe():void{
 keep(TOLD);
 const device=deviceWord(),app=appInstead(),mac=device==='Mac';
 const save='<button type="button" class="secondary" id="keep-safe-backup">Save a backup</button><span id="keep-safe-saved" role="status"></span>';
 const dialog=document.createElement('dialog');dialog.id='keep-safe';dialog.className='task-help';dialog.setAttribute('aria-labelledby','keep-safe-title');
 dialog.innerHTML=`<header><h2 id="keep-safe-title" tabindex="-1">Keep your tasks safe</h2><button type="button" id="close-keep-safe" aria-label="Close" title="Close"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button></header><div class="task-help-content">${app
  ?`<p>${who()} can clear them if you use it for about a month without using Task&amp;I. The app ${mac?'in your Dock':'on your Home Screen'} keeps them.</p>
  <ol><li><p>Save your tasks in a file. The app starts empty.</p><div class="keep-safe-do">${save}</div></li>
  <li><p>${mac?'In Safari, choose <strong>File</strong>, then <strong>Add to Dock</strong>.':`Press <strong>Share</strong>, then <strong>Add to Home Screen</strong>.${who()==='Safari'?' Share may be under <strong>•••</strong>.':''} Leave <strong>Open as Web App</strong> on.`}</p></li>
  <li><p>Open Task&amp;I from its icon ${mac?'in the Dock':'on the Home Screen'}. Press <strong>Choose backup</strong> and pick the file in Downloads.</p></li></ol>
  <p>From then on, use the icon. What you add in ${who()==='Safari'?'Safari':'the browser'} stays there.</p>`
  :`<p>They are only in this browser. It can clear them when the disk is nearly full, and clearing your browsing data removes them.</p>
  <ul>${globalThis.TASKANDEYE_HOSTED?'<li><p>Have a backup made every day or week. It’s free.</p><div class="keep-safe-do"><button type="button" class="primary" id="keep-safe-schedule">Set up backups</button></div></li>':''}<li><p>${globalThis.TASKANDEYE_HOSTED?'Or save them in a file now.':'Save them in a file now and then.'}</p><div class="keep-safe-do">${save}</div></li>${asksPerson()&&retention.canRequest?'<li><p>Let Firefox keep them when space runs low. It asks you first.</p><div class="keep-safe-do"><button type="button" class="secondary" id="keep-safe-ask">Ask Firefox</button><span id="keep-safe-answer" role="status"></span></div></li>':''}</ul>`}
 ${globalThis.TASKANDEYE_HOSTED?`<p>Plus also keeps your tasks the same on all your devices. ${plusLine()} <a href="/docs/plus/what-plus-adds/">What Plus adds</a></p>`:''}</div>`;
 const find=<T extends HTMLElement>(id:string)=>dialog.querySelector<T>('#'+id);
 find('close-keep-safe')!.onclick=()=>dialog.close();
 // Backups' own Download, which knows whether this device is signed in; its line there says when it was sent.
 find('keep-safe-backup')!.onclick=()=>{
  const before=lastBackup();document.getElementById('export')?.click();
  const watch=setInterval(()=>{if(!dialog.isConnected||lastBackup()!==before){clearInterval(watch);const said=find('keep-safe-saved');if(said)said.textContent='Sent to your downloads. Check it is there.';}},200);
 };
 const schedule=find('keep-safe-schedule');if(schedule)schedule.onclick=()=>{dialog.close();openBackupSchedule();};
 const ask=find<HTMLButtonElement>('keep-safe-ask');
 if(ask)ask.onclick=()=>void retention.run(true).then(()=>{find('keep-safe-answer')!.textContent=retention.state==='persistent'?'Firefox will keep them.':'Firefox did not agree.';});
 dialog.addEventListener('close',()=>dialog.remove());
 document.body.append(dialog);dialog.showModal();find('keep-safe-title')!.focus();
}

// Nothing here but the first steps, though there were tasks: in the browser this app was added from, or here before they were cleared.
let firstRun=false;
export const noteFirstRun=():void=>{firstRun=true;};
export function startCard(cookie:string):void{
 const arrived=isWebKit()&&standalone()&&!kept(TOLD);
 if(goneCard()&&firstRun&&!arrived&&usedBefore(cookie))keep(GONE);
 if(!arrived&&!kept(GONE)||!onlySample(local.workspace)||local.syncBound)return;
 const card=document.createElement('section'),mine=local.workspace.id;card.id='start-card';card.setAttribute('aria-labelledby','start-card-title');
 const plus=globalThis.TASKANDEYE_HOSTED?' With an account, sign in instead.':'';
 card.innerHTML=`<h2 id="start-card-title">${arrived?'Used Task&amp;I in Safari before?':'Your tasks are not here any more'}</h2><p>${arrived
  ?`Those tasks are still in Safari. Choose the backup you saved there. No backup yet? In Safari, open Task&amp;I’s <strong>Settings</strong>, <strong>Backups</strong>.`
  :`You have used Task&amp;I in this browser, but it holds no tasks of yours now. ${esc(who())} may have cleared them. If you have a backup, restore it.`}${plus}</p>
 <div class="start-card-actions"><button type="button" class="primary" id="start-card-restore">Choose backup</button><button type="button" class="quiet" id="start-card-new">Start new</button></div>`;
 const place=()=>{document.getElementById('welcome')?.remove();root.querySelector('.focus')?.prepend(card);};
 const close=()=>{watch.disconnect();card.remove();try{localStorage.removeItem(GONE);}catch{/* Shown again next time. */}if(arrived)keep(TOLD);};
 const watch=new MutationObserver(()=>{if(local.workspace.id!==mine||!onlySample(local.workspace))close();else place();});
 card.querySelector<HTMLButtonElement>('#start-card-new')!.onclick=()=>{close();render();};
 card.querySelector<HTMLButtonElement>('#start-card-restore')!.onclick=()=>{try{openBackups();document.getElementById('restore')?.click();}catch(e){error(e);}};
 place();watch.observe(root,{childList:true});
}
