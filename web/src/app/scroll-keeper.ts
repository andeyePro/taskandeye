import{conversationPane,fitTaskHeading,pinTaskHeading,taskPane,taskScroller}from'../ui';

// CLEAR: the last message stops this far above the message box: clear of its line on a phone, and with room under it for its buttons
// where a pointer shows them.
const NEAR_END=24,CLEAR=globalThis.matchMedia?.('(hover:hover)').matches?36:8,TYPING=3000,LOG_KEY='taskandeye-scroll-log-v1';
const now=():number=>Date.now();
const reduced=():boolean=>matchMedia('(prefers-reduced-motion: reduce)').matches;

// The recorder: the last 200 events as sizes, times, reasons and ids cut to four characters. Never text.
let logging=false;const ring:string[]=[];
function scrollLogSwitch():boolean{
 try{const m=/^#scroll-log=(on|off)$/.exec(location.hash);if(m){localStorage.setItem(LOG_KEY,m[1]);history.replaceState(null,'',location.pathname+location.search);}
  logging=localStorage.getItem(LOG_KEY)==='on';}catch{logging=false;}
 return logging;
}
export const scrollLogOn=():boolean=>logging;
export function toggleScrollLog():void{
 logging=!logging;try{localStorage.setItem(LOG_KEY,logging?'on':'off');}catch{}
 message(logging?'Scroll log on':'Scroll log off');
}
const short=(id:string|null|undefined):string=>id?id.slice(0,4):'-';
let run:{from:number;to:number;count:number;at:number;rest:string;line:number}|null=null;
function note(kind:string,data:Record<string,string|number|boolean|null|undefined>={}):void{
 if(!logging)return;
 const at=Math.round(performance.now()),text=(d:typeof data)=>Object.entries(d).map(([k,v])=>v===undefined?'':` ${k}=${typeof v==='number'?Math.round(v):v}`).join('');
 if(kind==='UNEXPECTED'&&run&&run.line>=0){const rest={...data};delete rest.from;delete rest.to;run.to=Number(data.to);run.count++;run.rest=text(rest);ring[run.line]=`${run.at} UNEXPECTED ×${run.count} from=${Math.round(run.from)} to=${Math.round(run.to)} over ${at-run.at} ms${run.rest}`;return;}
 if(kind==='UNEXPECTED')run={from:Number(data.from),to:Number(data.to),count:1,at,rest:'',line:ring.length};else if(kind!=='place')run=null;
 ring.push(`${at} ${kind}${text(data)}`);
 if(ring.length>400){ring.shift();if(run)run.line--;}
}
function scrollLogText():string{
 const view=window.visualViewport;
 return [`Task&I scroll log · ${new Date().toISOString()} · ${innerWidth}x${innerHeight} vv ${Math.round(view?.width??0)}x${Math.round(view?.height??0)} · standalone ${matchMedia('(display-mode: standalone)').matches} · ${navigator.userAgent}`,...ring].join('\n');
}
export function copyScrollLog():void{
 const text=scrollLogText();
 try{void navigator.clipboard.writeText(text).then(()=>message('Scroll log copied. Paste it into a message.'),()=>showLog(text));}
 catch{showLog(text);}
}
function showLog(text:string):void{
 const sheet=document.createElement('dialog');sheet.className='b-sheet scroll-log-sheet';sheet.setAttribute('aria-label','Scroll log');
 const field=document.createElement('textarea');field.readOnly=true;field.value=text;field.rows=12;
 const close=document.createElement('button');close.type='button';close.textContent='Close';close.onclick=()=>sheet.close();
 sheet.onclose=()=>sheet.remove();sheet.append(field,close);document.body.append(sheet);sheet.showModal();field.select();
}
// #scroll-log=on|off, opened at load or tapped as a link inside the Home Screen app, whose storage is its own.
function switchLog(): void{const was=logging;scrollLogSwitch();if(logging!==was)message(logging?'Scroll log on. Settings has Copy scroll log.':'Scroll log off.');}

let touching=0,inputAt=0,userScrollAt=0,typedAt=0,touchEndAt=0,flung=false;
// A scroll the finger left going (iOS momentum) runs on after the touch ends: nothing is written into it.
const flinging=():boolean=>flung&&now()-userScrollAt<150;
const composer=():HTMLElement|null=>document.getElementById('message-draft');
const typing=():boolean=>document.activeElement===composer()&&now()-typedAt<TYPING;
const typingField=():boolean=>!!document.activeElement?.matches('textarea,[contenteditable=""],[contenteditable=true],input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=file],[type=range],[type=color])');
const roomy={portrait:0,landscape:0};
const turned=():'portrait'|'landscape'=>matchMedia('(orientation: landscape)').matches?'landscape':'portrait';
const keyboard=():boolean=>{
 const v=window.visualViewport;if(!v||v.scale>1)return false;
 const typing=typingField(),side=turned();
 if(!typing)roomy[side]=Math.max(roomy[side],Math.round(v.height));
 return innerHeight-v.height>40||typing&&roomy[side]>0&&roomy[side]-v.height>40;
};
const markKeyboard=():void=>{document.documentElement.toggleAttribute('data-keyboard',keyboard());};

// The pane and what of it shows: under the pinned heading, above the pinned box.
export const pane=():HTMLElement|null=>document.querySelector('.focus')?.getClientRects().length?conversationPane():null;
// pinned: where the heading ends once pinned, for a place mid-conversation restored from the pane's top, where the heading still
// sits under the trail (a phone's list tapped back to the task, webkit 390 in conversation-scroll-beta-browser.mjs).
function shownArea(p:HTMLElement,pinned=false):{top:number;bottom:number}{
 const page=p===document.scrollingElement,view=window.visualViewport,r=page?{top:view?.offsetTop??0,bottom:(view?.offsetTop??0)+(view?.height??innerHeight)}:p.getBoundingClientRect();
 const head=document.querySelector<HTMLElement>('.focus>.task-heading'),form=document.querySelector<HTMLElement>('.focus>#message-form'),style=head&&getComputedStyle(head);
 const end=head&&style?.position==='sticky'?pinned?(page?r.top:r.top+p.clientTop+(parseFloat(getComputedStyle(p).paddingTop)||0))+(parseFloat(style.top)||0)+head.offsetHeight:head.getBoundingClientRect().bottom:null;
 const top=end===null?r.top:Math.max(r.top,end);
 const bottom=!form?r.bottom:getComputedStyle(form).position==='sticky'?Math.min(r.bottom,form.getBoundingClientRect().top-CLEAR):p.contains(form)?r.bottom:r.bottom-CLEAR;
 return {top,bottom};
}
// Hidden (app/panels.ts), the messages hold no place: the notes have the pane to themselves.
const messagesHidden=():boolean=>!!document.querySelector('.layout[data-show=notes]');
const cards=():HTMLElement[]=>messagesHidden()?[]:[...document.querySelectorAll<HTMLElement>('#conversation-messages>article')];
// A done conversation's line is a row too, apart from its first message (conversation.ts threadLine).
const cardId=(card:HTMLElement):string=>card.dataset.message??card.dataset.connectionReply??card.dataset.help??(card.dataset.threadLine===undefined?'':'line:'+card.dataset.threadLine);
const byId=(list:HTMLElement[],id:string|null):HTMLElement|undefined=>id===null?undefined:list.find(c=>cardId(c)===id);
// The messages folded into a line are known already: opened, or shown again as a reply reopens their conversation, they are
// not new.
const knownOf=(list:HTMLElement[]):Set<string>=>new Set(list.flatMap(c=>[cardId(c),...c.dataset.folded?.split(' ')??[]]));
const boxInFlow=():boolean=>{const form=document.querySelector<HTMLElement>('.focus>#message-form');return !!form&&!!pane()?.contains(form)&&getComputedStyle(form).position!=='sticky';};
const maxTop=(p:HTMLElement):number=>Math.max(0,p.scrollHeight-p.clientHeight);

const GLIDE_MS=300;
let expected:{top:number;until:number}|null=null,smoothUntil=0,lastTop=0,glide=0,glideTop:number|null=null,glideOver=false,glideEnd=0;
function write(p:HTMLElement,top:number,reason:string,smooth=false):void{
 const from=p.scrollTop,to=Math.max(0,Math.min(maxTop(p),top));
 if(Math.abs(to-from)<0.5)return;
 note('scroll',{r:reason,from,to,sh:p.scrollHeight,ch:p.clientHeight,smooth});
 const id=++glide;
 if(smooth&&!reduced()){
  const start=performance.now(),end=glideEnd>start?glideEnd:start+GLIDE_MS;glideEnd=end;smoothUntil=now()+(end-start)+150;
  const step=(at:number):void=>{
   if(id!==glide||!p.isConnected)return;
   const k=Math.min(1,Math.max(0,(at-start)/(end-start))),was=p.scrollTop;p.scrollTop=from+(to-from)*(1-(1-k)**3);
   // A last step that moved nothing brings no scroll event to end the watch.
   glideOver=k>=1;glideTop=glideOver&&p.scrollTop===was?null:p.scrollTop;
   if(k<1)requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
 }
 else{expected={top:to,until:now()+400};glideTop=null;p.scrollTop=to;}
}
// A row that opened or closed above the panes (a phone's notice, app/dom.ts) moved them down or up by `by`: each scrolls as
// much, so what it shows stays where it was on screen. A pane at its top stays there: its start, the title or first row, is
// what is read, and a row opening above it only nudges it down.
// Taken before the row changes, and moved from where each pane was then: a row closing makes the panes taller, and the browser
// has already moved one at its end up by as much.
export function shiftPanes():(by:number)=>void{
 const tops=new Map([pane(),document.querySelector<HTMLElement>('nav[aria-label="Task outline"]')].flatMap(p=>p?[[p,p.scrollTop] as const]:[]));
 return by=>{for(const [p,top] of tops)if(p.getClientRects().length&&now()>=smoothUntil&&(by<0||top>0))write(p,top+by,'notice-row');};
}

type Anchor={id:string;offset:number};
type Place={kind:'opening'}|{kind:'top'}|{kind:'end';last:string|null;gap:number;max:boolean}|{kind:'read';anchors:Anchor[];top:number}|{kind:'field';id:string;top:number};
let place:Place|null=null,known=new Set<string>(),unseen:string|null=null,revealing:string|null=null;
// Why the keeper holds what it holds, with the numbers, for the log.
function placeData():Record<string,string|number|boolean>{
 const p=pane(),base={top:p?.scrollTop??0,max:p?maxTop(p):0};
 if(!place)return base;
 if(place.kind==='end')return {...base,k:'end',last:short(place.last),gap:place.gap,atMax:place.max};
 if(place.kind==='read')return {...base,k:'read',id:short(place.anchors[0]?.id),off:place.anchors[0]?.offset??0,n:place.anchors.length};
 return {...base,k:place.kind};
}
let told='';
function capture():void{judge();if(!logging)return;const d=placeData(),key=`${d.k}${d.id??d.last??''}`;if(key!==told){told=key;note('place',d);}}
function judge():void{
 const p=pane();if(!p)return;
 boxRoom();
 lastTop=p.scrollTop;
 if(place?.kind==='opening')return;
 const list=cards(),area=shownArea(p),top=p.scrollTop,max=maxTop(p);
 known=knownOf(list);
 if(messagesHidden()){place=top<=0?{kind:'top'}:{kind:'read',anchors:[],top};return;}
 if(unseen){const c=byId(list,unseen);if(!c||c.getBoundingClientRect().top<area.bottom)hidePill();}
 const field=document.activeElement,form=field instanceof HTMLElement?field.closest<HTMLElement>('#message-form'):null;
 if(field instanceof HTMLTextAreaElement&&field.id&&p.contains(field)&&(form&&getComputedStyle(form).position!=='sticky')){const r=field.getBoundingClientRect();if(r.bottom>area.top&&r.top<area.bottom){place={kind:'field',id:field.id,top:r.top};return;}}
 // At the end: the last message's end shows (what trails it, hidden under the box, does not count).
 const last=list.at(-1),lastBottom=last?.getBoundingClientRect().bottom;
 if(lastBottom!==undefined?lastBottom<=area.bottom+NEAR_END&&(!boxInFlow()||top>=max-NEAR_END):top>=max-1){place={kind:'end',last:last?cardId(last):null,gap:lastBottom===undefined?0:area.bottom-lastBottom,max:top>=max-1};return;}
 if(top<=0){place={kind:'top'};return;}
 // Held from the pinned heading's bottom, so the heading opening for its title, or folding, never covers what is read.
 const shown=list.filter(c=>{const r=c.getBoundingClientRect();return r.bottom>area.top&&r.top<area.bottom;});
 place={kind:'read',anchors:(shown.length?shown:list.filter(c=>c.getBoundingClientRect().bottom>area.top).slice(0,1)).map(c=>({id:cardId(c),offset:c.getBoundingClientRect().top-area.top})),top};
}
// R1: the last message's bottom just above the box, or its top under the heading when it is taller than what shows.
function openAt(p:HTMLElement,reason:string):void{
 const from=p.scrollTop;
 for(let pass=0;pass<2;pass++){
  const last=cards().at(-1);
  if(!last){write(p,0,reason);}
  // Where the box is in the flow after the conversation (a computer), its end shows the box too.
  else{const area=shownArea(p),r=last.getBoundingClientRect(),form=document.querySelector<HTMLElement>('.focus>#message-form'),flow=boxInFlow();
   write(p,r.height>area.bottom-area.top-(flow?form!.offsetHeight:0)?p.scrollTop+r.top-area.top:flow?maxTop(p):p.scrollTop+r.bottom-area.bottom,reason);}
  // The heading shrinks to one line once scrolled, which moves everything under it: placed again, in the same task.
  const before=document.querySelector('.focus>.task-heading')?.getBoundingClientRect().height;pinTaskHeading();
  if(document.querySelector('.focus>.task-heading')?.getBoundingClientRect().height===before)break;
 }
 lastTop=p.scrollTop;known=knownOf(cards());
 if(Math.abs(p.scrollTop-from)>=0.5)quietLater();
}
let quiet:ReturnType<typeof setTimeout>|undefined;
function quietLater():void{clearTimeout(quiet);quiet=setTimeout(()=>{if(place?.kind==='opening')settle('quiet');},1500);}
// R4: from the first new message's start, as far as the last new one's end.
function reveal(p:HTMLElement,first:HTMLElement,last:HTMLElement,reason:string):void{
 const area=shownArea(p),start=first.getBoundingClientRect().top-area.top,end=last.getBoundingClientRect().bottom-area.bottom;
 revealing=cardId(first);write(p,p.scrollTop+Math.max(0,Math.min(start,end)),reason,true);
}
let sentId:string|null=null;
export function justSent(id:string):void{sentId=id;note('sent',{id:short(id)});}
function showSent(p:HTMLElement):void{
 const c=sentId===null?undefined:byId(cards(),sentId);if(!c)return;
 const area=shownArea(p),r=c.getBoundingClientRect(),room=area.bottom-area.top;
 write(p,p.scrollTop+(r.height>room||r.top<area.top?r.top-area.top:r.bottom>area.bottom?r.bottom-area.bottom:0),'sent');
 const now=c.getBoundingClientRect();
 if(now.top>=area.top-1&&(now.bottom<=area.bottom+1||Math.abs(now.top-area.top)<=1)){note('sent-shown',{id:short(sentId)});sentId=null;}
 capture();
}
function restore(reason:string,asked=false):void{fitTaskHeading();restorePlace(reason,asked);const p=pane();if(p&&sentId!==null&&place?.kind!=='opening')showSent(p);}
function restorePlace(reason:string,asked:boolean):void{
 const p=pane();if(!p||!place)return;
 // A finger on the glass, or the fling it left, is in charge; a bounce at either end is its.
 if(!asked&&(touching||flinging())){capture();return;}
 if(place.kind==='opening'){openAt(p,'open:'+reason);return;}
 const list=cards(),seen=knownOf(list),fresh=list.filter(c=>c.dataset.threadLine===undefined&&!known.has(cardId(c))),gone=[...known].filter(id=>!id.startsWith('line:')&&!seen.has(id)).length,arrived=pressed?[]:fresh.slice(Math.min(gone,fresh.length)),area=shownArea(p);
 if(now()<smoothUntil){const c=revealing?byId(list,revealing):undefined;if(c){reveal(p,c,list.at(-1)!,'reveal-again:'+reason);return;}
  const s=seeking?byId(list,seeking.id):undefined;if(s){smoothUntil=0;write(p,p.scrollTop+toShow(p,s,seeking!.block),'seek-again:'+reason);}
  capture();return;}
 if(place.kind==='top')write(p,0,'top:'+reason);
 else if(place.kind==='field'){const f=document.getElementById(place.id);if(f)write(p,p.scrollTop+f.getBoundingClientRect().top-place.top,'field:'+reason);}
 else if(place.kind==='read'){const hit=place.anchors.map(a=>({a,c:byId(list,a.id)})).find(x=>x.c);write(p,hit?p.scrollTop+hit.c!.getBoundingClientRect().top-shownArea(p,true).top-hit.a.offset:place.top,'read:'+reason);}
 else if(boxInFlow()){
  // A computer: the end includes the box after the conversation; a new message is not passed beyond its start.
  write(p,maxTop(p),'end-flow:'+reason);
  const first=arrived[0];if(first&&first.getBoundingClientRect().top<area.top)write(p,p.scrollTop+first.getBoundingClientRect().top-area.top,'arrival-start:'+reason);
 }
 else{
  const last=byId(list,place.last)??(gone?list[list.length-1-arrived.length]:undefined);
  if(place.max&&!arrived.length)write(p,maxTop(p),'end:'+reason);
  else if(last)write(p,p.scrollTop+last.getBoundingClientRect().bottom-(area.bottom-place.gap),'end-glue:'+reason);
  if(arrived.length&&!typing()&&!touching){reveal(p,arrived[0]!,arrived.at(-1)!,'arrival:'+reason);return;}
 }
 if(arrived.length&&place.kind!=='field')showPill(cardId(arrived[0]!));
 capture();
}

// "New message ↓": above the box, until the message shows or is pressed.
function showPill(id:string):void{unseen??=id;note('pill',{id:short(unseen)});placePill();}
function hidePill():void{unseen=null;document.getElementById('new-message')?.remove();}
function placePill():void{
 if(!unseen)return;
 const host=document.querySelector('.focus>#message-form')??document.querySelector('.focus');if(!host)return;
 let pill=document.getElementById('new-message') as HTMLButtonElement|null;
 if(!pill){pill=document.createElement('button');pill.id='new-message';pill.type='button';pill.className='new-message';pill.textContent='New message ↓';
  pill.onclick=()=>{const p=pane(),list=cards(),c=byId(list,unseen);hidePill();if(p&&c){userScrollAt=now();reveal(p,c,list.at(-1)!,'pill');}};}
 if(pill.parentElement!==host)host.prepend(pill);
}

// Content and the pane resizing (a photo decoded, the To line, the keyboard, the box growing) keep the place in the same
// frame: ResizeObserver runs after layout and before paint.
const resized=typeof ResizeObserver==='function'?new ResizeObserver(()=>{if(place)restore('resize');}):null;
function observe():void{
 if(!resized)return;resized.disconnect();
 const p=pane(),box=p===document.scrollingElement?document.querySelector<HTMLElement>('.focus'):p;if(!box)return;
 resized.observe(box);for(const child of box.children)resized.observe(child);
 const list=document.getElementById('conversation-messages');if(list)resized.observe(list);
}

export function openTask(reason:string):void{
 const p=pane();if(!p)return;hidePill();revealing=null;
 place={kind:'opening'};sentId=null;note('open',{r:reason,n:cards().length});openAt(p,'open:'+reason);quietLater();observe();
}
let renderTop:number|null=null;
export function beforeRender():void{renderTop=pane()?.scrollTop??null;if(place?.kind!=='opening')capture();}
export function afterRender(reason:string):void{
 
 const p=pane();note('render',{r:reason,n:cards().length,kb:keyboard(),f:short(document.activeElement?.id),top:p?.scrollTop,sh:p?.scrollHeight,ch:p?.clientHeight});
 if(p&&renderTop!==null&&Math.abs(p.scrollTop-renderTop)>=0.5)write(p,renderTop,'render-held');renderTop=null;
 restore(reason);placePill();observe();
}
// A task left for the outline on a phone comes back where it was (R3), or opens (R1) when it is not the same task.
export function paneShown(same:boolean):void{if(same&&place)restore('pane');else openTask('pane');}
// Back and Forward (task-history.ts): where the task was read when it was left, kept per history entry. Still opening (never
// touched) comes back opening (R1).
export type KeptPlace=Place;
export function leavingPlace():KeptPlace|null{if(!pane())return null;capture();return place;}
export function returnTo(kept:KeptPlace,reason:string):void{
 const p=pane();
 if(p&&kept.kind==='opening'){openTask(reason);return;}
 // A send not yet shown belongs to the step before: the place returned to wins over it.
 hidePill();revealing=null;smoothUntil=0;sentId=null;place=kept;known=knownOf(cards());note('return',{r:reason,kind:kept.kind});
 if(!p)return;
 for(let pass=0;pass<2;pass++){
  const before=document.querySelector('.focus>.task-heading')?.getBoundingClientRect().height;restore('return:'+reason,true);pinTaskHeading();
  if(document.querySelector('.focus>.task-heading')?.getBoundingClientRect().height===before)break;
 }
 observe();
}
function toShow(p:HTMLElement,target:HTMLElement,block:'center'|'nearest'):number{
 const area=shownArea(p),r=target.getBoundingClientRect(),room=area.bottom-area.top;
 return block==='center'?r.top-area.top-(room-r.height)/2:r.top<area.top?r.top-area.top:r.bottom>area.bottom?Math.min(r.top-area.top,r.bottom-area.bottom):0;
}
let seeking:{id:string;block:'center'|'nearest'}|null=null;
export function revealContent(target:HTMLElement,block:'center'|'nearest',reason:string):void{
 
 const p=taskScroller(target)??pane()??taskPane();if(!p)return;if(p!==pane()){write(p,p.scrollTop+toShow(p,target,block),'reveal:'+reason);return;}settle('reveal');
 const card=target.closest<HTMLElement>('#conversation-messages>article');seeking=card?{id:cardId(card),block}:null;
 // Smooth on a phone, as before: what was under a still finger (or an emulated pointer) is not swapped in a frame.
 write(p,p.scrollTop+toShow(p,target,block),'reveal:'+reason,!matchMedia('(min-width:760px)').matches);
 capture();
}
// The task's own top: beside the conversation, that is another box, and the conversation stays where it is read.
export function toTop(reason:string):void{const p=taskPane();if(!p)return;if(p===pane())settle(reason);write(p,0,reason,true);}
export function pageToTop(reason:string):void{const page=document.scrollingElement;if(page&&page.scrollTop>0){note('page-scroll',{r:reason,from:page.scrollTop,to:0});page.scrollTop=0;}}
export function pageToTask(reason:string):void{return;}
// Focus in the pane never scrolls it: the box is always in view, and a field elsewhere is revealed only when asked.
export function focusField(field:HTMLElement|null|undefined,reason:string,show?:'nearest'):void{
 if(!field)return;note('focus-call',{r:reason,id:short(field.id)});field.focus({preventScroll:true});
 if(show)revealContent(field,show,reason);
}
let pressed=false;
export function holdStill(element:Element|null,mutate:()=>void,reason='hold',after?:()=>Element|null):void{
 // An element a redraw has already taken out of the document is no measure: none is held.
 const p=pane(),before=element?.isConnected?element.getBoundingClientRect().top:undefined;
 pressed=true;try{mutate();}finally{pressed=false;}
 const held=after?after():element;
 if(!p||before===undefined||!held?.isConnected){if(p)restore(reason);return;}
 write(p,p.scrollTop+held.getBoundingClientRect().top-before,reason);capture();observe();
}
// The same for the task's notes, which beside the conversation are in a pane of their own (app/notes-view.ts).
export function holdNotes(notes:Element,element:Element|null,mutate:()=>void,after:()=>Element|null):void{
 const p=taskScroller(notes);if(p===pane()){holdStill(element,mutate,'notes',after);return;}
 const before=element?.getBoundingClientRect().top;mutate();const held=after();
 if(p&&before!==undefined&&held?.isConnected)write(p,p.scrollTop+held.getBoundingClientRect().top-before,'notes');
}
// Notes or messages hidden or shown (panels.ts): what is read stays where it is, in whichever box now scrolls it; messages just brought
// back open at the last one (R1).
export function panesChanged(mutate:()=>void,messagesBack:boolean):void{
 if(place?.kind!=='opening')capture();
 mutate();
 if(messagesBack)openTask('panels');else{restore('panels',true);observe();}
 pinTaskHeading();
}
let boxHeld=false,boxAt=0;
export function resizeBox(apply:()=>void,reason:string,owned:boolean):void{
 const p=pane();if(owned&&p&&place?.kind!=='opening')capture();
 const field=place?.kind==='field'&&place.id==='message-draft'?composer():null,before=field?.getBoundingClientRect().bottom;
 apply();boxAt=now();
 if(p&&field&&before!==undefined){write(p,p.scrollTop+field.getBoundingClientRect().bottom-before,'box:'+reason);capture();}
 else restore('box:'+reason,owned);
 boxRoom();
}
export function boxDrag(on:boolean,height:number):void{boxHeld=on;boxAt=now();note(on?'box-drag':'box-drop',{h:height});}
// Focus back on a line after a tick, a toggle or Archive, never scrolling.
export function refocus(element:HTMLElement|null|undefined,reason='refocus'):void{focusField(element,reason);}
// Not while the pane is hidden (a phone showing the list): with nothing captured, "top" would send it to its top on return.
function settle(why:string):void{if(place?.kind==='opening'&&pane()){note('settled',{r:why});place={kind:'top'};capture();}}

type Keep=readonly [Element|null|undefined,(root:ParentNode)=>Element|null,boolean];
type Kept={live:Element[];made:Element[];whole:boolean};
export function paintKeeping(host:HTMLElement,html:string,keeps:readonly (Keep|null|undefined|false)[],forget:(element:Element)=>void,place=true):Element[]{
 const fresh=document.createElement('template');fresh.innerHTML=html;
 const held=place?pane():null,heldTop=held?.scrollTop??0,beside=place?taskPane():null,besideTop=beside?.scrollTop??0;
 const chain=([element,find,whole]:Keep):Kept|null=>{
  const twin=element&&host.contains(element)?find(fresh.content):null;
  if(!element||!twin)return null;
  const live:Element[]=[],made:Element[]=[];
  for(let e:Element|null=element;e&&e!==host;e=e.parentElement)live.unshift(e);
  for(let e:Element|null=twin;e;e=e.parentElement)made.unshift(e);
  return live.length!==made.length||live.some((e,i)=>e.tagName!==made[i]!.tagName)?null:{live,made,whole};
 };
 const before=(a:Node,b:Node)=>!!(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING);
 const parts=(a:Kept,b:Kept):boolean=>{
  let i=0;while(i<a.live.length&&i<b.live.length&&a.live[i]===b.live[i]&&a.made[i]===b.made[i])i++;
  return i<a.live.length&&i<b.live.length&&a.live[i]!==b.live[i]&&a.made[i]!==b.made[i]&&before(a.live[i]!,b.live[i]!)===before(a.made[i]!,b.made[i]!);
 };
 const chains:Kept[]=[];
 for(const keep of keeps){const c=keep?chain(keep):null;if(c&&chains.every(k=>parts(k,c)))chains.push(c);}
 if(!chains.length){host.innerHTML=html;return [];}
 graft(host,fresh.content,chains,0,forget);
 note('paint',{kept:chains.map(c=>c.whole?short(c.live.at(-1)!.id):'pane').join(','),from:heldTop,top:held?.scrollTop,sh:held?.scrollHeight});
 if(held?.isConnected&&Math.abs(held.scrollTop-heldTop)>=0.5)write(held,heldTop,'paint-held');
 if(beside!==held&&beside?.isConnected&&Math.abs(beside.scrollTop-besideTop)>=0.5)write(beside,besideTop,'paint-held');
 return chains.map(c=>c.live.at(-1)!);
}
function graft(into:Element,from:ParentNode,chains:readonly Kept[],depth:number,forget:(element:Element)=>void):void{
 const kept=[...new Set(chains.map(c=>c.live[depth]!))].sort((a,b)=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1),twins=kept.map(k=>chains.find(c=>c.live[depth]===k)!.made[depth]!);
 const runs:Node[][]=[[]];
 for(const node of [...from.childNodes])if(twins.includes(node as Element))runs.push([]);else runs.at(-1)!.push(node);
 const old=[...into.childNodes].filter(node=>!kept.includes(node as Element));
 kept.forEach((k,i)=>k.before(...runs[i]!));kept.at(-1)!.after(...runs.at(-1)!);for(const node of old)node.remove();
 kept.forEach((k,i)=>{
  const twin=twins[i]!,mine=chains.filter(c=>c.live[depth]===k),last=mine.find(c=>c.live.length-1===depth);
  if(!last||!last.whole){
   for(const a of [...k.attributes])if(!twin.hasAttribute(a.name))k.removeAttribute(a.name);
   for(const a of [...twin.attributes])if(k.getAttribute(a.name)!==a.value)k.setAttribute(a.name,a.value);
  }
  forget(k);
  if(last&&!last.whole){const was=[...k.childNodes];k.append(...twin.childNodes);for(const node of was)node.remove();}
  else if(!last)graft(k,twin,mine,depth+1,forget);
 });
}

// A field in the pane other than the box (Edit message, Next step, a tag) that the keyboard now covers: iOS panned to it,
// the app followed the pan and shrank, so it is shown once, nearest, per focus. Never under a finger or a fling.
let lifted:Element|null=null;
function liftFocused():void{
 const field=document.activeElement,p=pane();
 if(!p||!(field instanceof HTMLElement)||field===composer()||field===lifted||!p.contains(field)||!field.matches('input,textarea,select,[contenteditable]'))return;
 if(touching||flinging())return;
 lifted=field;const area=shownArea(p),r=field.getBoundingClientRect();
 if(r.top<area.top)write(p,p.scrollTop+r.top-area.top,'keyboard');else if(r.bottom>area.bottom)write(p,p.scrollTop+Math.min(r.top-area.top,r.bottom-area.bottom),'keyboard');
 capture();
}
// How far up from the bottom of the window the message box reaches (with the keyboard, when it is up), so a notice floats
// above the box instead of over what is typed (conversation-beta.css).
function boxRoom():void{
 // Only where the box reaches the notice's place at the bottom: a box higher up, in a short conversation on a computer, leaves it there.
 const form=document.querySelector<HTMLElement>('.focus>#message-form'),r=form?.getClientRects().length?form.getBoundingClientRect():null;
 const room=`${r&&r.bottom>innerHeight-64?Math.max(0,Math.round(innerHeight-r.top)):0}px`,style=document.documentElement.style;
 if(style.getPropertyValue('--box-room')!==room)style.setProperty('--box-room',room);
}
let resting:ReturnType<typeof setTimeout>|undefined;
function restLater():void{clearTimeout(resting);resting=setTimeout(rest,200,'quiet');}
function rest(why:string):void{if(touching){restLater();return;}clearTimeout(resting);capture();note('rest',{e:why,...placeData()});}
let undoneAt=0,creptAt=0;
function onPaneScroll():void{
 const p=pane();if(!p)return;
 const top=p.scrollTop,t=now();
 if(expected&&t<expected.until&&Math.abs(top-expected.top)<=1.5){expected=null;capture();return;}
 if(glideTop!==null&&Math.abs(top-glideTop)<=1.5){if(glideOver)glideTop=null;capture();return;}
 if(boxHeld||t-boxAt<300){capture();return;}
 if(touching||t-inputAt<700||t-userScrollAt<150){if(t-userScrollAt>300)note('user-scroll',{top});userScrollAt=t;flung=!!touching||t-touchEndAt<2000;revealing=null;seeking=null;sentId=null;smoothUntil=0;glide++;glideTop=null;glideEnd=0;settle('scroll');capture();restLater();return;}
 if(t<smoothUntil){smoothUntil=Math.max(smoothUntil,t+150);capture();return;}
 // Content got shorter and the browser clamped the scroll: not a move of its own.
 if(top>=maxTop(p)-1&&lastTop>top){capture();return;}
 note('UNEXPECTED',{from:lastTop,to:top,f:short(document.activeElement?.id),kb:keyboard()});
 const creep=Math.abs(top-lastTop)<=4||t-creptAt<300;
 if(creep)creptAt=t;
 if(place?.kind==='opening'||document.activeElement===composer()&&!creep&&t-undoneAt>500&&place){undoneAt=t;restore('undo-unexpected');return;}
 capture();
}
// Notices come from app.ts: this module loads without a page (agent-exchange's tests run it in Node).
let message:(text:string)=>void=()=>{};
export function trackScroll(notify:(text:string)=>void):void{
 message=notify;
 switchLog();
 addEventListener('hashchange',()=>{if(/^#scroll-log=(on|off)$/.test(location.hash))switchLog();});
 document.addEventListener('click',e=>{
  const link=(e.target as Element|null)?.closest?.('a[href]') as HTMLAnchorElement|null;
  if(!link||link.origin!==location.origin||link.pathname!==location.pathname||!/^#scroll-log=(on|off)$/.test(link.hash))return;
  e.preventDefault();history.replaceState(null,'',link.hash);switchLog();dispatchEvent(new HashChangeEvent('hashchange'));
 },true);
 const opts={capture:true,passive:true};
 document.addEventListener('touchstart',e=>{touching=e.touches?.length??1;inputAt=now();settle('touch');note('touch',{n:touching});},opts);
 for(const end of ['touchend','touchcancel'])document.addEventListener(end,e=>{touching=(e as TouchEvent).touches?.length??0;inputAt=now();if(!touching)touchEndAt=inputAt;if(!touching){note('touch-end');if(place&&place.kind!=='opening')capture();}},opts);
 for(const kind of ['wheel','keydown'])document.addEventListener(kind,()=>{inputAt=now();settle(kind);},opts);
 document.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'){inputAt=now();settle('press');}},opts);
 document.addEventListener('input',e=>{if(e.target===composer()){typedAt=now();settle('type');}},opts);
 document.addEventListener('focusin',e=>{const f=e.target as HTMLElement;lifted=null;note('focus',{id:short(f.id)});if((f instanceof HTMLTextAreaElement||f instanceof HTMLInputElement)&&f.closest('.focus'))settle('focus');},true);
 document.addEventListener('focusout',e=>note('blur',{id:short((e.target as HTMLElement).id)}),true);
 // Focus decides it where both viewports shrink (keyboard): read once focus has moved.
 for(const kind of ['focusin','focusout'])document.addEventListener(kind,()=>setTimeout(markKeyboard),true);
 markKeyboard();
 document.addEventListener('scrollend',e=>{const p=pane();if(p&&e.target===p&&now()-userScrollAt<1000)rest('scrollend');},opts);
 document.addEventListener('scroll',e=>{
  if(e.target===document||e.target===document.scrollingElement){const top=document.scrollingElement?.scrollTop??0;if(top>0)note('PAGE-SCROLL',{top,kb:keyboard()});return;}
  const p=pane();if(p&&e.target===p)onPaneScroll();
 },opts);
 // The Home Screen app shown again or turned: placed again only while opening (R1).
 for(const kind of ['resize','pageshow'])addEventListener(kind,()=>{if(place?.kind==='opening')restore(kind);});
 const view=window.visualViewport;
 if(view)for(const kind of ['resize','scroll'])view.addEventListener(kind,()=>{
  markKeyboard();
  note('vv',{e:kind,h:view.height,top:view.offsetTop,inner:innerHeight,roomy:roomy[turned()],kb:keyboard()});
  if(kind==='resize')liftFocused();
  boxRoom();
 });
}

