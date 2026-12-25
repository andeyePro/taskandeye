import type{Message,Task,Workspace}from'./model';
import{declareFeatures,newTask,timestamp}from'./model';
import{messageDeleted}from'./conversation';
import{currentText}from'./personal-schema';
import{seededId}from'./repeats';
import{searchFold}from'./search-occurrences';
import{ownTags}from'./task-colours';
const DIARY='diary';
export type DiaryChoice={readable:boolean;at:number};
export const isDiary=(m:Pick<Message,'to'>):boolean=>m.to===DIARY;
export function validateDiary(w:Pick<Workspace,'diary'>):void{
 const d:unknown=w.diary;if(d===undefined)return;
 if(!d||typeof d!=='object'||Object.keys(d).sort().join()!=='at,readable'||typeof (d as DiaryChoice).readable!=='boolean'||!timestamp((d as DiaryChoice).at))throw new Error('Invalid diary choice. Nothing has been replaced.');
}
export const needsDiary=(w:Pick<Workspace,'messages'|'drafts'|'diary'>):boolean=>w.diary!==undefined||!!w.messages?.some(m=>m?.to===DIARY)||!!w.drafts?.some(d=>d?.to===DIARY);
export const diaryReadable=(w:Pick<Workspace,'diary'>):boolean=>w.diary?.readable===true;
export function setDiaryReadable(w:Workspace,readable:boolean,now:number):boolean{
 if(w.diary?.readable===readable)return false;
 w.diary={readable,at:Math.max(now,(w.diary?.at??-1)+1)};declareFeatures(w);return true;
}
export const asksDiary=(w:Workspace):boolean=>w.diary===undefined&&!!w.messages?.some(held);
export const settleDiary=(l:DiaryChoice|undefined,r:DiaryChoice|undefined):DiaryChoice|undefined=>!l||!r?l??r:l.readable!==r.readable?l.readable?r:l:l.at>=r.at?l:r;
export const keepPrivate=(here:Pick<Workspace,'diary'>,copy:Workspace):Workspace=>diaryReadable(copy)&&!diaryReadable(here)?{...copy,diary:here.diary??{readable:false,at:copy.diary!.at}}:copy;
// The entries each of these connections can read in `after` that it could not in `before`, of those in both: what a move opens to them.
// Reading never widens what a connection sees: it reads the entries on the tasks its scope covers, and no others.
export function newlyRead<C extends{root:string|null}>(before:Workspace,after:Workspace,connections:readonly C[]):{connection:C;entries:number}[]{
 if(!diaryReadable(after)||!diaryReadable(before))return[];
 const on=(w:Workspace,c:C)=>{const seen=branch(w,[c.root!]);return new Set((w.messages??[]).filter(m=>held(m)&&seen.has(m.taskId)).map(m=>m.id));};
 return connections.flatMap(connection=>{
  if(connection.root===null)return[];
  const was=on(before,connection),there=new Set((before.messages??[]).filter(isDiary).map(m=>m.id)),entries=[...on(after,connection)].filter(id=>there.has(id)&&!was.has(id)).length;
  return entries?[{connection,entries}]:[];
 });
}

export function agentWorkspace(w:Workspace):Workspace{
 if(!needsDiary(w))return w;
 const out:Workspace={...w};
 if(w.drafts)out.drafts=w.drafts.filter(d=>d.to!==DIARY);
 if(diaryReadable(w))return out;
 const hidden=new Set((w.messages??[]).filter(isDiary).map(m=>m.id));
 if(w.messages)out.messages=w.messages.filter(m=>!hidden.has(m.id));
 if(w.editDrafts)out.editDrafts=w.editDrafts.filter(d=>!hidden.has(d.messageId));
 if(w.messageChecks)out.messageChecks=w.messageChecks.filter(r=>!hidden.has(r.message));
 delete out.diary;return out;
}

// Where an entry goes when it is about no task: one task called Diary, made when the first is written. Every device makes it with
// the same id, so two that write their first entry apart end with one. It is never ticked off, so Next never offers it.
export const DIARY_KIND='diary';
export const diaryTaskId=(w:Pick<Workspace,'id'>):string=>seededId('diary:'+w.id);
export function diaryTask(w:Pick<Workspace,'id'|'tasks'>):Task|undefined{
 // Asked at every redraw: the id is only worked out where a task says it is a diary.
 const marked=w.tasks.filter(t=>t.kind===DIARY_KIND);if(!marked.length)return undefined;
 const id=diaryTaskId(w);return marked.find(t=>t.id===id)??marked[0];
}
export function ensureDiaryTask(w:Workspace):Task{
 const here=diaryTask(w);if(here)return here;
 const id=diaryTaskId(w),kept=w.tasks.find(t=>t.id===id);
 // Its type was changed by hand: it is still the one.
 if(kept){kept.kind=DIARY_KIND;return kept;}
 const t:Task={...newTask('Diary',null,w),id,kind:DIARY_KIND,completable:false};w.tasks.push(t);declareFeatures(w);return t;
}

export function canBeDiary(w:Workspace,m:Message):boolean{
 return isDiary(m)||m.author==='local'&&(m.to===undefined||m.to==='owner')&&(m.actorId===undefined||m.actorId===w.personal?.humanId)&&m.replyTo===null&&!w.messages?.some(x=>x.replyTo===m.id)&&!w.personalAcks?.some(a=>a.messageId===m.id);
}
// What a message to an agent carries and an entry does not.
export function asDiary(m:Message):void{m.to=DIARY;delete m.actorId;delete m.recipientId;delete m.live;delete m.needsReply;delete m.blocking;delete m.checkAgain;}

// Deleting tasks keeps the entries on them: each goes where the task's time goes, to the task above, or to Diary where there is none,
// and says which task it was written on. `gone`: each task deleted and the one above the branch. Returns how many were kept.
const held=(m:Message):boolean=>isDiary(m)&&!messageDeleted(m);
export function keepDiary(w:Workspace,gone:ReadonlyMap<string,string|null>):number{
 const kept=(w.messages??[]).filter(m=>gone.has(m.taskId)&&held(m));if(!kept.length)return 0;
 const home=diaryTask(w);
 if(home&&gone.has(home.id))throw new Error(`“${home.title}” is where your diary is kept. Delete its entries first, or move it out of this task.`);
 const titles=new Map(w.tasks.map(t=>[t.id,t.title]));
 for(const m of kept){const was=titles.get(m.taskId)!;m.taskId=gone.get(m.taskId)??ensureDiaryTask(w).id;m.wroteOn??=was;delete m.movedFrom;}
 return kept.length;
}
// The entries on a task and everything under it, and what becomes of them when it goes: said before it does.
export function diaryUnder(w:Workspace,ids:readonly string[]):Message[]{
 const under=branch(w,ids);return (w.messages??[]).filter(m=>under.has(m.taskId)&&held(m));
}
export const entriesText=(n:number):string=>`${n.toLocaleString()} diary ${n===1?'entry':'entries'}`;
export function keptText(w:Workspace,ids:readonly string[],kind:'delete'|'archive'):string{
 const n=diaryUnder(w,ids).length;if(!n)return '';
 return kind==='archive'?`${entriesText(n)} here ${n===1?'stays':'stay'} in Diary.`:`${entriesText(n)} here ${n===1?'is':'are'} kept, in Diary.`;
}
function branch(w:Pick<Workspace,'tasks'>,ids:readonly string[]):Set<string>{
 const children=new Map<string,string[]>();for(const t of w.tasks)if(t.parent!==null)(children.get(t.parent)??children.set(t.parent,[]).get(t.parent)!).push(t.id);
 const out=new Set<string>(),todo=[...ids];while(todo.length){const id=todo.pop()!;if(out.has(id))continue;out.add(id);todo.push(...children.get(id)??[]);}
 return out;
}

export type DiaryWhen={kind:'day'|'week'|'month';on:string}|{kind:'between';from:string;to:string};
export type DiaryFilter={words:string;task:string|null;tag:string|null;when:DiaryWhen|null};
export const NO_DIARY_FILTER:DiaryFilter={words:'',task:null,tag:null,when:null};
export function diaryEntries(w:Workspace,oldestFirst=false):Message[]{
 const list=(w.messages??[]).filter(m=>isDiary(m)&&m.withdrawnAt===undefined).sort((a,b)=>a.createdAt-b.createdAt||(a.id<b.id?-1:1));
 return oldestFirst?list:list.reverse();
}
const DAY=/^(\d{4})-(\d\d)-(\d\d)$/;
const startOf=(day:string,add=0):number|null=>{const m=DAY.exec(day);if(!m)return null;return new Date(+m[1]!,+m[2]!-1,+m[3]!+add).getTime();};
export const dayOf=(at:number):string=>{const d=new Date(at);return `${String(d.getFullYear()).padStart(4,'0')}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
// From the start of the first day up to the start of the day after the last. A week begins on Monday, as in Time. Null where no
// day is chosen yet, which leaves nothing out.
export function whenRange(when:DiaryWhen|null):[number,number]|null{
 if(!when)return null;
 if(when.kind==='between'){
  let[from,to]=[when.from,when.to];if(DAY.test(from)&&DAY.test(to)&&from>to)[from,to]=[to,from];
  const a=startOf(from),b=startOf(to,1);return a===null&&b===null?null:[a??-Infinity,b??Infinity];
 }
 const at=startOf(when.on);if(at===null)return null;
 const d=new Date(at);
 if(when.kind==='month')return[new Date(d.getFullYear(),d.getMonth(),1).getTime(),new Date(d.getFullYear(),d.getMonth()+1,1).getTime()];
 const first=when.kind==='week'?-((d.getDay()+6)%7):0;return[startOf(when.on,first)!,startOf(when.on,first+(when.kind==='week'?7:1))!];
}
export const diaryFiltering=(f:DiaryFilter):boolean=>!!f.words.trim()||f.task!==null||f.tag!==null||whenRange(f.when)!==null;
// Every choice must hold: all the words, in any order and any case; the task or one under it; the tag on its task; the dates.
export function filterDiary(w:Workspace,entries:readonly Message[],f:DiaryFilter):Message[]{
 const words=searchFold(f.words).split(/\s+/).filter(Boolean),under=f.task===null?null:branch(w,[f.task]),range=whenRange(f.when);
 const tagged=f.tag===null?null:new Set(w.tasks.filter(t=>ownTags(t).some(x=>searchFold(x.trim())===searchFold(f.tag!.trim()))).map(t=>t.id));
 return entries.filter(m=>{
  if(range&&(m.createdAt<range[0]||m.createdAt>=range[1])||under&&!under.has(m.taskId)||tagged&&!tagged.has(m.taskId))return false;
  if(!words.length)return true;
  const text=searchFold(currentText(m));return words.every(x=>text.includes(x));
 });
}
// The tasks to filter by, in the outline's order: those with an entry on them or under them; and the tags of those that have one.
export function diaryPlaces(w:Workspace,entries:readonly Message[]):{tasks:{id:string;title:string;depth:number}[];tags:string[]}{
 const byId=new Map(w.tasks.map(t=>[t.id,t])),holds=new Set<string>(),tags=new Map<string,string>();
 for(const id of new Set(entries.map(m=>m.taskId))){
  for(const tag of byId.has(id)?ownTags(byId.get(id)!):[])if(!tags.has(searchFold(tag.trim())))tags.set(searchFold(tag.trim()),tag.trim());
  for(let t=byId.get(id);t&&!holds.has(t.id);t=t.parent===null?undefined:byId.get(t.parent))holds.add(t.id);
 }
 const children=new Map<string|null,Task[]>();for(const t of w.tasks)if(holds.has(t.id))(children.get(t.parent)??children.set(t.parent,[]).get(t.parent)!).push(t);
 const tasks:{id:string;title:string;depth:number}[]=[],todo=(children.get(null)??[]).map(t=>({t,depth:0})).reverse();
 while(todo.length){const{t,depth}=todo.pop()!;tasks.push({id:t.id,title:t.title,depth});todo.push(...(children.get(t.id)??[]).map(t=>({t,depth:depth+1})).reverse());}
 return{tasks,tags:[...tags.values()].sort((a,b)=>a.localeCompare(b))};
}
const LONG:Intl.DateTimeFormatOptions={day:'numeric',month:'long',year:'numeric'};
const longDay=(day:string,locale?:string):string=>new Date(startOf(day)!).toLocaleDateString(locale,LONG);
function whenText(when:DiaryWhen,locale?:string):string{
 if(when.kind==='between'){let{from,to}=when;if(DAY.test(from)&&DAY.test(to)&&from>to)[from,to]=[to,from];return DAY.test(from)?DAY.test(to)?`${longDay(from,locale)} to ${longDay(to,locale)}`:`from ${longDay(from,locale)}`:`up to ${longDay(to,locale)}`;}
 if(when.kind==='day')return longDay(when.on,locale);
 const from=whenRange(when)![0];return when.kind==='week'?`the week of ${longDay(dayOf(from),locale)}`:new Date(from).toLocaleDateString(locale,{month:'long',year:'numeric'});
}
// What is shown, in one plain line.
export function diaryShown(w:Workspace,f:DiaryFilter,shown:number,all:number,locale?:string):string{
 const n=(k:number)=>`${k.toLocaleString(locale)} ${k===1?'entry':'entries'}`;
 if(!diaryFiltering(f))return n(all);
 const task=f.task===null?undefined:w.tasks.find(t=>t.id===f.task),words=f.words.trim().split(/\s+/).filter(Boolean);
 const said=[words.length?`with ${words.map(x=>`“${x}”`).join(' and ')}`:'',f.task===null?'':`on “${task?.title??'a task no longer here'}”${w.tasks.some(t=>t.parent===f.task)?' and everything under it':''}`,f.tag===null?'':`tagged ${f.tag}`,whenRange(f.when)?whenText(f.when!,locale):''].filter(Boolean);
 return `${shown.toLocaleString(locale)} of ${n(all)}: ${said.join(', ')}`;
}
const DAYS:Intl.DateTimeFormatOptions={weekday:'long',...LONG},CLOCK:Intl.DateTimeFormatOptions={hour:'2-digit',minute:'2-digit'};
export const diaryDay=(at:number,locale?:string):string=>new Date(at).toLocaleDateString(locale,DAYS);
export const diaryTime=(at:number,locale?:string):string=>new Date(at).toLocaleTimeString(locale,CLOCK);
// Which task an entry is about, in words: none for one written in the diary itself. gone: that task was deleted.
export function diaryAbout(m:Message,home:Task|undefined,titles:ReadonlyMap<string,string>):{id:string|null;title:string}|null{
 if(m.wroteOn!==undefined)return{id:null,title:m.wroteOn};
 return m.taskId===home?.id?null:{id:m.taskId,title:titles.get(m.taskId)??''};
}
// The entries given, in their order, as Markdown: a heading for each day, one for each entry with its time and task, and its own words
// as typed. A picture is not text, so its place says there was one.
export function diaryMarkdown(w:Workspace,entries:readonly Message[],f:DiaryFilter,all:number,locale?:string):string{
 const out=['# Diary','',diaryShown(w,f,entries.length,all,locale)],home=diaryTask(w),days=new Intl.DateTimeFormat(locale,DAYS),clock=new Intl.DateTimeFormat(locale,CLOCK),titles=new Map(w.tasks.map(t=>[t.id,t.title]));let day='';
 for(const m of entries){
  const on=dayOf(m.createdAt),about=diaryAbout(m,home,titles),pictures=m.images?.length??0,text=currentText(m).trim();
  if(on!==day){day=on;out.push('',`## ${days.format(m.createdAt)}`);}
  out.push('',`### ${clock.format(m.createdAt)}${about?` · ${about.title.replace(/\s+/g,' ')}${about.id===null?' (deleted task)':''}`:''}`,'',...text?[text]:[],...pictures?[...text?['']:[],`_${pictures===1?'1 picture':`${pictures} pictures`}, not included_`]:[]);
 }
 return out.join('\n')+'\n';
}
