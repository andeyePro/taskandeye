import{FOLD_ORDER,TITLE_SIZES,titleReadable,titleSize,type TitleFit}from'./heading-fit';
import{fitChips}from'./chips-fit';
import{escapeHtml as esc}from'./plain-links';
export const option=(value:string|number,label:string|number,selected:boolean):string=>`<option value="${esc(String(value))}" ${selected?'selected':''}>${esc(String(label))}</option>`;
export const iso=(ms:number):string=>new Date(ms).toISOString();
export const localTime=(ms:number):string=>`<time datetime="${iso(ms)}" title="${iso(ms)}">${esc(new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'}).format(ms))}</time>`;
export const jsonHtml=(value:unknown):string=>esc(JSON.stringify(value,null,2));
type PanelFocus={id:string;start:number|null;end:number|null}|null;
export function panelFocus(panel:HTMLDetailsElement|null,active:Element|null):PanelFocus{
  if(!panel?.open||!active||!panel.contains(active))return null;
  const{selectionStart=null,selectionEnd=null}=active as HTMLInputElement;return{id:active.id,start:selectionStart,end:selectionEnd};
}
export function restorePanelFocus(state:PanelFocus,panel:HTMLDetailsElement|null,field:HTMLElement|null):void{
  if(!state||!panel)return;panel.open=true;if(!field)return;field.focus({preventScroll:true});
  if(state.start!==null&&state.end!==null)(field as HTMLInputElement).setSelectionRange(state.start,state.end);
}

export function revealDetails(target:Element):void {
  for(let node:Element|null=target;node;node=node.parentElement)if(node instanceof HTMLDetailsElement)node.open=true;
}

// The pane that scrolls a task's content: its details, or the whole task pane where the details do not scroll (the beta).
export function taskScroller(inside:Element|null=document.querySelector('.focus>.detail-scroll')):HTMLElement|null {
  const details=inside?.closest<HTMLElement>('.detail-scroll,.focus>.conversation')??null;
  return details&&getComputedStyle(details).overflowY==='visible'?details.closest<HTMLElement>('.focus'):details;
}
// What scrolls the task: that pane, or on a phone, where neither the details nor the pane scroll, the page.
export function taskPane():HTMLElement|null {
  const pane=taskScroller();
  return pane&&getComputedStyle(pane).overflowY==='visible'?document.scrollingElement as HTMLElement:pane;
}
// What scrolls the conversation: a box of its own where it stands beside the task (style.css, a wide window), else the task's pane.
export function conversationPane():HTMLElement|null {
  const own=document.querySelector<HTMLElement>('.focus>.conversation');
  return own&&getComputedStyle(own).overflowY!=='visible'?own:taskPane();
}
export let headScrolled=false;
let headShrinks=0;
// Beta: the title's icons that fold into ⋯ (heading-fit.ts), measured again only when the title, the width or what is in the bar changes,
// and never while the title is being edited, when it is drawn larger. A redraw can keep the heading and drop its attributes, so they
// are set again each time.
const fitted=new WeakMap<HTMLElement,{key:string;folded:readonly string[];size:string}>();
// Tried on a copy that takes no room: the title itself, tried at each size, would move the page under it.
// Scrolled on a phone it stands beside its icons in another size, so it is tried at the width it has at the top, ready for when it is there.
function sizeOf(head:HTMLElement,title:HTMLElement,scrolled:boolean):string {
  
  const pad=getComputedStyle(head),width=scrolled&&innerWidth<=480?head.clientWidth-parseFloat(pad.paddingLeft)-parseFloat(pad.paddingRight)-52*head.querySelectorAll(':scope>.step-task').length:title.clientWidth;
  const probe=title.cloneNode(true)as HTMLElement,root=getComputedStyle(document.documentElement);probe.removeAttribute('id');probe.setAttribute('aria-hidden','true');probe.className+=' title-probe';title.after(probe);
  Object.assign(probe.style,{width:`${width}px`,display:'block',whiteSpace:'normal'});
  const size=titleSize(TITLE_SIZES,s=>{probe.style.fontSize=root.getPropertyValue(s?`--t-title-${s}`:'--t-title');return Math.round(probe.scrollHeight/parseFloat(getComputedStyle(probe).lineHeight));});
  probe.remove();return size;
}
function fitHeading(focus:HTMLElement,head:HTMLElement):void {
  const title=head.querySelector<HTMLElement>('.task-title');
  // Hidden behind the phone's list, nothing can be measured: it is fitted once it shows.
  if((!title)||!focus.getClientRects().length)return;
  const key=`${title.textContent}|${head.clientWidth}|${innerWidth}|${focus.hasAttribute('data-scrolled')}|${head.childElementCount}|${head.closest<HTMLElement>('.layout')?.dataset.show}`,active=document.activeElement;
  const fold=(folded:readonly string[])=>{for(const s of FOLD_ORDER)head.querySelector(`:scope>${s}`)?.toggleAttribute('data-folded',folded.includes(s));};
  let fit=fitted.get(head);const drawn=!fit;
  if(!fit||fit.key!==key&&active?.id!=='edit-title'){
    const measure=():TitleFit=>{const lines=Math.round(title.scrollHeight/parseFloat(getComputedStyle(title).lineHeight));return{whole:lines<=1&&title.scrollWidth<=title.clientWidth,width:title.clientWidth,lines};};
    fold([]);
    // On a phone the way between notes and messages stands on the line under the title, in Share's place, which waits in ⋯.
    const jump=innerWidth<=480&&!focus.hasAttribute('data-scrolled')&&[...head.querySelectorAll('#jump-messages,#jump-notes')].some(e=>e.getClientRects().length),least=jump?['#share-task-link']:[];
    let folded:string[]=least;
    fold(folded);
    if(!measure().whole){
      const shown=FOLD_ORDER.filter(s=>head.querySelector(`:scope>${s}`)?.getClientRects().length);
      fold(shown);const alone=measure();
      for(let n=0;n<=shown.length;n++){folded=[...new Set([...least,...shown.slice(0,n)])];fold(folded);if(titleReadable(measure(),alone))break;}
    }
    fitted.set(head,fit={key,folded,size:sizeOf(head,title,focus.hasAttribute('data-scrolled'))});
  }
  fold(fit.folded);
  // One fitted before takes another size at the next frame: this may be told by the observer of what it would change (scroll-keeper.ts).
  const {size}=fit,take=()=>{if(size)head.dataset.titleSize=size;else delete head.dataset.titleSize;};
  if((head.dataset.titleSize??'')!==size){if(drawn)take();else requestAnimationFrame(take);}
  const menu=document.getElementById('heading-folded');
  if(menu){for(const row of menu.querySelectorAll<HTMLElement>('[data-unfold]'))row.hidden=!document.getElementById(row.dataset.unfold!)?.hasAttribute('data-folded');menu.hidden=!menu.querySelector('[data-unfold]:not([hidden])');}
  if(active?.closest('.task-heading>[data-folded]'))document.getElementById('task-more')?.focus({preventScroll:true});
  fitChips();
}
// For the scroll keeper: a redrawn or shown heading takes its fit before the pane is placed, so the place is not moved after.
export function fitTaskHeading():void {
  const focus=document.querySelector<HTMLElement>('.focus'),head=focus?.querySelector<HTMLElement>(':scope>.task-heading');
  if(focus&&head)fitHeading(focus,head);
}
// Beta: the task's heading stays at the top of the pane (style.css); scrolled, it keeps to one line (data-scrolled) until the pane is
// back at its top. --task-head is how far down the pane it reaches. On a phone the app is the visual viewport (style.css), so
// nothing follows the keyboard's pan here. Scroll writes are app/scroll-keeper.ts's alone.
export function pinTaskHeading():void {
  const focus=document.querySelector<HTMLElement>('.focus'),head=focus?.querySelector<HTMLElement>(':scope>.task-heading'),pane=taskPane(),style=document.documentElement.style;
  if(!focus?.getClientRects().length||!head||!pane)return;
  style.setProperty('--toolbar-h',`${document.querySelector('.workspace-toolbar')?.getBoundingClientRect().height??0}px`);
  // One line only where the page still scrolls once the title is that much shorter, so a short page never flickers between
  // the two or loses its end. How much it shrinks is learnt on the first switch; until then, all of it.
  const tall=head.offsetHeight,room=pane.scrollHeight-pane.clientHeight;
  // From the pane as drawn: a task just opened is drawn unscrolled, whatever the last one was.
  const shown=focus.hasAttribute('data-scrolled'),next=getComputedStyle(head).position==='sticky'&&(shown?pane.scrollTop>0:pane.scrollTop>48&&room>48+(headShrinks||tall));
  if(next!==shown)focus.toggleAttribute('data-scrolled',next);
  fitHeading(focus,head);
  if(next!==shown&&!head.matches(':focus-within'))headShrinks=Math.abs(tall-head.offsetHeight);
  headScrolled=next;
  const reach=`${(parseFloat(getComputedStyle(pane).paddingTop)||0)+(parseFloat(getComputedStyle(head).top)||0)+head.offsetHeight}px`;
  if(style.getPropertyValue('--task-head')!==reach)style.setProperty('--task-head',reach);
  const box=`${focus.querySelector<HTMLElement>(':scope>#message-form')?.offsetHeight??0}px`;
  if(style.getPropertyValue('--box-tall')!==box)style.setProperty('--box-tall',box);
  // Beside the conversation on a wide window (style.css), the properties and the notes stay in view one under the other: the notes sit below where the properties end.
  const props=focus.querySelector<HTMLElement>(':scope>.task-properties'),below=`${props?props.offsetHeight+16:0}px`;
  if(style.getPropertyValue('--side-props')!==below)style.setProperty('--side-props',below);
}
