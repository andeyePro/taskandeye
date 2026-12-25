import{parseNativeBridge}from'../native-schema';
import{readNativeControlRecord}from'../storage';
import{ownerPost}from'../native-owner';
import{clearNativeControl,dispatchNativeControl,prepareNativeControl,reconcileNativeControl,terminalControl,type ControlMethod,type ControlPending,type ControlRecord}from'../native-control';
import{type OutlineDestination,outlineMoveParents}from'../outline-moves';
import{accountInfo}from'./sync-account';
import{nativeActionBinding,applyNativeAccount,renderNativeResult}from'./native-owner';
import{local}from'./state';
type Binding=ReturnType<typeof nativeActionBinding>;
async function apply(result:any,b:Binding,p:ControlPending,acknowledge?:(original:unknown)=>Promise<void>):Promise<void>{
 b.check();if(result.operationId!==p.request.operationId)throw Error('Native control operation mismatch. Pending retained.');
 if(result.stage==='published'&&(!Number.isSafeInteger(result.publishedVersion)||result.publishedVersion<=p.request.baseVersion||result.account?.version<result.publishedVersion))throw Error('Invalid Native publication version.');
 if(terminalControl(result.stage)&&result.stage!=='cancelled-before-dispatch'&&!['actual-returned','user-reviewed-observation'].includes(result.outcomeKind))throw Error('Native control outcome requires explicit review.');
 if(result.account)await applyNativeAccount(result.account,result.draftBase,b);
 if(terminalControl(result.stage)){
  if(p.request.method==='create'&&result.stage!=='cancelled-before-dispatch'&&result.outcomeKind==='actual-returned'){if(typeof result.returnedDTO?.id!=='string'||!local.workspace.tasks.some(t=>t.id===result.returnedDTO.id))throw Error('Actual Native creation identity is unavailable. Original draft retained.');if(!acknowledge)throw Error('Created task draft needs durable acknowledgement. Recover the pending control.');await acknowledge(p.original);b.check();}
  await clearNativeControl(p,b.check);
 }
}
export async function submitNativeControl(method:ControlMethod,fields:Record<string,unknown>,original:unknown=null,acknowledge?:(original:unknown)=>Promise<void>):Promise<any>{
 const b=nativeActionBinding();if(!local.workspace.requiredFeatures?.includes('native-owner-commands-v1')||!(accountInfo?.nativeOwner as {controls?:string[]})?.controls?.includes(method))throw Error('This Native control is unavailable. Input retained.');
 const p=await prepareNativeControl(b.a,b.c,{operationId:crypto.randomUUID(),baseVersion:b.c.version,sourceSHA256:b.c.sourceSHA256,method,fields},original,b.check);
 const result=await dispatchNativeControl(p,b.a,b.c,b.check);await apply(result,b,p,acknowledge);if(!terminalControl(result.stage))throw Error('Native control remains '+result.stage+'. Recover before another action.');return result;
}
export async function nativeCompletionPreview(node:string):Promise<any>{const b=nativeActionBinding(),result=await ownerPost({action:'control-preview',fields:{node}},b.scope);b.check();if(result?.kind!=='preview'||result.preview?.rootID!==node||!result.preview.previewId)throw Error('Invalid Native completion preview.');return result.preview;}
export async function cancelNativeCompletion(previewId:string):Promise<void>{const b=nativeActionBinding();await ownerPost({action:'control-cancel-preview',fields:{previewId}},b.scope);b.check();}
export async function moveNativeTask(node:string,to:OutlineDestination):Promise<void>{
 const w=local.workspace;if(!w.nativeImport)throw Error('Native source unavailable.');
 const nodes=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy).bridge.snapshot.nodes;
 const task=nodes.find(n=>n.id===node),sibling=to.kind==='parent'?undefined:nodes.find(n=>n.id===to.sibling);
 if(!task||to.kind!=='parent'&&!sibling)throw Error('Native move destination unavailable.');
 const parent=to.kind==='parent'?to.parent:sibling!.parent;
 if(parent!==null&&!outlineMoveParents(w,node).has(parent))throw Error('Choose a parent outside this task and its descendants.');
 if(sibling?.id===node)return;
 const siblings=nodes.filter(n=>n.parent===parent&&n.id!==node).sort((a,b)=>a.rank<b.rank?-1:a.rank>b.rank?1:a.id<b.id?-1:a.id>b.id?1:0),index=sibling?siblings.findIndex(n=>n.id===sibling.id):-1;
 const before=to.kind==='before'?sibling!.id:to.kind==='after'?siblings[index+1]?.id??null:null;
 await submitNativeControl('move',{node,parent,before});
}
async function recoverNativeControl(action:'recover'|'review'|'cancel'|'rebase'|'resolve',review?:{reviewId:string;sourceSHA256:string;accountVersion:number}):Promise<any>{
 const b=nativeActionBinding(),record=await readNativeControlRecord(b.scope)as ControlRecord|null;b.check();const p=record?.pending;if(!p)throw Error('No pending Native control in this account.');
 const result=await reconcileNativeControl(p,b.a,b.c,action,b.check,review);if(action==='cancel'&&p.state==='prepared')return result;
 await apply(result,b,p,async original=>{const editor=await import('./task-editor');b.check();await editor.acknowledgeNativeCapture(original,JSON.stringify([b.scope,b.c.workspaceId]),b.check);});return result;
}

export function bindNativeControls():void{
 if(document.getElementById('native-control-panel')||!local.workspace.requiredFeatures?.includes('native-owner-commands-v1'))return;
 const anchor=document.getElementById('native-owner-panel')??document.getElementById('workspace-tools');if(!anchor)return;
 const panel=document.createElement('details');panel.id='native-control-panel';panel.innerHTML='<summary>Native task control recovery</summary><p>Unknown outcomes require comparison with the original Native source. Recovery never resends a Native mutation.</p><div class="tool-actions"><button id="native-control-refresh-source">Refresh account source</button><button data-control-action="recover">Recover control</button><button data-control-action="review">Review before/current Native</button><button data-control-action="rebase">Rebase stale publication</button><button data-control-action="cancel">Cancel unattempted control</button></div><p role="status"></p>';
 anchor.after(panel);
 panel.querySelector<HTMLButtonElement>('#native-control-refresh-source')!.onclick=()=>{void refreshNativeControlAccount().then(renderNativeResult).catch(e=>{panel.querySelector('[role=status]')!.textContent=String(e);});};
 panel.querySelectorAll<HTMLButtonElement>('[data-control-action]').forEach(button=>button.onclick=()=>{const b=nativeActionBinding();button.disabled=true;void recoverNativeControl(button.dataset.controlAction as 'recover'|'review'|'rebase'|'cancel').then(result=>{
  b.check();if(terminalControl(result.stage))renderNativeResult();const status=document.querySelector('#native-control-panel [role=status]')!;status.textContent=`${result.stage}. ${result.outcomeKind==='user-reviewed-observation'?'Current source accepted; historical mutation outcome remains unknown.':result.outcomeKind==='actual-returned'?'Actual Native response retained; no formal mutation receipt is claimed.':'No historical mutation result is known.'}`;
  if(result.stage==='review-required')showControlReview(result,b);
 }).catch(e=>{panel.querySelector('[role=status]')!.textContent=e instanceof Error?e.message:String(e);}).finally(()=>button.disabled=false);});
}
function showControlReview(result:any,b:Binding):void{
 b.check();const evidence=result.review;if(!evidence||typeof evidence.beforeBridge!=='string'||typeof evidence.currentBridge!=='string'||typeof evidence.reviewId!=='string'||!Number.isSafeInteger(evidence.accountVersion))throw Error('Exact Native review evidence unavailable. Review again.');
 document.getElementById('native-control-review')?.remove();const dialog=document.createElement('dialog');dialog.id='native-control-review';dialog.setAttribute('aria-label','Review unknown Native control');
 const heading=document.createElement('h2');heading.textContent='Review unknown Native control';dialog.append(heading);
 const explanation=document.createElement('p');explanation.textContent='Compare the exact original and current Native sources. Accepting current source publishes this observation only; the historical mutation outcome remains unknown. No Native command is resent.';dialog.append(explanation);
 for(const[label,text]of [['Before Native source',evidence.beforeBridge],['Current Native source',evidence.currentBridge],['Account version',String(evidence.accountVersion)],['Current source SHA-256',evidence.sourceSHA256]]){const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');summary.textContent=label;pre.textContent=text;details.append(summary,pre);dialog.append(details);}
 const status=document.createElement('p');status.setAttribute('role','status');dialog.append(status);
 const close=document.createElement('button');close.textContent='Keep pending';close.onclick=()=>dialog.remove();dialog.append(close);
 const accept=document.createElement('button');accept.id='native-control-accept-current';accept.textContent='I reviewed these exact sources; accept current';dialog.append(accept);
 accept.onclick=()=>{try{b.check();}catch(e){status.textContent=String(e);return;}accept.disabled=true;void recoverNativeControl('resolve',evidence).then(value=>{b.check();status.textContent=`${value.stage}. Historical mutation outcome remains unknown.`;accept.remove();close.textContent='Close';}).catch(e=>{status.textContent=String(e)+' Review again if the source or account changed.';}).finally(()=>accept.disabled=false);};
 document.body.append(dialog);dialog.showModal();close.focus();
}

async function refreshNativeControlAccount():Promise<void>{
 const b=nativeActionBinding(),result=await ownerPost({action:'refresh',request:{operationId:crypto.randomUUID(),activate:false}},b.scope);b.check();
 await applyNativeAccount(result.account??{version:result.version,workspace:result.workspace},result.draftBase,b);
}
