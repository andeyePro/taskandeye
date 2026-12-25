import{panelGlyph,type PanelName}from'./bar-glyphs';
import{bindEdge,dropEdge,type Edge,type End}from'./edges';
import{focusField,panesChanged,pane}from'./scroll-keeper';
import{setSidePanel}from'./native-sidebar';
import{render}from'./state';
import{markWide}from'./wide';

type Panel='notes'|'messages';
export type Shown='both'|Panel;
const SHOWN_KEY='taskandeye-panels-v1',WIDTH_KEY='taskandeye-messages-width-v1',LEAST=320;
const other=(p:Panel):Panel=>p==='notes'?'messages':'notes';
const phone=():boolean=>matchMedia('(max-width:759px)').matches;
const stored=(key:string):string|null=>{try{return localStorage.getItem(key);}catch{return null;}};
const store=(key:string,value:string|null):void=>{try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{ /* It lasts for this page. */ }};
let choice:Shown='both',peek:Panel|null=null;
{const kept=stored(SHOWN_KEY);if(kept==='notes'||kept==='messages')choice=kept;}

// What shows now. The panel brought back for one task stands beside the other, or on a phone in its place.
export const shownPanels=():Shown=>(choice==='both')?'both':!peek?choice:phone()?peek:'both';
const shows=(p:Panel):boolean=>{const now=shownPanels();return now==='both'||now===p;};
export const messagesShown=():boolean=>shows('messages');
export const notesShown=():boolean=>shows('notes');

const NAMES:Record<Panel,string>={notes:'notes',messages:'messages'};
const nameOf=(p:Panel):string=>!shows(p)?`Show ${NAMES[p]}`:shows(other(p))?`Hide ${NAMES[p]}`:p==='notes'?'Messages instead of notes':'Notes instead of messages';
// In a phone's ⋯, where there are no edges to drag.
export const panelRows=():string=>(['notes','messages'] as const).map(p=>`<button type="button" class="toolbar-unfold panel-row" data-panel-row="${p}" aria-expanded="${shows(p)}">${panelGlyph(p)}<span>${nameOf(p)}</span></button>`).join('');

// The strip a hidden panel leaves where it was, with its name, and on the messages' how many are new.
const RAIL_WORDS:Record<PanelName,string>={side:'Side panel',notes:'Notes',messages:'Messages'};
const count=(fresh:number):string=>fresh?`<span class="panel-new">${fresh>99?'99+':fresh}</span>`:'';
const withNew=(words:string,fresh:number):string=>`${words}${fresh?`, ${fresh} new`:''}`;
export function panelRail(p:PanelName,fresh=0):string{
 const label=withNew(`Show ${RAIL_WORDS[p].toLowerCase()}`,fresh);
 return `<button type="button" id="${p}-rail" class="panel-rail" data-panel-rail="${p}" aria-expanded="false" aria-label="${label}" title="${label}">${panelGlyph(p)}<span class="panel-word">${RAIL_WORDS[p]}</span>${count(fresh)}</button>`;
}
// Beside the title on a phone: the way to the messages from the notes, as #jump-notes is the way back.
export const jumpMessages=(fresh:number):string=>{const label=withNew('Go to messages',fresh);return `<button id="jump-messages" class="task-share" type="button" aria-label="${label}" title="${label}">${MESSAGES}${count(fresh)}</button>`;};
export const MESSAGES='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 3.5h12a1.5 1.5 0 0 1 1.5 1.5v7.5A1.5 1.5 0 0 1 16 14H9l-4 3v-3H4a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 4 3.5z"/></svg>';

// The edge between them. The messages' width is what is kept; the notes have the rest, and the edge says theirs, so its right arrow makes
// it more. The style sheet holds both to 320 px, so a window made small and large again has the width chosen.
let width:number|null=null;
{const n=Number(stored(WIDTH_KEY));if(Number.isInteger(n)&&n>=LEAST&&n<=10000)width=n;}
function paintWidth():void{
 
 const root=document.documentElement;
 if(width===null){root.style.removeProperty('--messages-w');root.removeAttribute('data-messages-w');}
 else{root.style.setProperty('--messages-w',`${width}px`);root.setAttribute('data-messages-w','');}
}
export const widthChosen=():boolean=>width!==null;
const measured=():{all:number;notes:number}|null=>{
 const focus=document.querySelector('.focus'),messages=document.querySelector('.focus>#message-form');if(!focus||!messages)return null;
 const all=focus.getBoundingClientRect().width;return{all:Math.round(all),notes:Math.round(all-messages.getBoundingClientRect().width)};
};
let said={now:'',max:'',text:'Automatic'};
const sayEdge=(e:HTMLElement):void=>{e.setAttribute('aria-valuenow',said.now);e.setAttribute('aria-valuemax',said.max);e.setAttribute('aria-valuetext',said.text);};
function describe():void{
 const e=document.getElementById('notes-edge'),m=e?.getClientRects().length?measured():null;if(!e||!m)return;
 said={now:String(m.notes),max:String(m.all-LEAST),text:`${width===null?'Automatic, ':''}notes ${m.notes} pixels, messages ${m.all-m.notes}`};sayEdge(e);
}
export const EDGE_TIPS={side:'Drag to change the width. Slide it shut, or press Enter, to close the list',notes:'Drag to change the widths. Slide it all the way, or press Enter (⇧Enter for messages), to close one',across:'Slide it up, or press Enter, to close the notes. Slide it down, or press ⇧Enter, to close the messages'};
export const panelEdge=():string=>`<div id="notes-edge" class="panel-edge" role="separator" title="${EDGE_TIPS.notes}" aria-label="Edge between notes and messages" aria-orientation="vertical" aria-controls="notes-panel messages-panel" aria-valuemin="${LEAST}" aria-valuenow="${said.now}" aria-valuemax="${said.max}" aria-valuetext="${said.text}" tabindex="0"><i></i></div>`;
// In a window too narrow for the two side by side they are one column, and this is the edge between them: slid up it closes the notes, down
// the messages. It stays in sight however far the column is scrolled.
export const acrossEdge=():string=>`<div id="across-edge" class="panel-edge" role="separator" title="${EDGE_TIPS.across}" aria-label="Edge between notes and messages" aria-orientation="horizontal" aria-controls="notes-panel messages-panel" aria-valuemin="0" aria-valuenow="0" aria-valuemax="0" aria-valuetext="Notes above, messages below" tabindex="0"><i></i></div>`;
export function resetWidth():void{width=null;paintWidth();store(WIDTH_KEY,null);describe();}

// The rows say what they do now; nothing is drawn again.
function sayControls():void{
 for(const p of ['notes','messages'] as const){
  const row=document.querySelector<HTMLElement>(`[data-panel-row="${p}"]`);if(!row)continue;
  row.setAttribute('aria-expanded',String(shows(p)));row.querySelector('span')!.textContent=nameOf(p);
 }
}
const CONTENT:Record<Panel,string>={notes:'#notes-panel',messages:'#messages-panel,#message-form'};
let shutting=false,holding=false;
function change(to:()=>void):void{
 const layout=document.querySelector<HTMLElement>('.layout'),was=shownPanels();to();const now=shownPanels();sayControls();
 if(!layout||was===now)return;
 const gone=now==='both'?null:other(now),at=document.activeElement,left=!!gone&&at instanceof HTMLElement&&(at.classList.contains('panel-edge')||!!at.closest(CONTENT[gone]));
 // Leaving the field saves what is typed in it.
 if(left)(at as HTMLElement).blur();
 if(!holding)for(const id of ['notes-edge','across-edge'])dropEdge(document.getElementById(id)??undefined);
 if(gone==='messages')for(const e of document.querySelectorAll('.panel-new'))e.remove();
 // What was hidden had no width to measure, so its wide tables are measured as it shows, before the place is settled.
 panesChanged(()=>{layout.dataset.show=now;markWide();},was==='notes');
 // On a phone Done stands beside the message box, or with the title when there is none.
 if(phone())render();
 describe();
 if(left&&!shutting)[`${gone}-rail`,`jump-${gone}`].map(id=>document.getElementById(id)).find(e=>e?.getClientRects().length)?.focus({preventScroll:true});
 document.dispatchEvent(new Event('phone-pane'));
}
// Closed from its edge, for good or, while the edge is still held, to show what letting go would do. `before` is the notes.
// ended: the last message was in sight, so it is again once the messages have all the room.
let was:{choice:Shown;peek:Panel|null;width:number|null;ended:boolean}={choice,peek,width:null,ended:false};
const atEnd=():boolean=>{const p=pane();return !!p&&p.scrollHeight-p.scrollTop-p.clientHeight<=48;};
const closed=(end:End):Shown=>end==='before'?'messages':'notes';
function shut(end:End|null):void{
 const layout=document.querySelector<HTMLElement>('.layout');shutting=!!end;if(layout){if(end)layout.dataset.edgeShut=closed(end)==='notes'?'messages':'notes';else delete layout.dataset.edgeShut;}
 holding=true;change(()=>{if(end){choice=closed(end);peek=null;}else({choice,peek}=was);});holding=false;
}
export function togglePanel(p:Panel):void{change(()=>{const hide=shows(p);choice=hide?other(p):'both';peek=null;store(SHOWN_KEY,choice==='both'?null:choice);});}
// The hidden panel, for this task only. True when it was hidden.
export function reveal(p:Panel):boolean{if(shows(p))return false;change(()=>{peek=p===choice?null:p;});return true;}
// Before a task is drawn: the panel brought back for the last one goes, and one that a link asks for shows.
export function openPanels(want:Panel|null):void{peek=want&&choice!=='both'&&want!==choice?want:null;}

export function bindPanels():void{
 const ends:Pick<Edge,'ends'|'begin'|'shut'|'close'>={
  ends:['before','after'],begin:()=>{was={choice,peek,width,ended:atEnd()};},shut,
  close:end=>{
   // Let go while its bar shows, it is closed as it stands; from the keyboard it closes now.
   const held=shutting;shutting=false;delete document.querySelector<HTMLElement>('.layout')?.dataset.edgeShut;width=was.width;paintWidth();
   if(held)store(SHOWN_KEY,choice);else change(()=>{choice=closed(end);peek=null;store(SHOWN_KEY,choice);});
   if(end==='before'&&was.ended)goToMessages();
  },
 };
 const across=document.getElementById('across-edge');
 if(across)bindEdge(across,{across:true,movable:()=>across.getClientRects().length>0,min:0,max:()=>0,now:()=>0,set:()=>{},keep:()=>{},reset:()=>{},...ends});
 const e=document.getElementById('notes-edge');if(!e)return;
 bindEdge(e,{
  movable:()=>e.getClientRects().length>0,min:LEAST,max:()=>(measured()?.all??2*LEAST)-LEAST,now:()=>measured()?.notes??LEAST,
  set:notes=>{const all=measured()?.all;if(!all)return;width=Math.max(LEAST,Math.min(all-LEAST,Math.round(all-notes)));paintWidth();describe();},
  keep:()=>store(WIDTH_KEY,width===null?null:String(width)),reset:resetWidth,
  ...ends,
 });
 watch?.disconnect();const focus=document.querySelector('.focus');if(focus)watch?.observe(focus);
}
const watch=typeof ResizeObserver==='function'?new ResizeObserver(describe):null;
if(typeof document!=='undefined'){
 paintWidth();
 document.addEventListener('click',event=>{
  const at=(event.target as Element).closest?.<HTMLElement>('[data-panel-rail],[data-panel-row],#jump-messages');if(!at)return;
  const p=at.dataset.panelRail??at.dataset.panelRow;
  if(at.id==='jump-messages'){if(!reveal('messages'))goToMessages();
   // By key there is a message to type, as Go to notes by key leaves the notes ready.
   if(!event.detail)focusField(document.getElementById('message-draft'),'messages-key');}
  else if(p==='side')setSidePanel(true);
  // A phone shows one of them at a time, so its strip goes there; elsewhere it brings the panel back.
  else if(at.dataset.panelRail&&phone())reveal(p as Panel);
  else togglePanel(p as Panel);
  // Opened from the keyboard, the edge that closes it again has the focus.
  if(at.dataset.panelRail&&event.detail===0)[...document.querySelectorAll<HTMLElement>(p==='side'?'.sidebar-separator':'#notes-edge,#across-edge')].find(e=>e.getClientRects().length)?.focus({preventScroll:true});
 });
 // Crossing the phone's width changes what a panel brought back for one task does.
 matchMedia('(max-width:759px)').addEventListener('change',()=>{const layout=document.querySelector<HTMLElement>('.layout');if(layout&&layout.dataset.show!==shownPanels()){panesChanged(()=>{layout.dataset.show=shownPanels();},false);render();}});
}
const goToMessages=():void=>{if(pane())panesChanged(()=>{},true);};
