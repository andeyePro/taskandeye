import{draftFor,setMessageDraft,messageText}from'./conversation';
import{mergedInto}from'./merged-into';
import{keptNote}from'./task-edits';
import type{Workspace}from'./model';
export type TypedField='title'|'notes'|'message';
export type Typed={workspace:string;task:string;field:TypedField;lines:string[];at:number};
const KEY='taskandeye-typed-v1:';
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'|'key'|'length'>;
// The entry after a field went from `was` to `now`: the lines only `was` had go, those only `now` has come.
export function typing(e:Typed,was:string,now:string,at:number):Typed{
 const a=was.split('\n'),b=now.split('\n');let start=0,end=0;
 while(start<a.length&&start<b.length&&a[start]===b[start])start++;
 while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++;
 const gone=a.slice(start,a.length-end),come=b.slice(start,b.length-end).filter(x=>x.trim()&&!gone.includes(x));
 return{...e,at,lines:[...e.lines.filter(x=>!gone.includes(x)||b.includes(x)),...come.filter(x=>!e.lines.includes(x))]};
}
const within=(text:string,line:string):boolean=>text.includes(line)&&(line.length>3||text.split('\n').some(x=>x.trim()===line));
// The lines of an entry the workspace does not hold; null where its task is gone, which took them with it.
export function unproved(w:Workspace,e:Typed):string[]|null{
 const id=mergedInto(w,e.task),t=w.tasks.find(t=>t.id===id);if(!t)return null;
 const texts=e.field==='message'?[draftFor(w,id)?.text??'',...(w.messages??[]).map(messageText),...(w.editDrafts??[]).map(d=>d.text)]:[t.title,t.context];
 return e.lines.filter(line=>!texts.some(text=>within(text,line.trim())));
}
// Puts them back: a title as a line of the notes, as one kept from another tab is.
export function putBack(w:Workspace,e:Typed,lines:readonly string[]):void{
 const id=mergedInto(w,e.task),t=w.tasks.find(t=>t.id===id)!;
 if(e.field==='message'){const d=draftFor(w,id);setMessageDraft(w,id,[d?.text,...lines].filter(Boolean).join('\n'),d?.replyTo??null);return;}
 t.context=[t.context,...lines.map(x=>e.field==='title'?keptNote('title',x):x)].filter(Boolean).join('\n');
}
const parse=(raw:string|null):Typed[]=>{try{const list=JSON.parse(raw??'[]') as Typed[];return Array.isArray(list)?list.filter(e=>e&&typeof e.workspace==='string'&&typeof e.task==='string'&&['title','notes','message'].includes(e.field)&&Array.isArray(e.lines)&&e.lines.every(x=>typeof x==='string')):[];}catch{return[];}};
// Storage that is blocked or full leaves only this safeguard out.
export function writeTyped(page:string,list:readonly Typed[],store:Store):void{try{if(list.length)store.setItem(KEY+page,JSON.stringify(list));else store.removeItem(KEY+page);}catch{/* As above. */}}
export function readTyped(store:Store):Map<string,Typed[]>{
 const out=new Map<string,Typed[]>();
 try{for(let i=0;i<store.length;i++){const key=store.key(i);if(key?.startsWith(KEY))out.set(key.slice(KEY.length),parse(store.getItem(key)));}}catch{/* As above. */}
 return out;
}
