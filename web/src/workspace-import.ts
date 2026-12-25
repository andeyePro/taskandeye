import{legacyPriority}from'./decimal-priority';
import{repeatClash,withAdditions}from'./merge';
import{type Entry,type Task,type Workspace,countedByTask,upgradeWorkspace,validate}from'./model';
import{currentText}from'./personal-schema';
import{prerequisiteProblem}from'./prerequisites';
import{equalRecord as same}from'./storage';

type ImportCounts={tasks:number;messages:number;timed:number;left:number};
// A task both hold that the backup has otherwise: each field that differs, 'messages' (how many read otherwise) and 'time'
// (the total, in milliseconds) among them.
export type Differing={id:string;title:string;fields:{field:string;here:unknown;backup:unknown}[]};
// missed: what the backup holds that could not be added, a sentence each, with the reason.
export type ImportMerge={workspace:Workspace;counts:ImportCounts;different:Differing[];missed:string[]};

const tracked=(w:Workspace):(taskId:string)=>number=>{const counted=countedByTask(w);return id=>(counted.get(id)??[]).reduce((n,e)=>n+e.end-e.start,0);};
const overlaps=(a:Entry,b:Entry)=>a.taskId===b.taskId&&a.start<b.end&&b.start<a.end;
function grouped<T>(rows:readonly T[],by:(row:T)=>string|null):Map<string|null,T[]>{const groups=new Map<string|null,T[]>();for(const row of rows){const k=by(row),g=groups.get(k);if(g)g.push(row);else groups.set(k,[row]);}return groups;}
const count=(n:number,one:string)=>`${n.toLocaleString()} ${n===1?one:one+'s'}`;

// The tasks in the order a person left them, those that came back beside the neighbours they had in the backup: after the
// nearest one before it in its list, or before the nearest one after it where it was first.
function inPlace(tasks:readonly Task[],backup:readonly Task[],back:ReadonlySet<string>):Task[]{
 const now=new Map(tasks.map(t=>[t.id,t])),before=new Map<string,Task[]>(),after=new Map<string,Task[]>(),placed=new Set<string>();
 for(const siblings of grouped(backup.filter(t=>now.get(t.id)?.parent===t.parent),t=>t.parent).values()){
  let beside:Task[]=[],anchored=false;
  for(const {id} of siblings){
   if(back.has(id)){beside.push(now.get(id)!);if(anchored)placed.add(id);continue;}
   if(!anchored){before.set(id,beside);for(const t of beside)placed.add(t.id);anchored=true;}
   after.set(id,beside=[]);
  }
 }
 return[...tasks.filter(t=>!back.has(t.id)).flatMap(t=>[...before.get(t.id)??[],t,...after.get(t.id)??[]]),...backup.filter(t=>back.has(t.id)&&!placed.has(t.id)).map(t=>now.get(t.id)!)];
}
// Time the deletion of a task moved up goes home with it, with its timer's record; runs one device handed to another stay
// together, and one still running stays where it runs.
function timeHome(w:Workspace,home:ReadonlyMap<string,string>):void{
 const runs=new Map<string,string>(),ids=new Map(home);
 for(const e of w.entries)if(ids.has(e.id)&&e.timerRun)runs.set(e.timerRun.id,ids.get(e.id)!);
 for(let grew=true;grew;){grew=false;for(const h of w.timerHandoffs??[])for(const [a,b] of [[h.fromRunId,h.toRunId],[h.toRunId,h.fromRunId]])if(runs.has(a)&&!runs.has(b)){runs.set(b,runs.get(a)!);grew=true;}}
 const live=w.timer?.run&&runs.has(w.timer.run.id);
 for(const e of w.entries){const to=e.timerRun?live?undefined:runs.get(e.timerRun.id):ids.get(e.id);if(to!==undefined)e.taskId=to;}
 if(live)return;
 for(const t of w.timerTerminals??[])t.taskId=runs.get(t.id)??t.taskId;
 for(const h of w.timerHandoffs??[])h.taskId=runs.get(h.fromRunId)??h.taskId;
}
const none=(v:unknown)=>v===undefined||v===null||v===''||v===0||Array.isArray(v)&&!v.length;
const reads=(m:NonNullable<Workspace['messages']>[number])=>m.withdrawnAt===undefined?currentText(m):null;
function differing(now:Workspace,from:Workspace,shared:ReadonlySet<string>):Differing[]{
 const here=new Map(now.tasks.map(t=>[t.id,t])),mine=new Map((now.messages??[]).map(m=>[m.id,m])),entries=new Map(now.entries.map(e=>[e.id,e])),byTask=grouped(now.entries,e=>e.taskId);
 const messages=new Map<string,number>(),time=new Set<string>(),ours=tracked(now),theirs=tracked(from);
 for(const m of from.messages??[]){const x=mine.get(m.id);if(x&&shared.has(m.taskId)&&reads(x)!==reads(m))messages.set(m.taskId,(messages.get(m.taskId)??0)+1);}
 for(const e of from.entries){const x=entries.get(e.id);if(shared.has(e.taskId)&&(x?x.start!==e.start||x.end!==e.end:!byTask.get(e.taskId)?.some(y=>overlaps(y,e))))time.add(e.taskId);}
 return from.tasks.flatMap(b=>{
  const a=here.get(b.id);if(!a||!shared.has(b.id))return[];
  const fields:Differing['fields']=[];
  for(const field of new Set([...Object.keys(a),...Object.keys(b)]) as Set<keyof Task>){
   // A completion's instant goes with the state, and when a field was last edited is no difference of its own (edit-times.ts), nor is which conversations are joined, nor what was merged into it.
   if(field==='completedAt'||field==='edited'||field==='handed'||field==='joinedThreads'||field==='mergedFrom')continue;
   // A need for a task that is in neither list is no longer one.
   const [x,y]=field==='dependencies'?[[...a.dependencies].sort(),b.dependencies.filter(id=>here.has(id)).sort()]:[a[field],b[field]];
   if(!(none(x)&&none(y))&&!same(x,y))fields.push({field,here:x,backup:y});
  }
  if(messages.has(b.id))fields.push({field:'messages',here:null,backup:messages.get(b.id)});
  if(time.has(b.id)&&ours(b.id)!==theirs(b.id))fields.push({field:'time',here:ours(b.id),backup:theirs(b.id)});
  return fields.length?[{id:b.id,title:a.title,fields}]:[];
 });
}

// Null when no valid workspace holds this one and the backup's additions together; nothing is then changed.
// Into a workspace with no tasks the backup's name comes too.
export function mergeImport(here:Workspace,backup:Workspace):ImportMerge|null{
 const from=upgradeWorkspace(backup),into=here.tasks.length?here:{...here,name:from.name},mine=new Set(into.tasks.map(t=>t.id)),had=new Set(into.entries.map(e=>e.id));
 // Priorities and completion instants as addCopies brings another workspace's tasks into this one.
 const native=from.priorityPolicy==='native-numeric-v1';
 for(const t of from.tasks){
  t.priority=into.priorityPolicy==='decimal-v1'?typeof t.priority==='string'?t.priority:legacyPriority(t.priority,native)
   :typeof t.priority==='string'||!into.priorityPolicy&&(t.priority<1||t.priority>3)?2:t.priority;
  if(!into.dependencyPolicy)delete t.completedAt;
 }
 // Entries here that the backup has on a task this workspace lost and gets back: they go back to it, so they count for nothing here.
 const all=structuredClone(from),byId=new Map(from.tasks.map(t=>[t.id,t])),clashes=(t:Task|undefined):boolean=>!!t&&!mine.has(t.id)&&(!!t.repeat&&repeatClash(into,t)||t.parent!==null&&clashes(byId.get(t.parent)));
 const home=new Map(from.entries.filter(e=>had.has(e.id)&&!mine.has(e.taskId)&&!clashes(byId.get(e.taskId))).map(e=>[e.id,e.taskId])),staying=into.entries.filter(e=>!home.has(e.id));
 const theirs=tracked(from),ours=tracked({...into,entries:staying}),more=new Set([...mine].filter(id=>theirs(id)>ours(id))),stayingByTask=grouped(staying,e=>e.taskId);
 from.entries=from.entries.filter(e=>!mine.has(e.taskId)||had.has(e.id)||more.has(e.taskId)&&!stayingByTask.get(e.taskId)?.some(x=>overlaps(x,e)));
 // A task both hold keeps this workspace's history; the devices and places named here keep their names here.
 const touches=(op:{taskId:string;changes?:{taskId:string}[]})=>[op.taskId,...(op.changes??[]).map(c=>c.taskId)].some(id=>mine.has(id));
 if(from.taskOperations)from.taskOperations=from.taskOperations.filter(op=>!touches(op));
 if(from.archiveOperations)from.archiveOperations=from.archiveOperations.filter(op=>!touches(op));
 if(from.unlinkedDevices)from.unlinkedDevices=from.unlinkedDevices.filter(d=>!into.unlinkedDevices?.some(x=>x.id===d.id));
 if(from.deviceKinds)from.deviceKinds=from.deviceKinds.filter(d=>!into.deviceKinds?.some(x=>x.kind===d.kind));
 if(from.places)from.places=from.places.filter(p=>!into.places?.some(x=>x.id===p.id));
 let workspace=withAdditions(into,undefined,into,from,true);
 if(!workspace)return null;
 const back=new Set(workspace.tasks.filter(t=>!mine.has(t.id)).map(t=>t.id)),missed:string[]=[],title=(id:string)=>byId.get(id)!.title;
 if(back.size){
  const w=structuredClone(workspace);
  w.tasks=inPlace(w.tasks,from.tasks,back);
  const now=new Map(w.tasks.map(t=>[t.id,t]));
  for(const t of from.tasks)if(mine.has(t.id))for(const id of t.dependencies)if(back.has(id)){
   if(prerequisiteProblem(w,t.id,id))missed.push(`“${now.get(t.id)!.title}” does not wait for “${title(id)}” again: that would now go round in a circle.`);
   else now.get(t.id)!.dependencies.push(id);
  }
  timeHome(w,new Map([...home].filter(([,task])=>back.has(task))));
  // Set beside each other already by the merge, so only a rule this does not know could refuse them: then as the merge left them.
  try{workspace=validate(w);}catch{missed.push('The tasks are back, but not in their old place, nor what waited for them or their time.');}
 }
 const ids=new Set([...workspace.tasks,...workspace.messages??[]].map(x=>x.id)),held=new Map(workspace.entries.map(e=>[e.id,e.taskId])),lost=from.tasks.filter(t=>!ids.has(t.id));
 for(const t of lost)missed.push(t.repeat&&repeatClash(into,t)?`“${t.title}” can’t be added: that repeat already has its task here.`:`“${t.title}” can’t be added${lost.some(x=>x.id===t.parent)?`: it is a step of “${title(t.parent!)}”`:''}.`);
 const said=(from.messages??[]).filter(m=>!ids.has(m.id)).length,left=lost.length+said;
 if(said)missed.push(`${count(said,'message')} can’t be added.`);
 for(const id of back)if(all.entries.some(e=>e.taskId===id&&held.get(e.id)!==id))missed.push(`Some of the time on “${title(id)}” can’t be added to it.`);
 const drafts=(from.drafts??[]).filter(d=>back.has(d.taskId)&&!workspace.drafts?.some(x=>x.taskId===d.taskId)).length;
 if(drafts)missed.push(`${count(drafts,'unsent message')} can’t be added.`);
 const after=tracked(workspace);
 return{workspace,counts:{tasks:back.size,messages:(workspace.messages?.length??0)-(into.messages?.length??0),timed:[...mine].filter(id=>after(id)>ours(id)).length,left},different:differing(workspace,all,mine),missed};
}

// What Delete on all devices leaves: this workspace's id, name and settings, its devices, places and agent connections
// (less a permission on one task), and no tasks, time, messages or history. Saved as an ordinary edit, it syncs to every
// device as any other change does, so each of them empties too.
export function emptied(w:Workspace):Workspace{
 const kept:Workspace={format:w.format,version:w.version,id:w.id,name:w.name,tasks:[],entries:[],timer:null},copy=kept as Record<string,unknown>;
 for(const f of['requiredFeatures','priorityPolicy','dependencyPolicy','personal','participants','deviceNames','unlinkedDevices','deviceKinds','places','energy','timeDevices','strategyShared','denySchedule','commandPrefs','looks','diary']as const)if(w[f]!==undefined)copy[f]=structuredClone(w[f]);
 if(w.agentAuthority)kept.agentAuthority={...structuredClone(w.agentAuthority),grants:w.agentAuthority.grants.filter(g=>g.root===null)};
 return validate(kept);
}
