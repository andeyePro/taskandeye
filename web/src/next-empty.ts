import{deviceNeeds,hereKind,inheritedNeed,needText}from'./priority-navigation';
import type{NextWait}from'./priority-navigation';
import{placeName,placeNeedText,placeNeeds,inheritedPlaces}from'./places';
import{type Task,type Workspace}from'./model';
const closed=(t:Task):boolean=>t.state==='done'||t.state==='dropped';

export type NothingWhy={kind:'place'|'device';needs:string[];count:number;others:number;text:string;rest:string};
const title=(t:Task):string=>t.title.trim().split('\n')[0]||'Untitled task';
// ids: the tasks a focus holds, or null for all. waits: nextWaits here. null: nothing holds back more than half of them.
export function nothingWhy(w:Workspace,ids:ReadonlySet<string>|null,waits:ReadonlyMap<string,NextWait>,here:readonly string[]|null):NothingWhy|null{
 const left=w.tasks.filter(t=>(!ids||ids.has(t.id))&&!closed(t)&&t.archivedAt===undefined&&t.completable!==false&&waits.has(t.id)&&waits.get(t.id)!=='steps'),devices=deviceNeeds(w),places=placeNeeds(w);
 const groups=new Map<string,{kind:'place'|'device';needs:string[];tasks:Task[]}>();
 for(const t of left){
  const kind=waits.get(t.id);if(kind!=='place'&&kind!=='device')continue;
  const needs=kind==='place'?places(t):devices(t),key=`${kind} ${[...needs].sort().join()}`,g=groups.get(key)??{kind,needs,tasks:[]};
  g.tasks.push(t);groups.set(key,g);
 }
 const most=[...groups.values()].sort((a,b)=>b.tasks.length-a.tasks.length)[0];
 if(!most||most.tasks.length*2<=left.length)return null;
 const n=most.tasks.length,from=new Map<string,Task>(),of=(t:Task)=>(most.kind==='place'?inheritedPlaces(w,t):inheritedNeed(w,t))?.from??t;
 for(const t of most.tasks)from.set(of(t).id,of(t));
 // One task carries it for all of them, or each has it, or several do.
 const who=from.size===1?title([...from.values()][0]!):`${n} tasks`,verb=from.size===1?'is':'are',device=hereKind(here),others=left.length-n;
 const text=most.kind==='place'?`${who} ${verb} set to ${placeNeedText(w,most.needs)}, and this ${device} isn’t there.`:`${who} ${verb} set to ${needText(most.needs,w)}, and this ${/^device$/.test(device)?'isn’t one':`is ${/^[aeiou]/i.test(device)?'an':'a'} ${device}`}.`;
 return{kind:most.kind,needs:most.needs,count:n,others,text,rest:`${n} ${n===1?'task waits':'tasks wait'} for this${others?`, ${others} for other reasons`:''}.`};
}
export const placesToBe=(w:Workspace,why:NothingWhy):{id:string;words:string}[]=>why.kind==='place'?why.needs.slice(0,2).map(id=>({id,words:why.needs.length===1?'I’m there now':`I’m at ${placeName(w,id)}`})):[];
