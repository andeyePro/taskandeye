import{declareFeatures,timestamp,type Workspace}from'./model';
import{READER,type Reader}from'./read-marks';
export type MessageCheck={message:string;line:number;text:string;who:Reader;at:number;on?:boolean;task?:string};
export type CheckLine={line:number;prefix:string;initial:boolean;text:string};
const ITEM=/^(\s*(?:(?:[-*]|\d+\.)\s+)?)\[([ xX]?)\](?:\s+(.*))?$/;
// A line inside a box of text (a code fence) is text to copy, never an item.
const FENCE=/^\s*(`{3,}(?=[^`]*$)|~{3,})(.*)$/;
export function checkLines(text:string):CheckLine[]{
 let fence='';
 return text.split('\n').flatMap((line,i)=>{
  const edge=FENCE.exec(line);
  if(fence){if(edge&&edge[1]![0]===fence[0]&&edge[1]!.length>=fence.length&&!edge[2]!.trim())fence='';return[];}
  if(edge){fence=edge[1]!;return[];}
  const m=ITEM.exec(line);
  return m?[{line:i,prefix:line.slice(0,line.length-(m[3]?.length??0)),initial:m[2]!==' '&&m[2]!=='',text:(m[3]??'').trim()}]:[];
 });
}
// A text drawn in parts: each item by itself, and the lines between them together, with the line each part starts at.
export function withItems<T extends Pick<CheckLine,'line'>>(text:string,items:readonly T[],part:(text:string,line:number)=>string,item:(item:T,at:number)=>string):string{
 if(!items.length)return part(text,0);
 const rows=text.split('\n'),out:string[]=[];let from=0;
 items.forEach((l,at)=>{if(l.line>from)out.push(part(rows.slice(from,l.line).join('\n'),from));out.push(item(l,at));from=l.line+1;});
 if(from<rows.length)out.push(part(rows.slice(from).join('\n'),from));
 // A block of its own (a list, a quote) ends its line; another break after it would show as an empty one.
 return out.reduce((all,next)=>all+(all.endsWith('</div>')?'':'\n')+next);
}
// The text with one item's box ticked or cleared: only what is between its brackets changes. Null where the line is no item.
export function tickedLine(text:string,line:number,on:boolean):string|null{
 const rows=text.split('\n'),item=checkLines(text).find(l=>l.line===line);if(!item)return null;
 const row=rows[line]!,open=row.indexOf('['),close=row.indexOf(']',open);
 rows[line]=row.slice(0,open+1)+(on?'x':' ')+row.slice(close);return rows.join('\n');
}
export const checkKey=(r:Pick<MessageCheck,'message'|'line'|'text'>):string=>`${r.message}\n${r.line}\n${r.text}`;
export function validateMessageChecks(w:Pick<Workspace,'messageChecks'>):void{
 const list:unknown=w.messageChecks,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid message ticks. Nothing has been replaced.');
 for(const r of list){
  const keys=r&&typeof r==='object'?Object.keys(r).filter(k=>k!=='on'&&k!=='task').sort().join():'';
  if(keys!=='at,line,message,text,who'||typeof r.message!=='string'||!r.message||!Number.isInteger(r.line)||r.line<0||typeof r.text!=='string'||r.text.includes('\n')||!timestamp(r.at)||typeof r.who!=='string'||!READER.test(r.who)||r.on!==undefined&&typeof r.on!=='boolean'||r.task!==undefined&&(typeof r.task!=='string'||!r.task)||seen.has(checkKey(r)))throw new Error('Invalid message tick. Nothing has been replaced.');
  seen.add(checkKey(r));
 }
}
// The record for each item of a message: the one for that line with those words, else one with the words from another
// line, the nearest, each record used once.
export function checkRecords(w:Pick<Workspace,'messageChecks'>,message:string,lines:readonly Pick<CheckLine,'line'|'text'>[]):(MessageCheck|undefined)[]{
 const mine=(w.messageChecks??[]).filter(r=>r.message===message),used=new Set<MessageCheck>();
 const exact=lines.map(l=>mine.find(r=>r.line===l.line&&r.text===l.text));
 for(const r of exact)if(r)used.add(r);
 return lines.map((l,i)=>{
  if(exact[i])return exact[i];
  const near=mine.filter(r=>!used.has(r)&&r.text===l.text).sort((a,b)=>Math.abs(a.line-l.line)-Math.abs(b.line-l.line)||b.at-a.at)[0];
  if(near)used.add(near);
  return near;
 });
}
export const checkRecord=(w:Pick<Workspace,'messageChecks'>,message:string,l:Pick<CheckLine,'line'|'text'>):MessageCheck|undefined=>checkRecords(w,message,[l])[0];
export const isTicked=(l:Pick<CheckLine,'initial'>,r:MessageCheck|undefined):boolean=>r?.on??l.initial;
// Records are never removed, so a merge only ever takes the later one; a change keeps what the record already said.
export function writeCheck(w:Workspace,message:string,l:Pick<CheckLine,'line'|'text'>,change:{on?:boolean;task?:string|null},now:number,who:Reader='owner'):void{
 const was=checkRecord(w,message,l),{on,task}={on:was?.on,task:was?.task,...change.on!==undefined?{on:change.on}:{},...change.task!==undefined?{task:change.task??undefined}:{}};
 const next:MessageCheck={message,line:l.line,text:l.text,who,at:Math.max(now,(was?.at??-1)+1),...on!==undefined?{on}:{},...task!==undefined?{task}:{}};
 w.messageChecks=[...(w.messageChecks??[]).filter(r=>checkKey(r)!==checkKey(next)),next];
 declareFeatures(w);
}
