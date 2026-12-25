import{newTask,type Task,type Workspace}from'./model';
import{dropReadMarks}from'./read-marks';

// The beta's next step is a task's first open subtask. "Make it a subtask" turns a task's older Next step text into one,
// ahead of its other subtasks, and clears the text in the same edit. Nothing converts on its own.
export type MadeSubtask={parent:string;text:string;step:Task};
export function nextStepToSubtask(w:Workspace,id:string):MadeSubtask{
  const t=w.tasks.find(x=>x.id===id);
  if(!t||!t.action.trim())throw new Error('This task has no next step to make a subtask.');
  const step=newTask(t.action.trim(),t.id,w),first=w.tasks.findIndex(x=>x.parent===t.id),text=t.action;
  w.tasks.splice(first<0?w.tasks.length:first,0,step);t.action='';
  return{parent:t.id,text,step:structuredClone(step)};
}
// Undo removes the subtask and puts the text back, but only while nothing has touched either since.
export function undoNextStepSubtask(w:Workspace,made:MadeSubtask):void{
  const t=w.tasks.find(x=>x.id===made.parent),i=w.tasks.findIndex(x=>x.id===made.step.id),id=made.step.id;
  const used=w.tasks.some(x=>x.parent===id||x.dependencies.includes(id))||w.timer?.taskId===id||Object.entries(w).some(([k,v])=>k!=='readMarks'&&Array.isArray(v)&&v.some(r=>(r as {taskId?:unknown}|null)?.taskId===id));
  if(!t||t.action||i<0||used||JSON.stringify(w.tasks[i])!==JSON.stringify(made.step))throw new Error('The subtask has changed since, so it stays. Edit it instead.');
  w.tasks.splice(i,1);dropReadMarks(w,new Set([id]));t.action=made.text;
}
