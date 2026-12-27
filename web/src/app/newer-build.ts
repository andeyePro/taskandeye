import{SOURCE_COMMIT}from'../build-profile';
import{message}from'./dom';
import{forgetThisBuild}from'./keep-build';
const OFFLINE='No internet connection. Task&I needs it once to finish updating. Your tasks are safe on this device.';
const TRIED='taskandeye-newer-build-tried',HELD='taskandeye-held-before-update';
export type HeldDraft={workspaceId:string;taskId:string;text:string};
// What waits in this tab's session through the reload: message drafts this build could not save, and the field that had focus.
export type Held={drafts:HeldDraft[];focus:string;value:string};
// Saves what is typed and hands back the message drafts to hold, or null when other unsaved text would be lost by a reload.
let storeTyped:()=>Promise<HeldDraft[]|null>=async()=>[],checking:Promise<boolean>|null=null,checkedAt=0,noticed=false,leaving=false;
export function beforeNewerBuild(store:()=>Promise<HeldDraft[]|null>):void{storeTyped=store;}
// True once the page is reloading into the newer release, so leaving it does not warn.
export const reloadingIntoNewer=():boolean=>leaving;
const UPDATE_TO_SYNC='App update required to sync';
export class UpdateNeeded extends Error{constructor(){super(UPDATE_TO_SYNC);}}
export const needsNewerBuild=(e:unknown):boolean=>e instanceof Error&&e.message.startsWith('Unsupported workspace requirements');
// True when the page is reloading into the newer release.
export function newerWorkspace(e:unknown):Promise<boolean>{return needsNewerBuild(e)?check():Promise.resolve(false);}
const check=():Promise<boolean>=>checking??=update().catch(()=>false).finally(()=>{checking=null;});
export function heldBeforeUpdate():Held|null{try{const raw=sessionStorage.getItem(HELD);return raw?JSON.parse(raw) as Held:null;}catch{return null;}}
export function releaseHeld():void{try{sessionStorage.removeItem(HELD);}catch{/* Nothing was held. */}}
export function keepHeld(drafts:HeldDraft[]):void{if(!drafts.length){releaseHeld();return;}try{sessionStorage.setItem(HELD,JSON.stringify({drafts,focus:'',value:''} satisfies Held));}catch{/* They stay on screen to copy. */}}
async function served():Promise<string|null>{
 const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),10000);
 try{const r=await fetch(new URL('./release.json',location.href),{cache:'no-store',signal:stop.signal}),v=r.ok?await r.json() as {commit?:unknown}:null;return typeof v?.commit==='string'?v.commit:null;}
 catch{return null;}finally{clearTimeout(timer);}
}
// Stores what is typed for the reload into `release`, once per release; the drafts to hold, or null when nothing may reload now.
async function hold(release:string):Promise<HeldDraft[]|null>{
 if(sessionStorage.getItem(TRIED)===release)return null;
 let held=await storeTyped().catch(()=>null);
 // Text held from an earlier try of this reload stays held. Storage that refuses it keeps the page as it is.
 if(held)try{
  const focused=document.activeElement,value=focused instanceof HTMLTextAreaElement||focused instanceof HTMLInputElement?focused.value:'';
  sessionStorage.setItem(HELD,JSON.stringify({drafts:[...heldBeforeUpdate()?.drafts??[],...held],focus:value?focused!.id:'',value} satisfies Held));
  sessionStorage.setItem(TRIED,release);
 }catch{held=null;}
 return held;
}
async function downloaded():Promise<boolean>{
 const r=await navigator.serviceWorker?.getRegistration();if(!r)return true;
 try{await r.update();}catch{return false;}
 const worker=r.installing??r.waiting;if(!worker)return true;
 return new Promise(done=>{
  const look=()=>{if(worker.state==='activated')done(true);else if(worker.state==='redundant')done(false);};
  worker.addEventListener('statechange',look);setTimeout(()=>done(false),120_000);look();
 });
}
async function leave():Promise<true>{
 await navigator.serviceWorker?.getRegistration().then(r=>r?.update()).catch(()=>{});
 leaving=true;location.reload();return true;
}
let pressed=false;
async function update():Promise<boolean>{
 if(Date.now()-checkedAt<60_000)return false;checkedAt=Date.now();
 const release=await served(),asked=pressed;pressed=false;
 let held:HeldDraft[]|null=[];
 const newer=!!release&&!!SOURCE_COMMIT&&release!==SOURCE_COMMIT;
 if(newer&&(!globalThis.TASKANDEYE_HOSTED||asked)&&sessionStorage.getItem(TRIED)!==release){
  held=await hold(release);
  if(held)return leave();
 }
 if(noticed)return false;noticed=true;
 // The hosted app keeps working on its own copy and says only that syncing waits for the update, with the one button that
 // reloads into it: never a comparison or a choice. Its work syncs after the reload.
 const hosted=!!globalThis.TASKANDEYE_HOSTED,retry=document.createElement('button');retry.type='button';retry.id='newer-build-retry';retry.textContent=hosted?'Update':'Check for the update';
 retry.onclick=()=>{sessionStorage.removeItem(TRIED);checkedAt=0;noticed=false;pressed=true;void check();};
 message(hosted?!held?`${UPDATE_TO_SYNC}. Save or copy what you are typing, then press Update.`:asked&&!release?`${UPDATE_TO_SYNC}. ${OFFLINE}`:asked&&!newer?`${UPDATE_TO_SYNC}. The update is not out yet: try again in a minute.`:`${UPDATE_TO_SYNC}. Your work here is kept.`:asked&&!release?OFFLINE:held?'This workspace was saved by a newer Task&I. Reopen the app to update.':'This workspace was saved by a newer Task&I. Save or copy what you are typing, then check for the update.',{sticky:true,actions:retry});
 return false;
}
export function showNewerBuild(container:HTMLElement):void{
 const section=document.createElement('section');section.className='storage-failure';section.setAttribute('role','alert');
 const h=document.createElement('h1');h.textContent='Task&I needs updating';h.tabIndex=-1;
 const lead=document.createElement('p');lead.textContent='This workspace was saved by a newer Task&I. Nothing has been deleted or changed.';
 const button=document.createElement('button'),status=document.createElement('p');button.type='button';button.id='newer-build-retry';button.textContent='Check for the update';status.setAttribute('role','status');
 let looking=false;
 const look=async(asked:boolean):Promise<void>=>{
  if(looking||leaving){if(asked&&!status.textContent?.startsWith('Downloading'))status.textContent='Looking for the update…';return;}looking=true;
  try{
   if(asked)status.textContent='Looking for the update…';
   const release=await served();
   if(!release){status.textContent=OFFLINE;return;}
   if(!SOURCE_COMMIT||release===SOURCE_COMMIT){status.textContent='No update yet. Try again in a minute.';return;}
   const tried=sessionStorage.getItem(TRIED),next=tried===release&&navigator.serviceWorker?.controller?release+' again':release;
   if(!asked&&(tried===next||tried===release+' again')){status.textContent='The update did not open your tasks. Press Check for the update to try again.';return;}
   status.textContent='Downloading the update…';
   if(!await downloaded()){status.textContent=OFFLINE;return;}
   sessionStorage.setItem(TRIED,next);leaving=true;location.reload();
  }finally{looking=false;}
 };
 button.onclick=()=>void look(true);
 const again=()=>{if(!section.isConnected)stop.abort();else if(document.visibilityState==='visible')void look(false);},stop=new AbortController();
 for(const event of ['online','focus','pageshow'])addEventListener(event,again,{signal:stop.signal});document.addEventListener('visibilitychange',again,{signal:stop.signal});
 const every=setInterval(again,15_000);stop.signal.addEventListener('abort',()=>clearInterval(every));
 section.append(h,lead,button,status);
 const held=heldBeforeUpdate(),texts=[...held?.drafts.map(d=>d.text)??[],...held?.value&&!held.drafts.some(d=>d.text===held.value)?[held.value]:[]].filter(Boolean);
 if(texts.length){
  const note=document.createElement('p');note.textContent='What you had typed is kept in this tab until it is closed:';section.append(note);
  for(const text of texts){
   const quote=document.createElement('blockquote'),copy=document.createElement('button');quote.textContent=text;copy.type='button';copy.textContent='Copy';
   copy.onclick=()=>void navigator.clipboard.writeText(text).then(()=>{copy.textContent='Copied';},()=>{copy.textContent='Select the text to copy it';});
   section.append(quote,copy);
  }
 }
 // This page says it all; the notice would say it twice.
 message('');container.replaceChildren(section);h.focus();void forgetThisBuild().then(()=>look(false));
}

let stale=false,staleAt=0,idle=():boolean=>false;
export function idleWhen(check:()=>boolean):void{idle=check;}
export const staleBuild=():boolean=>stale;
const shown=(e:Element):boolean=>e.getClientRects().length>0;
const opened=():boolean=>[...document.querySelectorAll('dialog,[role=dialog],[role=menu],[popover]')].some(shown);
export async function reloadWhenIdle():Promise<boolean>{
 if(Date.now()-staleAt<300_000)return false;staleAt=Date.now();
 const release=await served();
 stale=!!release&&!!SOURCE_COMMIT&&release!==SOURCE_COMMIT;
 const away=()=>idle()&&!opened()&&!document.activeElement?.matches('input,textarea,select,[contenteditable]');
 if(!stale||!away())return false;
 // A message draft would have to wait in the session through the reload: that is for a reload the person needs, not this one.
 const typed=await storeTyped().catch(()=>null);
 if(!typed||typed.length||!away())return false;
 return await hold(release!)?leave():false;
}
// A page whose sync cannot go on (app/hosted.ts), on an older build than the one served, reloads into it at once, comparison
// or not, as soon as nothing typed would be lost: what is typed is saved first (beforeNewerBuild) or held through the
// reload, a save still under way keeps the page as it is, and a key pressed in the last 5 s waits until typing pauses. At
// most once a minute, and once per release (hold), so a release that cannot help never loops.
let stuckAt=0,keyAt=0;
if(typeof addEventListener==='function')addEventListener('keydown',()=>{keyAt=Date.now();},{capture:true});
export async function reloadIfStale():Promise<boolean>{
 if(Date.now()-stuckAt<60_000)return false;stuckAt=Date.now();
 const release=await served();
 if(!release||!SOURCE_COMMIT||release===SOURCE_COMMIT)return false;
 stale=true;
 while(Date.now()-keyAt<5000)await new Promise(r=>setTimeout(r,1000));
 return await hold(release)?leave():false;
}
