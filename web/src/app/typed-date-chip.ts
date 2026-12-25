import{escapeHtml as esc}from'../plain-links';
import{captureTitle,type DeviceCaptureDraft}from'../device-capture';
import{shortWhen}from'../priority-navigation';
import{localDisplay}from'./local-date-input';
// Under a new task's title: the deadline its last words were read as (typed-date.ts). × puts them back as words.
export const TYPED_DATE='<div class="typed-date property-chips" role="status"></div>';
export function showTypedDate(root:ParentNode,draft:DeviceCaptureDraft|undefined,keepWords:(phrase:string)=>void):void{
 const host=root.querySelector<HTMLElement>('.typed-date');if(!host)return;
 const read=draft&&captureTitle(draft),phrase=read?.phrase,key=phrase?`${phrase} ${read!.due}`:'';if((host.dataset.read??'')===key)return;host.dataset.read=key;
 if(!phrase){host.replaceChildren();return;}
 const keep=`Keep “${phrase}” in the title instead`;
 host.innerHTML=`<span class="property-chip" title="Deadline ${esc(localDisplay(read!.due!))}"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4.5" width="14" height="12" rx="2"/><path d="M3 8.5h14M7 2.5v4M13 2.5v4"/></svg><span class="visually-hidden">Deadline </span><span>${esc(shortWhen(read!.due!,Date.now()))}</span><button type="button" aria-label="${esc(keep)}" title="${esc(keep)}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg></button></span>`;
 const button=host.querySelector('button')!;button.onpointerdown=e=>e.preventDefault();button.onclick=()=>keepWords(phrase);
}
