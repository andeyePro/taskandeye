import type{Task,Workspace}from'./model';
import{resolveTaskDates}from'./basic-dates';
import{assignedAway,shortWhen}from'./priority-navigation';
export type DeckItem={id:string;title:string;kind:'overdue'|'due'|'urgent';at:number|null};
export const DAY=86400000;
const name=(t:Task):string=>t.title.trim().split('\n')[0]||'Untitled task';
export function deckItems(w:Pick<Workspace,'tasks'|'personal'>,now:number,until:number|undefined,skip:ReadonlySet<string>,urgentIds:ReadonlySet<string>):DeckItem[]{
 const horizon=until??now+DAY,items:DeckItem[]=[];
 for(const t of w.tasks){
  if(skip.has(t.id)||t.state!=='open'&&t.state!=='blocked'||t.archivedAt!==undefined||assignedAway(w as Workspace,t))continue;
  const{kind,value}=resolveTaskDates(t),dated=(kind==='hardDeadline'||kind==='due')&&value!==null;
  if(dated&&value<now)items.push({id:t.id,title:name(t),kind:'overdue',at:value});
  else if(dated&&value<horizon)items.push({id:t.id,title:name(t),kind:'due',at:value});
  else if(urgentIds.has(t.id))items.push({id:t.id,title:name(t),kind:'urgent',at:dated?value:null});
 }
 return items.sort((a,b)=>(a.at??Infinity)-(b.at??Infinity)||(a.title<b.title?-1:1));
}
const dayStart=(ms:number):number=>new Date(new Date(ms).setHours(0,0,0,0)).getTime();
// "due 15:30" today, "due tomorrow 09:00" the next day, else the usual short date.
export function deckWhy(i:DeckItem,now:number,locale?:string):string{
 if(i.kind==='urgent')return 'Next warns about it';
 const tomorrow=Math.round((dayStart(i.at!)-dayStart(now))/DAY)===1,time=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit'}).format(i.at!);
 return `${i.kind==='overdue'?'overdue since':'due'} ${tomorrow?`tomorrow ${time}`:shortWhen(i.at!,now,locale,true)}`;
}
