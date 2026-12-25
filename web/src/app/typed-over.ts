import{message}from'./dom';
const shown=new WeakMap<Element,string>(),writing=new WeakMap<Element,Set<string>>(),typedHere=new WeakSet<Element>();
// A field drawn from the store shows what is stored; one a redraw kept keeps what it had.
export function drawn(field:Element|null,stored:string):void{if(field&&!shown.has(field)){shown.set(field,stored);typedHere.delete(field);}}
// What a field last showed of the stored text. Typing not stored yet is drawn again over it, not over what is stored by then,
// so text another tab stored meanwhile still counts as unseen.
export const lastShown=(field:Element):string|undefined=>shown.get(field);
export function shows(field:Element,stored:string):void{shown.set(field,stored);typedHere.delete(field);}
// Text stored for this field that this field did not show or write. A send gives what it last showed as Send was pressed: a save
// still under way then can show the field another tab's text before the send is made, which the sent text does not hold.
export function writtenElsewhere(field:Element,typed:string,under:string,before=shown.get(field)):boolean{
 return before!==undefined&&!!under&&under!==before&&!writing.get(field)?.has(under)&&!typed.includes(under);
}
export function sentElsewhere(field:Element,typed:string,under:string):boolean{
 const before=shown.get(field);
 return !!before&&typed===before&&under!==before&&!writing.get(field)?.has(under)&&(!under||!typedHere.has(field));
}
// In a save's transform, which can run again on a newer record (state.ts commit): the text to store, both when needed. Of
// the other text, only its paragraphs not already in the typed text are added, so two focused tabs typing in turn do not
// copy each other's text again on every save.
export function overStored(field:Element,typed:string,under:string,before=shown.get(field)):string{
 const extra=unseen(field,typed,under,before);
 // Joined with the other text, it is not this field's own until the field shows both (settled): typing on meanwhile, whose
 // next save finds it stored, still keeps the other text.
 if(extra)return`${typed}\n\n${extra}`;
 const mine=writing.get(field)??new Set<string>();mine.add(typed);writing.set(field,mine);
 return typed;
}
export const unseen=(field:Element,typed:string,under:string,before=shown.get(field)):string=>writtenElsewhere(field,typed,under,before)?under.split('\n\n').filter(part=>part&&!typed.includes(part)).join('\n\n'):'';
// Once that save has settled: the field shows the stored text, and says so when it now holds both.
export function settled(field:HTMLTextAreaElement,typed:string,text:string):void{
 shown.set(field,text);writing.get(field)?.delete(text);if(text===typed)typedHere.add(field);else typedHere.delete(field);
 if(text===typed||!field.isConnected)return;
 const {selectionStart,selectionEnd}=field,more=field.value!==typed;
 field.value=more?field.value+text.slice(typed.length):text;
 if(document.activeElement===field)field.setSelectionRange(selectionStart,selectionEnd);
 // Typed on meanwhile: that is saved as typing is, now with the other text.
 if(more)field.dispatchEvent(new Event('input',{bubbles:true}));
 message('Another tab or device changed this text too. Both are kept in the field, yours first.');
}
