import type{Task}from'./model';
import{agentOf,taskAssignee,taskAuthor}from'./agent-exchange';
import type{NextWait}from'./priority-navigation';
export const UNAVAILABLE=[
 {key:'future-start',wait:'held',label:'Future start'},{key:'needs-first',wait:'blocked',label:'Blocked by task'},
 {key:'another-device',wait:'device',label:'Another device'},{key:'another-place',wait:'place',label:'Another place'},
 {key:'with-agent',wait:'agent',label:'With an agent'},{key:'awaiting-reply',wait:'reply',label:'Awaiting a reply'},
] as const satisfies readonly{key:string;wait:NextWait;label:string}[];
export type PeopleFilter={readonly setBy:readonly string[];readonly assignedTo:readonly string[];readonly unavailable?:readonly string[]};
export type People={setBy:string;assignedTo:string};
export const NO_PEOPLE_FILTER:PeopleFilter={setBy:[],assignedTo:[]};
export const filtering=(f:PeopleFilter):boolean=>f.setBy.length>0||f.assignedTo.length>0||!!f.unavailable?.length;
export const unavailableAllow=(f:PeopleFilter,wait:NextWait|undefined):boolean=>{const reason=UNAVAILABLE.find(u=>u.wait===(wait==='theirs'?'agent':wait));return !reason||!f.unavailable?.includes(reason.key);};
export const peopleAllow=(f:PeopleFilter,p:People,wait?:NextWait):boolean=>(!f.setBy.length||f.setBy.includes(p.setBy))&&(!f.assignedTo.length||f.assignedTo.includes(p.assignedTo))&&unavailableAllow(f,wait);
// The author is the agent the task's origin names or, until that is recorded, the one its journal record names (`added`).
// Assigned to follows Assign: Me is the workspace's person, or nobody where it names none; Nobody only where it does.
export function taskPeople(t:Pick<Task,'id'|'originSource'|'tags'|'assignedActorId'>,me:string|undefined,added:string|undefined,agent:(persona:string,task:string)=>string):People{
 const author=taskAuthor(t)??added??null,value=taskAssignee(t),persona=agentOf(value);
 return {setBy:author===null?'owner':agent(author,t.id),assignedTo:persona?agent(persona,t.id):value===(me??null)?'owner':value===null?'nobody':'other'};
}
// The view's and search's result narrowed to the tasks the filter allows, each with its ancestors as context.
export function narrowPeople<H>(tasks:readonly Task[],found:{matches:Set<string>;visible:Set<string>;messageHits:Map<string,H>},f:PeopleFilter,people:(t:Task)=>People,wait:(t:Task)=>NextWait|undefined=()=>undefined):{matches:Set<string>;visible:Set<string>;messageHits:Map<string,H>}{
 const byId=new Map(tasks.map(t=>[t.id,t])),matches=new Set([...found.matches].filter(id=>{const t=byId.get(id);return !!t&&peopleAllow(f,people(t),wait(t));})),visible=new Set<string>();
 for(const id of matches){let t=byId.get(id);while(t&&!visible.has(t.id)){visible.add(t.id);t=t.parent?byId.get(t.parent):undefined;}}
 return {matches,visible,messageHits:new Map([...found.messageHits].filter(([id])=>matches.has(id)))};
}
