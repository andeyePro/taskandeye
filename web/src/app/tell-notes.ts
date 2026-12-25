import'./tell-notes.css';
import{agentOf,taskAssignee}from'../agent-exchange';
import{trueNow}from'../clock';
import type{Task}from'../model';
import{notesTold,significantChange,tellNotes}from'../notes-told';
import{joinText}from'../text-merge';
import{agentName,connectedPersonas}from'./agent-connections';
import{allConnectionReplies}from'./browser-agent-connection';
import{escapeHtml as esc}from'../plain-links';
import{error,message,tell}from'./dom';
import{backgroundRender,commit,local,selected,selectTask,taskEditDisplay,workspaceView}from'./state';
import{flushTaskEditor}from'./task-editor';
const agentOn=(t:Task|undefined):string|null=>{const agent=t&&(t.state==='open'||t.state==='blocked')&&t.archivedAt===undefined?agentOf(taskAssignee(t)):null;return agent&&connectedPersonas().includes(agent)?agent:null;};
const taskOf=(id:string):Task|undefined=>local.workspace.tasks.find(t=>t.id===id);
// The notes as they are on screen, typing not saved yet included.
const shown=(t:Task):string=>taskEditDisplay.get(JSON.stringify([workspaceView,local.workspace.id,t.id]))?.context??t.context;
const words=(agent:string,id:string,told:boolean):string=>told?`${agentName(agent,id,false)} told`:`Tell ${agentName(agent,id,false)}`;
const face=(t:Task,agent:string,told:boolean):string=>`${told?'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8.5 3 3 7-7"/></svg>':''}<span>${esc(words(agent,t.id,told))}</span>`;
export function tellNotesButton(t:Task):string{
 const agent=agentOn(t);if(!agent)return '';
 const told=notesTold(t)&&shown(t)===t.context;
 return `<button type="button" id="tell-notes" class="tell-notes" data-told="${told}" aria-disabled="${told}" title="${told?'It has these notes':'Let it know what the notes say now'}"${shown(t).trim()?'':' hidden'}>${face(t,agent,told)}</button>`;
}
// Typing is saved a moment later, and the button must not say told of words the agent has not been.
function paint(typed?:string):void{
 const button=document.getElementById('tell-notes'),t=selected===null?undefined:taskOf(selected),agent=agentOn(t);if(!button||!t||!agent)return;
 const text=typed??shown(t),told=notesTold(t)&&text===t.context;
 button.hidden=!text.trim();if(button.dataset.told===String(told))return;
 button.dataset.told=String(told);button.setAttribute('aria-disabled',String(told));button.title=told?'It has these notes':'Let it know what the notes say now';button.innerHTML=face(t,agent,told);
}
async function tellAgent(id:string):Promise<void>{
 const view=workspaceView;await flushTaskEditor();
 let agent:string|null=null;
 await commit(current=>{
  agent=agentOn(current.workspace.tasks.find(t=>t.id===id));
  return agent&&tellNotes(current.workspace,id,[...current.workspace.messages??[],...allConnectionReplies()],trueNow())?{...current,dirty:true}:null;
 },true,{view});
 if(!agent)return;
 tell(words(agent,id,true));backgroundRender();paint();
}

type Visit={view:string;id:string;from:string;saved:string;wrote:number;handed:number};
let visit:Visit|null=null;
let asking:{view:string;id:string;from:string;bar:HTMLElement|null}|null=null;
const barShown=():boolean=>!!asking?.bar?.isConnected;
const closeBar=():void=>{const on=barShown();asking=null;if(on)message('');};
function ask(id:string,from:string,agent:string):void{
 const title=taskOf(id)!.title||'Untitled task',short=[...title].length>28?[...title].slice(0,27).join('').trimEnd()+'…':title,bar=document.createElement('div');
 const button=(name:string,label:string,run:()=>void)=>{const b=document.createElement('button');b.type='button';b.textContent=name;if(label!==name)b.setAttribute('aria-label',label);b.onclick=run;bar.append(b);};
 bar.className='next-prompt-actions tell-notes-bar';
 button(words(agent,id,false),words(agent,id,false),()=>{closeBar();void tellAgent(id).catch(error);});
 button(`Return to ${short}`,`Return to ${title}`,()=>{closeBar();back={id,from};selectTask(id);});
 // The page's own notice: read out, taking no focus, in a place of its own that is never over the message box or ›, one at a time.
 message(`Notes changed: ${short}`,{sticky:true,actions:bar});
 asking={view:workspaceView,id,from,bar};
 bar.nextElementSibling?.addEventListener('click',()=>{asking=null;});
}
let back:{id:string;from:string}|null=null;
// After each redraw.
export function visitNotes():void{
 paint();
 const id=selected,now=id===null?undefined:taskOf(id),left=visit;
 if(left&&(left.id!==id||left.view!==workspaceView)){
  visit=null;const t=left.view===workspaceView?taskOf(left.id):undefined,agent=agentOn(t);
  if(t&&agent&&!(notesTold(t)&&shown(t)===t.context)&&significantChange(left.from,shown(t)))ask(t.id,left.from,agent);
 }
 if(asking&&(asking.view!==workspaceView||!agentOn(taskOf(asking.id))))closeBar();
 // Gone back to by any way: the bar has done its work, and what is not told yet is asked about again on leaving.
 else if(asking&&asking.id===id){back={id,from:asking.from};closeBar();}
 // Another notice took its place, or a page change did: still to be answered.
 else if(asking&&!barShown()&&left&&left.id!==id)ask(asking.id,asking.from,agentOn(taskOf(asking.id))!);
 if(!now){visit=null;return;}
 const wrote=now.edited?.context??0,handed=now.handed?.at??0;
 if(!visit)visit={view:workspaceView,id:now.id,from:back?.id===now.id?back.from:shown(now),saved:now.context,wrote,handed};
 else if(visit.handed!==handed)Object.assign(visit,{from:now.context,saved:now.context,wrote,handed});
 else if(visit.saved!==now.context){if(visit.wrote===wrote)visit.from=joinText(visit.saved,visit.from,now.context).text;visit.saved=now.context;visit.wrote=wrote;}
 back=null;
}
document.addEventListener('input',e=>{if(e.target instanceof HTMLTextAreaElement&&e.target.id==='edit-context')paint(e.target.value);});
document.addEventListener('mousedown',e=>{if(e.target instanceof Element&&e.target.closest('#tell-notes'))e.preventDefault();});
document.addEventListener('click',e=>{
 const button=e.target instanceof Element?e.target.closest('#tell-notes'):null;if(!button||button.getAttribute('aria-disabled')==='true'||selected===null)return;
 void tellAgent(selected).catch(error);
});
