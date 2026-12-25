import{SaveConflict}from'../storage';
import type{BatchEditor,BatchEditorRecord}from'./native-batch-storage';
export type BatchEditorStorage={key:string;read:()=>Promise<BatchEditorRecord>;write:(record:BatchEditorRecord)=>Promise<BatchEditorRecord>};
export const nativeBatchUnsaved=new Map<string,BatchEditor>();
export function createBatchEditorSession(storage:BatchEditorStorage){
 let record:BatchEditorRecord|undefined,loading:Promise<void>|undefined,queue=Promise.resolve(),failure:unknown;
 const drafts=new Map<string,BatchEditor>();
 const load=()=>loading??=storage.read().then(value=>{record=value;for(const draft of value.editors)if(!drafts.has(draft.batchID))drafts.set(draft.batchID,draft);}).catch(e=>{loading=undefined;throw e;});
 const takeUp=(latest:BatchEditorRecord,mine:readonly BatchEditor[])=>{
  const find=(r:BatchEditorRecord|undefined,id:string)=>r?.editors.find(e=>e.batchID===id),others=mine.flatMap(d=>{const theirs=find(latest,d.batchID);return theirs&&theirs.body!==d.body&&JSON.stringify(theirs)!==JSON.stringify(find(record,d.batchID))?[{...theirs,batchID:`${theirs.batchID} · another tab · ${crypto.randomUUID()}`}]:[];});
  record={...latest,editors:[...latest.editors,...others]};for(const e of record.editors)if(!mine.some(d=>d.batchID===e.batchID))drafts.set(e.batchID,e);
 };
 const save=(draft:BatchEditor)=>{
  drafts.set(draft.batchID,draft);nativeBatchUnsaved.set(JSON.stringify([storage.key,draft.batchID]),draft);
  queue=queue.then(async()=>{
   await load();if(failure)throw failure;
   for(let tries=1;;tries++)try{record=await storage.write({...record!,editors:[...record!.editors.filter(e=>e.batchID!==draft.batchID),draft]});break;}
   catch(e){if(tries>=40||!(e instanceof SaveConflict))throw e;takeUp(await storage.read(),[draft]);}
   const key=JSON.stringify([storage.key,draft.batchID]);if(nativeBatchUnsaved.get(key)===draft)nativeBatchUnsaved.delete(key);
  }).catch(e=>{failure=e;});return queue;
 };
 return{load,get:(batchID:string)=>drafts.get(batchID),all:()=>[...drafts.values()],save,
  async flush(){await queue;if(failure)throw failure;},
  async retry(){
   await queue;
   try{
    const latest=await storage.read();
    const pending=[...drafts.values()].filter(draft=>nativeBatchUnsaved.has(JSON.stringify([storage.key,draft.batchID])));
    takeUp(latest,pending);loading=Promise.resolve();failure=undefined;
    for(const draft of pending)await save(draft);
    await queue;if(failure)throw failure;
   }catch(error){failure=error;throw error;}
  },
  get failure(){return failure;}
 };
}
