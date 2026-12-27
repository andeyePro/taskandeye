// While someone picks a thing to have it explained (explain.ts), a press or a key is a question and nothing else: it stops here, before
// anything of the app's hears it. app.ts takes this module before the rest, as of two listeners on the window the first added hears first.
// What the app presses itself, such as a download, goes through.
let taker:((e:Event)=>void)|null=null;
export const takeEvents=(take:typeof taker):void=>{taker=take;};
const heard=(e:Event):void=>{if(!taker||!e.isTrusted)return;e.stopImmediatePropagation();taker(e);};
for(const kind of['touchstart','touchmove','touchcancel','wheel'])globalThis.addEventListener?.(kind,heard,{capture:true,passive:true});
for(const kind of['touchend','pointerdown','pointermove','pointerup','pointercancel','mousedown','mouseup','click','dblclick','auxclick','contextmenu','dragstart','keydown','keyup','beforeinput','input','change','submit','paste','cut','drop'])globalThis.addEventListener?.(kind,heard,true);
