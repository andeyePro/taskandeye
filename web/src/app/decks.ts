import type{Workspace}from'../model';
import{deckItems,deckWhy,type DeckItem}from'../decks';
import{resolveTaskDates}from'../basic-dates';
import{applyCompletion,completionPreview}from'../completion';
import{branchIds,focusRoots}from'../focus';
import{currentStrategy}from'../strategy';
import{urgentElsewhere}from'../priority-navigation';
import{escapeHtml as esc}from'../plain-links';
import{unkeptOwnerTasks}from'./agent-exchange';
import{nextConversation}from'./browser-agent-connection';
import{taskEditorDraftIDs}from'./task-editor';
import{core,local,render,selectTask,workspaceView}from'./state';
import{undoable}from'./undo';
import{error,message}from'./dom';
import{localInputValue,parseLocalInput}from'./local-date-input';
import{shortWhen}from'../priority-navigation';
import'./decks.css';

const soonEnough=():number=>{const n=new Date();return new Date(n.getFullYear(),n.getMonth(),n.getDate(),n.getHours()+2).getTime();};
type Review={until?:number;focus?:readonly string[];start?:(queue:string[])=>void};
let pending:Review|null=null;
export const reviewPending=():boolean=>pending!==null;
export const reopenReview=():void=>{if(pending)openDecks(pending);};
const path=(w:Workspace,id:string):string=>{const by=new Map(w.tasks.map(t=>[t.id,t])),names:string[]=[];for(let t=by.get(id)?.parent;t;t=by.get(t)?.parent)names.unshift(by.get(t)?.title.trim().split('\n')[0]||'Untitled task');return names.join(' › ');};
export function openDecks(o:Review):void{
 if(document.querySelector('dialog[open]'))return;
 const w=local.workspace,now=Date.now(),same=!!o.focus&&o.focus.some(id=>focusRoots(w.focus).includes(id)),skip=new Set(o.focus?[...o.focus.flatMap(id=>[...branchIds(w.tasks,id)]),...same?w.focus?.queue??[]:[]]:[]);
 const urgent=new Set(urgentElsewhere(core,w,taskEditorDraftIDs(),now,unkeptOwnerTasks(),currentStrategy().deadlineMargin,nextConversation()).map(c=>c.task.id));
 const items=deckItems(w,now,o.until,skip,urgent);
 if(!items.length&&o.start){pending=null;message('Nothing needs you before then');o.start([]);return;}
 pending=o;
 const restore=document.activeElement as HTMLElement|null,d=document.createElement('dialog'),first:string[]=[];
 d.id='decks-dialog';d.setAttribute('aria-labelledby','decks-heading');
 const row=(i:DeckItem)=>`<li data-deck="${esc(i.id)}"><button type="button" class="deck-title" data-open title="Open this task">${esc(i.title)}</button><span class="deck-path">${esc(path(w,i.id))}</span><span class="deck-why">${esc(deckWhy(i,now))}</span>
  <div class="deck-choices"><button type="button" data-do aria-pressed="false">Do first</button><button type="button" data-defer>Defer</button><button type="button" data-drop title="Abandon this task. Undo brings it back.">Not doing</button></div>
  <div class="deck-defer" hidden><input type="datetime-local" aria-label="New deadline"><button type="button" data-move>Move</button></div></li>`;
 d.innerHTML=`<h2 id="decks-heading">Clear the decks</h2><p>${o.until!==undefined?`Before ${esc(shortWhen(o.until,now))}`:'In the next 24 hours'}</p>
  ${items.length?`<ul>${items.map(row).join('')}</ul>`:'<p>Nothing needs you before then</p>'}
  <div class="focus-actions">${o.start?'<button type="button" id="decks-cancel">Cancel</button><button type="button" id="decks-go">Start focus</button>':'<button type="button" id="decks-go">Done</button>'}</div>`;
 document.body.append(d);
 const close=()=>{d.close();d.remove();if(restore?.isConnected)restore.focus({preventScroll:true});};
 const finish=()=>{pending=null;close();render();};
 const item=(e:Event)=>(e.target as Element).closest<HTMLElement>('li[data-deck]');
 d.addEventListener('cancel',e=>{e.preventDefault();close();});
 d.querySelector<HTMLElement>('#decks-cancel')?.addEventListener('click',finish);
 d.querySelector<HTMLElement>('#decks-go')!.onclick=()=>{
  pending=null;close();
  if(o.start)o.start(first);else if(first.length)selectTask(first[0]);
 };
 d.addEventListener('click',e=>{
  const li=item(e),b=(e.target as Element).closest<HTMLButtonElement>('button');if(!li||!b)return;
  const id=li.dataset.deck!;
  if(b.hasAttribute('data-open')){close();selectTask(id);}
  else if(b.hasAttribute('data-do')){
   // Do first takes you to the task at once; from the Focus sheet it also starts the focus with this task queued ahead of it.
   if(!first.includes(id))first.push(id);
   if(o.start){pending=null;close();o.start(first);}else close();
   selectTask(id);
  }
  else if(b.hasAttribute('data-defer')){const edit=li.querySelector<HTMLElement>('.deck-defer')!;edit.hidden=!edit.hidden;const t=local.workspace.tasks.find(t=>t.id===id)!,{value}=resolveTaskDates(t);li.querySelector<HTMLInputElement>('input')!.value=localInputValue(Math.max(value??0,o.until??Date.now())+3600000);}
  else if(b.hasAttribute('data-drop')){const why=li.querySelector('.deck-why')!,was=why.textContent;void notDoing(id).then(()=>{li.dataset.gone='';why.textContent='Abandoned';for(const x of li.querySelectorAll('button'))x.disabled=true;li.querySelector('.deck-choices')!.insertAdjacentHTML('beforeend','<button type="button" data-undo-drop>Undo</button>');li.dataset.was=was??'';const at=first.indexOf(id);if(at>=0)first.splice(at,1);}).catch(error);}
  else if(b.hasAttribute('data-undo-drop')){b.disabled=true;void reopenDropped(id).then(()=>{li.removeAttribute('data-gone');li.querySelector('.deck-why')!.textContent=li.dataset.was??'';b.remove();for(const x of li.querySelectorAll('button'))x.disabled=false;}).catch(x=>{b.disabled=false;error(x);});}
  else if(b.hasAttribute('data-move')){
   let value:number|undefined;try{value=parseLocalInput(li.querySelector<HTMLInputElement>('input')!.value);if(value===undefined||value<=Date.now())throw Error('Choose a time in the future');}catch(x){error(x);return;}
   void defer(id,value).then(()=>{const t=local.workspace.tasks.find(t=>t.id===id)!;li.querySelector('.deck-why')!.textContent=`Moved to ${shortWhen(value!,Date.now())}`;li.querySelector<HTMLElement>('.deck-defer')!.hidden=true;void t;}).catch(error);
  }
 });
 d.showModal();(d.querySelector('button') as HTMLElement).focus();
}
if(typeof document!=='undefined')document.addEventListener('click',e=>{if((e.target as Element).closest?.('#decks-chip'))reopenReview();});
async function notDoing(id:string):Promise<void>{
 await undoable(w=>`abandoned “${w.tasks.find(t=>t.id===id)?.title??''}”`,id,c=>{const workspace=applyCompletion(core,c.workspace,completionPreview(c.workspace,id),'abandon');return workspace?{...c,workspace,dirty:true}:null;},{publish:true,commit:{view:workspaceView},repeats:true});
}
async function reopenDropped(id:string):Promise<void>{
 await undoable(w=>`reopened “${w.tasks.find(t=>t.id===id)?.title??''}”`,id,c=>{const workspace=applyCompletion(core,c.workspace,completionPreview(c.workspace,id),'reopen');return workspace?{...c,workspace,dirty:true}:null;},{publish:true,commit:{view:workspaceView},repeats:true});
}
// The standard deadline field: a hard deadline moves the hard deadline, any other the due date.
async function defer(id:string,value:number):Promise<void>{
 await undoable(w=>`moved the deadline of “${w.tasks.find(t=>t.id===id)?.title??''}”`,id,c=>{const t=c.workspace.tasks.find(t=>t.id===id);if(!t)throw Error('This task is unavailable.');if(resolveTaskDates(t).kind==='hardDeadline')t.hardDeadline=value;else t.due=value;return{...c,dirty:true};},{publish:true,commit:{view:workspaceView}});
}
export function askUntil():void{
 if(document.querySelector('dialog[open]'))return;
 const restore=document.activeElement as HTMLElement|null,d=document.createElement('dialog');d.id='decks-until-dialog';d.setAttribute('aria-labelledby','decks-until-heading');
 d.innerHTML=`<h2 id="decks-until-heading">Clear the decks</h2><label>Until when? <input type="datetime-local" id="decks-until" value="${esc(localInputValue(soonEnough()))}"></label><p id="decks-until-problem" role="alert" hidden></p>
  <div class="focus-actions"><button type="button" id="decks-until-cancel">Cancel</button><button type="button" id="decks-until-go">Review</button></div>`;
 document.body.append(d);
 const close=()=>{d.close();d.remove();if(restore?.isConnected)restore.focus({preventScroll:true});},problem=d.querySelector<HTMLElement>('#decks-until-problem')!;
 d.addEventListener('cancel',e=>{e.preventDefault();close();});
 d.querySelector<HTMLElement>('#decks-until-cancel')!.onclick=close;
 d.querySelector<HTMLElement>('#decks-until-go')!.onclick=()=>{
  let until:number|undefined;try{until=parseLocalInput(d.querySelector<HTMLInputElement>('#decks-until')!.value);if(until===undefined||until<=Date.now())throw Error('Choose a time in the future');}catch(x){problem.textContent=(x as Error).message;problem.hidden=false;return;}
  close();openDecks({until});
 };
 d.showModal();d.querySelector<HTMLElement>('#decks-until')!.focus();
}
