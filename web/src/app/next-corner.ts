import'./next-corner.css';
export const NEXT_GLYPH='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 3 7 7-7 7"/></svg>';
// In a strip of its own, so it never covers what is above it.
export const nextCorner=(id:string):string=>`<div class="next-corner"><button type="button" id="${id}" class="next-round" data-press-next aria-label="Next" title="Next (⌘. or Ctrl+., Option-.)">${NEXT_GLYPH}</button></div>`;
// What the message box's › does now: with something to send it is Send and next, with a small ↑ in it, else Next as at the top,
// whose name (a device mode's too) it takes.
export function markPostNext(sends=document.getElementById('post-next')?.hasAttribute('data-sends')??false):void{
 const top=document.getElementById('next'),button=document.getElementById('post-next');
 for(const b of document.querySelectorAll<HTMLElement>('[data-press-next]')){b.setAttribute('aria-label',top?.getAttribute('aria-label')??'Next');if(top)b.title=top.title;}
 if(!button)return;
 button.toggleAttribute('data-sends',sends);
 button.setAttribute('aria-label',sends?'Send and next':top?.getAttribute('aria-label')??'Next');button.title=sends?button.dataset.send!:top?.title??'Next';
}
if(typeof document!=='undefined')document.addEventListener('click',e=>{
 const button=(e.target as Element).closest?.('[data-press-next]');if(!button)return;
 button.closest('dialog')?.close();document.getElementById('next')?.click();
});
