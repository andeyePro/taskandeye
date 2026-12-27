import {OutlineWindow,type OutlineWindowRange} from '../outline-window';
import type {OutlineRow} from '../outline-view';
import {escapeHtml as esc} from '../plain-links';
import {sharing} from '../share-work';

// A row on screen before a redraw: where it was, and the rows either side of it then.
type Kept={id:string,delta:number,before:string|null,after:string|null,open:boolean};
// A two-finger swipe on a Mac runs on as momentum for a second or more after the fingers lift, and Safari moves the pane off the
// page's thread all the while: a write to the pane's scroll position then is placed from a position already out of date, so the
// pane jumps back and the swipe stops. The pane is the person's until this long
// after the last scroll, wheel or touch in it; until then nothing here writes to it unless a task was gone to.
const QUIET=800;
const AHEAD=25,ABOVE=1000;
// A row another device or an agent changed is drawn as a new one; the control in it that had the keyboard keeps it.
const CONTROLS='a[href],button,input,textarea,select,[tabindex]';
function replaceKeepingFocus(item:HTMLElement,fresh:HTMLElement):void{
 const at=item.contains(document.activeElement)?[...item.querySelectorAll(CONTROLS)].indexOf(document.activeElement!):-1;
 item.replaceWith(fresh);
 if(at>=0)fresh.querySelectorAll<HTMLElement>(CONTROLS)[at]?.focus({preventScroll:true});
}
export class OutlineViewport {
 private window=new OutlineWindow();
 private rows:readonly OutlineRow[]=[];
 private positions=new Map<string,number>();
 private scope='';private listing='';private width=0;private calibrated=false;private top=0;private rowsTop=0;private height=600;
 // Rows drawn for the first time come out taller or shorter than estimated. The top spacer takes the difference (slack), so the
 // rows on screen stay put, until the pane is still again (settle).
 private slack=0;private settling:ReturnType<typeof setTimeout>|undefined;private measuring:ReturnType<typeof setTimeout>|undefined;
 private movedAt=-Infinity;private touching=false;private wrote=NaN;
 private atEnd=false;private past=0;private dueOpen=false;
 private pending:string|undefined;private kept:Kept[]=[];private anchor:string|undefined;private homed=false;private resets=0;
 private renderRow:(row:OutlineRow)=>string=()=>'';
 // What each row on screen was drawn from, so a redraw that keeps the pane replaces only the rows that changed.
 private markup='';private markupDrawn=new Map<string,string>();private markupRange:OutlineWindowRange|undefined;private drawn=new Map<string,string>();private recheck=false;
 private viewport:HTMLElement|null=null;private host:HTMLElement|null=null;
 private observer:ResizeObserver|undefined;private abort:AbortController|undefined;private frame=0;
 private bindRows:()=>void=()=>{};private observed=new Set<Element>();private visible=false;private seen:{id:string,delta:number,top:number}|undefined;
 // `listing` names what is listed (the search, the filters): a row can be drawn taller under another, so its height is kept
 // only while that is the same.
 html(rows:readonly OutlineRow[],scope:string,renderRow:(row:OutlineRow)=>string,reveal?:string,listing=''):string {
  this.kept=[];
  const viewport=this.viewport,host=this.host,live=!!viewport?.isConnected&&!!viewport.clientHeight&&!!host?.isConnected;
  if(live&&viewport&&host){
   this.top=viewport.scrollTop;
   const edge=viewport.getBoundingClientRect().top+viewport.clientTop,shown=this.shown(host,edge),first=shown.find(item=>item.dataset.windowTask===this.anchor);
   this.kept=(first?[first]:shown).map(item=>{const id=item.dataset.windowTask!,i=this.positions.get(id)!;return{id,delta:item.getBoundingClientRect().top-edge,before:this.rows[i-1]?.id??null,after:this.rows[i+1]?.id??null,open:!!item.querySelector('.outline-row.selected')};});
  }
  this.anchor=undefined;
  if(scope!==this.scope||this.homed){this.top=0;this.rowsTop=0;this.slack=0;this.kept=[];this.homed=false;this.resets++;}
  this.scope=scope;this.rows=rows;this.positions=new Map(rows.map((row,i)=>[row.id,i]));this.renderRow=renderRow;
  this.listing=listing;this.window.setRows(rows,JSON.stringify([scope,this.width,listing]));this.pending=reveal;
  // No pane on screen yet (the page opening on a task, or a phone showing the task): it opens at the task.
  if(reveal&&!live){this.top=this.placed(reveal);this.slack=0;}
  const range=reveal?this.window.window(this.placed(reveal)-this.rowsTop,this.height):this.range();
  this.markupRange=range;this.markupDrawn=new Map(rows.slice(range.start,range.end).map(row=>[row.id,this.itemHTML(row)]));
  this.markup=`<div class="outline-window" data-window-start="${range.start}" data-window-end="${range.end}" data-window-total="${rows.length}"><svg class="outline-spacer-top" width="1" height="0" aria-hidden="true" focusable="false"></svg>${[...this.markupDrawn.values()].join('')}<svg class="outline-spacer-bottom" width="1" height="0" aria-hidden="true" focusable="false"></svg>${''}</div>`;
  return this.markup;
 }
 // The tree pane's markup with its rows left out: a new view, or Collapse all, draws the pane afresh.
 shell(html:string):string {return html.replace(this.markup,()=>`<!--rows ${this.resets}-->`);}
 private shown(host:HTMLElement,edge:number):HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>('.outline-window-item:not(.outline-window-pinned)')].filter(item=>{const r=item.getBoundingClientRect();return r.bottom>edge&&r.top<edge+this.height;});
 }
 private itemHTML(row:OutlineRow):string {return `<div class="outline-window-item" data-window-task="${esc(row.id)}">${this.renderRow(row)}</div>`;}
 private item(html:string):HTMLElement {const template=document.createElement('template');template.innerHTML=html;return template.content.firstElementChild as HTMLElement;}
 bind(bindRows:()=>void):void {
  this.abort?.abort();this.observer?.disconnect();cancelAnimationFrame(this.frame);this.frame=0;
  const viewport=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]'),host=viewport?.querySelector<HTMLElement>('.outline-window')??null;
  // The same rows' element, kept by the redraw (app.ts): its rows are brought up to date where they are.
  const same=!!host&&host===this.host;
  this.viewport=viewport;this.host=host;this.bindRows=bindRows;
  if(!viewport||!host)return;
  if(same)this.recheck=true;else{this.visible=false;this.drawn=this.markupDrawn;}
  viewport.tabIndex=-1;this.abort=new AbortController();this.observed.clear();
  const signal=this.abort.signal,moved=()=>{this.movedAt=performance.now();};
  viewport.addEventListener('scroll',()=>{if(Math.abs(viewport.scrollTop-this.wrote)<0.5)this.wrote=NaN;else moved();this.schedule();},{passive:true,signal});
  viewport.addEventListener('wheel',moved,{passive:true,signal});
  viewport.addEventListener('touchstart',()=>{this.touching=true;moved();},{passive:true,signal});
  for(const end of ['touchend','touchcancel'])addEventListener(end,event=>{this.touching=(event as TouchEvent).touches.length>0;moved();},{passive:true,capture:true,signal});
  viewport.querySelector('details')?.addEventListener('toggle',()=>this.schedule(),{signal});
  // A focus's overdue list stays open in a pane drawn afresh (another task fell due, or one is a minute later still).
  const due=viewport.querySelector<HTMLDetailsElement>('.focus-due');if(!same&&due)due.open=this.dueOpen;else if(!due)this.dueOpen=false;
  due?.addEventListener('toggle',()=>{this.dueOpen=due.open;},{signal});
  this.observer=new ResizeObserver(()=>this.schedule());this.observer.observe(viewport);this.observed.add(viewport);
  this.update();
 }
 private busy():boolean {return this.touching||performance.now()-this.movedAt<QUIET;}
 // How long until the pane is still: a redraw of the page waits for that (app.ts), as a long one holds up the scroll Safari shows.
 quiet():number {return this.touching?QUIET:Math.max(0,this.movedAt+QUIET-performance.now());}
 private schedule():void {
  if(this.frame)return;
  this.frame=requestAnimationFrame(()=>{this.frame=0;this.update();});
 }
 private rowsEnd():number {return this.rowsTop+this.window.window(0,0).total-this.height;}
 private range():OutlineWindowRange {return this.window.window(this.top-this.rowsTop-this.slack,this.height);}
 // The pane goes to `top` only if it is not there already: a write, even of where it is, is a scroll the browser must place.
 private goTo(viewport:HTMLElement,top:number):void {if(Math.abs(viewport.scrollTop-top)>=0.5){viewport.scrollTop=top;this.wrote=viewport.scrollTop;}}
 // The pane is still: the spacer goes back to the rows' true height above, and the pane moves by as much, so nothing on screen
 // moves; or, left at the end, it goes back to the end.
 private settle(now=false):void {
  clearTimeout(this.settling);this.settling=undefined;
  const viewport=this.viewport,host=this.host;if(!this.slack&&!this.atEnd||!viewport?.isConnected||!host?.isConnected)return;
  if(this.busy()){this.settling=setTimeout(()=>this.settle(),Math.max(50,this.movedAt+QUIET-performance.now()));return;}
  // Later, from the first row on screen, not the slack alone: a spacer that could not go below nothing has moved the rows by the
  // rest, and they have been seen there since.
  const edge=viewport.getBoundingClientRect().top+viewport.clientTop,first=this.shown(host,edge)[0],offset=first&&this.window.offset(first.dataset.windowTask!);
  this.top=this.atEnd?Math.max(0,this.rowsEnd()+this.past):!now&&offset!=null?this.rowsTop+offset-(first!.getBoundingClientRect().top-edge):viewport.scrollTop-this.slack;
  this.slack=0;this.paint(this.range());this.goTo(viewport,this.top);
 }
 private spacers(range:OutlineWindowRange):void {
  const host=this.host!;
  const set=(e:Element,name:string,value:number):void=>{const text=String(value);if(e.getAttribute(name)!==text)e.setAttribute(name,text);};
  set(host.querySelector('.outline-spacer-top')!,'height',Math.max(0,range.top+this.slack));set(host.querySelector('.outline-spacer-bottom')!,'height',range.bottom);
  set(host,'data-window-start',range.start);set(host,'data-window-end',range.end);set(host,'data-window-total',this.rows.length);
  
 }
 private paint(range:OutlineWindowRange):void {
  const host=this.host!,active=document.activeElement,desired=new Set(this.rows.slice(range.start,range.end).map(row=>row.id));
  const items=new Map([...host.querySelectorAll<HTMLElement>('.outline-window-item')].map(item=>[item.dataset.windowTask!,item]));let changed=false;
  for(const [id,item] of items){
   const pinned=!desired.has(id)&&item.contains(active);
   if(!desired.has(id)&&!pinned){item.remove();items.delete(id);this.drawn.delete(id);changed=true;continue;}
   item.classList.toggle('outline-window-pinned',pinned);
   const row=this.recheck?this.rows[this.positions.get(id)??-1]:undefined,html=row&&this.itemHTML(row);
   if(html&&html!==this.drawn.get(id)){const fresh=this.item(html);replaceKeepingFocus(item,fresh);items.set(id,fresh);this.drawn.set(id,html);changed=true;}
  }
  this.recheck=false;
  // In the rows' order: a kept pane's rows may have been reordered by the redraw.
  let before:Element=host.querySelector('.outline-spacer-top')!;
  for(let index=range.start;index<range.end;index++){
   const row=this.rows[index];let item=items.get(row.id);
   if(!item){const html=this.itemHTML(row);item=this.item(html);items.set(row.id,item);this.drawn.set(row.id,html);changed=true;}
   let next=before.nextElementSibling;while(next?.classList.contains('outline-window-pinned'))next=next.nextElementSibling;
   if(next!==item)before.after(item);
   before=item;
  }
  this.spacers(range);if(changed)this.bindRows();
 }
 private update(measured:readonly {id:string,height:number}[]=[]):void {sharing(()=>this.draw(measured));}
 private draw(measured:readonly {id:string,height:number}[]=[]):void {
  const viewport=this.viewport,host=this.host;if(!viewport?.isConnected||!host?.isConnected)return;
  // Hidden (a phone showing the task): its rows are still brought up to date, where they are; a pane never yet shown, to the
  // rows the redraw drew.
  if(!viewport.clientHeight){this.visible=false;const range=host.dataset.windowBound?this.range():this.markupRange;if(range)this.paint(range);return;}
  const width=viewport.clientWidth,scrolled=viewport.scrollTop,fresh=!host.dataset.windowBound;this.height=viewport.clientHeight;
  const unmoved=!!this.seen&&Math.abs(scrolled-this.seen.top)<0.5,atBottom=this.visible&&!fresh&&(unmoved?this.atEnd:scrolled>0&&scrolled+this.height>=viewport.scrollHeight-1);
  this.rowsTop=host.getBoundingClientRect().top-viewport.getBoundingClientRect().top+scrolled-viewport.clientTop;
  if(atBottom&&!unmoved)this.past=scrolled-this.slack-this.rowsEnd();
  const edge=viewport.getBoundingClientRect().top+viewport.clientTop;
  const previousItems=[...host.querySelectorAll<HTMLElement>('.outline-window-item:not(.outline-window-pinned)')];
  // Not scrolled since the last update: a row grew or shrank (an image, a reflow), so the first row on screen goes back to
  // where it was then, not where the change left it. WebKit does not anchor the scroll as Chromium does.
  const still=this.visible&&!fresh&&unmoved?previousItems.find(item=>item.dataset.windowTask===this.seen!.id):undefined;
  const first=still??(this.visible&&!fresh?this.shown(host,edge)[0]:undefined);
  const firstId=first?.dataset.windowTask,firstDelta=still?this.seen!.delta:first?first.getBoundingClientRect().top-edge:0;
  const kept=this.pending?[]:this.kept.filter(row=>this.positions.has(row.id));this.kept=[];
  // A new pane starts at its top: it goes where the old one was. Otherwise the pane is where the person has it.
  if(fresh){host.dataset.windowBound='true';this.top-=this.slack;this.slack=0;}
  else this.top=scrolled;
  if(width&&(width!==this.width||!this.calibrated&&previousItems.length>0)){
   if(width!==this.width)this.calibrated=false;
   this.width=width;
   const estimatedHeight=previousItems[0]?.getBoundingClientRect().height;
   if(estimatedHeight){this.window=new OutlineWindow(undefined,estimatedHeight);this.calibrated=true;}
   this.window.setRows(this.rows,JSON.stringify([this.scope,this.width,this.listing]));
  }
  this.window.measure(measured);
  this.visible=true;
  // Only a new pane, or a task gone to that is not wholly in view already, moves the pane; anything else the spacer takes.
  const moving=fresh||this.pending!==undefined&&Math.abs(this.placed(this.pending)-(this.top-this.slack))>=0.5;
  const goingTo=moving&&this.pending!==undefined?this.positions.get(this.pending):undefined;
  if(goingTo!==undefined)this.window.measure(this.measured(this.window.unmeasured(goingTo,ABOVE).filter(id=>this.positions.get(id)!<goingTo)));
  // Where the pane belongs with the spacer true: at the task gone to; with the rows on screen where they were before a redraw;
  // at the end if it was there and is still; else with the first row on screen where it was.
  const toEnd=atBottom&&!kept.length;
  const target=():number|undefined=>this.pending!==undefined?this.placed(this.pending)
   :kept.length?this.keptTop(kept)
   :toEnd&&!this.busy()?Math.max(0,this.rowsEnd()+this.past)
   :firstId!==undefined&&this.positions.has(firstId)?this.rowsTop+this.window.offset(firstId)!-firstDelta:undefined;
  const aim=():void=>{const top=target();if(top===undefined)return;if(moving){this.top=top;this.slack=0;}else this.slack=this.top-top;};
  aim();this.paint(this.range());if(moving)this.goTo(viewport,this.top);
  const items=[...host.querySelectorAll<HTMLElement>('.outline-window-item:not(.outline-window-pinned)')];
  if(this.window.measure(items.map(item=>({id:item.dataset.windowTask!,height:item.getBoundingClientRect().height})))){aim();this.paint(this.range());if(moving)this.goTo(viewport,this.top);}
  this.pending=undefined;this.top=viewport.scrollTop;
  const ended=this.top>0&&this.top+this.height>=viewport.scrollHeight-1;this.atEnd=toEnd&&this.busy()||ended;
  if(ended)this.past=this.top-this.slack-this.rowsEnd();
  // At the first row the spacer has no rows' height left to stand for: the pane settles as soon as it is still.
  const range=this.range();
  if(this.slack&&(range.start===0||range.top+this.slack<0))this.settle(true);
  else if((this.slack||this.atEnd)&&!this.settling)this.settling=setTimeout(()=>this.settle(),QUIET);
  const shown=this.shown(host,edge)[0];this.seen=shown&&{id:shown.dataset.windowTask!,delta:shown.getBoundingClientRect().top-edge,top:this.top};
  const observed=new Set<Element>([viewport,...host.querySelectorAll('.outline-window-item')]);
  for(const item of this.observed)if(!observed.has(item))this.observer?.unobserve(item);
  for(const item of observed)if(!this.observed.has(item))this.observer?.observe(item);
  this.observed=observed;
  this.ahead();
 }
 // A batch of rows not yet measured, drawn off screen and taken away again at once, while the pane is still.
 private ahead():void {
  if(this.measuring)return;
  this.measuring=setTimeout(()=>{
   this.measuring=undefined;
   const host=this.host;if(!host?.isConnected||!this.visible)return;
   if(this.busy()){this.measuring=setTimeout(()=>{this.measuring=undefined;this.ahead();},QUIET);return;}
   const ids=this.window.unmeasured(this.range().start,AHEAD);if(!ids.length)return;
   const heights=sharing(()=>this.measured(ids));
   if(heights.every(row=>row.height>0))this.update(heights);
  },16);
 }
 private measured(ids:readonly string[]):{id:string,height:number}[] {
  if(!ids.length)return [];
  const host=this.host!,box=document.createElement('div');box.className='outline-window-measure';box.setAttribute('aria-hidden','true');
  box.innerHTML=ids.map(id=>this.itemHTML(this.rows[this.positions.get(id)!])).join('');
  host.append(box);
  const heights=[...box.children].map(item=>({id:(item as HTMLElement).dataset.windowTask!,height:item.getBoundingClientRect().height}));
  box.remove();
  return heights;
 }
 // A row not listed (filtered out, or under a closed branch) leaves the pane where it is.
 private placed(id:string):number {const current=this.top-this.slack-this.rowsTop;return this.rowsTop+(this.window.placed(id,this.height,current)??current);}
 // Where the pane goes so a row on screen that did not move on its own (one still beside a row it was beside) stays where it
 // was: the open task's row if so, so a row added or grown anywhere on screen leaves it where the person is working; else the
 // highest such row, so the open task ranked elsewhere, or moved by a sync, does not take the pane with it.
 private keptTop(kept:readonly Kept[]):number {
  const beside=(row:Kept)=>{const i=this.positions.get(row.id)!;return (this.rows[i-1]?.id??null)===row.before||(this.rows[i+1]?.id??null)===row.after;};
  const row=kept.find(row=>row.open&&beside(row))??kept.find(beside)??kept[0];
  return this.rowsTop+this.window.offset(row.id)!-row.delta;
 }
 // A branch opens downwards: the next redraw keeps this row where it was, not the open task's row below it.
 keep(id:string):void {this.anchor=id;}
 // The row named `from` becomes the row `to`, where it stands: a field typed in goes on being that element (row-naming.ts). False where it isn't drawn.
 rekey(from:string,to:string):boolean {
  const item=[...this.host?.querySelectorAll<HTMLElement>('.outline-window-item')??[]].find(item=>item.dataset.windowTask===from),html=this.drawn.get(from);if(!item||html===undefined)return false;
  for(const e of [item,...item.querySelectorAll<HTMLElement>('*')])for(const a of [...e.attributes])if(a.value===from)a.value=to;
  this.drawn.delete(from);this.drawn.set(to,html.replaceAll(esc(from),esc(to)));return true;
 }
 // Collapse all: the next redraw starts the pane at the top, keeping no row where it was.
 home():void {this.homed=true;}
 reveal(id:string):void {
  this.pending=id;if(this.viewport?.isConnected)this.update();
 }
}
