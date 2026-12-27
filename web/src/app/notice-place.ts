const box=(selector:string):DOMRect|null=>{const e=[...document.querySelectorAll(selector)].find(e=>e.getClientRects().length);return e?.getBoundingClientRect()??null;};
const GAP=4,TOUCH=6;
export function placeNotice(notice:HTMLElement,header:Element):void{
 const list=!!document.querySelector('.layout[data-phone-pane=outline]'),bar=header.getBoundingClientRect().bottom+GAP,tall=notice.getBoundingClientRect().height;
 const pane=document.querySelector('.focus'),messages=document.querySelector('.focus>.conversation'),heading=box('.focus>.task-heading');
 const clear=list?box('nav[aria-label="Task outline"]')?.top:pane&&pane.scrollTop<=0?box('.focus>.task-heading .task-title')?.top:undefined;
 let at=bar;
 if(clear===undefined?!!heading:bar+tall>clear+TOUCH){
  const foot=(list?box('#row-bar')??box('.next-corner .next-round'):box('#message-form')??box('.next-corner .next-round'))?.top??innerHeight,last=messages&&box('#conversation-messages>article:last-of-type');
  at=foot-tall-GAP*2;
  if(!list&&heading&&last&&last.bottom>at&&last.top<foot)at=heading.bottom+GAP;
 }
 notice.style.top=`${Math.round(at)}px`;
}
