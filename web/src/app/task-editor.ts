import{typingPause}from'../gather';
import{applyOutlineBirth,enterPlace,outlineGraph,type OutlineBirth}from'./outline-keyboard';
import{draftReviewDiff}from'../draft-review';
import{submitNativeControl}from'./native-control';
import{inNativeMode,nativeNodeHead,submitNativeCommand}from'./native-owner';
import{bindTextareaField}from'../textarea-fields';
import{textareaText}from'../textarea-source';
import{COPY_ICON,notesHtml}from'../native-inline';
import{guideHtml}from'./guide';
import{orderedJSON}from'../ordered-json';
import{isPrimaryShortcut}from'../keyboard-shortcuts';
import{advanceDeviceCapture,applyDeviceCapture,captureWasCommitted,prepareDeviceCapture,updateDeviceCapture,type DeviceCaptureDraft}from'../device-capture';
import{applyTaskEdit,discardTaskEdit,createTaskEdit,draftAssignee,emptyTaskEdits,rebaseOnSaved,keepLine,keptNote,mergeDraft,parseTaskEdits,taskEditStoreVersion,reviewTaskEdit,taskEditBase,taskEditChanged,taskEditStale,taskEditReviewChanges,type TaskEditDraft,type TaskEditStore}from'../task-edits';
import{SaveConflict,readTaskEditRecord,writeTaskEditRecord,type Local}from'../storage';
import{joinText}from'../text-merge';
import{drawn,lastShown,shows,writtenElsewhere}from'./typed-over';
import type{Task,Workspace}from'../model';
import{escapeHtml as esc}from'../plain-links';
import{AGENT_PERSONAS,agentOf,personaName,taskAssignee}from'../agent-exchange';
import{connectedPersonas}from'./agent-connections';
import{backgroundRender,commit,completionIntent,local,render,requireWorkspaceView,saveFailure,saveQueue,searchQuery,selected,setTaskEditorSaving,taskEditorSaving,taskEditDisplay,taskEditToken,workspaceView}from'./state';
import{error,message,noticeVersion}from'./dom';
import{listSoon,refreshBreadcrumb}from'./outline';
import{searchNeedle}from'../search-occurrences';

type Session={scope:string;workspaceId:string;store:TaskEditStore;loaded:boolean;seen:boolean;raw:unknown;readError:string;writeError:string;queue:Promise<void>;ready:Promise<void>;saving:boolean};
const sessions=new Map<string,Session>();
const bases=new Map<string,{view:string;token:string}>();
let quietSaving=false;
let lastEditorField:'title'|'context'='title';
let editorVisit=0;const typedVisit=new Map<string,string>();
// The undo history (app/undo.ts) puts itself here, so these saves, and the outline's indent and outdent, join it without
// importing it: the editor's unit tests (task-editor-autosave, editor-revert-parity, outline-create) stub each of its imports.
type Recorder=(label:string,target:string,transform:(current:Local)=>Local|null,options:{publish:boolean;commit:Parameters<typeof commit>[2];visit?:string;without?:(before:Workspace)=>void})=>Promise<Local>;
export let recorded:Recorder=(_label,_target,transform,options)=>commit(transform,options.publish,options.commit);
export function recordEditorSaves(recorder:Recorder):void{recorded=recorder;}
export const captureDraftBuffers=new Map<string,{scope:string;workspaceId:string;title:string;context:string;parent:string|null;draft:DeviceCaptureDraft}>();
export const taskEditBuffers=new Map<string,{scope:string;workspaceId:string;draft:TaskEditDraft}>();
export function taskEditScope():string{return JSON.stringify([local.syncScope??null,local.workspace.id]);}
// The drafts load renders again only if something read the session while it was loading; a caller that awaits
// taskEditorDraftsReady before its first render therefore renders the workspace once.
function openSession():Session {
  const scope=taskEditScope();let s=sessions.get(scope);if(s)return s;
  s={scope,workspaceId:local.workspace.id,store:emptyTaskEdits(local.workspace.id),loaded:false,seen:false,raw:null,readError:'',writeError:'',queue:Promise.resolve(),ready:Promise.resolve(),saving:false};sessions.set(scope,s);
  const loading=s;loading.ready=readTaskEditRecord(scope).then(raw=>{loading.raw=raw;loading.store=parseTaskEdits(raw,loading.workspaceId);}).catch(e=>{loading.readError=e instanceof Error?e.message:String(e);}).finally(()=>{loading.loaded=true;if(loading.seen&&taskEditScope()===scope)render();});return s;
}
function session():Session {const s=openSession();if(!s.loaded)s.seen=true;return s;}
export async function taskEditorDraftsReady(elsewhere=false):Promise<void>{
  const s=openSession();await s.ready;if(!elsewhere||s.readError)return;
  // Signed in or out in another tab, this workspace keeps its drafts under another scope: what was typed here comes along,
  // where that tab has not saved it already.
  let carried=false;const kept:string[]=[];
  for(const old of sessions.values())if(old!==s&&old.workspaceId===s.workspaceId&&old.store.drafts.length){
    for(const d of old.store.drafts)if(taskEditChanged(local.workspace,d)&&!same(d,storedDraft(s,d.taskId))){const merged=mergeDraft(d,storedDraft(s,d.taskId),undefined,kept);if(merged){putDraft(s,rebaseOnSaved(local.workspace,merged)?.draft??merged);carried=true;}}
    for(const d of old.store.drafts)taskEditBuffers.delete(bufferKey(old,d.taskId));old.store.drafts=[];
  }
  if(carried)await persist(s).catch(()=>{});
}
function bufferKey(s:Session,id:string):string{return JSON.stringify([s.scope,id]);}
// The beta's typed draft is stale only when a field it saves changed under it (taskEditStale), so it also skips the token,
// which moves with any change to the task or its conversation.
const fieldsOnly=(d:TaskEditDraft):boolean=>d.nativeRevision===undefined;
let baseKept:{of:Workspace;id:string;base:string}|null=null;
function baseNow(id:string):string{
  if(baseKept?.of!==local.workspace||baseKept.id!==id)baseKept={of:local.workspace,id,base:taskEditBase(local.workspace,id)};
  return baseKept.base;
}
function stale(s:Session,d:TaskEditDraft):boolean {const base=bases.get(bufferKey(s,d.taskId));return taskEditStale(local.workspace,d,fieldsOnly(d),baseNow)||!fieldsOnly(d)&&!!(base&&base.view===workspaceView&&base.token!==taskEditToken(d.taskId));}
function storedDraft(s:Session,id:string):TaskEditDraft|undefined{return s.store.drafts.find(d=>d.taskId===id);}
export function taskEditorValue(w:Workspace,t:Task):{title:string;context:string;disabled:boolean} {
  const s=session(),native=w.nativeTaskDrafts?.find(n=>n.key===t.id);let d=storedDraft(s,t.id);
  if(d?.nativeRevision!==undefined&&d.revision===1){
    if(!native&&w.nativeDraftDecisions?.some(n=>n.key===t.id)){s.store.drafts=s.store.drafts.filter(n=>n.taskId!==t.id);bases.delete(bufferKey(s,t.id));d=undefined;void persist(s).catch(()=>{});}
    else if(native&&native.webRevision!==d.nativeRevision){d.title=native.title;d.context=native.context;d.assignedActorId=native.assignedActorId;d.nativeRevision=native.webRevision;}
  }
  if(!d&&s.loaded&&!s.readError&&w.nativeTaskDrafts?.some(n=>n.key===t.id)){d=createTaskEdit(w,t);s.store.drafts.push(d);}
  if(d&&s.loaded&&(!bases.has(bufferKey(s,t.id))||bases.get(bufferKey(s,t.id))!.view!==workspaceView))bases.set(bufferKey(s,t.id),{view:workspaceView,token:taskEditToken(t.id)});
  taskEditDisplay.set(JSON.stringify([workspaceView,w.id,t.id]),{title:d?.title??t.title,context:d?.context??t.context});
  return{title:d?.title??t.title,context:d?.context??t.context,disabled:!s.loaded||!!s.readError};
}
// The notes as they would be without what was typed here, where another tab's draft was joined into them (catchUp): what an
// undo goes back to, so it takes out this tab's typing alone.
const others=new Map<string,string>();
// The task went in another tab or on another device while its field was open: what is typed cannot be saved on it, so the
// notice holds it, to copy.
function deletedUnder(text:string):void{
  const actions=document.createElement('div'),copy=document.createElement('button');actions.className='next-prompt-actions';copy.type='button';copy.textContent='Copy';actions.append(copy);
  copy.onclick=()=>void navigator.clipboard.writeText(text).then(()=>message('Copied.'),error);
  message(`This task was deleted in another tab or on another device, so this was not saved: “${text}”`,{sticky:true,actions,at:null});
}
function putDraft(s:Session,d:TaskEditDraft):void {const key=bufferKey(s,d.taskId);if(!bases.has(key)||bases.get(key)!.view!==workspaceView)bases.set(key,{view:workspaceView,token:taskEditToken(d.taskId)});const index=s.store.drafts.findIndex(x=>x.taskId===d.taskId);if(index<0)s.store.drafts.push(d);else s.store.drafts[index]=d;taskEditBuffers.set(bufferKey(s,d.taskId),{scope:s.scope,workspaceId:s.workspaceId,draft:structuredClone(d)});}
const same=(a:unknown,b:unknown):boolean=>JSON.stringify(a)===JSON.stringify(b);
const sameDraft=(a:TaskEditDraft|undefined,b:TaskEditDraft):boolean=>!!a&&orderedJSON(a)===orderedJSON(b);
async function catchUp(s:Session):Promise<boolean>{
  const raw=await readTaskEditRecord(s.scope),theirs=parseTaskEdits(raw,s.workspaceId);
  if(theirs.generation===s.store.generation)return false;
  const base=parseTaskEdits(s.raw,s.workspaceId),kept:string[]=[],find=(drafts:TaskEditDraft[],id:string)=>drafts.find(d=>d.taskId===id);
  const ids=[...new Set([...theirs.drafts,...s.store.drafts].map(d=>d.taskId))];
  for(const id of ids){
    const mine=find(s.store.drafts,id),other=find(theirs.drafts,id),was=find(base.drafts,id),key=bufferKey(s,id);if(!other||same(other,was))continue;
    others.set(key,mine?joinText(was?.context??mine.baseContext,others.get(key)??mine.baseContext,other.context).text:other.context);
  }
  s.store.drafts=ids.flatMap(id=>mergeDraft(find(s.store.drafts,id),find(theirs.drafts,id),find(base.drafts,id),kept)??[]);
  const mine=s.store.capture,other=theirs.capture;
  let capture=same(mine,base.capture)||!mine?other:same(other,base.capture)||!other?mine:structuredClone(mine);
  if(capture&&mine&&other&&capture!==mine&&capture!==other&&(other.title||other.context)&&!same([other.title,other.context],[mine.title,mine.context])){capture.context=[capture.context,`Kept from another tab or device: ${[other.title,other.context].filter(Boolean).join('\n')}`].filter(Boolean).join('\n\n');kept.push(capture.title||'New task');}
  if(capture&&mine&&!same(capture,mine))capture={...capture,revision:Math.max(mine.revision,capture.revision)+1};
  if(capture)s.store.capture=capture;else delete s.store.capture;
  s.store.generation=theirs.generation;s.store.version=taskEditStoreVersion(s.store);s.raw=raw;
  if(kept.length)message(`Another tab was typing in the same place in “${kept.join('”, “')}”. Both are kept, in the notes.`);
  return true;
}
async function afterOtherTab<T>(s:Session,attempt:()=>Promise<T>):Promise<T>{
  for(let tries=1;;tries++){try{return await attempt();}catch(e){if(tries>=40||!(e instanceof SaveConflict)||e.record!=='task-edits')throw e;await catchUp(s);if(tries>3)await new Promise(r=>setTimeout(r,Math.random()*Math.min(20*tries,400)));}}
}
// Drafts that could not be stored are written again until they are, as a stalled workspace save is (state.ts retryLater).
const retries=new Map<Session,ReturnType<typeof setTimeout>>();
function persistLater(s:Session):void{clearTimeout(retries.get(s));retries.set(s,setTimeout(()=>{retries.delete(s);if(s.writeError)void persist(s).then(()=>refreshControls(),()=>{});},15_000));}
// Another tab saved: this tab takes up its drafts (app.ts), after any write of its own already queued.
export function catchUpTaskEdits():Promise<boolean>{
  const s=session();if(!s.loaded||s.readError)return Promise.resolve(false);
  const job=s.queue.catch(()=>{}).then(()=>catchUp(s)).catch(()=>false);s.queue=job.then(()=>{});return job;
}
function persist(s:Session):Promise<void> {
  const job=s.queue.catch(()=>{}).then(async()=>{
    const snapshot=await afterOtherTab(s,async()=>{
      s.store.version=taskEditStoreVersion(s.store);const snapshot=structuredClone(s.store);
      if(JSON.stringify(snapshot)!==JSON.stringify(s.raw??emptyTaskEdits(s.workspaceId))){
        const generation=await writeTaskEditRecord(s.scope,snapshot,s.store.generation);
        s.store.generation=generation;s.raw={...snapshot,generation};
      }
      return snapshot;
    });
    s.writeError='';
    if(JSON.stringify(s.store.capture)===JSON.stringify(snapshot.capture))captureDraftBuffers.delete(s.scope);
    for(const d of snapshot.drafts)if(storedDraft(s,d.taskId)?.revision===d.revision)taskEditBuffers.delete(bufferKey(s,d.taskId));
  }).catch(e=>{s.writeError=e instanceof Error?e.message:String(e);persistLater(s);throw e;});
  s.queue=job.catch(()=>{});return job;
}
async function clearConfirmedNativeDraft(s:Session,draft:TaskEditDraft,check:()=>void):Promise<void>{
 check();if(JSON.stringify(storedDraft(s,draft.taskId))!==JSON.stringify(draft))return;
 const snapshot={...structuredClone(s.store),drafts:s.store.drafts.filter(d=>d.taskId!==draft.taskId)};
 const generation=await writeTaskEditRecord(s.scope,snapshot,s.store.generation);check();
 s.store.generation=generation;s.raw=structuredClone({...snapshot,generation});
 if(JSON.stringify(storedDraft(s,draft.taskId))===JSON.stringify(draft)){s.store.drafts=s.store.drafts.filter(d=>d.taskId!==draft.taskId);taskEditBuffers.delete(bufferKey(s,draft.taskId));bases.delete(bufferKey(s,draft.taskId));}
}
function currentDraft(s:Session,id=selected):TaskEditDraft|null {const t=local.workspace.tasks.find(t=>t.id===id);return t?(storedDraft(s,t.id)??createTaskEdit(local.workspace,t)):null;}
// Claude and Codex are offered where an agent connection can reach the task: not in the beta, Native or an imported Mac draft.
// The beta assigns them through the avatar beside the title, so an agent assignee is a valid one there.
const agentsOffered=(d:TaskEditDraft|null):boolean=>false;
function unavailableAssignment(d:TaskEditDraft|null):boolean{if(!d)return false;const t=local.workspace.tasks.find(t=>t.id===d.taskId),a=draftAssignee(d),id=a===undefined?t&&taskAssignee(t):a;return id!=null&&!(agentOf(id)&&(agentsOffered(d)||true))&&![local.workspace.personal?.humanId,local.workspace.personal?.fixtureId,local.workspace.personal?.importedAgentId].includes(id);}
function status(s:Session,d:TaskEditDraft|null):string {
  if(!s.loaded)return 'Loading saved draft…';if(s.readError)return s.readError;
  if(s.writeError)return 'Draft storage could not save. Keep this page open; download unsaved text or retry. '+s.writeError;
  if(s.saving)return 'Saving task…';
  if(unavailableAssignment(d))return 'This draft refers to an unavailable assignee. Choose an assignee before Save; the original saved record is kept.';
  if(d&&taskEditBuffers.has(bufferKey(s,d.taskId)))return 'Saving draft on this device…';
  if(d&&stale(s,d))return 'The saved task or conversation changed. Review your draft against this version before saving.';
  if(d?.nativeRevision===undefined)return d&&!d.title.trim()?'Add a title to save.':'';
  return d&&taskEditChanged(local.workspace,d)?'Draft saved on this device. Press Save to change the task.':'';
}
const idleInBeta=(s:Session,d:TaskEditDraft|null):boolean=>!(d&&(stale(s,d)||d.nativeRevision!==undefined));
function refreshControls():void {
  const s=session(),d=currentDraft(s),label=document.getElementById('task-edit-status'),button=document.getElementById('save-task')as HTMLButtonElement|null;
  if(label)label.textContent=status(s,d);
  const retry=document.getElementById('task-edit-retry');if(retry)retry.hidden=!s.writeError;
  document.querySelectorAll<HTMLButtonElement>('#task-revert-cancel,#task-revert-confirm').forEach(control=>control.disabled=s.saving);
  // These wait for a delayed save themselves (flushTaskEditor): on a computer the press that blurs the field starts that
  // save, and a button disabled by it would swallow the click.
  const busy=taskEditorSaving&&!quietSaving;
  document.querySelectorAll<HTMLButtonElement>('[data-row-complete],#done').forEach(control=>control.disabled=busy||!!completionIntent);
  const later=document.getElementById('later')as HTMLButtonElement|null;if(later)later.disabled=busy;
  const block=document.getElementById('block')as HTMLButtonElement|null;if(block)block.disabled=busy||['done','dropped'].includes(local.workspace.tasks.find(t=>t.id===selected)?.state??'');
  const idle=idleInBeta(s,d),menu=document.getElementById('task-edit-undo')?.closest('details');
if(menu)menu.hidden=idle;
if(button)button.hidden=idle;
  if(button)button.disabled=taskEditorSaving||!s.loaded||!!s.readError||!!s.writeError||s.saving||!d||!d.title.trim()||unavailableAssignment(d)||stale(s,d);
  const comparison=document.querySelector('.task-draft-comparison .draft-review-diff'),task=local.workspace.tasks.find(t=>t.id===selected);if(comparison&&d&&task)comparison.outerHTML=draftReviewPanel(task,d);
}
function actorLabel(id:string|null|undefined):string {const agent=agentOf(id);return id==null?'Nobody':agent?personaName(agent):id===local.workspace.personal?.humanId?'Me':id===local.workspace.personal?.importedAgentId?('Agent (imported)'):id===local.workspace.personal?.fixtureId?'Fixture agent':'Assigned actor';}
function draftReviewPanel(t:Task,d:TaskEditDraft):string {
  const fields=draftReviewDiff({title:t.title,notes:t.context,assignee:actorLabel(taskAssignee(t))},{title:d.title,notes:d.context,assignee:actorLabel(draftAssignee(d)===undefined?taskAssignee(t):draftAssignee(d)!)});
  const markers={insertion:'+',deletion:'−',context:' ',omitted:'⋯'},labels={insertion:'Added',deletion:'Removed',context:'Unchanged',omitted:'Omitted'};
  return `<div class="draft-review-diff">${fields.length?fields.map((field,index)=>`<section data-draft-review-field="${field.id}"><h3>${field.label}${index===0&&fields.length>1?'<small>Largest difference</small>':''}</h3>${field.lines.map(line=>`<div class="draft-review-line" data-diff-kind="${line.kind}"><span class="draft-review-marker" aria-label="${labels[line.kind]}">${markers[line.kind]}</span><span>${line.kind==='omitted'?`${line.omittedCount} unchanged line${line.omittedCount===1?'':'s'}`:esc(line.text||' ')}</span></div>`).join('')}</section>`).join(''):'<p>Your draft matches the saved text.</p>'}</div>`;
}
function staleReviewPanel(t:Task,d:TaskEditDraft):string {
  const review=taskEditReviewChanges(local.workspace,d);
  return `<section class="task-draft-comparison"><h3>Review saved task and your draft</h3><p id="task-review-changed">Changed: ${esc(review.fields.join(', ')||'Saved record')}</p><p>Changed by ${esc(review.origins.join(', ')||'Unknown writer')}</p>${''}${draftReviewPanel(t,d)}<button id="task-edit-review" type="button">Keep my draft against this version</button></section>`;
}
export function taskTitleField(title:string,disabled=false,actions='',lead=''):string {
 return `<div class="task-heading">${lead}<div class="task-heading-editor"><h2 class="task-title ${!title?'empty-title':''}">${esc(title||'Task title')}</h2><textarea id="edit-title" class="title-input" aria-label="Task title" placeholder="Task title" rows="1" required ${disabled?'disabled':''}>${esc(title)}</textarea></div>${actions}</div>`;
}
// What each drawn note on the page was drawn from. A redraw leaves out one that would be drawn the same (data-same), and the one on the
// page stays as it is (app.ts, app/notes-view.ts bindNotes): a long note drawn again took longer than all the rest.
export const notesDrawn=new WeakMap<Element,string>();
export function taskNotesField(context:string,disabled=false,inline=false):string {
 if(inline){const text=textareaText(context),html=guideHtml(text)||notesHtml(text,local.workspace.id,local.workspace.tasks,!disabled),on=globalThis.document?.querySelector?.('.notes-view'),same=!!on&&notesDrawn.get(on)===html;return `<div class="notes-field"${globalThis.document?.activeElement?.id==='edit-context'?' data-editing':''}${text.trim()?'':' data-empty'}><button type="button" class="notes-copy" data-copy-notes aria-label="Copy notes" title="Copy notes">${COPY_ICON}</button><div class="notes-view"${same?' data-same':''} role="group" aria-label="Notes" tabindex="-1">${same?'':html}</div><label><span class="visually-hidden">Notes</span><textarea id="edit-context" rows="2" placeholder="Notes" ${disabled?'disabled':''}>${esc(context)}</textarea><span class="message-look" aria-hidden="true"></span></label></div>`;}
 return `<label>Notes<textarea id="edit-context" rows="6" ${disabled?'disabled':''}>${esc(context)}</textarea></label>`;
}
function assigneeSelect(t:Task):string {
  const s=session(),d=currentDraft(s),actors=local.workspace.personal,requested=d?draftAssignee(d):undefined,assignment=requested!==undefined?requested:taskAssignee(t),agents=agentsOffered(d);
  // A beta workspace with one person has nobody else to assign to, so the field would only ever say Unassigned; an agent
  // is assigned through the avatar beside the title.
  if((!agents)&&!actors?.importedAgentId&&(assignment===null||agentOf(assignment))&&!unavailableAssignment(d))return '';
  // Mirrors assignable() in task-properties.ts, which this file cannot import without pulling its styles into the editor's tests.
  // Where the property row's avatar Assign is shown it covers Me and Nobody; an imported or fixture assignment is only seen and cleared here.
  const avatarAssign=Object.keys(AGENT_PERSONAS).some(p=>connectedPersonas().includes(p)||local.workspace.tasks.some(x=>x.tags?.includes('agent:'+p)))&&(t.state==='open'||t.state==='blocked'||agentOf(assignment)!==null);
  if((!agents)&&avatarAssign&&!actors?.importedAgentId&&assignment!==actors?.fixtureId&&!unavailableAssignment(d))return '';
  return `<select id="task-edit-assignee" ${!s.loaded||s.readError?'disabled':''}><option value="" ${assignment===null?'selected':''}>Nobody</option>${unavailableAssignment(d)?`<option value="${esc(assignment!)}" selected disabled>Saved assignee (unavailable)</option>`:''}${actors?`<option value="${esc(actors.humanId)}" ${assignment===actors.humanId?'selected':''}>Me</option>${actors.importedAgentId?`<option value="${esc(actors.importedAgentId)}" ${assignment===actors.importedAgentId?'selected':''}>${'Agent (imported)'}</option>`:''}${assignment===actors.fixtureId?`<option value="${esc(actors.fixtureId)}" selected>Fixture agent</option>`:''}`:''}${agents?Object.entries(AGENT_PERSONAS).map(([agent,name])=>`<option value="agent:${esc(agent)}" ${assignment==='agent:'+agent?'selected':''}>${esc(name)}</option>`).join(''):''}</select>`;
}
export function taskEditorPanel(t:Task):string {
  const s=session(),d=currentDraft(s),isStale=!!d&&stale(s,d),idle=idleInBeta(s,d),select=assigneeSelect(t),agent=agentsOffered(d)?agentOf(taskAssignee(t)):null;
  return `<section class="task-editor-actions">${select||agent?`<div class="task-assignee">${select&&`<label>Assigned to${select}</label>`}${agent?`<button id="show-agent-tasks" type="button" data-agent="${esc(agent)}">Show all ${esc(personaName(agent))} tasks</button>`:''}</div>`:''}<p id="task-edit-status" role="status">${esc(status(s,d))}</p>${isStale?staleReviewPanel(t,d!):''}<div class="tool-actions"><details class="task-edit-menu" ${idle?'hidden':''}>${'<summary aria-label="Undo or revert changes" title="Undo or revert changes"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5 4 8l3.5 3.5"/><path d="M4 8h8a4 4 0 0 1 0 8H9"/></svg></summary>'}<button id="task-edit-undo" type="button">Undo</button><button id="task-edit-revert" type="button" ${!s.loaded||s.readError||taskEditorSaving||s.saving?'disabled':''}>Revert to last save…</button></details><button id="task-edit-retry" type="button" ${s.writeError?'':'hidden'}>Retry draft storage</button><button id="save-task" class="primary" type="button" aria-keyshortcuts="Meta+S Control+S" ${idle?'hidden ':''}${!s.loaded||s.readError||s.writeError||taskEditorSaving||s.saving||!d||!d.title.trim()||unavailableAssignment(d)||isStale?'disabled':''}>Save</button></div></section>`;
}
// A quiet save is the delayed one, which saves the task the text was typed in even after another has opened.
async function saveTask(expected?:{view:string;scope:string;id:string},{quiet=false}={}):Promise<void> {
  if(expected&&(expected.view!==workspaceView||expected.scope!==taskEditScope()||!quiet&&expected.id!==selected))throw new Error('The selected task changed. Your draft is kept.');
  const s=session(),view=workspaceView,id=expected?.id??selected;if(!id||taskEditorSaving||s.saving||!s.loaded||s.readError)return;
  if(unavailableAssignment(currentDraft(s,id)))throw new Error('Choose an assignee for this workspace before saving. The original draft record is kept.');
  const noticeAtStart=noticeVersion,visit=typedVisit.get(id),draft=structuredClone(currentDraft(s,id)!),saved=local.workspace.tasks.find(t=>t.id===id),assignmentBefore=saved?taskAssignee(saved):null;const key=bufferKey(s,id),beside=others.get(key);s.saving=true;quietSaving=quiet;setTaskEditorSaving(true);refreshControls();
  const job=s.queue.catch(()=>{}).then(async()=>{
    requireWorkspaceView(view);if(taskEditScope()!==s.scope)throw new Error('The account or workspace changed. Your draft is kept.');
    if(s.writeError)throw new Error('Save the draft on this device before changing the task.');
    if(stale(s,draft))throw new Error('The saved task or conversation changed. Review your draft against this version before saving.');
    if(inNativeMode()){
      const requested=draftAssignee(draft),actor=requested===undefined?assignmentBefore:requested;
      const assignee=actor===null?null:actor===local.workspace.personal?.humanId?'local':actor===local.workspace.personal?.importedAgentId?'astra':undefined;
      if(assignee===undefined)throw Error('This assignee is unsupported by Native. Draft retained.');
      await submitNativeCommand('save-item',{node:id,expectedHead:nativeNodeHead(id),title:draft.title,body:draft.context,assignee},draft,()=>clearConfirmedNativeDraft(s,draft,()=>requireWorkspaceView(view)));
      message('Task saved by Native.');return;
    }
    await afterOtherTab(s,async()=>{
      const record={...structuredClone(s.store),drafts:s.store.drafts.filter(d=>d.taskId!==id||!sameDraft(d,draft))};
      await recorded(`edited “${saved?.title??draft.title}”`,id,current=>{if(stale(s,draft))throw new Error('The saved task or conversation changed. Review your draft against this version before saving.');const workspace=applyTaskEdit(current.workspace,draft,fieldsOnly(draft));return {...current,workspace,dirty:true};},{publish:true,commit:{view,taskEdit:{scope:s.scope,value:record,expected:s.store.generation}},visit,...(beside===undefined?{}:{without:before=>{const t=before.tasks.find(t=>t.id===id);if(t)t.context=joinText(draft.baseContext,beside,t.context).text;}})});
      s.store.generation++;s.raw=structuredClone({...record,generation:s.store.generation});
    });
    const latest=storedDraft(s,id),since=others.get(key);
    if(since===undefined||!latest||sameDraft(latest,draft))others.delete(key);else others.set(key,joinText(beside??draft.baseContext,draft.context,since).text);
    if(!latest||sameDraft(latest,draft)){s.store.drafts=s.store.drafts.filter(d=>d.taskId!==id);taskEditBuffers.delete(bufferKey(s,id));bases.delete(bufferKey(s,id));}
    else{
      bases.delete(bufferKey(s,id));putDraft(s,reviewTaskEdit(local.workspace,latest));
      try{
        const written=await afterOtherTab(s,async()=>{const newer=structuredClone(s.store),generation=await writeTaskEditRecord(s.scope,newer,s.store.generation);s.store.generation=generation;s.raw={...newer,generation};return newer;});
        if(storedDraft(s,id)?.revision===written.drafts.find(d=>d.taskId===id)?.revision)taskEditBuffers.delete(bufferKey(s,id));
      }catch(e){s.writeError=e instanceof Error?e.message:String(e);throw new Error('The task was saved, but your newer draft could not be stored. Download unsaved text before reloading. '+s.writeError);}
    }
    s.writeError='';if(!quiet&&noticeVersion===noticeAtStart)message('Task saved on this device.');
  });
  s.queue=job.catch(()=>{});
  try{await job;}finally{
    s.saving=false;quietSaving=false;setTaskEditorSaving(false);
    const t=local.workspace.tasks.find(t=>t.id===id);
    if(taskEditScope()===s.scope&&selected===id&&t&&draft.nativeRevision===undefined&&taskAssignee(t)===assignmentBefore&&document.querySelector('.task-editor-actions')){
      const active=document.activeElement?.id,actions=document.querySelector('.task-editor-actions')!;
      actions.outerHTML=taskEditorPanel(t);
      refreshBreadcrumb();
      const activeTimer=document.getElementById('active-timer-task');if(activeTimer&&local.workspace.timer?.taskId===id)activeTimer.textContent=t.title;
      
      listSoon();bindTaskEditor();
      if(active==='save-task')document.getElementById(active)?.focus({preventScroll:true});
    }else if(selected===id)render();else backgroundRender();
    refreshControls();
  }
}
// The beta saves the title and notes a moment after typing stops, like the next action, and a draft left from an
// earlier visit when the task opens. A stale or imported draft, one with no title or one naming an unavailable
// assignee waits; one held during another save tries again after it.
let autosaveTarget:{s:Session;view:string;id:string}|undefined,autosaving:Promise<void>=Promise.resolve();
// One timer for each task: a save held up by another task's, or by its own still running, tries again for that same task,
// and another task's typing does not take its place.
const autosaveTimers=new Map<string,ReturnType<typeof setTimeout>>();
const savesItself=(s:Session,d:TaskEditDraft):boolean=>d.nativeRevision===undefined&&!stale(s,d)&&!!d.title.trim()&&!unavailableAssignment(d);
// Whether a draft of this task waits for the person: in the beta, only one that does not save itself.
export function taskEditorDraftWaits(id:string):boolean{const s=session(),d=storedDraft(s,id);return d?(!savesItself(s,d)):taskEditorHasDraft(id);}
// async, so that nothing thrown here can stop the keystroke that called it from being stored.
async function autosave(delay=0,t=autosaveTarget):Promise<void>{
  if(!t)return Promise.resolve();
  clearTimeout(autosaveTimers.get(t.id));autosaveTimers.delete(t.id);
  if(delay){autosaveTimers.set(t.id,setTimeout(()=>{void autosave(0,t).catch(error);},delay));return Promise.resolve();}
  const done=()=>{if(autosaveTarget?.id===t.id)autosaveTarget=undefined;};
  // A draft outlives its task; a task deleted here or on another device has nothing left to save to.
  if(t.view!==workspaceView||taskEditScope()!==t.s.scope||!local.workspace.tasks.some(x=>x.id===t.id)){done();return Promise.resolve();}
  const d=storedDraft(t.s,t.id);if(!d||!savesItself(t.s,d))return Promise.resolve();
  if(t.s.saving||taskEditorSaving)return autosave(800,t);
  done();
  // Another tab saved the same field as this save ran: the draft is moved onto that (rebaseShown), not asked about, and one
  // that tab took up and saved is gone.
  const job=saveTask({view:t.view,scope:t.s.scope,id:t.id},{quiet:true}).catch(e=>{const d=storedDraft(t.s,t.id);if(d&&(!fieldsOnly(d)||!stale(t.s,d)))throw e;});autosaving=job.catch(()=>{});return job;
}
// A delayed save belongs to the task it was typed in: one still waiting for another task starts now, before this takes its place.
function aim(target:NonNullable<typeof autosaveTarget>):void{if(autosaveTarget&&autosaveTarget.id!==target.id)void autosave().catch(error);autosaveTarget=target;}
// Saves a typed change now, after one already saving, before a control that would leave the draft stale.
export async function flushTaskEditor():Promise<void>{await autosaving;await autosave().catch(error);await autosaving;}
let revert:{scope:string;id:string;revision:number;base:string;draft:TaskEditDraft}|null=null;
export function taskRevertPanel():string {
  if(!revert||revert.scope!==taskEditScope())return '';
  const s=session(),d=storedDraft(s,revert.id)??revert.draft,t=local.workspace.tasks.find(t=>t.id===revert!.id);if(!d||!t)return '';
  return `<dialog id="task-revert-dialog" aria-labelledby="task-revert-title"><h2 id="task-revert-title">Revert to last save?</h2><p>Reverting removes these changes from your local draft.</p>${draftReviewPanel(t,d)}<div class="tool-actions"><button id="task-revert-cancel" autofocus>Cancel</button><button id="task-revert-confirm">Discard and reload</button></div></dialog>`;
}
function closeRevert():void{if(session().saving)return;revert=null;document.getElementById('task-revert-dialog')?.remove();document.querySelector<HTMLElement>('.task-edit-menu summary')?.focus({preventScroll:true});}
let reverted=(_id:string):void=>{};
export function onReverted(heard:(id:string)=>void):void{reverted=heard;}
// app/undo.ts records what was discarded: it loads after this file, in a cycle with it.
let discarded:(label:string,d:{kind:'capture'|'task';draft:object})=>void=()=>{};
export function recordDiscards(record:typeof discarded):void{discarded=record;}
async function revertTask():Promise<void> {
  const intent=revert,s=session(),view=workspaceView;if(!intent||taskEditorSaving||s.saving)return;
  s.saving=true;setTaskEditorSaving(true);refreshControls();let gone:TaskEditDraft|undefined;
  const job=s.queue.catch(()=>{}).then(async()=>{
    requireWorkspaceView(view);const d=storedDraft(s,intent.id)??intent.draft;gone=structuredClone(d);
    if(taskEditScope()!==intent.scope||!d||d.revision!==intent.revision||taskEditBase(local.workspace,intent.id)!==intent.base)throw new Error('The saved task or draft changed. Review the comparison again.');
    const record=await afterOtherTab(s,async()=>{
      if(storedDraft(s,intent.id)?.revision!==d.revision)throw new Error('The saved task or draft changed. Review the comparison again.');
      const record={...structuredClone(s.store),drafts:s.store.drafts.filter(d=>d.taskId!==intent.id)};
      await commit(current=>{const workspace=discardTaskEdit(current.workspace,d);return {...current,workspace,dirty:current.dirty||JSON.stringify(workspace)!==JSON.stringify(current.workspace)};},true,{view,taskEdit:{scope:s.scope,value:record,expected:s.store.generation}});
      return record;
    });
    s.store.generation++;s.store.drafts=record.drafts;s.raw=structuredClone({...record,generation:s.store.generation});taskEditBuffers.delete(bufferKey(s,intent.id));bases.delete(bufferKey(s,intent.id));revert=null;reverted(intent.id);
  });
  s.queue=job.catch(()=>{});try{await job;}finally{s.saving=false;setTaskEditorSaving(false);if(!revert)render();else refreshControls();}
  if(gone)discarded(`discarded an edit of “${local.workspace.tasks.find(t=>t.id===intent.id)?.title??''}”`,{kind:'task',draft:gone});
}
let shortcut=false;
function rebaseDraft(s:Session,d:TaskEditDraft):ReturnType<typeof rebaseOnSaved>{
  const r=rebaseOnSaved(local.workspace,d);if(!r)return null;
  const key=bufferKey(s,d.taskId),beside=others.get(key);if(beside!==undefined)others.set(key,joinText(d.baseContext,beside,r.draft.baseContext).text);
  bases.delete(key);putDraft(s,r.draft);return r;
}
// A draft left behind, as by a page closed before it saved, becomes the task's without waiting for the task to be opened.
export function saveLeftDraft(id:string):void{
  const s=session(),d=storedDraft(s,id);if((!d)||!fieldsOnly(d)||!s.loaded||s.readError||s.saving||taskEditorSaving)return;
  if(selected===id){rebaseShown(s,id);void autosave(typingPause(local.workspace,800),{s,view:workspaceView,id});return;}
  const view=workspaceView;rebaseDraft(s,d);void persist(s).then(()=>autosave(0,{s,view,id})).catch(error);
}
function rebaseShown(s:Session,id:string):void{
  const d=storedDraft(s,id),title=document.getElementById('edit-title')as HTMLTextAreaElement|null,notes=document.getElementById('edit-context')as HTMLTextAreaElement|null;
  if(!d||!s.loaded||s.readError||s.saving||taskEditorSaving||taskEditScope()!==s.scope||[title,notes].includes(document.activeElement as HTMLTextAreaElement))return;
  const r=rebaseDraft(s,d);if(!r)return;
  taskEditDisplay.set(JSON.stringify([workspaceView,local.workspace.id,id]),{title:r.draft.title,context:r.draft.context});
  if(title){title.value=r.draft.title;shows(title,r.draft.title);}if(notes){notes.value=r.draft.context;shows(notes,r.draft.context);}
  if(r.kept)message('Another tab or device changed the same words of this task. Both are kept, in the notes.');
  aim({s,view:workspaceView,id});
  void persist(s).then(()=>{refreshControls();return autosave(typingPause(local.workspace,800));}).catch(error);
}
export function bindTaskEditor():void {
  if(document.getElementById('outline-birth'))return;
  const s=session(),id=selected,view=workspaceView;if(!id)return;
  rebaseShown(s,id);
  // Notes reach the outline only as a search hit, so a keystroke in them redraws the tree only while searching.
  for(const field of ['title','context']as const){const input=document.getElementById('edit-'+field)as HTMLTextAreaElement|null;if(input){const t=local.workspace.tasks.find(t=>t.id===id)!,stored=(storedDraft(s,id)??t)[field];drawn(input,stored);const read=bindTextareaField(input,stored);input.oninput=()=>{
    if(view!==workspaceView||!s.loaded||s.readError||taskEditScope()!==s.scope)return;const t=local.workspace.tasks.find(t=>t.id===id);if(!t){deletedUnder(read());return;}
    lastEditorField=field;typedVisit.set(id,`${view}:${editorVisit}`);aim({s,view,id});if(!storedDraft(s,id))others.delete(bufferKey(s,id));const d=structuredClone(storedDraft(s,id)??createTaskEdit(local.workspace,t)),typed=read(),under=d[field];
    // Text another tab or device stored in this field since this one last showed it is kept in the notes, on screen
    // too, rather than typed over unseen (typed-over.ts): a title on a line of its own, which a later save of the same text,
    // typed on there, replaces; notes line by line (text-merge.ts).
    if(field==='title'){d.title=typed;if(writtenElsewhere(input,typed,under)&&!d.context.includes(under))d.context=keepLine(d.context,'title',under).context;shows(input,typed);}
    const notes=field==='context'?input:document.getElementById('edit-context')as HTMLTextAreaElement|null;
    if(notes&&notes.value!==d.context){
     const was=lastShown(notes)??notes.value,held=field==='context'?typed:textareaText(was)===notes.value?was:notes.value,joined=joinText(was,held,d.context);
     if(field==='context'||joined.text!==d.context)d.context=joined.text;
     if(textareaText(d.context)!==notes.value){const focused=document.activeElement===notes,at=joined.at(notes.selectionStart),end=joined.at(notes.selectionEnd);notes.value=d.context;if(focused)notes.setSelectionRange(at,end);}
    }
    if(notes)shows(notes,d.context);
    d.revision++;putDraft(s,d);taskEditDisplay.set(JSON.stringify([view,local.workspace.id,id]),{title:d.title,context:d.context});if(field==='title'||searchNeedle(searchQuery))listSoon();
    if(field==='title'){const title=document.querySelector('.task-title')!;title.textContent=d.title||'Task title';title.classList.toggle('empty-title',!d.title);}
    refreshControls();void persist(s).then(()=>{refreshControls();return autosave(typingPause(local.workspace,800));}).catch(e=>{refreshControls();error(e);});
  };input.onchange=()=>{const ended=`${view}:${editorVisit++}`;void(flushTaskEditor()).finally(()=>{if(typedVisit.get(id)===ended)typedVisit.delete(id);});};
  input.onblur=()=>setTimeout(()=>{if(view===workspaceView&&selected===id)rebaseShown(s,id);});}}
  // Beside the title, a choice with no other unsaved change saves at once; otherwise it joins the draft for Save. The beta saves it with the draft.
  const assignment=document.getElementById('task-edit-assignee')as HTMLSelectElement|null;if(assignment)assignment.onchange=()=>{const t=local.workspace.tasks.find(t=>t.id===id);if(view!==workspaceView||!t||!s.loaded||s.readError)return;const held=storedDraft(s,id),d=structuredClone(held??createTaskEdit(local.workspace,t));d.assignedActorId=assignment.value||null;d.assigneeValue=true;d.revision++;putDraft(s,d);aim({s,view,id});refreshControls();
void persist(s).then(()=>{refreshControls();return autosave();}).catch(e=>{refreshControls();error(e);});};
  // Show all Claude tasks is the outline search for its agent:claude tag in Task metadata, run through the search controls.
  const agentTasks=document.getElementById('show-agent-tasks');if(agentTasks)agentTasks.onclick=()=>{
    const field=document.getElementById('search')as HTMLInputElement|null,scope=document.getElementById('search-scope')as HTMLSelectElement|null;if(!field||!scope)return;
    document.getElementById('search-toggle')?.click();document.getElementById('clear-search-within')?.click();
document.dispatchEvent(new KeyboardEvent('keydown',{key:'f',ctrlKey:true,bubbles:true}));scope.value='metadata';scope.dispatchEvent(new Event('change'));field.value='agent:'+agentTasks.dataset.agent;field.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const save=document.getElementById('save-task');if(save)save.onclick=()=>{void saveTask({view,scope:s.scope,id}).catch(error);};
  const retry=document.getElementById('task-edit-retry');if(retry)retry.onclick=()=>{void persist(s).then(()=>render()).catch(error);};
  const review=document.getElementById('task-edit-review');if(review)review.onclick=()=>{if(view!==workspaceView||selected!==id)return;const d=currentDraft(s);if(d){bases.delete(bufferKey(s,d.taskId));putDraft(s,reviewTaskEdit(local.workspace,d));void persist(s).then(()=>render()).catch(error);}};
  const undo=document.getElementById('task-edit-undo');if(undo)undo.onclick=()=>{const input=document.getElementById('edit-'+lastEditorField)as HTMLTextAreaElement;input?.focus();document.execCommand('undo');};
  const compare=document.getElementById('task-edit-revert');if(compare)compare.onclick=()=>{if(view!==workspaceView||selected!==id||s.saving||taskEditorSaving)return;const d=currentDraft(s);if(d){revert={scope:s.scope,id,revision:d.revision,base:taskEditBase(local.workspace,id),draft:structuredClone(d)};const menu=compare.closest('details');if(menu)menu.open=false;compare.closest('.task-editor-actions')!.insertAdjacentHTML('afterend',taskRevertPanel());bindTaskEditor();}};
  const dialog=document.querySelector<HTMLDialogElement>('#task-revert-dialog');if(dialog){dialog.showModal();dialog.oncancel=e=>{e.preventDefault();closeRevert();};}
  const cancel=document.getElementById('task-revert-cancel');if(cancel)cancel.onclick=closeRevert;
  const confirm=document.getElementById('task-revert-confirm');if(confirm)confirm.onclick=()=>{void revertTask().catch(error);};
  if(storedDraft(s,id)){aim({s,view,id});void autosave(typingPause(local.workspace,800));}
  if(!shortcut){shortcut=true;document.addEventListener('keydown',e=>{if(!isPrimaryShortcut(e,'s')||document.querySelector('dialog[open]')||document.getElementById('outline-birth'))return;e.preventDefault();void saveTask().catch(error);});}
  refreshControls();
}
export function taskEditExport(scope?:string):unknown {const s=scope?sessions.get(scope):session();if(!s)throw new Error('That saved device draft session is unavailable. Open its original record for recovery.');return{scope:s.scope,saved:s.raw,working:s.store,readError:s.readError,writeError:s.writeError};}
export function hasTaskEditDrafts():boolean {const s=session();return !!s.readError||s.store.drafts.length>0||!!s.store.capture;}

export function taskEditStorageFailed():boolean {const s=session();return !!s.readError||!!s.writeError;}

export function taskEditorOutlineValues():Map<string,Pick<Task,'title'|'context'>> {
 const s=session(),w=local.workspace,native=new Map(w.nativeTaskDrafts?.map(d=>[d.key,d])),decided=new Set(w.nativeDraftDecisions?.map(d=>d.key));
 const values=new Map<string,Pick<Task,'title'|'context'>>([...native].map(([id,d])=>[id,{title:d.title,context:d.context}]));
 for(const d of s.store.drafts){
  if(d.nativeRevision!==undefined&&d.revision===1&&(!native.has(d.taskId)&&decided.has(d.taskId)||native.has(d.taskId)&&native.get(d.taskId)!.webRevision!==d.nativeRevision))continue;
  values.set(d.taskId,{title:d.title,context:d.context});
 }
 return values;
}

export function taskEditorDraftIDs():Set<string>{const s=session(),tasks=new Map(local.workspace.tasks.map(t=>[t.id,t]));return new Set(s.store.drafts.filter(d=>{const t=tasks.get(d.taskId);const a=draftAssignee(d);return t&&(d.title!==t.title||d.context!==t.context||(a!==undefined&&a!==taskAssignee(t)));}).map(d=>d.taskId));}
export function taskEditorHasDraft(id:string):boolean{return !!storedDraft(session(),id)||!!local.workspace.nativeTaskDrafts?.some(d=>d.key===id);}

export function taskEditorDraftHolds(id:string,line:string):boolean{const d=storedDraft(session(),id);return !!d&&(d.title.includes(line)||d.context.includes(line));}
export function taskEditorDraftsLoading():boolean{return !session().loaded;}

export function refreshTaskEditorState():void{if(document.getElementById('outline-birth'))return;refreshBreadcrumb();const s=session(),d=currentDraft(s),actions=document.querySelector('.task-editor-actions'),t=local.workspace.tasks.find(t=>t.id===selected);if(actions&&t&&!!actions.querySelector('.task-draft-comparison')!==!!(d&&stale(s,d))){actions.outerHTML=taskEditorPanel(t);bindTaskEditor();}refreshControls();}

// A save under way, of any task, is waited for: nobody is asked to finish it.
async function atRest(s:Session):Promise<void>{await s.ready;for(await s.queue;s.saving||taskEditorSaving;await s.queue)await new Promise(r=>setTimeout(r,50));}
export async function taskEditSourceSnapshot():Promise<{scope:string;workspaceId:string;store:TaskEditStore;raw:unknown;view:string}>{
  const s=session(),view=workspaceView;await s.ready;await saveQueue;await atRest(s);requireWorkspaceView(view);
  if(taskEditScope()!==s.scope)throw new Error('The account or workspace changed. Your drafts are kept.');
  if(saveFailure)throw new Error('Your last change is not saved yet. Try again in a moment.');
  if(s.readError||s.writeError)throw new Error(s.readError||s.writeError);
  if(JSON.stringify(s.store)!==JSON.stringify(s.raw??emptyTaskEdits(s.workspaceId))){try{await persist(s);}finally{refreshControls();}}
  requireWorkspaceView(view);
  if(taskEditScope()!==s.scope||JSON.stringify(s.store)!==JSON.stringify(s.raw??emptyTaskEdits(s.workspaceId))||captureDraftBuffers.has(s.scope)||[...taskEditBuffers.values()].some(b=>b.scope===s.scope))throw new Error('Drafts are still changing or held only in this page. Download unsaved text before connecting or recovering.');
  return{scope:s.scope,workspaceId:s.workspaceId,store:structuredClone(s.store),raw:structuredClone(s.raw),view};
}
export async function flushTaskEditScope(scope:string):Promise<void>{const s=sessions.get(scope);if(!s)return;await atRest(s);if(s.writeError)throw new Error(s.writeError);}
export function reloadTaskEditScope(scope:string):void{sessions.delete(scope);}

export function captureRecord():{draft:DeviceCaptureDraft|undefined;loaded:boolean;problem:string;saving:boolean;scope:string}{const s=session();return{draft:s.store.capture?structuredClone(s.store.capture):undefined,loaded:s.loaded,problem:s.readError||s.writeError,saving:s.saving,scope:s.scope};}
function putCapture(s:Session,d:DeviceCaptureDraft):void{s.store.capture=structuredClone(d);s.store.version=taskEditStoreVersion(s.store);captureDraftBuffers.set(s.scope,{scope:s.scope,workspaceId:s.workspaceId,title:d.title,context:d.context,parent:d.parent,draft:structuredClone(d)});}
export async function prepareCaptureRecord(parent:string|null):Promise<DeviceCaptureDraft>{
  const s=session(),view=workspaceView;await atRest(s);requireWorkspaceView(view);
  if(taskEditScope()!==s.scope)throw new Error('The account or workspace changed. Your capture draft is kept.');
  if(s.readError)throw new Error(s.readError);
  const d=prepareDeviceCapture(s.store.capture&&captureWasCommitted(local.workspace,s.store.capture,true)?undefined:s.store.capture,parent);putCapture(s,d);captureShown.set(s.scope,{title:d.title,context:d.context});await persist(s);requireWorkspaceView(view);if(taskEditScope()!==s.scope)throw new Error('The account or workspace changed. Your capture draft is kept.');return structuredClone(s.store.capture!);
}
// What this tab's new-task fields last showed: text another tab stored under them since is kept in the notes, on screen
// too, rather than typed over unseen.
const captureShown=new Map<string,{title:string;context:string}>();
export function changeCaptureRecord(scope:string,fields:Pick<DeviceCaptureDraft,'title'|'context'>&{parent?:string|null;dateAsWords?:string}):Promise<void>{
  const s=session();if(scope!==s.scope||!s.loaded||s.readError||!s.store.capture)return Promise.reject(new Error('The capture workspace changed. The original draft is kept.'));
  const prior=captureWasCommitted(local.workspace,s.store.capture,false)?advanceDeviceCapture(s.store.capture):s.store.capture;
  const under=s.store.capture,shown=captureShown.get(scope),kept=shown?(['title','context']as const).filter(f=>under[f]!==shown[f]&&under[f]!==fields[f]&&!!under[f]&&!fields.context.includes(under[f])):[];
  const context=[fields.context,...kept.map(f=>keptNote(f,under[f]))].filter(Boolean).join('\n\n');
  if(kept.length){const notes=document.querySelector<HTMLTextAreaElement>('#capture-notes,#outline-birth #edit-context');if(notes)notes.value=context;}
  captureShown.set(scope,{title:fields.title,context});putCapture(s,updateDeviceCapture(prior,{...fields,context}));return persist(s);
}
export async function retryCaptureRecord(scope:string):Promise<void>{const s=session();if(scope!==s.scope||s.readError)throw new Error(s.readError||'The capture workspace changed.');await persist(s);}
export async function discardCaptureRecord(scope:string,revision:number):Promise<void>{
  const s=session(),view=workspaceView;if(scope!==s.scope)throw new Error('The account or workspace changed. Your capture draft is kept.');
  await atRest(s);
  const job=s.queue.catch(()=>{}).then(async()=>{
    requireWorkspaceView(view);if(taskEditScope()!==scope||s.readError||s.store.capture?.revision!==revision)throw new Error('The capture changed. Review it again before discarding.');
    const discarded=JSON.stringify(s.store.capture);
    await afterOtherTab(s,async()=>{
      if(JSON.stringify(s.store.capture)!==discarded)throw new Error('The capture changed. Review it again before discarding.');
      const record=structuredClone(s.store);delete record.capture;record.version=taskEditStoreVersion(record);const generation=await writeTaskEditRecord(scope,record,s.store.generation);
      s.store.generation=generation;s.raw={...record,generation};
    });s.writeError='';
    // A new row started while this was written (Enter just after a click away from an empty one) stays; its own persist, queued behind this, stores it.
    if(JSON.stringify(s.store.capture)===discarded){delete s.store.capture;captureDraftBuffers.delete(scope);}
    s.store.version=taskEditStoreVersion(s.store);
  });s.queue=job.catch(()=>{});await job;
}
// Undo of words discarded that only this device held (app/undo.ts): a new task's draft, or a task's unsaved edit. False, and the step
// waits, while other words are where they go.
export async function wordsBack(d:{kind:'capture'|'task';draft:object},direction:'undo'|'redo'):Promise<boolean>{
  const s=session();await s.ready;await s.queue;
  if(d.kind==='capture'){
    const now=s.store.capture,was=structuredClone(d.draft)as DeviceCaptureDraft;
    if(direction==='redo'){if(!now)return true;if(now.title!==was.title||now.context!==was.context)return false;await discardCaptureRecord(s.scope,now.revision);return true;}
    if(now&&(now.title.trim()||now.context.trim()))return false;
    const back=captureWasCommitted(local.workspace,was,false)?advanceDeviceCapture(was):was;
    if(back.parent!==null&&!local.workspace.tasks.some(t=>t.id===back.parent))back.parent=null;
    putCapture(s,{...back,revision:Math.max(back.revision,now?.revision??0)+1});captureShown.set(s.scope,{title:back.title,context:back.context});await persist(s);return true;
  }
  const was=structuredClone(d.draft)as TaskEditDraft,now=storedDraft(s,was.taskId);
  if(direction==='redo'){if(!now)return true;if(now.title!==was.title||now.context!==was.context)return false;s.store.drafts=s.store.drafts.filter(x=>x.taskId!==was.taskId);taskEditBuffers.delete(bufferKey(s,was.taskId));await persist(s);return true;}
  if(now||!local.workspace.tasks.some(t=>t.id===was.taskId))return false;
  putDraft(s,rebaseOnSaved(local.workspace,was)?.draft??was);await persist(s);return true;
}
export async function saveCaptureRecord(scope:string,birth?:OutlineBirth):Promise<{taskId:string;closed:boolean;view:string}>{
  const s=session(),view=workspaceView;await atRest(s);if(scope!==s.scope||s.readError||!s.store.capture)throw new Error(s.readError||'The capture is not ready to save.');
  const submitted=structuredClone(s.store.capture);birth??=(submitted as DeviceCaptureDraft&{outlineBirth?:OutlineBirth}).outlineBirth;s.saving=true;setTaskEditorSaving(true);refreshControls();
  const job=s.queue.catch(()=>{}).then(async()=>{
    requireWorkspaceView(view);if(taskEditScope()!==scope)throw new Error('The account or workspace changed. Your capture draft is kept.');
    if(s.writeError)throw new Error('Save the draft on this device before creating the task. '+s.writeError);
    if(inNativeMode()){
      if(birth)throw Error('Native positioned creation is unavailable. Your draft is retained; no task was created.');
      const result=await submitNativeControl('create',{title:submitted.title,body:submitted.context,parent:submitted.parent,captureID:submitted.requestId},submitted,()=>clearConfirmedNativeCapture(s,submitted,()=>requireWorkspaceView(view)));
      const taskId=result.returnedDTO?.id;if(typeof taskId!=='string')throw Error('Native create outcome has no returned task identity. Review the current account before selecting it.');
      return{taskId,closed:!s.store.capture,view};
    }
    const record=await afterOtherTab(s,async()=>{
      const record=structuredClone(s.store);if(record.capture?.revision===submitted.revision)delete record.capture;else if(record.capture)record.capture=advanceDeviceCapture(record.capture);record.version=taskEditStoreVersion(record);
      const create=(current:Local):Local=>{if(JSON.stringify([current.syncScope??null,current.workspace.id])!==scope)throw new Error('The capture workspace changed. Your draft is kept.');return{...current,workspace:birth?applyOutlineBirth(current.workspace,submitted,birth):applyDeviceCapture(current.workspace,submitted),dirty:true};},options={view,taskEdit:{scope,value:record,expected:s.store.generation}};
      // Enter in the outline is in the undo history; the capture sheet is not yet.
      await(birth?recorded(`added “${submitted.title}”`,submitted.taskId,create,{publish:true,commit:options}):commit(create,true,options));
      return record;
    });
    s.store.generation++;s.store.version=record.version;s.raw={...record,generation:s.store.generation};
    const latest=s.store.capture;
    if(latest?.revision===submitted.revision){delete s.store.capture;captureDraftBuffers.delete(scope);}
    else if(latest){
      const identities=record.capture??advanceDeviceCapture(latest);putCapture(s,{...latest,requestId:identities.requestId,taskId:identities.taskId});
      try{const newer=await afterOtherTab(s,async()=>{const newer=structuredClone(s.store),generation=await writeTaskEditRecord(scope,newer,s.store.generation);s.store.generation=generation;s.raw={...newer,generation};return newer;});if(JSON.stringify(s.store.capture)===JSON.stringify(newer.capture))captureDraftBuffers.delete(scope);}
      catch(e){s.writeError=e instanceof Error?e.message:String(e);throw new Error('The task was saved, but newer capture text could not be stored. Download unsaved text before reloading. '+s.writeError);}
    }
    s.writeError='';return{taskId:submitted.taskId,closed:!s.store.capture,view};
  });s.queue=job.then(()=>{},()=>{});try{return await job;}finally{s.saving=false;setTaskEditorSaving(false);refreshControls();}
}

async function clearConfirmedNativeCapture(s:Session,draft:DeviceCaptureDraft,check:()=>void):Promise<void>{
 check();if(s.store.capture?.requestId!==draft.requestId)return;
 const snapshot=structuredClone(s.store),same=JSON.stringify(snapshot.capture)===JSON.stringify(draft);
 if(same)delete snapshot.capture;else if(snapshot.capture)snapshot.capture=advanceDeviceCapture(snapshot.capture);
 const generation=await writeTaskEditRecord(s.scope,snapshot,s.store.generation);check();
 const latest=s.store.capture;s.store.generation=generation;s.raw={...snapshot,generation};
 if(JSON.stringify(latest)===JSON.stringify(draft)){delete s.store.capture;captureDraftBuffers.delete(s.scope);}
 else if(latest?.requestId===draft.requestId){const identities=snapshot.capture??advanceDeviceCapture(latest);putCapture(s,{...latest,requestId:identities.requestId,taskId:identities.taskId});
  const newer=structuredClone(s.store),next=await writeTaskEditRecord(s.scope,newer,s.store.generation);check();s.store.generation=next;s.raw={...newer,generation:next};if(JSON.stringify(s.store.capture)===JSON.stringify(newer.capture))captureDraftBuffers.delete(s.scope);
 }
}
export async function acknowledgeNativeCapture(original:unknown,scope:string,check:()=>void):Promise<void>{
 check();if(taskEditScope()!==scope)throw Error('Capture account changed. Original draft retained.');
 const s=session();await s.ready;check();const draft=original as DeviceCaptureDraft;
 if(!draft||typeof draft.requestId!=='string'||!Number.isSafeInteger(draft.revision))throw Error('Original capture draft requires review.');
 const job=s.queue.catch(()=>{}).then(()=>clearConfirmedNativeCapture(s,draft,check));s.queue=job.catch(()=>{});await job;
}

export async function positionCaptureRecord(scope:string,parent:string|null,birth?:OutlineBirth):Promise<void>{
 const s=session();if(scope!==s.scope||!s.loaded||s.readError||s.saving||taskEditorSaving||!s.store.capture)throw Error('The capture is not ready to move. Your draft is kept.');
 const d=s.store.capture;if(d.parent===parent&&!birth)return;
 if(d.revision===Number.MAX_SAFE_INTEGER)throw Error('Capture revision is exhausted. Download your draft before continuing.');
 const positioned={...d,parent,...(birth?{outlineBirth:birth}:{}),revision:d.revision+1};putCapture(s,positioned);await persist(s);
}

// Where a new row goes: directly below a task, or a place of its own (row-naming.ts).
export function prepareOutlineCaptureRecord(at:string|Pick<ReturnType<typeof enterPlace>,'parent'|'to'>,open=false):Promise<void>{
 const s=session(),view=workspaceView;
 if(typeof at==='string'&&!local.workspace.tasks.some(t=>t.id===at)||!s.loaded||s.readError||s.saving||taskEditorSaving)throw Error(s.readError||'Wait for device drafts to load before creating a sibling.');
 const prior=s.store.capture&&captureWasCommitted(local.workspace,s.store.capture,true)?undefined:s.store.capture,place=typeof at==='string'?enterPlace(local.workspace,at,open):at;
 const d=prepareDeviceCapture(prior,place.parent);
 if(d.title!==''||d.context!=='')throw Error('Resume or discard the existing draft before creating a sibling.');
 if(d.revision===Number.MAX_SAFE_INTEGER)throw Error('Capture revision is exhausted. Download your draft before continuing.');
 const outlineBirth:OutlineBirth={taskId:d.taskId,graph:outlineGraph(local.workspace),to:place.to};
 const positioned={...d,parent:place.parent,outlineBirth,revision:d.revision+1};putCapture(s,positioned);captureShown.set(s.scope,{title:'',context:''});
 return persist(s).then(()=>{requireWorkspaceView(view);if(taskEditScope()!==s.scope)throw Error('The account changed. Your capture draft is kept.');});
}
