import{editTextareaSource,textareaOffset,textareaRawOffset}from'../textarea-source';
import{appendBatchAttempt,batchAttemptRevision,batchTaskRevision,beginBatchAttempt,finishBatchExecution,prepareBatchExecution,rebaseBatchAttempt,reconcileBatchAttempt,stopBatchExecution}from'../batch-execution';
import{addBatchTarget,batchSelection,newBatchReply,removeBatchTarget,updateBatchReply,type BatchSelection}from'../batch-reply';
import{workspaceFeatures,type Workspace}from'../model';
import{currentRevision,currentText}from'../personal-schema';
import{DraftCoalescer}from'../draft-queue';
import{taskLink}from'../navigation';
import{escapeHtml as esc}from'../plain-links';
import{error,message,on}from'./dom';
import{commit,local,recoverPreparedWrite,render,saveQueue,selected,selectTask,workspaceView}from'./state';
import type{Local}from'../storage';
type Buffer={workspaceId:string;batchID:string;view:string;text:string;selection:BatchSelection;sequence:number;failed?:boolean};
export const batchReplyBuffers=new Map<string,Buffer>();
let scope='',mode:'batch'|'task'='batch',sequence=0,composing=false,working=false,stopRequested=false;
let runJob:Promise<void>|undefined;
let compositionEditor:HTMLTextAreaElement|null=null;
const compositionQueue:{view:string;batchID:string|undefined;run:()=>Promise<void>;resolve:()=>void;reject:(e:unknown)=>void}[]=[];
function afterComposition(run:()=>Promise<void>):Promise<void>{if(!composing)return run();return new Promise((resolve,reject)=>{compositionQueue.push({view:workspaceView,batchID:local.workspace.batchReply?.batchID,run,resolve,reject});compositionEditor?.blur();});}
async function flushComposition():Promise<void>{while(compositionQueue.length){const op=compositionQueue.shift()!;try{if(op.view!==workspaceView||op.batchID!==local.workspace.batchReply?.batchID)throw Error('The batch changed while text composition finished. Review the retained text and targets.');await op.run();op.resolve();}catch(e){op.reject(e);}}}
export const batchWriteRecoveries=new Map<string,{view:string;before:Local;prepared:Local}>();
const reviewedTargets=new Map<string,string>(),recoveryKey=(view:string,id:string)=>JSON.stringify([view,id]);
function requireBatchRecovered(view:string,id:string|undefined):void{if(id&&batchWriteRecoveries.has(recoveryKey(view,id)))throw Error('The batch storage result is uncertain. Recover the saved batch before continuing.');}
const saves=new DraftCoalescer<Local>(()=>saveQueue),key=(wid:string,batchID:string,view:string)=>JSON.stringify([view,wid,batchID]);
// The beta offers Batch only while a batch reply spans more than one task: one conversation needs one composer.
const batchOffered=(w:Workspace)=>(w.batchReply?.deliveries.length??0)>1;
export function conversationComposerMode(w:Workspace,id:string,ordinary:string):'batch'|'task'{const next=JSON.stringify([workspaceView,w.id,id]);if(next!==scope){scope=next;mode=!ordinary.length&&w.batchReply&&batchOffered(w)?'batch':'task';}if(!batchOffered(w))mode='task';if(w.batchExecution)mode='batch';return mode;}
export const batchComposerSelected=():boolean=>mode==='batch';
export function showTaskComposer():void{mode='task';}
function assign(w:Workspace,value:Workspace['batchReply']):void{if(value)w.batchReply=value;else delete w.batchReply;w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...workspaceFeatures(w)])].sort();}
export function composerPicker(w:Workspace):string{if(w.batchExecution||!batchOffered(w)||mode==='task'&&!w.batchReply&&!w.messages?.length)return'';return `<div class="reply-composer-mode" role="group" aria-label="Reply composer mode"><button type="button" id="composer-batch" aria-pressed="${mode==='batch'}" ${w.editDrafts?.length?'disabled':''}>Batch</button><button type="button" id="composer-task" aria-pressed="${mode==='task'}" ${w.editDrafts?.length?'disabled':''}>This task</button></div>`;}
export function batchComposer(w:Workspace):string{
 const d=w.batchReply;if(!d)return '<section class="batch-prompt" aria-label="Batch composer. Choose Reply on a message to begin."><p>Choose Reply on one or more messages to answer them together.</p></section>';
 const run=w.batchExecution,uncertain=batchWriteRecoveries.has(recoveryKey(workspaceView,d.batchID));
 const buffer=batchReplyBuffers.get(key(w.id,d.batchID,workspaceView)),body=buffer?.text??d.body;
 return `<section class="batch-composer" aria-label="Batch reply composer"><header><strong>Batch reply</strong><small>${d.targets.length} comment${d.targets.length===1?'':'s'} · ${d.deliveries.length} task${d.deliveries.length===1?'':'s'}</small><span>${run?'Submitted':'Composing'}</span></header><div class="batch-targets" aria-label="Reply targets">${d.targets.map((t,i)=>`<div class="batch-target"><a href="${esc(taskLink(w.id,t.nodeID,t.messageID))}" aria-label="${esc('Open '+t.taskTitle+', '+t.preview)}"><strong>${esc(t.taskTitle)}</strong><span>${esc(t.preview)}</span></a><button type="button" data-batch-remove="${i}" ${run||working||uncertain?'disabled':''} aria-label="${esc('Remove reply target from '+t.taskTitle)}">×</button></div>`).join('')}</div>${uncertain?`<p role="status">The batch storage result is uncertain. Recover the saved batch before continuing.</p><button type="button" id="batch-recover" ${working?'disabled':''}>Recover</button>`:run?`<p role="status">${run.attempts.filter(a=>a.state==='saved').length} of ${run.attempts.length} task replies saved on this device${working?'…':''}</p><div class="batch-progress">${run.attempts.map((a,i)=>`<div><span>${esc(w.tasks.find(t=>t.id===a.taskId)?.title??'Unavailable task')}: ${esc(a.state==='attempting'?(working?'Saving…':'Needs recovery'):{saved:'Saved',pending:'Pending','blocked-stale':'Newer activity needs review','blocked-target':'Reply target unavailable','blocked-receipt':'Saved reply needs review','blocked-write':'Could not save'}[a.state])}</span>${a.state==='blocked-stale'?`<button type="button" data-batch-review="${i}" ${working?'disabled':''}>${reviewedTargets.get(recoveryKey(workspaceView,run.batchID)+':'+a.messageID)===batchAttemptRevision(w,i)?"I've reviewed it":'Review'}</button>`:''}${a.error?`<p>${esc(a.error)}</p>`:''}</div>`).join('')}</div><div class="tool-actions"><button type="button" id="batch-stop">${working?'Stop after current save…':'Stop…'}</button><button type="button" id="batch-recover" ${working?'disabled':''}>Recover</button><button type="button" id="batch-retry" ${working?'disabled':''}>Retry</button></div>`:`<label class="visually-hidden" for="batch-reply-editor">Batch reply</label><textarea id="batch-reply-editor" placeholder="Write one response for all selected comments…">${esc(body)}</textarea><p id="batch-draft-status" role="status">${buffer?buffer.failed?'Batch draft could not save. Keep this page open or download unsaved text.':'Saving batch draft…':'Batch draft saved on this device.'}</p><div class="tool-actions"><button type="button" id="batch-discard">Discard</button><button type="button" id="batch-send" ${!d.targets.length||working?'disabled':''}>Send batch</button></div>`}</section>`;
}
const hasEdit=(w:Workspace)=>!!w.editDrafts?.length;
export async function addConversationBatchTarget(taskId:string,messageId:string,expected:{revision:string;text:string},view:string):Promise<void>{
 if(composing)return afterComposition(()=>addConversationBatchTarget(taskId,messageId,expected,view));const wid=local.workspace.id;
 await commit(current=>{
  requireBatchRecovered(view,current.workspace.batchReply?.batchID);const w=current.workspace,m=w.messages?.find(m=>m.id===messageId&&m.taskId===taskId),t=w.tasks.find(t=>t.id===taskId);
  if(w.id!==wid||!m||!t||m.withdrawnAt!==undefined||currentRevision(m)!==expected.revision||currentText(m)!==expected.text)throw Error('The reply target changed. Review it before adding it to the batch.');
  if(w.batchExecution)throw Error('This batch was submitted. Recover or finish it before changing targets.');
  if(hasEdit(w)||w.drafts?.some(d=>d.taskId===taskId&&d.text.length))throw Error('Save or discard the existing message draft or edit before starting a batch reply.');
  const head=w.nativeCapacity?.nodes[taskId]?.head??null;
  const held=w.batchReply&&batchReplyBuffers.get(key(w.id,w.batchReply.batchID,view));if(held)assign(w,updateBatchReply(w.batchReply!,held.text,held.selection));
  const existing=w.batchReply?.targets.some(t=>t.nodeID===taskId&&t.messageID===messageId),next=addBatchTarget(w.batchReply??newBatchReply(),{nodeID:taskId,messageID:messageId,taskTitle:t.title,preview:currentText(m).replaceAll('\n',' ').slice(0,160),observedHead:head});if(!existing&&next.webVersions?.[taskId]===undefined)next.webVersions={...next.webVersions,[taskId]:batchTaskRevision(w,taskId)};assign(w,next);return{...current,dirty:true};
 },true,{view});if(view===workspaceView&&selected===taskId){mode='batch';message('');render();focusBatchEditor();}
}
function focusBatchEditor():void{const editor=document.querySelector<HTMLTextAreaElement>('#batch-reply-editor'),d=local.workspace.batchReply;if(editor&&d&&!local.workspace.batchExecution){editor.focus();editor.setSelectionRange(textareaOffset(d.body,d.selection.location),textareaOffset(d.body,d.selection.location+d.selection.length));}}
export function bindBatchComposer():void{
 if(composing&&compositionEditor&&!compositionEditor.isConnected){composing=false;compositionEditor=null;for(const op of compositionQueue.splice(0))op.reject(Error('The editor changed during text composition. Its raw text is retained; review before changing targets.'));}
 for(const [id,next]of[['composer-batch','batch'],['composer-task','task']]as const)on(id,'click',()=>{mode=next;message('');render();document.getElementById(id)?.focus();});
 const editor=document.querySelector<HTMLTextAreaElement>('#batch-reply-editor'),d=local.workspace.batchReply;
 if(editor&&d&&!local.workspace.batchExecution){
  const wid=local.workspace.id,view=workspaceView,batchID=d.batchID,k=key(wid,batchID,view),held=batchReplyBuffers.get(k),initial=held??d;let rawValue=held?.text??d.body;editor.value=rawValue;editor.setSelectionRange(textareaOffset(rawValue,initial.selection.location),textareaOffset(rawValue,initial.selection.location+initial.selection.length));
  const persist=(force=false,edited=false)=>{
   if(edited)rawValue=editTextareaSource(rawValue,editor.value);const text=rawValue,start=textareaRawOffset(text,editor.selectionStart),end=textareaRawOffset(text,editor.selectionEnd),selection=batchSelection({location:start,length:end-start},text),current=batchReplyBuffers.get(k)??local.workspace.batchReply;
   if(!current||!force&&current.selection.location===selection.location&&current.selection.length===selection.length&&('text'in current?current.text:current.body)===text)return;
   const n=++sequence;batchReplyBuffers.set(k,{workspaceId:wid,batchID,view,text,selection,sequence:n});const status=document.getElementById('batch-draft-status');if(status)status.textContent='Saving batch draft…';
   void saves.save(k,JSON.stringify({text,selection}),latest=>commit(current=>{requireBatchRecovered(view,batchID);const w=current.workspace;if(w.id!==wid||w.batchReply?.batchID!==batchID||w.batchExecution||hasEdit(w))throw Error('The batch changed before this draft could save. Keep a copy of your text.');const value=JSON.parse(latest()) as {text:string;selection:BatchSelection};assign(w,updateBatchReply(w.batchReply,value.text,value.selection));return{...current,dirty:true};},true,{view})).then(()=>{if(batchReplyBuffers.get(k)?.sequence===n)batchReplyBuffers.delete(k);if(editor.isConnected&&status)status.textContent='Batch draft saved on this device.';}).catch(e=>{const buffer=batchReplyBuffers.get(k);if(buffer?.sequence===n)buffer.failed=true;if(editor.isConnected&&status)status.textContent='Batch draft could not save. Keep this page open or download unsaved text.';error(e);});
  };
  const holdComposition=(edited=false)=>{if(edited)rawValue=editTextareaSource(rawValue,editor.value);const start=textareaRawOffset(rawValue,editor.selectionStart),end=textareaRawOffset(rawValue,editor.selectionEnd);batchReplyBuffers.set(k,{workspaceId:wid,batchID,view,text:rawValue,selection:{location:start,length:end-start},sequence:++sequence});const status=document.getElementById('batch-draft-status');if(status)status.textContent='Finish text composition to save. Raw input is held in this page.';};
  editor.oninput=()=>{if(composing)holdComposition(true);else persist(false,true);};editor.onselect=()=>{if(!composing)persist();};editor.addEventListener('compositionstart',()=>{composing=true;compositionEditor=editor;const send=document.getElementById('batch-send')as HTMLButtonElement|null;if(send)send.disabled=true;holdComposition();});editor.addEventListener('compositionend',()=>{composing=false;compositionEditor=null;persist(true,true);const send=document.getElementById('batch-send')as HTMLButtonElement|null;if(send)send.disabled=!local.workspace.batchReply?.targets.length;void flushComposition();});
 }
 document.querySelectorAll<HTMLButtonElement>('[data-batch-remove]').forEach(button=>{const w=local.workspace,view=workspaceView,held=w.batchReply,t=held?.targets[Number(button.dataset.batchRemove)];if(!t||!held)return;button.onclick=()=>{if(composing){void afterComposition(async()=>{button.click();}).catch(error);return;}button.disabled=true;void commit(current=>{requireBatchRecovered(view,held.batchID);if(current.workspace.id!==w.id||current.workspace.batchReply?.batchID!==held.batchID||current.workspace.batchExecution||hasEdit(current.workspace))throw Error('The batch changed. Review its current targets.');const b=batchReplyBuffers.get(key(w.id,held.batchID,view));if(b)assign(current.workspace,updateBatchReply(current.workspace.batchReply,b.text,b.selection));assign(current.workspace,removeBatchTarget(current.workspace.batchReply,t.nodeID,t.messageID));return{...current,dirty:true};},true,{view}).then(()=>{render();focusBatchEditor();}).catch(error);};});
 on('batch-discard','click',()=>{if(composing){const button=document.getElementById('batch-discard');void afterComposition(async()=>{button?.click();}).catch(error);return;}const w=local.workspace,view=workspaceView,id=w.batchReply?.batchID;if(!id)return;void commit(current=>{requireBatchRecovered(view,id);if(current.workspace.id!==w.id||current.workspace.batchReply?.batchID!==id||current.workspace.batchExecution)throw Error('The batch changed. Review it before discarding.');assign(current.workspace,undefined);return{...current,dirty:true};},true,{view}).then(()=>{batchReplyBuffers.delete(key(w.id,id,view));render();document.getElementById('composer-batch')?.focus();}).catch(error);});
 const captured=local.workspace.batchReply?.batchID,view=workspaceView;
 on('batch-send','click',()=>{if(!composing&&captured&&!working){runJob=sendBatch(captured,view,false);void runJob.catch(error);}});
 on('batch-retry','click',()=>{if(captured&&!working){runJob=sendBatch(captured,view,true);void runJob.catch(error);}});
 on('batch-recover','click',()=>{if(captured&&!working)void recoverBatch(captured,view).catch(error);});
 on('batch-stop','click',()=>{stopRequested=true;void(async()=>{if(runJob)await runJob.catch(()=>{});await stopBatch(captured!,view);})().catch(error);});
 editor?.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.isComposing&&!composing){e.preventDefault();document.getElementById('batch-send')?.click();}});
 document.querySelectorAll<HTMLButtonElement>('[data-batch-review]').forEach(button=>{const index=Number(button.dataset.batchReview),w=local.workspace,a=w.batchExecution?.attempts[index],expected=a&&batchAttemptRevision(w,index);if(!a||!expected)return;button.onclick=()=>{const k=recoveryKey(view,captured!)+':'+a.messageID;if(reviewedTargets.get(k)!==expected){reviewedTargets.set(k,expected);selectTask(a.taskId,a.primaryTargetID);return;}void saveBatchMutation(captured!,view,current=>{rebaseBatchAttempt(current,index,expected);}).then(()=>{reviewedTargets.delete(k);render();}).catch(error);};});

}

class BatchWriteFailure extends Error{readonly definitive:boolean;constructor(reason:unknown,definitive:boolean){super(reason instanceof Error?reason.message:String(reason));this.definitive=definitive;}}
async function saveBatchMutation(batchID:string,view:string,transform:(w:Workspace)=>boolean|void):Promise<void>{
 requireBatchRecovered(view,batchID);let before:Local|undefined,prepared:Local|undefined;
 try{await commit(current=>{if(current.workspace.batchReply?.batchID!==batchID)throw Error('The batch changed. Review the currently saved batch.');before=structuredClone(current);if(transform(current.workspace)===false)return null;current.dirty=true;prepared=structuredClone(current);return current;},true,{view});}
 catch(e){if(before&&prepared){try{const result=await recoverPreparedWrite(view,before,prepared);if(result==='saved'){batchWriteRecoveries.delete(recoveryKey(view,batchID));return;}batchWriteRecoveries.delete(recoveryKey(view,batchID));throw new BatchWriteFailure(e,true);}catch(problem){if(problem instanceof BatchWriteFailure)throw problem;batchWriteRecoveries.set(recoveryKey(view,batchID),{view,before,prepared});throw new BatchWriteFailure(problem,false);}}throw new BatchWriteFailure(e,true);}
}
async function sendBatch(batchID:string,view:string,retry:boolean):Promise<void>{
 working=true;stopRequested=false;message('');
 try{
  if(!retry)await saveBatchMutation(batchID,view,w=>{const b=w.batchReply&&batchReplyBuffers.get(key(w.id,w.batchReply.batchID,view));if(b)assign(w,updateBatchReply(w.batchReply!,b.text,b.selection));prepareBatchExecution(w);});
  batchReplyBuffers.delete(key(local.workspace.id,batchID,view));render();
  await saveBatchMutation(batchID,view,w=>{const before=JSON.stringify(w.batchExecution);for(let i=0;i<(w.batchExecution?.attempts.length??0);i++)reconcileBatchAttempt(w,i);return JSON.stringify(w.batchExecution)!==before;});
  if(local.workspace.batchExecution?.attempts.some(a=>a.state==='blocked-receipt'))throw Error('A saved reply receipt conflicts. No remaining replies were sent.');
  const count=local.workspace.batchExecution?.attempts.length??0;
  for(let i=0;i<count&&!stopRequested;i++){
   let append=false;await saveBatchMutation(batchID,view,w=>{const before=JSON.stringify(w.batchExecution);append=beginBatchAttempt(w,i);return JSON.stringify(w.batchExecution)!==before;});if(!append)continue;
   render();try{await saveBatchMutation(batchID,view,w=>{appendBatchAttempt(w,i);});}
   catch(e){if(e instanceof BatchWriteFailure&&e.definitive)await saveBatchMutation(batchID,view,w=>{const a=w.batchExecution?.attempts[i];if(a&&reconcileBatchAttempt(w,i)==='absent'){a.state='blocked-write';a.error=e.message;}});throw e;}
   render();
  }
  if(!stopRequested){let complete=false;await saveBatchMutation(batchID,view,w=>{complete=finishBatchExecution(w);return complete;});if(complete)message('Batch replies saved on this device.');}
 }finally{working=false;if(view===workspaceView)render();}
}
async function recoverBatch(batchID:string,view:string):Promise<void>{
 const proof=batchWriteRecoveries.get(recoveryKey(view,batchID));if(proof){await recoverPreparedWrite(view,proof.before,proof.prepared);batchWriteRecoveries.delete(recoveryKey(view,batchID));if(local.workspace.batchReply?.batchID!==batchID){render();message('The batch was already saved. No reply was duplicated.');return;}}
 await saveBatchMutation(batchID,view,w=>{for(let i=0;i<(w.batchExecution?.attempts.length??0);i++){const a=w.batchExecution!.attempts[i],result=reconcileBatchAttempt(w,i);if(result==='absent'&&a.state==='attempting')a.state='pending';}});render();message('Saved batch state recovered. Retry sends only replies still missing.');
}
async function stopBatch(batchID:string,view:string):Promise<void>{
 if(view!==workspaceView||local.workspace.batchReply?.batchID!==batchID)return;requireBatchRecovered(view,batchID);const copy=structuredClone(local.workspace),counts=stopBatchExecution(copy);
 if(!confirm(`Stop this batch? ${counts.saved} task replies are already saved; ${counts.remaining} will not be sent. Saved replies stay unchanged.`)){stopRequested=false;return;}
 await saveBatchMutation(batchID,view,w=>{const current=stopBatchExecution(w);if(current.saved!==counts.saved||current.remaining!==counts.remaining)throw Error('Batch progress changed. Review Stop again.');});stopRequested=false;render();message('Batch stopped. Saved replies remain in their conversations.');
}
