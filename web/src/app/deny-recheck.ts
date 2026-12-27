import{askAll,asksFor,dueThen,lastAsked,lastDue,nextDue,ticked,type Ask,type DenySchedule,type Reader,type Ticked}from'../deny-recheck';
import{sentDeny}from'../deny-checks';
import{connectionFor,personaName}from'../agent-exchange';
import{shortTaskLink}from'../navigation';
import type{Workspace}from'../model';
import{connectedGrants}from'./agent-connections';
import{denialsOf}from'./deny';
import{error,message}from'./dom';
import{inNativeMode}from'./native-owner';
import{backgroundRender,local,render,viewCommit}from'./state';
// Checking every ticked Deny again (../deny-recheck.ts), by a press in Settings (settings-deny.ts) or by its days and time.
// The connection that reads a message on a task; outside the hosted build an agent that reads here covers every task.
const reader:Reader=(to,task)=>{
 if(!globalThis.TASKANDEYE_HOSTED)return to.gid??'';
 const grants=connectedGrants().filter(c=>to.gid===undefined||c.gid===to.gid);return connectionFor(local.workspace,grants,to.persona,task)?.gid??null;
};
const link=(w:Workspace)=>(task:string,m:string)=>shortTaskLink(w,task,m,false);
type RecheckNow={items:readonly Ticked[];asks:Ask[];unread:readonly Ticked[];last:ReturnType<typeof lastAsked>;schedule:DenySchedule|undefined;next:number|null};
export function recheckNow(now=Date.now()):RecheckNow{
 const w=local.workspace,items=ticked(w,denialsOf(w),now);
 return{items,...asksFor(items,reader),last:lastAsked(w),schedule:w.denySchedule,next:nextDue(w.denySchedule,now)};
}
const ask=async(choose:(w:Workspace)=>readonly Ticked[],slot:number):Promise<Ask[]>=>{
 const id=local.workspace.id;let sent:Ask[]=[];
 await viewCommit(c=>{if(c.workspace.id!==id)return null;const{asks}=asksFor(choose(c.workspace),reader);sent=asks;return askAll(c.workspace,asks,slot,Date.now(),link(c.workspace))?{...c,dirty:true}:null;},true);
 return sent;
};
export async function checkAll():Promise<void>{
 if(inNativeMode()||local.workspace.nativeLive)throw new Error('Messages are sent from your Mac here. Nothing was asked.');
 const sent=await ask(w=>ticked(w,denialsOf(w)),Date.now());render();
 if(sent.length)message(`Asked ${new Intl.ListFormat('en-GB').format([...new Set(sent.map(a=>personaName(a.persona)))])} to check ${sent.reduce((n,a)=>n+a.items.length,0)} again.`);
}
let timer:ReturnType<typeof setTimeout>|undefined,sending=false;
export function armRecheck():void{
 clearTimeout(timer);const w=local.workspace,s=w.denySchedule;if(!s?.days.length||sending||inNativeMode()||w.nativeLive)return;
 const now=Date.now(),slot=lastDue(s,now),next=nextDue(s,now)!;timer=setTimeout(armRecheck,Math.max(1000,Math.min(next-now+500,2**31-1)));
 if(slot===null||!w.denyChecks?.length||!w.messages?.some(m=>m.author==='local'&&sentDeny(m.text,m.to)))return;
 const due=(x:Workspace)=>dueThen(ticked(x,denialsOf(x),now),slot,x);
 if(!asksFor(due(w),reader).asks.length)return;
 sending=true;void ask(due,slot).then(()=>{sending=false;backgroundRender();},e=>{sending=false;error(e,'',null);});
}
