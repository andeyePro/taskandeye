import'./message-checks.css';
import{newTask,type Workspace}from'../model';
import{checkKey,checkLines,checkRecord,checkRecords,isTicked,withItems,writeCheck,type CheckLine}from'../message-checks';
import{messageBodyHtml,tickHtml}from'../native-inline';
import type{SearchOccurrence}from'../search-occurrences';
import{taskLink}from'../navigation';
import{escapeHtml as esc}from'../plain-links';
import{error,message}from'./dom';
import{inNativeMode}from'./native-owner';
import{local,render,selected,viewCommit,workspaceView}from'./state';
import{undoable}from'./undo';
// Ticks shown whose save has not landed yet: a redraw meanwhile draws them as ticked, not as the saved state.
const unsaved=new Map<string,{on:boolean}>();
const ADD='<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3.5" y="3.5" width="13" height="13" rx="3"/><path d="M10 7v6M7 10h6"/></svg>';
// A message's words with its checklist lines drawn as tick boxes. Words found by a search are marked in the plain text, as the search
// counts them, so a message holding one has no boxes while it is searched.
export function checklistHtml(w:Workspace,id:string,text:string,found:SearchOccurrence[]=[],active:SearchOccurrence|null=null):string{
 const html=(t:string)=>messageBodyHtml(t,w.id,[],null,w.tasks),items=found.length||inNativeMode()||w.nativeImport?[]:checkLines(text);
 if(!items.length)return messageBodyHtml(text,w.id,found,active,w.tasks);
 const records=checkRecords(w,id,items);
 return withItems(text,items,html,(l,at)=>{
  const r=records[at],on=unsaved.get(checkKey({message:id,...l}))?.on??isTicked(l,r),task=r?.task?w.tasks.find(t=>t.id===r.task):undefined;
  return tickHtml(l.prefix,l.text,html(l.text),on,`data-check-message="${esc(id)}" data-check-line="${l.line}" data-check-text="${esc(l.text)}"`,task?`<a class="check-made" href="${esc(taskLink(w.id,task.id))}" title="${esc(task.title)}" aria-label="Task: ${esc(task.title)}"></a>`:'');
 });
}
type Item={id:string;line:number;text:string;made:boolean;element:HTMLElement};
const itemOf=(element:HTMLElement):Item=>{
 const box=element.querySelector<HTMLElement>('.check-box')!;
 return{id:box.dataset.checkMessage!,line:Number(box.dataset.checkLine),text:box.dataset.checkText!,made:!!element.querySelector('.check-made'),element};
};
// The words chosen when a press on a message began: some browsers drop them as the press lands on a control, and WebKit as
// the message's menu opens, so a press or key in that menu keeps them.
let chosen:Range|null=null;
const inMenu=(e:Event)=>e.target instanceof Element&&!!e.target.closest('#message-context-menu');
document.addEventListener('pointerdown',e=>{if(inMenu(e))return;const s=getSelection();chosen=e.target instanceof Element&&e.target.closest('.conversation-message')&&s&&!s.isCollapsed&&s.rangeCount?s.getRangeAt(0).cloneRange():null;},true);
document.addEventListener('keydown',e=>{if(!inMenu(e))chosen=null;},true);
// The items a menu on this box acts on: those not yet made into tasks that the chosen words touch, when they touch this
// one and another; otherwise this one.
function itemsFor(box:HTMLElement):Item[]{
 const own=itemOf(box.closest<HTMLElement>('.check-item')!),s=getSelection(),range=s&&!s.isCollapsed&&s.rangeCount?s.getRangeAt(0):chosen;
 if(!range)return[own];
 const touched=[...document.querySelectorAll<HTMLElement>('#conversation-messages .check-item')].filter(e=>range.intersectsNode(e));
 if(touched.length<2||!touched.includes(own.element))return[own];
 const open=touched.map(itemOf).filter(i=>!i.made&&i.text);
 return open.length?open:[own];
}
export function checkChoices(box:HTMLElement):{label:string;run:()=>void}[]{
 const items=itemsFor(box),[first]=items;
 if(items.length===1&&first!.made)return[{label:'Open task',run:()=>first!.element.querySelector<HTMLElement>('.check-made')?.click()}];
 if(!items.some(i=>i.text))return[];
 return[{label:items.length>1?`Make ${items.length} tasks`:'Make a task',run:()=>void makeTasks(items)}];
}
export function checkMenuItem(c:{label:string;run:()=>void},menu:HTMLElement,live:()=>boolean):HTMLButtonElement{
 const item=document.createElement('button');item.setAttribute('role','menuitem');item.tabIndex=-1;item.className='has-icon';item.innerHTML=ADD;
 item.append(Object.assign(document.createElement('span'),{textContent:c.label}));
 item.onclick=()=>{menu.hidePopover();if(live())c.run();};
 return item;
}
// Each item becomes the next child of the task shown, open whatever its tick, and its mark in the message links to it. One
// undoable step: undo removes the tasks and the links.
async function makeTasks(items:Item[]):Promise<void>{
 const parent=selected,workspaceId=local.workspace.id;if(!parent)return;
 const n=items.length,ticked=items.filter(i=>i.element.querySelector('.check-box')?.getAttribute('aria-checked')==='true').length;
 try{
  const saved=await undoable(n===1?'made a task from a checklist':`made ${n} tasks from a checklist`,parent,current=>{
   const w=current.workspace;
   if(w.id!==workspaceId||!w.tasks.some(t=>t.id===parent))throw new Error('This task is no longer here. Nothing was made.');
   const now=Date.now();let made=0;
   for(const i of items){
    const was=checkRecord(w,i.id,i)?.task;
    if(was&&w.tasks.some(t=>t.id===was))continue;
    const t=newTask(i.text.normalize('NFC'),parent,w);w.tasks.push(t);writeCheck(w,i.id,i,{task:t.id},now);made++;
   }
   return made?{...current,dirty:true}:null;
  },{publish:true,commit:{view:workspaceView}});
  if(saved.workspace.id===workspaceId){render();message(`Made ${n===1?'a task':n+' tasks'}.${ticked?' Ticked items start open.':''}`);}
 }catch(e){error(e);}
}
// The words chosen within one message's text, as one line; none when the choice is elsewhere.
function chosenIn(text:Element):string{
 const s=getSelection(),range=s&&!s.isCollapsed&&s.rangeCount?s.getRangeAt(0):chosen;
 if(!range?.intersectsNode(text))return'';
 const part=range.cloneRange();
 if(!text.contains(part.startContainer))part.setStart(text,0);
 if(!text.contains(part.endContainer))part.setEnd(text,text.childNodes.length);
 return part.toString().replace(/\s+/g,' ').trim();
}
export async function taskFromMessage(button:HTMLElement):Promise<void>{
 const text=button.closest('.conversation-message')?.querySelector(':scope>.message-text'),title=(text&&chosenIn(text))||button.dataset.taskTitle,parent=selected,workspaceId=local.workspace.id;
 if(!parent||!title)return;
 try{
  const saved=await undoable('made a task from a message',parent,current=>{
   const w=current.workspace;
   if(w.id!==workspaceId||!w.tasks.some(t=>t.id===parent))throw new Error('This task is no longer here. Nothing was made.');
   w.tasks.push(newTask(title.normalize('NFC'),parent,w));return{...current,dirty:true};
  },{publish:true,commit:{view:workspaceView}});
  if(saved.workspace.id===workspaceId){render();message('Made a task for you.');}
 }catch(e){error(e);}
}
let held=false;
// A long press on a touch screen opens the menu; the tap that ends it must not also tick the box.
export const holdCheck=():void=>{held=true;};
// Handled here for the page, not box by box: a search redraws a message's words without a new bind.
document.addEventListener('pointerdown',e=>{if(e.target instanceof Element&&e.target.closest('.check-box'))held=false;},true);
function tickBox(e:MouseEvent):void{
 const box=e.target instanceof Element?e.target.closest<HTMLButtonElement>('.check-box[data-check-message]'):null;
 if(!box||!box.isConnected)return;
 if(e.detail>0&&held){held=false;return;}
 const on=box.getAttribute('aria-checked')!=='true',message=box.dataset.checkMessage!,l:Pick<CheckLine,'line'|'text'>={line:Number(box.dataset.checkLine),text:box.dataset.checkText!},workspaceId=local.workspace.id,key=checkKey({message,...l}),mark={on};
 box.setAttribute('aria-checked',String(on));unsaved.set(key,mark);
 // Saved after the tick is drawn: a save copies, checks and stores the whole workspace, which kept the tick off the
 // screen for as long as that took.
 requestAnimationFrame(()=>setTimeout(()=>void viewCommit(current=>{
  if(current.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was changed.');
  writeCheck(current.workspace,message,l,{on},Date.now());return{...current,dirty:true};
 },true).then(()=>{if(unsaved.get(key)===mark)unsaved.delete(key);},e=>{if(unsaved.get(key)===mark){unsaved.delete(key);render();}error(e);})));
}
document.addEventListener('click',tickBox);
