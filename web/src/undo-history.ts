import{validate,type Task,type TaskOperation,type Workspace}from'./model';
import{checkKey,writeCheck}from'./message-checks';
import{applyOutlineMove,previewOutlineMove,type OutlineDestination}from'./outline-moves';
import{equalRecord as same}from'./storage';
import{withoutEditTimes}from'./edit-times';
import{joinText}from'./text-merge';
import{branchIds}from'./focus';
import{mergeTasks,undoMerge,type MergeUndo}from'./task-merge';
import{applyKept,type Kept}from'./record-undo';
import{prerequisiteProblem}from'./prerequisites';
import{repeatClash}from'./merge';
import{deleteAgain,seenAgain,undelete,type Deleted}from'./task-undelete';

export type Place={parent:string|null;after:string|null;index:number};
type TaskChange={id:string;title:string;fields:Record<string,[unknown,unknown]>;place?:[Place,Place];added?:Task};
type CheckChange={message:string;line:number;text:string;before:string|null;after:string|null};
// merge: one task merged into another, with what that changed (task-merge.ts); undone whole, and merged again to redo.
// deleted: tasks deleted, with all that went with them (task-undelete.ts); redo deletes them again.
export type Step={label:string;target:string|null;tasks:TaskChange[];checks?:CheckChange[];visit?:string;blocked?:string;merge?:MergeUndo;deleted?:Deleted;kept?:Kept[];device?:{kind:'capture'|'task';draft:object};edit?:string};
export type Outcome={workspace:Workspace|null;applied:number;skipped:string[];notes?:string[];tasks?:Task[]};

const KEPT=new Set(['version','requiredFeatures','priorityPolicy']);
const TOGETHER=[['state','completedAt']];

function places(w:Workspace):Map<string,Place>{
 const last=new Map<string|null,string>(),out=new Map<string,Place>();
 w.tasks.forEach((t,index)=>{out.set(t.id,{parent:t.parent,after:last.get(t.parent)??null,index});last.set(t.parent,t.id);});
 return out;
}
// The siblings that kept their order are the longest run common to both orders; the rest were moved.
// Past this many comparisons a group is too long to match in a moment, and only the gesture's own task counts as moved.
const LARGEST=250000;
function reordered(all:string[],other:string[],target:string|null):Set<string>{
 // A gesture moves a few rows, so the long runs before and after them are matched first and only the middle compared.
 let start=0,end=0;while(start<all.length&&all[start]===other[start])start++;
 while(end<all.length-start&&all[all.length-1-end]===other[other.length-1-end])end++;
 const a=all.slice(start,all.length-end),b=other.slice(start,other.length-end);
 if(a.length*b.length>LARGEST)return new Set(target!==null&&a.includes(target)?[target]:[]);
 const n=a.length,m=b.length,table=Array.from({length:n+1},()=>new Array<number>(m+1).fill(0));
 for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)table[i][j]=a[i]===b[j]?table[i+1][j+1]+1:Math.max(table[i+1][j],table[i][j+1]);
 const kept=new Set<string>();for(let i=0,j=0;i<n&&j<m;){if(a[i]===b[j]){kept.add(a[i]);i++;j++;}else if(table[i+1][j]>=table[i][j+1])i++;else j++;}
 return new Set(a.filter(id=>!kept.has(id)));
}
function moved(before:Workspace,after:Workspace,target:string|null):Set<string>{
 const was=new Map(before.tasks.map(t=>[t.id,t.parent])),kept=new Set(after.tasks.map(t=>t.id)),out=new Set<string>(),groups=new Map<string|null,[string[],string[]]>();
 for(const t of after.tasks)if(was.has(t.id)&&was.get(t.id)!==t.parent)out.add(t.id);
 for(const t of before.tasks.filter(t=>kept.has(t.id)&&!out.has(t.id))){const g=groups.get(t.parent)??[[],[]];g[0].push(t.id);groups.set(t.parent,g);}
 for(const t of after.tasks.filter(t=>was.has(t.id)&&!out.has(t.id)))groups.get(t.parent)![1].push(t.id);
 for(const [a,b]of groups.values())for(const id of reordered(a,b,target))out.add(id);
 return out;
}

export function recordStep(before:Workspace,after:Workspace,label:string|((before:Workspace)=>string),target:string|null,visit?:string,repeats=false):Step|null{
 try{return changes(before,after,typeof label==='string'?label:label(before),target,visit,repeats);}
 catch{return{label:'the last change',target,tasks:[],blocked:'its record could not be kept.'};}
}
function changes(before:Workspace,after:Workspace,label:string,target:string|null,visit?:string,repeats=false):Step|null{
 const step:Step={label,target,tasks:[],...(visit?{visit}:{})};
 const block=(why:string)=>{step.blocked??=why;};
 for(const key of new Set([...Object.keys(before),...Object.keys(after)]))if(!KEPT.has(key)&&key!=='tasks'&&key!=='taskOperations'&&key!=='archiveOperations'&&key!=='messageChecks'&&key!=='denyChecks'&&key!=='denySchedule'&&key!=='noReplyReceipts'&&key!=='statusAsks'&&key!=='answeredElsewhere'&&key!=='awaitingDismissals'&&key!=='briefs'&&key!=='strategyShared'&&key!=='commandPrefs'&&key!=='looks'&&key!=='diary'&&key!=='timeDevices'&&key!=='energy'&&key!=='energyLog'&&!same(before[key as keyof Workspace],after[key as keyof Workspace]))block('it changed more than undo can put back yet.');
 const ops=new Map((before.taskOperations??[]).map(op=>[op.id,op]));
 if((after.taskOperations??[]).filter(op=>ops.has(op.id)).length!==ops.size||(after.taskOperations??[]).some(op=>ops.has(op.id)&&!same(ops.get(op.id),op)))block('its task history changed.');
 const marked=new Map((before.messageChecks??[]).map(r=>[checkKey(r),r.task??null]));
 for(const r of after.messageChecks??[])if((marked.get(checkKey(r))??null)!==(r.task??null))(step.checks??=[]).push({message:r.message,line:r.line,text:r.text,before:marked.get(checkKey(r))??null,after:r.task??null});
 const old=new Map(before.tasks.map(t=>[t.id,t])),now=new Map(after.tasks.map(t=>[t.id,t]));
 if([...old.keys()].some(id=>!now.has(id)))block('it removed a task.');
 const shifted=moved(before,after,target),from=places(before),to=places(after),priorities=before.priorityPolicy===after.priorityPolicy;
 for(const t of after.tasks){
  const was=old.get(t.id);
  if(!was){if(t.repeat&&!repeats)block('it changed a repeating task.');step.tasks.push({id:t.id,title:t.title,fields:{},place:[to.get(t.id)!,to.get(t.id)!],added:structuredClone(t)});continue;}
  const fields:Record<string,[unknown,unknown]>={};
  for(const key of new Set([...Object.keys(was),...Object.keys(t)])){
   if(key==='parent'||key==='edited'||key==='joinedThreads'||key==='priority'&&!priorities)continue;
   const a=was[key as keyof Task],b=t[key as keyof Task];if(!same(a,b))fields[key]=[structuredClone(a),structuredClone(b)];
  }
  const place=shifted.has(t.id)?[from.get(t.id)!,to.get(t.id)!] as [Place,Place]:undefined;
  if(!Object.keys(fields).length&&!place)continue;
  if((was.repeat||t.repeat)&&!repeats)block('it changed a repeating task.');
  step.tasks.push({id:t.id,title:was.title,fields,...(place?{place}:{})});
 }
 return step.tasks.length||step.checks||step.blocked?step:null;
}

// Typing saved in pauses during one visit to a field is one step: the earliest before, the latest after. A visit that
// ends where it began is no step.
function mergeStep(earlier:Step,later:Step):Step|null{
 const tasks=structuredClone(earlier.tasks);
 for(const change of later.tasks){
  const kept=tasks.find(x=>x.id===change.id);
  if(!kept){tasks.push(structuredClone(change));continue;}
  for(const [key,[a,b]]of Object.entries(change.fields)){
   const first=kept.fields[key];
   // Notes saved elsewhere between two pauses of the visit are not its typing: they are in what it began from too.
   const from=first&&key==='context'&&typeof first[0]==='string'&&typeof first[1]==='string'&&typeof a==='string'&&first[1]!==a?joinText(first[1],first[0],a).text:first?.[0];
   kept.fields[key]=[first?from:structuredClone(a),structuredClone(b)];
  }
 }
 for(const t of tasks)for(const [key,[a,b]]of Object.entries(t.fields))if(same(a,b))delete t.fields[key];
 const left=tasks.filter(t=>Object.keys(t.fields).length);
 return left.length?{...earlier,tasks:left}:null;
}
const mergeable=(earlier:Step|undefined,later:Step):earlier is Step=>!!earlier&&!!later.visit&&earlier.visit===later.visit&&earlier.target===later.target&&!earlier.blocked&&!later.blocked&&[...earlier.tasks,...later.tasks].every(t=>!t.place&&!t.added);

const value=(t:Task,key:string):unknown=>t[key as keyof Task];
const KEPT_NOTE=/(?:^|\n\n)(?:Title|Next action|Notes) kept from another tab or device: /;
const ownNotes=(text:string):string=>{const at=text.search(KEPT_NOTE);return at<0?text:text.slice(0,at);};
const keptNotes=(text:string):string=>text.slice(ownNotes(text).length).replace(/^\n\n/,'');
const own=(key:string,v:unknown):unknown=>key==='context'&&typeof v==='string'?ownNotes(v):v;
const withKept=(key:string,v:unknown,now:unknown):unknown=>{if(key!=='context'||typeof now!=='string')return v;const kept=keptNotes(now);return kept?[ownNotes(typeof v==='string'?v:''),kept].filter(Boolean).join('\n\n'):v;};
function put(t:Task,key:string,v:unknown):void{if(v===undefined)delete (t as Record<string,unknown>)[key];else (t as Record<string,unknown>)[key]=structuredClone(v);}
// What a state change adds to the task history, as completing, reopening or abandoning by hand would. The history only
// grows: an undone completion is a reopen, never a removed record. Blocked is no history state, so going back to it is
// recorded as the reopen it is, and the state is then set as the Block button sets it.
function history(w:Workspace,changes:{task:Task;before:Task['state'];after:Task['state']}[],target:string|null,at:number,id:()=>string):void{
 const record=(kind:TaskOperation['kind'],list:typeof changes)=>{if(!list.length)return;
  const lead=list.find(c=>c.task.id===target)?.task.id??list[0].task.id;
  (w.taskOperations??=[]).push({id:id(),taskId:lead,at,author:'local',model:null,kind,scope:list.length>1?'subtree':'task',changes:list.map(c=>({taskId:c.task.id,title:c.task.title,before:c.before,after:kind==='complete'?'done':kind==='abandon'?'dropped':'open'}))});
 };
 record('complete',changes.filter(c=>c.after==='done'));
 for(const c of changes)if(c.after==='open'||c.after==='blocked'){if(c.before==='done'||c.before==='dropped')record('reopen',[c]);}
 for(const c of changes)if(c.after==='dropped')record('abandon',[c]);
}

const branchBusy=(w:Workspace,root:string):boolean=>{const ids=branchIds(w.tasks,root);return!!w.timer&&ids.has(w.timer.taskId)||w.tasks.some(t=>ids.has(t.id)&&t.state!=='done'&&t.state!=='dropped');};

// Undo sets each value back to before, redo forward to after, and only where it still holds the other: anything that
// differs from both was changed elsewhere since and is left as it is, by name. All of it is one validated workspace, so
// it saves whole or not at all.
export function applyStep(input:Workspace,step:Step,direction:'undo'|'redo',at=Date.now(),id:()=>string=()=>crypto.randomUUID()):Outcome{
 if(step.merge){
  if(direction==='undo')return{workspace:undoMerge(input,step.merge,at),applied:1,skipped:[]};
  const again=mergeTasks(input,step.merge.from,step.merge.to,at);step.merge=again.undo;
  return{workspace:again.workspace,applied:1,skipped:[]};
 }
 if(step.deleted){
  if(direction==='undo'){const u=undelete(input,step.deleted),applied=u.count||Number(!same(u.workspace,input));return{workspace:applied?u.workspace:null,applied,skipped:[],notes:u.notes,tasks:u.tasks};}
  const again=deleteAgain(input,step.deleted);if(!again)return{workspace:null,applied:0,skipped:step.deleted.roots.flatMap(id=>input.tasks.find(t=>t.id===id)?.title??[])};
  step.deleted=again.deleted;return{workspace:again.workspace,applied:1,skipped:[]};
 }
 if(step.kept){const r=applyKept(input,step.kept,direction,at);return{...r,skipped:!r.applied&&direction==='redo'?input.tasks.filter(t=>t.id===step.target).map(t=>t.title):[]};}
 const back=direction==='undo',w=structuredClone(input),skipped=new Set<string>(),states:{task:Task;before:Task['state'];after:Task['state']}[]=[];
 let applied=0;
 const has=(x:string)=>w.tasks.some(t=>t.id===x);
 for(const c of step.checks??[]){
  const now=w.messageChecks?.find(r=>checkKey(r)===checkKey(c))?.task??null,from=back?c.after:c.before,to=back?c.before:c.after;
  if(now===to)continue;
  if(now!==from){skipped.add(c.text);continue;}
  writeCheck(w,c.message,c,{task:to},at);applied++;
 }
 // Undo takes added tasks away last first, so a repeat's next occurrence goes after the steps under it. That the outline shows one open is no
 // use of it.
 const added=step.tasks.filter(c=>c.added);
 // Many at once (a move from another app) go together while none has changed and nothing else names one: one look through
 // the workspace, not one for each.
 if(back&&added.length>1){
  const mine=new Map(added.map(c=>[c.id,c.added!])),rest={...w,tasks:w.tasks.filter(t=>!mine.has(t.id))};
  if(w.tasks.length-rest.tasks.length===mine.size&&w.tasks.every(t=>!mine.has(t.id)||same(withoutEditTimes(t),withoutEditTimes(mine.get(t.id)!)))&&!(JSON.stringify(rest).match(/"(?:[^"\\]|\\.)*"/g)??[]).some(s=>mine.has(JSON.parse(s) as string))){w.tasks=rest.tasks;applied+=mine.size;}
 }
 if(back)for(const c of step.tasks){
  const t=c.place&&!c.added&&added.some(a=>a.id===c.place![1].parent)?w.tasks.find(t=>t.id===c.id&&t.parent===c.place![1].parent):undefined;if(!t||!has(c.place![0].parent??''))continue;
  const{parent,after}=c.place![0];w.tasks.splice(w.tasks.indexOf(t),1);t.parent=parent;
  const at=w.tasks.findIndex(x=>x.id===after&&x.parent===parent),first=w.tasks.findIndex(x=>x.parent===parent);w.tasks.splice(at>=0?at+1:first>=0?first:w.tasks.length,0,t);applied++;
 }
 for(const c of back?added.reverse():added){
  const current=w.tasks.find(t=>t.id===c.id);
  if(back){
   if(!current)continue;
   const rest={...w,tasks:w.tasks.filter(t=>t.id!==c.id)};
   if(!same(withoutEditTimes(current),withoutEditTimes(c.added!))||JSON.stringify({...rest,folds:undefined}).includes(JSON.stringify(c.id))){skipped.add(current.title);continue;}
   w.tasks=rest.tasks;applied++;
  }else{
   const place=c.place![1];
   if(current)continue;
   if(place.parent!==null&&!has(place.parent)){skipped.add(c.title);continue;}
   const i=place.after&&w.tasks.findIndex(t=>t.id===place.after&&t.parent===place.parent);
   const first=w.tasks.findIndex(t=>t.parent===place.parent);
   w.tasks.splice(typeof i==='number'&&i>=0?i+1:first>=0?first:w.tasks.length,0,structuredClone(c.added!));applied++;
  }
 }
 for(const c of step.tasks.filter(c=>!c.added)){
  const t=w.tasks.find(t=>t.id===c.id);if(!t){skipped.add(c.title);continue;}
  const keys=Object.keys(c.fields),groups=[...TOGETHER.map(g=>g.filter(k=>keys.includes(k))).filter(g=>g.length),...keys.filter(k=>!TOGETHER.some(g=>g.includes(k))).map(k=>[k])];
  for(const group of groups){
   // Archiving and restoring a branch are in its history, which only grows; one with open work or a running timer is not archived again.
   if(group[0]==='archivedAt'){
    const [was,made]=c.fields.archivedAt as [number|undefined,number|undefined],now=back?made:was,to=back?was:made;
    if(t.archivedAt!==now||to!==undefined&&branchBusy(w,t.id)){skipped.add(t.title);continue;}
    const op={taskId:t.id,at,author:'local',model:null} as const;
    if(to===undefined)delete t.archivedAt;else t.archivedAt=at;
    if(to!==undefined)c.fields.archivedAt=back?[at,made]:[was,at];
    (w.archiveOperations??=[]).push({...op,id:id(),kind:to===undefined?'restore':'archive',before:to===undefined?now!:null,after:to===undefined?null:at});applied++;continue;
   }
   if(group[0]==='dependencies'){
    const [was,made]=c.fields.dependencies as [string[],string[]],from=back?made:was,to=back?was:made,out=from.filter(x=>!to.includes(x)),into=to.filter(x=>!from.includes(x)&&!t.dependencies.includes(x)&&w.tasks.some(o=>o.id===x));
    if(!out.some(x=>t.dependencies.includes(x))&&!into.length)continue;
    const had=t.dependencies;t.dependencies=had.filter(x=>!out.includes(x));
    for(const x of into)if(prerequisiteProblem(w,t.id,x))skipped.add(t.title);else t.dependencies.splice(to.indexOf(x),0,x);
    if(!same(had,t.dependencies))applied++;continue;
   }
   const from=(k:string)=>c.fields[k][back?1:0],to=(k:string)=>c.fields[k][back?0:1];
   if(group.every(k=>same(own(k,value(t,k)),own(k,to(k)))))continue;
   // Notes changed since, as in another tab, keep that: only this step's own lines go or come back. Where a line of them was
   // changed again, nothing of them does.
   if(group[0]==='context'){
    const now=own('context',value(t,'context')),was=own('context',from('context')),then=own('context',to('context'));
    if(typeof now==='string'&&typeof was==='string'&&typeof then==='string'&&now!==was){
     const joined=joinText(was,now,then);if(joined.both||joined.text===now){skipped.add(t.title);continue;}
     put(t,'context',withKept('context',joined.text,value(t,'context')));applied++;continue;
    }
   }
   if(group[0]==='handed'){put(t,'handed',to('handed'));applied++;continue;}
   if(!group.every(k=>same(own(k,value(t,k)),own(k,from(k)))||same(own(k,value(t,k)),own(k,to(k))))){skipped.add(t.title);continue;}
   if(group[0]==='repeat'&&to('repeat')&&repeatClash({...w,tasks:w.tasks.filter(x=>x!==t)},{...t,repeat:to('repeat') as Task['repeat']})){skipped.add(t.title);continue;}
   // Completing stops a running timer and records its time; going back to done never leaves one running on the task.
   if(group.includes('state')&&(to('state')==='done'||to('state')==='dropped')&&w.timer?.taskId===t.id){skipped.add(t.title);continue;}
   if(group.includes('state'))states.push({task:t,before:value(t,'state') as Task['state'],after:to('state') as Task['state']});
   for(const k of group)put(t,k,withKept(k,to(k),value(t,k)));applied++;
  }
 }
 // Every place is checked against the outline as it is before any of this step's moves, then they are made in order.
 const now=places(w),moves=step.tasks.filter(c=>c.place&&!c.added).flatMap(c=>{
  const from=c.place![back?1:0],to=c.place![back?0:1],here=now.get(c.id);if(!here)return [];
  if(here.parent===to.parent&&here.after===to.after)return [];
  if(here.parent!==from.parent||here.after!==from.after){skipped.add(w.tasks.find(t=>t.id===c.id)!.title);return [];}
  return [{c,to}];
 }).sort((a,b)=>a.to.index-b.to.index);
 let current=w;
 for(const {c,to}of moves){
  const title=current.tasks.find(t=>t.id===c.id)!.title,siblings=current.tasks.filter(t=>t.parent===to.parent&&t.id!==c.id);
  if(to.parent!==null&&!current.tasks.some(t=>t.id===to.parent)||to.after!==null&&!siblings.some(t=>t.id===to.after)){skipped.add(title);continue;}
  const destination:OutlineDestination=to.after!==null?{kind:'after',sibling:to.after}:siblings.length?{kind:'before',sibling:siblings[0].id}:{kind:'parent',parent:to.parent};
  try{const next=applyOutlineMove(current,previewOutlineMove(current,c.id),destination);if(next)current=next;applied++;}catch{skipped.add(title);}
 }
 if(!applied)return{workspace:null,applied,skipped:[...skipped]};
 const byId=new Map(current.tasks.map(t=>[t.id,t]));
 history(current,states.map(s=>({...s,task:byId.get(s.task.id)!})),step.target,at,id);
 return{workspace:validate(current),applied,skipped:[...skipped]};
}

const bytes=(s:Step):number=>JSON.stringify(s).length*2;
export class History{
 private undone:Step[]=[];private redone:Step[]=[];private size=0;
 constructor(private cap=64*1024*1024){}
 clear():void{this.undone=[];this.redone=[];this.size=0;}
 // True when this step made the oldest ones go.
 record(step:Step):boolean{
  const top=this.undone.at(-1);
  if(mergeable(top,step)){this.undone.pop();this.size-=bytes(top);const merged=mergeStep(top,step);if(merged)this.push(this.undone,merged);}
  else this.push(this.undone,step);
  for(const s of this.redone.splice(0))this.size-=bytes(s);
  let dropped=false;while(this.size>this.cap&&this.undone.length>1){this.size-=bytes(this.undone.shift()!);dropped=true;}
  return dropped;
 }
 next(direction:'undo'|'redo',only?:Step):Step|undefined{const from=direction==='undo'?this.undone:this.redone;return only&&from.includes(only)?only:from.at(-1);}
 // The workspace changed, here or by a sync: a deleted task that is here again without Undo is noted (task-undelete.ts).
 saw(w:Workspace):void{const steps=this.undone.flatMap(s=>s.deleted??[]);if(!steps.length)return;const ids=new Set(w.tasks.map(t=>t.id));for(const d of steps)seenAgain(d,ids);}
 // A step tried goes to the other stack if any of it applied, else it leaves the history.
 settle(step:Step,direction:'undo'|'redo',applied:boolean):void{
  const from=direction==='undo'?this.undone:this.redone,i=from.indexOf(step);if(i<0)return;
  from.splice(i,1);this.size-=bytes(step);if(applied)this.push(direction==='undo'?this.redone:this.undone,step);
 }
 private push(stack:Step[],step:Step):void{stack.push(step);this.size+=bytes(step);}
}

// The newest step one way. One that throws when tried (it no longer validates, the workspace was replaced) leaves the
// history like a blocked one, so it never stands in front of the older steps. `only`: the step a notice was about, taken
// even with newer ones above it, which stay; once it has gone, the newest.
export async function takeStep(history:History,direction:'undo'|'redo',apply:(step:Step)=>Promise<Outcome>,only?:Step):Promise<{step:Step;outcome?:Outcome;error?:unknown}|null>{
 const step=history.next(direction,only);if(!step)return null;
 if(step.blocked){history.settle(step,direction,false);return{step};}
 try{const outcome=await apply(step);history.settle(step,direction,outcome.applied>0);return{step,outcome};}
 catch(error){history.settle(step,direction,false);return{step,error};}
}
