import{CHOICE_NAMES,choiceLine,choicesFor,type ReplyChoice}from'../reply-choice';
import{escapeHtml as esc}from'../plain-links';
import{NEED_GLYPHS}from'./need-glyphs';
const icon=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`,TICK='<path d="M5.5 10.5l3 3 6-7"/>',BUBBLE='<path d="M3 4.5h14v9H9l-3.5 3v-3H3z"/>';
const GLYPHS:Record<ReplyChoice,string>={wait:NEED_GLYPHS.needs,answer:icon(BUBBLE+'<path d="M6.5 8h7M6.5 10.5h4"/>'),deny:icon('<circle cx="10" cy="10" r="7.5"/><path d="M6.8 10.2l2.2 2.2 4.2-4.6"/>'),none:icon(BUBBLE+'<path d="M3 17 17 2.5"/>'),note:icon('<path d="M5 2.5h10v15H5zM8 6.5h4M8 9.5h4M8 12.5h2.5"/>'),hold:NEED_GLYPHS.blocked};
const DENY=['Say what you believe. If it’s right you get a tick; if it’s wrong, a reply','If this is right you get a tick, and › leaves the task alone. If it’s wrong you get a reply'];
export const denyButton=(on:boolean):string=>`<button type="button" id="deny-chip" class="reply-deny" aria-pressed="${on}" aria-label="Deny if wrong" title="${DENY[Number(on)]}">${icon(TICK)}<span aria-hidden="true">Deny</span></button>`;
const opens=(c:ReplyChoice):string=>`${CHOICE_NAMES[c]}. Change what you want back`;
export function replyChoice(c:ReplyChoice,agent:boolean,who:string):string{
 return `<div class="reply-choice" role="group" aria-label="What you want back" data-choice="${c}">${agent?denyButton(c==='deny'):''}<button type="button" id="choice-open" class="conversation-icon" popovertarget="choice-menu" aria-haspopup="menu" aria-label="${opens(c)}" title="${opens(c)}">${GLYPHS[c]}</button><div id="choice-menu" class="choice-menu" role="menu" aria-label="What you want back" popover>${choicesFor(agent).map(o=>`<button type="button" role="menuitemradio" tabindex="-1" data-reply-choice="${o}" aria-checked="${o===c}">${GLYPHS[o]}<span><strong>${CHOICE_NAMES[o]}</strong><small>${esc(choiceLine(o,who))}</small></span>${icon(TICK)}</button>`).join('')}</div></div>`;
}
export function refreshDeny(on:boolean):void{const chip=document.getElementById('deny-chip');if(chip){chip.setAttribute('aria-pressed',String(on));chip.title=DENY[Number(on)]!;}}
export function refreshChoice(c:ReplyChoice):void{
 const row=document.querySelector<HTMLElement>('.reply-choice'),open=document.getElementById('choice-open');if(!row||!open||row.dataset.choice===c)return;
 row.dataset.choice=c;open.innerHTML=GLYPHS[c];open.setAttribute('aria-label',opens(c));open.title=opens(c);refreshDeny(c==='deny');
 for(const item of row.querySelectorAll<HTMLElement>('[data-reply-choice]'))item.setAttribute('aria-checked',String(item.dataset.replyChoice===c));
}
export function bindReplyChoice(choose:(c:ReplyChoice)=>void):void{
 const row=document.querySelector<HTMLElement>('.reply-choice'),menu=document.getElementById('choice-menu'),open=document.getElementById('choice-open');if(!row)return;
 for(const kind of ['pointerdown','mousedown'])row.addEventListener(kind,e=>{if(document.activeElement?.id==='message-draft')e.preventDefault();});
 // Editing has Deny alone.
 if(!menu||!open)return;
 // Over the button, inside the window, whichever way the box has moved.
 menu.addEventListener('beforetoggle',e=>{if((e as ToggleEvent).newState!=='open')return;const b=open.getBoundingClientRect(),v=document.documentElement;menu.style.inset=`auto auto ${v.clientHeight-b.top+6}px ${Math.max(8,Math.min(b.left,v.clientWidth-Math.min(360,v.clientWidth-16)-8))}px`;});
 const items=()=>[...menu.querySelectorAll<HTMLElement>('[data-reply-choice]')];
 menu.addEventListener('toggle',e=>{if((e as ToggleEvent).newState==='open'&&document.activeElement?.id!=='message-draft')items().find(i=>i.getAttribute('aria-checked')==='true')?.focus({preventScroll:true});});
 menu.addEventListener('keydown',e=>{const list=items(),at=list.indexOf(document.activeElement as HTMLElement),to={ArrowDown:at+1,ArrowUp:at-1,Home:0,End:list.length-1}[e.key];if(to===undefined)return;e.preventDefault();list[(to+list.length)%list.length]!.focus();});
 menu.addEventListener('click',e=>{const c=(e.target as Element).closest<HTMLElement>('[data-reply-choice]')?.dataset.replyChoice as ReplyChoice|undefined;if(!c)return;menu.hidePopover();choose(c);});
}
