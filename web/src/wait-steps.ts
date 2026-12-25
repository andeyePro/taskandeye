import{declareFeatures,type Task,type Workspace}from'./model';
export const WAIT_STEPS_TAG='wait:steps';
export const waitsForSteps=(t:Pick<Task,'tags'>):boolean=>!!t.tags?.includes(WAIT_STEPS_TAG);
export function setWaitForSteps(w:Workspace,t:Task,on:boolean):void{
 const kept=(t.tags??[]).filter(tag=>tag!==WAIT_STEPS_TAG),tags=on?[...kept,WAIT_STEPS_TAG]:kept;
 if(tags.length)t.tags=tags;else delete t.tags;
 declareFeatures(w);
}
// Whether step sits anywhere under parent.
export function isStepOf(w:Pick<Workspace,'tasks'>,step:string,parent:string):boolean{
 const byId=new Map(w.tasks.map(t=>[t.id,t]));
 for(let at=byId.get(step)?.parent??null,n=0;at!==null&&n<=w.tasks.length;at=byId.get(at)?.parent??null,n++)if(at===parent)return true;
 return false;
}
