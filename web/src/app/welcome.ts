import{onFirstRun}from'../storage';
import{workspace,type Task}from'../model';
import{escapeHtml as esc}from'../plain-links';
import{commit,local,render,resetSelection}from'./state';
import{replace}from'./sync-account';
import{onlySample}from'../sample';
import{emptied}from'../workspace-import';
import{keepNewTaskButton}from'./top-bar-setting';
import{error,root}from'./dom';
import{noteFirstRun}from'./keep-data';
import{completionPanel}from'./task-panel';
import{openMoveIn}from'./move-in';
import'./welcome.css';

// Offered in the notice area when My next task finds nothing but a parent's steps are all closed.
// A later notice replaces it, as it does any message.
export function offerFinishedParent(parent:Task,complete:()=>void,addStep:()=>void):void{
  const notice=document.getElementById('notice');if(!notice)return;
  notice.innerHTML=`<span>All steps of ‘${esc(parent.title||'Untitled task')}’ are done. Complete it, or add the next step.</span><div class="next-prompt-actions"><button type="button" id="next-complete-parent">Complete it</button><button type="button" id="next-add-step">Add the next step</button></div><button type="button" aria-label="Dismiss notice">×</button>`;
  const [completeButton,addButton,dismiss]=notice.querySelectorAll('button'),close=()=>notice.replaceChildren();
  completeButton.onclick=()=>{close();complete();};
  addButton.onclick=()=>{close();addStep();};
  dismiss.onclick=close;
}
// Nothing fits in the time available: say so, and offer to show tasks of any length.
export function offerAnyTime(text:string,clear:()=>void):void{
  const notice=document.getElementById('notice');if(!notice)return;
  notice.innerHTML=`<span>${esc(text)}</span><div class="next-prompt-actions"><button type="button" id="next-any-time">Clear the time limit</button></div><button type="button" aria-label="Dismiss notice">×</button>`;
  const [clearButton,dismiss]=notice.querySelectorAll('button'),close=()=>notice.replaceChildren();
  clearButton.onclick=()=>{close();clear();};
  dismiss.onclick=close;
}
// Next left out an urgent task this device cannot do. Shown on every press of Next while it applies, so × closes it only until then.
// lead: words shown bold before the text.
// sums: opens how it was worked out, where there is more to show than one task.
export function warnElsewhere(text:string,open:()=>void,lead='',sums?:()=>void):void{
  const notice=document.getElementById('notice');if(!notice)return;
  notice.innerHTML=`<span>${lead?`<strong>${esc(lead)}</strong> `:''}${esc(text)}</span><div class="next-prompt-actions"><button type="button" id="next-open-elsewhere">Open it</button>${sums?'<button type="button" id="next-sums">Show the sums</button>':''}</div><button type="button" aria-label="Dismiss notice">×</button>`;
  const buttons=notice.querySelectorAll('button'),openButton=buttons[0],dismiss=buttons[buttons.length-1],close=()=>notice.replaceChildren();
  if(sums)buttons[1].onclick=()=>{close();sums();};
  openButton.onclick=()=>{close();open();};
  dismiss.onclick=close;
}
// After Start empty the keyboard waits on New task: the top bar's, or with that switched off the empty list's own. The new
// workspace's drafts load and re-render the app once more, so keep it there until the person first acts, or for a few seconds.
function focusNewTask():void{
  const keep=()=>{if(!document.activeElement||document.activeElement===document.body)[document.getElementById('capture-link'),document.getElementById('empty-new')].find(e=>e?.getClientRects().length)?.focus();};
  const watch=new MutationObserver(keep),stop=()=>{watch.disconnect();removeEventListener('pointerdown',stop,true);removeEventListener('keydown',stop,true);};
  keep();watch.observe(root,{childList:true,subtree:true});addEventListener('pointerdown',stop,true);addEventListener('keydown',stop,true);setTimeout(stop,3000);
}
onFirstRun(seeded=>{
  const beta=true,sample=new Set(seeded.tasks.map(t=>t.id)),section=document.createElement(beta?'p':'section');
  section.id='welcome';
  if(beta){keepNewTaskButton();noteFirstRun();}
  if(beta){section.className='welcome-line';section.innerHTML='First steps<button type="button" id="welcome-move">Move in from another app</button><button type="button" id="welcome-help" data-ask-help="">Ask Help</button><button type="button" id="welcome-empty" aria-label="Start empty" title="Start empty"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8"/></svg></button>';}
  else{
    section.className='welcome';section.setAttribute('aria-labelledby','welcome-heading');
    section.innerHTML=`<div class="welcome-card"><h2 id="welcome-heading">Welcome to Task&amp;I</h2>
    <p>Press My next task (⌘. or Ctrl+.) to open the task to do now. Below is a sample.</p>
    <div class="welcome-actions"><button type="button" id="welcome-sample" class="primary">Explore the sample</button><button type="button" id="welcome-empty">Start empty</button><button type="button" id="welcome-move">Move in from another app</button></div></div>`;
  }
  const close=()=>{section.remove();observer.disconnect();};
  const place=()=>{if(!document.getElementById('start-card'))root.querySelector('.focus')?.prepend(section);};
  // Restoring a backup or opening another workspace answers the welcome's question; in the beta, so does a saved task.
  const observer=new MutationObserver(()=>{
    if(local.workspace.id!==seeded.id||beta&&local.workspace.tasks.some(t=>!sample.has(t.id)))close();
    else if(beta)place();
  });
  section.querySelector<HTMLButtonElement>('#welcome-sample')?.addEventListener('click',()=>{close();document.getElementById('next')?.focus();});
  section.querySelector<HTMLButtonElement>('#welcome-move')!.onclick=openMoveIn;
  section.querySelector<HTMLButtonElement>('#welcome-empty')!.onclick=()=>{
    if(local.workspace.id!==seeded.id){close();return;}
    if(!onlySample(local.workspace)&&!confirm(beta?'Delete these steps, with what you added to them, and start empty?':'Discard your changes to the sample and start empty?'))return;
    close();
    // An ordinary edit to this workspace, not a new one: after sign-up the steps then leave every device and sync goes on.
    void commit(current=>({...current,workspace:emptied(current.workspace),dirty:true})).then(()=>{resetSelection();render();focusNewTask();}).catch(error);
  };
  // The welcome joins the page with its first render, never beside "Preparing your workspace…" (walk-through 3).
  const show=()=>{if(beta)place();else root.before(section);observer.observe(root,{childList:true});};
  if(!root.querySelector(':scope>[role=status]')){show();return;}
  const rendered=new MutationObserver(()=>{rendered.disconnect();show();});rendered.observe(root,{childList:true});
});
// The task pane when no task is selected, or the linked one is unavailable.
// The beta offers one large ＋ that says what it does, and the first steps while the workspace is empty.
export function emptyPane(unavailable:string|null|undefined):string {
  if(!unavailable)return `<div class="empty empty-start"><button type="button" id="empty-new"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v14M3 10h14"/></svg>${local.workspace.tasks.length?'New task':'Add your first task'}</button>${local.workspace.tasks.length?'':'<button type="button" id="empty-help" data-ask-help="">Ask Help how it works</button><button type="button" id="empty-move">Move in from another app</button><button type="button" id="empty-sample">Show the first steps</button>'}${completionPanel()}</div>`;
  return `<div class="empty"><h2>${unavailable ? 'Task unavailable' : 'Room for something worthwhile.'}</h2><p>${unavailable ? esc(unavailable) : 'Choose New task, or open a demo to try the flow.'}</p>${completionPanel()}</div>`;
}
root.addEventListener('click',e=>{
  const target=(e.target as Element).closest('#empty-new,#empty-move,#empty-sample');
  if(target?.id==='empty-new')document.getElementById('capture-link')?.click();
  else if(target?.id==='empty-move')openMoveIn();
  else if(target)void replace(workspace('steps')).catch(error);
});
