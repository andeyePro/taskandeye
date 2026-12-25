import{root}from'./dom';

// Notes while they are typed in, and the next step, are as tall as their text by CSS field-sizing. Safari before 26 and Firefox have no field-sizing and
// showed two lines, the rest cut off with nothing to say so, so there each field is given its text's height. Typing only makes
// it taller: a field shortened to be measured would move the pane under the cursor.
const FIELDS='.task-essentials :is(.notes-field:is([data-editing],[data-empty]) #edit-context,#edit-action)';
const fit=(field:HTMLTextAreaElement):void=>{if(field.scrollHeight>field.clientHeight)field.style.height=`${field.scrollHeight}px`;};
// The notes' box takes the place of the drawn notes (app/notes-view.ts).
export function fitNotes(field:HTMLTextAreaElement):void{if(!CSS.supports('field-sizing','content')){field.style.height='';fit(field);}}
if(!CSS.supports('field-sizing','content')){
 const fitted=new WeakMap<HTMLTextAreaElement,string>();
 const all=(again=false)=>root.querySelectorAll<HTMLTextAreaElement>(FIELDS).forEach(field=>{
  if(!again&&fitted.get(field)===field.value)return;
  if(field!==document.activeElement)field.style.height='';
  fitted.set(field,field.value);fit(field);
 });
 new MutationObserver(()=>all()).observe(root,{childList:true,subtree:true});
 root.addEventListener('input',e=>{const field=e.target as HTMLTextAreaElement;if(field.matches?.(FIELDS)){fitted.set(field,field.value);fit(field);}});
 addEventListener('resize',()=>all(true));
 all();
}
