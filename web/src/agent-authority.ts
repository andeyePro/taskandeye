import {AGENT_PERSONAS} from './agent-exchange';
import type {Task,Workspace} from './model';

// The reversible kinds, sorted, which a grouped ask may also be. Grants and scopes are not kinds and never can be.
export const AUTHORITY_KINDS=['assign','close','edit','move','return','schedule'] as const;
export const DESTRUCTIVE_KINDS=['connect','delegate','delete'] as const;
export const GRANT_KINDS:readonly AuthorityKind[]=[...AUTHORITY_KINDS,...DESTRUCTIVE_KINDS].sort();
export type AuthorityKind=typeof AUTHORITY_KINDS[number]|typeof DESTRUCTIVE_KINDS[number];
export const destructive=(k:string):boolean=>(DESTRUCTIVE_KINDS as readonly string[]).includes(k);
// A grant belongs to the persona, not to one connection, so it survives reconnecting the same agent.
export type AuthorityGrant={id:string;persona:string;kinds:AuthorityKind[];root:string|null;of:'own'|'held'|'any';until:number|null;at:number};
export type ReviewerGrant={id:string;gid:string;at:number};
export type AgentAuthority={grants:AuthorityGrant[];reviewers?:ReviewerGrant[]};

const record=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x);
const instant=(x:unknown):x is number=>Number.isSafeInteger(x)&&(x as number)>=0&&(x as number)<=253402300799999;
const uuid=(x:unknown)=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
export function validateAgentAuthority(w:Workspace):void{
 const a:unknown=w.agentAuthority;if(a===undefined)return;
 const ids=new Set<string>(),tasks=new Set(w.tasks.map(t=>t.id));
 if(!record(a)||!['grants','grants,reviewers'].includes(Object.keys(a).sort().join())||!Array.isArray(a.grants)||a.reviewers!==undefined&&!Array.isArray(a.reviewers))throw new Error('Invalid agent permissions.');
 for(const g of a.grants){
  if(!record(g)||Object.keys(g).sort().join()!=='at,id,kinds,of,persona,root,until'||!uuid(g.id)||ids.has(g.id as string)||typeof g.persona!=='string'||!Object.hasOwn(AGENT_PERSONAS,g.persona)
   ||!Array.isArray(g.kinds)||!g.kinds.length||g.kinds.some((k,i,kinds)=>!GRANT_KINDS.includes(k)||i>0&&kinds[i-1]>=k)
   ||!(g.root===null||typeof g.root==='string'&&tasks.has(g.root))||!['own','held','any'].includes(g.of as string)||!(g.until===null||instant(g.until))||!instant(g.at))throw new Error('Invalid agent permissions.');
  ids.add(g.id as string);
 }
 const gids=new Set<string>();
 for(const r of (a.reviewers??[]) as unknown[]){
  if(!record(r)||Object.keys(r).sort().join()!=='at,gid,id'||!uuid(r.id)||ids.has(r.id as string)||!uuid(r.gid)||gids.has(r.gid as string)||!instant(r.at))throw new Error('Invalid agent permissions.');
  ids.add(r.id as string);gids.add(r.gid as string);
 }
}
export const reviews=(w:Workspace,gid:string):boolean=>(w.agentAuthority?.reviewers??[]).some(r=>r.gid===gid);
// A task is held by an agent while it carries its agent:<persona> tag; it is the agent's own when the agent also added it.
export const holds=(t:Pick<Task,'tags'>,persona:string):boolean=>(t.tags??[]).includes('agent:'+persona);
export const ownTask=(t:Pick<Task,'tags'|'originSource'>,persona:string):boolean=>t.originSource==='agent:'+persona&&holds(t,persona);
// The task at or under `root` (any task when it is null).
export function within(w:Workspace,task:string,root:string|null):boolean{
 if(root===null)return true;
 const byId=new Map(w.tasks.map(t=>[t.id,t]));
 for(let t=byId.get(task),n=0;t&&n<=w.tasks.length;t=t.parent===null?undefined:byId.get(t.parent),n++)if(t.id===root)return true;
 return false;
}
// The grant that lets `persona` make a change of `kind` to `task` alone, inside the connection's `scope`, or null.
// A move names its new `parent`, which must be inside the same grant's root and the scope too. It reads only the
// workspace, never anything an agent sent.
export function authorised(w:Workspace,persona:string,kind:AuthorityKind,task:string,scope:string|null,now:number,parent?:string):string|null{
 const t=w.tasks.find(x=>x.id===task);
 if(!t||!within(w,task,scope)||parent!==undefined&&!within(w,parent,scope))return null;
 const grant=(w.agentAuthority?.grants??[]).find(g=>g.persona===persona&&g.kinds.includes(kind)&&(g.until===null||g.until>now)&&within(w,task,g.root)&&(parent===undefined||within(w,parent,g.root))
  &&(g.of==='any'||g.of==='held'&&holds(t,persona)||g.of==='own'&&ownTask(t,persona)));
 if(!grant||parent===undefined)return grant?.id??null;
 // A move must not bring the task under the root of another grant that does more than move, which would lend it that grant.
 const lends=(w.agentAuthority?.grants??[]).some(g=>g.id!==grant.id&&g.persona===persona&&(g.until===null||g.until>now)&&g.kinds.some(k=>k!=='move')&&g.root!==null&&within(w,parent,g.root)&&!within(w,task,g.root));
 return lends?null:grant.id;
}
export const grantFor=(w:Workspace,persona:string,kind:AuthorityKind,now:number):string|null=>(w.agentAuthority?.grants??[]).find(g=>g.persona===persona&&g.kinds.includes(kind)&&(g.until===null||g.until>now))?.id??null;
export function authorisedTake(w:Workspace,persona:string,task:string,scope:string|null,now:number):string|null{
 const t=w.tasks.find(x=>x.id===task);
 if(!t||t.originSource!=='agent:'+persona||!within(w,task,scope))return null;
 return (w.agentAuthority?.grants??[]).find(g=>g.persona===persona&&g.kinds.includes('assign')&&(g.until===null||g.until>now)&&within(w,task,g.root)&&g.of!=='held')?.id??null;
}
export const personaGrants=(w:Workspace,personas:readonly string[],now:number)=>(w.agentAuthority?.grants??[]).filter(g=>personas.includes(g.persona)&&(g.until===null||g.until>now)).map(({kinds,root,of,until})=>({kinds,root,of,until}));
// The grant kind that lets an agent take an action of this kind without asking (agent parity): Reopen, Abandon, Done for
// a branch and Done on a conversation are a close's, as the same verb undone or ended another way; Archive and Restore a
// move's, as where a task is kept. Null for an action no grant covers.
const ACTION_GRANTS:Readonly<Record<string,AuthorityKind>>={add_place:'edit',rename_place:'edit',remove_place:'delete',reopen:'close',abandon:'close',close_branch:'close',thread_done:'close',archive:'move',restore:'move',delete_task:'delete'};
export const grantKind=(action:string):AuthorityKind|null=>GRANT_KINDS.includes(action as AuthorityKind)?action as AuthorityKind:ACTION_GRANTS[action]??null;
export function cappedAuthority(w:Workspace,cap:readonly string[]|null|undefined):Workspace{
 if(!cap||!w.agentAuthority)return w;
 return {...w,agentAuthority:{...w.agentAuthority,grants:w.agentAuthority.grants.map(g=>({...g,kinds:g.kinds.filter(k=>cap.includes(k))})).filter(g=>g.kinds.length)}};
}
// The connect grant that lets `persona` connect another agent to `task`, inside the connection's `scope`, or null.
export function connectGrant(w:Workspace,persona:string,task:string,scope:string|null,now:number):string|null{
 if(!w.tasks.some(t=>t.id===task)||!within(w,task,scope))return null;
 return (w.agentAuthority?.grants??[]).find(g=>g.persona===persona&&g.kinds.includes('connect')&&(g.until===null||g.until>now)&&within(w,task,g.root))?.id??null;
}
// The kinds `persona` holds anywhere in the branch at `task`: what an agent it connects there may be given, never more.
export const branchKinds=(w:Workspace,persona:string,task:string,now:number):AuthorityKind[]=>GRANT_KINDS.filter(k=>(w.agentAuthority?.grants??[]).some(g=>g.persona===persona&&g.kinds.includes(k)&&(g.until===null||g.until>now)&&(within(w,task,g.root)||g.root!==null&&within(w,g.root,task))));
export const KIND_ORDER:readonly AuthorityKind[]=['close','return','assign','edit','move','schedule'];
const KIND_WORDS:Readonly<Record<AuthorityKind,string>>={close:'close',return:'give back',assign:'reassign',edit:'edit',move:'move',schedule:'reschedule',delegate:'assign to others',delete:'delete',connect:'connect other agents'};
const OF_WORDS={own:'its own tasks',held:'tasks it holds',any:'any task'};
type Worded=Pick<AuthorityGrant,'kinds'|'of'|'root'|'until'>;
export const kindWords=(g:{kinds:readonly string[]}):string=>{const words=[...KIND_ORDER,...DESTRUCTIVE_KINDS].filter(k=>g.kinds.includes(k)).map(k=>KIND_WORDS[k]);return words.length>1?words.slice(0,-1).join(', ')+' and '+words.at(-1):words[0];};
// Whose tasks a grant covers says nothing of connect, which is read apart: “edit its own tasks and connect other agents”.
const doWords=(g:Pick<Worded,'kinds'|'of'>,all=false):string=>{
 const rest=g.kinds.filter(k=>k!=='connect'),connect=g.kinds.includes('connect')?KIND_WORDS.connect:'';
 return rest.length?`${all?'do anything to':kindWords({kinds:rest})} ${OF_WORDS[g.of]}${connect?' and '+connect:''}`:connect;
};
const untilDate=(until:number):string=>'until '+new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric'}).format(until-1);
export function grantWords(g:Worded,place:string):string{
 return `May ${doWords(g)} ${g.root===null?'anywhere':'under '+place}, ${g.until===null?'until removed':untilDate(g.until)}`;
}
// The same grant as Account lists it: where it applies first, since that is the part read, then the rest kept short.
// “Task&I” and “May do anything to any task”; a grant with no root applies to the “Whole workspace”.
export function grantLine(g:Worded,place:string):{where:string;what:string}{
 const all=KIND_ORDER.every(k=>g.kinds.includes(k))&&!g.kinds.some(destructive);
 return{where:g.root===null?'Whole workspace':place,what:`May ${doWords(g,all)}${g.until===null?'':', '+untilDate(g.until)}`};
}
