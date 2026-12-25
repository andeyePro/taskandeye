import{downloadJson,plainError}from'./dom';
import{backupFiles,readBackupFiles}from'./encrypted-backup';
import{StoredDataInvalid,replaceInvalid}from'../storage';
// The storage opened but what it holds failed a check: say that, name the check, and offer a copy and a backup.
function showInvalidData(container:HTMLElement,cause:StoredDataInvalid,retry:()=>void):void{
 const section=document.createElement('section');section.className='storage-failure';section.setAttribute('role','alert');
 const h=document.createElement('h1');h.textContent='Task&I cannot open your saved tasks';h.tabIndex=-1;
 const lead=document.createElement('p');lead.textContent='This browser’s storage opened, but the tasks saved in it did not pass a check, so Task&I has not opened them. Nothing has been deleted or changed.';
 const problem=document.createElement('p');problem.textContent=`The problem: ${cause.message}`;
 const next=document.createElement('p');next.textContent='Download a copy of what is saved, to keep or to send for help. Then restore your latest backup: it replaces the saved tasks in this browser. If it came as several files, choose them all together.';
 const copy=document.createElement('button');copy.type='button';copy.textContent='Download a copy';copy.onclick=()=>downloadJson(cause.record,'taskandeye-saved-data.json');
 const file=document.createElement('input');file.type='file';file.accept=backupFiles;file.multiple=true;file.hidden=true;
 const pick=document.createElement('button');pick.type='button';pick.textContent='Restore from a backup';pick.onclick=()=>file.click();
 const status=document.createElement('p');status.setAttribute('role','status');
 file.onchange=async()=>{
  const chosen=[...file.files??[]];file.value='';if(!chosen.length)return;
  try{
   const w=await readBackupFiles(chosen);if(!w)return;
   if(!confirm('Replace the saved tasks in this browser with the backup? Download a copy first if you may need them.'))return;
   await replaceInvalid(cause,w);retry();}
  catch(e){status.textContent=plainError(e).message;}
 };
 const actions=document.createElement('div');actions.className='storage-failure-actions';actions.append(copy,pick,file);
 section.append(h,lead,problem,next,actions,status);container.replaceChildren(section);h.focus();
}
/** Replaces `container` with a plain-language recovery screen. Nothing is reset or deleted. */
export function showStorageFailure(container:HTMLElement,cause:unknown,retry:()=>void=()=>location.reload()):void{
 if(cause instanceof StoredDataInvalid){showInvalidData(container,cause,retry);return;}
 const section=document.createElement('section');section.className='storage-failure';section.setAttribute('role','alert');
 const h=document.createElement('h1');h.textContent='Task&I cannot use this browser’s storage';h.tabIndex=-1;
 const lead=document.createElement('p');lead.textContent='Your tasks are kept in this browser, and it is not letting this page open that storage. Nothing has been deleted or reset.';
 const why=document.createElement('p');why.textContent='This usually means:';
 const list=document.createElement('ul');
 for(const item of['You are in a private or incognito window. Open Task&I in a normal window.','The browser is blocking site data for this page. Allow cookies and site data for this site in the browser settings.','The disk is full. Free some space.'])list.append(Object.assign(document.createElement('li'),{textContent:item}));
 const button=document.createElement('button');button.type='button';button.textContent='Try again';button.onclick=retry;
 section.append(h,lead,why,list,button);
 const raw=plainError(cause).detail??(cause instanceof Error?cause.message:String(cause));
 if(raw){const d=document.createElement('details'),sum=document.createElement('summary'),code=document.createElement('code');sum.textContent='Details for troubleshooting';code.textContent=raw;d.append(sum,code);section.append(d);}
 container.replaceChildren(section);h.focus();
}
