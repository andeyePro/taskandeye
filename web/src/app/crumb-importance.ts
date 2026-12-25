// A breadcrumb's importance edits in place, from its number or from the › after it: the number becomes a number field, which
// comes before the › where the level shows no number; Enter saves it as the task's own importance, as its importance field does
// (same check, same draft guard), Escape or leaving puts the trail back. The flag's panel holds the same trail (flag-trail).
import{DEFAULT_PRIORITY,IMPORTANCE_ERROR,importanceNote,parseImportance}from'../decimal-priority';
import{error,message}from'./dom';
import{local,selected,workspaceView}from'./state';
import{flushTaskEditor,taskEditorHasDraft}from'./task-editor';
import{changeTask}from'./task-panel';
let bound=false;
async function save(id:string,text:string,view:string):Promise<void>{
  const parsed=text.trim()===''?{value:DEFAULT_PRIORITY,calculation:false}:parseImportance(text);
  if(parsed===null)throw new Error(IMPORTANCE_ERROR);
  const value=parsed.value;
  if(selected===id)await flushTaskEditor();
  if(taskEditorHasDraft(id))throw new Error("Save or discard this task's draft before changing its importance.");
  const before=local.workspace.tasks.find(t=>t.id===id)?.priority as string;
  await changeTask(id,view,(_w,t)=>{t.priority=value;});
  const undo=document.createElement('button');undo.type='button';undo.textContent='Undo';
  undo.onclick=()=>{void changeTask(id,view,(_w,t)=>{t.priority=before;}).then(()=>message('Importance put back.')).catch(error);};
  message(parsed.calculation?importanceNote(text,value):'Importance saved on this device.',{actions:undo});
}
export function bindCrumbImportance():void{
  if(bound)return;bound=true;
  document.addEventListener('click',e=>{
    const button=(e.target as Element).closest<HTMLButtonElement>(':is(.task-navigation,.flag-trail) [data-crumb-importance]');if(!button)return;
    const id=button.dataset.crumbImportance!,view=workspaceView,task=local.workspace.tasks.find(t=>t.id===id);if(!task)return;
    const input=document.createElement('input');input.className='crumb-importance-input';input.type='text';input.inputMode='text';input.value=String(task.priority);
    input.setAttribute('aria-label',`Importance of ${task.title}`);input.size=Math.max(4,input.value.length+1);
    const panel=!!button.closest('.flag-trail');let done=false;const level=button.parentElement!,number=button.matches('.crumb-next')?level.querySelector('.crumb-importance'):button;
    if(level.querySelector('.crumb-importance-input'))return;
    const back=()=>{if(!done){done=true;if(number&&input.isConnected)input.replaceWith(number);else input.remove();}};
    input.onkeydown=ev=>{
      if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();back();button.focus();}
      else if(ev.key==='Enter'){ev.preventDefault();void save(id,input.value,view).then(()=>{done=true;if(panel)document.querySelector<HTMLElement>(`.flag-trail [data-crumb-importance="${CSS.escape(id)}"]`)?.focus({preventScroll:true});},e2=>{input.setAttribute('aria-invalid','true');error(e2);});}
    };
    input.onblur=()=>setTimeout(back,0);
    if(number)number.replaceWith(input);else button.before(input);
    input.focus();input.select();
  });
}
