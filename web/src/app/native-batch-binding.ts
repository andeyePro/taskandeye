import{batchRecord,batchEditorRecord,type BatchStorageBinding}from'./native-batch-storage';
import{parseNativeBatchState,type NativeBatchBinding}from'./native-batch';
type Result=Awaited<ReturnType<NativeBatchBinding['execute']>>;
type BatchAccountBinding=BatchStorageBinding&{
 supports?:NativeBatchBinding['supports'];
 current:NativeBatchBinding['current'];
 post:(body:unknown)=>Promise<Result>;
 apply:(result:Result)=>Promise<void>;
};
export function nativeBatchBinding(b:BatchAccountBinding):NativeBatchBinding{
 let generation:number|undefined;
 const cas=async(change:(record:Awaited<ReturnType<typeof batchRecord>>)=>Awaited<ReturnType<typeof batchRecord>>)=>{
  const result=await batchRecord(b,record=>{if(generation!==undefined&&record.generation!==generation)throw Error('Another tab changed the Batch command.');return change(record);});generation=result.generation;return result;
 };
 return{workspaceId:b.workspaceId,supports:b.supports,
  editor:{key:JSON.stringify([b.scope,b.workspaceId,b.epoch]),read:()=>batchEditorRecord(b),write:record=>batchEditorRecord(b,record)},
  pending:async()=>!!(await batchRecord(b)).pending,
  recover:(action,review)=>recoverNativeBatch(b,action,review),
  check:b.check,current:b.current,apply:b.apply,
  async retain(intent){
   const before=await batchRecord(b);generation=before.generation;
   await cas(record=>{if(record.pending)throw Error('Recover retained Batch input before another command.');return{...record,pending:{intent:structuredClone(intent),state:'prepared'}};});
  },
  async execute(intent){
   await cas(record=>{if(record.pending?.state!=='prepared'||JSON.stringify(record.pending.intent)!==JSON.stringify(intent))throw Error('Batch intent changed or was already dispatched.');return{...record,pending:{intent:structuredClone(intent),state:'dispatched'}};});
   b.check();return b.post({action:'batch-execute',request:intent});
  },
  async acknowledge(operationId){await cas(record=>{if(record.pending?.intent.operationId!==operationId)throw Error('Batch acknowledgement changed.');const next={...record};delete next.pending;return next;});}
 };
}
// Recovery observes the retained operation. It never executes its original method again.
async function recoverNativeBatch(b:BatchAccountBinding,action:'recover'|'review'|'resolve'|'rebase'|'cancel',review?:Result['review']):Promise<Result>{
 const record=await batchRecord(b),pending=record.pending;if(!pending)throw Error('No retained Batch command.');
 b.check();const operationId=pending.intent.operationId;
 if(action==='resolve'&&!review)throw Error('Review the current source before resolving.');
 const body=action==='cancel'?{action:'batch-cancel',operationId,request:pending.intent}:action==='rebase'?{action:'batch-rebase',request:{operationId:crypto.randomUUID(),pendingOperationId:operationId}}:action==='resolve'?{action:'batch-resolve',request:{operationId,reviewId:review!.reviewId,sourceSHA256:review!.sourceSHA256,accountVersion:review!.accountVersion}}:{action:'batch-'+action,operationId};
 const result=await b.post(body);b.check();
 if(result.operationId!==operationId)throw Error('Native Batch recovery identity changed.');
 if(['published','observed-unchanged','cancelled-before-dispatch'].includes(result.stage)){
  if(result.outcomeKind==='actual-returned')parseNativeBatchState(result.returnedDTO,b.workspaceId);
  if(result.stage!=='cancelled-before-dispatch'){await b.apply(result);b.check();}
  await batchRecord(b,current=>{if(current.generation!==record.generation||JSON.stringify(current.pending)!==JSON.stringify(pending))throw Error('Another tab changed the retained Batch command.');const next={...current};delete next.pending;return next;});
 }
 return result;
}
