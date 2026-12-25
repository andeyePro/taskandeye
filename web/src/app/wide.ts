const frames=(root:ParentNode=document):HTMLElement[]=>[...root.querySelectorAll<HTMLElement>('.wide>.wide-frame')];
type Size={wide:boolean;more:string};
const read=(f:HTMLElement):Size=>{const over=f.scrollWidth-f.clientWidth,left=Math.abs(f.scrollLeft);return{wide:over>1,more:over<=1?'':[left>1?'left':'',left<over-1?'right':''].join(' ').trim()};};
function say(f:HTMLElement,{wide,more}:Size):void{
 const box=f.parentElement!,button=box.querySelector<HTMLElement>(':scope>.wide-open')!;
 if((box.dataset.more??'')!==more)if(more)box.dataset.more=more;else delete box.dataset.more;
 if(button.hidden!==wide)return;
 button.hidden=!wide;box.toggleAttribute('data-over',wide);
 // Reached by Tab only while the arrow keys have somewhere to move it.
 if(wide){f.tabIndex=0;f.setAttribute('role','region');f.setAttribute('aria-label',f.matches('pre')?'Text, moves sideways':'Table, moves sideways');}
 else{f.removeAttribute('tabindex');f.removeAttribute('role');f.removeAttribute('aria-label');}
}
const measure=(list:readonly HTMLElement[]):void=>{const sizes=list.map(read);list.forEach((f,i)=>say(f,sizes[i]!));};
// A panel made wider or narrower measures only the frames whose own width changed.
const watch=typeof ResizeObserver==='function'?new ResizeObserver(list=>measure(list.map(e=>e.target as HTMLElement).filter(f=>f.isConnected))):null;
const watched=new Set<HTMLElement>();
// After a redraw, before the pane's place is settled, so a button that shows moves nothing afterwards.
export function markWide(root?:ParentNode):void{
 for(const f of watched)if(!f.isConnected){watch?.unobserve(f);watched.delete(f);}
 const list=frames(root);if(!list.length)return;
 // A bubble with one in it may be wider (wide.css).
 for(const f of list)f.closest('.message-list>[data-side]')?.setAttribute('data-wide','');
 measure(list);
 for(const f of list)if(!watched.has(f)){watched.add(f);watch?.observe(f);f.addEventListener('scroll',()=>say(f,read(f)),{passive:true});}
}
const CLOSE='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg>';
function show(button:HTMLElement,byKey:boolean):void{
 const frame=button.parentElement!.querySelector('.wide-frame')!,content=(frame.matches('pre')?frame:frame.firstElementChild!).cloneNode(true) as HTMLElement;
 // Opened by a key, focus goes back to the button, or to the one in its place where a redraw meanwhile drew it anew.
 const place=button.closest<HTMLElement>('[data-message],[data-connection-reply],.notes-view'),id=place?.dataset.message??place?.dataset.connectionReply,at=[...place?.querySelectorAll('.wide-open')??[]].indexOf(button);
 const dialog=document.createElement('dialog');dialog.className='wide-view';dialog.setAttribute('aria-label',frame.matches('pre')?'Text across the window':'Table across the window');
 content.className='';dialog.innerHTML=`<header><button type="button" aria-label="Close" title="Close">${CLOSE}</button></header><div tabindex="0"></div>`;
 dialog.lastElementChild!.append(content);
 dialog.addEventListener('click',e=>{const t=e.target as Element;if(t.closest('header button')||t.closest('a[href^="#"]'))dialog.close();});
 dialog.addEventListener('close',()=>{
  dialog.remove();if(!byKey)return;
  const now=button.isConnected?button:[...document.querySelectorAll<HTMLElement>(id?`[data-message="${CSS.escape(id)}"],[data-connection-reply="${CSS.escape(id)}"]`:'.notes-view')][0]?.querySelectorAll<HTMLElement>('.wide-open')[at];
  now?.focus({preventScroll:true});
 });
 document.body.append(dialog);dialog.showModal();const room=dialog.lastElementChild as HTMLElement;
 // Smaller where that shows more of it, but not under two thirds.
 const fits=(room.clientWidth-2*parseFloat(getComputedStyle(room).paddingLeft))/content.offsetWidth;if(fits<1)content.style.setProperty('zoom',String(Math.max(.67,fits)));
 room.focus({preventScroll:true});
}
globalThis.document?.addEventListener?.('click',e=>{const b=(e.target as Element).closest?.<HTMLElement>('[data-wide-open]');if(b)show(b,!e.detail);});
// A press leaves focus where it is: a control focused in a message opens the message, and the button would move from under the finger.
globalThis.document?.addEventListener?.('mousedown',e=>{if((e.target as Element).closest?.('[data-wide-open]'))e.preventDefault();});
