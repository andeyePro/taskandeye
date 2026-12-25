import{pane,shiftPanes}from'./scroll-keeper';
export const root = document.querySelector<HTMLElement>('#app')!;
const notice = document.querySelector<HTMLElement>('#notice')!;
export let noticeVersion=0;
export type Plain={message:string;detail?:string};
// Raw data (JSON, a record's fields) and anything too long to be one sentence count too: they go under the details.
const technical=/Failed to execute|is not a function|Cannot read propert|undefined is not|is not defined|IDB(Database|Factory|Request|Transaction)|DOMException|JSON\.parse|Unexpected (token|end of)|^\w*Error:|NetworkError|Failed to fetch|Load failed|^\s*[[{]|[{[]\s*"|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/;
const named:Record<string,string>={
 QuotaExceededError:'This device has no room left for saved data. Free some disk space, then try again. Your work is still on screen.',
 SecurityError:'Your browser is blocking this site from saving data. A private window or blocked site data can cause this. Allow site data for this page, then try again.',
 NotAllowedError:'Your browser did not allow that. Check the site permissions, or do it by hand.',
 InvalidStateError:'Your browser could not use its storage just now. Try again.',
 AbortError:'That was interrupted before it finished. Nothing was changed; try again.',
 TimeoutError:'That took too long. Nothing was changed; try again.',
 NotFoundError:'Something this needed is no longer there. Refresh the page and try again.',
 DataCloneError:'This could not be saved in the browser. Your work is still on screen.',
 ConstraintError:'This conflicts with data already saved. Try again.',
 VersionError:'This data was saved by a newer version of the app. Reload to get the latest version.',
};
// Something only the person can do comes first; `action` offers it, as a button beside the words.
export class NeedsFirst extends Error{constructor(words:string,readonly action?:{label:string;run:()=>void}){super(words);}}
/** Plain sentence for people, with the raw text kept as `detail` when it was rewritten. */
export function plainError(e:unknown):Plain{
 const raw=e instanceof Error?(e.name&&e.name!=='Error'&&!e.message.startsWith(e.name)?`${e.name}: ${e.message}`:e.message):String(e);
 const name=(e as {name?:string}|null)?.name??'';
 if(/writeText|clipboard/i.test(raw))return{message:'Your browser would not copy that. Select the text and copy it by hand.',detail:raw};
 if(named[name])return{message:named[name],detail:raw};
 if(/Failed to fetch|NetworkError|Load failed/.test(raw))return{message:'Could not reach the network. Your work on this device is unchanged.',detail:raw};
 if(e instanceof DOMException||['TypeError','RangeError','SyntaxError','ReferenceError','EvalError'].includes(name)||technical.test(raw)||raw.length>300)return{message:'Something went wrong. Your work on this device is unchanged. Try again, or reload the page.',detail:raw};
 return{message:raw};
}
// The beta does not show a success the screen already shows (a check, a chip, a row); it is only announced.
// Saving and syncing that went well are in this list too: the cloud icon and the page already show them, and a pop-up while
// someone types is what this keeps away.
const restates=/^((Task|Message|Draft|Workspace name|Explicit acknowledgment) saved on this device|Task( and its subtasks)? completed|Task reopened|Task location saved on this device|Saved|Task deleted|Task abandoned|Branch (archived|restored)|Edit saved\. Previous revisions are retained|Syncing this device…|Account sync completed|Local fixture sync completed)\.?$/;
const problem=/\b(could not|couldn't|cannot|can't|unable|failed|unavailable|refus|not saved|no task was|retry|unsafe|error|blocked|denied)\b/i;
const reducedMotion=():boolean=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const successNoticeMs=4000;
let timer:ReturnType<typeof setTimeout>|undefined,resume:(()=>void)|undefined,owned:Node|null=null,touched=false,field:string|null=null;
// A notice waits while a mouse moves on it or focus is in it (so its details can be read) and starts its 4 s again on
// leaving. A pointer left still where a closing menu was does not count: that kept a success up through sign-up.
notice?.addEventListener('pointermove',event=>{if(event.pointerType==='mouse')clearTimeout(timer);});notice?.addEventListener('focusin',()=>clearTimeout(timer));
notice?.addEventListener('mouseleave',()=>resume?.());notice?.addEventListener('focusout',()=>resume?.());
function drop():void{noticeVersion++;clearTimeout(timer);resume=undefined;owned=null;field=null;notice.removeAttribute('data-leaving');still(()=>notice.replaceChildren());}
// An error about a field goes once the field does: its popover or sheet closed (cancelled) or the page moved on.
const fieldGone=()=>{if(!field||!owned||!notice.contains(owned))return;const shown=document.getElementById(field);if(!shown?.getClientRects().length)drop();};
// Any tap, click or key after a notice shows means the person has moved on: the next page change clears it (see leavePage).
for(const kind of['pointerdown','keydown','click'])globalThis.addEventListener?.(kind,()=>{if(kind!=='click')touched=true;if(field)setTimeout(fieldGone);},true);
// Walk-through 3, N3: when the notice's × or one of its actions removes the focused control in it, focus goes back to the
// control that had focus when the notice appeared, else the selected task's title, else My next task, never the page body.
let returnTo:Element|null=null,focusedInNotice:Element|null=null;
notice?.addEventListener('focusin',event=>{focusedInNotice=event.target as Element;});
notice?.addEventListener('focusout',event=>{if(event.relatedTarget)focusedInNotice=null;});
if(notice&&typeof MutationObserver==='function')new MutationObserver(()=>{
 const active=document.activeElement;
 if(active&&active!==document.body&&!notice.contains(active)){returnTo=active;return;}
 if(!focusedInNotice||focusedInNotice.isConnected||active&&active!==document.body)return;
 focusedInNotice=null;
 const heading=document.querySelector<HTMLElement>('.focus .task-title');if(heading)heading.tabIndex=-1;
 [returnTo,heading,document.getElementById('next')].find((e):e is HTMLElement=>e instanceof HTMLElement&&e.isConnected&&e.getClientRects().length>0)?.focus({preventScroll:true});
}).observe(notice,{childList:true,subtree:true});
// Only clears while the notice still shows `owned`: other code (welcome.ts) may write the area directly.
function clear(version:number,owned:Node):void{
 if(version!==noticeVersion||!notice.contains(owned))return;noticeVersion++;
 const done=()=>{if(version+1!==noticeVersion)return;notice.removeAttribute('data-leaving');if(notice.contains(owned))still(()=>notice.replaceChildren());};
 if(reducedMotion())done();else{notice.setAttribute('data-leaving','');setTimeout(done,200);}
}
// The beta docks the notice by width (conversation-beta.css), so a window that crosses 760 px moves it.
const wide=globalThis.matchMedia?.('(min-width: 760px)');wide?.addEventListener?.('change',()=>dockNotice());
// On a phone the notice's row pushes the panes down while it shows; each pane scrolls by as much, so what is read and typed
// stays where it was on screen. Every change to what the notice shows goes through here.
const room=():number=>{if(!notice.firstChild||'over'in notice.dataset||notice.querySelector(':scope>.notice-quiet')||notice.parentElement?.matches('.workspace-toolbar'))return 0;const s=getComputedStyle(notice);return notice.getBoundingClientRect().height+parseFloat(s.marginTop)+parseFloat(s.marginBottom);};
function overTop():boolean{
 return (wide?.matches===false)&&!!document.querySelector('.workspace-shell>header')&&!document.querySelector('#urgent-questions:not([hidden])')&&(topPane()?.scrollTop??1)<=0;
}
const topPane=():Element|null=>document.querySelector('.layout')?.getAttribute('data-phone-pane')==='outline'?document.querySelector('nav[aria-label="Task outline"]'):pane();
// Once the pane scrolls under it, the title would come to lie beneath: the notice has been seen, and goes.
globalThis.document?.addEventListener?.('scroll',e=>{if(notice&&'over'in notice.dataset&&e.target===topPane()&&(e.target as Element).scrollTop>4)drop();},{capture:true,passive:true});
// One change, one shift: a notice that replaces another of the same height moves nothing.
let stilling=false;
function still(change:()=>void):void{
 if(stilling||wide?.matches!==false){change();return;}
 stilling=true;const before=room(),shift=shiftPanes();try{change();}finally{stilling=false;}
 const by=room()-before;if(by)shift(by);
}
// Walk-through 2, M-c: a notice is a status line in the page, never over it. After each render it moves into the
// workspace shell (style.css puts it at the bottom of the window on desktop and under the sticky toolbar on a phone),
// taking room only while it shows, so it never covers content or takes a tap meant for something else.
export function dockNotice():void{
 const shell=root.querySelector(':scope>.workspace-shell'),header=shell?.querySelector<HTMLElement>(':scope>header');
 if(!shell||!header)return;
 // The beta on a wide window: in the toolbar row, between its two groups of buttons.
 const actions=(wide?.matches)?header.querySelector(':scope>.workspace-toolbar-actions'):null;
 if(actions){if(notice.nextElementSibling!==actions)actions.before(notice);return;}
 (shell.querySelector(':scope>#urgent-questions')??header).after(notice);
 measureNotice();
}
export function measureNotice():void{
 const header=root.querySelector<HTMLElement>(':scope>.workspace-shell>header');
 if(header&&!(wide?.matches))notice.dataset.top=String(Math.min(header.offsetHeight,200));
}
// What a change on screen shows a person who sees it and a screen reader would pass over. Its own region, there from the start, as a
// notice may be up at the same moment.
const told=globalThis.document?.body?.appendChild?.(Object.assign(document.createElement('p'),{id:'told',className:'visually-hidden'}));told?.setAttribute('role','status');
export function tell(words:string):void{if(told)told.textContent=words;}
/** A page change after the person has done something else clears a notice, an error too; prompts other modules write stay. */
export function leavePage():void{if(touched&&owned&&notice.contains(owned))drop();}
/** Success notices leave after a few seconds, or `ms`; errors (see `problem`) stay until dismissed or the page moves on.
 *  `actions` (an Undo) sits between the text and ×, and keeps the notice a bar rather than a pill. */
export function message(s: string, options:{detail?:string;sticky?:boolean;actions?:HTMLElement;ms?:number;quiet?:boolean}={}): void {still(()=>show(s,options));}
function show(s: string, options:{detail?:string;sticky?:boolean;actions?:HTMLElement;ms?:number;quiet?:boolean}): void {
  drop();touched=false;delete notice.dataset.over;
  if (!s) return;
  const version=noticeVersion,sticky=options.sticky??(!!options.detail||problem.test(s)),quiet=(!sticky)&&!options.actions&&(!!options.quiet||restates.test(s));
  if(!sticky&&!options.actions&&overTop())notice.dataset.over='';
  const text = document.createElement('span'); text.textContent = s;
  // The beta shows a notice as a small pill, not a bar; the raw text of a problem sits behind ⓘ.
  if(!options.actions)text.className=quiet?'notice-quiet':sticky?'notice-problem':'notice-pill';
  if(options.detail){const d=document.createElement('details'),sum=document.createElement('summary'),code=document.createElement('code');sum.textContent='ⓘ';sum.setAttribute('aria-label','Details for troubleshooting');
sum.title='Details for troubleshooting';code.textContent=options.detail;d.append(sum,code);text.append(d);}
  const dismiss = document.createElement('button'); dismiss.type = 'button'; dismiss.textContent = '×'; dismiss.setAttribute('aria-label','Dismiss notice');
  dismiss.onclick = drop;
  if(quiet)notice.append(text);else notice.append(text,...options.actions?[options.actions]:[],dismiss);owned=text;
  // Too tall for the trail it lies over, it would cover the title's words (6 px down its box): it takes its row instead.
  const title='over'in notice.dataset?document.querySelector('.focus>.task-heading .task-title'):null;
  if(title?.getClientRects().length&&notice.getBoundingClientRect().bottom>title.getBoundingClientRect().top+6)delete notice.dataset.over;
  if(!sticky){
   resume=()=>{if(version!==noticeVersion)return;clearTimeout(timer);timer=setTimeout(()=>clear(version,text),options.ms??successNoticeMs+Math.max(0,s.length-100)*30);};
   resume();
  }
}
/** `advice`: a sentence on what to do about it. */
export function error(e: unknown, advice=''): void { const p=plainError(e),offer=e instanceof NeedsFirst?e.action:undefined;
 let actions:HTMLElement|undefined;if(offer){const b=document.createElement('button');b.type='button';b.textContent=offer.label;b.onclick=()=>{message('');offer.run();};actions=document.createElement('div');actions.className='next-prompt-actions';actions.append(b);}
 message(advice?`${p.message.replace(/([^.!?])$/,'$1.')} ${advice}`:p.message,{sticky:true,...(p.detail?{detail:p.detail}:{}),...(actions?{actions}:{})}); }
export function reenable(control: {isConnected:boolean;disabled:boolean}): () => void { return () => { if(control.isConnected)control.disabled=false; }; }
export const duration = (ms: number): string => `${Math.floor(ms / 3600000)}h ${Math.floor(ms / 60000) % 60}m ${Math.floor(ms / 1000) % 60}s`;
export function localDate(ms: number): string { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0,16); }
// An error a field's handler raises is that field's: it goes when the field takes a value without one, or is closed.
// What on() bound, so an element a redraw keeps (scroll-keeper paintKeeping) can be bound afresh without a second listener.
const bindings=new WeakMap<Element,[string,EventListener][]>();
export function forgetBindings(element: Element): void {
  for (const [event,listener] of bindings.get(element)??[]) element.removeEventListener(event,listener);
  bindings.delete(element);
}
// A listener on an element a redraw may keep, forgotten with on()'s.
export function listen(element: Element, event: string, listener: EventListener): void {
  element.addEventListener(event,listener);
  const list=bindings.get(element);if(list)list.push([event,listener]);else bindings.set(element,[[event,listener]]);
}
export function on(id: string, event: string, handler: (e: Event) => unknown): void {
  const element=document.getElementById(id);if(!element)return;
  const listener=(e: Event) => {
    if (event==='submit') e.preventDefault();
    const control=e.currentTarget,typed=control instanceof HTMLTextAreaElement||control instanceof HTMLSelectElement||control instanceof HTMLInputElement&&control.type!=='hidden';
    Promise.resolve().then(() => handler(e)).then(() => { if(field===id&&owned&&notice.contains(owned))drop(); }, x => { error(x); if(typed&&owned)field=id; });
  };
  listen(element,event,listener);
}
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url),10000);
}
// WebKit keeps only the last of several downloads started in one task, so each file after the first waits a moment.
export async function downloadAll(files: readonly { blob: Blob; name: string }[]): Promise<void> {
  for (const [i, f] of files.entries()) { if (i) await new Promise(resolve => setTimeout(resolve, 250)); download(f.blob, f.name); }
}
export function downloadJson(value: unknown, name: string): void { download(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),name); }
