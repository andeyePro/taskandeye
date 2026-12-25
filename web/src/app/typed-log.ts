import{logProblem}from'../hosted/problem-log';
import{putBack,readTyped,typing,unproved,writeTyped,type Typed,type TypedField}from'../typed-log';
import{backgroundRender,commit,draftBuffers,local,messageKey,onSaved,pendingWrites,saveFailure,selected,storedWorkspace}from'./state';
import{onReverted,saveLeftDraft,taskEditorDraftHolds}from'./task-editor';
// Each page's own record of what is typed in the title, the notes and the message box (../typed-log.ts). Written in the key press
// itself, before any other code hears of it, so a redraw, a slow or refused save, a reload or a crash leaves it there.
const page=crypto.randomUUID(),mine=new Map<string,Typed>();
// Long enough for a draft to be saved in the ordinary way before its lines are looked for, and for another page that is only slow.
export const typedTiming={settled:6000,others:20000};
const OLD=30*86400000;
const write=():void=>writeTyped(page,[...mine.values()],localStorage);
export function noteTyped(field:TypedField,task:string,was:string,now:string):void{
 const key=JSON.stringify([field,local.workspace.id,task]),e=typing(mine.get(key)??{workspace:local.workspace.id,task,field,lines:[],at:0},was,now,Date.now());
 if(e.lines.length)mine.set(key,e);else mine.delete(key);
 again=0;write();look(typedTiming.settled+100);
}
// Taken away on purpose: a message sent through an agent's connection, a draft reverted.
export function forgetTyped(fields:readonly TypedField[],task:string):void{for(const f of fields)mine.delete(JSON.stringify([f,local.workspace.id,task]));write();}
// Signed out: nothing typed stays behind.
export function forgetAllTyped():void{mine.clear();for(const other of readTyped(localStorage).keys())writeTyped(other,[],localStorage);}
// Lines seen in the workspace as this device stores it are proved, and leave the record.
function prove():void{
 let changed=false;
 for(const[key,e]of mine){if(e.workspace!==storedWorkspace().id)continue;const left=unproved(storedWorkspace(),e);if(left?.length===e.lines.length)continue;changed=true;if(left?.length)mine.set(key,{...e,lines:left});else mine.delete(key);}
 if(changed)write();
}
const inDraft=(e:Typed,line:string):boolean=>e.field==='message'?!!draftBuffers.get(messageKey(e.workspace,e.task))?.text.includes(line.trim()):taskEditorDraftHolds(e.task,line.trim());
const typingIn=(e:Typed):boolean=>{const f=document.activeElement;return e.field==='message'?(f as HTMLElement|null)?.closest?.<HTMLElement>('#message-form')?.dataset.conversationTask===e.task:selected===e.task&&f?.id===(e.field==='title'?'edit-title':'edit-context');};
// again: looks since the last key, each later than the one before, so a page left alone goes quiet.
let timer:ReturnType<typeof setTimeout>|undefined,looking=false,again=0;
function look(after:number):void{clearTimeout(timer);timer=setTimeout(()=>void settle(),after);}
// Every line, of this page or one that has gone, that is in neither the workspace nor a draft goes back in.
async function settle(before=''):Promise<void>{
 if(looking||!local)return;looking=true;
 try{
  prove();const now=Date.now(),lost:{owner:string;e:Typed}[]=[],left=new Set<string>();let waiting=false;
  const missing=(e:Typed)=>(unproved(storedWorkspace(),e)??[]).filter(line=>!inDraft(e,line));
  for(const e of mine.values())if(e.workspace===local.workspace.id){if(now-e.at<typedTiming.settled||pendingWrites||saveFailure||typingIn(e))waiting=true;else if(missing(e).length)lost.push({owner:page,e});else{waiting=true;if(e.field!=='message')left.add(e.task);}}
  for(const[owner,list]of readTyped(localStorage)){
   if(owner===page)continue;const kept:Typed[]=[];
   for(const e of list){
    if(e.workspace!==local.workspace.id){if(now-e.at<OLD)kept.push(e);continue;}
    const lines=unproved(storedWorkspace(),e);if(!lines?.length)continue;
    kept.push({...e,lines});if(owner!==before&&now-e.at<typedTiming.others){waiting=true;continue;}
    if(missing(e).length)lost.push({owner,e});else{waiting=true;if(e.field!=='message')left.add(e.task);}
   }
   // A page still open writes its own record again with its next key; one that has gone never will.
   if(owner===before||list.every(e=>now-e.at>=typedTiming.others))writeTyped(owner,kept,localStorage);
  }
  for(const id of left)saveLeftDraft(id);
  if(lost.length){
   let back=0;
   await commit(current=>{back=0;for(const{e}of lost){const lines=(unproved(current.workspace,e)??[]).filter(line=>!inDraft(e,line));if(lines.length){putBack(current.workspace,e,lines);back+=lines.length;}}return back?{...current,dirty:true}:null;},true);
   prove();backgroundRender();waiting=true;
   if(back)logProblem(`Words typed here were not where they should be, so they were put back: ${back} ${back===1?'line':'lines'}.`,lost.map(x=>`${x.owner===page?'this page':'a page closed or reloaded'}, ${x.e.field}`).join('; '));
  }
  if(waiting)look(typedTiming.settled*2**Math.min(again++,6));
 }catch(e){console.error(e);look(typedTiming.others);}finally{looking=false;}
}
const FIELD:Record<string,TypedField>={'edit-title':'title','edit-context':'notes','message-draft':'message'};
const last=new WeakMap<Element,string>(),fieldOf=(t:EventTarget|null)=>t instanceof HTMLTextAreaElement&&FIELD[t.id]&&!t.closest('#outline-birth')?t:null;
export function startTypedLog():void{
 // This tab's page before a reload has gone, so what it left is looked at once.
 const TAB='taskandeye-typed-page';let before='';try{before=sessionStorage.getItem(TAB)??'';sessionStorage.setItem(TAB,page);}catch{/* Then it waits as another page's does. */}
 document.addEventListener('focusin',e=>{const f=fieldOf(e.target);if(f)last.set(f,f.value);},true);
 document.addEventListener('input',e=>{
  const f=fieldOf(e.target);if(!f||!local)return;const was=last.get(f)??f.defaultValue,task=f.id==='message-draft'?f.form?.dataset.conversationTask??f.dataset.conversationTask:selected;last.set(f,f.value);
  if(task)noteTyped(FIELD[f.id]!,task,was,f.value);
 },true);
 onReverted(id=>forgetTyped(['title','notes'],id));onSaved(prove);void settle(before);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){again=0;look(0);}});
}
