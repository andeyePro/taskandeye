import type{Place}from'./commands';
import type{Workspace}from'./model';

// The choice syncs in the workspace's commandPrefs, as a record of a command no build has, which an older build keeps and passes over.
const ID='hide-ai';
type Prefs=Pick<Workspace,'commandPrefs'>;
export const hideAiIn=(w:Prefs|undefined):boolean|undefined=>{const r=w?.commandPrefs?.find(r=>r.command===ID);return r&&!!r.pins?.length;};
export function setHideAi(w:Prefs,on:boolean,now:number):void{
 const before=w.commandPrefs?.find(r=>r.command===ID);
 w.commandPrefs=[...(w.commandPrefs??[]).filter(r=>r.command!==ID),{command:ID,at:Math.max(now,(before?.at??-1)+1),pins:(on?['on']:[])as unknown as Place[]}];
}

// Before there is a workspace that says, and once it has gone (signed out), this device does.
const KEY='taskandeye-hide-ai-v1';
const kept=():boolean=>{try{return localStorage.getItem(KEY)==='on';}catch{return false;}};
let device=kept();
export const aiHiddenHere=():boolean=>device;
export function hideAiHere(on:boolean):void{
 device=on;try{if(on)localStorage.setItem(KEY,'on');else localStorage.removeItem(KEY);}catch{/* Until the page closes. */}
}
export const linkHidesAi=(hash:string):boolean=>new URLSearchParams(hash.replace(/^#/,'')).get('ai')==='no';
// Read as the app starts and as the address changes, before anything is drawn.
const noteAiLink=():void=>{if(!linkHidesAi(location.hash))return;hideAiHere(true);if(location.hash==='#ai=no')history.replaceState(history.state,'',location.pathname+location.search);};
if(globalThis.location?.hash!==undefined&&typeof addEventListener==='function'){noteAiLink();addEventListener('hashchange',noteAiLink,true);}

let workspace:()=>Workspace|undefined=()=>undefined;
export const hideAiFor=(read:typeof workspace):void=>{workspace=read;};
// A link opened by someone who already uses an agent hides nothing of theirs: only their own choice does.
let used:{w:Workspace;agents:boolean}|undefined;
export const usesAgents=(w:Workspace):boolean=>(used?.w===w?used:used={w,agents:w.tasks.some(t=>t.tags?.some(tag=>tag.startsWith('agent:')))||!!w.messages?.some(m=>m.author.startsWith('agent:')||!!m.to?.startsWith('agent:'))}).agents;
export function aiHidden():boolean{
 const w=workspace();return hideAiIn(w)??(device&&!(w&&usesAgents(w)));
}

const ABOUT=/\bAIs?\b|\bagents?\b|assistant|claude|codex|openai|chatgpt|mistral|anthropic/i;
export const mentionsAi=(...words:readonly string[]):boolean=>words.some(w=>ABOUT.test(w));
