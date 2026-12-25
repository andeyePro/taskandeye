import{agentOf,personaName,recipientOf,taskAssignee,taskAuthor}from'./agent-exchange';
import{openBlockers}from'./blockers';
import type{Task,Workspace}from'./model';
import{placeNeedText,placeNeeds}from'./places';
import{assignedAway,delegatedTasks,deviceNeeds,heldUntil,needText,shortWhen,type NextConversation,type NextWait}from'./priority-navigation';
export type FocusLeft={task:Task;key:string;one:string;many:string;why:string;until?:number};
type LeftInput={ids:ReadonlySet<string>;waits:ReadonlyMap<string,NextWait>;tired:ReadonlySet<string>;conversation:NextConversation;now:number;locale?:string};
const closed=(t:Task):boolean=>t.state==='done'||t.state==='dropped';
const title=(t:Task):string=>{const s=t.title.trim().split('\n')[0]||'Untitled task';return`“${s.length>40?s.slice(0,39).trimEnd()+'…':s}”`;};
function agentName(w:Workspace,c:NextConversation,t:Task):string|null{
 const assigned=agentOf(taskAssignee(t));if(assigned)return personaName(assigned);
 const named=(persona:string|null|undefined)=>persona?personaName(persona):null;
 const items=[...(w.messages??[]).filter(m=>m.taskId===t.id&&m.withdrawnAt===undefined).map(m=>({at:m.createdAt,to:named(recipientOf(m.to)?.persona),by:named(agentOf(m.author))})),...c.replies.filter(r=>r.taskId===t.id).map(r=>({at:r.createdAt,to:named(recipientOf(r.to)?.persona),by:r.own?null:r.author}))].sort((a,b)=>b.at-a.at);
 return items.find(i=>i.to)?.to??items.find(i=>i.by)?.by??named(taskAuthor(t));
}
export function focusLeft(w:Workspace,{ids,waits,tired,conversation,now,locale}:LeftInput):FocusLeft[]|null{
 const byId=new Map(w.tasks.map(t=>[t.id,t])),open=w.tasks.filter(t=>ids.has(t.id)&&!closed(t)&&t.archivedAt===undefined),above=new Set<string>();
 for(const t of open)for(let p=t.parent;p!==null&&!above.has(p);p=byId.get(p)?.parent??null)above.add(p);
 const rest=open.filter(t=>t.completable!==false&&!(waits.get(t.id)==='steps'&&above.has(t.id))),shown=new Set(rest.map(t=>t.id));
 for(const t of rest)for(let p=t.parent;p!==null&&!shown.has(p);p=byId.get(p)?.parent??null)shown.add(p);
 const hold=heldUntil(w),devices=deviceNeeds(w),places=placeNeeds(w),{passed:_,...unpassed}=conversation,answered=delegatedTasks(w,unpassed,now).unread;
 const same=(key:string,words=key)=>({key,one:words,many:words,why:words});
 const reason=(t:Task):Omit<FocusLeft,'task'>|null=>{
  const wait=waits.get(t.id),steps=wait==='steps',blockers=openBlockers(w,t,byId);
  if(wait==='held'||steps&&hold(t)>now)return{...same('held',`on hold until ${shortWhen(hold(t),now,locale,true)}`),until:hold(t)};
  if((wait==='blocked'||steps)&&t.state==='blocked')return same('marked','marked Blocked');
  if(wait==='blocked'||steps&&blockers.length){
   const outside=blockers.filter(b=>!shown.has(b.id)),why=`blocked by ${title(outside[0]??blockers[0])}${blockers.length>1?` and ${blockers.length-1} more`:''}`;
   if(!outside.length)return{key:'others',one:'blocked by the others',many:'blocked by the others',why};
   const what=outside.length===1?title(outside[0]):`${outside.length} other tasks`;
   return{key:'needs '+outside.map(b=>b.id).sort().join(),one:`blocked by ${what}`,many:`blocked by ${what}`,why};
  }
  if(wait==='agent'||wait==='theirs'||wait==='reply'||steps&&assignedAway(w,t)){
   const agent=agentName(w,conversation,t);
   if(answered.get(t.id)?.agent)return same(`answered by ${answered.get(t.id)!.agent}`);
   if(t.assignedActorId!=null&&assignedAway(w,t)&&!agentOf(taskAssignee(t)))return same('with someone else');
   return agent?same(`with ${agent}`):wait==='reply'?{key:'reply',one:'waits for a reply',many:'wait for a reply',why:'waits for a reply'}:same('with an agent');
  }
  if(wait==='review')return{key:'review',one:'waits in Review',many:'wait in Review',why:'waits in Review'};
  if(wait==='deny')return{key:'deny',one:'has your Deny',many:'have your Deny',why:'has your Deny'};
  const need=wait==='device'?needText(devices(t),w):wait==='place'?placeNeedText(w,places(t)):tired.has(t.id)?'more energy':null;
  return need===null?null:{key:'need '+need,one:`needs ${need}`,many:`need ${need}`,why:`needs ${need}`};
 };
 const out:FocusLeft[]=[];
 for(const task of rest){const r=reason(task);if(!r)return null;out.push({task,...r});}
 // The largest group first, as the line says them.
 const size=new Map<string,number>();for(const x of out)size.set(x.key,(size.get(x.key)??0)+1);
 const first=new Map([...size.keys()].map((k,i)=>[k,i]));
 return out.sort((a,b)=>size.get(b.key)!-size.get(a.key)!||first.get(a.key)!-first.get(b.key)!);
}
// "6 left: 4 with Claude, 1 on hold until 4 Mar, 1 needs Study Mac."
export function focusLeftText(left:readonly FocusLeft[],now:number,locale?:string):string{
 const groups=new Map<string,FocusLeft[]>();for(const x of left)groups.set(x.key,[...groups.get(x.key)??[],x]);
 const words=(g:readonly FocusLeft[]):string=>{
  if(g.length===1)return g[0].one;if(g[0].until===undefined)return g[0].many;
  const until=g.map(x=>x.until!),soonest=Math.min(...until);return`on hold until ${shortWhen(soonest,now,locale,true)}${until.some(u=>u!==soonest)?' or later':''}`;
 };
 const list=[...groups.values()],n=left.length;
 return`Nothing${left.some(x=>x.key.startsWith('answered'))?' else':''} for you right now. ${n} left${list.length===1?`, ${n>1?'all ':''}${words(list[0])}`:`: ${list.map(g=>`${g.length} ${words(g)}`).join(', ')}`}.`;
}
