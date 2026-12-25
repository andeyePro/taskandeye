import{newTask,validate,type Task,type Workspace}from'./model';
import{taskEditTitleValid}from'./task-edits';

// OPML import (OmniOutliner and other outliners). A small reader of its own, not the browser's XML parser: it refuses a
// DOCTYPE or any entity it does not know, so nothing expands, and it reads only the title and each outline's text,
// note and checked state, as plain text.
type OpmlRow={text:string;note:string;checked:boolean;children:OpmlRow[]};
// `count` is the rows an import adds.
type Opml={title:string;rows:OpmlRow[];count:number};
export const OPML_MAX_BYTES=10*1024*1024,OPML_MAX_ROWS=10000,OPML_MAX_DEPTH=100;
const refuse=(why:string):never=>{throw new Error(`This file can’t be imported: ${why} Nothing has changed.`);};
const NAMED:Record<string,string>={lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"};
function decode(raw:string):string{
 return raw.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z]+);|&/g,(all,ref:string|undefined)=>{
  if(ref===undefined)return refuse('it is not well-formed OPML.');
  if(ref[0]!=='#')return NAMED[ref]??refuse(`it uses an unknown entity, &${ref};.`);
  const code=ref[1]==='x'?parseInt(ref.slice(2),16):parseInt(ref.slice(1),10);
  return code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):refuse('it is not well-formed OPML.');
 });
}
// XML attribute values turn a raw line break or tab into a space; a written &#10; stays a line break.
const attributes=(source:string):Map<string,string>=>{
 const found=new Map<string,string>(),pattern=/\s*([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/gy;let at=0;
 for(let m=pattern.exec(source);m;m=pattern.exec(source)){found.set(m[1],decode((m[2]??m[3]).replace(/[\t\r\n]/g,' ')));at=pattern.lastIndex;}
 if(source.slice(at).trim())refuse('it is not well-formed OPML.');
 return found;
};
export function parseOpml(source:string):Opml{
 if(source.length>OPML_MAX_BYTES)refuse('it is larger than 10 MB.');
 const tag=/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!|<\/?([A-Za-z_][\w.:-]*)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
 const root:OpmlRow={text:'',note:'',checked:false,children:[]},stack:OpmlRow[]=[],open:string[]=[];
 let title='',titleStart=-1,count=0,sawOpml=false,sawBody=false,last=0;
 for(let m=tag.exec(source);m;m=tag.exec(source)){
  const [all,name,attrs,selfClosing]=m;
  // Text between tags never holds a '<': one there is a tag this reader could not read, so nothing is skipped quietly.
  if(source.slice(last,m.index).includes('<'))refuse('it is not well-formed OPML.');
  last=tag.lastIndex;
  if(all==='<!')refuse('it declares a DOCTYPE or entities.');
  if(!name)continue;
  if(all[1]==='/'){
   if(open.pop()!==name)refuse('it is not well-formed OPML.');
   if(name==='title'&&titleStart>=0){title=decode(source.slice(titleStart,m.index).replace(/<!--[\s\S]*?-->/g,'')).replace(/\s+/g,' ').trim();titleStart=-1;}
   if(name==='outline')stack.pop();
   continue;
  }
  if(name==='opml')sawOpml=true;
  if(name==='body')sawBody=true;
  if(name==='title'&&open.at(-1)==='head'&&!selfClosing)titleStart=tag.lastIndex;
  if(name==='outline'){
   if(open.at(-1)!=='body'&&open.at(-1)!=='outline')refuse('an outline sits outside the body.');
   if(++count>OPML_MAX_ROWS)refuse(`it has more than ${OPML_MAX_ROWS.toLocaleString('en-GB')} rows.`);
   if(stack.length>=OPML_MAX_DEPTH)refuse(`it nests deeper than ${OPML_MAX_DEPTH} levels.`);
   const a=attributes(attrs),row:OpmlRow={text:a.get('text')??'',note:a.get('_note')??'',checked:a.get('_status')==='checked',children:[]};
   if(!taskEditTitleValid(titleOf(row)))refuse(`a row is longer than 500 characters, the most a task’s title can hold: “${[...titleOf(row)].slice(0,40).join('')}…”.`);
   (stack.at(-1)??root).children.push(row);
   if(!selfClosing)stack.push(row);
  }
  if(!selfClosing)open.push(name);
 }
 if(source.slice(last).includes('<')||!sawOpml||!sawBody||open.length)refuse('it is not an OPML outline.');
 if(title&&!taskEditTitleValid(title))refuse('its title is longer than 500 characters, the most a task’s title can hold.');
 const counted=(rows:OpmlRow[]):number=>rows.reduce((n,row)=>kept(row)?n+1+counted(row.children):n,0);
 return{title,rows:root.children,count:counted(root.children)};
}
// A row's text is its title, on one line; an empty row is kept only when it holds a note or other rows.
const titleOf=(row:OpmlRow):string=>row.text.replace(/\s+/g,' ').trim()||'Untitled';
const kept=(row:OpmlRow):boolean=>!!row.text.trim()||!!row.note.trim()||row.children.some(kept);
// The outline added as new tasks in one edit: under `parent`, or under a new top-level task named after the file.
// Checked rows are done; OmniOutliner's part-checked parents stay open. Each row's note becomes the task's notes.
export function importOpml(w:Workspace,opml:Opml,parent:string|null,fallbackTitle:string,at=Date.now()):{workspace:Workspace;added:string[];top:string}{
 if(parent!==null&&!w.tasks.some(t=>t.id===parent))refuse('the task to import into is gone.');
 if(!opml.rows.some(kept))refuse('it has no rows.');
 const added:Task[]=[];
 const add=(title:string,under:string|null,row?:OpmlRow):Task=>{
  const t=newTask(title,under,w);
  if(row){t.context=row.note;if(row.checked){t.state='done';if(w.dependencyPolicy)t.completedAt=new Date(at).toISOString();}}
  added.push(t);return t;
 };
 const walk=(rows:OpmlRow[],under:string)=>{for(const row of rows)if(kept(row))walk(row.children,add(titleOf(row),under,row).id);};
 const top=parent??add(opml.title||fallbackTitle.replace(/\.(opml|xml)$/i,'')||'Imported outline',null).id;
 walk(opml.rows,top);
 return{workspace:validate({...w,tasks:[...w.tasks,...added]}),added:added.map(t=>t.id),top};
}
