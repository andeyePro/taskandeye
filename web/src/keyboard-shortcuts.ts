export function isPrimaryShortcut(event:KeyboardEvent,key:string):boolean {
 return !event.defaultPrevented&&!event.repeat&&!event.isComposing&&event.keyCode!==229&&
  !event.altKey&&!event.shiftKey&&event.metaKey!==event.ctrlKey&&
  !event.getModifierState('AltGraph')&&event.key.toLowerCase()===key.toLowerCase();
}

// Messages send on Enter, as in a messenger; Shift+Enter is a new line. A touch keyboard keeps Enter as a new line and sends with the button.
export function isPlainEnter(event:KeyboardEvent):boolean {
 return !event.defaultPrevented&&!event.repeat&&!event.isComposing&&event.keyCode!==229&&
  !event.altKey&&!event.shiftKey&&!event.metaKey&&!event.ctrlKey&&
  !event.getModifierState('AltGraph')&&event.key==='Enter';
}
// Send and next in the message box: Cmd+Enter on Apple platforms, Ctrl+Enter elsewhere, as Help shows it.
export const sendNextShortcut=(event:KeyboardEvent,apple=applePlatform()):boolean=>isPrimaryShortcut(event,'Enter')&&(apple?event.metaKey:event.ctrlKey);
export const coarsePointer=():boolean=>typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches;

// apple: Cmd+D there, Ctrl+D elsewhere; a Mac's Ctrl+D deletes forward while typing.
export const applePlatform=():boolean=>/Mac|iP(hone|ad|od)/.test(globalThis.navigator?.platform??'');
// Undo and redo take Shift, so isPrimaryShortcut cannot match them: Cmd-Z and Shift-Cmd-Z on Apple platforms; Ctrl-Z,
// Ctrl-Y and Ctrl-Shift-Z elsewhere. A held key repeats, as it does in a text field.
export function undoShortcut(event:KeyboardEvent,apple=applePlatform()):'undo'|'redo'|null {
 if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.altKey||event.getModifierState('AltGraph')||(apple?!event.metaKey||event.ctrlKey:!event.ctrlKey||event.metaKey))return null;
 const key=event.key.toLowerCase();
 if(key==='z')return event.shiftKey?'redo':'undo';
 return key==='y'&&!apple&&!event.shiftKey?'redo':null;
}
const primaryChord=(event:KeyboardEvent):boolean=>!event.defaultPrevented&&!event.repeat&&!event.isComposing&&event.keyCode!==229&&
 !event.altKey&&event.metaKey!==event.ctrlKey&&!event.getModifierState('AltGraph');
export function workspaceShortcut(event:KeyboardEvent,apple=applePlatform(),beta=true):'next'|'outline-next'|'help'|'done'|'back'|'forward'|'collapse-all'|null {
 if(beta&&event.key==='ArrowLeft'&&event.altKey&&event.shiftKey&&!event.metaKey&&!event.ctrlKey&&!event.defaultPrevented&&!event.repeat&&!event.isComposing&&!event.getModifierState('AltGraph'))return 'collapse-all';
 // My next task also takes Shift: the Period key prints '>' with it on a UK layout.
 if(primaryChord(event)&&(event.shiftKey?event.code==='Period'&&(event.key==='>'||event.key==='.'):event.key==='.'))return 'next';
 if(isPrimaryShortcut(event,'d')&&(apple?event.metaKey:event.ctrlKey))return 'done';
 if(beta&&isPrimaryShortcut(event,'['))return 'back';
 if(isPrimaryShortcut(event,']'))return beta?'forward':'outline-next';
 if(beta&&isPrimaryShortcut(event,"'"))return 'outline-next';
 // Producing ? can require Shift, depending on the keyboard layout.
 if(event.key==='?'&&!event.defaultPrevented&&!event.repeat&&!event.isComposing&&event.keyCode!==229&&
  !event.altKey&&event.metaKey!==event.ctrlKey&&!event.getModifierState('AltGraph'))return 'help';
 return null;
}
export function energyShortcut(event:KeyboardEvent):'body'|'next'|'mind'|null {
 if(event.defaultPrevented||event.repeat||event.isComposing||event.keyCode===229||!event.altKey||event.shiftKey||event.ctrlKey||event.metaKey||event.getModifierState('AltGraph'))return null;
 return event.code==='Comma'?'body':event.code==='Period'?'next':event.code==='Slash'?'mind':null;
}
