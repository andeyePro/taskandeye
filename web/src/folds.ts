import{declareFeatures,timestamp,type Workspace}from'./model';
import type{FoldState}from'./outline-view';
export type{FoldState};
export type Fold={taskId:string;at:number;open:boolean};
export function validateFolds(w:Pick<Workspace,'folds'>):void{
 const list:unknown=w.folds,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid folds. Nothing has been replaced.');
 for(const f of list){
  if(!f||typeof f!=='object'||Object.keys(f).sort().join()!=='at,open,taskId'||typeof f.taskId!=='string'||!f.taskId||seen.has(f.taskId)||!timestamp(f.at)||typeof f.open!=='boolean')throw new Error('Invalid fold. Nothing has been replaced.');
  seen.add(f.taskId);
 }
}
// What the workspace says is open and shut, for the tasks still in it.
export function foldState(w:Pick<Workspace,'tasks'|'folds'>):FoldState{
 const known=new Set(w.tasks.map(t=>t.id)),live=(w.folds??[]).filter(f=>known.has(f.taskId));
 return{open:live.filter(f=>f.open).map(f=>f.taskId),shut:live.filter(f=>!f.open).map(f=>f.taskId)};
}
// Writes the records so that the workspace says what `state` says: one for each task whose fold differs, later than its last
// change, and none for a task that is gone. False when nothing differs.
export function writeFolds(w:Workspace,state:FoldState,now:number):boolean{
 const known=new Set(w.tasks.map(t=>t.id)),before=new Map((w.folds??[]).map(f=>[f.taskId,f]));
 const want=new Map<string,boolean>([...state.open.map((id):[string,boolean]=>[id,true]),...state.shut.map((id):[string,boolean]=>[id,false])].filter(([id])=>known.has(id)));
 for(const id of before.keys())if(known.has(id)&&!want.has(id))want.set(id,false);
 const changed=[...want].filter(([id,open])=>before.get(id)?.open!==open);
 const gone=[...before.keys()].filter(id=>!known.has(id));
 if(!changed.length&&!gone.length)return false;
 const kept=[...before.values()].filter(f=>known.has(f.taskId)&&!changed.some(([id])=>id===f.taskId));
 w.folds=[...kept,...changed.map(([taskId,open])=>({taskId,open,at:Math.max(now,(before.get(taskId)?.at??-1)+1)}))];
 declareFeatures(w);return true;
}
