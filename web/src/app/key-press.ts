import type{Command}from'../commands';
import{escapeHtml as esc}from'../plain-links';
import'./button-says.css';

const PRESSED=150,SAID=900;
// The latest press: an earlier one still turning its button back leaves this one's alone.
let turn=0;
const icon=(d:string):string=>`<svg viewBox="0 0 20 20"><path d="${d}"/></svg>`;
const OPEN='M4 7l6 6 6-6',LIST='M7 5h10M7 10h10M7 15h10M3.5 5h.01M3.5 10h.01M3.5 15h.01',MAIL='M3 5h14v10H3zM3 6l7 5 7-5';
// The commands with no picture of their own on any button.
const PICTURES:Readonly<Record<string,string>>={
 palette:'M4 5h12M4 10h12M4 15h7',search:'M13 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0zM12 12l5 5',back:'M16 10H4M9 5l-5 5 5 5',forward:'M4 10h12M11 5l5 5-5 5',undo:'M7.5 4.5 4 8l3.5 3.5M4 8h8a4 4 0 0 1 0 8H9',redo:'M12.5 4.5 16 8l-3.5 3.5M16 8H8a4 4 0 0 0 0 8h3',
 save:'M4.5 10.5l3.5 3.5 7.5-8',customize:'M3 6h14v8H3zM6 9h.01M10 9h.01M14 9h.01M7 11.5h6',shortcuts:'M3 6h14v8H3zM6 9h.01M10 9h.01M14 9h.01M7 11.5h6',backups:'M10 3v9M6.5 8.5 10 12l3.5-3.5M4 16h12',strategy:'M4 16V9M10 16V4M16 16v-5',
 focus:'M10 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM10 2v2.5M10 15.5V18M2 10h2.5M15.5 10H18','end-focus':'M6 6l8 8M14 6l-8 8',diary:'M5 3h10v14H5zM8 3v14','to-diary':'M5 3h10v14H5zM8 3v14','wont-fit':'M3 16h14M5 16V8M10 16V4M15 16v-5',
 'expand-steps':OPEN,'collapse-steps':'M4 13l6-6 6 6','collapse-all':'M4 13l6-6 6 6','time-view':'M4 16V9M10 16V4M16 16v-5','people-filter':'M7 8.5a3 3 0 1 0 6 0 3 3 0 0 0-6 0zM4 17c.5-3 3-4.5 6-4.5s5.5 1.5 6 4.5',
 account:'M6 15h8a3.5 3.5 0 0 0 .5-7A5 5 0 0 0 5 9a3 3 0 0 0 1 6z','email-to-task':MAIL,'open-email':MAIL,'email-reply':MAIL,'email-read':MAIL,'email-waiting':MAIL,'connect-subtree':LIST,'next-in-list':'M10 4v12M5 11l5 5 5-5',
 'check-denies':'M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0zM6.8 10.2l2.2 2.2 4.2-4.6', template:'M4 4h9v9H4zM7 16h9V7',archive:'M3 5h14v3H3zM4.5 8v8h11V8M8 11h4','outline-view':'M15 10a5 5 0 1 1-10 0 5 5 0 0 1 10 0z','show-archived':'M3 5h14v3H3zM4.5 8v8h11V8M8 11h4','app-more':'M4.5 10h.01M10 10h.01M15.5 10h.01','task-more':'M4.5 10h.01M10 10h.01M15.5 10h.01',
};
// A property has its own chip on the task as well as its row in the flag's panel.
const selector=(c:Command):string=>{const click='click' in c.run?c.run.click:'',own=/^#property-(?:flag|overflow) (\[data-property="\w+"\])$/.exec(click)?.[1];return[click,own?`.property-chips ${own}`:'',c.controls??''].filter(Boolean).join(',');};
const buttons=(c:Command):HTMLElement[]=>{const s=selector(c);return s?[...document.querySelectorAll<HTMLElement>(s+`,.command-pinned[data-command="${c.id}"]`)].map(e=>e.matches('input')?e.closest('label')??e:e):[...document.querySelectorAll<HTMLElement>(`.command-pinned[data-command="${c.id}"]`)];};
// On screen: drawn, in the window and with nothing over it.
function seen(e:HTMLElement):boolean{
 const r=e.getBoundingClientRect();if(r.width<=2||r.height<=2)return false;
 const over=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!over&&(e===over||e.contains(over)||over.contains(e)&&over.matches('button,label'));
}
let card:HTMLElement|null=null,leaves:ReturnType<typeof setTimeout>|undefined;
const pictureOf=(c:Command):string=>buttons(c).map(e=>e.querySelector('svg')?.outerHTML).find(Boolean)??(PICTURES[c.id]?icon(PICTURES[c.id]!):icon(PICTURES.shortcuts!));
// Before the command runs: where its button is, and its picture, either of which the command may take away.
export type Pressing={seen:boolean;picture:string};
export const pressing=(c:Command):Pressing=>({seen:buttons(c).some(seen),picture:pictureOf(c)});
export function showPressed(c:Command,was:Pressing):void{
 card?.remove();card=null;clearTimeout(leaves);
 // One the command took away, as a panel's bar goes once it is open, is said by the card.
 if(was.seen&&buttons(c).some(seen)){
  // A redraw puts a new button in its place, so each frame turns over the one that is there.
  let first=0;const mine=++turn,frame=(t:number):void=>{if(mine!==turn)return;first||=t;const on=t-first<PRESSED,now=buttons(c);for(const e of document.querySelectorAll('[data-key-pressed]'))if(!on||!now.includes(e as HTMLElement))e.removeAttribute('data-key-pressed');if(!on)return;for(const e of now)if(!e.hasAttribute('data-key-pressed'))e.setAttribute('data-key-pressed','');requestAnimationFrame(frame);};
  requestAnimationFrame(frame);return;
 }
 card=document.createElement('div');card.id='key-said';card.setAttribute('aria-hidden','true');card.innerHTML=(was.picture||pictureOf(c))+`<span>${esc(c.name)}</span>`;
 document.body.append(card);leaves=setTimeout(()=>{card?.remove();card=null;},SAID);
}
