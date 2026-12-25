import{decryptBackup,isEncryptedBackup}from'../e2ee';
import{restoreBackupChain}from'../incremental';
import type{Workspace}from'../model';
import{BackupFileError,NOT_A_BACKUP,restore}from'../storage';
export const backupFiles='.gz,.json,application/json,application/gzip';
export async function readBackupFiles(files:readonly File[]):Promise<Workspace|null>{
 const plain:Blob[]=[];let password:string|undefined;
 for(const file of files){
  if(!await isEncryptedBackup(file)){plain.push(file);continue;}
  const known=password===undefined?null:await decryptBackup(file,password).catch(()=>null);
  if(known){plain.push(known);continue;}
  const opened=await openEncrypted(file);if(!opened)return null;
  plain.push(opened.plain);password=opened.password;
 }
 try{return plain.length>1?await restoreBackupChain(plain):await restore(plain[0]);}
 catch(e){
  if(e instanceof BackupFileError||e instanceof DOMException)throw e;
  throw new BackupFileError(/Unsupported workspace requirements|needs a newer build/.test((e as Error).message)?'This backup was made by a newer Task&I. Reload this page to update it, then restore. Nothing was changed.':NOT_A_BACKUP,{cause:e});
 }
}
function openEncrypted(file:Blob):Promise<{plain:Blob;password:string}|null>{
 const dialog=document.createElement('dialog');dialog.className='task-help';
 dialog.innerHTML='<form method="dialog"><h2>Encrypted backup</h2><label>Password<input type="password" autocomplete="current-password" required></label><p role="alert"></p><button type="button">Cancel</button> <button value="open">Open</button></form>';
 document.body.append(dialog);dialog.showModal();
 const field=dialog.querySelector('input')!,note=dialog.querySelector('[role="alert"]')!;
 return new Promise(resolve=>{
  const open=dialog.querySelector<HTMLButtonElement>('button[value="open"]')!;
  // Not a submit button: Enter in the field presses the form's first one, which must be Open.
  dialog.querySelector<HTMLButtonElement>('button[type="button"]')!.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{if(dialog.returnValue!=='open'||open.disabled){dialog.remove();resolve(null);return;}
   note.textContent='Opening…';open.disabled=true;dialog.returnValue='';dialog.showModal();
   const password=field.value;decryptBackup(file,password).then(plain=>{if(!dialog.isConnected)return;dialog.remove();resolve({plain,password});}).catch((e:Error)=>{if(!dialog.isConnected)return;open.disabled=false;note.textContent=e.message;field.select();});
  });
 });
}
