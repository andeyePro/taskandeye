import{nativeBatchUnsaved}from'./native-batch';
import{batchReplyBuffers,batchWriteRecoveries}from'./batch-reply';
import{captureDraftBuffers,hasTaskEditDrafts,taskEditBuffers,taskEditExport}from'./task-editor';
import{manualPlanningDrafts}from'./manual-planning';
import{download,downloadAll,downloadJson,error,message,on,plainError}from'./dom';
import{nativeAmendmentBuffers,nativeCaptureBuffers,nativeDraftBuffers,nativeMessageBuffers,nativeMigrationPanel,orphanBuffers,rawTaskBuffers}from'./native';
import{commit,draftBuffers,local,render,requireWorkspaceView,resetSelection,saveFailure,saveQueue,selected,selectTask,task,workspaceView}from'./state';
import{imageBytes,replace,runSync}from'./sync-account';
import{basicDateDrafts,estimateDrafts,metadataDrafts,nativeLinksPanel,relationDrafts}from'./task-panel';
import type{DependencyReport}from'../native-dependencies';
import{manualDrafts}from'./timer';
import{type BackupDirectory,FolderBackupSession}from'../folder-backup';
import{backupFiles,readBackupFiles}from'./encrypted-backup';
import{showDifferences}from'./backup-differences';
import{fullExport,incrementalBackup,restoreBackupChain}from'../incremental';
import{type Workspace,workspace}from'../model';
import{OPML_MAX_BYTES,importOpml,parseOpml}from'../opml';
import{offerUndo}from'./bulk-select';
import{openMoveIn}from'./move-in';
import{inNativeMode}from'./native-owner';
import{escapeHtml as esc}from'../plain-links';
import{backupName,backupStamp,mergeRecoveryArchive,restoreRecoveryArchive}from'../storage';
import{keepSafeLine,retention}from'./keep-data';
import{timeCsv}from'../timer-recovery';
import{imagesHere}from'../image-store';
import{referencedImages}from'../message-images';
import{iso}from'../ui';
import{type Differing,type ImportMerge,emptied,mergeImport}from'../workspace-import';
import{diaryUnder,entriesText}from'../diary';
import{onlySample}from'../sample';
import'./workspace-tools.css';
import{type HeldInput,holdsUnsavedInput}from'../unsaved-input';
type WorkspaceNameDraft={workspaceId:string;name:string;savedName:string;sequence:number;failed:boolean};
const workspaceNameDrafts=new Map<string,WorkspaceNameDraft>();let savingWorkspaceName=false;
function workspaceNameDraft():WorkspaceNameDraft {
  const key=JSON.stringify([workspaceView,local.workspace.id]);let draft=workspaceNameDrafts.get(key);
  if(!draft){draft={workspaceId:local.workspace.id,name:local.workspace.name,savedName:local.workspace.name,sequence:0,failed:false};workspaceNameDrafts.set(key,draft);}
  // Nothing typed here, it shows a name another tab or device saved since.
  else if(draft.name===draft.savedName)draft.name=draft.savedName=local.workspace.name;
  return draft;
}
function workspaceNameStatus():string {
  const d=workspaceNameDraft();return d.failed?'Name could not save. Keep this page open. Download unsaved text before reloading.':'';
}
// The beta saves the name when the field loses focus, so it has no Save button and says nothing until a save fails.
function workspaceNamePanel():string {const d=workspaceNameDraft();return `<form id="workspace-name-form" data-setting="workspace/name"><label>Workspace name<input id="workspace-name" type="text" value="${esc(d.name)}"></label><p id="workspace-name-status" role="status">${esc(workspaceNameStatus())}</p></form>`;}
function refreshWorkspaceName():void {
  const status=document.getElementById('workspace-name-status');if(status)status.textContent=workspaceNameStatus();
  const display=document.getElementById('workspace-name-display');if(display)display.textContent=local.workspace.name;
  const button=document.querySelector<HTMLButtonElement>('#workspace-name-form button');if(button)button.disabled=savingWorkspaceName;
}
async function saveWorkspaceName(draft:WorkspaceNameDraft,view:string,wid:string):Promise<void> {
  if(savingWorkspaceName)return;
  const name=draft.name,sequence=draft.sequence;savingWorkspaceName=true;refreshWorkspaceName();let changedName=false,renamed='';
  try{
    // A name another tab or device saved since this field showed the name is not typed over: this one stays in the field.
    await commit(current=>{changedName=false;renamed='';if(current.workspace.id!==wid)throw new Error('The workspace changed. Your name was not saved.');if(current.workspace.name===name)return null;if(current.workspace.name!==draft.savedName){renamed=current.workspace.name;return null;}current.workspace.name=name;changedName=true;return {...current,dirty:true};},true,{view});
    draft.savedName=renamed||name;if(draft.sequence===sequence)draft.failed=false;
    if(view===workspaceView&&wid===local.workspace.id)message(renamed?`Another tab or device named this workspace “${renamed}”. Yours, “${name}”, is still in the field: save it again to use it.`:changedName?'Workspace name saved on this device.':'Workspace name is unchanged.');
  }catch(e){if(draft.sequence===sequence)draft.failed=true;throw e;}
  finally{savingWorkspaceName=false;refreshWorkspaceName();}
}
const icon=(paths:string)=>`<svg class="sheet-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">${paths}</svg>`;
let advancedOpen=false;
type BackupRow={markup:()=>string;bind:()=>void;open:()=>void};
let hostedBackups:BackupRow|null=null;
export const setHostedBackups=(row:BackupRow)=>{hostedBackups=row;};
// The one place backups are scheduled, for Settings, the guide and Keep your tasks safe: the sheet that sets them up, or changes them.
export function openBackupSchedule():void{if(hostedBackups)hostedBackups.open();else openBackups();}
// Beta: when this device last backed this workspace up, by Download or an automatic backup, kept in localStorage.
const lastBackupKey=()=>`taskandeye.beta.last-backup.v1.${local.workspace.id}`;
export function lastBackup():number|null {try{const at=Number(localStorage.getItem(lastBackupKey()));return Number.isSafeInteger(at)&&at>0?at:null;}catch{return null;}}
// Whether that one went to the browser's downloads, where nothing says if it was kept.
const sentKey=()=>lastBackupKey()+'.sent';
export const lastBackupText=():string=>{const at=lastBackup();return at===null?'':`${localStorage.getItem(sentKey())===String(at)?'Last sent to your downloads':'Last backup'}: ${new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}`;};
export function noteBackup(at:number,sent:boolean):void {
  if(at<=(lastBackup()??0))return;
  try{localStorage.setItem(lastBackupKey(),String(at));if(sent)localStorage.setItem(sentKey(),String(at));}catch{ /* Shown again once a backup is recorded. */ }
  showLastBackup();
}
// The person says the one at `at` was not kept: the one before it counts again.
export function forgetBackup(at:number,before:number|null):void {
  if(lastBackup()!==at)return;
  try{if(before===null)localStorage.removeItem(lastBackupKey());else localStorage.setItem(lastBackupKey(),String(before));}catch{ /* As above. */ }
  showLastBackup();
}
function showLastBackup():void {
  const line=document.getElementById('last-backup');if(line){line.textContent=lastBackupText();line.hidden=!line.textContent;}
}
// A browser never says whether a download was kept, so this says only what was done.
export const sentText=(files:number,missing:number):string=>`Sent to your downloads${files>1?`: ${files} files. Keep them together: Restore needs them all`:''}.${missing?` ${counted(missing,'picture')} could not be included: ${missing===1?'it is':'they are'} not on this device.`:''}`;
// Why the last file chosen could not be restored, beside the button: a notice behind this sheet is one short line.
let restoreProblem='';
function sayRestoreProblem(text:string):void{restoreProblem=text;const line=document.getElementById('restore-problem');if(line){line.textContent=text;line.hidden=!text;}}
export function workspaceBackupsContent(dependencies?:DependencyReport):string {
  // Download unsaved text appears only while a save has failed or this page holds text not yet stored.
  const unsaved=!!saveFailure||holdsUnsavedInput(heldInput());
  return `<section class="backup-group backup-main" aria-label="Back up and restore" data-setting="backups/download-restore"><div class="tool-actions"><button id="export" aria-label="Download backup" title="Download backup">${icon('<path d="M10 3v9.5M6 9l4 4 4-4M3.5 16.5h13"/>')}Download</button><label class="file-button" title="${'Add a backup’s tasks, messages and time to this workspace'}: choose its file and any images files with it">${icon('<path d="M10 13.5V4M6 7.5l4-4 4 4M3.5 16.5h13"/>')}Restore<input id="restore" type="file" multiple accept="${backupFiles}" aria-label="Restore backup"></label>${unsaved?'<button id="export-unsaved-text" title="Some text is not saved yet. Download it before reloading; it is a separate file.">Download unsaved text</button>':''}</div><p id="restore-problem" class="backup-problem" role="alert"${restoreProblem?'':' hidden'}>${esc(restoreProblem)}</p><p id="last-backup" class="backup-last"${lastBackupText()?'':' hidden'}>${esc(lastBackupText())}</p>${keepSafeLine()}</section>${hostedBackups?.markup()??''}
  <details id="advanced-backups" class="backup-advanced"${advancedOpen?' open':''}><summary>${icon('<path d="M12.5 3.2a4 4 0 0 0-4.6 5.3L3 13.4a1.6 1.6 0 0 0 2.3 2.3l4.9-4.9a4 4 0 0 0 5.3-4.6l-2.4 2.4-2.1-.6-.6-2.1Z"/>')}More options</summary>${workspaceNamePanel()}
  <section class="backup-group" aria-labelledby="start-heading" data-setting="workspace/start-again"><h3 id="start-heading">Start again</h3><div class="tool-actions">${local.syncBound?'<button id="delete-everywhere" data-tone="danger" title="Delete every task, message and time entry here and on all your devices">Delete on all devices</button>':'<button data-workspace="empty" data-tone="danger">Empty</button>'+('<button data-workspace="steps" data-tone="danger">First steps</button>')}</div></section>
  <section class="backup-group" aria-label="Time records"><div class="tool-actions"><button id="export-time" class="tool-icon" aria-label="Download time log" title="Download time log">${icon('<path d="M16.5 9.5A6.5 6.5 0 1 0 9.5 16.5"/><path d="M10 6v4l2.5 1.5M15.5 12v5.5M13 15l2.5 2.5L18 15"/>')}</button></div></section>
  <section class="backup-group" aria-label="Import"><div class="tool-actions"><label class="file-button" title="Import an outline from OmniOutliner or another outliner (OPML)">${icon('<path d="M4 5h12M7 10h9M7 15h9M4.5 9v6"/>')}Import outline<input id="import-opml" type="file" accept=".opml,.xml,text/x-opml,application/xml,text/xml" aria-label="Import outline (OPML)"></label><button id="open-move-in" title="Todoist, Things or Reminders">${icon('<path d="M9 3.5h7.5v13H9M3 10h9M8.5 6.5 12 10l-3.5 3.5"/>')}From another app</button></div>${globalThis.TASKANDEYE_HOSTED?'':nativeMigrationPanel()}</section>${globalThis.TASKANDEYE_HOSTED?'':nativeLinksPanel(local.workspace,undefined,dependencies)}</details>`;
}
// Beta: the Backups sheet, from Settings; more: with More options open, focusing the element with this id.
export function openBackups(more?:string):void {
  const sheet=document.getElementById('workspace-tools') as HTMLDialogElement|null,backups=document.getElementById('workspace-backups') as HTMLDetailsElement|null;if(!sheet||!backups||sheet.open)return;
  sayRestoreProblem('');backups.open=true;if(more){advancedOpen=true;document.querySelector<HTMLDetailsElement>('#advanced-backups')?.setAttribute('open','');}
  sheet.showModal();const target=more&&document.getElementById(more);document.getElementById('workspace-tools-title')?.focus();if(target){target.focus();target.scrollIntoView({block:'nearest'});}
}
function refreshRetention():void {
  const status=document.getElementById('retention-status');if(status)status.textContent=retention.text;
  const check=document.getElementById('retention-check') as HTMLButtonElement|null;if(check)check.disabled=retention.busy||!retention.canCheck;
  const request=document.getElementById('retention-request') as HTMLButtonElement|null;if(request)request.disabled=retention.busy||!retention.canRequest||retention.state==='persistent';
}
export function checkRetention(request=false):void {
  const operation=retention.run(request);refreshRetention();void operation.then(refreshRetention);
}
type FolderPicker=()=>Promise<BackupDirectory>;
const folderPicker=():FolderPicker|undefined=>{
  const picker=(window as unknown as {showDirectoryPicker?:(options:{mode:'readwrite'})=>Promise<BackupDirectory>}).showDirectoryPicker;
  return window.isSecureContext&&picker?()=>picker.call(window,{mode:'readwrite'}):undefined;
};
export let folderBackup:FolderBackupSession|null=null,folderView='',folderWorking=false,folderConnecting=false;
function currentFolder():FolderBackupSession|null {
  if(folderBackup&&folderView!==workspaceView)folderBackup.stop('Workspace replaced. Reconnect a folder to back up this workspace.');
  return folderBackup;
}
function folderStatus():string {
  const session=currentFolder();
  if(folderConnecting)return 'Choose a folder. Reconnecting starts a new independent full chain.';
  if(!session)return folderPicker()?'No backup folder connected for this page.':'Folder selection is unavailable in this browser. Use the backup downloads above.';
  const last=session.lastWrittenAt===null?'No file confirmed yet.':`Last file closed ${iso(session.lastWrittenAt)}. Chain folder: ${session.chainName}. ${session.files} files.`;
  return `${session.active?(folderWorking?'Writing a captured workspace snapshot…':'Daily checks enabled for this open page.'):session.reason} ${last}`;
}
function refreshFolderStatus():void {
  const status=document.getElementById('folder-backup-status');if(status)status.textContent=folderStatus();
  for(const [id,disabled]of [['folder-connect',!folderPicker()||folderConnecting||folderWorking],['folder-now',!folderBackup?.active||folderConnecting||folderWorking],['folder-stop',!folderBackup?.active]] as const){const b=document.getElementById(id) as HTMLButtonElement|null;if(b)b.disabled=disabled;}
}
export async function checkFolder(force=false):Promise<void> {
  if(!local||folderConnecting||folderWorking||(!force&&document.visibilityState!=='visible'))return;
  const session=currentFolder(),view=folderView;if(!session?.active)return;
  folderWorking=true;refreshFolderStatus();
  try{await saveQueue;if(session!==folderBackup||view!==workspaceView){session.stop('Workspace replaced. Reconnect a backup folder.');return;}
    const result=await session.capture(structuredClone(local.workspace),Date.now(),force);
    if(force&&view===workspaceView&&session.active)message(result==='written'?'Folder backup written. Keep the complete chain folder.':result==='unchanged'?'No changes since this folder backup.':'Folder backup check finished.');
  }catch(e){if(force)throw e;}finally{folderWorking=false;refreshFolderStatus();}
}
async function connectFolder():Promise<void> {
  if(folderConnecting||folderWorking)return;const picker=folderPicker();if(!picker)return;
  const view=workspaceView;folderConnecting=true;refreshFolderStatus();
  try{
    // Open the picker in the click's activation, before awaiting any saves.
    const directory=await picker();await saveQueue;requireWorkspaceView(view);
    folderBackup?.stop();folderBackup=new FolderBackupSession(directory,local.workspace.id,imageBytes);folderView=view;
  }catch(e){if(e instanceof DOMException&&e.name==='AbortError')return;throw e;}
  finally{folderConnecting=false;refreshFolderStatus();}
  await checkFolder(true);
}
// The beta asks in the row, as Account does: the short question, a plain Cancel and the filled red verb.
// A diary goes with the workspace, so the question says so.
const diaryToo=():string=>{const n=diaryUnder(local.workspace,local.workspace.tasks.map(t=>t.id)).length;return n?` and your ${entriesText(n)}`:'';};
function confirmStart(chosen:HTMLButtonElement,start:()=>void):void{
  const actions=chosen.closest('.tool-actions')!,kept=[...actions.childNodes];
  actions.classList.add('tool-confirming');actions.innerHTML=`<strong>Replace “${esc(local.workspace.name)}” (${local.workspace.tasks.length} tasks${diaryToo()})?</strong><span><button type="button" class="tool-quiet">Cancel</button><button type="button" class="tool-verb">${esc(chosen.textContent??'')}</button></span>`;
  const [cancel,yes]=actions.querySelectorAll<HTMLButtonElement>('button');
  cancel.onclick=()=>{actions.classList.remove('tool-confirming');actions.replaceChildren(...kept);chosen.focus();};
  yes.onclick=start;yes.focus();
}
const counted=(n:number,one:string)=>`${n.toLocaleString()} ${n===1?one:one+'s'}`;
const kept=(d:readonly Differing[])=>!d.length?'':d.length===1?'1 task is different in this backup. Yours was kept.':`${d.length.toLocaleString()} tasks are different in this backup. Yours were kept.`;
// What Restore does, and all of what it does not: `missed` with its reasons, the first three in full. Once done, a count of
// those is enough: the notice is short.
function importSummary({counts:c,different,missed}:ImportMerge,pictures:number,done=false):string{
 const added=[c.tasks?counted(c.tasks,'task'):'',c.messages?counted(c.messages,'message'):''].filter(Boolean).join(' and '),timed=c.timed?`${counted(c.timed,'task')} ${c.timed===1?'gets':'get'} more tracked time`:'';
 return [added||timed?[added&&`${done?'Added':'Adds'} ${added}`,timed].filter(Boolean).join('; ')+'.':'Nothing to add.',kept(different),...done?[missed.length?`${counted(missed.length,'thing')} could not be added.`:'']:missed.slice(0,3),!done&&missed.length>3?`And ${missed.length-3} more can’t be added.`:'',
  pictures&&!done?`${counted(pictures,'picture')} ${pictures===1?'is':'are'} not in this backup or on this device. If it came with an images file, choose them together.`:''].filter(Boolean).join(' ');
}
// The question Restore has asked, kept apart from the page so a redraw draws it again.
let asking:{backup:Workspace;pictures:number;view:string}|null=null;
const into=(w:Workspace)=>onlySample(w)?emptied(w):w;
async function askImport(backup:Workspace,view:string):Promise<void>{
  const here=await imagesHere().catch(()=>null);let pictures=0;
  for(const {sha256} of here?referencedImages(backup):[])if(!here!.has(sha256)&&!await imageBytes(sha256))pictures++;
  requireWorkspaceView(view);asking={backup,pictures,view};askNow(true);
}
function askNow(asked:boolean):void{
  const {backup,pictures,view}=asking!,preview=mergeImport(into(local.workspace),backup);
  asking=null;
  if(!preview&&!asked)return;
  if(!preview)throw Error('This backup can’t be added to this workspace. Nothing has changed.');
  const {counts,different,missed}=preview,adding=counts.tasks||counts.messages||counts.timed;
  if(!adding&&!different.length&&!missed.length&&!pictures){if(asked)message('Everything in this backup is already here. Nothing has changed.');return;}
  // Found now: a redraw while a password was typed, or the pictures were looked for, replaced the field the files were chosen in.
  const input=document.querySelector<HTMLInputElement>('#restore');if(!input)throw Error('Backups was closed, so nothing was restored. Open it and choose Restore again.');
  asking={backup,pictures,view};
  const actions=input.closest('.tool-actions')!,before=[...actions.childNodes];
  actions.classList.add('tool-confirming');
  actions.innerHTML=`<strong role="status">${esc(importSummary(preview,pictures).replace(/^([^.]*)\.$/,'$1'))}</strong><span>${different.length?'<button type="button" class="tool-quiet" id="import-different">See which</button>':''}<button type="button" class="tool-quiet" id="import-cancel">${adding?'Cancel':'Close'}</button>${adding?'<button type="button" class="tool-go" id="import-add">Add</button>':''}</span>`;
  const button=(id:string)=>actions.querySelector<HTMLButtonElement>('#'+id),back=()=>{asking=null;actions.classList.remove('tool-confirming');actions.replaceChildren(...before);};
  button('import-cancel')!.onclick=()=>{back();input.focus();};
  const see=button('import-different');if(see)see.onclick=()=>showDifferences(different);
  const add=button('import-add');
  if(add)add.onclick=()=>{
    back();let was:Workspace|undefined,done:ImportMerge|undefined;
    void commit(current=>{const merged=done=mergeImport(into(current.workspace),backup)??undefined;if(!merged)throw Error('This backup can’t be added to this workspace. Nothing has changed.');was=structuredClone(current.workspace);return{...current,workspace:merged.workspace,dirty:true};},true,{view})
     .then(saved=>{requireWorkspaceView(view);document.querySelector<HTMLDialogElement>('#workspace-tools')?.close();if(!saved.workspace.tasks.some(t=>t.id===selected))resetSelection();render();const other=done!.different;offerUndo(importSummary(done!,pictures,true),was!,saved.workspace,view,other.length?{label:'See which',run:()=>showDifferences(other)}:undefined);}).catch(error);
  };
  if(asked)(add??see??button('import-cancel'))!.focus();
}
export function bindWorkspaceTools():void {
  const nameForm=document.querySelector<HTMLFormElement>('#workspace-name-form');if(nameForm){const draft=workspaceNameDraft(),view=workspaceView,wid=local.workspace.id,input=nameForm.querySelector<HTMLTextAreaElement|HTMLInputElement>('#workspace-name')!;
    input.oninput=()=>{draft.name=input.value;draft.sequence++;draft.failed=false;refreshWorkspaceName();};
    // A name typed during a save is saved when that save finishes.
    const flush=():void=>{if(savingWorkspaceName||draft.name===draft.savedName)return;const typed=draft.sequence;void saveWorkspaceName(draft,view,wid).then(()=>{if(draft.sequence!==typed)flush();},error);};
    input.onblur=flush;
    nameForm.onsubmit=e=>{e.preventDefault();flush();};
  }
  const advanced=document.querySelector<HTMLDetailsElement>('#advanced-backups');if(advanced)advanced.ontoggle=()=>{advancedOpen=advanced.open;};
  const retentionCheck=document.getElementById('retention-check');if(retentionCheck)retentionCheck.onclick=()=>checkRetention();
  const retentionRequest=document.getElementById('retention-request');if(retentionRequest)retentionRequest.onclick=()=>checkRetention(true);
  const folderConnect=document.getElementById('folder-connect');if(folderConnect)folderConnect.onclick=()=>{void connectFolder().catch(error);};
  on('folder-now','click',()=>checkFolder(true));
  on('folder-stop','click',()=>{folderBackup?.stop('Folder backups stopped. A captured write already in progress may finish. Reconnect to start a new chain.');refreshFolderStatus();});
  // Complete each time: the workspace file, and every image in files of their own.
  const downloadBackup=async()=>{
    await saveQueue;const now=Date.now(),{files,missing}=await fullExport(structuredClone(local.workspace),`taskandeye-${backupStamp(now)}`,imageBytes);
    await downloadAll(files);noteBackup(now,true);
    message(sentText(files.length,missing));
  };
  on('export','click',downloadBackup);
  on('export-full','click',downloadBackup);
  on('incremental-export','change', async e=>{
    const input=e.target as HTMLInputElement,files=Array.from(input.files??[]);if(!files.length)return;
    try{await saveQueue;const snapshot=structuredClone(local.workspace),blob=await incrementalBackup(files,snapshot);
      if(!blob){message('No changes since this backup chain. Nothing downloaded.');return;}
      download(blob,backupName(blob,`taskandeye-incremental-${new Date().toISOString().replace(/[:.]/g,'-')}`));message('Incremental backup prepared. Keep its full base and all earlier increments.');
    }finally{input.value='';}
  });
  on('restore-chain','change', async e=>{
    const input=e.target as HTMLInputElement,files=Array.from(input.files??[]);if(!files.length)return;
    try{const restored=await restoreBackupChain(files);if(!confirm('Replace this device’s workspace with the verified backup chain? Download your current backup first if needed.'))return;
      await replace(restored,true);message('Backup chain restored and saved on this device.');
    }finally{input.value='';}
  });
  on('import-recovery','change', async e => {
    const input = e.target as HTMLInputElement, file = input.files?.[0]; if (!file) return;
    try {
      const copies = await restoreRecoveryArchive(file); let added = 0;
      await commit(current => { const merged = mergeRecoveryArchive(current,copies); added = merged ? merged.recoveries!.length-(current.recoveries?.length ?? 0) : 0; return merged; },true);
      render(); message(added ? `Imported ${added} saved conflict comparisons. Your active workspace and sync operation are unchanged.` : 'All conflict copies were already present. Nothing changed.');
    } finally { input.value = ''; }
  });
  // An outline from OmniOutliner or another outliner, added as new tasks in one edit with one Undo: into the open task, or
  // under a new top-level task named after the file. The row asks first, as Start again does.
  on('open-move-in','click',()=>{document.querySelector<HTMLDialogElement>('dialog#workspace-tools')?.close();openMoveIn();});
  on('import-opml','change', async e => {
    const input=e.target as HTMLInputElement,chosen=input.files?.[0];if(!chosen)return;
    try{
      if(inNativeMode())throw Error('Import an outline into a Task&I workspace, not the Mac app’s.');
      if(chosen.size>OPML_MAX_BYTES)throw Error('This file can’t be imported: it is larger than 10 MB. Nothing has changed.');
      const opml=parseOpml(await chosen.text()),into=task(),view=workspaceView;
      const actions=input.closest('.tool-actions')!,kept=[...actions.childNodes],name=opml.title||chosen.name;
      const rows=`${opml.count.toLocaleString()} ${opml.count===1?'row':'rows'}`;
      actions.classList.add('tool-confirming');
      actions.innerHTML=`<strong>Import ${rows} from “${esc(name)}”?</strong><span><button type="button" class="tool-quiet">Cancel</button>${into?`<button type="button" class="tool-go" data-opml-into="${esc(into.id)}">Into “${esc(into.title)}”</button>`:''}<button type="button" class="tool-go" data-opml-into="">${into?'As a new task':'Import'}</button></span>`;
      const restore=()=>{actions.classList.remove('tool-confirming');actions.replaceChildren(...kept);};
      actions.querySelector<HTMLButtonElement>('.tool-quiet')!.onclick=()=>{restore();input.focus();};
      for(const b of actions.querySelectorAll<HTMLButtonElement>('[data-opml-into]'))b.onclick=()=>{
        const parent=b.dataset.opmlInto||null;restore();
        let before:Workspace|undefined,top='';
        void commit(current=>{before=structuredClone(current.workspace);const result=importOpml(current.workspace,opml,parent,chosen.name);top=result.top;return{...current,workspace:result.workspace,dirty:true};},true,{view})
         .then(saved=>{requireWorkspaceView(view);document.querySelector<HTMLDialogElement>('#workspace-tools')?.close();selectTask(parent??top);offerUndo(`Imported ${rows}${parent?'':` into “${name}”`}.`,before!,saved.workspace,view);}).catch(error);
      };
      actions.querySelector<HTMLButtonElement>('.tool-go')!.focus();
    }finally{input.value='';}
  });
  on('restore','change', async e => {
    const input = e.target as HTMLInputElement, files = Array.from(input.files??[]); if (!files.length) return;
    const view=workspaceView;sayRestoreProblem('');
    try{const restored=await readBackupFiles(files);if(!restored)return;
      await askImport(restored,view);
return;
      
    }catch(e){
      if(!document.querySelector('dialog#workspace-tools[open]'))throw e;
      sayRestoreProblem(plainError(e).message);
    }finally{input.value='';}
  });
  on('export-unsaved-text','click',()=>{
    if(!holdsUnsavedInput(heldInput())&&!hasTaskEditDrafts()){message('No unsaved input is held in this page.');return;}
    const taskEdits=hasTaskEditDrafts()?taskEditExport():null;
    const inputs:unknown[]=[...draftBuffers].map(([key,buffer])=>{
      const [kind,workspaceId,id]=JSON.parse(key) as string[];
      return {kind,workspaceId,...(kind==='message'?{taskId:id}:{messageId:id}),text:buffer.text,failed:!!buffer.failed};
    });
    for(const [scope,editor] of nativeBatchUnsaved)inputs.push({kind:'native-batch-device-editor',scope,...editor});
    for(const proof of batchWriteRecoveries.values())inputs.push({kind:'batch-write-recovery',before:proof.before,prepared:proof.prepared});
    for(const b of batchReplyBuffers.values())inputs.push({kind:'batch-reply-draft',workspaceId:b.workspaceId,batchID:b.batchID,text:b.text,selection:b.selection,failed:!!b.failed});
    if(taskEdits)inputs.push({kind:'task-edit-drafts',data:taskEdits});
    for(const buffer of taskEditBuffers.values())inputs.push({kind:'task-edit-buffer',scope:buffer.scope,workspaceId:buffer.workspaceId,draft:buffer.draft});
    for(const draft of estimateDrafts.values())inputs.push({kind:'estimate-duration',workspaceId:draft.workspaceId,taskId:draft.taskId,mode:draft.mode,raw:draft.raw,minutes:draft.minutes});
    for(const draft of basicDateDrafts.values())inputs.push({kind:'basic-dates',workspaceId:draft.workspaceId,taskId:draft.taskId,values:draft.values});
    for(const draft of metadataDrafts.values())inputs.push({kind:'task-metadata',workspaceId:draft.workspaceId,taskId:draft.taskId,proposal:draft.proposal});
    for(const draft of relationDrafts.values())inputs.push({kind:'relation-edit',workspaceId:draft.workspaceId,taskId:draft.taskId==='workspace'?null:draft.taskId,request:draft.request});
    for(const draft of orphanBuffers.values())inputs.push({kind:'native-orphan-conversation-recovery',workspaceId:draft.workspaceId,key:draft.key,fields:draft.fields});
    for(const draft of rawTaskBuffers.values())inputs.push({kind:'native-raw-task-recovery',workspaceId:draft.workspaceId,key:draft.key,fields:draft.fields});
    for(const draft of nativeAmendmentBuffers.values())inputs.push({kind:'native-amendment-recovery',workspaceId:draft.workspaceId,key:draft.key,text:draft.text});
    for(const draft of nativeMessageBuffers.values())inputs.push({kind:'native-message-recovery',workspaceId:draft.workspaceId,key:draft.key,fields:draft.fields});
    for(const draft of nativeCaptureBuffers.values())inputs.push({kind:'native-capture-draft',workspaceId:draft.workspaceId,fields:draft.fields});
    for(const draft of nativeDraftBuffers.values())inputs.push({kind:'native-task-draft',workspaceId:draft.workspaceId,taskId:draft.key,fields:draft.fields});
    for(const [key,draft] of manualDrafts){if(!draft.start&&!draft.end)continue;const [,workspaceId,taskId]=JSON.parse(key) as string[];inputs.push({kind:'manual-time',workspaceId,taskId,fields:{start:draft.start,end:draft.end,startOffset:draft.startOffset,endOffset:draft.endOffset}});}
    for(const buffer of captureDraftBuffers.values())inputs.push({kind:'capture-task-buffer',scope:buffer.scope,workspaceId:buffer.workspaceId,draft:buffer.draft});
    for(const draft of workspaceNameDrafts.values()){if(draft.name!==draft.savedName)inputs.push({kind:'workspace-name',workspaceId:draft.workspaceId,name:draft.name,failed:draft.failed});}
    downloadJson({format:'taskandeye-unsaved-text-review',version:1,inputs},'taskandeye-unsaved-text.json');message('Unsaved text prepared for download.');
  });
  on('export-historical-time','click',async()=>{await saveQueue;download(timeCsv(local.workspace),'taskandeye-time.csv');message('All current recorded rows exported once, including native time outside the live tree.');});
  on('export-time','click', async () => {await saveQueue;download(timeCsv(local.workspace),'taskandeye-time.csv');message(local.workspace.timer?'Recorded time CSV prepared. Stop your running timer and export again to include it.':'Recorded time CSV prepared.');});
  on('delete-everywhere','click',()=>{
    const b=document.getElementById('delete-everywhere') as HTMLButtonElement,actions=b.closest('.tool-actions')!,kept=[...actions.childNodes],n=local.workspace.tasks.length;
    actions.classList.add('tool-confirming');
    actions.innerHTML=`<strong>Delete ${n.toLocaleString()} ${n===1?'task':'tasks'}${diaryToo()} on all your devices?</strong><span><button type="button" class="tool-quiet">Cancel</button><button type="button" class="tool-quiet" id="delete-backup-first">Download backup</button><button type="button" class="tool-verb">Delete everywhere</button></span>`;
    const [cancel,first,yes]=actions.querySelectorAll<HTMLButtonElement>('button');
    cancel.onclick=()=>{actions.classList.remove('tool-confirming');actions.replaceChildren(...kept);b.focus();};
    first.onclick=()=>document.getElementById('export')?.click();
    yes.onclick=()=>{
      const view=workspaceView;let before:Workspace|undefined;
      void commit(current=>{if(current.workspace.timer)throw Error('Stop your running timer, then delete.');before=structuredClone(current.workspace);return{...current,workspace:emptied(current.workspace),dirty:true};},true,{view})
       .then(saved=>{requireWorkspaceView(view);document.querySelector<HTMLDialogElement>('#workspace-tools')?.close();resetSelection();render();offerUndo(`Deleted ${n.toLocaleString()} ${n===1?'task':'tasks'}. Your other devices empty when they sync.`,before!,saved.workspace,view);}).catch(error);
    };
    cancel.focus();
  });
  document.querySelectorAll<HTMLButtonElement>('button[data-workspace]').forEach(b => b.onclick = () => {
    const shown=local.workspace,start=()=>void replace(workspace(b.dataset.workspace as 'empty'|'template'|'demo'|'steps'),false,shown).catch(error);
    if(local.workspace.tasks.length){confirmStart(b,start);return;}
    if (local.workspace.tasks.length && !confirm('Open another workspace? Export a backup first to retain this one.')) return;
    start();
  });
  hostedBackups?.bind();
  if(asking&&asking.view===workspaceView&&document.querySelector('dialog#workspace-tools[open]'))askNow(false);else asking=null;
  for(const mode of ['sync','pull'])on(mode,'click',()=>runSync(mode,(document.getElementById('sync-token') as HTMLInputElement).value));
}
export const heldInput=():HeldInput=>({nativeBatch:nativeBatchUnsaved,batchAttempts:batchWriteRecoveries,batch:batchReplyBuffers,taskEdits:taskEditBuffers,captureBuffers:captureDraftBuffers,manualPlanning:manualPlanningDrafts,estimate:estimateDrafts,basicDates:basicDateDrafts,metadata:metadataDrafts,relation:relationDrafts,orphan:orphanBuffers,rawTask:rawTaskBuffers,nativeAmendment:nativeAmendmentBuffers,nativeMessage:nativeMessageBuffers,nativeCapture:nativeCaptureBuffers,nativeDraft:nativeDraftBuffers,draft:draftBuffers,manual:manualDrafts,capture:captureDraftBuffers,workspaceName:workspaceNameDrafts});
