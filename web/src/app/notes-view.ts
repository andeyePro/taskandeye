import'./notes-view.css';
import{notesHtml}from'../native-inline';
import{guideHtml}from'./guide';
import{tickedLine}from'../message-checks';
import{columnOf}from'../message-look';
import{TASK_DRAG_TYPE}from'../drag-link';
import{textareaFieldText}from'../textarea-fields';
import{notesDrawn}from'./task-editor';
import{copyText}from'./copy-box';
import{forgetBindings}from'./dom';
import{bindMessageLook}from'./message-look';
import{fitNotes}from'./notes-height';
import{holdNotes,revealContent}from'./scroll-keeper';
import{local}from'./state';
import{markWide}from'./wide';
type Notes={box:HTMLElement;view:HTMLElement;field:HTMLTextAreaElement};
function notesAt(target:EventTarget|null):Notes|null{
 const box=target instanceof Element?target.closest<HTMLElement>('.notes-field'):null,view=box?.querySelector<HTMLElement>('.notes-view'),field=box?.querySelector('textarea');
 return box&&view&&field?{box,view,field}:null;
}
const all=():Notes[]=>[...document.querySelectorAll('.notes-field')].flatMap(e=>notesAt(e)??[]);
const editing=(n:Notes)=>n.box.hasAttribute('data-editing');
const htmlOf=(field:HTMLTextAreaElement):string=>guideHtml(field.value)||notesHtml(field.value,local.workspace.id,local.workspace.tasks,!field.disabled);
// Drawn afresh only when it would come out different.
function drawView({box,view,field}:Notes):void{
 const html=htmlOf(field);if(notesDrawn.get(view)!==html){view.innerHTML=html;notesDrawn.set(view,html);view.removeAttribute('data-same');}
 box.toggleAttribute('data-empty',!field.value.trim());
}
function showField({box,field}:Notes):void{box.setAttribute('data-editing','');fitNotes(field);forgetBindings(field);bindMessageLook(field);}
// Where in the text a point on the drawn notes is: each block says the line it starts at, and the marks not drawn are stepped over.
function placeAt({view,field}:Notes,x:number,y:number):{line:number;at:number;block:Element}|null{
 const hit=document.caretPositionFromPoint?.(x,y),range=hit?undefined:document.caretRangeFromPoint?.(x,y),node=hit?.offsetNode??range?.startContainer,offset=hit?.offset??range?.startOffset??0;
 const block=node&&view.contains(node)?(node instanceof Element?node:node.parentElement)?.closest('[data-line]'):null;if(!block)return null;
 const upTo=document.createRange();upTo.setStart(block,0);upTo.setEnd(node!,offset);
 const rows=upTo.toString().split('\n'),lines=field.value.split('\n'),line=Math.min(lines.length-1,Number((block as HTMLElement).dataset.line)+rows.length-1);
 return{line,at:lines.slice(0,line).reduce((n,l)=>n+l.length+1,0)+columnOf(lines[line]!,rows.at(-1)!),block};
}
let entered=0;
const caretLine=(n:Notes,line:number):HTMLElement|null=>n.box.querySelector<HTMLElement>(`[data-look]>.message-look .line:nth-child(${line+1})`);
function edit(n:Notes,x?:number,y?:number):void{
 if(n.field.disabled)return;
 const place=x===undefined?null:placeAt(n,x,y!),at=place?.at??n.field.value.length;
 holdNotes(n.box,place?.block??null,()=>{showField(n);n.field.focus({preventScroll:true});n.field.setSelectionRange(at,at);},()=>place?caretLine(n,place.line):null);
 entered=Date.now();
}
// Leaving the box draws the notes again. Not under a press: what is pressed would move from under it, and the press would miss. Nor when
// only the window was left, which keeps the caret.
let pressing=false,waiting=false;
const settle=():void=>{
 waiting=false;const at=document.activeElement===document.body?null:document.activeElement;
 for(const n of all())if(editing(n)&&at!==n.field)holdNotes(n.box,at,()=>{drawView(n);n.box.removeAttribute('data-editing');markWide();},()=>at);
};
const released=():void=>{pressing=false;if(waiting)setTimeout(settle);};
// A tick is the one character between its brackets, typed: saved, undone and synced as typing is.
function press(n:Notes,line:number,tick:HTMLElement):void{
 const on=tick.getAttribute('aria-checked')!=='true',text=tickedLine(n.field.value,line,on);if(text===null||n.field.disabled)return;
 n.field.value=text;tick.setAttribute('aria-checked',String(on));notesDrawn.set(n.view,htmlOf(n.field));
 const mark=tick.previousElementSibling!;mark.textContent=mark.textContent!.replace(/\[[ xX]?\]/,on?'[x]':'[ ]');
 n.field.dispatchEvent(new Event('input',{bubbles:true}));n.field.dispatchEvent(new Event('change',{bubbles:true}));
}
// After every redraw: the box typed in is the one kept, among newly drawn neighbours.
export function bindNotes():void{
 for(const n of all()){
  const typing=document.activeElement===n.field;n.box.toggleAttribute('data-editing',typing);
  if(typing)bindMessageLook(n.field);else{if(!notesDrawn.has(n.view)&&!n.view.hasAttribute('data-same')&&n.field.value===n.field.defaultValue)notesDrawn.set(n.view,htmlOf(n.field));drawView(n);}
 }
}
document.addEventListener('focusin',e=>{const n=notesAt(e.target);if(n&&e.target===n.field&&!editing(n))showField(n);});
document.addEventListener('focusout',e=>{const n=notesAt(e.target);if(!n||e.target!==n.field)return;waiting=true;if(!pressing)setTimeout(()=>{if(!pressing)settle();});});
for(const kind of['pointerdown','mousedown'])document.addEventListener(kind,()=>{pressing=true;},true);
for(const kind of['click','pointercancel','dragend','contextmenu'])document.addEventListener(kind,released,true);
document.addEventListener('pointerup',()=>setTimeout(released,350),true);
document.addEventListener('click',e=>{
  const target=e.target instanceof Element?e.target:null,n=notesAt(target);if(!n||!target||e.defaultPrevented||e.button)return;
  if(target.closest('[data-copy-notes]')){copyText(textareaFieldText(n.field),target.closest('button'));return;}
  const tick=target.closest<HTMLElement>('[data-note-line]');if(tick){press(n,Number(tick.dataset.noteLine),tick);return;}
  // The guide's steps are read, not written in, by a press; Return on them still opens the text.
  if(!target.closest('.notes-view')||target.closest('a,button,.guide-step')||!getSelection()?.isCollapsed)return;
  edit(n,e.clientX,e.clientY);
 });
window.visualViewport?.addEventListener('resize',()=>{
  const n=notesAt(document.activeElement);if(!n||Date.now()-entered>1500)return;
  const line=caretLine(n,n.field.value.slice(0,n.field.selectionStart).split('\n').length-1);if(line)requestAnimationFrame(()=>revealContent(line,'nearest','notes-caret'));
 });
document.addEventListener('keydown',e=>{
  const n=notesAt(e.target);if(!n||e.defaultPrevented||e.isComposing||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
  if(e.key==='Escape'&&e.target===n.field&&!n.box.closest('#outline-birth')){e.preventDefault();n.field.blur();settle();n.view.focus({preventScroll:true});}
  else if(e.key==='Enter'&&e.target===n.view){e.preventDefault();edit(n);}
 });
document.addEventListener('dragenter',e=>{const n=notesAt(e.target);if(n&&!editing(n)&&!n.field.disabled&&e.dataTransfer?.types.includes(TASK_DRAG_TYPE)){waiting=true;showField(n);}},true);
document.addEventListener('drop',()=>setTimeout(settle));
