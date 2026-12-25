import{DB,SaveConflict}from'../storage';
import type{NativeBatchIntent}from'./native-batch';
type BatchRecord={generation:number;workspaceId:string;epoch:string;pending?:{intent:NativeBatchIntent;state:'prepared'|'dispatched'}};
export type BatchStorageBinding={scope:string;workspaceId:string;epoch:string;check:()=>void};
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('local');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function batchRecord(b:BatchStorageBinding,change?:(record:BatchRecord)=>BatchRecord):Promise<BatchRecord>{
 const db=await open();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('local',change?'readwrite':'readonly'),store=tx.objectStore('local');let failure:unknown,result:BatchRecord;
  const keys=['active','native-batch:'+b.scope,'native-owner:'+b.scope,'native-control:'+b.scope],values:unknown[]=[];let left=keys.length;
  keys.forEach((key,index)=>{const r=store.get(key);r.onsuccess=()=>{values[index]=r.result;if(--left)return;try{
   b.check();const active=values[0] as any,w=active?.workspace,epoch=w?.nativeLive?.original?.sourceSHA256??w?.nativeImport?.sourceSHA256;
   if(active?.syncScope!==b.scope||w?.id!==b.workspaceId||epoch!==b.epoch||!active.syncBound||active.outgoing)throw Error('Active Native account, workspace or original source changed.');
   const current=(values[1]??{generation:0,workspaceId:b.workspaceId,epoch:b.epoch}) as BatchRecord;
   if(!Number.isSafeInteger(current.generation)||current.generation<0||current.workspaceId!==b.workspaceId||current.epoch!==b.epoch)throw Error('Retained Batch belongs to another source.');
   if(change){
    for(const other of values.slice(2))if((other as any)?.pending)throw Error('Recover the other Native command before Batch dispatch.');
    const next=change(structuredClone(current));if(next.generation!==current.generation||current.generation===Number.MAX_SAFE_INTEGER)throw new SaveConflict();
    result={...next,generation:current.generation+1};store.put(result,keys[1]);
   }else result=structuredClone(current);
  }catch(e){failure=e;tx.abort();}};});
  tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(failure??tx.error??Error('Batch metadata failed.'));
 });}finally{db.close();}
}

// `base` is the Native body this text was typed against, so a later Native change shows the copy to be stale. Absent in copies saved before it.
export type BatchEditor={batchID:string;body:string;selection:{location:number;length:number};base?:string};
export type BatchEditorRecord={generation:number;workspaceId:string;epoch:string;editors:BatchEditor[]};
// Device editors have an independent generation: typing cannot invalidate a command ack.
export async function batchEditorRecord(b:BatchStorageBinding,next?:BatchEditorRecord):Promise<BatchEditorRecord>{
 const db=await open();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('local',next?'readwrite':'readonly'),store=tx.objectStore('local'),key='native-batch-editor:'+JSON.stringify([b.scope,b.workspaceId,b.epoch]);
  let result:BatchEditorRecord,failure:unknown;
  const active=store.get('active');active.onsuccess=()=>{const request=store.get(key);request.onsuccess=()=>{try{
   b.check();const a=active.result,w=a?.workspace,epoch=w?.nativeLive?.original?.sourceSHA256??w?.nativeImport?.sourceSHA256;
   if(a?.syncScope!==b.scope||w?.id!==b.workspaceId||epoch!==b.epoch||!a.syncBound||a.outgoing)throw Error('Active Native account, workspace or original source changed.');
   const current=request.result??{generation:0,workspaceId:b.workspaceId,epoch:b.epoch,editors:[]};
   const valid=(r:BatchEditorRecord)=>{
    if(!Number.isSafeInteger(r.generation)||r.generation<0||r.workspaceId!==b.workspaceId||r.epoch!==b.epoch||!Array.isArray(r.editors))throw Error('Device Batch editor binding is invalid.');
    const ids=new Set<string>();for(const e of r.editors){if(typeof e.batchID!=='string'||!e.batchID||ids.has(e.batchID)||typeof e.body!=='string'||e.base!==undefined&&typeof e.base!=='string'||!e.selection||!Number.isSafeInteger(e.selection.location)||!Number.isSafeInteger(e.selection.length)||e.selection.location<0||e.selection.length<0||e.selection.location+e.selection.length>e.body.length)throw Error('Device Batch editor is invalid.');ids.add(e.batchID);}
   };
   valid(current);result=structuredClone(current);
   if(next){valid(next);if(next.generation!==current.generation||current.generation===Number.MAX_SAFE_INTEGER)throw new SaveConflict();result={...structuredClone(next),generation:current.generation+1};store.put(result,key);}
  }catch(e){failure=e;tx.abort();}};};
  tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(failure??tx.error??Error('Device Batch editor could not save.'));
 });}finally{db.close();}
}
