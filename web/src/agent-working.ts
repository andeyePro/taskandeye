import type{AgentLeaseRecord}from'./agent-exchange';
export const WORKING_MS=90*60*1000;
// A lease shows as live until its end (the cap) and while its connection is alive: listening, or called lately, as the
// "Listening" line says. Where the connection is not known it counts as alive, and so does one first seen on the lease since
// that was last read (`since`, `contact.read`): the read may predate the call that took it.
export const leaseLive=(lease:{until:number}|undefined,contact:{listening:boolean;read?:number}|undefined,now:number,since?:number):boolean=>lease!==undefined&&lease.until>now&&(contact===undefined||contact.listening||since!==undefined&&contact.read!==undefined&&since>contact.read);
// since: when the lease was taken or, if this device came late, when it was last renewed; until: when it lapses.
export type WorkSpan={agent:string;since:number;until:number;gid?:string};
export type Lapsed={read:number;leases:readonly(WorkSpan&{task:string})[]};
export type Working={state:'working'|'stopped';agent:string;since:number;until:number;gid?:string};
export const REPLY_GRACE_MS=2*60*1000;
// gid: the connection an agent's message is from, where it is known (a reply the agent's grant holds); id: the message's.
export type SeenMessage={at:number;agent:boolean;gid?:string;id?:string};
export const leaseStates=(leases:readonly{task:string;agent:string;until:number;gid?:string}[],now:number)=>leases.map(({until,...l})=>({...l,live:until>now}));
// Tokens an agent has recorded on a task (record_usage), by grant in the hosted build.
export type Spent={task:string;gid?:string;tokens:number};
// What the agent holding a task has spent on it: its own grant's, or, where the grant is not known, every agent's.
export const tokensSpent=(spent:readonly Spent[],task:string,gid?:string):number=>spent.filter(s=>s.task===task&&(gid===undefined||s.gid===gid)).reduce((n,s)=>n+s.tokens,0);
export function observeLeases(spans:ReadonlyMap<string,WorkSpan>,leases:readonly AgentLeaseRecord[],now:number):Map<string,WorkSpan>{
  const next=new Map(spans);
  for(const{task,agent,until,gid}of leases){
    const prev=next.get(task);
    next.set(task,prev&&prev.agent===agent&&(prev.gid===undefined||gid===undefined||prev.gid===gid)&&now<=prev.until?{...prev,until:Math.max(prev.until,until),...(gid?{gid}:{})}:{agent,since:now,until,...(gid?{gid}:{})});
  }
  return next;
}
export function trackSpans(spans:ReadonlyMap<string,WorkSpan>,leases:readonly AgentLeaseRecord[],messages:(task:string)=>readonly SeenMessage[],now:number,queued:(task:string,agent:string)=>boolean=()=>false,lapsed?:Lapsed):Map<string,WorkSpan>{
  const known=lapsed?new Map<string,WorkSpan>([...[...spans].filter(([,s])=>s.until>lapsed.read),...lapsed.leases.map(({task,...s}):[string,WorkSpan]=>[task,s])]):spans,seen=observeLeases(known,leases,now);
  return new Map([...seen].filter(([task,span])=>leases.some(l=>l.task===task&&l.until>now)||workingState(span,false,messages(task),now,queued(task,span.agent),0)!==null));
}
export const agentAnswered=(messages:readonly{at:number;agent:boolean}[],receipts:readonly number[]=[]):boolean=>{
  const owner=Math.max(-Infinity,...messages.filter(m=>!m.agent).map(m=>m.at));
  return messages.some(m=>m.agent&&m.at>owner)||receipts.some(at=>at>owner);
};
export function workingState(span:WorkSpan|undefined,live:boolean,messages:readonly SeenMessage[],now:number,queued=false,grace=REPLY_GRACE_MS):Working|null{
  if(!span)return null;
  const{gid,since}=span,theirs=messages.filter(m=>!m.agent||gid===undefined||m.gid===undefined||m.gid===gid);
  const answered=Math.max(-Infinity,...theirs.filter(m=>m.agent&&m.at>=since).map(m=>m.at));
  if(answered>-Infinity){
    const again=Math.min(...theirs.filter(m=>!m.agent&&m.at>answered).map(m=>m.at));
    if(!live||again===Infinity)return null;
    span={...span,since:again};
  }
  if(live)return{state:'working',...span};
  const{until}=span;
  if(theirs.some(m=>m.at>until))return null;
  return until+grace<=now&&!queued?{state:'stopped',...span}:null;
}
