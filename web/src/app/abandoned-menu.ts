// The Abandoned mark, on an outline row and under the task's title, is a button: pressed, it opens a small menu with Reopen.
import{error}from'./dom';
import{reopenTask}from'./task-panel';
import'./abandoned-menu.css';

let menu:HTMLElement|null=null,mark:HTMLElement|null=null;
function close(focus:boolean):void{menu?.remove();menu=null;mark?.setAttribute('aria-expanded','false');if(focus&&mark?.isConnected)mark.focus({preventScroll:true});mark=null;}
function open(trigger:HTMLElement):void{
 close(false);
 menu=document.createElement('div');menu.id='abandoned-menu';menu.className='abandoned-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Abandoned task');
 menu.innerHTML='<button type="button" role="menuitem">Reopen</button>';
 document.body.append(menu);mark=trigger;trigger.setAttribute('aria-expanded','true');
 const r=trigger.getBoundingClientRect();menu.style.top=`${Math.round(r.bottom+6)}px`;menu.style.left=`${Math.round(Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8)))}px`;
 menu.querySelector<HTMLElement>('button')!.focus({preventScroll:true});
}
const toggle=(trigger:HTMLElement):void=>{if(mark===trigger)close(true);else open(trigger);};
if(typeof document!=='undefined'){
 document.addEventListener('click',e=>{
  const trigger=(e.target as Element).closest?.<HTMLElement>('[data-reopen-menu]');
  if(trigger){e.preventDefault();e.stopPropagation();toggle(trigger);return;}
  const item=(e.target as Element).closest?.('#abandoned-menu button');
  if(item&&mark){const id=mark.dataset.reopenMenu!;close(false);void reopenTask(id).catch(error);}
 },true);
 // A row's mark is a span inside the row's own button, so Enter and Space are read here rather than left to a button.
 document.addEventListener('keydown',e=>{
  const trigger=(e.target as Element).closest?.<HTMLElement>('[data-reopen-menu]');
  if(trigger&&trigger.tagName!=='BUTTON'&&!e.isComposing&&(e.key==='Enter'||e.key===' ')&&!e.altKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();e.stopPropagation();toggle(trigger);return;}
  if(menu&&(e.key==='Escape'||e.key==='Tab')){e.preventDefault();e.stopPropagation();close(true);}
 },true);
 document.addEventListener('keyup',e=>{if(e.key===' '&&(e.target as Element).closest?.('[data-reopen-menu]'))e.preventDefault();},true);
 document.addEventListener('pointerdown',e=>{if(menu&&!(e.target as Element).closest?.('#abandoned-menu,[data-reopen-menu]'))close(false);});
 document.addEventListener('scroll',()=>close(false),true);
}
