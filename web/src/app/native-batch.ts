import{isPrimaryShortcut}from'../keyboard-shortcuts';
import{createBatchEditorSession,nativeBatchUnsaved,type BatchEditorStorage}from'./native-batch-editor';
import type{BatchEditor}from'./native-batch-storage';
export{nativeBatchUnsaved}from'./native-batch-editor';
import{parseNativeRecoveryBatch,type NativeRecoveryBatch}from'../native-batch-recovery';

type NativeBatchMethod='batch-state'|'batch-add'|'batch-update'|'batch-remove'|'batch-send'|'batch-retry'|'batch-reconcile'|'batch-rebase'|'batch-discard'|'batch-discard-invalid'|'batch-stop'|'batch-recover'|'batch-next'|'batch-select';
type NativeBatchState={workspace:string;draft?:NativeRecoveryBatch;recoveryRequired:boolean;error?:unknown;selectedID?:string;delivered?:number;remaining?:number};
export type NativeBatchIntent={operationId:string;baseVersion:number;sourceSHA256:string;method:NativeBatchMethod;fields:Record<string,unknown>};
type NativeBatchResult={stage:string;operationId?:string;outcomeKind:string|null;returnedDTO:unknown;account?:any;draftBase?:any;publishedVersion?:number|null;review?:{reviewId:string;sourceSHA256:string;accountVersion:number;beforeBridge:string;currentBridge:string}};
type Result=NativeBatchResult;
export type NativeBatchBinding={
 workspaceId:string;
 supports?:(method:NativeBatchMethod)=>boolean;
 editor?:BatchEditorStorage;
 pending?:()=>Promise<boolean>;
 recover?:(action:'recover'|'review'|'resolve'|'rebase'|'cancel',review?:NativeBatchResult['review'])=>Promise<Result>;
 check:()=>void;
 current:()=>{version:number;sourceSHA256:string};
 execute:(intent:NativeBatchIntent)=>Promise<Result>;
 apply:(result:Result)=>Promise<void>;
 retain:(intent:NativeBatchIntent)=>Promise<void>;
 acknowledge:(operationId:string)=>Promise<void>;
};

export function parseNativeBatchState(value:unknown,workspaceId:string):NativeBatchState{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Native Batch state is unavailable.');
 const s=value as NativeBatchState;
 if(Object.keys(s).some(k=>!['workspace','draft','recoveryRequired','error','selectedID','delivered','remaining'].includes(k))||s.workspace!==workspaceId||typeof s.recoveryRequired!=='boolean')throw Error('Native Batch state belongs to another workspace or protocol.');
 for(const n of [s.delivered,s.remaining])if(n!==undefined&&(!Number.isSafeInteger(n)||n<0))throw Error('Native Batch receipt counters are invalid.');
 if(s.selectedID!==undefined&&typeof s.selectedID!=='string')throw Error('Native Batch selection is invalid.');
 if(s.draft!==undefined)parseNativeRecoveryBatch(JSON.stringify(s.draft));
 return structuredClone(s);
}

// The host supplies the common account binding and canonical account apply path.
// This client never appends messages or changes the projected workspace itself.
export function createNativeBatchClient(binding:NativeBatchBinding){
 let busy=false;
 return{async perform(method:NativeBatchMethod,fields:Record<string,unknown>={}):Promise<NativeBatchState>{
  binding.check();if(method==='batch-discard-invalid'&&!binding.supports?.(method))throw Error('This Native authority does not support unreadable Batch discard.');if(busy)throw Error('Wait for the current Native Batch command.');
  busy=true;
  try{
   const current=binding.current(),intent:NativeBatchIntent={operationId:crypto.randomUUID(),baseVersion:current.version,sourceSHA256:current.sourceSHA256,method,fields:structuredClone(fields)};
   await binding.retain(structuredClone(intent));binding.check();
   const result=await binding.execute(intent);binding.check();
   if(result.operationId!==intent.operationId)throw Error('Native Batch operation identity changed. Pending input retained.');
   if(!['published','observed-unchanged'].includes(result.stage)||result.outcomeKind!=='actual-returned')throw Error('Native Batch outcome needs recovery. Retained input will not be sent again automatically.');
   const state=parseNativeBatchState(result.returnedDTO,binding.workspaceId);
   await binding.apply(result);binding.check();
   await binding.acknowledge(intent.operationId);binding.check();
   return state;
  }finally{busy=false;}
 }};
}

import{escapeHtml as esc}from'../plain-links';
import{taskLink}from'../navigation';
import{editTextareaSource,textareaOffset,textareaRawOffset}from'../textarea-source';

type BatchView={workspaceId:string;view:string;selectedID?:string;visibleHead?:number};
let adapter:((view:BatchView)=>NativeBatchBinding)|undefined;
let available=()=>true;
const active=new Set<string>();
const reviewedHeads=new Map<string,number>();
const reviewKey=(view:BatchView,mutationID:string)=>JSON.stringify([viewKey(view),mutationID]);
let recovery:{key:string;result:Result}|undefined;
let observed:{key:string;state:NativeBatchState}|undefined;
const orphaned=new Map<string,Map<string,{batchID:string;body:string;selection:{location:number;length:number}}>>();
const held=new Map<string,{batchID:string;body:string;selection:{location:number;length:number}}>();
const viewKey=(view:BatchView)=>JSON.stringify([adapter?.(view).editor?.key??view.workspaceId,view.view]);
const editors=new Map<string,ReturnType<typeof createBatchEditorSession>>();
function editorSession(view:BatchView){const storage=adapter?.(view).editor;if(!storage)return;const key=viewKey(view);let session=editors.get(key);if(!session){session=createBatchEditorSession(storage);editors.set(key,session);}return session;}
const liveCopy=(saved:BatchEditor|undefined,native:string):BatchEditor|undefined=>saved&&(saved.body===native||saved.base===undefined||saved.base===native)?saved:undefined;
async function restoreEditor(view:BatchView,state:NativeBatchState){
 const session=editorSession(view);if(!session)return;await session.load();const key=viewKey(view),draft=state.draft;if(!draft)return;
 const saved=session.get(draft.batchID);if(!saved)return;
 if(saved.body===draft.body){if(saved.base!==draft.body)void session.save({...saved,base:draft.body});return;}
 if(liveCopy(saved,draft.body)){if(!held.has(key))held.set(key,saved);return;}
 if(saved.body!==saved.base){let old=orphaned.get(key);if(!old){old=new Map();orphaned.set(key,old);}old.set(saved.batchID+' (device copy)',{...saved,batchID:saved.batchID+' (device copy)'});}
}
export const nativeBatchComposerForced=(view:BatchView):boolean=>nativeBatchComposerGate(view).forceBatch;
export function configureNativeBatch(factory:(view:BatchView)=>NativeBatchBinding,isAvailable=()=>true):void{adapter=factory;available=isAvailable;observed=undefined;reviewedHeads.clear();}
export function nativeBatchComposerGate(view:BatchView,hasRetainedMessageEdit=false):Readonly<{forceBatch:boolean;switchingLocked:boolean}>{
 const state=available()&&observed&&observed.key===viewKey(view)?observed.state:undefined;
 const forceBatch=state?.recoveryRequired===true||state?.draft?.phase==='submitted';
 return Object.freeze({forceBatch,switchingLocked:forceBatch||hasRetainedMessageEdit});
}
export async function performNativeBatch(view:BatchView,method:NativeBatchMethod,fields:Record<string,unknown>={}):Promise<NativeBatchState>{
 if(!adapter)throw Error('Native Batch is unavailable. Connect its Native account authority before composing.');
 const key=viewKey(view);if(active.has(key))throw Error('Wait for the current Native Batch command.');
 active.add(key);try{
  const client=createNativeBatchClient(adapter(view)),session=editorSession(view);let pending=held.get(key);
  if(!['batch-state','batch-recover','batch-discard-invalid'].includes(method)){
   if(pending&&pending.batchID!==(observed?.key===key?observed.state.draft?.batchID:undefined)){
    if(method!=='batch-add'||observed?.key!==key||observed.state.draft)throw Error('The Native batch changed. Your older input is retained for review and download.');
    let old=orphaned.get(key);if(!old){old=new Map();orphaned.set(key,old);}old.set(pending.batchID,pending);held.delete(key);pending=undefined;
   }
   await session?.flush();
  }
  if(['batch-add','batch-remove'].includes(method)&&pending){await client.perform('batch-update',{body:pending.body,selection:pending.selection});if(held.get(key)===pending)held.delete(key);}
  const state=await client.perform(method,fields);observed={key,state};await restoreEditor(view,state);return state;
 }finally{active.delete(key);}
}
export async function recoverBatchView(view:BatchView,action:'recover'|'review'|'resolve'|'rebase'|'cancel'='recover'):Promise<void>{
 if(!adapter)throw Error('Native Batch connection unavailable.');const key=viewKey(view);if(active.has(key))throw Error('Wait for the current Native Batch command.');
 active.add(key);try{const b=adapter(view);if(!b.recover)throw Error('Native Batch recovery unavailable.');const result=await b.recover(action,recovery?.key===key?recovery.result.review:undefined);b.check();recovery={key,result};
 if(['published','observed-unchanged','cancelled-before-dispatch'].includes(result.stage)){
  if(result.outcomeKind==='actual-returned'){observed={key,state:parseNativeBatchState(result.returnedDTO,b.workspaceId)};await restoreEditor(view,observed.state);}else observed=undefined;recovery=undefined;
 }
 }finally{active.delete(key);}
}
export function nativeBatchComposer(view:BatchView):string{
 if(!available())return '<section class="batch-prompt"><p>Check the private account connection for this workspace to load Native Batch and review its device text.</p></section>';
 const key=viewKey(view),r=recovery?.key===key?recovery.result:undefined;
 const recoveryUI=`<section class="batch-prompt"><button data-native-recovery="recover">Check retained Batch command</button>${r?`<p role="status">Retained command: ${esc(r.stage)}. The original command will not be resent.</p>${r.stage==='prepared'?'<button data-native-recovery="cancel">Cancel before dispatch</button>':''}${r.review?`<details><summary>Review before and current Native source</summary><pre>${esc(r.review.beforeBridge)}</pre><pre>${esc(r.review.currentBridge)}</pre></details><button data-native-recovery="review">Refresh review</button><button data-native-recovery="resolve">Accept this observed source</button>`:''}${r.stage==='publication-stale'?'<button data-native-recovery="rebase">Rebase account publication</button>':''}`:''}</section>`;
 const session=editorSession(view),current=observed?.key===key?observed.state.draft?.batchID:undefined;
 const copies=[...(session?.all()??[]),...(orphaned.get(key)?.values()??[])];const old=held.get(key);if(old&&!copies.some(e=>e.batchID===old.batchID))copies.push(old);
 const orphan=copies.filter(e=>e.batchID!==current);
 return recoveryUI+(orphan.length?`<section class="batch-prompt"><p>Earlier device Batch text is retained for review.</p>${orphan.map(e=>`<details><summary>Earlier Batch editor</summary><pre>${esc(e.body)}</pre><p>UTF-16 selection: ${e.selection.location}, ${e.selection.length}</p></details>`).join('')}<button data-native-editor-download>Download device Batch text</button></section>`:'')+nativeBatchContent(view);
}
function nativeBatchContent(view:BatchView):string{
 const state=observed?.key===viewKey(view)?observed.state:undefined,d=state?.draft;
 if(!adapter)return '<section class="batch-prompt"><p>Native Batch connection is unavailable. Your source remains saved.</p></section>';
 if(!state)return '<section class="batch-prompt"><button id="native-batch-load">Load Native Batch</button></section>';
 if(state.recoveryRequired)return `<section class="batch-prompt"><p>Native Batch draft is unsupported or unreadable. The original source is retained. Reply editing and sending are unavailable.</p><button data-native-batch="batch-recover">Check preserved draft</button>${adapter(view).supports?.('batch-discard-invalid')?'<button data-native-batch="batch-discard-invalid">Discard saved batch…</button>':''}</section>`;
 if(!d)return `<section class="batch-prompt">${state.delivered!==undefined?`<p role="status">${state.delivered} delivered · ${state.remaining??0} remaining</p>`:''}<p>Choose Reply on one or more comments to build a batch response.</p></section>`;
 const retained=held.get(viewKey(view)),draft=retained?.batchID===d.batchID?retained:liveCopy(editorSession(view)?.get(d.batchID),d.body)??d;
 return `<section class="batch-composer" aria-label="Native Batch reply"><strong>Batch reply</strong>${draft.body!==d.body?`<details><summary>Native saved draft</summary><pre>${esc(d.body)}</pre><p>UTF-16 selection: ${d.selection.location}, ${d.selection.length}</p></details>`:''}<p>${d.targets.length} comments · ${d.deliveries.length} tasks</p>${d.targets.map(t=>`<div class="batch-target"><a data-native-target href="${esc(taskLink(view.workspaceId,t.nodeID,t.messageID))}" aria-label="${esc(`Open ${t.taskTitle}, ${t.preview}`)}"><strong>${esc(t.taskTitle)}</strong><span>${esc(t.preview)}</span></a>${d.phase==='composing'?`<button data-native-remove="${esc(t.messageID)}" data-node="${esc(t.nodeID)}">Remove</button>`:''}</div>`).join('')}${d.phase==='composing'?`<textarea id="native-batch-editor" aria-label="Batch reply" aria-keyshortcuts="Meta+Enter Control+Enter">${esc(draft.body)}</textarea><p id="native-batch-editor-status" role="status">Device editor autosaves here; Save draft also saves to Native.</p><button data-native-editor-download>Download device Batch text</button><button id="native-batch-editor-retry" hidden>Retry device save</button><button data-native-batch="batch-update">Save draft</button><button data-native-batch="batch-send">Send batch</button><button data-native-batch="batch-discard">Discard</button>`:`<p role="status">${state.delivered??0} delivered · ${state.remaining??d.deliveries.length} remaining</p>${d.deliveries.map(delivery=>{
 const target=d.targets.find(t=>t.nodeID===delivery.nodeID),title=target?.taskTitle??'Unavailable task';
 const review=reviewedHeads.has(reviewKey(view,delivery.mutationID));
 const action=review||view.selectedID===delivery.nodeID?`<button data-native-rebase="${esc(delivery.mutationID)}">${review?"I've reviewed it":'Review'}</button>`:target?`<a href="${esc(taskLink(view.workspaceId,target.nodeID,target.messageID))}">Review</a>`:'';
 return `<div>${esc(title)}: ${'blockedStale'in delivery.state?`newer activity needs review ${action}`:esc(Object.keys(delivery.state)[0])}</div>`;
 }).join('')}<button data-native-batch="batch-reconcile">Reconcile</button><button data-native-batch="batch-retry">Retry</button><button data-native-batch="batch-stop">Stop…</button>`}${state.error?'<p role="alert">Native Batch needs review. Retained input was kept.</p>':''}</section>`;
}
export function bindNativeBatch(view:BatchView,updated:()=>void,failed:(error:unknown)=>void):void{
 if(!available())return;
 const editor=document.querySelector<HTMLTextAreaElement>('#native-batch-editor'),key=viewKey(view),d=observed?.key===key?observed.state.draft:undefined;
 const session=editorSession(view);let composing=false,running=false,retainEditor:(()=>void)|undefined;
 const retained=held.get(key),matching=retained?.batchID===d?.batchID?retained:undefined;
 const device=d&&liveCopy(session?.get(d.batchID),d.body);let raw=matching?.body??device?.body??d?.body??'';
 const status=()=>{const node=document.getElementById('native-batch-editor-status');if(node)node.textContent=session?.failure?'Device save failed. Keep this page open and download device Batch text. Send is blocked.':session?'Editor saved on this device. Save draft also saves to Native.':'Device autosave unavailable. Keep this page open and download device Batch text.';const retry=document.getElementById('native-batch-editor-retry');if(retry)retry.hidden=!session?.failure;};
 if(editor&&d){
  const selection=matching?.selection??device?.selection??d.selection;editor.value=raw;editor.setSelectionRange(textareaOffset(raw,selection.location),textareaOffset(raw,selection.location+selection.length));
  const retain=()=>{raw=editTextareaSource(raw,editor.value);const start=textareaRawOffset(raw,editor.selectionStart),end=textareaRawOffset(raw,editor.selectionEnd),draft={batchID:d.batchID,body:raw,selection:{location:start,length:end-start},base:observed?.key===key&&observed.state.draft?.batchID===d.batchID?observed.state.draft.body:d.body};const previous=(!composing&&session?liveCopy(session.get(d.batchID),d.body):held.get(key))??d;if(previous.batchID===draft.batchID&&previous.body===draft.body&&previous.selection.location===draft.selection.location&&previous.selection.length===draft.selection.length)return;const prior=held.get(key);if(prior&&prior.batchID!==draft.batchID){let old=orphaned.get(key);if(!old){old=new Map();orphaned.set(key,old);}old.set(prior.batchID,prior);}held.set(key,draft);nativeBatchUnsaved.set(JSON.stringify([adapter?.(view).editor?.key??key,d.batchID]),draft);if(!composing&&session){const node=document.getElementById('native-batch-editor-status');if(node)node.textContent='Saving editor on this device…';void session.save(draft).then(status);}};
  retainEditor=retain;editor.oninput=retain;editor.onselect=retain;editor.addEventListener('compositionstart',()=>{composing=true;});editor.addEventListener('compositionend',()=>{composing=false;retain();});
 }
 document.querySelectorAll<HTMLAnchorElement>('[data-native-target]').forEach(link=>{link.addEventListener('click',()=>retainEditor?.());});
 const run=async(method:NativeBatchMethod,fields:Record<string,unknown>={})=>{
  if(composing)throw Error('Finish text composition first. Your input is retained.');
  if(running)return;running=true;
  const frozen=held.get(key),locked=['batch-send','batch-discard','batch-stop'].includes(method);
  if(editor&&locked)editor.readOnly=true;
  try{
   await session?.flush();
   if(['batch-send','batch-update'].includes(method)&&frozen)await performNativeBatch(view,'batch-update',{body:frozen.body,selection:frozen.selection});
   if(method!=='batch-update'){const state=await performNativeBatch(view,method,fields);if(method==='batch-send'&&state.error&&state.draft?.phase==='composing')throw Error(typeof state.error==='object'&&Object.hasOwn(state.error,'noncanonicalBody')?'The response contains decomposed Unicode that the canonical message format cannot preserve. Your exact draft is saved; edit the text before sending.':'Native Batch could not send. Your exact draft and selection are retained.');}
   if(['batch-send','batch-update','batch-discard','batch-stop'].includes(method)&&held.get(key)===frozen)held.delete(key);
   if(method==='batch-update')status();else updated();
  }finally{running=false;if(editor&&locked)editor.readOnly=false;}
 };
 if(editor)editor.onkeydown=event=>{
  if(composing||!isPrimaryShortcut(event,'Enter'))return;
  event.preventDefault();void run('batch-send').catch(failed);
 };
 if(session?.failure)status();
 document.getElementById('native-batch-editor-retry')?.addEventListener('click',()=>{void session?.retry().then(status).catch(status);});
 document.querySelectorAll<HTMLButtonElement>('[data-native-editor-download]').forEach(button=>{button.onclick=()=>{
  const copies=new Map([...(session?.all()??[]),...(orphaned.get(key)?.values()??[])].map(e=>[e.batchID,e]));const current=held.get(key);if(current)copies.set(current.batchID,current);
  const url=URL.createObjectURL(new Blob([JSON.stringify({kind:'device-native-batch-editors',workspaceId:view.workspaceId,editors:[...copies.values()]},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='device-batch-editors.json';link.click();URL.revokeObjectURL(url);
 };});
 document.getElementById('native-batch-load')?.addEventListener('click',()=>{void (async()=>{const b=adapter!(view);if(await b.pending?.())await recoverBatchView(view);else await run('batch-state');updated();})().catch(failed);});
 document.querySelectorAll<HTMLButtonElement>('[data-native-recovery]').forEach(button=>{button.onclick=()=>{const action=button.dataset.nativeRecovery as 'recover'|'review'|'resolve'|'rebase'|'cancel';if(['resolve','rebase','cancel'].includes(action)&&!confirm('Apply this explicit recovery choice? The original command will not be resent.'))return;button.disabled=true;void recoverBatchView(view,action).then(updated).catch(failed).finally(()=>{button.disabled=false;});};});
 document.querySelectorAll<HTMLButtonElement>('[data-native-batch]').forEach(button=>{button.onclick=()=>{const method=button.dataset.nativeBatch as NativeBatchMethod;if(method==='batch-discard-invalid'&&!confirm('Discard unreadable batch reply? Saved delivery progress is unreadable and cannot be recovered. Discarding it may leave already delivered messages in their tasks. Cancel keeps the saved batch.'))return;if(['batch-stop','batch-discard'].includes(method)&&!confirm(method==='batch-stop'?'Stop this batch? Delivered replies remain saved.':'Discard this unsent batch?'))return;button.disabled=true;void run(method).catch(failed).finally(()=>{button.disabled=false;});};});
 document.querySelectorAll<HTMLButtonElement>('[data-native-remove]').forEach(button=>{button.onclick=()=>{void run('batch-remove',{node:button.dataset.node,messageID:button.dataset.nativeRemove}).catch(failed);};});
 document.querySelectorAll<HTMLButtonElement>('[data-native-rebase]').forEach(button=>{button.onclick=()=>{
  const mutationID=button.dataset.nativeRebase!,review=reviewKey(view,mutationID),head=reviewedHeads.get(review);
  if(head===undefined){
   const delivery=d?.deliveries.find(item=>item.mutationID===mutationID);
   if(delivery?.nodeID!==view.selectedID||!Number.isSafeInteger(view.visibleHead))return;
   reviewedHeads.set(review,view.visibleHead!);updated();return;
  }
  button.disabled=true;
  void run('batch-rebase',{mutationID,reviewedHead:head}).catch(failed).finally(()=>{reviewedHeads.delete(review);button.disabled=false;updated();});
 };});
}
