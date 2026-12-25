import{openBlockers}from'./blockers';
import type{Task,Workspace}from'./model';
import{doableAt,placeNeeds}from'./places';
import{assignedAway,deviceNeeds,doableHere,heldUntil,type Hold,type NextWait}from'./priority-navigation';
export type Blocker={kind:'needs';tasks:Task[];ready:boolean}|{kind:'message';hold?:Hold}|{kind:'deny'|'marked'|'place'|'device'|'agent'|'review'}|{kind:'held';until:number;from:Task};
export type BlockedBy=readonly[Blocker,...Blocker[]];
const RANK=(b:Blocker):number=>b.kind==='needs'?b.ready?0:6:{review:0,message:1,marked:2,place:3,device:4,held:5,deny:7,agent:8}[b.kind];
// waits: nextWaits, for this device and place; holds, free: delegatedTasks'; working: the tasks an agent is at work on.
export function blockedTasks(w:Workspace,waits:ReadonlyMap<string,NextWait>,{holds,free,working,here,place}:{holds:ReadonlyMap<string,Hold>;free?:ReadonlySet<string>;working?:ReadonlySet<string>;here:readonly string[]|null;place:string|null},now=Date.now()):Map<string,BlockedBy>{
  const byId=new Map(w.tasks.map(t=>[t.id,t])),hold=heldUntil(w),devices=deviceNeeds(w),places=placeNeeds(w),out=new Map<string,BlockedBy>();
  for(const t of w.tasks){
    const wait=waits.get(t.id);if(wait===undefined||wait==='done'||wait==='abandoned'||wait==='time'||wait==='theirs'||t.archivedAt!==undefined)continue;
    // The core names the first of a task's reasons, in this order; those it passed over do not hold, and those after may too.
    const from=(...after:NextWait[]):boolean=>wait==='steps'||t.state==='blocked'||after.includes(wait),list:Blocker[]=[];
    const needs=openBlockers(w,t,byId),marked=t.state==='blocked';
    if(needs.length&&from('held','blocked'))list.push({kind:'needs',tasks:needs,ready:needs.some(b=>!waits.has(b.id))});
    if(marked)list.push({kind:'marked'});
    const until=hold(t);if(until&&from('held')&&(wait==='held'||until>now)){let up=t;for(const seen=new Set<string>();up.holdUntil!==until&&up.parent!==null&&!seen.has(up.id);){seen.add(up.id);up=byId.get(up.parent)??t;if(up===t)break;}list.push({kind:'held',until,from:up.holdUntil===until?up:t});}
    if(from('held','blocked','agent')&&(t.assignedActorId!=null&&assignedAway(w,t)||!!working?.has(t.id)&&!free?.has(t.id)))list.push({kind:'agent'});
    const message=holds.get(t.id);if(wait==='reply'||message&&from('held','blocked'))list.push({kind:'message',...(message?{hold:message}:{})});
    if(wait==='deny'||wait==='review')list.push({kind:wait});
    if(!doableHere(devices(t),here))list.push({kind:'device'});
    if(!doableAt(places(t),place))list.push({kind:'place'});
    if(!list.length&&wait==='agent')list.push({kind:'agent'});
    if(list.length)out.set(t.id,list.sort((a,b)=>RANK(a)-RANK(b)) as unknown as BlockedBy);
  }
  return out;
}
