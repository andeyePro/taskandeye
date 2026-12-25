import{configureNativeBatch}from'./native-batch';
import{nativeBatchBinding}from'./native-batch-binding';
import{accountScope}from'../account';
import{validate,type Workspace}from'../model';
import{parseNativeBridge}from'../native-schema';
import{clearNativeOwner,dispatchNativeOwner,nativeOwnerMode,ownerPost,ownerMeaning,mergeNativeDrafts,prepareNativeOwner,type OwnerMethod,type OwnerPending}from'../native-owner';
import{accountInfo}from'./sync-account';
import{commit,local,render,workspaceView}from'./state';
export const inNativeMode=()=>nativeOwnerMode(local.workspace.requiredFeatures);
export function nativeActionBinding(){
 const a=accountInfo?.account,w=local.workspace,view=workspaceView;
 if(!a||!accountInfo?.localPrivate||!accountInfo.nativeOwner?.configured||local.syncScope!==accountScope(a)||a.workspaceId!==w.id||!local.syncBound||local.outgoing)throw Error('Native commands require the bound private account with no outgoing sync.');
 const scope=accountScope(a),epoch=w.nativeLive?.original.sourceSHA256??w.nativeImport?.sourceSHA256;if(!epoch||!w.nativeImport)throw Error('Native source is unavailable.');
 const c={workspaceId:w.id,view,epoch,version:local.syncVersion,sourceSHA256:w.nativeImport.sourceSHA256,history:[epoch,w.nativeImport.sourceSHA256,...(w.nativeLive?.checkpoints.map(p=>p.sourceSHA256)??[])]};
 const check=()=>{if(view!==workspaceView||local.syncScope!==scope||local.workspace.id!==w.id||!accountInfo?.account||accountScope(accountInfo.account)!==scope)throw Error('The account or view changed. Pending command retained.');if((local.workspace.nativeLive?.original.sourceSHA256??local.workspace.nativeImport?.sourceSHA256)!==epoch)throw Error('Original Native source changed. Pending command retained.');};
 return{a,c,scope,check,before:w};
}
export function nativeNodeHead(id:string):number{const w=local.workspace;if(!w.nativeImport)throw Error('Native source unavailable.');const node=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy).bridge.snapshot.nodes.find(n=>n.id===id);if(!node)throw Error('Native task unavailable.');return node.head;}
async function applyResult(result:any,b:ReturnType<typeof nativeActionBinding>,p?:OwnerPending,activation?:symbol,acknowledge?:()=>Promise<void>):Promise<void>{
 b.check();if(p&&result.operationId!==p.request.operationId)throw Error('Native operation identity mismatch.');
 if(p&&result.stage==='published'){
  const r=result.receipt,f=p.request.fields;
  if(!r||r.semantic_hash!==ownerMeaning(p.workspaceId,p.request)||!Number.isSafeInteger(r.generation)||r.generation<0||r.generation>r.committed_head||r.node_id!==f.node||r.mutation_id!==f.mutationID||r.actor!=='local'||!Number.isSafeInteger(r.committed_head)||r.committed_head<=Number(f.expectedHead)||p.request.method==='append-message'&&r.message_id!==f.mutationID||(!Number.isSafeInteger(result.publishedVersion)||result.publishedVersion<=p.request.baseVersion))throw Error('Native receipt does not match the frozen command. Pending input retained.');
 }
 if(result.stage==='published'&&result.account?.version<result.publishedVersion)throw Error('Native receipt version exceeds the current account.');
 await applyNativeAccount(result.account??(typeof result.version==='number'?{version:result.version,workspace:result.workspace}:null),result.draftBase,b,activation,workspace=>{
  if(p&&result.stage==='published'){const n=parseNativeBridge(workspace.nativeImport!.bridgeJSON,workspace.dependencyPolicy).bridge.snapshot.nodes.find(x=>x.id===p.request.fields.node);if(!n||n.head<result.receipt.committed_head)throw Error('The native snapshot does not contain the committed head.');}
  if(['published','resolved-unchanged'].includes(result.stage)&&p?.request.method==='append-message')workspace.drafts=workspace.drafts?.filter(x=>JSON.stringify(x)!==JSON.stringify(p.original));
  if(['published','resolved-unchanged'].includes(result.stage)&&p&&['edit-message','withdraw-message'].includes(p.request.method))workspace.editDrafts=workspace.editDrafts?.filter(x=>JSON.stringify(x)!==JSON.stringify(p.original));
 });
 b.check();if(p?.request.method==='save-item'&&['published','resolved-unchanged'].includes(result.stage)){if(!acknowledge)throw Error('The saved task draft still needs acknowledgement. Pending command retained.');await acknowledge();b.check();}if(p&&!['published','resolved-absent','resolved-unchanged','resolved-cancelled'].includes(result.stage))throw Error(`Native command remains ${result.stage}; use explicit recovery or stale publication rebase.`);if(p&&['published','resolved-absent','resolved-unchanged','resolved-cancelled'].includes(result.stage))await clearNativeOwner(b.scope,p.request.operationId,p.workspaceId,b.check);
}
export async function submitNativeCommand(method:OwnerMethod,fields:Record<string,unknown>,original:unknown,acknowledge?:()=>Promise<void>):Promise<any>{
 const b=nativeActionBinding();if(!inNativeMode())throw Error('Activate native workspace first.');if(!accountInfo?.nativeOwner?.methods.includes(method))throw Error('This native method is unavailable; input retained.');
 const request={operationId:crypto.randomUUID(),baseVersion:b.c.version,sourceSHA256:b.c.sourceSHA256,method,fields:{...fields,mutationID:crypto.randomUUID()}};
 const p=await prepareNativeOwner(b.a,b.c,request,original,b.check),result=await dispatchNativeOwner(p,b.a,b.c,b.check);await applyResult(result,b,p,undefined,acknowledge);return result;
}

export function renderNativeResult():void{
 const active=document.activeElement,id=active?.id,selection=active instanceof HTMLTextAreaElement||active instanceof HTMLInputElement&&['text','search'].includes(active.type)?[active.selectionStart??0,active.selectionEnd??0]as const:null;
 render();if(id){const next=document.getElementById(id);next?.focus({preventScroll:true});if(selection&&(next instanceof HTMLTextAreaElement||next instanceof HTMLInputElement&&['text','search'].includes(next.type)))next.setSelectionRange(...selection);}
}

export async function applyNativeAccount(snapshot:any,draftBase:any,b:ReturnType<typeof nativeActionBinding>,activation?:symbol,cleanup?:(workspace:Workspace)=>void):Promise<void>{
 b.check();
 if(!snapshot)throw Error('Native account snapshot unavailable. Pending input retained.');
 const canonical=validate(snapshot.workspace);if(canonical.id!==b.c.workspaceId||!Number.isSafeInteger(snapshot.version)||snapshot.version<local.syncVersion)throw Error('Native account snapshot is stale or belongs to another workspace.');
 const epoch=canonical.nativeLive?.original.sourceSHA256??canonical.nativeImport?.sourceSHA256;
 if(epoch!==b.c.epoch)throw Error('Original native source changed.');
 await commit(current=>{b.check();if(current.syncScope!==b.scope||current.workspace.id!==b.c.workspaceId||(current.workspace.nativeLive?.original.sourceSHA256??current.workspace.nativeImport?.sourceSHA256)!==b.c.epoch)throw Error('Native account binding changed during save.');if(snapshot.version<current.syncVersion)throw Error('A newer account snapshot is already active.');const workspace:Workspace={...canonical};
  const base=draftBase;
  if(base){
   const drafts=mergeNativeDrafts(base.drafts,current.workspace.drafts,canonical.drafts,(d:any)=>d.id),edits=mergeNativeDrafts(base.editDrafts,current.workspace.editDrafts,canonical.editDrafts,(d:any)=>d.messageId);
   if(drafts===undefined)delete workspace.drafts;else workspace.drafts=drafts;
   if(edits===undefined)delete workspace.editDrafts;else workspace.editDrafts=edits;
  }else{
   if(snapshot.version>b.c.version+1&&(JSON.stringify(current.workspace.drafts)!==JSON.stringify(canonical.drafts)||JSON.stringify(current.workspace.editDrafts)!==JSON.stringify(canonical.editDrafts)))throw Error('The earlier draft base is unavailable. Pending command and both snapshots are retained for review.');
   if(current.workspace.drafts!==undefined)workspace.drafts=structuredClone(current.workspace.drafts);
   if(current.workspace.editDrafts!==undefined)workspace.editDrafts=structuredClone(current.workspace.editDrafts);
  }
  cleanup?.(workspace);
    const localVisibility=current.workspace.nativeConversationVisibility,remoteVisibility=canonical.nativeConversationVisibility,baseVisibility=base?.nativeConversationVisibility;
  if(base){
   if(JSON.stringify(localVisibility)===JSON.stringify(baseVisibility))workspace.nativeConversationVisibility=structuredClone(remoteVisibility);
   else if(JSON.stringify(remoteVisibility)===JSON.stringify(baseVisibility)||JSON.stringify(localVisibility)===JSON.stringify(remoteVisibility))workspace.nativeConversationVisibility=structuredClone(localVisibility);
   else throw Error('Archive choices changed in another browser. Pending command and both choices are retained for review.');
  }else if(localVisibility)workspace.nativeConversationVisibility=structuredClone(localVisibility);
  return{...current,workspace,syncVersion:snapshot.version,dirty:JSON.stringify(workspace)!==JSON.stringify(canonical),outgoing:null};},true,{view:b.c.view,nativeActivation:activation});
 b.check();
}

configureNativeBatch(view=>{
 const b=nativeActionBinding();
 if(view.workspaceId!==b.c.workspaceId||view.view!==b.c.view)throw Error('Native Batch view changed.');
 return nativeBatchBinding({supports:method=>accountInfo?.nativeOwner?.batch?.includes(method)===true,scope:b.scope,workspaceId:b.c.workspaceId,epoch:b.c.epoch,check:b.check,
  current:()=>{b.check();const current=nativeActionBinding().c;return{version:current.version,sourceSHA256:current.sourceSHA256};},
  post:body=>ownerPost(body,b.scope),apply:result=>applyNativeAccount(result.account,result.draftBase,b)});
},()=>{try{nativeActionBinding();return true;}catch{return false;}});
