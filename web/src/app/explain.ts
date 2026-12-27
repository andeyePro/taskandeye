import{chordText}from'../commands';
import{ABOUT}from'../button-about';
import{aiHidden,mentionsAi}from'../hide-ai';
import{applePlatform,coarsePointer}from'../keyboard-shortcuts';
import{escapeHtml as esc}from'../plain-links';
import{tell}from'./dom';
import{takeEvents}from'./event-gate';
import{aboutOf,tipOf}from'./hold-tip';
import{ringRound,unring}from'./ring';
import'./explain.css';

const explainLabel=():string=>`${coarsePointer()?'Tap':'Click'} anything to see what it does`;

const CONTROL='button,summary,select,textarea,a[href],[role=button],[role=separator],label',ALL=`${CONTROL},${ABOUT.map(([s])=>s).join()}`;
const OWN='.explain-shade,.explain-bar,.explain-card,.guide-ring,dialog';
type Tip={name:string;line:string};
function tipFor(e:HTMLElement):Tip|null{
 const{name,line}=tipOf(e),short=name.length>60?`${name.slice(0,59).trimEnd()}…`:name;
 return short&&!e.closest(OWN)&&!(aiHidden()&&mentionsAi(short,line))?{name:short,line}:null;
}
// The control, or the part of a row or message, that something on the page belongs to.
function thingAt(from:Element|null):HTMLElement|null{
 for(let e=from;e&&e!==document.body;e=e.parentElement)if(e instanceof HTMLElement&&!(e.matches('input')&&e.closest('label'))&&e.matches(ALL)&&tipFor(e))return e;
 return null;
}
const keyOf=(e:HTMLElement):string=>{const is=aboutOf(e.matches('label')?e.querySelector('input')??e:e)??aboutOf(e);return is?String(ABOUT.indexOf(is)):tipFor(e)?.name??'';};
// Drawn, inside the window, and with nothing over it.
function seen(e:HTMLElement):boolean{
 const r=e.getBoundingClientRect(),left=Math.max(0,r.left),top=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom);
 if(right-left<3||bottom-top<3)return false;
 return e.contains(document.elementFromPoint((left+right)/2,(top+bottom)/2));
}
// Everything on the screen that has something to say, in reading order; each kind once.
const things=():HTMLElement[]=>[...document.querySelectorAll<HTMLElement>(ALL)].filter(e=>thingAt(e)===e&&seen(e));
function once(list:HTMLElement[]):HTMLElement[]{const keys=new Set<string>();return list.filter(e=>{const key=keyOf(e);return!keys.has(key)&&!!keys.add(key);});}

// ---- Drawn as it looks -----------------------------------------------------------------------------------------------------------------
const HOW=['display','box-sizing','position','top','left','right','bottom','width','height','margin','padding','flex','flex-direction','flex-wrap','align-items','align-self','justify-content','justify-items','justify-self','place-content','gap','grid-template-columns','grid-template-rows','grid-area','border-top','border-right','border-bottom','border-left','border-radius','background-color','background-image','box-shadow','color','opacity','overflow','transform','clip-path','font-family','font-size','font-weight','line-height','letter-spacing','text-align','white-space','vertical-align','fill','stroke','stroke-width','stroke-linecap','stroke-linejoin','stroke-dasharray'];
let drawn=0;
// Only its looks: no name, class or data that the app could take for the control itself. An id a drawing refers to within it is renamed.
function copyOf(e:Element,ids:Map<string,string>):Element|null{
 const how=getComputedStyle(e);if(how.display==='none'||how.visibility==='hidden')return null;
 const svg=e instanceof SVGElement,to=svg?e.cloneNode(false) as SVGElement:document.createElement('span');
 if(svg)for(const a of[...to.attributes]){
  if(a.name==='id')a.value=ids.get(a.value)??a.value;
  else if(a.name==='class'||a.name.startsWith('data-')||a.name.startsWith('on'))to.removeAttribute(a.name);
  else a.value=a.value.replace(/url\(["']?#([^)"']+)["']?\)/g,(all,id:string)=>ids.has(id)?`url(#${ids.get(id)})`:all).replace(/^#(.+)$/,(all,id:string)=>ids.has(id)?`#${ids.get(id)}`:all);
 }
 const wear=(on:HTMLElement|SVGElement,from:CSSStyleDeclaration)=>{for(const p of HOW)if(!(svg&&(p==='width'||p==='height')&&!(e instanceof SVGSVGElement)))on.style.setProperty(p,from.getPropertyValue(p));};
 wear(to,how);
 const before=(which:'::before'|'::after'):void=>{
  const from=getComputedStyle(e,which),said=/^"(.*)"$/.exec(from.content)?.[1];if(said===undefined||from.display==='none')return;
  const part=document.createElement('span');part.textContent=said;wear(part,from);to.append(part);
 };
 if(!svg)before('::before');
 for(const child of e.childNodes)if(child instanceof Text)to.append(child.data);else if(child instanceof Element){const c=copyOf(child,ids);if(c)to.append(c);}
 if(!svg)before('::after');
 return to;
}
const light=(colour:string):number|null=>{const n=colour.match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number);if(!n||(n[3]??1)<.5||n.length<3)return null;const most=colour.startsWith('rgb')?255:1;return(n[0]!*.3+n[1]!*.59+n[2]!*.11)/most;};
const glyphs=(e:HTMLElement):Element[]=>[...e.querySelectorAll('svg,img')].filter(s=>{const r=s.getBoundingClientRect();return r.width>4&&r.height>4&&thingAt(s)===e;});
const pictured=(e:HTMLElement):boolean=>!e.closest('.guide-step')&&(glyphs(e).length>0||e.matches('#done,.row-completion,.step-complete,.message-mark,[role=separator]'));
function picture(e:HTMLElement):HTMLElement{
 const box=document.createElement('span'),r=e.getBoundingClientRect(),whole=r.width<=52&&r.height<=52||e.matches('[role=separator]'),from=whole?e:glyphs(e)[0]!,ids=new Map<string,string>();
 for(const x of from.querySelectorAll('svg [id]'))ids.set(x.id,`drawn-${++drawn}`);
 box.className='explain-drawn';const copy=copyOf(from,ids) as HTMLElement|null;if(!copy)return box;
 for(const[p,v]of[['position','relative'],['inset','auto'],['margin','0'],['transform','none'],['flex','none']]as const)copy.style.setProperty(p,v);
 if(e.matches('[role=separator]')){copy.style.width='24px';copy.style.height='44px';copy.style.overflow='hidden';}
 box.append(copy);
 // On what it stands on, where that is not the page: a picture in white would not be seen without it.
 for(let on:Element|null=from;on;on=on.parentElement){const how=getComputedStyle(on),l=light(how.backgroundColor);if(l===null)continue;if(on!==from&&Math.abs(l-(matchMedia('(prefers-color-scheme:dark)').matches?0:1))>.2)box.style.backgroundColor=how.backgroundColor;break;}
 return box;
}
const keysOf=(e:HTMLElement):string=>{const keys=coarsePointer()?undefined:(e.matches('label')?e.querySelector('input')??e:e).dataset.keys;return keys?chordText(keys,applePlatform()):'';};
const said=({name,line}:Tip,keys=''):string=>`<strong>${esc(name)}${keys?` <kbd>${esc(keys)}</kbd>`:''}</strong>${line?`<span>${esc(line)}</span>`:''}`;

// What Help shows of the screen behind it. Made before Help covers it. shut: its list closed at first.
export function onThisScreen(shut:boolean,pick:()=>void,show:(ring:()=>void)=>void):HTMLElement{
 for(const p of document.querySelectorAll<HTMLElement>('[popover]:not([popover=manual])'))try{p.hidePopover();}catch{/* It was not open. */}
 const icons=once(things().filter(pictured)),section=document.createElement('section');section.className='explain';
 section.innerHTML=`<button type="button" class="primary" data-explain>${explainLabel()}</button>${icons.length?`<details${shut?'':' open'}><summary>On this screen</summary><ul></ul></details>`:''}`;
 section.querySelector<HTMLButtonElement>('[data-explain]')!.onclick=pick;
 for(const e of icons){
  const item=document.createElement('li'),line=document.createElement('button'),words=document.createElement('span'),whole=tipFor(e)!,tip={name:whole.name.replace(/: .*$/,''),line:whole.line},key=keyOf(e),drawing=picture(e);
  drawing.setAttribute('aria-hidden','true');line.type='button';line.dataset.explained='';words.innerHTML=said(tip);line.append(drawing,words);item.append(line);section.querySelector('ul')!.append(item);
  line.onclick=()=>show(()=>{const at=e.isConnected?e:things().find(x=>keyOf(x)===key);if(at){ringRound(at,4000);tell(`${tip.name} is ringed.`);}});
 }
 return section;
}

// ---- Press anything ---------------------------------------------------------------------------------------------------------------------
let end:(()=>void)|null=null;
export function explain(back:()=>void):void{
 end?.();
 const make=(cls:string,html='')=>{const e=document.createElement('div');e.className=cls;e.innerHTML=html;document.body.append(e);return e;};
 // The shade takes the press, so that nothing under it is touched, focused or opened by the browser itself.
 const shade=make('explain-shade'),bar=make('explain-bar',`<p id="explain-says">${explainLabel()}. It won’t actually do it.</p><span id="explain-keys" class="visually-hidden">Tab goes to the next thing, Return explains it, Escape stops.</span><button type="button">Done</button>`),card=make('explain-card'),done=bar.querySelector('button')!;
 shade.setAttribute('aria-hidden','true');bar.tabIndex=-1;bar.setAttribute('role','dialog');bar.setAttribute('aria-labelledby','explain-says');bar.setAttribute('aria-describedby','explain-keys');card.setAttribute('role','status');card.hidden=true;
 let at:HTMLElement|null=null,key='',full=false,hovered:HTMLElement|null=null;
 const under=<T>(f:()=>T):T=>{for(const e of[shade,bar])e.style.pointerEvents='none';try{return f();}finally{for(const e of[shade,bar])e.style.pointerEvents='';}};
 const hits=(a:DOMRect,b:DOMRect,room=0)=>a.left<b.right+room&&a.right>b.left-room&&a.top<b.bottom+room&&a.bottom>b.top-room;
 // As near the top as it can stand over the fewest icons, each taken as its middle 24 px, since the room round a small one can be covered.
 const placeBar=():void=>{
  const icons=under(()=>things().filter(pictured)).map(e=>{const i=e.getBoundingClientRect(),w=Math.min(24,i.width),h=Math.min(24,i.height);return new DOMRect(i.left+(i.width-w)/2,i.top+(i.height-h)/2,w,h);}),r=bar.getBoundingClientRect();let best=8,least=Infinity;
  for(let y=8;y+r.height<=innerHeight-8;y+=8){const n=icons.filter(i=>hits(new DOMRect(r.left,y,r.width,r.height),i)).length;if(n<least){least=n;best=y;}}
  bar.style.top=`${best}px`;
 };
 const placeCard=():void=>{
  if(!at||card.hidden)return;
  const b=at.getBoundingClientRect(),w=card.offsetWidth,h=card.offsetHeight,x=Math.max(8,Math.min(b.left+b.width/2-w/2,innerWidth-w-8)),y=Math.max(8,Math.min(b.top+b.height/2-h/2,innerHeight-h-8)),stop=bar.getBoundingClientRect();
  const places=[[x,b.bottom+12],[x,b.top-h-12],[b.right+12,y],[b.left-w-12,y],[x,stop.bottom+8],[x,stop.top-h-8]] as const;
  const fits=places.find(([l,t],i)=>{const r=new DOMRect(l,t,w,h);return l>=8&&t>=8&&l+w<=innerWidth-8&&t+h<=innerHeight-8&&!hits(r,stop)&&(i>3||!hits(r,b));})??places[4];
  card.style.left=`${Math.round(fits[0])}px`;card.style.top=`${Math.round(fits[1])}px`;
 };
 const hover=(e:HTMLElement|null):void=>{if(e===hovered)return;hovered?.removeAttribute('data-hovered');hovered=e;e?.setAttribute('data-hovered','');};
 // whole: with what it does, not its name alone, which is what a key that passes over it gives.
 const show=(e:HTMLElement,whole:boolean):void=>{at=e;key=keyOf(e);full=whole;const tip=tipFor(e)!;ringRound(e);card.innerHTML=said(whole?tip:{name:tip.name,line:''},whole?keysOf(e):'');card.hidden=false;placeCard();};
 const stop=():void=>{takeEvents(null);clearInterval(watch);removeEventListener('resize',moved);hover(null);unring();for(const e of[shade,bar,card])e.remove();end=null;back();};
 const moved=():void=>{placeBar();placeCard();};
 const go=(by:number):void=>{
  const list=under(()=>once(things())),i=at?list.findIndex(e=>keyOf(e)===key):by>0?-1:list.length,to=list[i+by];
  if(to){bar.focus();show(to,false);}else{at=null;unring();card.hidden=true;done.focus();}
 };
 // A finger that comes down just beside a small control means it.
 const pressed=(x:number,y:number,touch:boolean):HTMLElement|null=>under(()=>{for(const[dx,dy]of touch?[[0,0],[0,-10],[0,10],[-10,0],[10,0]]:[[0,0]]){const e=thingAt(document.elementFromPoint(x+dx!,y+dy!));if(e)return e;}return null;});
 // Where the finger came down. A tap is taken as it ends, not from the click after it, which a browser gives to the nearest control, or not at all.
 let finger:{x:number;y:number}|null=null;
 const ask=(on:Element|null,{x,y}:{x:number;y:number},touch:boolean):void=>{
  if(bar.contains(on)){if(done.contains(on))stop();return;}
  // A screen reader presses the control itself, not what is over it.
  const thing=on===shade?pressed(x,y,touch):thingAt(on);if(thing)show(thing,true);else stop();
 };
 const take=(e:Event):void=>{
  if(e instanceof KeyboardEvent){
   if(e.type!=='keydown')return;
   // The browser's own keys, such as those that reload the page or make it larger, are left to it.
   if(!(e.metaKey||e.ctrlKey))e.preventDefault();
   if(e.metaKey||e.ctrlKey||e.altKey)return;
   if(e.key==='Escape')stop();
   else if(e.key==='Tab')go(e.shiftKey?-1:1);
   else if(e.key==='ArrowDown'||e.key==='ArrowRight')go(1);
   else if(e.key==='ArrowUp'||e.key==='ArrowLeft')go(-1);
   else if(e.key==='Enter'||e.key===' '){if(document.activeElement===done)stop();else if(at)show(at,true);}
   return;
  }
  const target=e.target instanceof Element?e.target:null;
  if(e.type==='touchstart'){const t=(e as TouchEvent).touches[0];finger=t?{x:t.clientX,y:t.clientY}:null;}
  if(e.type==='touchend'){
   const t=(e as TouchEvent).changedTouches[0],from=finger;finger=null;e.preventDefault();
   if(from&&t&&Math.hypot(t.clientX-from.x,t.clientY-from.y)<12)ask(document.elementFromPoint(from.x,from.y),from,true);return;
  }
  // A message shows its buttons under a mouse, so that they too can be asked about.
  if(e.type==='pointermove'){const p=e as PointerEvent;if(p.pointerType==='mouse')hover(under(()=>document.elementFromPoint(p.clientX,p.clientY)?.closest<HTMLElement>('.conversation-message')??null));return;}
  if(e.type.startsWith('touch')||e.type==='wheel'||e.type.startsWith('pointer'))return;
  e.preventDefault();if(e.type!=='click'||!target)return;
  ask(target,{x:(e as MouseEvent).clientX,y:(e as MouseEvent).clientY},false);
 };
 // A redraw puts a new control in the old one's place; a sheet the app opens itself ends this.
 const watch=setInterval(()=>{
  if(document.querySelector('dialog[open]')){stop();return;}
  if(at&&!at.isConnected){const b=card.getBoundingClientRect(),again=under(things).find(e=>keyOf(e)===key);if(again&&b.width)show(again,full);else{at=null;unring();card.hidden=true;}}
 },250);
 end=stop;takeEvents(take);addEventListener('resize',moved);placeBar();bar.focus({preventScroll:true});
}
