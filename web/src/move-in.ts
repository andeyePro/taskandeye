import{decimalPriorities,declareFeatures,newTask,validate,type Task,type Workspace}from'./model';
import{localInstant,validTimeZone}from'./repeats';
import{readTodoist}from'./move-todoist';
import{readThings}from'./move-things';
import{isSqlite}from'./sqlite-file';
import{readReminders}from'./move-reminders';

export type MoveApp='Todoist'|'Things'|'Reminders';
type MoveFile={name:string;bytes:Uint8Array;modified:number};
export type MoveRow={title:string;notes:string;state:'open'|'done'|'dropped';finishedAt?:number;due?:number;aim?:number;start?:number;
 importance?:'1.5'|'2'|'3';estimate?:number;tags:string[];
 // What has no field of its own here, each a line of the notes.
 kept:string[];children:MoveRow[]};
export type Move={app:MoveApp|null;rows:MoveRow[];left:string[]};
export const MOVE_MAX_BYTES=200*1024*1024,MOVE_MAX_ROWS=10000,MOVE_MAX_DEPTH=100;
// A refusal in our own words, shown as it is written.
export class MoveProblem extends Error{}
export const refuse=(why:string):never=>{throw new MoveProblem(`${why} Nothing has changed.`);};
export const moveRow=(title:string,more:Partial<MoveRow>={}):MoveRow=>({title,notes:'',state:'open',tags:[],kept:[],children:[],...more});
export const count=(n:number,one:string,many=one+'s'):string=>`${n.toLocaleString('en-GB')} ${n===1?one:many}`;

const pad=(n:number,to=2)=>String(n).padStart(to,'0');
export const here=():string=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
export function dayText(ms:number):string{const d=new Date(ms);return`${pad(d.getFullYear(),4)}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;}
export function momentText(ms:number):string{const d=new Date(ms);return`${dayText(ms)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;}
// A deadline with no time of its own is 17:00, as the Today button sets; undefined when there is no such day or time.
export function instant(year:number,month:number,day:number,time='17:00',zone=here()):number|undefined{
 const date=new Date(Date.UTC(year,month-1,day));
 if(year<1970||year>9999||date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return undefined;
 const ms=localInstant(`${pad(year,4)}-${pad(month)}-${pad(day)}`,time,validTimeZone(zone)?zone:here());
 return ms>=0?ms:undefined;
}

// UTF-8, with or without its mark; anything else is refused rather than read with letters missing.
function text(f:MoveFile):string{try{return new TextDecoder('utf-8',{fatal:true}).decode(f.bytes);}catch{return refuse(`“${f.name}” isn’t a text file Task&I can read.`);}}
export function readMove(files:readonly MoveFile[]):Move{
 if(files.reduce((n,f)=>n+f.bytes.length,0)>MOVE_MAX_BYTES)refuse('These files are larger than 200 MB together.');
 const wal=(f:MoveFile)=>/-(wal|shm)$/.test(f.name),data=files.filter(f=>!wal(f));
 if(!data.length)refuse('Choose the file main.sqlite as well.');
 const kinds=data.map(f=>{
  if(isSqlite(f.bytes))return{app:'Things' as const,f,source:''};
  if(f.bytes[0]===0x50&&f.bytes[1]===0x4b)return refuse(`“${f.name}” is a ZIP. Open it first, then choose the files inside.`);
  const source=text(f),start=source.replace(/^﻿/,'').trimStart();
  if(/^BEGIN:VCALENDAR\b/i.test(start))return{app:'Reminders' as const,f,source};
  if(/^"?TYPE"?,"?CONTENT"?,/.test(start))return{app:'Todoist' as const,f,source};
  return refuse(`“${f.name}” isn’t an export Task&I knows: a Todoist .csv, Things’ main.sqlite or a Reminders .ics.`);
 });
 const app=kinds[0].app;
 if(kinds.some(k=>k.app!==app))refuse('These files come from different apps. Bring in one app at a time.');
 if(app==='Things'&&data.length>1)refuse('Choose one main.sqlite, not several.');
 const move=app==='Things'?readThings(data[0].bytes,files.find(f=>f.name.endsWith('-wal'))?.bytes):app==='Todoist'?readTodoist(kinds.map(k=>({...k.f,source:k.source}))):readReminders(kinds.map(k=>({...k.f,source:k.source})));
 if(!move.rows.length)refuse('There are no tasks in it.');
 return move;
}

// Without the finished ones: a finished row stays when something open is under it.
export function withoutFinished(rows:readonly MoveRow[]):MoveRow[]{
 return rows.flatMap(row=>{const children=withoutFinished(row.children);return row.state!=='open'&&!children.length?[]:[{...row,children}];});
}
export const total=(rows:readonly MoveRow[],which:(row:MoveRow)=>boolean=()=>true):number=>rows.reduce((n,row)=>n+Number(which(row))+total(row.children,which),0);

const TITLE=500;
export function titleOf(row:MoveRow):{title:string;whole?:string}{
 const title=row.title.replace(/\s+/g,' ').trim()||'Untitled',letters=[...title];
 return letters.length<=TITLE?{title}:{title:letters.slice(0,TITLE-1).join('')+'…',whole:row.title.trim()};
}
// A tag here can hand a task to an agent, tie it to a device or place, or make it wait. A label from elsewhere never does: it goes in the notes.
const plainTag=(tag:string):boolean=>!!tag.trim()&&[...tag].length<=64&&!/[\r\n]/.test(tag)&&!/^(agent|on|at|wait):/i.test(tag.trim());
export function notesOf(row:MoveRow,app:MoveApp|null,record:boolean):string{
 const{whole}=titleOf(row),tags=row.tags.filter(t=>!plainTag(t.normalize('NFC')));
 const lines=[...whole?[`Full title: ${whole}`]:[],...tags.length?[`Labels: ${tags.join(', ')}`]:[],...row.finishedAt!==undefined&&!(record&&row.state==='done')?[`${row.state==='done'?'Finished':'Cancelled'}: ${momentText(row.finishedAt)}`]:[],...row.kept];
 return [row.notes.replace(/\r\n?/g,'\n').trimEnd(),lines.length?`From ${app??'your answer'}:\n${lines.map(l=>'- '+l.replace(/\r\n?/g,'\n').trim().replace(/\n/g,'\n  ')).join('\n')}`:''].filter(Boolean).join('\n\n');
}

export function moveIn(input:Workspace,move:Move):{workspace:Workspace;added:number;top:string}{
 const rows=total(move.rows);
 if(!rows)refuse('There are no tasks to add.');
 if(rows>MOVE_MAX_ROWS)refuse(`That is ${count(rows,'task')}, more than the ${MOVE_MAX_ROWS.toLocaleString('en-GB')} Task&I can add at once.`);
 const w=structuredClone(input),added:Task[]=[],record=w.dependencyPolicy!==undefined;
 decimalPriorities(w);
 const add=(row:MoveRow,parent:string|null,depth:number):void=>{
  if(depth>MOVE_MAX_DEPTH)refuse(`It nests deeper than ${MOVE_MAX_DEPTH} levels.`);
  const t=newTask(titleOf(row).title,parent,w);added.push(t);
  t.context=notesOf(row,move.app,record);t.state=row.state;
  if(record&&row.state==='done'&&row.finishedAt!==undefined)t.completedAt=new Date(row.finishedAt).toISOString();
  if(row.due!==undefined)t.due=row.due;
  if(row.aim!==undefined)t.softTarget=row.aim;
  if(row.start!==undefined)t.holdUntil=row.start;
  if(row.estimate!==undefined)t.estimate=row.estimate;
  if(row.importance){
   if(w.priorityPolicy==='decimal-v1')t.priority=row.importance;
   else if(row.importance==='3')t.priority=1;
   else t.context=[t.context,`Importance: ${row.importance}`].filter(Boolean).join('\n\n');
  }
  const tags=[...new Set(row.tags.map(x=>x.normalize('NFC')).filter(plainTag))];
  if(tags.length)t.tags=tags.slice(0,64);
  if(tags.length>64)t.context+=`\n\nLabels: ${tags.slice(64).join(', ')}`;
  for(const child of row.children)add(child,t.id,depth+1);
 };
 if(move.app)add(moveRow(`From ${move.app}`,{children:move.rows}),null,0);else for(const row of move.rows)add(row,null,0);
 w.tasks.push(...added);
 if(added.some(t=>t.tags||t.softTarget!==undefined))declareFeatures(w);
 return{workspace:validate(w),added:rows,top:added[0].id};
}
