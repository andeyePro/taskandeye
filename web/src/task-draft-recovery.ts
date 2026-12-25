import{emptyTaskEdits,parseTaskEdits,type TaskEditStore}from'./task-edits';

type ScopeSource={scope:string;generation:number};
type RecoveredTaskEdits=TaskEditStore&{recoveredFrom?:ScopeSource[]};
export type TaskDraftRecovery={sourceScope:string;destinationScope:string;workspaceId:string;sourceMissing:boolean;source:TaskEditStore;destination:TaskEditStore;conflicts:string[];captureConflict:boolean;expected:string};
function scope(value:string,workspaceId:string):[string|null,string]{
  let parsed:unknown;try{parsed=JSON.parse(value);}catch{throw new Error('This saved draft scope is unreadable. Export its original record instead.');}
  if(!Array.isArray(parsed)||parsed.length!==2||(parsed[0]!==null&&(typeof parsed[0]!=='string'||!parsed[0]))||parsed[1]!==workspaceId)throw new Error('Drafts can only be recovered into their original workspace. The source record is kept.');
  return parsed as [string|null,string];
}
function sources(store:TaskEditStore):ScopeSource[]{
  const value=(store as RecoveredTaskEdits).recoveredFrom;if(value===undefined)return [];
  if(!Array.isArray(value)||value.some(s=>!s||typeof s.scope!=='string'||!s.scope||!Number.isSafeInteger(s.generation)||s.generation<0))throw new Error('Draft recovery metadata is unreadable. Export the original record before continuing.');
  return structuredClone(value);
}
function snapshot(p:Omit<TaskDraftRecovery,'expected'|'conflicts'|'captureConflict'>):string{return JSON.stringify([p.sourceScope,p.destinationScope,p.workspaceId,p.sourceMissing,p.source,p.destination]);}
export function previewTaskDraftRecovery(sourceScope:string,sourceRaw:unknown,destinationScope:string,destinationRaw:unknown,workspaceId:string,intent:'first-binding'|'recover'):TaskDraftRecovery{
  const from=scope(sourceScope,workspaceId),to=scope(destinationScope,workspaceId);
  if(sourceScope===destinationScope)throw new Error('These drafts already belong to the selected workspace scope.');
  if(intent==='first-binding'){
    let account:unknown;try{account=to[0]===null?null:JSON.parse(to[0]);}catch{account=null;}
    const bound=Array.isArray(account)&&account.length===3&&typeof account[1]==='string'&&!!account[1]&&(account[0]==='account'&&account[2]===workspaceId||account[0]==='hosted'&&typeof account[2]==='string'&&!!account[2]);
    if(from[0]!==null||!bound)throw new Error('Automatic account reassignment is unavailable. Review saved device drafts explicitly.');
  }else if(intent!=='recover')throw new Error('Unknown draft recovery intent.');
  if(sourceRaw==null&&intent!=='first-binding')throw new Error('The selected draft record is no longer available. Refresh the list; nothing was changed.');
  const source=parseTaskEdits(sourceRaw,workspaceId),destination=destinationRaw==null?emptyTaskEdits(workspaceId):parseTaskEdits(destinationRaw,workspaceId);
  sources(source);sources(destination);
  const current=new Map(destination.drafts.map(d=>[d.taskId,d]));
  const conflicts=source.drafts.filter(d=>current.has(d.taskId)&&JSON.stringify(current.get(d.taskId))!==JSON.stringify(d)).map(d=>d.taskId);
  const preview={sourceScope,destinationScope,workspaceId,sourceMissing:sourceRaw==null,source,destination};
  return{...preview,conflicts,captureConflict:!!(source.capture&&destination.capture&&JSON.stringify(source.capture)!==JSON.stringify(destination.capture)),expected:snapshot(preview)};
}
export function resolveTaskDraftRecovery(preview:TaskDraftRecovery,choices:ReadonlyMap<string,'source'|'destination'>,captureChoice?:'source'|'destination'):{record:RecoveredTaskEdits;changed:boolean}{
  if(snapshot(preview)!==preview.expected)throw new Error('The draft comparison changed. Review it again before recovering.');
  const source=parseTaskEdits(preview.source,preview.workspaceId),destination=parseTaskEdits(preview.destination,preview.workspaceId),current=new Map(destination.drafts.map(d=>[d.taskId,d]));
  const conflicts=new Set(source.drafts.filter(d=>current.has(d.taskId)&&JSON.stringify(current.get(d.taskId))!==JSON.stringify(d)).map(d=>d.taskId));
  if(choices.size!==conflicts.size||[...choices].some(([id,choice])=>!conflicts.has(id)||!['source','destination'].includes(choice)))throw new Error('Choose which version to keep for every conflicting task draft.');
  const captureConflict=!!(source.capture&&destination.capture&&JSON.stringify(source.capture)!==JSON.stringify(destination.capture));
  if(captureConflict?!['source','destination'].includes(captureChoice??''):captureChoice!==undefined)throw new Error('Choose which capture draft to keep before continuing.');
  const drafts=new Map(destination.drafts.map(d=>[d.taskId,d]));let copied=false;
  for(const d of source.drafts)if(!drafts.has(d.taskId)||choices.get(d.taskId)==='source'){drafts.set(d.taskId,structuredClone(d));copied=true;}
  let capture=destination.capture;if(source.capture&&(!capture||captureChoice==='source')){capture=structuredClone(source.capture);copied=true;}
  const recoveredFrom=sources(destination);if(copied&&!recoveredFrom.some(s=>s.scope===preview.sourceScope&&s.generation===source.generation))recoveredFrom.push({scope:preview.sourceScope,generation:source.generation});
  const record:RecoveredTaskEdits={...destination,drafts:[...drafts.values()],...(capture?{capture}:{})};if(copied||(destination as RecoveredTaskEdits).recoveredFrom!==undefined)record.recoveredFrom=recoveredFrom;
  return{record,changed:JSON.stringify(record)!==JSON.stringify(destination)};
}
