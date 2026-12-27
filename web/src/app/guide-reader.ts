// The guide, read in Task&I from the text it carries (../help-bot.ts): a link to it opens here (help-bot.ts), over the page and offline. Closing it goes back to the link pressed.
import type{HelpIndex}from'../help-bot';
import{guideText}from'./guide-text';
import{plusLine}from'./plus';
import{escapeHtml as esc}from'../plain-links';

const pageOf=(url:string):string=>url.split('#')[0]!;
// url: a place in the guide, its page or a heading on it; '' lists the pages.
export function openGuide(index:HelpIndex,url:string):void{
 const from=document.activeElement,d=document.createElement('dialog');d.id='guide-reader';d.className='task-help b-sheet guide-reader';d.setAttribute('aria-labelledby','guide-title');
 const show=(at:string)=>{
  const parts=index.parts.filter(p=>pageOf(p.url)===pageOf(at)),listing=!at||!parts.length,titles=new Map(index.parts.map(p=>[pageOf(p.url),p.page] as const));
  d.innerHTML=`<header>${listing?'':'<button type="button" id="guide-pages">All pages</button>'}<h2 id="guide-title" tabindex="-1">${listing?'Guide':esc(parts[0]!.page)}</h2><button type="button" id="guide-close" aria-label="Close" title="Close"><svg class="sheet-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg></button></header><div class="task-help-content guide-body">${listing?`<ul class="guide-pages">${[...titles].map(([page,title])=>`<li><button type="button" data-guide-page="${esc(page)}">${esc(title)}</button></li>`).join('')}</ul>`:parts.map(p=>`<section data-guide-part="${esc(p.url)}">${p.url.includes('#')?`<h3 tabindex="-1">${esc(p.head)}</h3>`:''}${guideText(p.text)}</section>`).join('')+(parts.some(p=>/\bPlus\b/.test([p.head,...p.text].join(' ')))?`<p>${plusLine()}</p>`:'')}</div>`;
  d.querySelector<HTMLButtonElement>('#guide-close')!.onclick=()=>d.close();
  const pages=d.querySelector<HTMLButtonElement>('#guide-pages');if(pages)pages.onclick=()=>show('');
  d.querySelectorAll<HTMLButtonElement>('[data-guide-page]').forEach(b=>b.onclick=()=>show(b.dataset.guidePage!));
  if(!d.open)return;
  const head=d.querySelector<HTMLElement>(`[data-guide-part="${CSS.escape(at)}"] h3`)??d.querySelector<HTMLElement>('#guide-title')!;head.focus({preventScroll:true});head.scrollIntoView({block:'start'});
 };
 d.addEventListener('close',()=>{d.remove();if(from instanceof HTMLElement&&from.isConnected)from.focus({preventScroll:true});},{once:true});
 document.body.append(d);d.showModal();show(url);
}
