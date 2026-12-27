import{connectionFor,connectionName,personaName,wroteSuffix,type AgentConnection,type AskRecord,type GrantedConnection,type Wrote}from'../agent-exchange';
import{modelShown,type ModelRead,type ModelShown}from'../agent-model';
import{validate}from'../model';
import{SELF,brandColour,brandUsable,derivedColour,dropGone,dropParticipant,initials,isHex,participant,participantColours,setParticipant,type Choice,type Colour,type Hex,type ParticipantId}from'../participants';
import{fromBase64}from'../message-images';
import{backgroundRender,commit,local,workspaceView}from'./state';
import{isPermissionAsk,waitingText}from'../agent-permission';
import{agentJournal}from'./agent-exchange';
import{STATUS_AFTER_DEFAULT}from'../status-asks';
// The agents connected to this workspace: the hosted build's agent grants while it is signed in.
let connections:()=>readonly AgentConnection[]=()=>[],wrote:Wrote<AgentConnection>['at']=()=>undefined;
export const setConnections=(read:typeof connections,at:typeof wrote):void=>{connections=read;wrote=at;};
export type Contact={at:number|null;listening:boolean;read?:number};
let contactOf:(gid:string)=>Contact|undefined=()=>undefined;
export const setContacts=(read:typeof contactOf):void=>{contactOf=read;};
// "Ask for an ETA after N minutes" (status-asks.ts nextStatusAsk): this device's choice, in minutes, or null for off. The asks after
// the first come at twice and four times it.
const ETA_KEY='taskandeye-eta-after';
export function etaAfter():number|null{try{const v=localStorage.getItem(ETA_KEY);if(v===null)return STATUS_AFTER_DEFAULT;if(v==='off')return null;const n=Number(v);return Number.isInteger(n)&&n>0?n:STATUS_AFTER_DEFAULT;}catch{return STATUS_AFTER_DEFAULT;}}
export const setEtaAfter=(minutes:number|null):void=>{try{localStorage.setItem(ETA_KEY,minutes===null?'off':String(minutes));}catch{/* The choice lasts until the page is closed. */}};
// The model each connection's lead is on (../agent-model.ts), and what lets one be on any, from the hosted build.
let modelsOf:()=>ReadonlyMap<string,ModelRead>=()=>new Map(),allowing:(gid:string,allowed:boolean)=>Promise<void>=async()=>{};
export const setModels=(read:typeof modelsOf,allow:typeof allowing):void=>{modelsOf=read;allowing=allow;};
export const allowModel=(gid:string,allowed:boolean):Promise<void>=>allowing(gid,allowed);
export const modelFor=(gid:string,now=Date.now()):ModelShown|undefined=>modelShown(modelsOf(),gid,now);
export const contactFor=(gid:string):Contact|undefined=>contactOf(gid);
// A connection that is started when a message waits (wake.ts) is not one that must be listening: what it is doing instead. next: when it will
// look; failed: it cannot be started, and why; session: where Claude shows what it did.
// short: the same beside the To, where there is little room; more: why, in the connection's own row.
export type Waking={text:string;short:string;more?:string;next?:number;failed?:true;session?:string};
let wakingOf:(gid:string,now?:number)=>Waking|undefined=()=>undefined;
export const setWakes=(read:typeof wakingOf):void=>{wakingOf=read;};
export const wakingFor=(gid:string,now?:number):Waking|undefined=>wakingOf(gid,now);
// "Listening", or "Not listening since 14:02" (with the day when it was not today).
export function listeningText(c:Contact,now=Date.now()):string{
 if(c.listening)return 'Listening';
 if(c.at===null)return 'Not listening';
 const time=new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'}).format(c.at),today=new Date(now).toDateString()===new Date(c.at).toDateString();
 return `Not listening since ${today?time:`${new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short'}).format(c.at)} ${time}`}`;
}
// The open permission question of a connection (the ask is on a task it covers): while it waits the agent is stopped on its own terminal.
export const permissionAsk=(gid:string):AskRecord|undefined=>agentJournal()?.asks.find(a=>isPermissionAsk(a)&&connectionFor(local.workspace,connections() as readonly Grant[],a.agent,a.task)?.gid===gid);
// How a connection is doing, said as listeningText does, but "waiting for your answer" where it is not listening for that reason.
const wakeWords=(w:Waking|undefined)=>w&&(w.more?`${w.text}. ${w.more}`:w.text);
export const healthText=(gid:string,name:string,c:Contact,now=Date.now()):string=>!c.listening&&permissionAsk(gid)?waitingText(name):wakeWords(wakingOf(gid,now))??listeningText(c,now);
export const connectedPersonas=():string[]=>connections().flatMap(c=>c.personas);
export const connectedGrants=():readonly GrantedConnection[]=>connections() as readonly Grant[];
export function agentName(persona:string,task:string,withWrote=true):string{
 const w=local.workspace,c=connectionFor(w,connections() as readonly Grant[],persona,task),own=c?participant(w,`grant:${c.gid}`)?.name:undefined,plain=connectionName(w,connections(),persona,task);
 return (own??plain)+(withWrote?connectionName(w,connections(),persona,task,{now:Date.now(),at:wrote}).slice(plain.length):'');
}
export function grantName(gid:string,persona:string,withWrote=true):string{
 const all=connections() as readonly Grant[],g=all.find(c=>c.gid===gid),own=participant(local.workspace,`grant:${gid}`)?.name;
 if(!g)return own??`${personaName(persona)} (disconnected)`;
 const same=all.filter(c=>c.root===g.root&&c.personas.includes(persona)).sort((a,b)=>a.created.localeCompare(b.created)),n=same.indexOf(g);
 return (own??`${personaName(persona)} · ${scope(g)}${n>0?' '+(n+1):''}`)+(withWrote?wroteSuffix(same,{now:Date.now(),at:wrote}):'');
}
type Grant=AgentConnection&{gid:string;label:string;created:string};
export type Shown={id:ParticipantId;name:string;colour:Colour;unpicked?:boolean;emoji?:string|undefined;photo?:string|undefined;src?:string|undefined;initials?:string|undefined;persona?:string;whole?:true;label?:string;brand?:{name:string;colour:Hex}};
const scope=(g:Grant)=>g.root===null?'Whole workspace':local.workspace.tasks.find(t=>t.id===g.root)?.title||'A removed task';
const photos=new Map<string,{photo:string;url:string}>();
function photoURL(key:string,photo:string|undefined):string|undefined{
 const x=photos.get(key);if(x?.photo===photo)return x?.url;
 if(x){URL.revokeObjectURL(x.url);photos.delete(key);}
 if(!photo)return undefined;
 const url=URL.createObjectURL(new Blob([fromBase64(photo) as BlobPart],{type:'image/jpeg'}));photos.set(key,{photo,url});return url;
}
// The photo the sheet shows before it is saved.
export const previewPhoto=(photo:string|undefined):string|undefined=>photoURL('preview',photo);
// Every avatar a render draws reads this, so it is worked out once per workspace and set of grants.
let memo:{w:object;grants:readonly AgentConnection[];shown:Shown[];personas:Map<string,Shown|undefined>}|null=null;
export function participantsShown():Shown[]{
 const w=local.workspace,all=connections();
 if(memo?.w===w&&(memo.grants===all||!memo.grants.length&&!all.length))return memo.shown;
 const grants=[...all as readonly Grant[]].sort((a,b)=>a.created.localeCompare(b.created)),me=participant(w,'owner');
 const brands=new Map(grants.flatMap(g=>{const root=g.root===null?undefined:w.tasks.find(t=>t.id===g.root),b=brandColour({project:root?.agentProject,label:g.label,scope:root?.title});return b&&brandUsable(w,b.colour)?[[`grant:${g.gid}` as const,b] as const]:[];}));
 const colours=participantColours(w,['owner',...grants.map(g=>`grant:${g.gid}` as const)],new Map([...brands].map(([id,b])=>[id,b.colour])));
 const scoped=grants.map(g=>grants.some(x=>x!==g&&x.label===g.label)?`${g.label} · ${scope(g)}`:g.label),labels=scoped.map((l,i)=>{const n=scoped.slice(0,i).filter(x=>x===l).length;return n?`${l} ${n+1}`:l;});
 colours.forEach(useColour);
 const pictured=(id:ParticipantId,photo:string|undefined)=>photo?{photo,src:photoURL(id,photo)}:{};
 const shown:Shown[]=[{id:'owner',name:SELF,colour:colours.get('owner')!,unpicked:!me?.colour,...pictured('owner',me?.photo),...(me?.emoji?{emoji:me.emoji}:me?.name?{initials:initials(me.name)}:{})},...grants.map((g,i):Shown=>{const id=`grant:${g.gid}` as const,p=participant(w,id);
  return {id,name:p?.name??labels[i]!,label:labels[i]!,colour:colours.get(id)!,...pictured(id,p?.photo),...(p?.emoji?{emoji:p.emoji}:{}),persona:g.personas[0]!,...(g.root===null?{whole:true as const}:{}),...(brands.has(id)?{brand:brands.get(id)!}:{})};})];
 for(const key of [...photos.keys()])if(key!=='preview'&&!shown.some(s=>s.id===key&&s.photo))photoURL(key,undefined);
 memo={w,grants:all,shown,personas:new Map()};
 return shown;
}
export const agentShown=(gid:string|undefined):Shown|undefined=>gid===undefined?undefined:participantsShown().find(s=>s.id===`grant:${gid}`);
export const ownerShown=():Shown=>participantsShown()[0]!;
// The connection a task given to `persona` goes to (agentName), as it is shown; none where no connection has the persona.
export function personaShown(persona:string,task:string):Shown|undefined{
 participantsShown();const key=persona+'\n'+task,known=memo!.personas;
 if(!known.has(key)){const c=connectionFor(local.workspace,connections() as readonly Grant[],persona,task);known.set(key,c?agentShown(c.gid):undefined);}
 return known.get(key);
}
function constructed():CSSStyleSheet|null{try{const s=new CSSStyleSheet();document.adoptedStyleSheets=[...document.adoptedStyleSheets,s];return s;}catch{return null;}}
let shownSheet:CSSStyleSheet|null|undefined,choosingSheet:CSSStyleSheet|null|undefined;
const ruled=new Set<Hex>();
const rule=(c:Hex)=>{
 const d=derivedColour(c),at=`[data-colour="${c}"]:not(.author-name)`,edge=(ink:Hex)=>`{outline:1px solid ${ink};outline-offset:-1px}`;
 return `[data-colour="${c}"]{--pc:${c};--pc-on:${d.on};--pc-text:${d.light}}${d.edgeLight?at+edge(d.light):''}@media(prefers-color-scheme:dark){[data-colour="${c}"]{--pc-text:${d.dark}}${d.edgeLight&&!d.edgeDark?at+'{outline:none}':''}${d.edgeDark?at+edge(d.dark):''}}`;
};
function useColour(c:Colour):void{
 if(!isHex(c)||ruled.has(c))return;
 ruled.add(c);shownSheet??=constructed();shownSheet?.replaceSync([...ruled].map(rule).join(''));
}
export function previewColour(c:Colour):void{choosingSheet??=constructed();choosingSheet?.replaceSync(isHex(c)?rule(c):'');}
// Once the grants are read: forget the records of connections no longer granted.
export async function forgetGone(grants:readonly{gid:string}[]):Promise<void>{
 const w=local.workspace.id,view=workspaceView,granted=new Set(grants.map(g=>g.gid));
 if(!local.workspace.participants?.some(p=>p.id!=='owner'&&!granted.has(p.id.slice(6))))return;
 await commit(current=>{if(current.workspace.id!==w)return null;const next=structuredClone(current.workspace);return dropGone(next,granted)?{...current,workspace:validate(next),dirty:true}:null;},true,{view});
}
export async function changeParticipant(id:ParticipantId,choice:Choice|null):Promise<void>{
 const w=local.workspace.id,view=workspaceView;
 await commit(current=>{
  if(current.workspace.id!==w)return null;
  const next=structuredClone(current.workspace);
  return (choice?setParticipant(next,id,choice,Date.now()):dropParticipant(next,id))?{...current,workspace:validate(next),dirty:true}:null;
 },true,{view});
 // Every picture and name of theirs on the page, behind the sheet too.
 backgroundRender();
}
