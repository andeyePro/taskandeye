import{resizeBox}from'./scroll-keeper';

const CONTROL='button,summary,a[href],select,label,textarea,input:not([type=hidden]),[role=button],[role=menuitem],[role=menuitemradio],[role=option],[role=tab]',FIELD='textarea,input,select,[contenteditable=true]';
// An answer that comes later than this is not taken for the press's: other work may have failed since.
const FRESH_MS=20_000;
// within: the ids of all it stood in, innermost first, as a menu that closes may be drawn again at once.
type Pressed={el:HTMLElement;again:readonly string[];within:readonly string[];at:number;own:boolean};
let pressed:Pressed|null=null,line:{box:HTMLElement;from:Pressed;watch:MutationObserver}|null=null;
const seen=(e:Element|null|undefined):boolean=>e instanceof HTMLElement&&e.isConnected&&e.getClientRects().length>0;
function selectorsOf(e:HTMLElement):string[]{
 if(e.id)return['#'+CSS.escape(e.id)];
 const names=[...e.attributes].filter(a=>a.value&&(a.name.startsWith('data-')&&!a.name.startsWith('data-keys')||['aria-label','name','value'].includes(a.name))).map(a=>`[${a.name}="${CSS.escape(a.value)}"]`);
 return names.length?[names.join(''),...names].map(n=>e.localName+n):[];
}
const idsOver=(e:Element):string[]=>{const ids:string[]=[];for(let up=e.parentElement;up;up=up.parentElement)if(up.id)ids.push(up.id);return ids;};
const press=(el:HTMLElement,own:boolean):Pressed=>({el,again:selectorsOf(el),within:idsOver(el),at:Date.now(),own});
// Where the control is now; or, where its menu or sheet has closed, what opens that, or what opens that.
function whereIs(p:Pressed):HTMLElement|null{
 if(seen(p.el))return p.el;
 for(const one of p.again){const found=[...document.querySelectorAll<HTMLElement>(one)].filter(seen);if(found.length===1)return found[0]!;}
 const ids=[...p.within];
 for(let i=0;i<ids.length&&i<40;i++){
  const openers=[...document.querySelectorAll<HTMLElement>(`[aria-controls~="${CSS.escape(ids[i]!)}"],[popovertarget="${CSS.escape(ids[i]!)}"]`)],shown=openers.find(seen);
  if(shown)return shown;for(const e of openers)ids.push(...idsOver(e).filter(id=>!ids.includes(id)));
 }
 return null;
}
// The control a failure now belongs to: the one given, else the last one pressed.
export function pressedNow(given?:Element|null):HTMLElement|null{
 if(given===null)return null;
 if(given&&seen(given))return given as HTMLElement;
 return pressed&&Date.now()-pressed.at<FRESH_MS?whereIs(pressed):null;
}
// Room over the message box, outside it: what is drawn in it is placed from its own edges (message-look.ts). What is read stays where it is.
function roomOver(form:HTMLElement|null,room:string):void{if(form&&form.style.marginTop!==room)resizeBox(()=>{form.style.marginTop=room;},'refused',true);}
export function clearRefused():void{
 if(!line)return;
 const {box,watch,from}=line;line=null;watch.disconnect();roomOver(document.getElementById('message-form'),'');whereIs(from)?.removeAttribute('aria-describedby');
 const back=box.contains(document.activeElement);box.remove();if(back)whereIs(from)?.focus({preventScroll:true});
}
export function sayRefused(at:HTMLElement,words:string,more:readonly (HTMLElement|undefined)[]=[]):void{
 clearRefused();
 const box=document.createElement('div'),text=document.createElement('span'),from=press(at,true);
 box.id='press-refused';box.className='press-refused';box.setAttribute('role','alert');box.popover='manual';
 (at.closest<HTMLElement>('dialog[open]')??document.body).append(box);box.showPopover();
 // Into a region that is there already, so every screen reader says it.
 text.textContent=words;box.append(text,...more.filter(e=>e!==undefined));
 if(!at.hasAttribute('aria-describedby'))at.setAttribute('aria-describedby',box.id);
 let due=0;const soon=()=>{due||=requestAnimationFrame(()=>{due=0;place();});},watch=new MutationObserver(list=>{if(list.some(m=>!box.contains(m.target)))soon();});
 watch.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','data-keyboard']});
 line={box,from,watch};place();
}
// Beside the control and inside what shows above the keyboard: under it, over it, at either side, or over the whole of the form it is in;
// the first of them that covers no field, and as few other controls as can be.
function place():void{
 if(!line)return;
 const {box,from}=line,at=whereIs(from);if(!at){clearRefused();return;}
 const host=at.closest<HTMLElement>('dialog[open]')??document.body;if(box.parentElement!==host||!box.matches(':popover-open')){host.append(box);if(!box.matches(':popover-open'))box.showPopover();}
 // The message box makes room for it over what is typed, so it covers no message either.
 const composer=at.closest<HTMLElement>('#message-form');if(composer)roomOver(composer,`${Math.ceil(box.getBoundingClientRect().height)+12}px`);
 const r=at.getBoundingClientRect(),f=at.closest('form')?.getBoundingClientRect(),b=box.getBoundingClientRect(),v=visualViewport,left=(v?.offsetLeft??0)+8,top=(v?.offsetTop??0)+8,right=left+(v?.width??innerWidth)-16,bottom=top+(v?.height??innerHeight)-16,GAP=6;
 const start=Math.min(Math.max(left,r.left),right-b.width);
 const along=Math.max(left,Math.min(r.right-b.width,right-b.width)),middle=Math.max(top,Math.min((r.top+r.bottom-b.height)/2,bottom-b.height));
 const spots:[number,number][]=[[along,r.bottom+GAP],[along,r.top-GAP-b.height],[start,r.bottom+GAP],[start,r.top-GAP-b.height],[r.left-GAP-b.width,middle],[r.right+GAP,middle],...f?[[along,f.top-GAP-b.height],[along,f.bottom+GAP]] as [number,number][]:[]];
 const cost=([x,y]:[number,number]):number=>{
  if(x<left-1||y<top-1||x+b.width>right+1||y+b.height>bottom+1)return 1000;
  const over=new Set<Element>();for(let i=0;i<=8;i++)for(let j=0;j<=2;j++)for(const e of document.elementsFromPoint(x+b.width*i/8,y+b.height*j/2)){if(box.contains(e))continue;const c=e.closest(CONTROL+',.task-title');if(c)over.add(c);break;}
  return[...over].reduce((n,c)=>n+(c===at||at.contains(c)?500:c.matches(FIELD)||c.querySelector(FIELD)?200:3),0);
 };
 if(composer&&f)spots.unshift([along,f.top-GAP-b.height]);
 const best=spots.map(s=>[cost(s),s] as const).reduce((a,c)=>c[0]<a[0]?c:a),[x,y]=best[0]<1000?best[1]:[along,Math.max(top,Math.min(r.top-GAP-b.height,bottom-b.height))];
 box.style.left=`${Math.round(x)}px`;box.style.top=`${Math.round(y)}px`;
}
if((typeof document!=='undefined')&&typeof addEventListener==='function'){
 const inside=(e:Event)=>!!line&&line.box.contains(e.target as Node);
 addEventListener('click',e=>{
  if(inside(e))return;const el=(e.target as Element).closest?.<HTMLElement>(CONTROL);if(!el)return;
  // A press one control passes on to another is still the first one's.
  if(!e.isTrusted&&pressed?.own&&Date.now()-pressed.at<100&&seen(pressed.el))return;
  clearRefused();pressed=press(el,e.isTrusted);
 },true);
 addEventListener('submit',e=>{
  const form=e.target as HTMLFormElement,by=(e as SubmitEvent).submitter??form.querySelector<HTMLElement>('[type=submit]')??form.querySelector<HTMLElement>('button:not([type=button])');
  if(!pressed||Date.now()-pressed.at>100){clearRefused();if(by&&seen(by))pressed=press(by,true);}
 },true);
 // A row that is dragged has no click.
 addEventListener('pointerdown',e=>{if(inside(e))return;const el=(e.target as Element).closest?.<HTMLElement>(CONTROL);pressed=el?press(el,true):null;
  // On a phone the box grows under the finger, so its press may never be a click.
  if(el&&line&&el!==whereIs(line.from))clearRefused();},true);
 // Enter in a form's field is a press of its button. A command by its keys belongs to what has the focus, a row or the message box, until it presses a button of its own.
 addEventListener('keydown',e=>{if(inside(e)||['Shift','Control','Alt','Meta','Tab'].includes(e.key))return;if(e.key==='Escape'||e.metaKey||e.ctrlKey||e.altKey){clearRefused();const on=document.activeElement?.closest<HTMLElement>(CONTROL);pressed=on?press(on,false):null;return;}
  const field=(e.target as Element).closest?.<HTMLElement>('textarea,input');if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&field){clearRefused();const by=field.closest('form')?.querySelector<HTMLElement>('[type=submit]')??field.closest('#outline-birth')?.querySelector<HTMLElement>('.primary');pressed=press(by&&seen(by)?by:field,true);}},true);
 addEventListener('input',e=>{if(inside(e))return;clearRefused();if((e.target as Element).matches('textarea,[contenteditable],input:not([type=checkbox],[type=radio])'))pressed=null;},true);
 const move=()=>{if(line)requestAnimationFrame(place);};
 addEventListener('scroll',move,{capture:true,passive:true});addEventListener('resize',move);globalThis.visualViewport?.addEventListener('resize',move);globalThis.visualViewport?.addEventListener('scroll',move);
}
