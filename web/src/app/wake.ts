import{awaitingItems}from'./awaiting';
import{backgroundRender,commit,local}from'./state';
import{message}from'./dom';
import{setWakes,type Waking}from'./agent-connections';
import{BOOT,CALLED,keepWakeKey,wakeKey,wakeStep,type WakeKey,type WakeSaid}from'../hosted/wake';
import{HostedApiError}from'../hosted/errors';
import{leaseLive}from'../agent-working';
import{connectionFor}from'../agent-exchange';
import type{AgentHost}from'../hosted/agents';

type WakeCall={routine:string;token:string;since?:number;test?:boolean};
type Service={host:()=>AgentHost|null;send:(call:WakeCall)=>Promise<WakeSaid>;contacts:(host:AgentHost)=>Promise<void>;publish:()=>void;on:()=>boolean};
let service:Service|null=null;
const said=new Map<string,WakeSaid>(),failed=new Map<string,string>(),starting=new Set<string>(),asked=new Map<string,number>();
let timer:ReturnType<typeof setTimeout>|undefined,looking=false;
const DAY=86_400_000,TRIED='taskandeye-wake-tried-v1';
const tried=():Record<string,number>=>{try{const v:unknown=JSON.parse(localStorage.getItem(TRIED)??'{}');return v&&typeof v==='object'?v as Record<string,number>:{};}catch{return{};}};
const keepTried=(gid:string,at:number|null)=>{const all=tried();if(at===null)delete all[gid];else all[gid]=at;try{localStorage.setItem(TRIED,JSON.stringify(all));}catch{/* Asked again after a reload. */}};
export const FAILED:Readonly<Record<string,string>>={
 wake_paused:'The scheduled task is paused at Claude, or was changed. Open it there and turn it on.',
 wake_token:'Claude no longer takes this token. Make a new one there and connect again.',
 wake_plan:'Claude refused: starting it this way needs Claude Pro or higher.',
 wake_gone:'The scheduled task is no longer at Claude. Connect again.',
 wake_refused:'Claude refused to start.',
 payment_required:'Starting Claude needs Plus, our paid plan, which this account doesn’t have.',
};
const time=(at:number)=>new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'}).format(at);
// What a connection that is woken is doing, for the places that say Listening for another. undefined: it is not one, or it is off.
function waking(gid:string,now=Date.now()):Waking|undefined{
 if(!service?.on()||!wakeKey(local.workspace,gid))return undefined;
 const why=failed.get(gid),s=said.get(gid),contact=service.host()?.contactOf(gid),in_=contact?.listening&&contact.at!==null&&now<contact.at+CALLED+30_000;
 if(why)return{text:why,short:'Can’t start',failed:true,...s?.session?{session:s.session}:{}};
 if(in_)return{text:'Claude is looking at your messages',short:'Looking now'};
 if(starting.has(gid))return{text:'Starting Claude…',short:'Starting…'};
 if(s&&!s.started&&s.next_at&&s.next_at>now)return{text:`Claude will look at ${time(s.next_at)}`,short:`Looks at ${time(s.next_at)}`,more:`It can start ${s.limit} times an hour`,next:s.next_at};
 if(s?.at&&now<s.at+BOOT)return{text:`Claude started at ${time(s.at)}`,short:`Started ${time(s.at)}`,more:'It looks within a minute or so',next:s.at+BOOT};
 return{text:'Starts when you send',short:'Starts when you send'};
}
export function initWake(s:Service):void{service=s;setWakes(waking);}
const keyed=():string[]=>service?.on()?(service.host()?.grants??[]).map(g=>g.gid).filter(gid=>wakeKey(local.workspace,gid)):[];
export const wakes=(gid:string):boolean=>!!service?.on()&&!!wakeKey(local.workspace,gid);
export async function setWakeKey(gid:string,key:WakeKey|null):Promise<void>{
 said.delete(gid);failed.delete(gid);keepTried(gid,null);
 await commit(c=>{const workspace=structuredClone(c.workspace);keepWakeKey(workspace,gid,key,Date.now());return{...c,workspace,dirty:true};});
}
const reasonOf=(e:unknown):string|null=>e instanceof HostedApiError?FAILED[e.reason]??null:null;
export async function testWake(key:WakeKey,gid?:string):Promise<WakeSaid>{
 try{const s=await service!.send({...key,test:true});if(gid){said.set(gid,s);failed.delete(gid);keepTried(gid,null);backgroundRender();}return s;}
 catch(e){throw new Error(reasonOf(e)??'Claude could not be reached. Try again in a minute.');}
}
// Looks at every woken connection, starts what should be, and looks again when something will have changed.
export async function wakeRound():Promise<void>{
 clearTimeout(timer);timer=undefined;
 const host=service?.host(),gids=keyed();if(!host||!gids.length||looking||document.visibilityState!=='visible')return;
 looking=true;let next=Infinity;
 try{
  for(const gid of gids){
   const now=Date.now(),items=awaitingItems(now).filter(i=>now-i.createdAt<DAY&&i.createdAt>(tried()[gid]??0)&&(i.gid??connectionFor(local.workspace,host.grants,i.persona,i.taskId)?.gid)===gid);
   if(!items.length)continue;
   if(items.some(i=>!host.shows(gid,i.id))){if(now>=(asked.get(gid)??0)+10_000){asked.set(gid,now);host.address(gid);service!.publish();}next=Math.min(next,2000);}
   const waiting=()=>{const contact=host.contactOf(gid),live=host.leases.filter(l=>l.gid===gid&&leaseLive(l,contact,Date.now())),on=new Set(live.map(l=>l.task));return{contact,busy:on.size>0,waiting:items.filter(i=>host.shows(gid,i.id)&&!on.has(i.taskId)).map(i=>i.createdAt)};};
   const step=()=>wakeStep({now:Date.now(),...waiting(),said:said.get(gid)??null,failed:failed.has(gid)});
   let does=step();
   // What is known of its last call may be old: read before a start is spent.
   if(does&&'start' in does){await service!.contacts(host);await host.readLeases();if(service?.host()!==host)return;does=step();}
   if(!does)continue;
   if('look' in does){next=Math.min(next,does.look);continue;}
   const key=wakeKey(local.workspace,gid);if(!key)continue;
   starting.add(gid);backgroundRender();
   try{
    const s=await service!.send({...key,since:does.start});said.set(gid,{...s,...s.session?{}:said.get(gid)?.session?{session:said.get(gid)!.session!}:{}});
    if(s.tell)message(`Claude has started ${s.count} times this hour. It can start ${s.limit} times an hour, so Task&I will soon leave longer between starts. Each start answers everything that waits.`,{ms:15_000,at:null});
    if(s.why==='tried'){keepTried(gid,does.start);failed.set(gid,'Claude started twice and did not answer. Open what it did at Claude, then try again.');}
    else next=Math.min(next,s.next_at&&s.next_at>Date.now()&&!s.started?s.next_at-Date.now():15_000);
   }catch(e){const why=reasonOf(e);if(why)failed.set(gid,why);else next=Math.min(next,60_000);}
   finally{starting.delete(gid);backgroundRender();}
  }
 }catch{next=Math.min(next,60_000);}
 finally{looking=false;}
 if(next<Infinity)timer=setTimeout(()=>void wakeRound(),Math.max(500,next));
}
// A new press after a refusal, or after two starts that answered nothing.
export async function tryAgain(gid:string):Promise<void>{const key=wakeKey(local.workspace,gid);if(!key)return;failed.delete(gid);await testWake(key,gid);void wakeRound();}
globalThis.document?.addEventListener?.('visibilitychange',()=>{if(document.visibilityState==='visible')void wakeRound();});
