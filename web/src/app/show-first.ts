import{afterPaint}from'../after-paint';
import{coarsePointer}from'../keyboard-shortcuts';
import{holdWrite}from'./state';
let waiting:{open:()=>void;off:()=>void}|null=null,heard=false;
export const opening=():boolean=>waiting!==null;
function openNow():void{const w=waiting;waiting=null;w?.off();w?.open();}
// Words with no key press before them, as dictation has, go into the field now open rather than the one it takes the place of.
function intoOpened(e:InputEvent):void{
 if(!waiting)return;openNow();
 if(e.cancelable&&e.data){e.preventDefault();document.execCommand('insertText',false,e.data);}
}
// `rest` once what the press has itself changed on the page is on screen, or at the next press or key.
export function soon(rest:()=>void):void{
 openNow();
 if((typeof requestAnimationFrame==='undefined')||document.visibilityState==='hidden'){rest();return;}
 if(!heard){heard=true;for(const kind of ['pointerdown','keydown','click','paste'])window.addEventListener(kind,openNow,true);window.addEventListener('beforeinput',intoOpened,true);}
 waiting={open:rest,off:afterPaint(openNow)};
}
export function showFirst(task:{id:string;title:string},open:()=>void):void{
 openNow();
 // Until then the page has the fields of the task it was, which take no words meant for this one. On a phone the one in use stays as it is,
 // so its keyboard does, and anything coming into it opens the task first.
 const closed=[...document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('#edit-title,#edit-context,#message-draft')].filter(f=>!f.readOnly&&!(coarsePointer()&&f===document.activeElement));
 for(const f of closed)f.readOnly=true;
 soon(()=>{for(const f of closed)f.readOnly=false;open();});if(!waiting)return;
 // As marks beside what is there, which the drawing takes away: until then the page is the task it was, for whoever asks it.
 document.querySelector('.focus>.task-heading .task-title')?.setAttribute('data-opening',task.title);
 document.querySelector(`nav[aria-label="Task outline"] [data-task="${CSS.escape(task.id)}"]`)?.closest('.outline-row')?.setAttribute('data-opening','');
}
const ENDS=['pointerdown','keydown','pagehide','visibilitychange'];
export const painted=():Promise<void>=>typeof requestAnimationFrame==='undefined'?Promise.resolve():new Promise(resolve=>{
 const settle=holdWrite(),off=afterPaint(go);
 function go():void{off();settle();for(const kind of ENDS)window.removeEventListener(kind,go,true);resolve();}
 for(const kind of ENDS)window.addEventListener(kind,go,true);
});
