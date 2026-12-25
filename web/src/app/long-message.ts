import'./long-message.css';
import type{SearchOccurrence}from'../search-occurrences';
import type{Workspace}from'../model';
import{escapeHtml as esc}from'../plain-links';
import{measureCached as lengthOf}from'../measure-cache';
import{preview}from'../message-length';
import{checklistHtml}from'./message-checks';
import{render}from'./state';
const open=new Set<string>();
// A message that was open stays so only while its conversation does: another task's conversation starts closed.
let shownTask:string|null=null;
export function collapseOnTaskChange(taskId:string|null):void{if(taskId!==shownTask){shownTask=taskId;open.clear();}}
export function longBody(w:Workspace,id:string,text:string,found:SearchOccurrence[]=[],active:SearchOccurrence|null=null,revision?:string):string{
 if(!lengthOf(id,text,revision).long||open.has(id))return checklistHtml(w,id,text,found,active);
 return checklistHtml(w,id,preview(text));
}
export function moreButton(id:string,text:string,revision?:string):string{
 const length=lengthOf(id,text,revision);
 if(!length.long)return'';
 const shown=open.has(id);
 return`<button type="button" class="message-more" data-message-more="${esc(id)}" aria-expanded="${shown}">${shown?'Show less':'Show all · '+length.label}</button>`;
}
export function bindLongMessages():void{
 document.querySelectorAll<HTMLButtonElement>('[data-message-more]').forEach(button=>button.addEventListener('click',()=>{
  const id=button.dataset.messageMore!;
  if(!open.delete(id))open.add(id);
  render();
  document.querySelector<HTMLElement>(`[data-message-more="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
 }));
}
