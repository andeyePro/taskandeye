import{MoveProblem,instant,moveRow,count,refuse,type Move,type MoveRow}from'./move-in';
import{openSqlite,type SqlRow,type SqliteFile}from'./sqlite-file';

const text=(v:unknown):string=>typeof v==='string'?v:'';
const number=(v:unknown):number=>typeof v==='number'?v:0;
// A day is packed as year, month and day in the bits above the lowest seven; a reminder's time as hours and minutes above twenty.
const packedDay=(v:unknown):[number,number,number]|null=>typeof v==='number'&&v>0?[v>>16,v>>12&15,v>>7&31]:null;
const packedTime=(v:unknown):string|null=>typeof v==='number'?`${String(v>>26&31).padStart(2,'0')}:${String(v>>20&63).padStart(2,'0')}`:null;
const written=(d:[number,number,number]):string=>d.map((n,i)=>String(n).padStart(i?2:4,'0')).join('-');
// Things keeps instants as seconds since 1970.
const at=(v:unknown):number|undefined=>typeof v==='number'&&v>0?Math.round(v*1000):undefined;
const byIndex=(a:SqlRow,b:SqlRow):number=>number(a.index)-number(b.index);
const NEEDED={TMTask:['uuid','type','status','stopDate','trashed','title','notes','start','startDate','deadline','index','area','project','heading','creationDate'],TMArea:['uuid','title','index'],TMTag:['uuid','title','parent'],TMTaskTag:['tasks','tags'],TMAreaTag:['areas','tags'],TMChecklistItem:['uuid','title','status','stopDate','index','task']};
const push=<T>(m:Map<string,T[]>,key:string,value:T):void=>{const list=m.get(key);if(list)list.push(value);else m.set(key,[value]);};
const state=(v:unknown):MoveRow['state']=>v===3?'done':v===2?'dropped':'open';

export function readThings(bytes:Uint8Array,wal?:Uint8Array):Move{
 let file:SqliteFile,tables:Record<keyof typeof NEEDED,SqlRow[]>;
 try{file=openSqlite(bytes,wal);}catch{return refuse('This database is damaged or cut short. Quit Things and copy main.sqlite again.');}
 if(!file.has('TMTask'))refuse('This database isn’t from Things.');
 try{
  for(const [table,columns] of Object.entries(NEEDED))if(!file.has(table)||columns.some(c=>!file.columns(table).includes(c)))return refuse('This database is from an older or newer Things than Task&I can read. Update Things, open it once, quit it, and copy main.sqlite again.');
  tables=Object.fromEntries(Object.keys(NEEDED).map(t=>[t,file.rows(t)])) as typeof tables;
 }catch(e){if(e instanceof MoveProblem)throw e;return refuse('This database is damaged or cut short. Quit Things and copy main.sqlite again.');}
 const areaIds=new Set(tables.TMArea.map(a=>a.uuid));
 const {TMTask:tasks,TMArea:areas,TMTag:tagRows,TMTaskTag:taskTags,TMAreaTag:areaTags,TMChecklistItem:checks}=tables;
 const byId=new Map(tasks.map(t=>[text(t.uuid),t])),tag=new Map(tagRows.map(t=>[text(t.uuid),t]));
 // A tag inside another reads "Work/Calls".
 const tagName=(id:string):string=>{const names:string[]=[],seen=new Set<string>();for(let t=tag.get(id);t&&!seen.has(text(t.uuid));t=tag.get(text(t.parent))){seen.add(text(t.uuid));names.unshift(text(t.title));}return names.join('/');};
 const tagsOf=(rows:SqlRow[],key:string)=>{const m=new Map<string,string[]>();for(const r of rows){const k=text(r[key]),name=tagName(text(r.tags));if(name)push(m,k,name);}return m;};
 const tagged=tagsOf(taskTags,'tasks'),areaTagged=tagsOf(areaTags,'areas');
 const above=(t:SqlRow):SqlRow|undefined=>byId.get(text(t.heading))??byId.get(text(t.project));
 const binned=(t:SqlRow):boolean=>{const seen=new Set<SqlRow>();for(let x:SqlRow|undefined=t;x&&!seen.has(x);x=above(x)){seen.add(x);if(x.trashed===1)return true;}return false;};
 const kept=tasks.filter(t=>!binned(t)),rubbish=tasks.length-kept.length;
 // A repeating to-do is a hidden pattern and the copy now open. The pattern is left out where its copy says the same.
 const patternOf=(t:SqlRow)=>byId.get(text(t.rt1_repeatingTemplate)),covered=new Set(kept.filter(t=>t.status===0).map(t=>{const p=patternOf(t);return p&&p.title===t.title&&text(p.notes)===text(t.notes)?p:undefined;}));
 const live=kept.filter(t=>!(t.rt1_recurrenceRule!=null&&covered.has(t))).sort(byIndex);
 let repeating=0;
 const rule=(t:SqlRow):string|null=>{const r=(t.rt1_recurrenceRule??patternOf(t)?.rt1_recurrenceRule);if(r==null)return null;const xml=typeof r==='string'?r:r instanceof Uint8Array?new TextDecoder().decode(r):'';return[...xml.matchAll(/<key>(\w+)<\/key>\s*<(?:integer|real)>([^<]*)</g)].map(m=>`${m[1]} ${m[2]}`).join(', ');};
 const checklist=new Map<string,SqlRow[]>();for(const c of [...checks].sort(byIndex)){const k=text(c.task);push(checklist,k,c);}
 const children=new Map<string,SqlRow[]>();
 const top:SqlRow[]=[],inbox:SqlRow[]=[];
 for(const t of live){
  const parent=above(t)?text(above(t)!.uuid):areaIds.has(t.area)?text(t.area):null;
  if(parent!==null)push(children,parent,t);else (t.type===0&&t.start===0?inbox:top).push(t);
 }
 // Things shows a project's own to-dos first, then its headings; an area's to-dos first, then its projects.
 const inOrder=(rows:SqlRow[]=[]):SqlRow[]=>[...rows.filter(t=>t.type===0),...rows.filter(t=>t.type!==0)];
 const row=(t:SqlRow):MoveRow=>{
  const made=at(t.creationDate),repeats=rule(t),deadline=packedDay(t.deadline),starts=packedDay(t.startDate),time=packedTime(t.reminderTime),template=t.rt1_recurrenceRule!=null;
  const due=!template&&deadline?instant(...deadline):undefined,start=!template&&starts&&t.start===2?instant(...starts,'00:00'):undefined;
  if(repeats!==null&&t.status===0)repeating++;
  const lines:string[]=[
   ...deadline&&due===undefined&&!template?[`Deadline: ${written(deadline)}`]:[],...starts&&start===undefined&&!template?[`When: ${written(starts)}`]:[],
   ...time&&!template?[`Reminder: ${time}`]:[],...t.startBucket===1?['This Evening']:[],...repeats!==null?[`Repeats, by Things’ own rule: ${repeats||'not readable'}`]:[],
   ...made!==undefined?[`Created: ${new Date(made).toISOString().slice(0,10)}`]:[]];
  return moveRow(text(t.title),{notes:text(t.notes),state:state(t.status),finishedAt:t.status===0?undefined:at(t.stopDate),due,start,tags:[...tagged.get(text(t.uuid))??[],...t.type===0&&t.start===2&&!starts&&!template?['someday']:[]],kept:lines,
   children:[...(checklist.get(text(t.uuid))??[]).map(c=>moveRow(text(c.title),{state:state(c.status),finishedAt:c.status===0?undefined:at(c.stopDate)})),...inOrder(children.get(text(t.uuid))).map(row)]});
 };
 const rows=[...inbox.length?[moveRow('Inbox',{children:inbox.map(row)})]:[],...inOrder(top).map(row),...[...areas].sort(byIndex).map(a=>moveRow(text(a.title),{tags:areaTagged.get(text(a.uuid))??[],children:inOrder(children.get(text(a.uuid))).map(row)}))];
 const left=[...rubbish?[`${count(rubbish,'item')} in the Trash ${rubbish===1?'stays':'stay'} in Things.`]:[],...repeating?[`${count(repeating,'task')} repeat${repeating===1?'s':''} in Things. Set Repeat on ${repeating===1?'it':'them'} here.`]:[]];
 return{app:'Things',rows,left};
}
