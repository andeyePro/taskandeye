// A popover hangs from what opened it by CSS (anchor()). Safari before 26 has none of that and leaves it in the window's corner, so there
// it is placed here, by a rule of a constructed style sheet, which the page's Content-Security-Policy allows. Under its opener, over it
// where there is no room, and inside the window.
const OPENERS:Readonly<Record<string,string>>={'message-context-menu':'.message-menu-anchor','native-quote-popover':'.quote-anchor'};
export function anchoredAt(box:{left:number;right:number;top:number;bottom:number},size:{width:number;height:number},view:{width:number;height:number},right=false,gap=4,margin=8):{left:number;top:number}{
 const below=box.bottom+gap,above=box.top-gap-size.height,top=below+size.height<=view.height-margin||above<margin?Math.min(below,view.height-margin-size.height):above;
 return{left:Math.round(Math.max(margin,Math.min(right?box.right-size.width:box.left,view.width-margin-size.width))),top:Math.round(Math.max(margin,top))};
}
export function bindAnchored():void{
 if(typeof CSSStyleSheet==='undefined'||CSS.supports('top: anchor(bottom)'))return;
 const sheet=new CSSStyleSheet(),rules=new Map<HTMLElement,string>();let next=0;document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
 const place=(p:HTMLElement):void=>{
  const special=Object.entries(OPENERS).find(([c])=>p.classList.contains(c))?.[1],from=[...document.querySelectorAll<HTMLElement>(special??`[popovertarget="${CSS.escape(p.id)}"]`)].find(x=>x.getClientRects().length);
  if(!from)return;
  p.dataset.anchored??=String(++next);const at=anchoredAt(from.getBoundingClientRect(),p.getBoundingClientRect(),{width:innerWidth,height:innerHeight},p.matches('.command-menu'));
  rules.set(p,`[data-anchored="${p.dataset.anchored}"]:popover-open{inset:auto!important;left:${at.left}px!important;top:${at.top}px!important;margin:0!important}`);
 },write=():void=>sheet.replaceSync([...rules.values()].join('\n'));
 document.addEventListener('toggle',e=>{
  const p=e.target as HTMLElement;if(!p.matches?.('.time-available-menu,.info-tip-text,.message-context-menu,.native-quote-popover,.working-popover,.command-menu'))return;
  rules.delete(p);if((e as ToggleEvent).newState==='open'&&!(p.matches('.time-available-menu')&&matchMedia('(max-width:759px)').matches))place(p);
  write();
 },true);
 // One left open goes with its opener as the page moves under it, as it does by CSS.
 const follow=(e:Event):void=>{if(!rules.size||e.target instanceof Element&&e.target.closest('[popover]'))return;for(const p of [...rules.keys()])if(p.isConnected)place(p);else rules.delete(p);write();};
 document.addEventListener('scroll',follow,{capture:true,passive:true});addEventListener('resize',follow);
}
