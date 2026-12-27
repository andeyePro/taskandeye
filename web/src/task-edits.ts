import{joinAll,joinText}from'./text-merge';
import{draftReviewTextEqual}from'./draft-review';
import{parseNativeBridge,type NativeRecord}from'./native-schema';
import{trackNativeTaskSave}from'./native-capacity';
import{validateDeviceCapture,type DeviceCaptureDraft}from'./device-capture';
import type {Task,Workspace} from './model';
import {declareFeatures,validate} from './model';
import {assignTask,taskAssignee} from './agent-exchange';
import {draftFields,nativeDraftSource,previewNativeTaskDraft,resolveNativeTaskDraft,updateNativeTaskDraft} from './native-drafts';
import{orderedJSON}from'./ordered-json';
import{MAX_NOTES_BYTES,checkGrowth}from'./message-length';

// assignedActorId holds the task's assignee value (taskAssignee): an actor id, agent:<persona> or null, and
// assigneeValue says so. A draft without it came from an older build, whose menu showed an agent-tagged task as
// unassigned and stored that; see draftAssignee.
export type TaskEditDraft={taskId:string;title:string;context:string;base:string;baseTitle:string;baseContext:string;revision:number;assignedActorId?:string|null;assigneeValue?:true;nativeRevision?:number;sourceNeedsReview?:boolean};
export type TaskEditStore={format:'taskandeye-device-task-edits';version:1|2;workspaceId:string;generation:number;drafts:TaskEditDraft[];capture?:DeviceCaptureDraft};
export function emptyTaskEdits(workspaceId:string):TaskEditStore{return{format:'taskandeye-device-task-edits',version:1,workspaceId,generation:0,drafts:[]};}
export const taskEditStoreVersion=(s:Pick<TaskEditStore,'capture'>):1|2=>s.capture&&Object.hasOwn(s.capture,'outlineBirth')?2:1;
export function parseTaskEdits(raw:unknown,workspaceId:string):TaskEditStore {
  if(raw==null)return emptyTaskEdits(workspaceId);
  const s=raw as TaskEditStore;
  if(s.format!=='taskandeye-device-task-edits'||(s.version!==1&&s.version!==2)||s.workspaceId!==workspaceId||!Number.isSafeInteger(s.generation)||s.generation<0||!Array.isArray(s.drafts))throw new Error('Saved task drafts are unreadable. They have been kept; download them before making changes.');
  if(s.capture!==undefined)validateDeviceCapture(s.capture);
  const ids=new Set<string>();
  for(const d of s.drafts){
    if(!d||typeof d.taskId!=='string'||!d.taskId||ids.has(d.taskId)||['title','context','base','baseTitle','baseContext'].some(k=>typeof d[k as keyof TaskEditDraft]!=='string')||!Number.isSafeInteger(d.revision)||d.revision<1||(d.nativeRevision!==undefined&&(!Number.isSafeInteger(d.nativeRevision)||d.nativeRevision<1))||(d.assignedActorId!==undefined&&d.assignedActorId!==null&&typeof d.assignedActorId!=='string')||(d.sourceNeedsReview!==undefined&&typeof d.sourceNeedsReview!=='boolean')||(d.assigneeValue!==undefined&&d.assigneeValue!==true))throw new Error('Saved task drafts are unreadable. They have been kept; download them before making changes.');
    ids.add(d.taskId);
  }
  return structuredClone(s);
}
export function taskEditBase(w:Workspace,id:string):string {
  const t=w.tasks.find(t=>t.id===id);if(!t)throw new Error('This task is unavailable. Your draft is kept.');
  return orderedJSON([t,(w.messages??[]).filter(m=>m.taskId===id),(w.nativeMessageAmendments??[]).filter(a=>a.taskId===id),(w.taskOperations??[]).filter(op=>op.changes.some(c=>c.taskId===id)),(w.archiveOperations??[]).filter(op=>op.taskId===id)]);
}
export function createTaskEdit(w:Workspace,t:Task):TaskEditDraft {
  const native=w.nativeTaskDrafts?.find(d=>d.key===t.id),source=native?nativeDraftSource(w,t.id):null;
  return{taskId:t.id,title:native?.title??t.title,context:native?.context??t.context,assignedActorId:native?native.assignedActorId:taskAssignee(t),assigneeValue:true,base:taskEditBase(w,t.id),baseTitle:t.title,baseContext:t.context,revision:1,...(native?{nativeRevision:native.webRevision,sourceNeedsReview:source!.snapshot.baseRevision!==null&&source!.snapshot.baseRevision!==source!.snapshot.head}:{})};
}
// The assignee a draft asks for, or undefined to keep the saved one. An older build's untouched menu on an
// agent-tagged task stored the task's assignedActorId (usually null); saving it keeps the agent:<persona> tag.
export function draftAssignee(d:TaskEditDraft):string|null|undefined {
  if(d.assignedActorId===undefined||d.assigneeValue||d.nativeRevision!==undefined)return d.assignedActorId;
  let before:Task|undefined;try{before=JSON.parse(d.base)[0];}catch{return d.assignedActorId;}
  const shown=before?.assignedActorId??null;
  return before&&typeof before==='object'&&taskAssignee(before)!==shown&&d.assignedActorId===shown?undefined:d.assignedActorId;
}
export function taskEditChanged(w:Workspace,d:TaskEditDraft):boolean {const t=w.tasks.find(t=>t.id===d.taskId),a=draftAssignee(d);return !!t&&(d.title!==t.title||d.context!==t.context||(a!==undefined&&a!==taskAssignee(t))||d.nativeRevision!==undefined);}
// A base stored by an earlier build kept each object's own key order, so it is compared in sorted order. The beta saves as
// it is typed and asks for fieldsOnly: there a draft is stale only when what applyTaskEdit writes changed under it (the
// title, the notes or the assignee), not a message, a date or the state. A draft imported from the Mac app keeps the whole-task rule.
export function taskEditStale(w:Workspace,d:TaskEditDraft,fieldsOnly=false,baseOf=(id:string):string=>taskEditBase(w,id)):boolean{
  if(d.sourceNeedsReview)return true;
  const base=baseOf(d.taskId);if(w.nativeTaskDrafts?.find(n=>n.key===d.taskId)?.webRevision!==d.nativeRevision)return true;
  if(base===d.base)return false;
  let before:unknown;try{before=JSON.parse(d.base);}catch{return true;}
  if(!fieldsOnly||d.nativeRevision!==undefined)return orderedJSON(before)!==base;
  const was=Array.isArray(before)?before[0]as Task|undefined:undefined,t=w.tasks.find(t=>t.id===d.taskId)!;
  return !was||typeof was.title!=='string'||typeof was.context!=='string'||!draftReviewTextEqual(was.title,t.title)||!draftReviewTextEqual(was.context,t.context)||taskAssignee(was)!==taskAssignee(t);
}
export function reviewTaskEdit(w:Workspace,d:TaskEditDraft):TaskEditDraft {
  const t=w.tasks.find(t=>t.id===d.taskId);if(!t)throw new Error('This task is unavailable. Your draft is kept.');
  const result={...d,base:taskEditBase(w,d.taskId),baseTitle:t.title,baseContext:t.context,revision:d.revision+1,sourceNeedsReview:false};
  const revision=w.nativeTaskDrafts?.find(n=>n.key===d.taskId)?.webRevision;if(revision===undefined)delete result.nativeRevision;else result.nativeRevision=revision;
  return result;
}
// A draft typed over an older saved title or notes than the task now has (another tab or device saved since): the field
// takes the saved value, so old text is never shown over newer, and the draft's own title is kept as one kept line in the
// notes; notes hold what each added (text-merge.ts). Null when neither saved value moved. kept: a title went to a kept line,
// or both changed one line of the notes.
export function rebaseOnSaved(w:Workspace,d:TaskEditDraft):{draft:TaskEditDraft;kept:boolean}|null{
  const t=w.tasks.find(t=>t.id===d.taskId);if(!t||d.nativeRevision!==undefined)return null;
  if(t.title===d.baseTitle&&t.context===d.baseContext)return null;
  let title=d.title,context=d.context,kept=false;
  if(t.context!==d.baseContext){const joined=joinText(d.baseContext,d.context,t.context);context=joined.text;kept=joined.both;}
  if(t.title!==d.baseTitle){
    const typed=d.title!==d.baseTitle&&d.title!==t.title&&!context.includes(d.title);
    title=t.title;if(typed){context=keepLine(context,'title',d.title).context;kept=true;}
  }
  return{draft:reviewTaskEdit(w,{...d,title,context}),kept};
}
export function taskEditTitleValid(title:string):boolean{return !!title.trim()&&!/[\r\n]/.test(title)&&[...title].length<=500;}
export function applyTaskEdit(input:Workspace,d:TaskEditDraft,fieldsOnly=false):Workspace {
  if(taskEditStale(input,d,fieldsOnly))throw new Error('The saved task or conversation changed. Review your draft against this version before saving.');
  if(d.title!==input.tasks.find(t=>t.id===d.taskId)?.title&&!taskEditTitleValid(d.title))throw new Error('Use a title of 1–500 characters on one line. Your draft is kept.');
  const w=validate(input),t=w.tasks.find(t=>t.id===d.taskId)!;
  checkGrowth(d.context,t.context,MAX_NOTES_BYTES,'note');
  if(d.nativeRevision!==undefined){
    const native=w.nativeTaskDrafts!.find(n=>n.key===d.taskId)!;
    updateNativeTaskDraft(w,d.taskId,{...draftFields(native),title:d.title,context:d.context,...(d.assignedActorId===undefined?{}:{assignedActorId:d.assignedActorId})});
    resolveNativeTaskDraft(w,previewNativeTaskDraft(w,d.taskId),'apply');
  }else{const a=draftAssignee(d);t.title=d.title;t.context=d.context;if(a!==undefined&&a!==taskAssignee(t)){assignTask(t,a);if(t.tags)declareFeatures(w);}}
  trackNativeTaskSave(input,w,d.taskId);return validate(w);
}

export function discardTaskEdit(input:Workspace,d:TaskEditDraft):Workspace {
  const w=validate(input),native=w.nativeTaskDrafts?.find(n=>n.key===d.taskId);
  if(native){if(native.webRevision!==d.nativeRevision)throw new Error('The imported draft changed. Review it again before reverting.');resolveNativeTaskDraft(w,previewNativeTaskDraft(w,d.taskId),'keep-saved');}
  return validate(w);
}

export function taskEditReviewChanges(w:Workspace,d:TaskEditDraft):{fields:string[];origins:string[];baselineKnown:boolean;revisionOnly:boolean} {
  const t=w.tasks.find(t=>t.id===d.taskId),fields:string[]=[],origins:string[]=[];
  if(!t)return{fields,origins,baselineKnown:false,revisionOnly:false};
  let before:Task,messages:unknown,amendments:unknown;
  try{const base=JSON.parse(d.base);before=base[0];messages=base[1];amendments=base[2];if(!before||before.id!==d.taskId||typeof before.title!=='string'||typeof before.context!=='string'||!Array.isArray(messages))throw Error();}
  catch{return{fields,origins,baselineKnown:false,revisionOnly:false};}
  if(!draftReviewTextEqual(before.title,t.title))fields.push('Title');
  if(!draftReviewTextEqual(before.context,t.context))fields.push('Notes');
  if(taskAssignee(before)!==taskAssignee(t))fields.push('Assignee');
  if(orderedJSON(messages)!==orderedJSON((w.messages??[]).filter(m=>m.taskId===d.taskId))||orderedJSON(amendments??[])!==orderedJSON((w.nativeMessageAmendments??[]).filter(a=>a.taskId===d.taskId)))fields.push('Conversation');
  let baselineKnown=true;
  if(d.sourceNeedsReview&&w.nativeImport){
    if(fields.length)origins.push('Unknown writer');
    const {snapshot}=nativeDraftSource(w,d.taskId),{source}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy);
    if(snapshot.base&&snapshot.baseRevision!==null){
      for(const [key,label]of [['title','Title'],['body','Notes'],['assignee','Assignee']]as const)if(!(snapshot.base[key]===snapshot.saved[key]||typeof snapshot.base[key]==='string'&&typeof snapshot.saved[key]==='string'&&draftReviewTextEqual(snapshot.base[key]!,snapshot.saved[key]!))&&!fields.includes(label))fields.push(label);
      const records=source.nodes.find(n=>n.id===d.taskId)!.jsonl.trimEnd().split('\n').filter(Boolean).map(line=>JSON.parse(line)as NativeRecord).sort((a,b)=>a.seq-b.seq);
      let oldMessages:unknown=[],currentMessages:unknown=[];
      for(const record of records){
        for(const op of record.ops??[])if(op.op==='set_field'&&op.field==='node_activity'&&typeof op.value==='string')currentMessages=JSON.parse(op.value).messages??[];
        if(record.seq<=snapshot.baseRevision)oldMessages=currentMessages;
        if(record.seq<=snapshot.baseRevision||!record.ops?.some(op=>['set_title','insert_block','replace_block','delete_block','move_block'].includes(op.op)||op.op==='set_field'&&['assignee','node_activity'].includes(String(op.field))))continue;
        const author=typeof record.author==='string'&&record.author?record.author:null,model=typeof record.agent==='string'&&record.agent?record.agent:null;
        const origin=author==='local'&&!model?'This device (you or the app)':author?author+(model?' ('+model+')':''):model?'Unknown writer ('+model+')':'Unknown writer';
        if(!origins.includes(origin))origins.push(origin);
      }
      if(JSON.stringify(oldMessages)!==JSON.stringify(currentMessages)&&!fields.includes('Conversation'))fields.push('Conversation');
    }else baselineKnown=false;
  }
  fields.sort((a,b)=>['Title','Notes','Assignee','Conversation'].indexOf(a)-['Title','Notes','Assignee','Conversation'].indexOf(b));
  return{fields,origins,baselineKnown,revisionOnly:baselineKnown&&!fields.some(f=>['Title','Notes','Assignee'].includes(f))};
}
const same=(a:unknown,b:unknown):boolean=>JSON.stringify(a)===JSON.stringify(b);
export const keptNote=(field:'title'|'action'|'context',text:string):string=>`${field==='title'?'Title':field==='action'?'Next action':'Notes'} kept from another tab or device: ${text}`;
type KeptLine={context:string;from:number;old:number;replaced:boolean};
export function keepLine(context:string,field:'title'|'action'|'context',text:string):KeptLine{
  const mark=keptNote(field,''),line=keptNote(field,text);
  for(let i=context.indexOf(mark);i>=0;i=context.indexOf(mark,i+1)){
    if(i>0&&context.slice(i-2,i)!=='\n\n')continue;
    const ends:number[]=[];
    for(let j=context.indexOf('\n\n',i+mark.length);j>=0;j=context.indexOf('\n\n',j+1))ends.push(j);
    ends.push(context.length);
    const part=(j:number)=>context.slice(i+mark.length,j);
    const longer=ends.find(j=>part(j)&&part(j).startsWith(text));
    if(longer!==undefined)return{context,from:i,old:longer-i,replaced:true};
    const end=[...ends].reverse().find(j=>part(j)&&text.startsWith(part(j)));
    if(end!==undefined)return{context:context.slice(0,i)+line+context.slice(end),from:i,old:end-i,replaced:true};
  }
  return{context:context?`${context}\n\n${line}`:line,from:context.length,old:0,replaced:false};
}
export function mergeDraft(mine:TaskEditDraft|undefined,theirs:TaskEditDraft|undefined,base:TaskEditDraft|undefined,kept:string[]):TaskEditDraft|undefined {
  let merged:TaskEditDraft|undefined;
  const saved=(x:TaskEditDraft,f:'title'|'context')=>f==='title'?x.baseTitle:x.baseContext;
  // Their text typed over an older saved value than this tab holds (the task was saved here, or reached here, since): what
  // this tab holds there is that newer saved text, which theirs would replace unseen, so it is kept too.
  const overtyped=(m:TaskEditDraft,t:TaskEditDraft,f:'title'|'context')=>saved(t,f)!==saved(m,f)&&!!m[f]&&t[f]!==m[f]&&!t[f].includes(m[f]);
  if(!mine)merged=theirs;
  else if(same(mine,base)){
    merged=theirs;
    const over=theirs?(['title','context']as const).filter(f=>overtyped(mine,theirs,f)):[];
    if(theirs&&over.length){const d=structuredClone(theirs);for(const f of over)if(f==='context')d.context=joinAll(d.context,mine.context).text;else if(!d.context.includes(mine[f]))d.context=keepLine(d.context,f,mine[f]).context;merged=d;kept.push(d.title||mine.baseTitle);}
  }
  else if(same(theirs,base)||!theirs)merged=mine;
  else{
    const d=structuredClone(mine),original=base?base.title:mine.baseTitle;let extra='';
    if(mine.title===original){d.title=theirs.title;if(overtyped(mine,theirs,'title'))extra=mine.title;}
    else if(theirs.title!==original&&theirs.title!==mine.title)extra=theirs.title;
    const notes=mine.baseContext===theirs.baseContext?joinText(base&&base.baseContext===mine.baseContext?base.context:mine.baseContext,mine.context,theirs.context):joinAll(mine.context,theirs.context);
    d.context=notes.text;
    if(same([mine.assignedActorId,mine.assigneeValue],[base?.assignedActorId,base?.assigneeValue])){delete d.assignedActorId;delete d.assigneeValue;if(theirs.assigneeValue){d.assignedActorId=theirs.assignedActorId;d.assigneeValue=true;}}
    // Through keepLine, as the typing path does: a kept line from an earlier part of the same text is replaced, not repeated.
    if(extra&&!d.context.includes(extra))d.context=keepLine(d.context,'title',extra).context;else extra='';
    if(extra||notes.both)kept.push(d.title||mine.baseTitle);
    merged=d;
  }
  // A draft this tab holds that changed under it counts as newer here, so a save already under way keeps it.
  return mine&&merged&&!same(merged,mine)?{...merged,revision:Math.max(mine.revision,merged.revision)+1}:merged;
}
