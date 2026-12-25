import {legacyPriority} from './decimal-priority';
import {currentRevision,currentText} from './personal-schema';
import {declareFeatures,validate,workspaceFeatures,type Message,type Task,type Workspace} from './model';
import {keepApart} from './task-merge';

// added: each record added, by list, for Undo (takeBack); absent: the lists the workspace did not have at all before.
// notes: what came back other than as saved (a task at the top, a need left out), one phrase each.
export type BroughtBack={workspace:Workspace;tasks:number;messages:number;others:number;skipped:string[];notes:string[];added:Partial<Record<keyof Workspace,unknown[]>>;absent:(keyof Workspace)[]};
type Row=Record<string,unknown>;
// The lists added record by record, after the tasks and messages, each keyed as the merge keys it (merge.ts).
const SIDE:readonly (readonly [keyof Workspace,string,string])[]=[
 ['entries','id','time entry'],['drafts','taskId','draft'],['editDrafts','messageId','edit draft'],['threadsDone','rootId','done mark'],
 ['readMarks','taskId','read mark'],['taskOperations','id','task history record'],['archiveOperations','id','archive history record'],
];
const LISTS=[['tasks','id'],['messages','id'],...SIDE.map(([l,k])=>[l,k])] as [keyof Workspace,string][];
const keyOf=(list:keyof Workspace,key:string,r:Row)=>JSON.stringify(list==='readMarks'?[r.who,r.taskId]:r[key]);
// Version 2 needs at least one declared feature, so a copy that needs none stays as it was (as merge.ts withAdditions).
const declare=(w:Workspace)=>{if(workspaceFeatures(w).length)declareFeatures(w);};
// Checked on a copy, so a record left out never leaves a feature declared for it.
const ok=(w:Workspace):boolean=>{try{const trial=structuredClone(w);declare(trial);validate(trial);return true;}catch{return false;}};
// Adds `rows` in order through `add`, which returns how to take that one out again. Each check reads the whole workspace, so
// they go in together under one check, and only a set that does not fit is gone through half by half, down to the records
// that do not.
function addAll<T>(w:Workspace,rows:readonly T[],add:(row:T)=>()=>void,refused:(row:T)=>void):void{
 if(!rows.length)return;
 const undo=rows.map(add);
 if(ok(w))return;
 for(const back of undo.reverse())back();
 if(rows.length===1){refused(rows[0]);return;}
 const half=rows.length>>1;addAll(w,rows.slice(0,half),add,refused);addAll(w,rows.slice(half),add,refused);
}
const firstWords=(text:string)=>{const line=text.split('\n').find(l=>l.trim()&&!l.startsWith('>'))?.trim()??text.trim();return line.length>40?line.slice(0,40)+'…':line;};

export function bringBack(current:Workspace,saved:Workspace,known:readonly Workspace[]=[]):BroughtBack{
 if(current.id!==saved.id)throw new Error('This saved copy is of another workspace. Nothing was changed.');
 const w=structuredClone(current),skipped:string[]=[],notes:string[]=[];let others=0;
 const gone=new Map(LISTS.map(([list,key])=>[list,new Set(known.flatMap(k=>((k[list]??[]) as Row[]).map(r=>keyOf(list,key,r))))]));
 const fresh=(list:keyof Workspace,key:string,r:Row)=>!gone.get(list)!.has(keyOf(list,key,r));
 // A task goes under its parent where that is here or comes back too, else at the top, title intact; what it needs first
 // only where that is here. A priority saved before the workspace numbered priorities is converted as the workspace
 // converted its own.
 const kept=new Set(w.tasks.map(t=>t.id)),missing=saved.tasks.filter(t=>!kept.has(t.id)&&fresh('tasks','id',t as unknown as Row)),title=new Map(saved.tasks.map(t=>[t.id,t.title]));
 const shape=(s:Task):Task=>{
  const t:Task=structuredClone(s);
  if(t.parent!==null&&!w.tasks.some(x=>x.id===t.parent)){notes.push(`“${t.title}” is at the top, as “${title.get(t.parent)??'its parent'}” could not come back`);t.parent=null;}
  const needs=t.dependencies.filter(d=>!w.tasks.some(x=>x.id===d));
  for(const d of needs)notes.push(`“${t.title}” is no longer blocked by “${title.get(d)??'a removed task'}”`);
  t.dependencies=t.dependencies.filter(d=>!needs.includes(d));
  if(w.priorityPolicy==='decimal-v1'&&saved.priorityPolicy!=='decimal-v1'&&typeof t.priority==='number')t.priority=legacyPriority(t.priority,saved.priorityPolicy==='native-numeric-v1');
  return t;
 };
 // Parents first, so a child finds its parent here; a child whose parent cannot come goes at the top.
 const waiting=[...missing],ordered:Task[]=[];
 for(let more=true;more;){
  more=false;
  const left=new Set(waiting.map(t=>t.id)),ready=waiting.filter(t=>t.parent===null||!left.has(t.parent));
  if(ready.length){ordered.push(...ready);const gone=new Set(ready);waiting.splice(0,waiting.length,...waiting.filter(t=>!gone.has(t)));more=true;}
  // What is left waits on itself in a loop: the first goes at the top.
  else if(waiting.length){waiting[0]={...waiting[0],parent:null};more=true;}
 }
 addAll(w,ordered,s=>{const mark=notes.length;w.tasks.push(shape(s));return()=>{w.tasks.pop();notes.length=mark;};},s=>skipped.push(`the task “${s.title}”`));
 const tasks=w.tasks.length-current.tasks.length;keepApart(w,new Set(ordered.map(t=>t.id)));
 const addTo=(list:keyof Workspace,rows:readonly Row[],shaped:(r:Row)=>Row,refused:(r:Row)=>void)=>addAll(w,rows,r=>{const before=w[list];(w as Row)[list]=[...((before??[]) as Row[]),shaped(structuredClone(r))];return()=>{if(before===undefined)delete (w as Row)[list];else (w as Row)[list]=before;};},refused);
 // A message goes beside what it answers: on its task, or where what it answers has since moved (as merge.ts follow).
 const here=new Set((w.messages??[]).map(m=>m.id)),savedById=new Map((saved.messages??[]).map(m=>[m.id,m]));
 addTo('messages',(saved.messages??[]).filter(s=>!here.has(s.id)&&fresh('messages','id',s as unknown as Row)) as unknown as Row[],r=>{
  const m=r as unknown as Message,above=m.replyTo===null?undefined:w.messages?.find(x=>x.id===m.replyTo);
  if(above&&above.taskId!==m.taskId&&savedById.get(above.id)?.taskId===m.taskId){m.taskId=above.taskId;if(m.movedFrom?.taskId===m.taskId){if(above.movedFrom)m.movedFrom=above.movedFrom;else delete m.movedFrom;}}
  return r;
 },r=>skipped.push(`the message “${firstWords(r.text as string)}”`));
 const messages=(w.messages?.length??0)-(current.messages?.length??0);
 for(const [list,key,what] of SIDE){
  const have=new Set(((w[list]??[]) as Row[]).map(r=>keyOf(list,key,r))),rows:Row[]=[];
  for(const s of (saved[list]??[]) as Row[]){
   if(!fresh(list,key,s))continue;
   if(have.has(keyOf(list,key,s))){
    // One draft per task: a different unsent text saved there cannot come beside the one written since.
    const mine=list==='drafts'?w.drafts?.find(d=>d.taskId===s.taskId):undefined;
    if(mine&&typeof s.text==='string'&&s.text.trim()&&mine.text!==s.text)skipped.push(`a draft on “${w.tasks.find(t=>t.id===s.taskId)?.title??'a task'}”`);
    continue;
   }
   // An edit begun on a revision the message has moved on from is no longer an edit of it.
   if(list==='editDrafts'){const m=w.messages?.find(x=>x.id===s.messageId);if(!m||currentRevision(m)!==s.expectedRevision){skipped.push('an edit of a message that has changed since');continue;}}
   rows.push(s);
  }
  const before=(w[list] as Row[]|undefined)?.length??0;
  addTo(list,rows,r=>r,()=>skipped.push(`a ${what}`));
  others+=((w[list] as Row[]|undefined)?.length??0)-before;
 }
 declare(w);
 const added:BroughtBack['added']={},absent=LISTS.map(([l])=>l).filter(l=>current[l]===undefined);
 for(const [list,key] of LISTS){
  const had=new Set(((current[list]??[]) as Row[]).map(r=>keyOf(list,key,r))),rows=((w[list]??[]) as Row[]).filter(r=>!had.has(keyOf(list,key,r)));
  if(rows.length)added[list]=structuredClone(rows);
 }
 return {workspace:validate(w),tasks,messages,others,skipped,notes,added,absent};
}
// Undo of a bring-back: takes out exactly what it added, while each is still as it was added and nothing written since
// rests on it; a list the workspace did not have before goes again. Null, changing nothing, otherwise.
export function takeBack(current:Workspace,b:Pick<BroughtBack,'added'|'absent'>):Workspace|null{
 const w=structuredClone(current) as Row;
 for(const [list,rows] of Object.entries(b.added) as [keyof Workspace,Row[]][]){
  const now=(w[list]??[]) as Row[],text=(r:Row)=>JSON.stringify(r),held=new Set(now.map(text)),ours=new Set(rows.map(text));
  if(![...ours].every(r=>held.has(r)))return null;
  const left=now.filter(x=>!ours.has(text(x)));
  if(!left.length&&b.absent.includes(list))delete w[list];else w[list]=left;
 }
 try{return validate(w);}catch{return null;}
}
const KINDS:readonly [readonly (keyof Workspace)[],string,string][]=[[['entries'],'time entry','time entries'],[['drafts'],'draft','drafts'],[['editDrafts'],'edit draft','edit drafts'],[['threadsDone'],'done mark','done marks'],[['readMarks'],'read mark','read marks'],[['taskOperations','archiveOperations'],'history record','history records']];
export function bringBackPreview(b:BroughtBack):string[]{
 const w=b.workspace,title=(id:string)=>w.tasks.find(t=>t.id===id)?.title??'a task';
 const others=KINDS.flatMap(([lists,one,many])=>{const n=lists.reduce((k,l)=>k+(b.added[l]?.length??0),0);return n?[`${n} ${n===1?one:many}`]:[];});
 return [...((b.added.tasks??[]) as Task[]).map(t=>`Task “${t.title}”`),...((b.added.messages??[]) as Message[]).map(m=>`On “${title(m.taskId)}”: “${firstWords(currentText(m))}”`),...others,...b.notes.map(sentence)];
}
const list=(items:string[],most=3)=>items.length>most?`${items.slice(0,most).join(', ')} and ${items.length-most} more`:items.length>1?items.slice(0,-1).join(', ')+' and '+items.at(-1):items[0]??'';
const sentence=(s:string)=>s?s[0].toUpperCase()+s.slice(1):'';
const counted=(b:BroughtBack):string=>{
 const n=(k:number,one:string,many:string)=>k?[`${k} ${k===1?one:many}`]:[],entries=b.added.entries?.length??0,drafts=(b.added.drafts?.length??0)+(b.added.editDrafts?.length??0);
 return list([...n(b.tasks,'task','tasks'),...n(b.messages,'message','messages'),...n(entries,'time entry','time entries'),...n(drafts,'draft','drafts'),...n(b.others-entries-drafts,'other detail','other details')],5);
};
const leftOut=(b:BroughtBack):string=>`${list(b.skipped)} could not be added, as ${b.skipped.length===1?'it no longer fits':'they no longer fit'} your tasks.`;
// Whether anything in the copy could come back; what no longer fits is neither here nor able to.
export const anythingMissing=(b:BroughtBack):boolean=>b.tasks+b.messages+b.others>0;
export function savedCopyText(when:string,b:BroughtBack|null,other:BroughtBack|null):string{
 if(!b)return `This copy, saved on ${when}, is of other tasks that were on this device then.`;
 const happened=`Your tasks were changed in two places at once, so this copy was saved on ${when}`,many=b.tasks+b.messages+b.others;
 if(many)return `${happened}, and ${counted(b)} in it ${many===1?'is':'are'} missing from your tasks now.`;
 if(b.skipped.length)return `${happened}. ${sentence(leftOut(b))}`;
 return `${happened}, and nothing this device had is missing from your tasks now.${other&&anythingMissing(other)?` The other version has ${counted(other)} you don’t have now, perhaps because you deleted them.`:''}`;
}
// What a press brought back, in one sentence; what came otherwise, and what could not come, in one more each.
export function broughtBackText(b:BroughtBack):string{
 const said=anythingMissing(b)?`Brought back ${counted(b)}.`:'Nothing was missing: your tasks already have everything in that copy.';
 return said+(b.notes.length?` ${sentence(list(b.notes))}.`:'')+(b.skipped.length?` ${sentence(leftOut(b))}`:'');
}
// The copy Bring back starts from: the newest saved.
export const newestCopy=<T extends {createdAt:number}>(copies:readonly T[]):T|undefined=>copies.reduce<T|undefined>((a,r)=>!a||r.createdAt>=a.createdAt?r:a,undefined);
