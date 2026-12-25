import{validateMetadata}from'../task-metadata';
import{outlineRelated}from'../blockers';
import{planDuration}from'../estimate-duration';
import{parseUTCDate}from'../basic-dates';
import{newTask,validate,upgradeWorkspaceEdit,type Task,type Workspace}from'../model';
import{applyDeviceCapture,captureTitle,captureReceipt,captureSavedTask,type DeviceCaptureDraft}from'../device-capture';
import{applyOutlineMove,previewOutlineMove,type OutlineDestination}from'../outline-moves';
// iOS can report the soft keyboard's Return with shiftKey set, so on a touch screen (`touch`) a title's Return ignores Shift.
export function outlineKeyboardKey(e:KeyboardEvent,touch=false):'create'|'indent'|'outdent'|null{
 if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||e.getModifierState('AltGraph'))return null;
 return e.key==='Enter'&&(touch||!e.shiftKey)?'create':e.key==='Tab'?(e.shiftKey?'outdent':'indent'):null;
}
// Beta new-row title: Enter or Cmd/Ctrl+Enter saves and opens the task, Shift+Enter saves and starts the next sibling.
// A phone has no Shift+Return, so its toggle can make plain Enter start the next sibling too.
export function outlineTitleKey(e:KeyboardEvent,returnAddsNext=false,touch=false):'open'|'next'|'indent'|'outdent'|null{
 if(e.key!=='Enter')return outlineKeyboardKey(e)as'indent'|'outdent'|null;
 if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.altKey||e.getModifierState('AltGraph'))return null;
 return e.shiftKey&&!touch?e.metaKey||e.ctrlKey?null:'next':returnAddsNext&&!e.metaKey&&!e.ctrlKey?'next':'open';
}
// Tab stays a focus key on saved rows (WCAG 2.1.2); row indent uses Alt+] / Alt+[.
export function outlineRowMoveKey(e:KeyboardEvent):'indent'|'outdent'|null{
 if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return null;
 return e.code==='BracketRight'?'indent':e.code==='BracketLeft'?'outdent':null;
}
export const outlineGraph=(w:Workspace):string=>JSON.stringify(w.tasks.map(t=>[t.id,t.parent]));
export const draftDateKeys=['hardDeadline','softTarget','nextReviewAt','scheduledStart']as const;
export type OutlineFields={action:string;priority:Task['priority'];estimate:number;assignedActorId:string|null}&Partial<Pick<Task,'kind'|'completable'|'countsInRollups'|'dependencies'|'dayAllocation'>>&{dueInput?:string;metadataInputs?:{tags:string;promisedTo:string};durationMode?:'minutes'|'duration';durationInput?:string;dateInputs?:Partial<Record<typeof draftDateKeys[number],string>>};
export type OutlineBirth={taskId:string;graph:string;to:OutlineDestination;fields?:OutlineFields};
export function keyboardDestination(w:Workspace,id:string,outdent:boolean,eldest=false,shown?:ReadonlySet<string>):OutlineDestination|null{
 const t=w.tasks.find(t=>t.id===id);if(!t)throw Error('This task is unavailable.');
 if(outdent)return t.parent===null?null:{kind:'after',sibling:t.parent};
 const siblings=w.tasks.filter(s=>s.parent===t.parent),previous=siblings.slice(0,siblings.findIndex(s=>s.id===id)).reverse().find(s=>shown?.has(s.id)??true);if(!previous)return null;
 const first=eldest?w.tasks.find(c=>c.parent===previous.id&&c.id!==id):undefined;
 return first?{kind:'before',sibling:first.id}:{kind:'parent',parent:previous.id};
}
export function enterPlace(w:Workspace,anchor:string,open:boolean):{parent:string|null;to:OutlineDestination}{
 const t=w.tasks.find(t=>t.id===anchor);if(!t)throw Error('The selected task is unavailable.');
 const first=open?w.tasks.find(c=>c.parent===anchor):undefined;
 return first?{parent:anchor,to:{kind:'before',sibling:first.id}}:{parent:t.parent,to:{kind:'after',sibling:anchor}};
}
export class OutlinePlaceChanged extends Error{}
const earlierGraph=(b:OutlineBirth):[string,string|null][]=>{try{const g=JSON.parse(b.graph);return Array.isArray(g)?g:[];}catch{return [];}};
export function destinationParent(w:Workspace,to:OutlineDestination):string|null{
 if(to.kind==='parent')return to.parent;
 const t=w.tasks.find(t=>t.id===to.sibling);if(!t)throw Error('The sibling is unavailable. Your draft is kept.');return t.parent;
}
// Where the draft goes under `parent` now. When the sibling it was placed beside has moved or gone, it goes
// beside the nearest of that sibling's former neighbours still under the parent, else last under the parent.
function birthPlace(w:Workspace,b:OutlineBirth,parent:string|null):{parent:string|null;to:OutlineDestination}{
 if(parent!==null&&!w.tasks.some(t=>t.id===parent))throw new OutlinePlaceChanged('The task this new task was going under is no longer in the outline. Choose Use current outline position to save it in the nearest place still there. Your text is kept.');
 if(b.to.kind==='parent'){if(b.to.parent!==parent)throw Error('The draft position changed. Your text is kept.');return{parent,to:b.to};}
 const anchor=b.to.sibling;if(w.tasks.some(t=>t.id===anchor&&t.parent===parent))return{parent,to:b.to};
 const earlier=earlierGraph(b).filter(([,p])=>p===parent).map(([id])=>id),at=earlier.indexOf(anchor);
 if(at<0)throw new OutlinePlaceChanged('The task this new task was going beside has moved. Choose Use current outline position to save it in the nearest place still there. Your text is kept.');
 const here=new Set(w.tasks.filter(t=>t.parent===parent).map(t=>t.id)),next=earlier.slice(at+1).find(id=>here.has(id)),previous=earlier.slice(0,at).reverse().find(id=>here.has(id));
 return{parent,to:next?{kind:'before',sibling:next}:previous?{kind:'after',sibling:previous}:{kind:'parent',parent}};
}
// Use current outline position: the place above, or else last under the closest former ancestor still in the outline.
export function currentBirth(w:Workspace,b:OutlineBirth,parent:string|null):{parent:string|null;birth:OutlineBirth}{
 const graph=outlineGraph(w);
 try{const place=birthPlace(w,b,parent);return{parent:place.parent,birth:{...b,graph,to:place.to}};}catch(e){if(!(e instanceof OutlinePlaceChanged))throw e;}
 const earlier=new Map(earlierGraph(b)),seen=new Set<string>();let up=parent;
 while(up!==null&&!w.tasks.some(t=>t.id===up)&&!seen.has(up)){seen.add(up);up=earlier.get(up)??null;}
 return{parent:up,birth:{...b,graph,to:{kind:'parent',parent:up}}};
}
export function applyOutlineBirth(w:Workspace,d:DeviceCaptureDraft,b:OutlineBirth):Workspace{
 if(d.taskId!==b.taskId)throw Error('The draft identity changed. Your text is kept.');
 if(captureSavedTask(w,d))return w;
 const{to}=birthPlace(w,b,d.parent);
 const created=applyDeviceCapture(w,{...d,context:''}),task=created.tasks.find(t=>t.id===d.taskId)!;
 task.title=captureTitle(d).title;task.context=d.context;task.originSource=captureReceipt(d);validate(created);
 if(b.fields){
  const before=structuredClone(created),f=b.fields;
  if(f.assignedActorId!==null&&![w.personal?.humanId,w.personal?.fixtureId,w.personal?.importedAgentId].includes(f.assignedActorId))throw Error('The draft assignee is unavailable. Your draft is kept.');
  const{dueInput,dateInputs,metadataInputs,durationMode,durationInput,...values}=f;Object.assign(task,values);if(!task.kind)delete task.kind;
  if(dueInput!==undefined)task.due=dueInput?new Date(dueInput).getTime():null;
  for(const key of draftDateKeys){const raw=dateInputs?.[key];if(raw!==undefined){const value=parseUTCDate(raw);if(value===undefined)delete task[key];else task[key]=value;}}
  if(metadataInputs)Object.assign(task,validateMetadata({...metadataInputs.tags?{tags:metadataInputs.tags.split('\n').filter(Boolean)}:{},...metadataInputs.promisedTo?{promisedTo:metadataInputs.promisedTo}:{}}));
  if(durationMode==='duration'){task.estimateDuration=durationInput??'';task.estimate=planDuration(task.estimateDuration).planningMinutes;}
  const upgraded=upgradeWorkspaceEdit(before,created),placed=applyOutlineMove(upgraded,previewOutlineMove(upgraded,d.taskId),to)??upgraded;
  if(placed.tasks.find(t=>t.id===d.taskId)!.dependencies.some(id=>outlineRelated(placed,d.taskId,id)))throw Error('A task cannot need the task it sits under first. Your draft is kept.');
  return placed;
 }
 return applyOutlineMove(created,previewOutlineMove(created,d.taskId),to)??created;
}
export function draftDestination(w:Workspace,b:OutlineBirth,parent:string|null,outdent:boolean,shown?:ReadonlySet<string>):OutlineDestination|null{
 const place=birthPlace(w,b,parent),virtual={...w,tasks:[...w.tasks,{...newTask('Draft',place.parent,w),id:b.taskId}]};
 // Only sibling order and parentage are needed; no placeholder enters the workspace.
 const positioned=applyOutlineMove(virtual,previewOutlineMove(virtual,b.taskId),place.to)??virtual;
 return keyboardDestination(positioned,b.taskId,outdent,true,shown);
}
