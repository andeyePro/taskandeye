import{leavingPlace,type KeptPlace}from'./scroll-keeper';
import{applePlatform}from'../keyboard-shortcuts';
import{standalone}from'../platform';
import{currentPhonePane}from'./native-sidebar';
export type Within={from?:string|undefined;to:string};
export type Entry={id:string;at:number;browse?:true;outline?:true;within?:Within};
export const entryOf=(state:unknown):Entry|null=>{const e=state as Entry|null;return e&&typeof e==='object'&&typeof e.id==='string'&&typeof e.at==='number'?e:null;};
// Browsing the outline with the arrow keys or Next in list is one step back, not one per row: a row reached that way takes the
// place of the one before it while that showed less than BROWSE_SETTLE ms. Any other way in is a step of its own. The same task
// again is never a step, nor is the first task after none.
export const BROWSE_SETTLE=1000;
export function opens(current:Entry|null,from:string|null,to:string,browse:boolean,shownFor:number):boolean{
 return !!current&&from!==null&&from!==to&&!(browse&&current.browse&&shownFor<BROWSE_SETTLE);
}
// back: the step went back; outline: it left a task opened from the phone's list, so the list shows again; skip: the step
// arrived at a task no longer in the workspace, and goes on one more the same way, if there is one.
export function arrival(from:Entry|null,to:Entry,missing:boolean,furthest:number):{back:boolean;outline:boolean;skip:-1|0|1}{
 const back=!!from&&to.at<from.at;
 return {back,outline:back&&!!from!.outline,skip:!missing?0:back?(to.at>0?-1:0):to.at<furthest?1:0};
}
// Where each entry's task was being read when it was left, for the last PLACES entries.
export const PLACES=300;
export class Places<T>{
 private kept=new Map<string,{task:string;value:T}>();
 set(entry:string,task:string,value:T):void{this.kept.delete(entry);this.kept.set(entry,{task,value});if(this.kept.size>PLACES)this.kept.delete(this.kept.keys().next().value!);}
 get(entry:string,task:string):T|undefined{const kept=this.kept.get(entry);return kept?.task===task?kept.value:undefined;}
}
// The newest message from someone else on screen, as the keeper's opening rule sees it: one newer than when the task was left wins over the place.
export const newestIncoming=():string|null=>[...document.querySelectorAll<HTMLElement>('#conversation-messages>article[data-message]:not(.message-local)')].at(-1)?.dataset.message??null;
type Kept={place:KeptPlace;incoming:string|null};
const places=new Places<Kept>();
let shown:Entry|null=null,since=0,furthest=0,arrived:{entry:Entry;outline:boolean;within?:{message?:string|undefined}}|null=null,skipping:string|null=null;
// Which task each entry of this visit opened, by how far in it is; not known for entries from before a reload.
const trail=new Map<number,string>();
let asTask=false;
const fresh=(at:number):Entry=>({id:crypto.randomUUID(),at});
const phone=():boolean=>matchMedia('(max-width:759px)').matches;
const taskShown=():boolean=>!phone()||currentPhonePane()==='task';
function leave(task:string|null):void{const place=task&&shown&&taskShown()?leavingPlace():null;if(place)places.set(shown!.id,task!,{place,incoming:newestIncoming()});}
// The entry the page loaded on, or came back to on a reload.
export function startHistory():void{
 shown=entryOf(history.state);if(!shown){shown=fresh(0);history.replaceState(shown,'');}
 since=Date.now();furthest=shown.at;
}
export function openEntry(from:string|null,to:string,link:string,browse:boolean):void{
 const current=entryOf(history.state)??shown;
 leave(from);
 if(opens(current,from,to,browse,Date.now()-since)){
  shown={...fresh(current!.at+1),...(browse?{browse:true as const}:{}),...(phone()&&currentPhonePane()==='outline'?{outline:true as const}:{})};
  furthest=shown.at;history.pushState(shown,'',link);
 }else{
  shown=current??fresh(0);if(location.hash!==link)history.replaceState(shown,'',link);
 }
 for(const at of trail.keys())if(at>furthest)trail.delete(at);
 trail.set(shown.at,to);
 if(from!==to)since=Date.now();
}
// Going from a message to another on the same task: a step at the same address. Going on from the first message to its next reply takes the
// place of the step before, so one Back returns to it.
export function openWithin(task:string,within:Within):void{
 if(shown?.within&&within.from!==undefined&&shown.within.from===within.from){shown={...shown,within};history.replaceState(shown,'');return;}
 leave(task);
 shown={...fresh((entryOf(history.state)??shown)!.at+1),within};furthest=shown.at;history.pushState(shown,'');
 for(const at of trail.keys())if(at>furthest)trail.delete(at);
 trail.set(shown.at,task);since=Date.now();
}
// A step through history to the address now shown, told for every popstate and hashchange, whatever the address; from, the
// task that showed. 'skipped' when it goes on past a task no longer here; 'skipping' while that step is under way.
// A browser may tell one step twice, as popstate and hashchange: the second changes nothing.
export function arriveEntry(from:string|null,missing:boolean):'arrived'|'skipped'|'skipping'{
 let entry=entryOf(history.state);
 if(entry&&entry.id===skipping)return 'skipping';
 skipping=null;
 // A followed link or anchor, or an address typed: a step forward, which the browser made.
 if(!entry){entry=fresh((shown?.at??-1)+1);history.replaceState(entry,'');}
 if(entry.id===shown?.id)return 'arrived';
 leave(from);
 const step=arrival(shown,entry,missing,furthest);step.outline&&=!asTask;
 if(step.skip){skipping=entry.id;history.go(step.skip);return 'skipped';}
 const within=step.back?shown?.within&&{message:shown.within.from}:entry.within&&{message:entry.within.to};
 asTask=false;arrived={entry,outline:step.outline,...(within?{within}:{})};shown=entry;since=Date.now();furthest=Math.max(furthest,entry.at);
 return 'arrived';
}
// The task the current entry shows, told by each redraw, so a followed link and a skipped entry are named too.
export const noteTask=(task:string|null):void=>{const at=(shown??entryOf(history.state))?.at??0;if(task)trail.set(at,task);};
export function takeArrival(task:string|null):{kept?:Kept;outline:boolean;within?:{message?:string|undefined}}|null{
 const a=arrived;arrived=null;if(!a)return null;
 const kept=task?places.get(a.entry.id,task):undefined;
 return {...(kept?{kept}:{}),outline:a.outline,...(a.within?{within:a.within}:{})};
}
// The phone's list hides the task without a step: the place it was read at is the current entry's.
export const notePlace=(task:string|null,place:KeptPlace|null):void=>{if(task&&place&&shown)places.set(shown.id,task,{place,incoming:newestIncoming()});};
// The first entry of this visit has no task before it. In an app on the Home Screen, Back there would leave the app or do
// nothing: it does nothing. In a browser tab it goes wherever the browser goes.
export const canGoBack=():boolean=>(entryOf(history.state)?.at??0)>0;
// A browser tab on Apple platforms binds ⌘[ and ⌘] to its own Back and Forward, and Safari may take them even when the page
// declines them: there the browser's own does it, so one press is never two steps. The app steps itself only where nothing
// else does: a Home Screen app, and elsewhere, where Ctrl+[ and Ctrl+] are unbound (Alt+Left and Right stay the browser's).
export const ownsHistoryKeys=(apple=applePlatform()):boolean=>standalone()||!apple;
export function stepBack():void{if(canGoBack()||!standalone())history.back();}
// The task open before this one (-1) or, after going back, after it (1): the same history › adds to and Back walks, so all of them
// agree which task that is. id: null where this visit did not open it.
export function neighbour(way:-1|1):{id:string|null}|null{
 const at=(entryOf(history.state)?.at??0)+way;return way<0?at>=0?{id:trail.get(at)??null}:null:at<=furthest?{id:trail.get(at)??null}:null;
}
// Goes there as a task, though this one was opened from the phone's list, which has its own button.
export function stepTask(way:-1|1):void{if(neighbour(way)){asTask=true;history.go(way);}}
globalThis.document?.addEventListener?.('click',e=>{const way=(e.target as Element).closest?.<HTMLElement>('[data-step-task]')?.dataset.stepTask;if(way)stepTask(way==='-1'?-1:1);});
