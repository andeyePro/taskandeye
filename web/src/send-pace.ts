import{agentOf,taskAssignee}from'./agent-exchange';
import type{Message,Task,Workspace}from'./model';
import{equalRecord}from'./storage';
export type Need='now'|'soon'|'later';
export const JOIN=2000,SOON_GAP=25_000,LATER=22_000,SPREAD=8000,IDLE=8000;
export const LATER_KEYS:ReadonlySet<string>=new Set<string>(['drafts','editDrafts','folds','readMarks','energy','energyLog','deviceKinds','unlinkedDevices','timeDevices','requiredFeatures','version']);
// What an agent stopped at a question or a permission reads.
const NOW_KEYS=new Set<string>(['agentAuthority','denyChecks','briefs']);
const TYPED=new Set<string>(['context','action','edited']);
type Row=Record<string,unknown>;
const keysOf=(a:object,b:object):Set<string>=>new Set([...Object.keys(a),...Object.keys(b)]);
const changedKeys=(a:object,b:object):string[]=>[...keysOf(a,b)].filter(k=>!equalRecord((a as Row)[k],(b as Row)[k]));
const later=(a:Need|null,b:Need):Need=>a==='now'||b==='now'?'now':a==='soon'||b==='soon'?'soon':'later';
function ofMessages(was:readonly Message[],now:readonly Message[]):Need{
 const old=new Map(was.map(m=>[m.id,m]));let need:Need=now.length<was.length?'soon':'later';
 for(const m of now){const before=old.get(m.id);if(before&&equalRecord(before,m))continue;if(agentOf(m.author)===null)return'now';if(m.assistant)need='soon';}
 return need;
}
function ofTasks(was:readonly Task[],now:readonly Task[],typing:boolean):Need{
 const old=new Map(was.map(t=>[t.id,t]));let need:Need=now.length!==was.length||now.some((t,i)=>t.id!==was[i]!.id)?'soon':'later';
 for(const t of now){
  const before=old.get(t.id);
  if(!before){if(agentOf(taskAssignee(t))!==null)return'now';continue;}
  const keys=changedKeys(before,t);
  if(keys.includes('state')||keys.includes('agentAsk')||keys.includes('allowance')||taskAssignee(before)!==taskAssignee(t)&&agentOf(taskAssignee(t))!==null)return'now';
  if(!typing&&keys.length||keys.some(k=>!TYPED.has(k)))need='soon';
 }
 return need;
}
// How soon the difference must go; null where there is none, so there is nothing to send. `typing`: notes are being typed in, so
// what changed in them is on its way to more.
export function needOf(sent:Workspace,now:Workspace,typing=false):Need|null{
 let need:Need|null=null;
 for(const key of changedKeys(sent,now)){
  need=later(need,key==='messages'?ofMessages(sent.messages??[],now.messages??[]):key==='tasks'?ofTasks(sent.tasks,now.tasks,typing)
   :key==='entries'?ofEntries(sent,now):NOW_KEYS.has(key)?'now':LATER_KEYS.has(key)?'later':'soon');
  if(need==='now')break;
 }
 return need;
}
// Focused time is saved as it passes; a time entry of any other kind someone made.
function ofEntries(sent:Workspace,now:Workspace):Need{
 const old=new Map(sent.entries.map(e=>[e.id,e]));
 return now.entries.length<sent.entries.length||now.entries.some(e=>e.source!=='focus'&&!equalRecord(old.get(e.id),e))?'soon':'later';
}
// When what is due at `due` goes, with this device last touched at `touched`: someone who has just stopped may be picking up another device, so
// what waits goes then, whoever made it. A device nobody has touched for a while keeps to `due`.
export const orIdle=(due:number,touched:number,now:number):number=>now-touched<20_000?Math.min(due,touched+IDLE):due;
export const sendAt=(need:Need,at:number,soonAt:number,chance=Math.random()):number=>need==='now'?at+JOIN:need==='soon'?Math.max(at+JOIN,soonAt+SOON_GAP):at+LATER+chance*SPREAD;
