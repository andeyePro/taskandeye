import {validate,type Workspace} from './model';
import {outlineRelated} from './blockers';
// Why a task may not need another first, or null when it may.
export function prerequisiteProblem(w:Workspace,taskId:string,prerequisiteId:string):string|null {
  if(outlineRelated(w,taskId,prerequisiteId))return 'One of a task’s own steps can’t block it, nor can a task it sits under. Its steps are always done first.';
  const deps=new Map(w.tasks.map(t=>[t.id,[...t.dependencies]])),seen=new Set<string>(),stack=[prerequisiteId];
  for(const t of w.tasks)if(t.parent!==null&&(t.state==='open'||t.state==='blocked'))deps.get(t.parent)!.push(t.id);
  for(let id;(id=stack.pop())!==undefined;)if(id===taskId)return 'This task already blocks that one, so neither could ever be finished.';else if(!seen.has(id)){seen.add(id);stack.push(...deps.get(id)!);}
  return null;
}
export function setPrerequisite(input:Workspace,taskId:string,prerequisiteId:string,checked:boolean):Workspace|null {
  const w=validate(input),task=w.tasks.find(t=>t.id===taskId);
  if(!task || !w.tasks.some(t=>t.id===prerequisiteId))throw new Error('This task or prerequisite is unavailable.');
  if(taskId===prerequisiteId || typeof checked!=='boolean')throw new Error('Invalid prerequisite choice.');
  const present=task.dependencies.includes(prerequisiteId);
  if(present===checked)return null;
  if(checked){
    const refused=prerequisiteProblem(w,taskId,prerequisiteId);if(refused)throw new Error(refused);
    task.dependencies.push(prerequisiteId);
  }
  else task.dependencies=task.dependencies.filter(id=>id!==prerequisiteId);
  return w;
}
