import{setWaitForSteps,waitsForSteps}from'../wait-steps';
import{error,message}from'./dom';
import{commit,local,render}from'./state';

// outline.ts imports this, so it takes nothing from task-panel.ts or task-properties.ts: either would bring task-panel's
// styles in ahead of style.css and change which rule wins. task-properties.ts provides its popover's close.
let closePopover=():void=>{};
export const provideClosePopover=(close:()=>void):void=>{closePopover=close;};
export async function waitForSteps(id:string,view:string,on:boolean):Promise<void>{
 const workspaceId=local.workspace.id;
 await commit(current=>{const t=current.workspace.tasks.find(t=>t.id===id);if(current.workspace.id!==workspaceId||!t)throw new Error('This task is no longer available in the workspace. Review it before editing.');setWaitForSteps(current.workspace,t,on);return{...current,dirty:true};},false,{view});
 render();
}
export function offerWaitForSteps(id:string,view:string):void{
 const t=local.workspace.tasks.find(t=>t.id===id),refused='A task cannot need its own steps.';
 if(!t)return;
 closePopover();
 if(waitsForSteps(t)){message(`${refused} It already waits for them.`,{sticky:true});return;}
 const actions=document.createElement('div'),button=document.createElement('button');
 actions.className='next-prompt-actions';button.type='button';button.id='wait-for-steps-offer';button.textContent='Wait for steps';
 button.onclick=()=>{message('');void waitForSteps(id,view,true).then(()=>message('Waiting on its steps.')).catch(error);};
 actions.append(button);
 message(`${refused} To keep it out of ${'Next'} until they are done, use Wait for steps.`,{sticky:true,actions});
}
