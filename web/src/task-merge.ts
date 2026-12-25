import{agentOf,assignTask,personaName,taskAssignee}from'./agent-exchange';
import{DIARY_KIND,diaryTask}from'./diary';
import{effectiveAgentProject}from'./agent-project';
import{outlineRelated}from'./blockers';
import{branchIds,type Focus}from'./focus';
import{laterMerged,merges,type MergedTask}from'./merged-into';
import{checkKey,type MessageCheck}from'./message-checks';
import{MAX_MESSAGE_IMAGES}from'./message-images';
import{moveMessages}from'./message-moves';
import{declareFeatures,validate,workspaceFeatures,type Task,type Workspace}from'./model';
import{outlineMoveParents}from'./outline-moves';
import{deviceTag}from'./platform';
import{prerequisiteProblem}from'./prerequisites';
import{seededId}from'./repeats';
import{equalRecord as same}from'./storage';
import{laterJoins,type JoinedThreads}from'./thread-join';

type Row=Record<string,unknown>;
const find=(w:Workspace,id:string):Task|undefined=>w.tasks.find(t=>t.id===id);
const when=(at:number):string=>new Date(at).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
const key=(t:Task):string=>seededId(JSON.stringify([t.title,t.context,t.action,t.due,t.hardDeadline,t.softTarget,t.nextReviewAt,t.holdUntil,t.promisedTo,t.assignedActorId,t.tags,t.agentProject,t.estimate]));

// The tasks this one may go into: the open ones, less itself and everything under it.
export function mergeTargets(w:Workspace,from:string):Task[]{
 const outside=outlineMoveParents(w,from);
 return w.tasks.filter(t=>outside.has(t.id)&&(t.state==='open'||t.state==='blocked')&&t.archivedAt===undefined);
}

// again: it was merged before, so notes already there are not written twice.
function fields(w:Workspace,s:Task,t:Task,at:number,again:boolean):void{
 const lines:string[]=[],said=(label:string,value:string)=>{lines.push(`${label}: ${value}`);};
 if(!t.action.trim())t.action=s.action;else if(s.action.trim()&&s.action!==t.action)said('Next step',s.action);
 if(t.due===null&&t.hardDeadline===undefined&&!t.repeat){t.due=s.due;if(s.hardDeadline!==undefined)t.hardDeadline=s.hardDeadline;}
 else{const due=s.hardDeadline??s.due;if(due!==null&&due!==(t.hardDeadline??t.due))said('Deadline',when(due));}
 for(const[k,label]of[['softTarget','Target'],['nextReviewAt','Review on']]as const){const v=s[k];if(v===undefined)continue;if(t[k]===undefined)t[k]=v;else if(t[k]!==v)said(label,when(v));}
 if(s.holdUntil>at&&s.holdUntil!==t.holdUntil)said('Start',when(s.holdUntil));
 if(s.estimate!==15&&s.estimate!==t.estimate)said('Estimate',`${s.estimate} min`);
 if(s.promisedTo){if(!t.promisedTo)t.promisedTo=s.promisedTo;else if(t.promisedTo!==s.promisedTo)said('Promised to',s.promisedTo);}
 const theirs=taskAssignee(s),owner=(id:string|null)=>id===null||id===w.personal?.humanId;
 if(owner(taskAssignee(t))){if(!owner(theirs)){assignTask(t,theirs);if(s.handed)t.handed={...s.handed};}}
 else if(!owner(theirs)&&theirs!==taskAssignee(t)){const agent=agentOf(theirs);said('Assigned to',agent?personaName(agent):theirs!);}
 const tied=(t.tags??[]).some(tag=>deviceTag(tag)!==null),tags=(s.tags??[]).filter(tag=>agentOf(tag)===null&&!t.tags?.includes(tag)&&!(tied&&deviceTag(tag)!==null));
 if(tags.length)t.tags=[...t.tags??[],...tags];
 if(s.agentProject!==undefined){const has=effectiveAgentProject(w,t.id);if(!has)t.agentProject=s.agentProject;else if(has.name!==s.agentProject)said('Agent project',s.agentProject);}
 if(s.email){if(!t.email)t.email=s.email;else said('Email',`${s.email.fromName??s.email.from}, “${s.email.subject}”`);}
 const closed=s.state==='done'?'Completed':s.state==='dropped'?'Abandoned':'',closing=w.taskOperations?.filter(op=>op.changes.some(c=>c.taskId===s.id)).at(-1)?.at;
 if(closed&&closing!==undefined)said(closed,when(closing));else if(closed)lines.push(closed);
 const notes=s.context.trim()&&!(again&&t.context.includes(s.context.trim()))?[s.context.trim()]:[];
 t.context=[...t.context.trim()?[t.context]:[],[`From “${s.title}”`,...notes,...lines].join('\n')].join('\n\n');
}
const swap=(list:readonly string[],from:string,to:string):string[]=>[...new Set(list.map(id=>id===from?to:id))];
function focused(f:Focus,from:string,to:string):Focus{
 const[taskId,...also]=swap([f.taskId,...f.also??[]],from,to),out:Focus={...f,taskId:taskId!};
 if(also.length)out.also=also;else delete out.also;
 for(const k of['queue','breakIn']as const)if(out[k])out[k]=swap(out[k]!,from,to);
 return out;
}
// The conversations come with which of them are one thread (thread-join.ts). Of a pair the other task has a record of too, as when
// they have been moved there and back, what the task they are on said stands.
function takenJoins(there:JoinedThreads={},mine:JoinedThreads):JoinedThreads{
 const out={...there};
 for(const[pair,j]of Object.entries(mine)){const was=out[pair];if(!was||was.at<j.at)out[pair]=j;else if(was.on!==j.on)out[pair]={on:j.on,at:was.at+1};}
 return out;
}
// Everything `from` holds goes to `to`, in place. Throws where it cannot.
function absorb(w:Workspace,from:string,to:string,at:number):void{
 const s=find(w,from)!,t=find(w,to)!,known=t.mergedFrom?.find(m=>m.id===from);
 if(s.agentAsk)throw new Error('This is an agent’s question. Answer it first.');
 if(s.repeat)throw new Error('This task repeats. Stop the repeat first.');
 if(s.kind===DIARY_KIND&&diaryTask(w)===s)throw new Error('Your diary is kept in this task, so it can’t be merged into another.');
 // Moved under it on another device meanwhile: it takes its place.
 if(branchIds(w.tasks,from).has(to))t.parent=s.parent;
 // The other task's mark says all before it was read: it goes back to where the reading of this one's messages stopped.
 const mine=(w.messages??[]).filter(m=>m.taskId===from),newest=Math.max(-Infinity,...mine.map(m=>m.createdAt)),others=(w.messages??[]).some(m=>m.taskId===to);
 for(const mark of(w.readMarks??[]).filter(m=>m.taskId===from)){
  const there=w.readMarks!.find(m=>m.who===mark.who&&m.taskId===to);
  if(there){if(mark.at<newest&&mark.at<there.at)w.readMarks=w.readMarks!.map(m=>m===there?{...m,at:mark.at}:m);}
  else if(!others)w.readMarks=[...w.readMarks!,{...mark,taskId:to}];
 }
 if(mine.length)moveMessages(w,mine.map(m=>m.id),to,'local',Math.max(at,...mine.map(m=>(m.movedFrom?.at??-1)+1)));
 const draft=w.drafts?.find(d=>d.taskId===from),there=w.drafts?.find(d=>d.taskId===to);
 if(draft&&there){
  const images=[...there.images??[],...(draft.images??[]).filter(i=>!there.images?.some(x=>x.sha256===i.sha256))];
  if(images.length>MAX_MESSAGE_IMAGES)throw new Error('Both tasks have an unsent message with pictures. Send one first.');
  // One of them typed on from the other, on two devices: the longer.
  there.text=draft.text.startsWith(there.text)?draft.text:there.text.startsWith(draft.text)?there.text:`${there.text}\n\n${draft.text}`;if(images.length)there.images=images;if(draft.to)there.to=draft.to;
  w.drafts=w.drafts!.filter(d=>d!==draft);
 }else if(draft)draft.taskId=to;
 for(const r of[...w.entries,...w.timerTerminals??[],...w.timerHandoffs??[],...w.statusAsks??[],...w.timer?[w.timer]:[]])if(r.taskId===from)r.taskId=to;
 const again=!!known&&!known.undone;if(!again||known.key!==key(s))fields(w,s,t,at,again);
 if(s.joinedThreads)t.joinedThreads=again?laterJoins(t.joinedThreads,s.joinedThreads):takenJoins(t.joinedThreads,s.joinedThreads);
 const steps=branchIds(w.tasks,from),needs=s.dependencies,waiting=w.tasks.filter(x=>x.id!==from&&x.dependencies.includes(from));steps.delete(from);
 for(const x of w.tasks)if(x.parent===from)x.parent=to;
 w.tasks=w.tasks.filter(x=>x!==s);
 for(const x of waiting)x.dependencies=x.dependencies.filter(id=>id!==from);
 // A task never waits for its own steps, nor for one it sits under, nor two for each other: such a need, made by the merge, goes.
 for(const x of w.tasks)x.dependencies=x.dependencies.filter(id=>steps.has(x.id)===steps.has(id)||!outlineRelated(w,x.id,id));
 const need=(x:Task,id:string)=>{if(x.id!==id&&!x.dependencies.includes(id)&&!prerequisiteProblem(w,x.id,id))x.dependencies.push(id);};
 for(const x of waiting)need(x,to);
 for(const id of needs)need(t,id);
 if(w.focus)w.focus=focused(w.focus,from,to);
 if(w.messageChecks)w.messageChecks=w.messageChecks.map(r=>r.task===from?{...r,task:to,at:r.at+1}:r);
 for(const k of['folds','readMarks','parentReviews','archiveOperations']as const)if(w[k])(w as Row)[k]=(w[k] as {taskId:string}[]).filter(r=>r.taskId!==from);
 if(w.parentReviewQueue)w.parentReviewQueue=w.parentReviewQueue.filter(id=>id!==from);
 if(w.agentAuthority)w.agentAuthority={...w.agentAuthority,grants:w.agentAuthority.grants.filter(g=>g.root!==from)};
 if(w.taskOperations)w.taskOperations=w.taskOperations.flatMap(op=>{const changes=op.changes.filter(c=>c.taskId!==from);return changes.length===op.changes.length&&op.taskId!==from?[op]:changes.length?[{...op,taskId:op.taskId===from?changes[0]!.taskId:op.taskId,changes}]:[];});
 const record:MergedTask={id:from,title:s.title,at:Math.max(at,(known?.at??-1)+(known?.undone?1:0)),key:key(s)};
 t.mergedFrom=laterMerged([...(t.mergedFrom??[]).filter(m=>m.id!==from),record],(s.mergedFrom??[]).filter(m=>m.id!==to&&m.id!==from)).filter(m=>m.id!==to);
}
const declare=(w:Workspace):void=>{if(workspaceFeatures(w).length)declareFeatures(w);};

export type Merged={workspace:Workspace;undo:MergeUndo;grants:number};
export function mergeTasks(input:Workspace,from:string,to:string,at:number):Merged{
 const s=find(input,from);
 if(!s||!find(input,to))throw new Error('This task is no longer here. Nothing was merged.');
 if(branchIds(input.tasks,from).has(to))throw new Error('A task can’t be merged into itself or one of its own steps.');
 const w=structuredClone(input);absorb(w,from,to,at);declare(w);
 let workspace:Workspace;
 try{workspace=validate(w);}catch{throw new Error('This task is linked to records Task&I has to keep, so it can’t be merged.');}
 return{workspace,undo:recordUndo(input,workspace,from,to),grants:(input.agentAuthority?.grants??[]).filter(g=>g.root===from).length};
}

// Work done on a merged task by a device that had not heard of the merge brings the task back when the two copies meet, as an
// edit beats a deletion (merge.ts), on a build that knows no merges too. Here it follows into the task it was merged into,
// the same way on every device. The input itself where there is nothing to do; a task that cannot follow stays, whole.
// base: the copy both devices last held. Where both merged one task, each into another, the later merge has what was in it; and
// where a build that knew no joined threads merged it, those it left behind are taken from there.
export function finishMerges(input:Workspace,base?:Workspace,check:(w:unknown)=>Workspace=validate):Workspace{
 let w=input;const refused=new Set<string>();
 const attempt=(id:string,change:(x:Workspace)=>void)=>{try{const next=structuredClone(w);change(next);declare(next);w=check(next);}catch{refused.add(id);}};
 const all=merges(w),twice=new Set(all.map(m=>m.record.id).filter((id,i,ids)=>ids.indexOf(id)!==i));
 if(base)for(const id of twice){
  const[last,...earlier]=all.filter(m=>m.record.id===id),into=last!.into,losers=new Set(earlier.map(m=>m.into)),of=(list:readonly{taskId:string}[]=[])=>list.filter(r=>r.taskId===id) as {id?:string;rootId?:string}[];
  const was=new Set([...base.tasks.filter(t=>t.parent===id),...of(base.entries),...of(base.timerTerminals),...of(base.timerHandoffs),...of(base.messages)].map(r=>r.id)),marks=new Set(of(base.threadsDone).map(d=>d.rootId));
  attempt(id,x=>{
   for(const t of x.tasks){if(was.has(t.id)&&losers.has(t.parent??'')&&t.id!==into)t.parent=into;if(losers.has(t.id))t.mergedFrom=t.mergedFrom!.map(m=>m.id===id?{...m,at:last!.record.at,undone:true}:m);}
   for(const r of[...x.entries,...x.timerTerminals??[],...x.timerHandoffs??[],...x.messages??[]])if(was.has(r.id)&&losers.has(r.taskId))r.taskId=into;
   for(const d of x.threadsDone??[])if(marks.has(d.rootId)&&losers.has(d.taskId))d.taskId=into;
   const winner=find(x,into)!,ours=(pair:string)=>pair.split('\n').every(root=>was.has(root)),late=Object.entries(Object.assign({},...x.tasks.filter(t=>losers.has(t.id)).map(t=>t.joinedThreads)) as JoinedThreads).filter(([pair])=>ours(pair));
   if(late.length)winner.joinedThreads=laterJoins(winner.joinedThreads,Object.fromEntries(late));
   if(x.timer?.run&&same(base.timer?.run,x.timer.run)&&base.timer!.taskId===id&&losers.has(x.timer.taskId))x.timer.taskId=into;
  });
 }
 for(;;){
  const next=merges(w).find(m=>!refused.has(m.record.id)&&m.record.id!==m.into&&find(w,m.record.id));
  if(!next)break;
  attempt(next.record.id,x=>absorb(x,next.record.id,next.into,next.record.at));
 }
 for(const{into,record}of merges(w)){
  const left=Object.entries(find(w,record.id)?{}:base?.tasks.find(t=>t.id===record.id)?.joinedThreads??{}).filter(([pair])=>!find(w,into)!.joinedThreads?.[pair]);
  if(left.length)attempt(record.id,x=>{const t=find(x,into)!;t.joinedThreads={...t.joinedThreads,...Object.fromEntries(left)};});
 }
 return w;
}
// A merged task brought back from a saved copy (bring-back.ts) is a task of its own again.
export function keepApart(w:Workspace,ids:ReadonlySet<string>):void{
 for(const t of w.tasks)if(t.mergedFrom?.some(m=>ids.has(m.id)&&!m.undone))t.mergedFrom=t.mergedFrom.map(m=>ids.has(m.id)&&!m.undone?{...m,at:m.at+1,undone:true}:m);
}
export function joinMerged(field:string,base:Row|undefined,l:Row,r:Row):{value:unknown}|undefined{
 const merged=(x:Row)=>!same(x.mergedFrom,base?.mergedFrom);
 if(!base||!merged(l)&&!merged(r))return undefined;
 if(field==='context'){
  const was=base.context as string,added=(x:Row)=>merged(x)&&(x.context as string).startsWith(was)?(x.context as string).slice(was.length).trim():null,a=added(l),b=added(r);
  if(a===null&&b===null)return undefined;
  const parts=a!==null&&b!==null?[was,...[...new Set([a,b])].sort()]:[(a===null?l:r).context as string,(a??b)!];
  return{value:parts.filter(x=>x.trim()).join('\n\n')};
 }
 if(field!=='tags'&&field!=='dependencies')return undefined;
 const[b,x,y]=[base,l,r].map(o=>(o[field]??[]) as string[]),list=[...b!.filter(v=>x!.includes(v)&&y!.includes(v)),...[...new Set([...x!,...y!])].filter(v=>!b!.includes(v)).sort()];
 return{value:list.length||field==='dependencies'?list:undefined};
}

const LISTS={tasks:r=>r.id,entries:r=>r.id,timerTerminals:r=>r.id,timerHandoffs:r=>r.id,messages:r=>r.id,threadsDone:r=>r.rootId,drafts:r=>r.id,taskOperations:r=>r.id,archiveOperations:r=>r.id,parentReviews:r=>r.taskId,folds:r=>r.taskId,readMarks:r=>`${r.who}\n${r.taskId}`,messageChecks:r=>checkKey(r as MessageCheck),statusAsks:r=>`${r.message}\n${r.agent}`} satisfies Record<string,(r:Row)=>unknown>;
type List=keyof typeof LISTS;
type Change={key:unknown;fields:Record<string,[unknown,unknown]>}|{key:unknown;gone:Row;after:unknown}|{key:unknown;added:Row};
// joins: which conversations of the other task were joined, before and after.
export type MergeUndo={from:string;to:string;section:string;joins:[JoinedThreads|undefined,JoinedThreads|undefined];lists:Partial<Record<List,Change[]>>;timer?:[Workspace['timer'],Workspace['timer']];focus?:[Focus|undefined,Focus|undefined];queue?:[string[]|undefined,string[]|undefined];grants:NonNullable<Workspace['agentAuthority']>['grants']};
const rows=(w:Workspace,list:List):Row[]=>(w[list]??[]) as Row[];
function recordUndo(before:Workspace,after:Workspace,from:string,to:string):MergeUndo{
 const undo:MergeUndo={from,to,section:'',joins:structuredClone([find(before,to)!.joinedThreads,find(after,to)!.joinedThreads]),lists:{},grants:(before.agentAuthority?.grants??[]).filter(g=>g.root===from)};
 for(const list of Object.keys(LISTS) as List[]){
  const id=LISTS[list] as (r:Row)=>unknown,was=new Map(rows(before,list).map(r=>[id(r),r])),now=new Map(rows(after,list).map(r=>[id(r),r])),changes:Change[]=[];
  let last:unknown=null;
  for(const[k,r]of was){
   const n=now.get(k);
   if(!n)changes.push({key:k,gone:r,after:last});
   else if(!same(r,n)){const fields:Record<string,[unknown,unknown]>={};for(const f of new Set([...Object.keys(r),...Object.keys(n)]))if(!same(r[f],n[f]))fields[f]=[r[f],n[f]];changes.push({key:k,fields});}
   last=k;
  }
  for(const[k,r]of now)if(!was.has(k))changes.push({key:k,added:r});
  if(changes.length)undo.lists[list]=structuredClone(changes);
 }
 const was=find(before,to)!.context,now=find(after,to)!.context;undo.section=now.slice(was.trim()?was.length:0).trim();
 if(!same(before.timer,after.timer))undo.timer=[before.timer,after.timer];
 if(!same(before.focus,after.focus))undo.focus=[before.focus,after.focus];
 if(!same(before.parentReviewQueue,after.parentReviewQueue))undo.queue=[before.parentReviewQueue,after.parentReviewQueue];
 return undo;
}
const put=(r:Row,f:string,v:unknown):void=>{if(v===undefined)delete r[f];else r[f]=structuredClone(v);};
// One Undo: the task is back where it was with all it had, and each value the merge changed goes back where it still holds what
// the merge left. What was done to the other task since stays there, but a reply to one of the messages goes back with it, as
// does the time of a timer that ran on.
export function undoMerge(input:Workspace,u:MergeUndo,at:number):Workspace{
 const w=structuredClone(input),{from,to}=u,target=find(w,to);
 if(!target)throw new Error('The task it was merged into is no longer here.');
 if(find(w,from))throw new Error('It is back already.');
 for(const[list,changes]of Object.entries(u.lists) as [List,Change[]][]){
  const id=LISTS[list] as (r:Row)=>unknown,now=[...rows(w,list)];
  for(const c of changes){
   const i=now.findIndex(r=>same(id(r),c.key)),r=now[i];
   if('gone'in c){if(!r)now.splice(c.after===null?0:(k=>k<0?now.length:k+1)(now.findIndex(x=>same(id(x),c.after))),0,structuredClone(c.gone));}
   else if(!r)continue;
   else if('added'in c){if(same(r,c.added))now.splice(i,1);}
   else for(const[f,[a,b]]of Object.entries(c.fields)){
    if(f==='edited'||f==='mergedFrom'||f==='joinedThreads')continue;
    // The later record stands when two devices meet (merge.ts), so this one is later too.
    if(list==='messageChecks'&&f==='at')r.at=Math.max(at,(r.at as number)+1);
    else if(same(r[f],b))put(r,f,a);
    else if(list==='tasks'&&(f==='tags'||f==='dependencies')){const x=(a??[]) as string[],y=(b??[]) as string[],back=[...((r[f]??[]) as string[]).filter(v=>x.includes(v)||!y.includes(v)),...x.filter(v=>!y.includes(v))];put(r,f,back.length||f==='dependencies'?[...new Set(back)]:undefined);}
    else if(list==='tasks'&&f==='context'&&c.key===to)for(const s of['\n\n'+u.section,u.section])if((r.context as string).includes(s)){r.context=(r.context as string).replace(s,()=>'').trimStart();break;}
   }
  }
  if(now.length||w[list]!==undefined)(w as Row)[list]=now;
 }
 const source=find(w,from)!,ids=new Set(w.tasks.map(t=>t.id));
 if(source.parent!==null&&!ids.has(source.parent))source.parent=null;
 for(const t of w.tasks)t.dependencies=t.dependencies.filter(id=>ids.has(id)&&id!==t.id);
 const change=u.lists.tasks!.find(c=>c.key===to) as {fields:Record<string,[unknown,unknown]>},[old,made]=change.fields.mergedFrom as [MergedTask[]|undefined,MergedTask[]];
 target.mergedFrom=laterMerged(target.mergedFrom,made.filter(m=>!old?.some(o=>same(o,m))).map(m=>({...m,at:Math.max(at,m.at+1),undone:true as const})));
 if(u.timer){
  const[was]=u.timer,run=was!.run;
  if(w.timer&&same(w.timer.run,run)&&w.timer.startedAt===was!.startedAt)w.timer.taskId=from;
  const runs=new Set(run?[run.id]:[]);
  for(const h of w.timerHandoffs??[])if(runs.has(h.fromRunId)){runs.add(h.toRunId);h.taskId=from;}
  for(const x of w.timerTerminals??[])if(runs.has(x.id))x.taskId=from;
  if(w.timer?.run&&runs.has(w.timer.run.id))w.timer.taskId=from;
  for(const e of w.entries)if(e.taskId===to&&(e.timerRun?runs.has(e.timerRun.id):!run&&e.start===was!.startedAt))e.taskId=from;
 }
 const home=new Map<string,string>();
 for(const m of w.messages??[]){if(m.taskId===to&&m.replyTo!==null&&home.get(m.replyTo)===from){m.taskId=from;if(m.movedFrom?.taskId===from)delete m.movedFrom;}home.set(m.id,m.taskId);}
 for(const d of w.threadsDone??[])d.taskId=home.get(d.rootId)??d.taskId;
 // Joined threads the merge brought go; what was joined or split since goes back with the conversations it is about.
 const[had,brought]=u.joins,joins={...target.joinedThreads};
 for(const[pair,j]of Object.entries(joins)){
  const since=!same(j,brought?.[pair]);
  if(since?!pair.split('\n').every(root=>home.get(root)===from):same(had?.[pair],j))continue;
  if(since)source.joinedThreads=laterJoins(source.joinedThreads,{[pair]:{...j}});
  if(had?.[pair])joins[pair]=had[pair];else delete joins[pair];
 }
 put(target as unknown as Row,'joinedThreads',had||Object.keys(joins).length?joins:undefined);
 for(const d of w.drafts??[])if(d.taskId===to&&d.replyTo!==null&&home.get(d.replyTo)===from){if(w.drafts!.some(x=>x.taskId===from)){d.replyTo=null;delete d.replyRevision;}else d.taskId=from;}
 if(u.focus&&same(w.focus,u.focus[1]))put(w as Row,'focus',u.focus[0]);
 if(u.queue&&same(w.parentReviewQueue,u.queue[1]))put(w as Row,'parentReviewQueue',u.queue[0]);
 if(w.agentAuthority&&u.grants.length)w.agentAuthority={...w.agentAuthority,grants:[...w.agentAuthority.grants,...u.grants.filter(g=>!w.agentAuthority!.grants.some(x=>x.id===g.id))]};
 declare(w);return validate(w);
}
