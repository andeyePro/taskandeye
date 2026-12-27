import{nameInside,resumeNaming}from'./row-naming';
import{isPrimaryShortcut}from'../keyboard-shortcuts';
import{error}from'./dom';
import{onDraftBack}from'./undo';
let shortcut=false;
// Draft storage failures arrive as browser text; say what it means for Save.
export function captureResumePanel():string{return '';}
// New task's sheet, in the builds that are not the beta. There a task is named in its row of the tree (row-naming.ts), and nothing opens this.
export const openCapture=async(parent:string|null):Promise<void>=>nameInside(parent);
export function bindCapture():void{
  onDraftBack(()=>{resumeNaming();});
  const button=document.getElementById('capture-link');if(button){button.onclick=e=>{e.preventDefault();void openCapture(null).catch(error);};}
  const resume=document.getElementById('capture-resume');if(resume)resume.onclick=()=>{void openCapture(null).catch(error);};
  const step=document.getElementById('add-step');if(step){step.onclick=e=>{e.preventDefault();void openCapture(step.dataset.addStep!).catch(error);};step.onkeydown=e=>{if(e.key===' '){e.preventDefault();step.click();}};}
  // Most browsers keep ⌘N / Ctrl+N for a new window, so Help does not offer it; it still works where the page receives it.
  if(!shortcut){shortcut=true;window.addEventListener('keydown',e=>{if(!isPrimaryShortcut(e,'n')||document.querySelector('dialog[open]'))return;e.preventDefault();void openCapture(null).catch(error);});}
}
