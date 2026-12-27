// What a press on Next says when one thing keeps back most of what is left (../next-empty.ts), with the way past it.
import{placesToBe,type NothingWhy}from'../next-empty';
import{escapeHtml as esc}from'../plain-links';
import{local}from'./state';

export function offerPast(why:NothingWhy,{at,anyway}:{at:(place:string)=>void;anyway:()=>void}):void{
 const notice=document.getElementById('notice');if(!notice)return;
 notice.innerHTML=`<span class="next-nothing"><strong>${esc(why.text)}</strong><small>${esc(why.rest)}</small></span><div class="next-prompt-actions">${placesToBe(local.workspace,why).map(p=>`<button type="button" data-now-at="${esc(p.id)}">${esc(p.words)}</button>`).join('')}<button type="button" id="next-anyway">Show them anyway</button></div><button type="button" aria-label="Dismiss notice">×</button>`;
 const close=()=>notice.replaceChildren();
 notice.querySelectorAll<HTMLButtonElement>('[data-now-at]').forEach(b=>b.onclick=()=>{close();at(b.dataset.nowAt!);});
 notice.querySelector<HTMLButtonElement>('#next-anyway')!.onclick=()=>{close();anyway();};
 notice.querySelector<HTMLButtonElement>('[aria-label="Dismiss notice"]')!.onclick=close;
}
