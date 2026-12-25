import{continueList,makeLink,toggleList,toggleMark,type Edit}from'../markdown-keys';
import{applePlatform}from'../keyboard-shortcuts';
const FIELDS='#edit-context,#message-draft,#edit-message-text,#capture-notes,#diary-draft,#diary-edit-text';
const fieldOf=(target:EventTarget|null):HTMLTextAreaElement|null=>target instanceof HTMLTextAreaElement&&target.matches(FIELDS)&&!target.disabled&&!target.readOnly?target:null;
// Whether words are chosen in one of these fields: ⌘K then makes a link of them, and is All commands anywhere else (app/commands.ts).
export const wordsChosen=(target:EventTarget|null):boolean=>{const field=fieldOf(target);return !!field&&field.selectionStart!==field.selectionEnd;};
function typeInto(field:HTMLTextAreaElement,edit:Edit):void{
 field.setSelectionRange(edit.from,edit.to);
 const typed=edit.text?document.execCommand('insertText',false,edit.text):edit.from===edit.to||document.execCommand('delete');
 if(!typed){field.setRangeText(edit.text,edit.from,edit.to);field.dispatchEvent(new Event('input',{bubbles:true}));}
 field.setSelectionRange(edit.start,edit.end);
}
function keyed(e:KeyboardEvent):void{
 const field=fieldOf(e.target);
 if(!field||e.defaultPrevented||e.isComposing||e.keyCode===229||e.altKey||(applePlatform()?!e.metaKey||e.ctrlKey:!e.ctrlKey||e.metaKey))return;
 const{value,selectionStart:from,selectionEnd:to}=field,list=e.shiftKey&&(e.code==='Digit8'||e.code==='Digit7'),key=e.shiftKey?'':e.key.toLowerCase();
 const edit=list?toggleList(value,from,to,e.code==='Digit7'):key==='b'?toggleMark(value,from,to,'**'):key==='i'?toggleMark(value,from,to,'*'):key==='k'&&from!==to?makeLink(value,from,to):null;
 if(!edit)return;
 e.preventDefault();if(!e.repeat)typeInto(field,edit);
}
// After the new line is in, so a line the browser made (autocorrect first, or dictated) is never lost to this.
function typed(e:Event):void{
 const field=fieldOf(e.target),kind=(e as InputEvent).inputType;
 if(!field||(e as InputEvent).isComposing||kind!=='insertLineBreak'&&kind!=='insertParagraph'||field.selectionStart!==field.selectionEnd)return;
 const edit=continueList(field.value,field.selectionStart);if(edit)typeInto(field,edit);
}
document.addEventListener('keydown',keyed);
document.addEventListener('input',typed,true);
