import{hideAiFor}from'../hide-ai';
import{FLAT_ORDERS,type FlatOrder,type Order}from'../orders';
import{count,spent}from'../busy';
import{trueNow}from'../clock';
import{stampEdits}from'../edit-times';import{stampHandovers}from'../handovers';
import{captureNativeActivation,guardNativeActivation}from'../native-activation';
import{CompletionRevisions,type CompletionPreview}from'../completion';
import{mergeOntoStored,tabCopy}from'../conflicts';
import{copyRecord,keepUnchanged}from'../copy-record';
import{loadCore}from'../core';
import{type ArchivePreview}from'../lifecycle';
import{type Task,type Workspace,upgradeWorkspaceEdit,keepDeclaredFeatures}from'../model';
import{shortTaskLink}from'../navigation';
import{titleNamesTask}from'../window-title';
import{openEntry}from'./task-history';
import{type SearchSource,occurrenceWindow}from'../search-occurrences';
import{COMPLETED_TODAY,type CompletedWindow}from'../completed-window';
import{NO_PEOPLE_FILTER,type PeopleFilter}from'../outline-filters';
import{DEFAULT_SEARCH,type OutlineStatus,type SearchOptions}from'../search-policy';
import{type Local,type TaskEditWrite,SaveConflict,StorageStalled,WorkspaceReplaced,dropHeldTab,heldTabs,holdTab,newestCopies,copyLocal,storageTiming,deviceIdentity,equalRecord,openStored,read,write,writeTaskEditRecord}from'../storage';
export let local: Local;
hideAiFor(()=>local?.workspace);
export let browserDeviceId:string;
export let timerView=crypto.randomUUID();
// Runtime identity changes only after a whole-workspace replacement persists.
export let workspaceView=crypto.randomUUID();
export function requireWorkspaceView(expected:string):void {if(expected!==workspaceView)throw new Error('The workspace was replaced before this action could save. Review the current workspace and try again.');}
export let taskLifecycleIntent:{kind:'abandon'|'archive'|'restore'|'delete';taskId:string;view:string;workspaceId:string;archive?:ArchivePreview;completion?:CompletionPreview}|null=null;
export function setTaskLifecycleIntent(v:typeof taskLifecycleIntent):void{taskLifecycleIntent=v;}
export function lifecycleView(w:Workspace,current=local):Workspace {
  const queue=current.parentReviewQueue;if(!queue||queue.workspaceId!==w.id||!queue.ids.length)return w;
  return {...w,parentReviewQueue:[...new Set([...(w.parentReviewQueue??[]),...queue.ids])]};
}
let completionRevisions=new CompletionRevisions();
export const taskEditToken=(id:string):string=>completionRevisions.editToken(local.workspace,id);
export const taskEditDisplay=new Map<string,{title:string;context:string}>();
export let taskEditorSaving=false;
export function setTaskEditorSaving(value:boolean):void{taskEditorSaving=value;}
export let completionIntent:CompletionPreview|null=null;
export function setCompletionIntent(v:typeof completionIntent):void{completionIntent=v;}
export let selected: string | null = null;
export function setSelected(v:typeof selected):void{if(v!==raisedByNext)raisedByNext=null;selected=v;}
// The task Next has just brought forward for an agent that has not answered (nextReady's raised), for its ⓘ; selecting any other
// task ends it, so the same task opened by hand later has none.
export let raisedByNext:string|null=null;
export function setRaisedByNext(v:typeof raisedByNext):void{raisedByNext=v;}
export let searchQuery = '';
export function setSearchQuery(v:typeof searchQuery):void{searchQuery=v;}
export let searchWithin:string|null=null;
// Beta: with nothing typed, the search follows the selected task (its subtree is the scope); the ✕ lifts that until the selection changes.
// Once a query is typed the scope stays put, so choosing a result does not shrink the list it came from.
let searchScopeOff:string|null=null;
export function followSelection():void{
 
 if(searchScopeOff!==null&&searchScopeOff!==selected)searchScopeOff=null;
 if(!searchQuery.trim())searchWithin=searchScopeOff===null?selected:null;
}
export function dismissSearchScope():void{searchScopeOff=selected;searchWithin=null;}
export let searchFilters:SearchOptions={...DEFAULT_SEARCH};
export function setSearchFilters(v:typeof searchFilters):void{searchFilters=v;}
// The beta sidebar opens on Open tasks; a reveal still widens it to All.
export let outlineStatus:OutlineStatus='not-completed';
let narrowed:'completed-today'|'review'|FlatOrder|null=null;
type OutlineMode=OutlineStatus|'completed-today'|'review'|FlatOrder;
const isFlat=(v:unknown):v is FlatOrder=>FLAT_ORDERS.includes(v as FlatOrder);
const ORDER_KEY='taskandeye-list-order-v1';
let treeMode:OutlineMode='not-completed';
try{const kept=localStorage.getItem(ORDER_KEY);if(isFlat(kept))narrowed=kept;}catch{/* The Tree. */}
export const outlineOrder=():Order=>isFlat(narrowed)?narrowed:'tree';
export function setOutlineOrder(order:Order):void{
 setOutlineStatus(order==='tree'?treeMode:order);
 try{if(order==='tree')localStorage.removeItem(ORDER_KEY);else localStorage.setItem(ORDER_KEY,order);}catch{/* Kept for this page. */}
}
// The Priority list's sums, off until its menu shows them, kept on this device.
const SUMS_KEY='taskandeye-priority-sums-v1';
export let prioritySums=false;
try{prioritySums=localStorage.getItem(SUMS_KEY)==='on';}catch{/* Off. */}
export function setPrioritySums(on:boolean):void{prioritySums=on;try{localStorage.setItem(SUMS_KEY,on?'on':'off');}catch{/* Kept for this page. */}}
export const outlineMode=():OutlineMode=>narrowed??outlineStatus;
// Completed today's time window, kept in this page's memory like the view itself.
export let completedWindow:CompletedWindow=COMPLETED_TODAY;
export function setCompletedWindow(v:CompletedWindow):void{completedWindow=v;}
// Beta Set by and Assigned to (outline-filters.ts), kept in this page's memory like the view itself. Unlike the view they
// outlast Next and a cleared search; a replaced workspace or Show in outline clears them.
export let peopleFilter:PeopleFilter=NO_PEOPLE_FILTER;
export function setPeopleFilter(v:PeopleFilter):void{peopleFilter=v;}
export function setOutlineStatus(v:OutlineMode):void{if(!isFlat(v)){if(v!=='review')treeMode=v;try{localStorage.removeItem(ORDER_KEY);}catch{/* Kept for this page. */}}narrowed=v==='completed-today'||v==='review'||isFlat(v)?v:null;outlineStatus=v==='completed-today'?'completed':v==='review'||isFlat(v)?'not-completed':v;}
export function resetSearchView():void{outlineStatus='not-completed';treeMode=outlineStatus;if(!isFlat(narrowed))narrowed=null;searchQuery='';searchWithin=null;searchScopeOff=null;searchFilters={...DEFAULT_SEARCH};resetOccurrences();for(const[id,value]of[['search',''],['search-scope','all'],['search-author','any']]){const input=document.getElementById(id)as HTMLInputElement|HTMLSelectElement|null;if(input)input.value=value;}}
export let renderedHash: string | null = null;
export function setRenderedHash(v:typeof renderedHash):void{renderedHash=v;}
export let conversationTask = '';
export function setConversationTask(v:typeof conversationTask):void{conversationTask=v;}
export let conversationPage = -1;
export function setConversationPage(v:typeof conversationPage):void{conversationPage=v;}
export let showArchived = false;
export function setShowArchived(v:typeof showArchived):void{showArchived=v;}
export let activeEdit: {workspaceId:string;taskId:string;id:string} | null = null;
export function setActiveEdit(v:typeof activeEdit):void{activeEdit=v;}
export let activeHistory: {workspaceId:string;taskId:string;id:string} | null = null;
export function setActiveHistory(v:typeof activeHistory):void{activeHistory=v;}
export let historyPage = -1;
export function setHistoryPage(v:typeof historyPage):void{historyPage=v;}
export let saveQueue: Promise<void> = Promise.resolve();
// The hosted shell (app/hosted.ts) hears each saved change, so the cloud icon shows it waiting before it is sent.
const saves=new Set<()=>void>(),saved=():void=>{for(const heard of saves)heard();};
export function onSaved(heard:()=>void):void{saves.add(heard);}
// app.ts hears a stored record this build cannot read, as one a newer release saved (app/newer-build.ts).
let unreadable=(_:unknown):void=>{};
export function onUnreadableSave(heard:(e:unknown)=>void):void{unreadable=heard;}
export let saveFailure: unknown = null;
export let pendingWrites = 0;
// A change shown and about to be saved counts as one saving. Returns what ends that.
export function holdWrite():()=>void{let over=false;pendingWrites++;return()=>{if(!over){over=true;pendingWrites--;}};}
// The workspace as this tab last saved or read it. A failed save leaves its change only in local.
let savedWorkspace:Workspace|null=null;
export const storedWorkspace=():Workspace=>savedWorkspace??local.workspace;
// Whether reloading now would lose a change: a write still under way, or a failed save whose change kept on screen is more
// than the message drafts given, which the caller holds through the reload.
export function unsavedBeyondDrafts(drafts:readonly{workspaceId:string;taskId:string}[]):boolean{
  if(pendingWrites>0)return true;if(!saveFailure)return false;if(!savedWorkspace)return true;
  const held=new Set(drafts.filter(d=>d.workspaceId===local.workspace.id).map(d=>d.taskId)),bare=(w:Workspace)=>JSON.stringify({...w,drafts:(w.drafts??[]).filter(d=>!held.has(d.taskId))});
  return bare(savedWorkspace)!==bare(local.workspace);
}
export let core: Awaited<ReturnType<typeof loadCore>>;
// The saved record as commit gives it back, the caller's own to change. Few look at its workspace, so it is copied when one does.
function handed(l:Local):Local{
  const from=l.workspace,out=copyLocal({...l,workspace:null as unknown as Workspace});let own:Workspace|undefined;
  return Object.defineProperty(out,'workspace',{enumerable:true,configurable:true,get:()=>own??=copyRecord(from),set:(w:Workspace)=>{own=w;}});
}
// Serialize every mutation, outbox save and acknowledgment. Candidate state is
// retained in memory on save failure, so portable export can still rescue edits.
export function commit(transform: (current: Local) => Local | null, publishAfterSave = false, options:{view?:string;replaceWorkspace?:boolean;keepView?:boolean;restoring?:boolean;timerForeignResolution?:boolean;taskEdit?:TaskEditWrite;nativeActivation?:symbol;agents?:boolean;undo?:boolean}={}): Promise<Local> {
  const nativeActivation=captureNativeActivation(local.workspace.id,workspaceView);
  pendingWrites++;
  const job = saveQueue.then(async () => {
    if(options.view)requireWorkspaceView(options.view);
    const priorScope=JSON.stringify([local.syncScope??null,local.workspace.id]);
    let first:{on:Workspace;made:Workspace}|null=null;
    for(let attempt=1;;attempt++){
      const began=performance.now();
      const priorTimer=JSON.stringify(local.workspace.timer);
      const before=local;
      let candidate:Local|null;
      try{candidate=transform(copyLocal(local));}
      // The other tab's save left the change nothing to be made on, as a task it deleted: made here already, it merges as
      // another device's would.
      catch(e){if(!first||publishAfterSave)throw e;candidate={...mergeOntoStored(first.on,first.made,local),dirty:true};}
      if (!candidate) return handed(local);
      guardNativeActivation(local.workspace,candidate.workspace,workspaceView,nativeActivation,options.nativeActivation,options.replaceWorkspace);
      // The beta stops or switches a timer started on another device with one press, like its own: the run keeps its device,
      // its time is recorded once under that run, and a merge settles a second end for it (merge.ts oneTimer).
      
      if(!options.replaceWorkspace&&!options.restoring&&!options.agents&&candidate.workspace.id===local.workspace.id&&candidate.syncVersion===local.syncVersion){
        // Undo puts a handover back as it was, or takes it away: it gives nothing anew.
        const at=trueNow();if(!options.undo)stampHandovers(local.workspace,candidate.workspace,at);stampEdits(local.workspace,candidate.workspace,at);
      }
      if(options.replaceWorkspace)delete candidate.parentReviewQueue;
      // Checked here, so not again as the write begins; the write checks it once more as it is stored.
      const upgraded=upgradeWorkspaceEdit(local.workspace,options.replaceWorkspace&&!options.restoring?keepDeclaredFeatures(local.workspace,candidate.workspace):candidate.workspace,options.restoring,true);
      if(upgraded!==candidate.workspace&&!equalRecord(upgraded,candidate.workspace)){candidate.workspace=upgraded;candidate.dirty=true;}
      if(candidate.workspace.id===local.workspace.id)candidate.workspace=keepUnchanged(local.workspace,candidate.workspace,equalRecord);
      candidate.generation = local.generation;
      // No other mutation runs until this queued write finishes. Retain the
      // candidate even on storage failure so an export includes the unsaved edit.
      const timerChanged=priorTimer!==JSON.stringify(candidate.workspace.timer);
      if (!publishAfterSave) {completionRevisions.publish(local.workspace,candidate.workspace);local = candidate;if(timerChanged)timerView=crypto.randomUUID();}
      const replacing=!!options.restoring||!!options.replaceWorkspace&&!options.keepView;
      // The new marker is this tab's only once the write has landed: a refused replacing write leaves the record, and this tab, on the old one.
      const written=replacing?{...candidate,replacement:crypto.randomUUID()}:candidate;
      try { if(replacedElsewhere)throw new WorkspaceReplaced();const writing=write(written,options.restoring,options.taskEdit,replacing,written.workspace);count('save');spent(performance.now()-began);const generation = await writing; if(publishAfterSave)completionRevisions.publish(local.workspace,candidate.workspace);local = { ...written, generation };savedWorkspace=local.workspace;if(publishAfterSave&&timerChanged)timerView=crypto.randomUUID();if(options.replaceWorkspace&&!options.keepView){taskEditDisplay.clear();completionRevisions=new CompletionRevisions();resetSearchView();workspaceView=crypto.randomUUID();peopleFilter=NO_PEOPLE_FILTER;activeEdit=null;activeHistory=null;conversationTask='';conversationPage=-1;historyPage=-1;completionIntent=null;} clearFailure(); }
      catch (e) {
        let problem=e??new Error('Local save failed.');
        if(e instanceof SaveConflict){
          // The caller catches up with the other tab's drafts and makes the change again (task-editor.ts afterOtherTab).
          if(e.record==='task-edits'){local=before;throw e;}
          const taken=e instanceof WorkspaceReplaced?'replaced':await takeStored(before).catch(problem=>{unreadable(problem);return'unread' as const;});
          if(taken==='replaced'){
            const synced=(l:Local)=>JSON.stringify([l.syncVersion,l.syncScope??null,l.outgoing?.operationId??null]);
            if(replacing||options.agents||options.replaceWorkspace||options.taskEdit?.source||synced(candidate)!==synced(before)){local=before;throw new WorkspaceReplaced();}
            local=candidate;if(options.taskEdit)await writeTaskEditRecord(options.taskEdit.scope,options.taskEdit.value,options.taskEdit.expected);
            await keepApart();return handed(local);
          }
          if(taken==='unread')local=publishAfterSave?before:candidate;
          else{
            if(options.replaceWorkspace||options.restoring)throw e;
            first??={on:before.workspace,made:candidate.workspace};
            if(attempt<SAVE_TRIES){await pause(attempt);continue;}
            if(!publishAfterSave)local=mergeOntoStored(first.on,first.made,local);
          }
          if(!publishAfterSave)problem=new StorageStalled(OTHER_TAB_BUSY);
        }
        // Recovery rolls back both scopes and keeps its canonical candidate private. A refused save that published nothing
        // leaves nothing unsaved on screen, so it does not hold this tab's later saves.
        if((!publishAfterSave||!options.taskEdit?.source)&&!(publishAfterSave&&problem instanceof SaveConflict))saveFailure=problem;
        if(saveFailure instanceof StorageStalled)retryLater();
        throw problem;
      }
      break;
    }
    if(JSON.stringify([local.syncScope??null,local.workspace.id])!==priorScope)await rescope();
    saved();
    return handed(local);
  }).finally(() => { pendingWrites--; });
  saveQueue = job.then(() => {}, () => {});
  return job;
}
// Each refused try means another tab's save landed, so the tries end when the others pause; the waits differ by tab.
const SAVE_TRIES=40,OTHER_TAB_BUSY='Not saved yet: another tab is saving too. Your work is on screen and this page keeps trying.';
const pause=(tries:number):Promise<void>=>tries<3?Promise.resolve():new Promise(resolve=>setTimeout(resolve,Math.random()*Math.min(20*tries,400)));
const recovered=new Set<()=>void>();
// Told when a change that a save failed to store has landed after all, whatever that save failed of.
export function onStorageRecovered(listener:()=>void):void{recovered.add(listener);}
function clearFailure():void{const was=saveFailure;saveFailure=null;if(was)for(const l of recovered)l();}
// Storage that stayed unavailable past its bounded retries is tried again until it answers, as well as on every return to the page.
let retryTimer:ReturnType<typeof setTimeout>|undefined;
function retryLater():void{clearTimeout(retryTimer);retryTimer=setTimeout(()=>{void retrySave().finally(()=>{if(saveFailure instanceof StorageStalled)retryLater();});},storageTiming.retryEvery);}
// A failed save leaves its change only on screen: write it again before a sync, when the page is hidden and when it is
// back, onto another tab's newer save where there is one.
export async function retrySave():Promise<void>{
 await saveQueue;
 if(saveFailure instanceof StorageStalled&&await adoptLanded())return;
 if(saveFailure)await commit(current=>current).catch(()=>{});
}
// A save reported as stalled (a phone resuming) that had in fact landed: the record is this tab's own, one generation on, so
// the tab carries on from it and the failure ends. Without this its next save is refused as another tab's newer one, and so
// is every save after, until the page is reloaded. Anything else stored is left to the ordinary retry and its refusal.
async function adoptLanded():Promise<boolean>{
 const stored=await read().catch(()=>null);
 if(!stored||stored.generation!==local.generation+1||apart(stored)||!equalRecord(stored.workspace,local.workspace))return false;
 local={...local,generation:stored.generation};savedWorkspace=local.workspace;clearFailure();return true;
}
export async function adoptNewerSave():Promise<boolean>{
 pendingWrites++;
 const job=saveQueue.then(async()=>{
  if(saveFailure instanceof StorageStalled)await adoptLanded();
  const taken=await takeStored(local).catch(e=>{unreadable(e);return'unread' as const;});
  if(rescoped)await rescope();
  return taken==='taken';
 }).finally(()=>{pendingWrites--;});
 saveQueue=job.then(()=>{},()=>{});const taken=await job;
 if(taken&&saveFailure)await retrySave();
 return taken;
}
// Another tab replaced the workspace: what this tab shows and does is of the one before, so nothing here goes onto it.
// Its broadcast can come late or not at all; the record's replacement marker, changed by that write, says so too.
let replacedElsewhere=false,heardReplaced=():void=>{};
export function onReplacedElsewhere(heard:()=>void):void{heardReplaced=heard;}
export function noteReplacedElsewhere():void{if(replacedElsewhere)return;replacedElsewhere=true;heardReplaced();}
// Such a tab sends nothing and applies nothing of an agent's: what it holds is not what the device holds.
export const isReplaced=():boolean=>replacedElsewhere;
// Signing the same workspace in or out keeps it; another account's is another workspace.
const apart=(stored:Local):boolean=>stored.workspace.id!==local.workspace.id||(stored.replacement??null)!==(local.replacement??null)||!!stored.syncScope&&!!local.syncScope&&stored.syncScope!==local.syncScope;
// Set where another tab signed this workspace in or out: the task drafts are then another record's, which the fields on
// screen must write to.
let rescoped=false;
async function rescope():Promise<void>{const elsewhere=rescoped;rescoped=false;await workspaceReady(elsewhere);if(elsewhere)render();}
async function takeStored(held:Local):Promise<'same'|'taken'|'replaced'>{
 if(replacedElsewhere)return'replaced';
 const stored=await read();
 if(stored&&apart(stored)){noteReplacedElsewhere();return'replaced';}
 if((stored?.generation??0)===held.generation){local=held;return'same';}
 // Site data cleared under the open page: what it holds is all there is, and is written again.
 if(!stored){local={...held,generation:0};return'taken';}
 const unsaved=savedWorkspace!==held.workspace&&!equalRecord(savedWorkspace,held.workspace),next=unsaved?mergeOntoStored(savedWorkspace!,held.workspace,stored):stored;
 completionRevisions.publish(local.workspace,next.workspace);if(JSON.stringify(local.workspace.timer)!==JSON.stringify(next.workspace.timer))timerView=crypto.randomUUID();
 if((stored.syncScope??null)!==(held.syncScope??null))rescoped=true;
 local=next;savedWorkspace=stored.workspace;if(next===stored)clearFailure();
 return'taken';
}
// What this tab had not saved when another replaced the workspace goes into Saved conflict copies, beside what it last
// saved. One copy, made again as more comes in (a draft still waiting for a pause in typing).
let keptCopy='',kept:Workspace|null=null;
async function keepApart():Promise<void>{
 for(let tries=1;savedWorkspace&&!equalRecord(kept??savedWorkspace,local.workspace);tries++){
  const stored=await read();if(!stored)throw new Error('This device’s saved data is gone. Your work is still on screen.');
  const copy=tabCopy(savedWorkspace,local.workspace,savedWorkspace,local.syncVersion);
  try{await write({...stored,recoveries:newestCopies([...(stored.recoveries??[]).filter(r=>r.id!==keptCopy),copy])});keptCopy=copy.id;kept=local.workspace;break;}
  catch(e){if(!(e instanceof SaveConflict)||tries>=SAVE_TRIES){saveFailure=e;throw e;}await pause(tries);}
 }
 clearFailure();
}
// Whether anything had to be kept so.
export async function keepUnsavedApart():Promise<boolean>{
 pendingWrites++;const job=saveQueue.then(keepApart).finally(()=>{pendingWrites--;});saveQueue=job.then(()=>{},()=>{});await job;return !!keptCopy;
}
// Conversation callers invoke this before awaiting; the queued transform cannot
// cross a persisted replacement, even when all portable IDs remain identical.
export function viewCommit(transform:(current:Local)=>Local|null,publishAfterSave=false):Promise<Local>{return commit(transform,publishAfterSave,{view:workspaceView});}
export async function changed(mutate: (w: Workspace, t: Task | undefined) => void, renderAfter = true, publishAfterSave = false): Promise<void> {
  const id=selected,workspaceId=local.workspace.id,view=workspaceView;
  await commit(current=>{
    const task=current.workspace.tasks.find(t=>t.id===id);
    if(current.workspace.id!==workspaceId || (id!==null&&!task))throw new Error('This task is no longer available in the workspace. Review it before editing.');
    mutate(current.workspace,task);return {...current,dirty:true};
  },publishAfterSave,{view});
  if (renderAfter) render();
}
export const task = (): Task | undefined => local.workspace.tasks.find(t => t.id === selected);
// browse: a row reached by browsing the outline, which does not fill the history (task-history.ts).
export function selectTask(id: string, messageId?: string, browse=false): void {
  completionIntent=null;
  const from=selected;setSelected(id);revealOutline=true;
  openEntry(from,id,shortTaskLink(local.workspace,id,messageId,titleNamesTask()),browse);
  render();
}
export function resetSelection(): void {
  completionIntent=null;
  setSelected(null);
  history.replaceState(history.state,'',location.pathname+location.search);
}
export let occurrenceScope='';
export function setOccurrenceScope(v:typeof occurrenceScope):void{occurrenceScope=v;}
export let occurrenceInput:SearchSource[]=[];
export function setOccurrenceInput(v:typeof occurrenceInput):void{occurrenceInput=v;}
export let occurrenceIndex=0;
export function setOccurrenceIndex(v:typeof occurrenceIndex):void{occurrenceIndex=v;}
export let occurrenceActive:ReturnType<typeof occurrenceWindow>['active']=null;
export function setOccurrenceActive(v:typeof occurrenceActive):void{occurrenceActive=v;}
export let revealOutline=false;
export function setRevealOutline(v:typeof revealOutline):void{revealOutline=v;}
export function resetOccurrences():void {occurrenceScope='';occurrenceInput=[];occurrenceIndex=0;occurrenceActive=null;}
export let render:()=>void=()=>{};
export let backgroundRender:()=>void=()=>render();
// An agent's ring appearing or going: drawn at once, not after the typing pause, since the redraw keeps the field typed in.
export let ringRender:(ending?:boolean)=>void=()=>render();
// An agent's reply arriving: drawn at once, but not over a control the person has open (open-control-hold.ts).
export let arrivalRender:()=>void=()=>render();
export function setRender(f:()=>void,background:()=>void=f,rings:(ending?:boolean)=>void=background,arrivals:()=>void=f):void{render=f;backgroundRender=background;ringRender=rings;arrivalRender=arrivals;}
// Resolves when the current workspace's device drafts have been read, so its first render is complete.
// `elsewhere`: another tab moved it to other drafts.
let workspaceReady:(elsewhere:boolean)=>Promise<void>=()=>Promise.resolve();
export function setWorkspaceReady(f:(elsewhere:boolean)=>Promise<void>):void{workspaceReady=f;}
export async function loadState():Promise<void>{
 [core, local, browserDeviceId] = await Promise.all([loadCore(), openStored(), deviceIdentity()]);savedWorkspace=local.workspace;
 const held=await heldTabs().catch(()=>[]);
 for(const {key,value} of held){
  try{
   await commit(current=>value.workspace.id===current.workspace.id&&(value.replacement??null)===(current.replacement??null)?mergeOntoStored(value.saved,value.workspace,current)
    :{...current,recoveries:newestCopies([...current.recoveries??[],tabCopy(value.saved,value.workspace,value.saved,0)])},true);
   await dropHeldTab(key);
  }catch(e){console.error(e);}
 }
}
export async function holdUnsaved():Promise<void>{
 if(savedWorkspace&&!equalRecord(savedWorkspace,local.workspace))await holdTab({saved:savedWorkspace,workspace:local.workspace,...(local.replacement?{replacement:local.replacement}:{})});
}
// Saves message drafts still waiting to be (conversation.ts), before an edit that takes their task away.
export let saveDrafts:()=>Promise<void>=()=>Promise.resolve();
export function setDraftSave(f:()=>Promise<void>):void{saveDrafts=f;}
export const draftBuffers = new Map<string,{text:string;sequence:number;over?:string;failed?:boolean}>();
export const editKey=(workspaceId:string,messageId:string,view=workspaceView):string=>JSON.stringify(['edit',workspaceId,messageId,view]);
export const messageKey=(workspaceId:string,taskId:string,view=workspaceView):string=>JSON.stringify(['message',workspaceId,taskId,view]);
export let showArchivedBranches=false;
export function setShowArchivedBranches(v:typeof showArchivedBranches):void{showArchivedBranches=v;}

// Whether the exact prepared write landed. Anything else stored is another tab's later save, which this tab takes up: a batch
// looks for each reply in the workspace again before it sends it, so none goes twice.
export function recoverPreparedWrite(view:string,before:Local,prepared:Local):Promise<'saved'|'absent'>{
 pendingWrites++;
 const job=saveQueue.then(async()=>{
  requireWorkspaceView(view);
  const stored=await openStored();requireWorkspaceView(view);
  if(JSON.stringify(stored)===JSON.stringify({...prepared,generation:before.generation+1})){completionRevisions.publish(local.workspace,stored.workspace);local=stored;savedWorkspace=local.workspace;saveFailure=null;return'saved' as const;}
  await takeStored(local);if(savedWorkspace===local.workspace)clearFailure();
  return'absent' as const;
 }).finally(()=>{pendingWrites--;});
 saveQueue=job.then(()=>{},()=>{});return job;
}
