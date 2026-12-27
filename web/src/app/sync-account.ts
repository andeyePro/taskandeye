import{prepareTaskDraftBinding}from'./draft-recovery';
import{taskEditStorageFailed}from'./task-editor';
import{UpdateNeeded,needsNewerBuild,newerWorkspace}from'./newer-build';
import{oneTabAtATime}from'./one-tab';
import{agentJournal}from'./agent-exchange';
import{download,error,message,on}from'./dom';
import{adoptNewerSave,backgroundRender,browserDeviceId,commit,core,isReplaced,local,render,resetSearchView,resetSelection,retrySave,saveFailure,saveQueue,selected,setCompletionIntent}from'./state';
import{type AccountStatus,accountRequest,accountScope,accountStatus}from'../account';
import{assistanceAllowed}from'../assistance-schema';
import{logProblem}from'../hosted/problem-log';
import{brokenRule,noteProblem}from'../hosted/problem-report';
import{type Preview,combineAdded,onlyAdded,conflictHoldKey,differences,loadConflictHold,mergeRestored,mergeStale,resolveConflict,saveConflictHold,withMerges,wouldDrop,droppedText,pressed,broughtBack}from'../conflicts';
import{addCopies}from'../add-copies';
import{ownToJoin,withoutSample}from'../sample';
import{type Workspace,validate}from'../model';
import type{Settled}from'../merge';
import{escapeHtml as esc}from'../plain-links';
import{LATER_KEYS}from'../send-pace';
import{whenQuiet}from'../pace';
import{type Local,SaveConflict,equalRecord,backupName,backup,backupRecoveryArchive,encodeBackup}from'../storage';
import{type SyncResult,Conflict,EditsArrived,TimerCollision,WrongWorkspace,answered,discardRejected,noteCreated,prepareSync,settleSync,sync,unchangedSince}from'../sync';
import{fetchImage,readImage,uploadImages}from'../image-store';
import type{ImageBytes}from'../message-images';
import{reconcileTimerEnd,takeOverServiceTimer}from'../timer-reconcile';
import{capturedDeviceWorkspace,timeCsv}from'../timer-recovery';
import{option}from'../ui';
import{type BroughtBack,anythingMissing,bringBack,bringBackPreview,broughtBackText,newestCopy,savedCopyText,takeBack}from'../bring-back';
import type{Recovery}from'../storage';
export let accountInfo:AccountStatus|null=null;
const DRAWN=new Set<string>([...LATER_KEYS,'tasks','messages','entries','timer']);
let hostedLink:{scope:string;request:typeof fetch;created:(operationId:string)=>void;base?:(version:number)=>Promise<unknown|null>;restored?:(version:number)=>Promise<unknown|null>;news?:()=>boolean|null;typedIn?:()=>Promise<boolean>}|null=null;
export function setHostedLink(link:typeof hostedLink):void{hostedLink=link;}
const noteFor=(scope:string|undefined)=>hostedLink&&scope===hostedLink.scope?hostedLink.created:undefined;
const requestFor=(scope:string|undefined):typeof fetch|undefined=>hostedLink&&scope===hostedLink.scope?hostedLink.request:undefined;
let accountWorking=false;
// The last sync's image upload failed; app/hosted.ts tries it again without waiting for another edit.
let imagesFailed=false,imagesFull:string|undefined;
export const imagesWaiting=():boolean=>imagesFailed;
const fullMessage=(e:unknown):string|undefined=>(e as {code?:string})?.code==='limit'?(e as Error).message:undefined;
export const imagesRefused=():string|undefined=>imagesFull;
function accountPanel():string {
  const a=accountInfo?.account,open=(document.getElementById('account-panel') as HTMLDetailsElement|null)?.open;
  return `<details id="account-panel" ${open?'open':''}><summary>Account & sync</summary><fieldset id="account-controls" ${accountWorking?'disabled':''}><p>Local use stays free without signing in. Signing out keeps this device’s work. Portable backups do not grant account access.</p><button id="account-check">Check account connection</button>${accountInfo?`<p>${accountInfo.localPrivate?'Your private account and its data stay on this Mac. Nothing is published.':accountInfo.fixture?'LOCAL IDENTITY AND ENTITLEMENT FIXTURE: disposable test identities, not production authentication or payment.':'Sign in through the configured identity provider. Recovery belongs to that provider; return with the same account.'}</p>${a?`<p>Signed in · session expires ${esc(new Date(a.expiresAt).toLocaleString())}</p><p>Active service workspace: ${esc(a.workspaceId??'none selected')}</p>${a.workspaceRevoked?'<p>Access to the previously selected workspace was revoked. Local work is retained. Select an available workspace or contact the service operator; signing in again does not restore access.</p>':''}<button id="account-onboard">Connect this local workspace</button><label>Service workspace<select id="account-workspace">${a.memberships.map(m=>option(m.workspaceId,m.workspaceId+(m.entitled?'':' (sync unavailable)'),m.workspaceId===a.workspaceId)).join('')}</select></label><div class="tool-actions"><button id="account-activate">Select service workspace</button><button id="account-sync">Sync account workspace</button><button id="account-pull">Load account workspace</button><button id="account-inspect">Inspect account sync differences</button><button id="account-logout">Sign out</button><button id="account-logout-all">Sign out all devices</button></div><p>Loading is explicit and replaces local data only after confirmation. Export a backup first. Session or membership failure leaves local work and pending operations intact.</p>`:`${accountInfo.localPrivate?`<label>Account name<input id="account-local-name" autocomplete="username" maxlength="256"></label><label>Passphrase<input id="account-local-password" type="password" autocomplete="${accountInfo.enrollmentAvailable?'new-password':'current-password'}" minlength="12" maxlength="1024"></label><p>Use at least 12 characters. Keep this passphrase: it protects your local account.</p>`:accountInfo.fixture?`<label>Test identity<select id="account-subject">${accountInfo.subjects.map(v=>`<option>${esc(v)}</option>`).join('')}</select></label>`:''}<button id="account-login">${accountInfo.localPrivate&&accountInfo.enrollmentAvailable?'Create private account':'Sign in'+(accountInfo.fixture?' with local fixture':'')}</button><p>${accountInfo.localPrivate?'Keep your account name and passphrase privately. This local service has no email or external password recovery.':'Lost provider access? Use the provider’s recovery process, then sign in with the same identity. Matching email addresses are never linked automatically.'}</p>`}`:''}</fieldset></details>`;
}
function updateAccountPanel():void {const target=document.getElementById('account-root');if(!target)return;const open=target.querySelector('details')?.open;target.innerHTML=accountPanel();if(open)(target.querySelector('details') as HTMLDetailsElement).open=true;bindAccount();}
export async function refreshAccount():Promise<void> {const offered=assistanceAllowed(local.syncScope,accountInfo),privateBefore=accountInfo?.localPrivate,nativeBefore=JSON.stringify(accountInfo?.nativeOwner);accountInfo=await accountStatus();updateAccountPanel();if(nativeBefore!==JSON.stringify(accountInfo.nativeOwner)||privateBefore!==accountInfo.localPrivate||assistanceAllowed(local.syncScope,accountInfo)!==offered)render();}
async function accountAction(action:()=>Promise<void>):Promise<void>{if(accountWorking||busy)return;accountWorking=true;const controls=document.getElementById('account-controls') as HTMLFieldSetElement|null;if(controls)controls.disabled=true;try{await action();}finally{accountWorking=false;const current=document.getElementById('account-controls') as HTMLFieldSetElement|null;if(current)current.disabled=false;}}
function bindAccount():void {
  on('account-check','click',()=>accountAction(refreshAccount));
  on('account-login','click',()=>accountAction(async()=>{const result=await accountRequest('/auth/login',{subject:accountInfo?.localPrivate?(document.getElementById('account-local-name') as HTMLInputElement).value:(document.getElementById('account-subject') as HTMLSelectElement|null)?.value,...(accountInfo?.localPrivate?{password:(document.getElementById('account-local-password') as HTMLInputElement).value,create:accountInfo.enrollmentAvailable===true}:{})});const url=new URL(result.redirect,location.origin);if(!['http:','https:'].includes(url.protocol))throw new Error('Invalid sign-in redirect.');location.assign(url.href);}));
  on('account-logout','click',()=>accountAction(async()=>{await accountRequest('/auth/logout',{});await refreshAccount();message('Signed out. Local tasks, drafts, backups and pending operations are retained.');}));
  on('account-logout-all','click',()=>accountAction(async()=>{if(!confirm('Sign out all current Task&I sessions for this account, including this device? Local work stays saved. This does not sign out your identity provider.'))return;await accountRequest('/auth/logout-all',{});await refreshAccount();message('All current Task&I sessions signed out. Local work is retained; sign in again through your provider.');}));
  on('account-onboard','click',()=>accountAction(async()=>{await accountRequest('/auth/workspace',{workspaceId:local.workspace.id,onboard:true});await refreshAccount();message('Local workspace connected. Press Sync account workspace to send data deliberately.');}));
  on('account-activate','click',()=>accountAction(async()=>{const workspaceId=(document.getElementById('account-workspace') as HTMLSelectElement).value,a=accountInfo?.account;if(local.outgoing&&(!a||accountScope({...a,workspaceId})!==local.syncScope))throw new Error('Resolve the saved operation before switching service workspaces.');await accountRequest('/auth/workspace',{workspaceId});await refreshAccount();message('Service workspace selected. Local data has not been replaced.');}));
  for(const mode of ['sync','pull'] as const)on('account-'+mode,'click',()=>accountAction(async()=>{await refreshAccount();const a=accountInfo?.account;if(a?.workspaceRevoked)throw new Error('Workspace access was revoked. Select an available workspace or contact the service operator; local work and saved operations are retained.');if(!a?.workspaceId)throw new Error('Sign in and select a service workspace first.');if(mode==='sync'&&a.workspaceId!==local.workspace.id)throw new Error('The selected account workspace differs from this device. Export local work and explicitly load it, or connect this local workspace first.');await runSync(mode,'',accountScope(a));}));
  on('account-inspect','click',()=>accountAction(async()=>{await refreshAccount();const a=accountInfo?.account;if(!a||local.syncScope!==accountScope(a))throw new Error('This device is not bound to that account workspace. Export local work before loading another.');document.getElementById('inspect-sync')?.click();}));
}
function inspectionCredential(scopeOverride?:string|null):string {const targetScope=scopeOverride===undefined?local.syncScope:scopeOverride??undefined;if(targetScope&&requestFor(targetScope))return '';if(targetScope){const a=accountInfo?.account;if(!a||accountScope(a)!==targetScope)throw new Error('Sign in to the account workspace that owns this saved sync state.');return '';}if(!syncToken)throw new Error('Enter the local fixture token.');return syncToken;}
function comparisonScope(p:Preview):string|undefined{return p.targetSyncScope===null?undefined:p.targetSyncScope??p.device.syncScope;}
function comparisonCredential(p:Preview):string{return inspectionCredential(p.targetSyncScope===undefined?p.device.syncScope:p.targetSyncScope);}
export let busy = false;
async function inspectSync():Promise<void> {
    if (busy) return;
    const credential=inspectionCredential();
    busy = true;
    try {
      await saveQueue;
      const before = structuredClone(local);
      const remote = await sync({ ...before, outgoing:null, dirty:false, syncBound:true },credential,requestFor(before.syncScope));
      unchangedSince(before,local);
      if (!remote.workspace) throw new Error('The service has no saved workspace to compare. Your pending operation is unchanged.');
      const compared:Preview={device:before,remote:{version:remote.version,workspace:remote.workspace}},next=globalThis.TASKANDEYE_HOSTED?withMerges(compared,answered,agentJournal()?.actions):compared;
      // Why the copies would not merge, for support (About), not on the panel.
      if(globalThis.TASKANDEYE_HOSTED&&next.why)logProblem('Changed on another device, and the two copies could not be combined.',next.why);
      // Held already: this device still cannot send, which its messages now show.
      if(globalThis.TASKANDEYE_HOSTED&&loadConflictHold()===conflictHoldKey(next)){const was=conflictHeld;conflictHeld=true;if(!was)render();return;}
      // The same conflict found again by the 2 s sync keeps the differences already shown.
      if((!preview)||conflictHoldKey(preview)!==conflictHoldKey(next)){differencePage=1;asked=null;}
      else if(asked&&droppedText(wouldDrop(preview,asked.choice))!==droppedText(wouldDrop(next,asked.choice)))asked=null;
      preview=next; render(); message('');
    } finally { busy = false; }
}
let syncToken = '';
let preview: Preview | null = null;
// Hosted retries sync every 2 s and each conflict opens the comparison again, so Decide later holds it until
// a sync goes through, across a reload too.
let conflictHeld=false;
export const conflictWaiting=():boolean=>conflictHeld||!!preview;
let differencePage = 1;
// The choice that would remove what only the other copy added, and when it asked (conflicts.ts pressed), in every build.
let asked:{choice:'local'|'remote';at:number}|null=null;
export const fieldWords:Record<string,string>={title:'Title',action:'Next action',context:'Notes',priority:'Importance',estimate:'Estimate',due:'Due',hardDeadline:'Deadline',softTarget:'Target',holdUntil:'Not now until',state:'Status',dependencies:'Blocked by task',parent:'Parent',repeat:'Repeat',tags:'Tags',completedAt:'Completed',archivedAt:'Archived'};
// Beta: Decide later is a clock; sized by attributes, since only hosted.css styles hosted icons.
const laterIcon='<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3 2"/></svg>';
export function conflictPanel(): string {
  if (!preview) return '';
  const changes = differences(preview), shown = changes.slice(0,differencePage*50);
  const dropped=asked?droppedText(wouldDrop(preview,asked.choice)):'',asking=dropped?asked!.choice:null;
  const warning=dropped?`<p role="alert"><strong>${dropped}</strong> only on ${asking==='local'?'the other device':'this device'} will be removed.<br>Both copies are saved under ${'Backups › '}Saved conflict copies.</p>`:'';
  const titles=[...new Set(changes.map(d=>d.task).filter((t):t is string=>!!t))],named=titles.length>3?`${titles.slice(0,3).map(t=>`“${t}”`).join(', ')} and ${titles.length-3} more`:titles.map(t=>`“${t}”`).join(titles.length===2?' and ':', ');
  const savedCopies=local.recoveries?.length?'<button id="open-saved-copies" type="button">Bring back what’s missing</button>':'';
  return `<section class="conflict-panel" aria-label="Sync comparison">${`<h2>Changed on another device</h2>${preview.merged?`<p>${named?`Both devices changed ${esc(named)} differently.`:'Both devices changed the same thing differently.'} Choose which device’s version of these to keep: everything else from both devices stays.</p>${warning}<div class="tool-actions"><button id="keep-local" ${preview.device.workspace.id!==preview.remote.workspace.id?'disabled':''}>${asking==='local'?'Remove them, keep this device':'Keep this device’s version of these'}</button><button id="use-remote">${asking==='remote'?'Remove them, use the other device':'Use the other device’s version of these'}</button>${savedCopies}<button id="close-preview" aria-label="Decide later" title="Decide later">${laterIcon}</button></div>`:onlyAdded(preview)?`<p>This device only added things since it last synced. Keeping both keeps everything from both devices.</p><div class="tool-actions"><button id="combine-both" class="primary">Keep both</button>${savedCopies}<button id="close-preview" aria-label="Decide later" title="Decide later">${laterIcon}</button></div>`:`<p>${named?`The changes to ${esc(named)} on this device and on the other can’t be combined yet.`:'This device’s changes and the other device’s can’t be combined yet.'} Nothing is removed: this device keeps its copy and does not send it.</p>${preview.why?`<details class="conflict-why"><summary>Details for support</summary><code>${esc(preview.why)}</code></details>`:''}<div class="tool-actions">${savedCopies}<button id="close-preview" aria-label="Decide later" title="Decide later">${laterIcon}</button></div>`}`}
    ${changes.length ? shown.map(d=>`<article class="difference"><h3>${esc(d.field?`${d.task} · ${fieldWords[d.field]??d.field}`:d.label)}</h3><div class="difference-values"><div><strong>${'Other device'}</strong><del>${esc(d.remote)}</del></div><div><strong>This device</strong><ins>${esc(d.device)}</ins></div></div></article>`).join('') : '<p>The workspace data is identical. Only the sync revision or operation needs reconciliation.</p>'}
    ${shown.length<changes.length ? `<button id="more-differences">Show more differences (${shown.length} of ${changes.length})</button>` : ''}
    ${''}${''}
    ${''}
    ${''}
    ${''}</section>`;
}
// Saved conflict copies: one sentence, one button, and the rest under More. Shown is the newest copy, or the one chosen under More.
let chosenCopy:string|null=null;
// The copy just deleted, for Undo beside it until the page goes or something is brought back.
let deleted:Recovery|null=null;
const deletedHere=():Recovery|null=>deleted?.device.id===local.workspace.id?deleted:null;
const shownCopy=():Recovery|undefined=>local.recoveries?.find(r=>r.id===chosenCopy)??newestCopy(local.recoveries??[]);
const savedAt=(copy:Recovery):string=>new Intl.DateTimeFormat(undefined,{dateStyle:'long',timeStyle:'short'}).format(copy.createdAt);
// What the dropping choice took (the other side) and what both devices last held are known: missing from there is deleted.
const missingFrom=(w:Workspace,copy:Recovery,side:'device'|'remote'='device')=>{const [mine,theirs]=side==='device'?[copy.device,copy.remote.workspace]:[copy.remote.workspace,copy.device];return bringBack(w,mine,[theirs,...copy.base?[copy.base.workspace]:[]]);};
// Comparing reads the workspaces whole, so it is done only while the panel is open, and once for each state of the tasks. Null: other tasks
// altogether; a string: why it could not be compared.
type Compared={b:BroughtBack;other:BroughtBack}|string|null;
let compared:{w:Workspace;copy:string;as:Compared}|null=null;
function comparedWith(copy:Recovery):Compared{
  const w=local.workspace;if(compared?.w===w&&compared.copy===copy.id)return compared.as;
  let as:Compared=null;
  if(copy.device.id===w.id&&copy.remote.workspace.id===w.id)try{as={b:missingFrom(w,copy),other:missingFrom(w,copy,'remote')};}catch{as=`This copy, saved on ${savedAt(copy)}, can’t be compared with your tasks. You can download it under More.`;}
  compared={w,copy:copy.id,as};return as;
}
function copiesBody():string{
  const copies=local.recoveries??[],copy=shownCopy(),held=local.quarantined?.length??0;
  const heldPart=held?`<p>${held===1?'1 saved record can’t':`${held} saved records can’t`} be read by this version of Task&amp;I, so ${held===1?'it is':'they are'} kept as ${held===1?'it is':'they are'}.</p><div class="tool-actions"><button id="quarantine-export">Download ${held===1?'it':'them'}</button></div>`:'';
  const gone=deletedHere()?'<div class="recovery-gone"><span role="status">Copy deleted.</span><button id="recovery-undelete">Undo</button></div>':'';
  if(!copy)return gone+heldPart;
  const as=comparedWith(copy),pair=typeof as==='string'?null:as,missing=!!pair&&anythingMissing(pair.b),whole=!!pair&&!missing&&!pair.b.skipped.length&&!anythingMissing(pair.other)&&!pair.other.skipped.length,lines=missing?bringBackPreview(pair.b):[],shown=lines.slice(0,20);
  return `${gone}<p id="recovery-says">${esc(typeof as==='string'?as:savedCopyText(savedAt(copy),as&&as.b,as&&as.other))}</p>${missing?'<div class="tool-actions"><button id="recovery-bring-back" class="primary">Bring back what’s missing</button></div>':whole?'<p>It may still hold older wording of a title or a note.</p><div class="tool-actions"><button id="recovery-delete">Delete this copy</button></div>':''}
  <details id="recovery-more"${document.querySelector<HTMLDetailsElement>('#recovery-more')?.open?' open':''}><summary>More</summary>${lines.length?`<p>What comes back. Nothing you have now changes.</p><ul>${shown.map(l=>`<li>${esc(l)}</li>`).join('')}${lines.length>shown.length?`<li>and ${lines.length-shown.length} more</li>`:''}</ul>`:''}
  ${copies.length>1?`<label>Saved copy<select id="recovery-id">${[...copies].reverse().map(r=>option(r.id,savedAt(r),r.id===copy.id)).join('')}</select></label>`:''}<p>Both versions from that moment are kept on this device only, and a backup leaves them out. Download any you want to keep elsewhere.${copy.kind==='timer-replacement'&&copy.device.timer?' A timer was running: this device’s version counts it up to when the copy was saved.':''}</p>
  <div class="tool-actions"><button id="recovery-local">Download this device’s version</button><button id="recovery-remote">Download the other version</button><button id="recovery-time">Download this device’s time log</button><button id="recovery-all">Download ${copies.length===1?'both together':'every copy'}</button></div>${heldPart}</details>`;
}
export function recoveryPanel(): string {
  const copies=local.recoveries?.length??0,held=local.quarantined?.length??0;if(!copies&&!held&&!deletedHere())return '';
  const open=document.querySelector<HTMLDetailsElement>('.recovery-panel')?.open;
  return `<details class="recovery-panel"${open?' open':''}><summary>Saved conflict copies (${copies||held})</summary><div id="recovery-body">${open?copiesBody():''}</div></details>`;
}
function drawCopies():void{const body=document.getElementById('recovery-body');if(body){body.innerHTML=copiesBody();bindCopies();}}
// Bound without sync too: two tabs alone can save a copy.
export function bindCopies():void{
  const panel=document.querySelector<HTMLDetailsElement>('.recovery-panel');if(!panel)return;
  panel.ontoggle=()=>{if(panel.open&&!document.getElementById('recovery-body')?.childElementCount)drawCopies();};
  on('recovery-id','change',e=>{chosenCopy=(e.target as HTMLSelectElement).value;drawCopies();document.getElementById('recovery-id')?.focus();});
  for (const side of ['local','remote'] as const) on(`recovery-${side}`,'click', async () => {
    const copy = shownCopy()!;
    const blob = await backup(side==='local' ? capturedDeviceWorkspace(copy,core) : copy.remote.workspace); download(blob, backupName(blob,`taskandeye-${side}-${copy.id}`));
  });
  on('recovery-time','click',()=>{const copy=shownCopy()!;download(timeCsv(capturedDeviceWorkspace(copy,core)),`taskandeye-time-${copy.id}.csv`);});
  on('recovery-all','click', async () => { const blob = await backupRecoveryArchive(local.recoveries!); download(blob,backupName(blob,'taskandeye-conflict-copies')); });
  on('quarantine-export','click', async () => { const blob = await encodeBackup({format:'taskandeye-held-records',version:1,records:local.quarantined}); download(blob,backupName(blob,'taskandeye-held-records')); });
  // Adds to the workspace what the shown copy (this device's copy as it was then) has and the workspace lacks; nothing here
  // changes or goes. One save, which syncs as any edit, with Undo.
  on('recovery-bring-back','click',async()=>{
    const copy=shownCopy()!,done:{b?:BroughtBack}={};
    await commit(current=>{const b=done.b=missingFrom(current.workspace,copy);return anythingMissing(b)?{...current,workspace:b.workspace,dirty:true}:null;},true);
    // The notice and its Undo are on the page, under the sheet: the sheet goes, as it does after a restore.
    deleted=null;document.querySelector<HTMLDialogElement>('dialog#workspace-tools')?.close();render();
    const b=done.b!;if(!anythingMissing(b)){message(broughtBackText(b));return;}
    const actions=document.createElement('div'),undo=document.createElement('button');actions.className='next-prompt-actions';undo.type='button';undo.textContent='Undo';actions.append(undo);
    undo.onclick=()=>{message('');void commit(current=>{const back=takeBack(current.workspace,b);if(!back)throw new Error('Some of what came back has changed since, so it stays.');return {...current,workspace:back,dirty:true};},true).then(()=>{render();message('Taken out again.');}).catch(error);};
    message(broughtBackText(b),{actions,ms:15000});
  });
  on('recovery-delete','click',async()=>{
    const copy=shownCopy()!;
    await commit(current=>{const {recoveries=[],...rest}=current,left=recoveries.filter(r=>r.id!==copy.id);return {...rest,...left.length?{recoveries:left}:{}};},true);
    deleted=copy;render();document.getElementById('recovery-undelete')?.focus();
  });
  on('recovery-undelete','click',async()=>{
    const copy=deletedHere();if(!copy)return;
    await commit(current=>({...current,recoveries:[...(current.recoveries??[]).filter(r=>r.id!==copy.id),copy]}),true);
    deleted=null;chosenCopy=copy.id;render();document.getElementById('recovery-delete')?.focus();
  });
}
export function bindSync():void {
  const tokenField=document.getElementById('sync-token') as HTMLInputElement|null;if(tokenField)tokenField.value=syncToken;
  on('sync-token','input', e => { syncToken = (e.target as HTMLInputElement).value; });
  on('more-differences','click', () => { differencePage++; render(); });
  on('close-preview','click', () => { conflictHeld=!!globalThis.TASKANDEYE_HOSTED; if(conflictHeld&&preview)saveConflictHold(conflictHoldKey(preview)); preview = null; asked = null; render(); });
  for (const side of ['local','remote'] as const) on(`preview-${side}`,'click', async () => {
    if (!preview) return;
    const w = side==='local' ? preview.device.workspace : preview.remote.workspace;
    const blob = await backup(w); download(blob, backupName(blob,`taskandeye-${side}-comparison`));
  });
  bindCopies();
  // Opens the panel at this copy, from its own Timer history row or the comparison.
  const openCopies=(id:string):void=>{const panel=document.querySelector<HTMLDetailsElement>('.recovery-panel');if(!panel||!local.recoveries?.some(r=>r.id===id)){message('That saved copy has been deleted.');return;}chosenCopy=id;panel.open=true;drawCopies();panel.scrollIntoView({block:'center'});(document.getElementById('recovery-bring-back')??panel.querySelector<HTMLElement>('summary'))?.focus();};
  document.querySelectorAll<HTMLButtonElement>('[data-timer-recovery]').forEach(button=>button.onclick=()=>openCopies(button.dataset.timerRecovery!));
  on('open-saved-copies','click',()=>{
    const sheet=document.getElementById('workspace-tools') as HTMLDialogElement|null,copy=newestCopy(local.recoveries??[]);
    if(sheet&&!sheet.open)sheet.showModal();if(copy)openCopies(copy.id);
  });
  on('inspect-sync','click', inspectSync);
  const timerPreview=preview;
  for(const kind of ['observe','takeover']as const)on(kind==='observe'?'observe-service-timer':'takeover-service-timer','click',async()=>{
    if(busy||!timerPreview)return;const inspected=timerPreview,credential=comparisonCredential(inspected);if(kind==='takeover'&&!confirm('Use the service data and transfer its timer here? Both current copies are saved; press Sync to request the shared update.'))return;busy=true;
    try{const checked=await sync({...inspected.device,outgoing:null,dirty:false,syncBound:!inspected.load,syncVersion:inspected.load?0:inspected.device.syncVersion,syncScope:comparisonScope(inspected)},credential,requestFor(comparisonScope(inspected)));await commit(current=>kind==='takeover'?takeOverServiceTimer(current,inspected,checked,core,browserDeviceId):resolveConflict(current,inspected,checked,'remote-observe'),true,{replaceWorkspace:true});preview=null;resetSelection();render();message(kind==='takeover'?globalThis.TASKANDEYE_HOSTED?'Both copies saved. Timer transfer is staged.':'Both copies saved. Timer transfer is staged; press Sync to propose it.':'Both copies saved. Service timer preserved; no new run was started.');}finally{busy=false;}
  });
  document.querySelectorAll<HTMLButtonElement>('[data-timer-correction]').forEach(button=>button.onclick=()=>{
    if(!button.isConnected||button.disabled||busy||!timerPreview)return;const inspected=timerPreview,runId=button.dataset.timerCorrection!,credential=comparisonCredential(inspected);if(!confirm('Keep service data and propose this device’s end for this timer? The original interval and both copies stay in history.'))return;button.disabled=true;busy=true;
    void(async()=>{try{const checked=await sync({...inspected.device,outgoing:null,dirty:false,syncBound:!inspected.load,syncVersion:inspected.load?0:inspected.device.syncVersion,syncScope:comparisonScope(inspected)},credential,requestFor(comparisonScope(inspected)));await commit(current=>reconcileTimerEnd(current,inspected,checked,core,runId),true,{replaceWorkspace:true});preview=null;resetSelection();render();message(globalThis.TASKANDEYE_HOSTED?'Both copies saved. One timer end correction is staged.':'Both copies saved. One timer end correction is staged; press Sync to propose it.');}finally{busy=false;if(button.isConnected)button.disabled=false;}})().catch(error);
  });
  on('combine-both','click',async()=>{
    if(busy||!preview)return;const inspected=preview,credential=comparisonCredential(inspected);busy=true;
    try{
      const checked=await sync({...inspected.device,outgoing:null,dirty:false,syncBound:!inspected.load,syncVersion:inspected.load?0:inspected.device.syncVersion,syncScope:comparisonScope(inspected)},credential,requestFor(comparisonScope(inspected)));
      await commit(current=>noteCreated(current,combineAdded(current,inspected,checked),noteFor(comparisonScope(inspected))),true,{replaceWorkspace:true});
      preview=null;asked=null;resetSelection();render();message('Kept both. Both copies are in Backups › Saved conflict copies too.');
    }catch(e){error(e);}finally{busy=false;}
  });
  for (const choice of ['local','remote'] as const) on(choice==='local'?'keep-local':'use-remote','click', async () => {
    if (busy || !preview) return;
    const inspected = preview;
    const press=pressed(inspected,choice,asked,Date.now());
    if (press==='ignore') return;
    if (press==='ask') { asked={choice,at:Date.now()}; render(); return; }
    const back=broughtBack(inspected,choice);
    const credential=comparisonCredential(inspected);
    busy = true;
    try {
      const checked = await sync({...inspected.device,outgoing:null,dirty:false,syncBound:!inspected.load,syncVersion:inspected.load?0:inspected.device.syncVersion,syncScope:comparisonScope(inspected)},credential,requestFor(comparisonScope(inspected)));
      const decision=choice==='remote' && inspected.remote.workspace.timer ? 'remote-without-timer' : choice;
      await commit(current => noteCreated(current,resolveConflict(current,inspected,checked,decision),noteFor(comparisonScope(inspected))),true,{replaceWorkspace:choice==='remote'});
      preview=null; asked=null; resetSelection(); render(); message((back?back+' ':'')+(globalThis.TASKANDEYE_HOSTED?choice==='local'?'Kept this device. Both copies are in Backups › Saved conflict copies.':'Using the other device. Both copies are in Backups › Saved conflict copies.':choice==='local'?'Both copies saved. Your version is staged for the next explicit Sync.':inspected.remote.workspace.timer?.run?'Both copies saved. Service timer preserved; no new run was started.':inspected.remote.workspace.timer?'Both copies saved. Service data is shown without a running timer; press Sync to send this choice.':'Both copies saved. The service version is now shown.'));
    } finally { busy = false; }
  });
}
export function runSync(...sync:Parameters<typeof syncOnce>):Promise<void> {
    return oneTabAtATime('taskandeye-sync',()=>syncOnce(...sync),undefined).catch(async e=>{if(!needsNewerBuild(e))throw e;await newerWorkspace(e);if(globalThis.TASKANDEYE_HOSTED)throw new UpdateNeeded();});
}
// A save refused because another tab saved first is made again on that tab's record (state.ts commit), so the operation a
// refused try made is forgotten and only the one the save kept is noted.
async function commitNoting(scope:string|undefined,transform:(current:Local)=>Local|null,publishAfterSave:boolean,options:Parameters<typeof commit>[2]={}):Promise<Local>{
  const made:string[]=[];
  const saved=await commit(current=>{const next=transform(current);return next&&noteCreated(current,next,id=>made.push(id));},publishAfterSave,options);
  const kept=saved.outgoing?.operationId;for(const id of made)if(id!==kept)answered.delete(id);
  if(kept&&made.includes(kept))noteFor(scope)?.(kept);
  return saved;
}
async function syncOnce(mode:string,token:string,scope?:string,quiet=false,ask=true,keep=false):Promise<void> {
    if (busy||isReplaced()) return;
    if(!scope&&!token)throw new Error('Enter the local fixture token.');
    if(local.outgoing&&local.syncScope!==scope)throw new Error('The saved operation belongs to another sync account. Resolve it there before switching.');
    if(mode!=='pull'&&local.syncBound&&local.syncScope!==scope)throw new Error('This device is bound to another sync service. Export local work, then explicitly load the intended service workspace.');
    if (mode === 'pull' && local.outgoing) throw new Error('A saved operation needs a receipt. Retry sync before loading another workspace.');
    if (mode === 'pull' && ask && !confirm(scope?'Load the selected account workspace? Export this device’s local workspace first.':'Load the fixture workspace? Export this device’s local workspace first.')) return;
    busy = true;
    const waited=local.dirty||!!local.outgoing,news=hostedLink&&scope===hostedLink.scope?hostedLink.news:undefined;
    if(!quiet)message(mode==='pull' ? scope?'Loading account workspace…':'Loading fixture workspace…' : 'Syncing this device…');
    let binding:Awaited<ReturnType<typeof prepareTaskDraftBinding>>|null=null;
    try {
      await retrySave(); if (saveFailure||taskEditStorageFailed()) throw new Error('This browser could not store your latest change, so nothing was sent. It is still on screen here: keep this tab open, and Download unsaved text in Backups keeps a copy.'); if (await adoptNewerSave()) backgroundRender();
      if(mode!=='pull'&&news&&local.syncBound&&local.syncScope===scope&&!local.outgoing){
        // Another tab has sent what waited here meanwhile.
        if(waited&&!local.dirty&&!imagesFailed&&news()===false)return;
        // Another device's copy is known to be there: a send on the one before it would go up whole only to be refused.
        if(local.dirty&&local.syncVersion>0&&news()===true&&await mergeOntoService(token,scope,undefined,true)){preview=null;conflictHeld=false;saveConflictHold(null);if(quiet)backgroundRender();else render();return;}
      }
      if(quiet)await whenQuiet();
      if(mode!=='pull'&&scope&&!local.syncScope)binding=await prepareTaskDraftBinding(scope);
      // Explicit pull is an accepted replacement, but never drops an uncertain PUT.
      const sent = mode === 'pull' ? { ...structuredClone(local), dirty: false, syncBound: false, syncVersion: 0, syncScope:scope } : await commitNoting(scope,current=>{if(binding&&JSON.stringify([current.syncScope??null,current.workspace.id])!==binding.change.source!.scope)throw new Error('The account or workspace changed. Review the draft records again.');return prepareSync({...current,...(scope?{syncScope:scope}:{})});},!!binding,binding?{view:binding.view,taskEdit:binding.change}:{});
      if(binding){binding.finish(true);binding=null;if(!quiet)message('Syncing this device…');}
      // Image bytes go first so another device can show what this upload references; a failure retries next sync.
      if(mode!=='pull')imagesFailed=await uploadImages(sent.workspace,scope,token).then(()=>{imagesFull=undefined;return false;},e=>{imagesFull=fullMessage(e);return imagesFull===undefined;});
      if(quiet)await whenQuiet();
      const result = await sync(sent, token, requestFor(scope)).catch(async e=>{if(e instanceof WrongWorkspace){await commit(current=>discardRejected(current,sent));render();}throw e;});
      if(result.apart!==undefined){await mergeOntoService(token,scope,result);if(quiet)backgroundRender();else render();return;}
      const adoptingWorkspace=!sent.outgoing&&result.workspace!==null;
      // What was sent is on screen already, as each change to a task or a message draws itself: only that a message on the open task has now been
      // sent shows afresh, and what is set for the whole workspace, such as a person's picture, which a sheet may have saved over the page.
      const was=local.base?.workspace as Record<string,unknown>|undefined,now=sent.outgoing?.workspace as Record<string,unknown>|undefined,setAll=!!now&&!!was&&[...new Set([...Object.keys(was),...Object.keys(now)])].some(k=>!DRAWN.has(k)&&!equalRecord(was[k],now[k]));
      const held=new Set((local.base?.workspace.messages??[]).map(m=>m.id)),showsMore=setAll||!sent.outgoing||!sent.syncBound||conflictHeld||!!preview||(sent.outgoing.workspace.messages??[]).some(m=>m.taskId===selected&&!held.has(m.id));
      // A newer copy of the workspace this device already syncs (another device's change) keeps the view: drafts,
      // search, the open conversation, and so the caret and scroll. Loading or first binding a workspace replaces it.
      const newerCopy=adoptingWorkspace&&mode!=='pull'&&sent.syncBound&&sent.syncScope===scope&&result.workspace!.id===sent.workspace.id;
      // A receipt that cannot be saved leaves the send pending though it landed: its outcome is no longer certain.
      // Another tab's ordinary save landing while this one adopted another device's copy refuses the adoption (it replaces the
      // record): this round is let go quietly and this tab carries on from that save; the next round brings the copy again,
      // with that change. Nothing was sent, so nothing is uncertain.
      if(quiet)await whenQuiet();
      const settled=await commit(current=>{const next=settleSync(current,sent,result,!!globalThis.TASKANDEYE_HOSTED);return keep&&adoptingWorkspace?{...next,workspace:addCopies(next.workspace,withoutSample(current)),dirty:true}:next;},adoptingWorkspace,{replaceWorkspace:adoptingWorkspace,keepView:newerCopy}).then(()=>true,async e=>{if(sent.outgoing)answered.delete(sent.outgoing.operationId);if(newerCopy&&e instanceof SaveConflict&&e.record==='active'){await adoptNewerSave();return false;}throw e;});
      if(!settled){backgroundRender();return;}
      conflictHeld=false;if(globalThis.TASKANDEYE_HOSTED)saveConflictHold(null);
      if(adoptingWorkspace&&sent.workspace.id!==local.workspace.id)resetSelection(); if(!quiet)render();else if(showsMore)backgroundRender(); if(!quiet)message(local.dirty ? 'Operation acknowledged. Newer local edits are saved; press Sync again to send them.' : scope?'Account sync completed.':'Local fixture sync completed.');
    } catch(e) {
      if(e instanceof Conflict&&globalThis.TASKANDEYE_HOSTED&&await mergeOntoService(token,scope)){preview=null;conflictHeld=false;saveConflictHold(null);if(quiet)backgroundRender();else render();return;}
      if(e instanceof TimerCollision && e.result.workspace){preview={device:structuredClone(local),remote:{version:e.result.version,workspace:e.result.workspace},...(mode==='pull'?{load:true as const}:{}),targetSyncScope:scope??null};differencePage=1;asked=null;render();message(e.message);}else throw e;
    } finally { binding?.finish(false);busy = false; }
}
async function mergeOntoService(token:string,scope?:string,read?:SyncResult,unsent=false):Promise<boolean>{
  const remote=read??await sync({...local,outgoing:null,dirty:false,syncBound:true},token,requestFor(scope));
  // Joining a workspace another device began: what is half typed is kept under this one's id, so it is finished first.
  const joins=!!remote.workspace&&remote.workspace.id!==local.workspace.id;
  if(joins&&hostedLink?.typedIn&&!await hostedLink.typedIn())throw new EditsArrived();
  // The task open here comes along under its own id, so the view, the caret and what is typed next stay with it.
  const keepView=joins&&ownToJoin(local.workspace,remote.workspace!).tasks.some(t=>t.id===selected);
  const {apart}=remote,shared=apart?await hostedLink?.restored?.(apart):null,restored=shared?{version:apart!,workspace:validate(shared)}:null;
  const kept=apart===undefined?await keptBase(scope):null;
  let merged=false,settled:Settled[]=[],fell:string[]=[],refused:string[]=[];
  await commitNoting(scope,current=>{settled=[];fell=[];refused=[];const own=ownBase(current)||!kept||kept.version!==current.syncVersion||kept.workspace.id!==current.workspace.id?current:{...current,base:kept};const next=apart===undefined?mergeStale(own,remote,answered,agentJournal()?.actions,settled,Date.now(),undefined,fell,refused):mergeRestored(current,remote,restored,agentJournal()?.actions,settled,Date.now(),fell,refused);merged=next!==null;return next&&unsent?{...next,outgoing:null}:next;},true,joins?{replaceWorkspace:true,keepView}:{});
  if(joins&&!local.workspace.tasks.some(t=>t.id===selected))resetSelection();
  if(merged&&(settled.length||fell.length))logProblem(`${apart===undefined?'Changed on two devices':'The service went back to a backup'}: merged${settled.length?`, ${settled.length} ${settled.length===1?'change both made':'changes both made'} settled by the later or filled-in value`:''}. Both copies are in Saved conflict copies.`,fell.join('; ')||'merged on the copy both devices last held');
  if(merged&&(refused.length||fell.length&&apart===undefined))noteProblem(refused.length?brokenRule(refused[0]!,FELL[fell[0]!]):FELL[fell[0]!]??'other',local.workspace);
  return merged;
}
const FELL:Record<string,string>={'merged on this device’s last synced copy':'merged_on_own_copy','merged everything both devices hold':'merged_whole_copies','kept the other device’s copy with what this device added':'merged_additions_only'};
const ownBase=(l:Local):boolean=>l.base?.version===l.syncVersion&&l.base.workspace.id===l.workspace.id;
async function keptBase(scope?:string):Promise<{version:number;workspace:Workspace}|null>{
  const read=hostedLink&&scope===hostedLink.scope?hostedLink.base:undefined,version=local.syncVersion;
  if(!read||ownBase(local)||version<1)return null;
  try{const w=await read(version);return w?{version,workspace:validate(w)}:null;}catch{return null;}
}
export async function imageBytes(sha256:string):Promise<ImageBytes|null>{const scope=local.syncBound?local.syncScope:undefined;return await readImage(sha256)??(scope?await fetchImage(sha256,scope):null);}
// `shown`: the workspace the person was asked about. One changed since, by another tab, is not replaced unseen.
export async function replace(w: Workspace, restoring = false, shown = local.workspace): Promise<void> {
  const changed = new Error('Another tab changed this workspace just now, so nothing was replaced. Look again, then try once more.');
  await commit(current => {
    if (!equalRecord(current.workspace, shown)) throw changed;
    if (busy || current.outgoing) throw new Error('Retry the saved sync operation before replacing this workspace. Export a backup to keep your local work.');
    if(current.workspace.timer) throw new Error('Stop your running timer before replacing this workspace. Its recorded time can then be exported.');
    return { workspace:w, dirty:true, syncVersion:0, syncBound:false, generation:current.generation, recoveries:current.recoveries, quarantined:current.quarantined };
  },true,{replaceWorkspace:true,restoring}).catch(e => { render(); throw e instanceof SaveConflict ? changed : e; });
  preview = null; setCompletionIntent(null); resetSearchView(); resetSelection(); render();
}
