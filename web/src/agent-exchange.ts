import{byTask}from'./share-work';
import type {MessageRecipient,Task,TaskOperation,Workspace} from './model';
import {deleteTasks} from './task-delete';
import {addPlace,livePlaces,placeName,placeProblem,removePlace,renamePlace,takenPlaces} from './places';
import {applyCompletion,completionPreview,type CompletionCore} from './completion';
import {applyArchive,archivePreview,type LifecycleCore} from './lifecycle';
import {setThreadDone} from './conversation';
import {setAgentRepeat,type RepeatRule} from './repeats';
import{DEFAULT_PRIORITY,legacyPriority,type PriorityRanking}from'./decimal-priority';
import {outlineRelated} from './blockers';
import {isStepOf} from './wait-steps';
import {refusedBefore} from './energy';
import {agentDeviceTag,deviceTag} from './platform';
import {mergedInto} from './merged-into';
import {dropReadMarks} from './read-marks';
import {moveMessages,undoMove,wholeConversations} from './message-moves';
import {authorised} from './agent-authority';
import {deniedAt,recordDenyCheck} from './deny-checks';
import {recordNoReply} from './no-reply';
import {recordAnsweredElsewhere} from './status-asks';
import {isDeny} from './message-intent';
import {diaryTask,isDiary} from './diary';
import {currentText} from './personal-schema';
// The agents the exchange speaks as (scripts/agent-exchange.mjs PERSONAS; a test keeps the two lists equal).
export const AGENT_PERSONAS:Readonly<Record<string,string>>={claude:'Claude',codex:'Codex'};
export const personaName=(agent:string):string=>AGENT_PERSONAS[agent]??AGENT_PERSONAS.codex;
// Who a task is assigned to, as one value: agent:<persona> while it carries that tag (what next_task reads), else its
// assignedActorId, else null. A task editor draft holds this value; nothing new is stored in the task.
export const agentOf=(value:string|null|undefined):string|null=>value?.startsWith('agent:')&&Object.hasOwn(AGENT_PERSONAS,value.slice(6))?value.slice(6):null;
const GRANT_ID=/^[A-Za-z0-9_-]{1,100}$/;
export function recipientOf(value:unknown):{persona:string;gid?:string}|null{
 if(typeof value!=='string')return null;
 const at=value.indexOf('#'),persona=agentOf(at<0?value:value.slice(0,at));
 if(persona===null)return null;
 if(at<0)return {persona};
 const gid=value.slice(at+1);return GRANT_ID.test(gid)?{persona,gid}:null;
}
export const ASSISTANT:MessageRecipient='agent:claude#assistant';
export const taskAssignee=(t:Pick<Task,'tags'|'assignedActorId'>):string|null=>(t.tags??[]).find(tag=>agentOf(tag)!==null)??t.assignedActorId??null;
export type AgentConnection={personas:readonly string[];root:string|null};
export function connectionFor<C extends AgentConnection>(w:Pick<Workspace,'tasks'>,connections:readonly C[],persona:string,task:string):C|null{
 const mine=connections.filter(c=>c.personas.includes(persona)),byId=byTask(w.tasks),seen=new Set<string>();
 for(let t=byId.get(task);t&&!seen.has(t.id);t=t.parent===null?undefined:byId.get(t.parent)){seen.add(t.id);const id=t.id,c=mine.find(c=>c.root===id);if(c)return c;}
 return mine.find(c=>c.root===null)??null;
}
// Every connection whose scope covers the task, the narrowest first, and the first listed of equals.
export function connectionsCovering<C extends AgentConnection>(w:Pick<Workspace,'tasks'>,connections:readonly C[],task:string):C[]{
 const byId=byTask(w.tasks),chain:string[]=[],seen=new Set<string>();
 for(let t=byId.get(task);t&&!seen.has(t.id);t=t.parent===null?undefined:byId.get(t.parent)){seen.add(t.id);chain.push(t.id);}
 const depth=(c:C)=>c.root===null?chain.length:chain.indexOf(c.root);
 return connections.map((c,i)=>({c,i,d:depth(c)})).filter(x=>x.d>=0).sort((a,b)=>a.d-b.d||a.i-b.i).map(x=>x.c);
}
export type GrantedConnection=AgentConnection&{gid:string};
// Where several connections of a persona cover the task the persona alone cannot say which is meant, so each is a choice of
// its own, by grant; where one covers it, or none (a persona only assigned), the persona is the choice, as it always was.
export function recipientChoices(w:Pick<Workspace,'tasks'>,connections:readonly GrantedConnection[],task:string,personas:readonly string[]):MessageRecipient[]{
 const covering=connectionsCovering(w,connections,task),choices:MessageRecipient[]=['owner'];
 for(const p of personas){const mine=covering.filter(c=>c.personas.includes(p));choices.push(...mine.length>1?mine.map(c=>`agent:${p}#${c.gid}` as const):[`agent:${p}` as const]);}
 return choices;
}
// Who a message to the persona is for when nothing else says: the connection with the narrowest grant covering the task, named
// by its grant only where it has to be told from another of the persona.
export function usualRecipient(w:Pick<Workspace,'tasks'>,connections:readonly GrantedConnection[],task:string,persona:string):MessageRecipient{
 const mine=connectionsCovering(w,connections,task).filter(c=>c.personas.includes(persona));
 return mine.length>1?`agent:${persona}#${mine[0]!.gid}`:`agent:${persona}`;
}
export const savedRecipient=(shown:MessageRecipient|undefined,options:number,claudeWorked:boolean):MessageRecipient|undefined=>
 shown===undefined||options<1?undefined:shown!=='owner'||options>1||claudeWorked?shown:undefined;
// The agent a message on a task goes to when nothing else names one: the first connection (as listed) whose scope is nearest
// above the task, else the whole-workspace one; its first persona. Null where no connection can see the task.
export function coveringAgent<C extends AgentConnection>(w:Pick<Workspace,'tasks'>,connections:readonly C[],task:string):string|null{
 const byId=new Map(w.tasks.map(t=>[t.id,t])),seen=new Set<string>();
 for(let t=byId.get(task);t&&!seen.has(t.id);t=t.parent===null?undefined:byId.get(t.parent)){seen.add(t.id);const id=t.id,c=connections.find(c=>c.root===id&&c.personas.length);if(c)return c.personas[0]!;}
 return connections.find(c=>c.root===null&&c.personas.length)?.personas[0]??null;
}
export function defaultRecipient<C extends AgentConnection>(w:Pick<Workspace,'tasks'>,connections:readonly C[],t:Task,others:readonly string[]):string|null{
 const agent=agentOf(taskAssignee(t));if(agent)return personaName(agent);
 const authors=[...new Set(others)],author=taskAuthor(t);
 if(authors.length===1)return authors[0]!;
 if(author)return personaName(author);
 const covering=coveringAgent(w,connections,t.id);return covering?personaName(covering):null;
}
export type Wrote<C>={now:number;at:(c:C)=>number|null|undefined};
// Whether a persona's connections have more than one scope between them, so its names say which.
export const scopesDiffer=(connections:readonly AgentConnection[],persona:string):boolean=>new Set(connections.filter(c=>c.personas.includes(persona)).map(c=>c.root)).size>1;
const day=(t:number)=>{const d=new Date(t);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;};
export function connectionName<C extends AgentConnection>(w:Pick<Workspace,'tasks'>,connections:readonly C[],persona:string,task:string,wrote?:Wrote<C>):string{
 const mine=connections.filter(c=>c.personas.includes(persona)),c=scopesDiffer(mine,persona)?connectionFor(w,mine,persona,task):null;
 if(!c)return personaName(persona);
 const name=`${personaName(persona)} · ${c.root===null?'Whole workspace':w.tasks.find(t=>t.id===c.root)!.title||'Untitled task'}`;
 return wrote?name+wroteSuffix(mine.filter(x=>x.root===c.root),wrote):name;
}
export function wroteSuffix<C>(group:readonly C[],wrote:Wrote<C>):string{
 let latest:number|null=null;
 for(const x of group){const at=wrote.at(x);if(at===undefined)return '';if(at!==null&&(latest===null||at>latest))latest=at;}
 const days=latest===null?0:day(wrote.now)-day(latest);
 return ` · ${latest===null?'has not written yet':`last wrote ${days<1?'today':days===1?'yesterday':days+' days ago'}`}`;
}
export const taskAuthor=(t:Pick<Task,'originSource'>):string|null=>agentOf(t.originSource);
// An agent replaces every other agent:* tag and clears assignedActorId; a person, or nobody, removes every agent:* tag.
export function assignTask(t:Task,value:string|null):void{
 const agent=agentOf(value),tags=[...(t.tags??[]).filter(tag=>!tag.startsWith('agent:')),...(agent?['agent:'+agent]:[])];
 if(taskAssignee(t)!==value)delete t.handed;
 if(JSON.stringify(tags)!==JSON.stringify(t.tags??[])){if(tags.length)t.tags=tags;else delete t.tags;}
 const actor=agent?null:value;if((t.assignedActorId??null)!==actor)t.assignedActorId=actor;
}
export type AgentAsk={id:string;default:string;options?:string[];order:number;estimateMinutes:number;remainingMinutes:number;reversible:boolean;blocking:boolean;inReplyTo?:string};
export const askLaterUntil=(now:number):number=>{const d=new Date(now);return new Date(d.getFullYear(),d.getMonth(),d.getDate()+1,9).getTime();};
export const deferredAsk=(t:Task):boolean=>t.agentAsk!==undefined&&t.holdUntil!==0;
export type Allowance={windows?:number;tokens?:number};
export type AskRecord={ask_id:string;task:string;subtask_id:string|null;placed:'subtask'|'thread';question:string;default:string;options:string[];order:number;estimate_minutes:number;remaining_minutes:number;reversible:boolean;blocking:boolean;in_reply_to:string|null;agent:string;created_at:number;seen_at:number|null;answer:string|null;answered_by:string|null;answered_at:number|null;owner_answer:boolean;seq?:number|null;deferred_at?:number|null};
const record=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x);
const id=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=200;
const minutes=(x:unknown):boolean=>Number.isSafeInteger(x)&&(x as number)>=1&&(x as number)<=1000000;
const amount=(x:unknown):boolean=>x===undefined||Number.isSafeInteger(x)&&(x as number)>=0;
// gid: the Time&I connection that sent it, which says whose Mac it was on (time-once.ts).
// source: time&i for time Time&I recorded, which counts in the task's total (model.ts countedEntries).
export type AgentTimeRecord={id:string;task:string;start:number;end:number;agent:string;source?:'time&i';gid?:string;slice?:string};
export type AgentCompletionRecord={id:string;task:string;summary:string;agent:string;at:number};
export type AgentLeaseRecord={task:string;agent:string;until:number;gid?:string;eta?:number};
export function validateAgentTask(t:Record<string,unknown>):void{
 const a=t.agentAsk;
 if(a!==undefined&&(!record(a)||!id(a.id)||typeof a.default!=='string'||a.options!==undefined&&!(Array.isArray(a.options)&&a.options.length<=20&&a.options.every(o=>typeof o==='string'))||!Number.isSafeInteger(a.order)||(a.order as number)<0||!minutes(a.estimateMinutes)||!minutes(a.remainingMinutes)||typeof a.reversible!=='boolean'||typeof a.blocking!=='boolean'||a.inReplyTo!==undefined&&!id(a.inReplyTo)||Object.keys(a).some(k=>!['id','default','options','order','estimateMinutes','remainingMinutes','reversible','blocking','inReplyTo'].includes(k))))throw new Error('Invalid agent question. Nothing has been replaced.');
 const l=t.allowance;
 if(l!==undefined&&(!record(l)||!amount(l.windows)||!amount(l.tokens)||Object.keys(l).some(k=>!['windows','tokens'].includes(k))))throw new Error('Invalid agent allowance. Nothing has been replaced.');
}
export const agentTitle=(x:string):string=>[...x.replace(/\r\n|[\n\r\u2028\u2029]/g,' ').trim()].slice(0,500).join('');
export const agentEntryActor=(x:unknown):x is 'agent'|undefined=>x===undefined||x==='agent';
export function materialiseAsk(w:Workspace,ask:AskRecord,ranking:PriorityRanking):boolean{
 if(ask.placed!=='subtask'||ask.subtask_id===null||ask.answered_at!==null||w.tasks.some(t=>t.id===ask.subtask_id))return false;
 const into=mergedInto(w,ask.task),parent=w.tasks.find(t=>t.id===into);if(!parent)return false;
 const title=agentTitle(ask.question),context=[...(title!==ask.question.trim()?[ask.question]:[]),...(ask.options.length?['Options: '+ask.options.join(' / ')]:[])].join('\n\n');
 const task:Task={id:ask.subtask_id,parent:parent.id,kind:'agent-ask',title,action:ask.default,context,priority:w.priorityPolicy==='decimal-v1'&&ranking==='multiplicative'?DEFAULT_PRIORITY:parent.priority,estimate:ask.estimate_minutes,due:null,state:'open',holdUntil:0,dependencies:[],originSource:'agent:'+ask.agent,...(w.personal?{assignedActorId:w.personal.humanId}:{}),
  agentAsk:{id:ask.ask_id,default:ask.default,...(ask.options.length?{options:ask.options}:{}),order:ask.order,estimateMinutes:ask.estimate_minutes,remainingMinutes:ask.remaining_minutes,reversible:ask.reversible,blocking:ask.blocking,...(ask.in_reply_to!==null?{inReplyTo:ask.in_reply_to}:{})}};
 w.tasks.push(task);return true;
}
export function materialiseAgentTime(w:Workspace,x:AgentTimeRecord):boolean{
 const taskId=mergedInto(w,x.task);
 if(w.entries.some(e=>e.id===x.id)||!w.tasks.some(t=>t.id===taskId))return false;
 w.entries.push({id:x.id,taskId,start:x.start,end:x.end,actor:'agent',...(x.source==='time&i'?{source:'time&i' as const,...(x.gid?{mac:x.gid}:{}),...(x.slice?{slice:x.slice}:{})}:{})});return true;
}
export type CreatedTaskRecord={task_id:string;parent:string|null;title:string;next_action:string;notes:string;estimate_minutes:number;priority:number|string;assign:'owner'|'agent';hardDeadline?:number;due?:number;holdUntil?:number;repeat?:RepeatRule;body?:number;mind?:number;agent:string;created_at:number;added?:boolean};
export type TaskUpdateRecord={id:string;task:string;title?:string;next_action?:string;notes?:string;estimate_minutes?:number;repeat?:RepeatRule|null;body?:number;mind?:number;agent:string;at:number};
function setEnergy(w:Workspace,t:Task,f:{body?:unknown;mind?:unknown}):void{
 for(const[k,key]of[['body','bodyEnergy'],['mind','mindEnergy']]as const){const n=f[k];if(typeof n!=='number'||n<(t[key]??0)&&refusedBefore(w,k,t.id))continue;if(n>0)t[key]=n;else delete t[key];}
}
export function materialiseCreated(w:Workspace,x:CreatedTaskRecord,now=x.created_at):boolean{
 const parent=x.parent===null?null:mergedInto(w,x.parent);
 if(w.tasks.some(t=>t.id===x.task_id)||mergedInto(w,x.task_id)!==x.task_id||parent!==null&&!w.tasks.some(t=>t.id===parent)||typeof x.priority==='string'&&w.priorityPolicy!=='decimal-v1')return false;
 const t:Task={id:x.task_id,parent,title:agentTitle(x.title),action:x.next_action,context:x.notes,priority:typeof x.priority==='string'||w.priorityPolicy!=='decimal-v1'?x.priority:legacyPriority(x.priority,false),estimate:x.estimate_minutes,due:x.due??null,state:'open',holdUntil:x.holdUntil??0,dependencies:[],originSource:'agent:'+x.agent,
  ...(x.hardDeadline!==undefined?{hardDeadline:x.hardDeadline}:{}),...(x.body?{bodyEnergy:x.body}:{}),...(x.mind?{mindEnergy:x.mind}:{}),...(x.assign==='agent'?{tags:['agent:'+x.agent]}:w.personal?{assignedActorId:w.personal.humanId}:{})};
 if(x.repeat)setAgentRepeat(w,t,x.repeat,now,x.task_id);w.tasks.push(t);
 return true;
}
export const addedMarkText=(x:{agent:string}):string=>'Added by '+personaName(x.agent);
export const ADDED_MARK_HINT=', not kept yet. Keep or remove it on the task page.';
export function firstAgentQuestion(w:Workspace,task:string):string|null{
 const first=(w.messages??[]).filter(m=>m.taskId===task&&m.withdrawnAt===undefined).sort((a,b)=>a.createdAt-b.createdAt)[0];
 return first&&agentOf(first.author)!==null&&first.text.includes('?')?first.text:null;
}
// An agent's close, or the answer to its question, as every open device applies it: at the record's time, with history
// ids from the record, so two devices make the same change and their copies merge.
export const agentCompletion=(core:CompletionCore,w:Workspace,task:string,at:number,seed:string):Workspace|null=>applyCompletion(core,w,completionPreview(w,task),'task',at,'web',seed);
// An agent's change replaces what it names; a new estimate in minutes replaces an exact duration, as the editor does.
export function applyTaskUpdate(w:Workspace,u:TaskUpdateRecord,now=u.at):boolean{
 const t=w.tasks.find(x=>x.id===u.task);if(!t)return false;
 if(u.title!==undefined)t.title=agentTitle(u.title);if(u.next_action!==undefined)t.action=u.next_action;if(u.notes!==undefined)t.context=u.notes;
 if(u.estimate_minutes!==undefined){delete t.estimateDuration;t.estimate=u.estimate_minutes;}
 setEnergy(w,t,u);
 if(u.repeat!==undefined)setAgentRepeat(w,t,u.repeat,now,u.id);
 return true;
}
export type AgentActionRecord={id:string;kind:string;task:string;fields:Record<string,unknown>|null;before:Record<string,unknown>|null;after:Record<string,unknown>|null;agent:string;by?:'agent'|'owner'|'reviewer';authority:string;at:number;applied_at:number|null;reviewed?:boolean;cluster?:string|null;verdict?:string;reviewer?:string};
export type AgentAddedRecord={task_id:string;title:string;assign:'owner'|'agent';agent:string;created_at:number};
export type AgentChangeRecord={id:string;task:string;fields:Record<string,unknown>;agent:string;at:number;self?:boolean};
export type AgentClusterRecord={id:string;kind:string;question:string;items:{task:string;fields:Record<string,unknown>|null;reason:string|null}[];agent:string;by:'agent'|'owner';at:number};
export type AgentFillRecord={id:string;template:string;answers:Record<string,string|number|boolean|string[]>;title:string|null;agent:string;at:number};
export type ActionValues={before:Record<string,unknown>;after:Record<string,unknown>};
const values=(t:Task,keys:readonly (keyof Task)[]):Record<string,unknown>=>JSON.parse(JSON.stringify(Object.fromEntries(keys.map(k=>[k,t[k]]))));
const same=(a:Record<string,unknown>,b:Record<string,unknown>)=>JSON.stringify(Object.entries(a).sort())===JSON.stringify(Object.entries(b).sort());
const RETURN_KEYS=['tags','assignedActorId'] as const;
// The task fields an agent's edit or schedule may change, by the name the exchange gives them.
const FIELD_KEYS:Readonly<Record<string,readonly (keyof Task)[]>>={add_tags:['tags'],remove_tags:['tags'],title:['title'],next_action:['action'],notes:['context'],estimate_minutes:['estimate','estimateDuration'],body:['bodyEnergy'],mind:['mindEnergy'],priority:['priority'],due:['due'],hardDeadline:['hardDeadline'],holdUntil:['holdUntil'],softTarget:['softTarget'],nextReviewAt:['nextReviewAt'],add_needs:['dependencies'],remove_needs:['dependencies'],add_places:['tags'],remove_places:['tags']};
const STATE_KINDS:readonly string[]=['close','reopen','abandon','close_branch'];
export function actionValues(w:Workspace,t:Task,kind:string,fields:Record<string,unknown>|null):Record<string,unknown>{
 if(kind==='move'){const siblings=w.tasks.filter(x=>x.parent===t.parent),i=siblings.indexOf(t);return {parent:t.parent,after:i>0?siblings[i-1].id:null};}
 return values(t,STATE_KINDS.includes(kind)?['state']:kind==='return'||kind==='assign'||kind==='delegate'?RETURN_KEYS:Object.keys(fields??{}).flatMap(k=>FIELD_KEYS[k]??[]));
}
export function returnTask(w:Workspace,x:Pick<AgentActionRecord,'task'|'agent'>):ActionValues|null{
 const t=w.tasks.find(t=>t.id===x.task);if(!t||!(t.tags??[]).includes('agent:'+x.agent))return null;
 const before=values(t,RETURN_KEYS);assignTask(t,w.personal?.humanId??null);
 return {before,after:values(t,RETURN_KEYS)};
}
// Places a task under `parent`: after the sibling `after` names, first when it is null, last when it is undefined.
function place(w:Workspace,t:Task,parent:string|null,after:string|null|undefined):boolean{
 if(parent!==null&&!w.tasks.some(x=>x.id===parent))return false;
 const rest=w.tasks.filter(x=>x!==t),siblings=rest.filter(x=>x.parent===parent),previous=after?siblings.find(x=>x.id===after):undefined;
 if(after&&!previous)return false;
 const at=previous?rest.indexOf(previous)+1:!siblings.length?rest.length:after===null?rest.indexOf(siblings[0]):rest.indexOf(siblings.at(-1)!)+1;
 t.parent=parent;rest.splice(at,0,t);w.tasks=rest;return true;
}
export function applyAction(w:Workspace,a:Pick<AgentActionRecord,'kind'|'task'|'agent'|'fields'|'at'>):ActionValues|null{
 const t=w.tasks.find(x=>x.id===a.task),f=a.fields??{};
 if(a.kind==='return'||a.kind==='assign'&&f.to==='owner')return returnTask(w,a);
 if(a.kind==='move_messages'){
  const ids=Array.isArray(f.ids)?(f.ids as unknown[]).filter(id=>(w.messages??[]).some(m=>m.id===id&&m.taskId===a.task)) as string[]:[],to=w.tasks.find(x=>x.id===f.to);
  if(!ids.length)throw new Error('None of these messages is on that task any more.');
  if(!to)throw new Error('The task to move them to is no longer here.');
  if(to.state!=='open'&&to.state!=='blocked'||to.archivedAt!==undefined)throw new Error('The task to move them to is no longer open.');
  if(!authorised(w,a.agent,'move',a.task,null,a.at,to.id))throw new Error('No move permission covers both tasks any more.');
  return moveMessages(w,wholeConversations(w,ids),to.id,`agent:${a.agent}`,a.at);
 }
 if(!t||t.state!=='open'&&t.state!=='blocked')return null;
 const before=actionValues(w,t,a.kind,f);
 if(a.kind==='delegate'){
  if(typeof f.to!=='string'||f.to!=='owner'&&!Object.hasOwn(AGENT_PERSONAS,f.to))return null;
  assignTask(t,f.to==='owner'?w.personal?.humanId??null:'agent:'+f.to);
 }else if(a.kind==='assign'){
  if(f.to!=='agent'||t.originSource!=='agent:'+a.agent||agentOf(taskAssignee(t))!==null||t.assignedActorId!=null&&t.assignedActorId!==w.personal?.humanId)return null;
  assignTask(t,'agent:'+a.agent);
 }else if(a.kind==='move'){
  const parent=w.tasks.find(x=>x.id===f.parent);
  if(!parent||parent.state!=='open'&&parent.state!=='blocked')return null;
  for(let p:Task|undefined=parent;p;p=p.parent===null?undefined:w.tasks.find(x=>x.id===p!.parent))if(p===t)return null;
  if(!place(w,t,parent.id,f.after as string|undefined))return null;
 }else if(a.kind==='edit'||a.kind==='schedule'){
  if(typeof f.priority==='string'&&w.priorityPolicy!=='decimal-v1')return null;
  if(f.title!==undefined)t.title=agentTitle(f.title as string);if(f.next_action!==undefined)t.action=f.next_action as string;if(f.notes!==undefined)t.context=f.notes as string;
  if(f.estimate_minutes!==undefined){delete t.estimateDuration;t.estimate=f.estimate_minutes as number;}
  setEnergy(w,t,f);
  // A device tag replaces the task's own device need and any on:any, as the Device popover does; on:any only clears it.
  // The exchange checked which tags each call may add (template rules for an edit item, any but an assignment for
  // update_task); none here ever assigns, and none removed is an assignment.
  if(Array.isArray(f.add_tags)||Array.isArray(f.remove_tags)){
   const listed=(x:unknown)=>Array.isArray(x)?x.filter((y):y is string=>typeof y==='string'&&!y.startsWith('agent:')):[],add=listed(f.add_tags),remove=new Set(listed(f.remove_tags));
   const device=add.find(agentDeviceTag),kept=(device?(t.tags??[]).filter(tag=>deviceTag(tag)===null&&tag!=='on:any'):t.tags??[]).filter(tag=>!remove.has(tag));
   const tags=[...kept,...add.filter(x=>!agentDeviceTag(x)&&!kept.includes(x)),...(device&&device!=='on:any'?[device]:[])];
   if(JSON.stringify(tags)!==JSON.stringify(t.tags??[])){if(tags.length)t.tags=tags;else delete t.tags;}
  }
  if(Array.isArray(f.add_places)||Array.isArray(f.remove_places)){
   const ids=(x:unknown)=>Array.isArray(x)?x.filter((y):y is string=>typeof y==='string'):[],live=new Set(livePlaces(w).map(p=>p.id)),add=ids(f.add_places),remove=new Set(ids(f.remove_places).map(id=>'at:place:'+id));
   for(const id of add)if(!live.has(id))throw new Error('That place is no longer on the owner’s list.');
   const kept=(t.tags??[]).filter(tag=>!remove.has(tag)),tags=[...kept,...add.map(id=>'at:place:'+id).filter(tag=>!kept.includes(tag))];
   if(JSON.stringify(tags)!==JSON.stringify(t.tags??[])){if(tags.length)t.tags=tags;else delete t.tags;}
  }
  // Needs first (agent parity): checked again here, so a need that would now close a loop is refused with why.
  if(Array.isArray(f.add_needs)||Array.isArray(f.remove_needs)){
   const remove=new Set(f.remove_needs as string[]??[]),add=(f.add_needs as string[]??[]).filter(id=>!t.dependencies.includes(id));
   for(const id of add){const why=needRefusal(w,t.id,id);if(why)throw new Error(why);}
   t.dependencies=[...t.dependencies.filter(id=>!remove.has(id)),...add];
  }
  if(f.priority!==undefined)t.priority=typeof f.priority==='string'||w.priorityPolicy!=='decimal-v1'?f.priority as number|string:legacyPriority(f.priority as number,false);
  if(f.due!==undefined)t.due=f.due as number|null;
  if(f.hardDeadline===null)delete t.hardDeadline;else if(f.hardDeadline!==undefined)t.hardDeadline=f.hardDeadline as number;
  // The start is holdUntil, where 0 is no start, as Make available now sets it.
  if(f.holdUntil!==undefined)t.holdUntil=f.holdUntil===null?0:f.holdUntil as number;
  for(const k of ['softTarget','nextReviewAt'] as const)if(f[k]===null)delete t[k];else if(f[k]!==undefined)t[k]=f[k] as number;
 }else return null;
 const after=actionValues(w,t,a.kind,f);
 return same(before,after)?null:{before,after};
}
export function needRefusal(w:Workspace,task:string,need:string):string|null{
 if(need===task)return 'A task cannot need itself.';
 if(!w.tasks.some(t=>t.id===need))return 'That task is no longer here.';
 if(outlineRelated(w,task,need))return `A task cannot need one of its own steps first, or a task it sits under.${isStepOf(w,need,task)?' To keep it out of the way until its steps are done, add the tag wait:steps to it.':''}`;
 const deps=new Map(w.tasks.map(t=>[t.id,t.dependencies])),seen=new Set<string>(),stack=[need];
 for(let at;(at=stack.pop())!==undefined;)if(at===task)return 'That task already waits on this one, so neither could finish.';else if(!seen.has(at)){seen.add(at);stack.push(...deps.get(at)??[]);}
 return null;
}
export const PLACE_KINDS:readonly string[]=['add_place','rename_place','remove_place'];
function placeAction(w:Workspace,a:Pick<AgentActionRecord,'kind'|'fields'|'at'>):{workspace:Workspace;values:ActionValues}|null{
 const next=structuredClone(w),id=String(a.fields?.id),name=String(a.fields?.name),before=placeName(w,id);
 if(a.kind==='remove_place'){if(!removePlace(next,id,a.at))return null;return {workspace:next,values:{before:{name:before},after:{removed:true}}};}
 if(a.kind==='add_place'?(w.places??[]).some(p=>p.id===id):before===null)return null;
 const why=placeProblem(name,takenPlaces(w,id));if(why)throw new Error(why==='Type a name'?'That is not a place name.':`Another place is called ${name} now.`);
 if(a.kind==='add_place')addPlace(next,id,name,a.at);else if(!renamePlace(next,id,name,a.at))return null;
 return {workspace:next,values:{before:{name:before},after:{name}}};
}
export const LIFECYCLE_KINDS:readonly string[]=['reopen','abandon','close_branch','archive','restore','withdraw','thread_done','not_denied','no_reply','answered','delete_task',...PLACE_KINDS];
// A branch an agent deletes (agent parity): the task and everything under it, at most this many, so that Undo can keep
// them whole.
export const DELETE_LIMIT=50;
export const branchIds=(w:Workspace,id:string|readonly string[]):Set<string>=>{
 const gone=new Set(typeof id==='string'?[id]:id);
 for(let grew=true;grew;){grew=false;for(const t of w.tasks)if(t.parent!==null&&gone.has(t.parent)&&!gone.has(t.id)){gone.add(t.id);grew=true;}}
 return gone;
};
export function deleteRefusal(full:Workspace,id:string|readonly string[],roots:readonly (string|null)[]=[],own?:string):string|null{
 const w=full.messages?.some(isDiary)?{...full,messages:full.messages.filter(m=>!isDiary(m))}:full;
 const gone=branchIds(w,id),home=diaryTask(w);
 if(home&&gone.has(home.id))return 'The owner’s Diary is in this branch, so it stays.';
 if(gone.size>DELETE_LIMIT)return `This branch has ${gone.size} tasks: at most ${DELETE_LIMIT} are deleted at once.`;
 const named=(r:unknown)=>r!==null&&typeof r==='object'&&typeof (r as {taskId?:unknown}).taskId==='string'&&gone.has((r as {taskId:string}).taskId);
 if(own!==undefined){
  if(w.timer&&gone.has(w.timer.taskId))return 'A timer is running in this branch: it stays until the timer stops.';
  if((w.messages??[]).some(m=>gone.has(m.taskId)&&m.author!=='agent:'+own)||[...w.drafts??[],...w.editDrafts??[]].some(named))return 'The owner has written on this branch: abandon it instead, which keeps the messages.';
 }else{
  if(w.entries.some(e=>gone.has(e.taskId))||w.timer&&gone.has(w.timer.taskId))return 'This branch has time recorded: abandon it instead, which keeps the time.';
  if(Object.entries(w).some(([k,v])=>k!=='tasks'&&k!=='taskOperations'&&Array.isArray(v)&&v.some(named)))return 'This branch has messages, drafts or other records: abandon it instead, which keeps them.';
 }
 if(w.tasks.some(t=>!gone.has(t.id)&&t.dependencies.some(d=>gone.has(d))))return 'Another task needs one in this branch first: take that need off first, or abandon it instead.';
 if([...roots,...(w.agentAuthority?.grants??[]).map(g=>g.root)].some(r=>r!==null&&gone.has(r)))return 'A connection or a permission starts in this branch, so it stays.';
 if(w.parentReviewQueue?.some(t=>gone.has(t)))return 'This branch waits for your review of its steps, so it stays.';
 return null;
}
// Whether an agent deletes these branches with no delete grant: every task in them is one it added.
export const ownBranches=(w:Workspace,persona:string,id:string|readonly string[]):boolean=>{const gone=branchIds(w,id);return w.tasks.every(t=>!gone.has(t.id)||t.originSource==='agent:'+persona);};
// The branches a delete names: one task, or `tasks`, several that go and come back as one change.
const deleteRoots=(a:Pick<AgentActionRecord,'task'|'fields'>):string[]=>Array.isArray(a.fields?.tasks)?a.fields.tasks as string[]:[a.task];
type DeletedBranch={tasks:Task[];after:string|null};
export const deletedBranches=(before:Record<string,unknown>|null|undefined):DeletedBranch[]=>before?.tasks?[before as DeletedBranch,...(before.more as DeletedBranch[]|undefined)??[]]:[];
function deleteAction(w:Workspace,a:Pick<AgentActionRecord,'task'|'agent'|'fields'>&{authority?:string}):{workspace:Workspace;values:ActionValues}|null{
 const own=a.authority==='own'?a.agent:undefined,branches:DeletedBranch[]=[],skipped:{task:string;reason:string}[]=[];
 let next=w;
 for(const id of deleteRoots(a)){
  const root=next.tasks.find(x=>x.id===id);if(!root)continue;
  const why=deleteRefusal(next,id,[],own)??(own!==undefined&&!ownBranches(next,own,id)?'This branch now holds a task its agent did not add, so deleting it needs your permission.':null);
  if(why){skipped.push({task:id,reason:why});continue;}
  const gone=branchIds(next,id),siblings=next.tasks.filter(x=>x.parent===root.parent),i=siblings.indexOf(root);
  branches.push({tasks:[root,...next.tasks.filter(x=>x!==root&&gone.has(x.id))],after:i>0?siblings[i-1].id:null});
  next=deleteTasks(next,id);
 }
 if(!branches.length){if(skipped.length)throw new Error(skipped[0].reason);return null;}
 const deleted=branches.flatMap(b=>b.tasks.map(x=>x.id)),gone=new Set(deleted),operations=(w.taskOperations??[]).filter(op=>gone.has(op.taskId));
 const records=Object.fromEntries(Object.entries(w).flatMap(([k,v])=>{const kept=k!=='tasks'&&k!=='taskOperations'&&Array.isArray(v)?v.filter(r=>r!==null&&typeof r==='object'&&gone.has((r as {taskId?:string}).taskId as string)&&!isDiary(r as {to?:MessageRecipient})):[];return kept.length?[[k,kept]]:[];}));
 return {workspace:next,values:JSON.parse(JSON.stringify({before:{...branches[0],operations,...(Object.keys(records).length?{records}:{}),...(branches.length>1?{more:branches.slice(1)}:{})},after:{deleted,...(skipped.length?{skipped}:{})}}))};
}
const STATES:Readonly<Record<string,{from:readonly Task['state'][];mode:'reopen'|'abandon'|'subtree'}>>={reopen:{from:['done','dropped'],mode:'reopen'},abandon:{from:['open','blocked'],mode:'abandon'},close_branch:{from:['open','blocked'],mode:'subtree'}};
export function applyLifecycleAction(core:CompletionCore&LifecycleCore,w:Workspace,a:Pick<AgentActionRecord,'id'|'kind'|'task'|'agent'|'fields'|'at'>&{authority?:string}):{workspace:Workspace;values:ActionValues}|null{
 if(PLACE_KINDS.includes(a.kind))return placeAction(w,a);
 if(a.kind==='delete_task')return deleteAction(w,a);
 const t=w.tasks.find(x=>x.id===a.task),state=STATES[a.kind];
 if(!t)return null;
 if(state){
  if(t.archivedAt!==undefined||!state.from.includes(t.state))return null;
  const next=applyCompletion(core,w,completionPreview(w,t.id),state.mode,a.at,'web','action:'+a.id),op=next?.taskOperations?.at(-1);
  if(!next||!op)return null;
  return {workspace:next,values:{before:{state:t.state},after:{state:next.tasks.find(x=>x.id===t.id)!.state,...(a.kind==='close_branch'?{closed:op.changes.map(c=>c.taskId)}:{})}}};
 }
 if(a.kind==='archive'||a.kind==='restore'){
  if((t.archivedAt!==undefined)===(a.kind==='archive'))return null;
  const next=applyArchive(core,w,archivePreview(w,t.id,a.kind==='archive'),a.at);
  return next?{workspace:next,values:{before:{archivedAt:t.archivedAt??null},after:{archivedAt:next.tasks.find(x=>x.id===t.id)!.archivedAt??null}}}:null;
 }
 if(a.kind==='not_denied'){
  const next=structuredClone(w),id=String(a.fields?.message),m=next.messages?.find(m=>m.id===id&&m.taskId===a.task);
  if(m&&!isDeny(currentText(m)))throw new Error('That message is not a Deny.');
  if(!recordDenyCheck(next,{message:id,agent:a.agent,at:a.at,reason:String(a.fields?.reason)},m&&deniedAt(m)))return null;
  return {workspace:next,values:{before:{checked:null},after:{checked:a.at}}};
 }
 if(a.kind==='no_reply'){
  const next=structuredClone(w);
  if(!recordNoReply(next,{message:String(a.fields?.message),agent:a.agent,at:a.at,reason:String(a.fields?.reason)}))return null;
  return {workspace:next,values:{before:{receipt:null},after:{receipt:a.at}}};
 }
 if(a.kind==='answered'){
  const next=structuredClone(w),note=a.fields?.note;
  if(!recordAnsweredElsewhere(next,{message:String(a.fields?.message),agent:a.agent,where:String(a.fields?.where),at:a.at,...typeof note==='string'?{note}:{}}))return null;
  return {workspace:next,values:{before:{answered:null},after:{answered:a.at}}};
 }
 const next=structuredClone(w),id=String(a.fields?.[a.kind==='withdraw'?'id':'root']),m=next.messages?.find(m=>m.id===id&&m.taskId===a.task);
 if(!m)throw new Error('That message is not on this task on this device: it may have moved, or not arrived yet.');
 if(a.kind==='withdraw'){
  if(m.author!=='agent:'+a.agent)throw new Error('Only its author can withdraw this message.');
  if(m.withdrawnAt!==undefined)return null;
  m.withdrawnAt=a.at;
  return {workspace:next,values:{before:{withdrawnAt:null},after:{withdrawnAt:a.at}}};
 }
 if(a.kind!=='thread_done')return null;
 const before=next.threadsDone?.find(d=>d.rootId===id)?.at??null;
 if(!setThreadDone(next,a.task,id,true,a.at))return null;
 return {workspace:next,values:{before:{done:before},after:{done:a.at}}};
}
export function lifecycleUndoable(w:Workspace,a:Pick<AgentActionRecord,'kind'|'task'|'fields'|'before'|'after'>):boolean{
 if(a.kind==='not_denied'||a.kind==='no_reply'||a.kind==='answered')return false;
 if(PLACE_KINDS.includes(a.kind))return a.kind!=='remove_place'&&placeName(w,String(a.fields?.id))===a.after?.name;
 const t=w.tasks.find(x=>x.id===a.task),after=a.after??{};
 if(a.kind==='delete_task'){const roots=deletedBranches(a.before).map(b=>b.tasks[0]);return roots.length>0&&(after.deleted as string[]).every(id=>!w.tasks.some(x=>x.id===id))&&roots.every(root=>root.parent===null||w.tasks.some(x=>x.id===root.parent));}
 if(!t)return false;
 if(STATES[a.kind])return t.state===after.state&&(a.kind!=='close_branch'||(after.closed as string[]??[]).every(id=>w.tasks.find(x=>x.id===id)?.state==='done'));
 if(a.kind==='archive'||a.kind==='restore')return (t.archivedAt??null)===after.archivedAt;
 if(a.kind==='withdraw')return w.messages?.find(m=>m.id===a.fields?.id)?.withdrawnAt===after.withdrawnAt;
 return a.kind==='thread_done'&&w.threadsDone?.find(d=>d.rootId===a.fields?.root)?.at===after.done;
}
export function undoLifecycleAction(core:CompletionCore&LifecycleCore,w:Workspace,a:Pick<AgentActionRecord,'kind'|'task'|'fields'|'before'|'after'>,now=Date.now()):Workspace|null{
 if(!a.before||!a.after||!lifecycleUndoable(w,a))return null;
 if(PLACE_KINDS.includes(a.kind)){
  const next=structuredClone(w),id=String(a.fields?.id);
  if(a.kind==='add_place')removePlace(next,id,now);else renamePlace(next,id,String(a.before.name),now);
  return next;
 }
 if(a.kind==='delete_task'){
  const next=structuredClone(w);
  // Last deleted first, so that each branch finds the task it sat after.
  for(const b of deletedBranches(a.before).reverse()){
   const tasks=structuredClone(b.tasks),root=tasks[0],previous=next.tasks.find(x=>x.id===b.after&&x.parent===root.parent);
   const siblings=next.tasks.filter(x=>x.parent===root.parent),at=previous?next.tasks.indexOf(previous)+1:siblings.length?next.tasks.indexOf(siblings[0]):next.tasks.length;
   next.tasks.splice(at,0,...tasks);
  }
  const ops=a.before.operations as TaskOperation[];if(ops.length)next.taskOperations=[...next.taskOperations??[],...structuredClone(ops)];
  const lists=next as unknown as Record<string,unknown[]|undefined>;
  // Time the delete moved to the parent (task-delete.ts) goes back as it was, not twice.
  for(const[k,kept] of Object.entries(a.before.records as Record<string,{id?:string}[]>|undefined??{})){const back=new Set<string|undefined>(kept.map(r=>r.id).filter(id=>id!==undefined));lists[k]=[...(lists[k]??[]).filter(r=>!back.has((r as {id?:string}).id)),...structuredClone(kept)];}
  return next;
 }
 if(a.kind==='close_branch'){
  let next:Workspace=w;
  for(const id of a.after.closed as string[]){const reopened:Workspace|null=next.tasks.find(x=>x.id===id)?.state==='done'?applyCompletion(core,next,completionPreview(next,id),'reopen',now):null;if(reopened)next=reopened;}
  return next===w?null:next;
 }
 if(STATES[a.kind])return applyCompletion(core,w,completionPreview(w,a.task),a.kind==='abandon'?'reopen':a.before.state==='dropped'?'abandon':'task',now);
 if(a.kind==='archive'||a.kind==='restore')return applyArchive(core,w,archivePreview(w,a.task,a.kind==='restore'),now);
 const next=structuredClone(w);
 if(a.kind==='withdraw'){delete next.messages!.find(m=>m.id===a.fields?.id)!.withdrawnAt;return next;}
 const root=String(a.fields?.root);
 if(a.before.done===null)next.threadsDone=next.threadsDone!.filter(d=>d.rootId!==root);
 else next.threadsDone=next.threadsDone!.map(d=>d.rootId===root?{...d,at:a.before!.done as number}:d);
 return next;
}
export function droppedReason(why:string):string|undefined{
 const cut=[...why].slice(0,2000).join('');
 return /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(cut)||!cut.trim()?undefined:cut;
}
export function undoAction(w:Workspace,x:Pick<AgentActionRecord,'kind'|'task'|'before'|'after'>,now=Date.now()):boolean{
 const t=w.tasks.find(t=>t.id===x.task);if(!t||!x.before||!x.after)return false;
 if(x.kind==='move_messages')return undoMove(w,{before:x.before,after:x.after},'local',now)===null;
 if(x.kind==='move')return same(actionValues(w,t,'move',null),x.after)&&place(w,t,x.before.parent as string|null,x.before.after as string|null);
 const keys=[...new Set([...Object.keys(x.before),...Object.keys(x.after)])] as (keyof Task)[];
 if(!same(values(t,keys),x.after))return false;
 for(const k of keys){const v=x.before[k];if(v===undefined)delete t[k];else Object.assign(t,{[k]:v});}
 return true;
}
export function removeCreated(w:Workspace,task:string):string|null{
 const t=w.tasks.find(x=>x.id===task);if(!t)return null;
 if(w.tasks.some(x=>x.parent===task))return 'This task now has its own subtasks. Abandon it instead, or keep it.';
 if(w.tasks.some(x=>x.dependencies.includes(task))||w.entries.some(e=>e.taskId===task)||w.timer?.taskId===task||(w.messages??[]).some(m=>m.taskId===task))return 'This task now has time, messages or relations. Abandon it instead, or keep it.';
 w.tasks=w.tasks.filter(x=>x!==t);dropReadMarks(w,new Set([task]));return null;
}
