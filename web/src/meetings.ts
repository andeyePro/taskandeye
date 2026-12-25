import{type Task,type Workspace}from'./model';
import{localDate,localInstant,nextFor,occurrenceDue,occurrenceEnd}from'./repeats';
const PROMISE_TAG='meeting:promise';
export const REMINDERS=['off','2h','24h','48h'] as const;
export type Reminder=typeof REMINDERS[number];
const reminderOf=(t:Pick<Task,'tags'>):Reminder|undefined=>REMINDERS.find(r=>t.tags?.includes('meeting:'+r));
export const isMeetingTag=(tag:string):boolean=>tag.startsWith('meeting:');
export const isMeeting=(t:Pick<Task,'tags'|'repeat'>):t is Task&Required<Pick<Task,'repeat'>>=>t.repeat!==undefined&&reminderOf(t)!==undefined;
const isPromise=(t:Pick<Task,'tags'>):boolean=>!!t.tags?.includes(PROMISE_TAG);
export const isOpen=(t:Task):boolean=>(t.state==='open'||t.state==='blocked')&&t.archivedAt===undefined;
type Meeting=Task&Required<Pick<Task,'repeat'>>;
const meetingReminder=(t:Task):Reminder=>reminderOf(t)!;
// A repeat set from a deadline runs from midnight until it (app/repeat.ts), so its time is its end; any other's is its start.
const untilTime=({repeat:{rule}}:Meeting):boolean=>rule.time==='00:00'&&rule.endTime!==undefined;
export const meetingTime=(t:Meeting):number=>untilTime(t)?occurrenceDue(t)??occurrenceEnd(t.repeat.rule,t.repeat.at)!:t.repeat.at;
const dayStart=(at:number,zone:string):number=>localInstant(localDate(at,zone),'00:00',zone);
function remindAt(t:Meeting):number{
 const at=meetingTime(t),r=meetingReminder(t);return r==='off'?dayStart(at,t.repeat.rule.timeZone):at-parseInt(r)*3600_000;
}
type MeetingWaits={meetings:ReadonlyMap<string,number>;points:ReadonlyMap<string,number>};
const NONE:MeetingWaits={meetings:new Map(),points:new Map()};
export function meetingWaits(w:Pick<Workspace,'tasks'>):MeetingWaits{
 const open=w.tasks.filter((t):t is Meeting=>isMeeting(t)&&isOpen(t));if(!open.length)return NONE;
 const children=new Map<string,Task[]>(),points=new Map<string,number>();
 for(const t of w.tasks)if(t.parent!==null){const list=children.get(t.parent);if(list)list.push(t);else children.set(t.parent,[t]);}
 for(const t of open){const at=meetingTime(t),stack=[...children.get(t.id)??[]];for(let p=stack.pop();p;p=stack.pop())if(!isPromise(p)){points.set(p.id,at);stack.push(...children.get(p.id)??[]);}}
 return{meetings:new Map(open.map(t=>[t.id,Math.max(remindAt(t),t.holdUntil)])),points};
}
export function letGo(w:Workspace,id:string,at:number):Task[]{
 const t=w.tasks.find(t=>t.id===id);if(!t||!isMeeting(t)||!isOpen(t))return[];
 const left=w.tasks.filter(x=>x.parent===id&&isOpen(x));
 if(left.length&&!nextFor(t.repeat,at))throw new Error('This meeting has no more dates. Change when its repeat ends, or finish its points first.');
 for(const x of left)x.parent=t.parent;return left;
}
export function takeOn(w:Workspace,id:string,left:readonly Task[]):void{
 if(!left.length)return;const series=w.tasks.find(t=>t.id===id)!.repeat!.series,next=w.tasks.find(t=>t.repeat?.series===series&&isOpen(t))!;
 for(const x of left)x.parent=next.id;
}
