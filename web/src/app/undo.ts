import{copyRecord}from'../copy-record';
import{History,applyStep,recordStep,takeStep,type Outcome,type Step}from'../undo-history';
import{coarsePointer,undoShortcut}from'../keyboard-shortcuts';
import type{Workspace}from'../model';
import type{Local}from'../storage';
import{keepUndeleted}from'../task-undelete';
import{commit,completionIntent,local,render,selected,selectTask,setActiveEdit,taskLifecycleIntent,workspaceView}from'./state';
import{error,message}from'./dom';
import{flushTaskEditor,recordDiscards,recordEditorSaves,wordsBack}from'./task-editor';
import{revealInOutline}from'./outline';
import{painted}from'./show-first';
import{bindShake,offerShake,shakeToUndo,undecidedShake}from'./shake';
import{escapeHtml as esc}from'../plain-links';

// This tab's undo history, in memory from page load: a reload clears it, and two tabs each keep their own. Nothing of it
// is stored, so no task text reaches the disk unencrypted. A workspace replaced (restore, sign-in, another account) starts
// it again.
const history=new History();
let scope='',warned=false,seen:Workspace|null=null;
// app.ts calls this on every render, so a replaced workspace (sign-out, another account, a restore) drops the history,
// and the decrypted text it holds, at once rather than at the next action.
export function keepUndoScope():void{
 const now=JSON.stringify([workspaceView,local.syncScope??null,local.workspace.id]);
 if(now!==scope){history.clear();scope=now;}
 if(seen!==local.workspace){seen=local.workspace;history.saw(seen);}
}
// Gestures saving now: their steps are recorded only once the save has finished.
let saving:Promise<unknown>=Promise.resolve();
// What else a gesture did that the person should hear, once its own notice has shown, with Undo beside it: a move that opened diary
// entries to an agent (diary-readers.ts).
let alsoSay=(_before:Workspace,_after:Workspace):string=>'';
export function afterGesture(say:typeof alsoSay):void{alsoSay=say;}
// `without`: puts into the workspace as it was what others added to it in the same save, which is not the gesture's to undo.
type Options={without?:(before:Workspace)=>void;publish?:boolean;commit?:Parameters<typeof commit>[2];visit?:string;repeats?:boolean;step?:(before:Workspace,after:Workspace)=>Step|null};
export function undoable(label:string|((before:Workspace)=>string),target:string|null,transform:(current:Local)=>Local|null,options:Options={}):Promise<Local>{
 // A save refused because another tab saved first runs the transform again on that tab's record (state.ts commit): the
 // last run decides, and one that merged instead, its task gone in the other tab, is no step.
 let before:Workspace|undefined;
 const saved=commit(current=>{before=undefined;const prior=options.without?copyRecord(local.workspace):local.workspace,next=transform(current);before=next?prior:undefined;return next;},options.publish,options.commit).then(saved=>{
  // The gesture has saved: nothing here may fail it.
  try{if(before)options.without?.(before);const step=before&&(options.step?options.step(before,saved.workspace):recordStep(before,saved.workspace,label,target,options.visit,options.repeats));if(step){keepUndoScope();if(history.record(step)&&!warned){warned=true;message('Undo history is full, so its oldest steps were let go.');}}}
  catch(e){console.error(e);}
  const also=before&&alsoSay(before,saved.workspace);if(also)setTimeout(()=>undoNotice(also));
  return saved;
 });
 saving=Promise.all([saving,saved.catch(()=>{})]);
 return saved;
}
// A gesture the press shows (`shown`) before it is saved. Undo waits for it as for one saving, so it never reaches past it.
export function shownFirst(shown:boolean,gesture:()=>Promise<unknown>):Promise<unknown>{
 const done=shown?painted().then(gesture):gesture();saving=Promise.all([saving,done.catch(()=>{})]);return done;
}
const enableShake=():Promise<void>=>shakeToUndo.enable().then(choice=>message(choice==='allowed'?'Shake to undo is on for this device.':'Shake to undo stays off: motion access was not allowed.'));
// A touch screen has no Cmd-Z, so the task's ⋯ menu and, on a phone, the toolbar's More name the step each way, and end
// with the shake offer until this device has chosen. Drawn with the menu and again as it opens, after any step recorded since.
let bound=false;
export function undoMenuItems():string{
 if(!bound||!coarsePointer())return '';
 return (['undo','redo']as const).map(direction=>{const step=history.next(direction);return step?`<button type="button" class="history-item" data-history="${direction}">${direction==='undo'?'Undo':'Redo'}: ${esc(step.label)}</button>`:'';}).join('');
}
export const shakeMenuItem=():string=>bound&&coarsePointer()&&undecidedShake()&&history.next('undo')?'<button type="button" class="history-item quiet" data-history="shake">Shake to undo…</button>':'';
function refreshMenu(list:Element):void{
 list.querySelectorAll(':scope>.history-item').forEach(e=>e.remove());
 list.insertAdjacentHTML('afterbegin',undoMenuItems());list.insertAdjacentHTML('beforeend',shakeMenuItem());
}
function buttons():HTMLElement{
 const actions=document.createElement('div');actions.className='next-prompt-actions';
 for(const [direction,label]of [['redo','Redo'],['undo','Undo']]as const){
  const step=history.next(direction);if(!step)continue;
  const b=document.createElement('button');b.type='button';b.id='history-'+direction;b.textContent=label;b.onclick=()=>{tellHere('');void go(direction,step);};actions.append(b);
 }
 if(actions.querySelector('#history-undo')&&coarsePointer()&&offerShake()){
  const b=document.createElement('button');b.type='button';b.id='history-shake';b.textContent='Shake to undo? Allow motion';
  b.onclick=()=>{b.remove();void enableShake();};actions.append(b);
 }
 return actions;
}
// The windows that offer Undo in themselves: a notice would lie under them, so what it says is a line at their foot.
const WINDOWS='#diary-dialog,#time-dialog,#awaiting-list',inWindow=():HTMLElement|null=>document.querySelector<HTMLElement>(`:is(${WINDOWS})[open]`);
let lineGone:ReturnType<typeof setTimeout>|undefined;
function tellHere(text:string,options:Parameters<typeof message>[1]={}):void{
 const host=inWindow();if(!host){message(text,options);return;}
 host.querySelector(':scope>.undo-line')?.remove();clearTimeout(lineGone);if(!text)return;
 const line=document.createElement('div'),words=document.createElement('span');line.className='undo-line';words.setAttribute('role','status');words.textContent=text;line.append(words,...options.actions?[options.actions]:[]);host.append(line);
 lineGone=setTimeout(()=>{if(!line.contains(document.activeElement))line.remove();},options.ms??10000);
}
// A notice for a change just made through undoable, with Undo beside it (and Redo when there is one).
export const undoNotice=(text:string):void=>tellHere(text,{actions:buttons(),ms:10000});
// Words discarded that are kept on this device only, a new task's draft or a task's unsaved edit (task-editor.ts wordsBack).
type Device=NonNullable<Step['device']>;
let openDraft=():void=>{};
export function onDraftBack(open:typeof openDraft):void{openDraft=open;}
export function recordDiscard(label:string,device:Device):void{keepUndoScope();history.record({label,target:null,tasks:[],device:structuredClone(device)});}
// Nothing goes back while a dialog, a sheet, a completion choice or a drag is open: what it shows would no longer be true.
let dragging=false;
function held():boolean{
 let popover=false;try{popover=!!document.querySelector(':popover-open');}catch{/* No popovers in this browser. */}
 // A new outline row being typed is placed against the outline as it was when Enter was pressed.
 return dragging||popover||!!document.querySelector(`dialog[open]:not(${WINDOWS}),#outline-birth,.row-name:focus`)||!!completionIntent||!!taskLifecycleIntent;
}
let queue:Promise<void>=Promise.resolve();
function go(direction:'undo'|'redo',only?:Step):Promise<void>{queue=queue.then(()=>move(direction,only)).catch(error);return queue;}
async function move(direction:'undo'|'redo',only?:Step):Promise<void>{
 if(held())return;
 // Text typed and not yet saved is the newest change (the beta saves as it is typed): it saves first, as its own step.
 // Then every gesture still saving records its step, so Undo never reaches past one.
 await flushTaskEditor();
 for(let seen;seen!==saving;){seen=saving;await seen;}
 keepUndoScope();
 // A field showing a value the step puts back is left first: a redraw keeps a focused field as it is.
 if(document.activeElement instanceof HTMLElement&&editable(document.activeElement))document.activeElement.blur();
 const next=history.next(direction,only);if(next?.device){
  if(!await wordsBack(next.device,direction)){message('Save or discard the words there now, then Undo again.',{sticky:true,actions:buttons()});return;}
  history.settle(next,direction,true);render();
  if(direction==='undo'&&next.device.kind==='capture')openDraft();
  message(`${direction==='undo'?'Undone':'Redone'}: ${next.label}.`,{actions:buttons(),ms:10000});return;
 }
 const taken=await takeStep(history,direction,step=>new Promise<Outcome>((resolve,reject)=>{
  let outcome:Outcome={workspace:null,applied:0,skipped:[]};
  commit(c=>{outcome=applyStep(c.workspace,step,direction);return outcome.workspace?keepUndeleted({...c,workspace:outcome.workspace,dirty:true},outcome.tasks):null;},true,{view:workspaceView,undo:true}).then(()=>resolve(outcome),reject);
 }),only);
 if(!taken){tellHere(direction==='undo'?'Nothing to undo.':'Nothing to redo.');return;}
 const {step,outcome,error:failed}=taken;
 if(!outcome){tellHere(`Can’t ${direction} ${step.label}: ${step.blocked??'it no longer fits the workspace.'} ${direction==='undo'?'Undo':'Redo'} again for the step before.`,{actions:buttons(),...(failed?{detail:String(failed)}:{})});return;}
 const {applied,skipped,notes=[]}=outcome,names=skipped.map(t=>`“${t}”`).join(', '),left=skipped.length?` Left ${names} as ${skipped.length===1?'it is':'they are'}: changed since.`:notes.map(n=>' '+n).join('');
 if(!applied){tellHere(`Couldn’t ${direction} ${step.label}: ${notes.join(' ')||`${names||'it'} changed since.`}`,{sticky:true,actions:buttons()});return;}
 document.dispatchEvent(new Event('undone'));
 // A task the undo removed hands the selection to the row it followed, or its parent.
 if(direction==='undo'&&step.edit&&step.target)setActiveEdit({workspaceId:local.workspace.id,taskId:step.target,id:step.edit});
 const place=step.tasks.find(c=>c.id===step.target)?.place?.[1];
 if(inWindow())render();else show(local.workspace.tasks.some(t=>t.id===step.target)?step.target:step.merge?.to??place?.after??place?.parent??(step.deleted&&selected&&!local.workspace.tasks.some(t=>t.id===selected)?step.deleted.above[step.target??'']?.[0]??null:null));
 tellHere(`${direction==='undo'?'Undone':'Redone'}: ${step.label}.${left}`,{actions:buttons(),ms:10000,...(left?{sticky:true}:{})});
}
// The task the step changed is selected, shown in the outline and has focus on its row.
function show(target:string|null):void{
 if(!target||!local.workspace.tasks.some(t=>t.id===target)){render();return;}
 selectTask(target);revealInOutline(target);
}
const TEXT=new Set(['text','search','url','email','tel','password','number','']);
const editable=(node:EventTarget|null):boolean=>node instanceof Element&&(node.tagName==='TEXTAREA'||node instanceof HTMLInputElement&&TEXT.has(node.getAttribute('type')?.toLowerCase()??'')||
 node instanceof HTMLElement&&node.isContentEditable||node.tagName.includes('-')||node.getAttribute('role')==='textbox');
// Run once every module has loaded: task-editor.ts loads in a cycle with this one, so its own default would otherwise
// replace the recorder given it here.
// A text field keeps its own undo first: its keydown is never taken. Only when the field reports nothing to undo (no
// historyUndo or historyRedo beforeinput, nor input, by the next frame) does the app take a step.
export function bindUndo():void{
 recordEditorSaves(undoable);recordDiscards(recordDiscard);
 // A redraw on the drop can remove the dragged row before its dragend, so the drop and the next press end it too.
 document.addEventListener('dragstart',()=>{dragging=true;},true);for(const end of ['dragend','drop','pointerdown'])document.addEventListener(end,()=>{dragging=false;},true);
 bound=true;
 document.addEventListener('beforetoggle',e=>{const menu=e.target as HTMLElement;if(menu.id==='native-toolbar-overflow'&&(e as ToggleEvent).newState==='open')refreshMenu(menu);},true);
 document.addEventListener('click',e=>{
  const target=e.target as Element,list=document.querySelector('#property-overflow:not([hidden])>.task-overflow');
  if(list&&target.closest('#task-more'))refreshMenu(list);
  const item=target.closest<HTMLElement>('[data-history]');if(!item)return;
  // The menu closes first: Undo waits while a popover is open, and a redraw would open the task's menu again.
  if(item.closest('#property-overflow'))document.getElementById('task-more')?.click();
  const popover=item.closest<HTMLElement>('[popover]');if(popover?.matches(':popover-open'))popover.hidePopover();
  const choice=item.dataset.history;if(choice==='shake')void enableShake();else void go(choice==='redo'?'redo':'undo');
 });
 let waiting:object|null=null;
 const handled=(e:Event)=>{if(/^history(Undo|Redo)$/.test((e as InputEvent).inputType??''))waiting=null;};
 document.addEventListener('beforeinput',handled,true);document.addEventListener('input',handled,true);
 window.addEventListener('keydown',event=>{
  const direction=undoShortcut(event);if(!direction||!local||held()||document.designMode.toLowerCase()==='on')return;
  if(!event.composedPath().some(editable)){event.preventDefault();void go(direction);return;}
  const mine={};waiting=mine;
  requestAnimationFrame(()=>{if(waiting===mine){waiting=null;void go(direction);}});
 });
 // A shake in a text field is iOS's own Undo Typing.
 bindShake(()=>{if(!editable(document.activeElement))void go('undo');});
}
