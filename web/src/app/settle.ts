import{NeedsFirst,error,message}from'./dom';
import{completionIntent,pendingWrites,render,retrySave,saveFailure,saveQueue,taskEditorSaving}from'./state';
import{flushTaskEditor}from'./task-editor';
export async function settle():Promise<void>{
 for(let seen:Promise<void>|undefined;seen!==saveQueue||taskEditorSaving;){
  seen=saveQueue;await seen;await flushTaskEditor();
  if(taskEditorSaving)await new Promise(r=>setTimeout(r,50));
 }
}
const unsaved=():NeedsFirst=>new NeedsFirst('Your last change is not saved yet. It is still on screen.',{label:'Save again',run:()=>void retrySave().then(()=>{if(saveFailure)error(unsaved());else message('Saved.');})});
// The same, and a save that failed is tried again first.
export async function ready():Promise<void>{await settle();if(saveFailure)await retrySave();if(saveFailure)throw unsaved();}
// Whether there is nothing to wait for: a new row's title then takes focus in the key press itself.
export const idle=():boolean=>!pendingWrites&&!taskEditorSaving&&!saveFailure;
export const shortTitle=(title:string):string=>title.length>40?title.slice(0,39)+'…':title||'Untitled task';
// What only the person can finish, named as they see it. Asked as they press, not after a wait: what they open meanwhile takes
// nothing back.
export function firstThings():void{
 if(completionIntent){const intent=completionIntent;throw new NeedsFirst(`Choose how to finish “${shortTitle(intent.tasks.find(t=>t.id===intent.taskId)?.title??'')}” first.`,{label:'Show the choices',run:()=>{render();document.getElementById('cancel-completion')?.focus();}});}
 const box=document.querySelector('dialog[open]');if(!box)return;
 const name=box.getAttribute('aria-label')??document.getElementById(box.getAttribute('aria-labelledby')??'')?.textContent;
 throw new NeedsFirst(name?`Close “${name.trim()}” first.`:'Close the box on screen first.');
}
export function stillHere():()=>boolean{
 const at=document.activeElement;
 return()=>{const now=document.activeElement;return!document.querySelector('dialog[open]')&&(now===at||!now?.matches('input,textarea,select'));};
}
