import {DENY_REASON_MAX,deniedAt} from '../deny-checks';
import {agrees,isDeny} from '../message-intent';
import {statusPost} from '../message-runs';
import {openHandovers} from '../handovers';
import {waitsForSteps} from '../wait-steps';
import {NO_REPLY_REASON_MAX} from '../no-reply';
import {STATUS_NOTE_MAX,STATUS_STATES,statusNote} from '../status-asks';
import {breathe} from '../pace';
import {utf8InPieces} from '../e2ee/canonical';
import {sharing} from '../share-work';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {AUTHORITY_KINDS,GRANT_KINDS,type AuthorityKind,authorised,authorisedTake,branchKinds,cappedAuthority,connectGrant,grantFor,personaGrants,reviews,within} from '../agent-authority';
import {DELETE_LIMIT,LIFECYCLE_KINDS,actionValues,branchIds,deleteRefusal,ownBranches,lifecycleUndoable,agentOf,recipientOf,connectionFor,needRefusal,undoAction,type AgentActionRecord,type AgentConnection} from '../agent-exchange';
import {askedBy,pathOf,reviewLines,type ReviewLine} from '../agent-review';
import {browserAgentView} from '../browser-agent-view';
import {isDecimalPriority} from '../decimal-priority';
import {mergedInto} from '../merged-into';
import {postHome,unmovable,wholeConversations} from '../message-moves';
import type {Workspace} from '../model';
import {everyTimeOff,timeOff} from '../time-off';
import {besideTimers,coveredByTake,runningElsewhere,type TimerTake} from '../timer-elsewhere';
import {nextOccurrence,normalizeRepeat} from '../repeats';
import {defaultStrategy,validateStrategy} from '../strategy';
import {doneThreads} from '../thread-done';
import {AGENT_CLOSING} from '../message-lifecycle';
import {briefView,latestBrief,standingBrief} from '../brief';
import {isConditionTag} from '../template-conditions';
import {agentDeviceTag,deviceTag} from '../platform';
import {nameKey,tieTarget} from '../device-names';
import {findPlace,livePlaces,placeProblem,placeTag,takenPlaces} from '../places';

export const CONTRACT='vibe-agent-exchange-v3.2';
export const PERSONAS:Readonly<Record<string,string>>={claude:'Claude',codex:'Codex'};
export const TIME_PERSONA='timeandi';
export const connectionPersonas:Readonly<Record<string,string>>={...PERSONAS,[TIME_PERSONA]:'Time&I'};
export const keepsTime=(c:{personas:readonly string[]}):boolean=>c.personas.includes(TIME_PERSONA);
const POST=8000,points=(x:string)=>[...x].length;
const askPost=(r:any)=>`Question: ${line(r.question)}\nDefault: ${line(r.default)}${r.options?.length?'\nOptions: '+r.options.map(line).join(' / '):''}`;
const donePost=(agent:string,summary:string)=>`Done by ${PERSONAS[agent]}, waiting for the owner to confirm: ${summary}`;
const closedPost=(agent:string,summary:string)=>`Closed by ${PERSONAS[agent]}: ${summary}`;
const line=(x:string)=>x.replace(/\r\n|[\n\r\u2028\u2029]/g,' ');
const SUMMARY=POST-Math.max(...Object.keys(PERSONAS).map(p=>points(donePost(p,''))));
export const LIMITS={unit:'code_points',id:200,id_unit:'utf16_code_units',request_bytes:65536,question:8000,default:2000,options:20,option:500,ask_post:POST,comment:8000,summary:SUMMARY,reason:2000,title:500,next_action:2000,notes:8000,open_asks:50,unresolved_created:50};
export const REVIEW_LIMITS={cluster_items:200,cluster_question:500,cluster_reason:500,open_clusters:20,actions_per_day:500};
const ASKED_LIMITS={days:7,writes:20};
const CONNECT_LIMITS={per_day:5,minutes:30,label:64};
const FILL_LIMITS={answers:40,answer_key:60,answer_text:500,answer_list:40,open_fills:20};
const energyLevel=(x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const EDITS=['title','next_action','notes','estimate_minutes','repeat','body','mind'],SCHEDULES=['priority','due','hardDeadline','holdUntil','softTarget','nextReviewAt'],LINKS=['add_tags','remove_tags','add_needs','remove_needs','add_places','remove_places'];
const ruleTags=(x:unknown,w:Workspace)=>Array.isArray(x)&&x.length>=1&&x.length<=10&&new Set(x).size===x.length&&x.every(t=>typeof t==='string'&&(isConditionTag(t)||agentDeviceTag(t)))&&x.filter(agentDeviceTag).length<=1;
const ownTag=(t:unknown)=>typeof t==='string'&&wellFormed(t)&&t===t.normalize('NFC')&&t.trim()===t&&points(t)>=1&&points(t)<=64&&!/[\n\r\u2028\u2029]/.test(t)&&!t.startsWith('agent:')&&(!/^on:/i.test(t)||agentDeviceTag(t));
const placeList=(x:unknown)=>Array.isArray(x)&&x.length>=1&&x.length<=10&&new Set(x).size===x.length&&x.every(p=>text(p,200));
const tagList=(x:unknown)=>Array.isArray(x)&&x.length>=1&&x.length<=10&&new Set(x).size===x.length&&x.every(ownTag)&&x.filter(agentDeviceTag).length<=1;
const idList=(x:unknown)=>Array.isArray(x)&&x.length>=1&&x.length<=50&&new Set(x).size===x.length&&x.every(id);
const PRIORITIES:Record<string,number>={now:1,next:2,later:3},MAX_TIME=253402300799999,USAGE_AGE_MS=30*86400*1000,WINDOW_MS=5*60*60*1000;
const createdPriority=(v:unknown,decimal:boolean):number|string|undefined=>v===undefined?PRIORITIES.later:typeof v==='string'&&Object.hasOwn(PRIORITIES,v)?PRIORITIES[v]:decimal&&isDecimalPriority(v)?v:undefined;

export type Row=Record<string,any>;
type Rows=Record<string,Row>;
export type Journal={asks:Rows;usage:Rows;time:Rows;completions:Rows;requests:Rows;tasks:Rows;updates:Rows;replies:Rows;policy:Rows;threads:Rows;actions:Rows;clusters:Rows;reviews:Rows;migrations:Rows;fills:Rows;verdicts:Rows;refusals:Rows;connects:Rows;limits:Rows;statuses:Rows};
export type JournalDelta=Partial<Record<keyof Journal,Record<string,Row|null>>>;
const TABLES=['asks','usage','time','completions','requests','tasks','updates','replies','policy','threads','actions','clusters','reviews','migrations','fills','verdicts','refusals','connects','limits','statuses'] as const;
export const emptyJournal=():Journal=>({asks:{},usage:{},time:{},completions:{},requests:{},tasks:{},updates:{},replies:{},policy:{},threads:{},actions:{},clusters:{},reviews:{},migrations:{},fills:{},verdicts:{},refusals:{},connects:{},limits:{},statuses:{}});
let known:{text:string;hash:string}[]=[];
const hash=(x:string)=>known.find(k=>k.text===x)?.hash??bytesToHex(sha256(new TextEncoder().encode(x)));
export function applyDelta(j:Journal,delta:JournalDelta):void{
 for(const table of TABLES)for(const [key,row] of Object.entries(delta[table]??{})){if(row===null)delete j[table][key];else j[table][key]=row;}
}
export function journalDelta(before:Journal,after:Journal):JournalDelta{
 const delta:JournalDelta={};
 for(const table of TABLES){
  const changed:Record<string,Row|null>={};
  for(const key of new Set([...Object.keys(before[table]),...Object.keys(after[table])]))if(JSON.stringify(before[table][key])!==JSON.stringify(after[table][key]))changed[key]=after[table][key]??null;
  if(Object.keys(changed).length)delta[table]=changed;
 }
 return delta;
}

export class ExchangeError extends Error{constructor(readonly code:string,readonly detail?:Record<string,unknown>){super(code);}}
const fail=(code:string,detail?:Record<string,unknown>):never=>{throw new ExchangeError(code,detail);};
const wellFormed=(x:string)=>!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(x);
const record=(x:unknown):x is Row=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=(x:unknown,max:number)=>typeof x==='string'&&wellFormed(x)&&!!x.trim()&&points(x)<=max;
const TIDY_TITLE_REASON='A title is a few plain words saying the action, at most 60 characters, e.g. "Choose layout". Put the detail in notes or a message.';
const tidyTitle=(t:string)=>points(t)<=60&&!/[\n\r\u2028\u2029]/.test(t);
const TIDY_PARENT_REASON='Give parent: the deepest branch this task fits under. If none fits, ask the owner in a message on the nearest task; Task&I does not add agent tasks at the top level.';
const notes=(x:unknown)=>x===''||text(x,LIMITS.notes);
const id=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=200&&wellFormed(x);
const uuid=(x:unknown)=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const minutes=(x:unknown)=>Number.isSafeInteger(x)&&(x as number)>=1&&(x as number)<=1000000;
const count=(x:unknown)=>Number.isSafeInteger(x)&&(x as number)>=0;
const instant=(x:unknown)=>Number.isSafeInteger(x)&&(x as number)>=0&&(x as number)<=MAX_TIME;
const repeatRule=(x:unknown,at:number)=>{let rule;try{rule=normalizeRepeat(x,at);}catch(e){fail('invalid_request',{repeat:(e as {field?:string}).field??'repeat'});}if(!nextOccurrence(rule!,at-1))fail('invalid_request',{repeat:'ends'});return rule!;};
const shape=(r:unknown,required:string,optional='')=>{if(!record(r))return false;const keys=Object.keys(r),need=required.split(','),may=optional?optional.split(','):[];return need.every(k=>keys.includes(k))&&keys.every(k=>need.includes(k)||may.includes(k));};
const some=(r:unknown,keys:string[])=>record(r)&&!!Object.keys(r).length&&Object.keys(r).every(k=>keys.includes(k));
const common=(r:Row)=>(r.asked_in===undefined||id(r.asked_in))&&(r.session===undefined||id(r.session))&&(r.request_id===undefined||uuid(r.request_id))&&(r.agent===undefined||typeof r.agent==='string'&&(Object.hasOwn(PERSONAS,r.agent)||r.agent===TIME_PERSONA&&(r.action==='record_time'||r.action==='take_timer')));
const persona=(r:Row)=>r.agent??'codex';
const canonical=(x:unknown):string=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':record(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const digest=(x:unknown)=>hash(canonical(x));
const timeEntryId=(requestId:string)=>{const h=hash('taskandeye-time-entry:'+requestId.toLowerCase());return `${h.slice(0,8)}-${h.slice(8,12)}-8${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
const sliceOf=(r:Row)=>digest([r.task,r.started_at,r.seconds]).slice(0,32);
const rows=(t:Rows)=>Object.values(t).sort((a,b)=>a.n-b.n);
const open=(t:Row)=>(t.state==='open'||t.state==='blocked')&&t.archivedAt===undefined;
export const askView=(row:Row,account:string)=>({ask_id:row.id,task:row.task,subtask_id:row.subtask_id,placed:row.placed,question:row.question,default:row.default_answer,options:row.options,order:row.ask_order,estimate_minutes:row.estimate_minutes,remaining_minutes:row.remaining_minutes,reversible:row.reversible,blocking:row.blocking,in_reply_to:row.in_reply_to,agent:row.agent,created_at:row.created_at,seen_at:row.seen_at,answer:row.answer,answered_by:row.answered_by,answered_at:row.answered_at,owner_answer:row.answered_by!==null&&row.answered_by===account,seq:row.answer_seq});
const createdView=(row:Row)=>({task_id:row.id,parent:row.parent,title:row.title,next_action:row.next_action,notes:row.notes,estimate_minutes:row.estimate_minutes,priority:row.priority,assign:row.assign,...(row.hard_deadline!==null?{hardDeadline:row.hard_deadline}:{}),...(row.due!==null?{due:row.due}:{}),...(row.hold_until!=null?{holdUntil:row.hold_until}:{}),...(row.repeat!=null?{repeat:row.repeat}:{}),...(row.body?{body:row.body}:{}),...(row.mind?{mind:row.mind}:{}),agent:row.agent,created_at:row.created_at,...(row.materialised_at!==null?{added:true}:{})});

export type Grant={account:string;workspace:string;id:string;root:string|null;personas:readonly string[];others?:readonly AgentConnection[];cap?:readonly string[]|null};
type Reviewable={gid:string;label:string;journal:Journal};
export type OwnDevice={id:string;name:string;unlinked?:true};
export type Context={journal:Journal;workspace:Workspace;version:number;now:()=>number;order:()=>number;devices?:ReadonlySet<string>;ownDevices?:readonly OwnDevice[];reviewable?:readonly Reviewable[];ticket?:()=>string;sent?:number};

export const journalThreadMarks=(j:Journal)=>rows(j.threads).filter(r=>r.done_at!==null).map(r=>({taskId:r.task as string,rootId:r.root as string,at:r.done_at as number}));
export function agentClosings(journals:readonly Journal[]):{task:string;at:number}[]{
 const out=new Map<string,number>();
 for(const j of journals)for(const a of rows(j.actions))if(AGENT_CLOSING.includes(a.kind)&&a.applied_at!==null&&a.undone_at===null&&a.dropped_at===null)
  for(const task of [a.task,...(Array.isArray(a.after?.closed)?a.after.closed:[])])if(typeof task==='string')out.set(task,Math.max(out.get(task)??-Infinity,a.at));
 return [...out].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([task,at])=>({task,at}));
}
const actionState=(r:Row)=>r.undone_at!==null?'undone':r.dropped_at!==null?'dropped':r.applied_at!==null?'applied':'pending';
const REFUSED_MS=86400000;
const UNAPPLIED='Task&I could not apply this on the owner\'s device: the task is no longer in a state it fits (it may have been closed, moved or deleted).';
const agentReview=(j:Journal,now:number)=>{
 const updates=rows(j.updates).filter(u=>u.dropped_at!==null&&u.dropped_at>now-REFUSED_MS).map(u=>({action_id:u.id,kind:'update_task',task:u.task,state:'dropped',at:u.at,reason:typeof u.reason==='string'?u.reason:UNAPPLIED}));
 const refused=rows(j.refusals).filter(r=>r.at>now-REFUSED_MS).map(r=>({action_id:r.id,...(r.request_id!==r.id?{request_id:r.request_id}:{}),kind:r.kind,task:r.task,state:'refused',at:r.at,code:r.code,reason:r.reason}));
 const actions=[...rows(j.actions).map(r=>({action_id:r.id,kind:r.kind,task:r.task,state:actionState(r),at:r.at,...(typeof r.authority==='string'&&r.authority.startsWith('asked:')?{asked_in:r.authority.slice(6)}:{}),...(typeof r.reason==='string'?{reason:r.reason}:{})})),...updates,...refused];
 const clusters=rows(j.clusters).map(r=>({cluster_id:r.id,kind:r.kind,state:r.resolved_at===null?'open':r.decision==='apply'?'applied':'declined',items:r.items.map((i:Row)=>({task:i.task,state:i.state}))}));
 const fills=rows(j.fills).map(r=>({fill_id:r.id,template:r.template,state:r.resolved_at===null?'open':r.decision,...(r.task!==null?{task:r.task}:{})}));
 const verdicts=rows(j.verdicts).map(v=>({verdict_id:v.id,ref:v.ref,verdict:v.verdict,state:v.reversed_at!==null?'reversed':v.outcome==='refused'?'refused':v.done_at!==null?'done':'pending',at:v.at,...(v.note?{note:v.note}:{})}));
 return actions.length||clusters.length||fills.length||verdicts.length?{review:{actions,clusters,...(fills.length?{fills}:{}),...(verdicts.length?{verdicts}:{})}}:{};
};
const actionsView=(j:Journal):AgentActionRecord[]=>rows(j.actions).filter(a=>a.dropped_at===null&&a.undone_at===null).map(a=>({id:a.id,kind:a.kind,task:a.task,fields:a.fields,before:a.before,after:a.after,agent:a.agent,by:a.by,authority:a.authority,at:a.at,applied_at:a.applied_at,reviewed:Object.hasOwn(j.reviews,'actions:'+a.id),cluster:a.cluster,...(a.by==='reviewer'?{verdict:a.verdict,reviewer:a.reviewer}:{})}));
const clustersView=(j:Journal)=>rows(j.clusters).filter(r=>r.resolved_at===null).map(r=>({id:r.id,kind:r.kind,question:r.question,items:r.items.map((i:Row)=>({task:i.task,fields:i.fields,reason:i.reason})),agent:r.agent,by:r.by,at:r.at}));

type Pending={line:ReviewLine;holder:Reviewable;row:Row};
const reviewJournals=(x:Context,c:Grant):Reviewable[]=>(x.reviewable??[]).map(r=>r.gid===c.id?{...r,journal:x.journal}:r);
const scopeOf=(w:Workspace,c:Grant)=>new Set(browserAgentView(w,c.root).tasks.map(t=>t.id));
function pendingReview(x:Context,c:Grant):Pending[]{
 const w=x.workspace,journals=reviewJournals(x,c),decided=new Set(journals.flatMap(r=>rows(r.journal.verdicts).map(v=>v.ref as string)));
 const scope=scopeOf(w,c),tasks=new Set(w.tasks.map(t=>t.id)),out:Pending[]=[];
 const inside=(id:unknown)=>id===null?c.root===null:typeof id==='string'&&scope.has(id);
 const ends=(kind:string,fields:Row|null,before:Row|null)=>kind==='move'?inside(fields?.parent)&&(!before||!('parent' in before)||inside(before.parent)):kind==='move_messages'?inside(fields?.to):true;
 for(const h of journals){
  if(h.gid===c.id)continue;
  for(const l of reviewLines({actions:actionsView(h.journal),clusters:clustersView(h.journal),completions:[],added:[],changed:[]},w,x.now())){
   if(l.asked||l.cluster||l.reviewer||decided.has(l.key))continue;
   if(l.ask){const row=h.journal.clusters[l.ask.id];if(row.items.every((i:Row)=>!tasks.has(i.task)||scope.has(i.task)&&ends(row.kind,i.fields,null)))out.push({line:l,holder:h,row});}
   else if(l.key.startsWith('actions:')){const row=h.journal.actions[l.key.slice(8)];if(scope.has(l.task)&&ends(row.kind,row.fields,row.before))out.push({line:l,holder:h,row});}
  }
 }
 return out.sort((a,b)=>b.line.at-a.line.at);
}
const undoable=(w:Workspace,a:Row)=>a.kind==='close'?w.tasks.find(t=>t.id===a.task)?.state===a.after?.state:LIFECYCLE_KINDS.includes(a.kind)?lifecycleUndoable(w,a as AgentActionRecord)
 :a.kind!=='move_messages'&&undoAction({...w,tasks:w.tasks.map(t=>t.id===a.task?structuredClone(t):t)},a as AgentActionRecord);
const reviewItem=(w:Workspace,scope:ReadonlySet<string>,{line:l,holder,row:a}:Pending)=>{
 const by={agent:a.agent,connection:holder.label},byAgent=(id:string)=>agentOf(w.tasks.find(t=>t.id===id)?.originSource)!==null;
 const title=(id:string,text:string)=>byAgent(id)?{}:{title:text},written=(id:string,text:string)=>byAgent(id)?{title:text}:{};
 if(l.ask)return {cluster_id:a.id,kind:a.kind,question:l.title,by,at:a.at,undo:false,untrusted:{case:a.question},
  items:a.items.filter((i:Row)=>w.tasks.some(t=>t.id===i.task)).map((i:Row)=>{const t=w.tasks.find(t=>t.id===i.task)!;return {task:i.task,...title(t.id,t.title),path:pathOf(w,i.task,scope),before:i.before,untrusted:{...written(t.id,t.title),fields:i.fields,reason:i.reason}};})};
 return {action_id:a.id,kind:a.kind,verb:l.verb,before:a.before,task:a.task,...title(a.task,l.title),path:pathOf(w,a.task,scope),by,at:a.at,asked_by:askedBy(w,a.agent,a.task,a.at,scope),undo:l.undo&&undoable(w,a),
  untrusted:{...written(a.task,l.title),change:l.summary,after:a.after}};
};
const REVIEW_ITEMS=200;
export function reviewerView(x:Context,c:Grant):{to_review?:ReturnType<typeof reviewItem>[]}{
 if(!reviews(x.workspace,c.id))return {};
 const scope=scopeOf(x.workspace,c);
 return {to_review:pendingReview(x,c).slice(0,REVIEW_ITEMS).map(p=>reviewItem(x.workspace,scope,p))};
}
const ANSWER_KEY=/^[a-z0-9][a-z0-9 _-]*$/;
const formAnswers=(a:unknown)=>record(a)&&Object.keys(a).length<=FILL_LIMITS.answers&&Object.entries(a).every(([k,v])=>k.length<=FILL_LIMITS.answer_key&&ANSWER_KEY.test(k)
 &&(typeof v==='boolean'||Number.isSafeInteger(v)&&(v as number)>=0&&(v as number)<=100000||text(v,FILL_LIMITS.answer_text)||Array.isArray(v)&&v.length<=FILL_LIMITS.answer_list&&v.every(x=>text(x,FILL_LIMITS.answer_key))));
const agentAuthority=(x:Context,c:Grant)=>{const grants=personaGrants(cappedAuthority(x.workspace,c.cap),c.personas,x.now());return grants.length?{authority:grants}:{};};
export function namesSeen(x:Context,c:Grant,s:{tasks:readonly Row[];messages:readonly Row[];replies:readonly Row[]}):{places:{id:string;name:string}[];devices:OwnDevice[]}{
 const w=x.workspace,places=livePlaces(w).map(({id,name})=>({id,name})),devices=[...x.ownDevices??[]];
 if(c.root===null)return {places,devices};
 const tied=new Set(s.tasks.flatMap(t=>(t.tags??[]) as string[]).flatMap(tag=>{const place=placeTag(tag),device=deviceTag(tag);return place?[place]:device?.startsWith('device:')?[tieTarget(w,device.slice(7))]:[];}));
 const said=nameKey([...[...s.messages,...s.replies].filter(m=>(m.author==='local'||m.author===c.account)&&m.to!=='owner'&&m.withdrawnAt===undefined).map(m=>m.text),...rows(x.journal.asks).filter(a=>a.answered_by===c.account).map(a=>a.answer)].join('\n'));
 const told=({id,name}:{id:string;name:string})=>tied.has(id)||new RegExp(`(?<![\\p{L}\\p{N}])${nameKey(name).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![\\p{L}\\p{N}])`,'u').test(said);
 return {places:places.filter(told),devices:devices.filter(told)};
}
const UNKNOWN_NAME="I don't know that name. Ask the person.";
export const agentSnapshot=(x:Context,c:Grant)=>sharing(()=>snapshotOf(x,c));
function snapshotOf(x:Context,c:Grant){
 const w=x.workspace;
 if(c.root!==null&&!w.tasks.some(t=>t.id===c.root))fail('scope_missing');
 const elsewhere=(persona:string|null,task:string)=>persona!==null&&!!c.others?.length&&c.personas.includes(persona)&&connectionFor(w,[c,...c.others],persona,task)!==c;
 const view=browserAgentView(w,c.root),tasks=view.tasks.map(t=>t.tags?.some(tag=>elsewhere(agentOf(tag),t.id))?{...t,tags:t.tags.filter(tag=>!elsewhere(agentOf(tag),t.id))}:t),ids=new Set(tasks.map(t=>t.id));
 const kept=view.messages.filter(m=>!Object.hasOwn(x.journal.replies,m.id)),messages=kept.map(m=>elsewhere(agentOf(m.to),m.taskId)?{...m,to:undefined}:m);
 const nearer=kept.filter(m=>m.author==='local'&&(m.to===undefined?c.personas.some(p=>elsewhere(p,m.taskId)):elsewhere(agentOf(m.to),m.taskId))).map(m=>m.id).sort();
 const recipients=new Map((w.messages??[]).filter(m=>m.to!==undefined).map(m=>[m.id,m]));
 const readdressed=(r:Row)=>{const m=recipients.get(r.id);if(!m)return r;const{needsReply:_,...rest}=r;return{...rest,to:m.to,...(m.needsReply===false?{needsReply:false}:{})};};
 const home=postHome(w,rows(x.journal.replies).map(r=>r.receipt)),homed=(r:Row)=>({...readdressed(r),taskId:home(r as {id:string;taskId:string;replyTo:string|null})});
 const withdrawn=new Map((w.messages??[]).filter(m=>m.withdrawnAt!==undefined).map(m=>[m.id,m.withdrawnAt!]));
 const replies=rows(x.journal.replies).map(r=>JSON.parse(canonical(withdrawn.has(r.receipt.id)?{...homed(r.receipt),text:'Message withdrawn.',withdrawnAt:withdrawn.get(r.receipt.id)}:homed(r.receipt)))).filter(m=>ids.has(m.taskId));
 const context={tasks,messages,replies};
 let made:string|undefined;priming?.(context);
 const marks=journalThreadMarks(x.journal).map(m=>{const root=x.journal.replies[m.rootId]?.receipt;return root?{...m,taskId:home(root)}:m;});
 const done=doneThreads([...messages,...replies],[...(w.threadsDone??[]).map(({taskId,rootId,at})=>({taskId,rootId,at})),...marks].filter(m=>ids.has(m.taskId)));
 const shown=new Set([...messages,...replies].map(m=>m.id)),checks=(w.denyChecks??[]).filter(r=>shown.has(r.message));
 const dismissed=(w.awaitingDismissals??[]).map(d=>d.message).filter(id=>shown.has(id)).sort(),noReplies=noReplyReceipts(w,x.journal).filter(r=>shown.has(r.message)),answered=answeredElsewhere(w,x.journal).filter(r=>shown.has(r.message));
 return {protocol:'taskandeye-browser-agent-v1',connection:c.id,workspace:c.workspace,root:c.root,version:x.version,get fingerprint(){return made??=hash(JSON.stringify(context));},...context,...(done.length?{threadsDone:done}:{}),...(checks.length?{denyChecks:checks}:{}),...(noReplies.length?{noReplies}:{}),...(answered.length?{answered}:{}),personas:[...c.personas],...(nearer.length?{nearerElsewhere:nearer}:{}),...(dismissed.length?{awaitingDismissed:dismissed}:{}),...briefOf(w),...statusRequests(x,c,ids,[...messages,...replies] as Row[]),...handoversOf(w,c,ids,[...messages,...replies] as Row[],elsewhere),...agentReview(x.journal,x.now()),...agentAuthority(x,c)};
}
let priming:((context:object)=>void)|null=null;
export async function primeSnapshot(x:Context,c:Grant):Promise<()=>void>{
 const none=():void=>{};
 let context:object|undefined;priming=of=>{context=of;};
 try{agentSnapshot(x,c);}catch{return none;}finally{priming=null;}
 if(!context||!globalThis.crypto?.subtle)return none;
 await breathe();const text=JSON.stringify(context);await breathe();
 const bytes=await crypto.subtle.digest('SHA-256',await utf8InPieces(text));
 const made={text,hash:bytesToHex(new Uint8Array(bytes))};known=[...known.slice(-2),made];
 return()=>{known=known.filter(k=>k!==made);};
}
function handoversOf(w:Workspace,c:Grant,ids:ReadonlySet<string>,posts:readonly Row[],elsewhere:(persona:string|null,task:string)=>boolean):{handovers?:{task:string;agent:string;at:number;notes?:true}[]}{
 const list=openHandovers(w.tasks.filter(t=>ids.has(t.id)),posts as Parameters<typeof openHandovers>[1]).filter(h=>c.personas.includes(h.agent)&&!elsewhere(h.agent,h.task));
 return list.length?{handovers:list.map(h=>({task:h.task,agent:h.agent,at:h.at,...(h.notes?{notes:h.notes}:{})}))}:{};
}
function statusRequests(x:Context,c:Grant,ids:ReadonlySet<string>,items:readonly Row[]):{status_requests?:{task:string;message:string;asked:number;at:number}[]}{
 const w=x.workspace,by=(a:string,author:unknown)=>author===PERSONAS[a]||author==='agent:'+a;
 const closed=(a:{message:string;agent:string})=>items.some(m=>m.replyTo===a.message&&by(a.agent,m.author))||answeredElsewhere(w,x.journal).some(r=>r.message===a.message&&r.agent===a.agent)||noReplyReceipts(w,x.journal).some(r=>r.message===a.message&&r.agent===a.agent);
 const answered=(a:{taskId:string;agent:string;at:number})=>rows(x.journal.statuses).some(s=>s.task===a.taskId&&s.agent===a.agent&&s.at>=a.at);
 const list=(w.statusAsks??[]).filter(a=>ids.has(a.taskId)&&c.personas.includes(a.agent)&&(a.gid===undefined||a.gid===c.id)&&!answered(a)&&!closed(a)).sort((a,b)=>a.at-b.at);
 return list.length?{status_requests:list.map(a=>({task:a.taskId,message:a.message,asked:a.asked,at:a.at}))}:{};
}
function briefOf(w:Workspace):{brief?:ReturnType<typeof briefView>;standing_brief?:ReturnType<typeof briefView>}{
 const last=latestBrief(w),standing=standingBrief(w);
 return last?{brief:briefView(last),...standing&&standing!==last?{standing_brief:briefView(standing)}:{}}:{};
}
type Snapshot=ReturnType<typeof agentSnapshot>;
function answeredElsewhere(w:Workspace,j:Journal):{message:string;agent:string;where:string;at:number}[]{
 const out=new Map((w.answeredElsewhere??[]).map(r=>[`${r.message}\n${r.agent}`,{message:r.message,agent:r.agent,where:r.where,at:r.at}]));
 for(const a of rows(j.actions))if(a.kind==='answered'&&a.dropped_at===null&&typeof a.fields?.message==='string'&&!(out.get(`${a.fields.message}\n${a.agent}`)?.at!>=a.at))out.set(`${a.fields.message}\n${a.agent}`,{message:a.fields.message,agent:a.agent,where:String(a.fields.where),at:a.at});
 return [...out.values()];
}
function noReplyReceipts(w:Workspace,j:Journal):{message:string;agent:string;at:number;reason:string}[]{
 const out=new Map((w.noReplyReceipts??[]).map(r=>[`${r.message}\n${r.agent}`,r]));
 for(const a of rows(j.actions))if(a.kind==='no_reply'&&a.dropped_at===null&&typeof a.fields?.message==='string'&&!(out.get(`${a.fields.message}\n${a.agent}`)?.at!>=a.at))out.set(`${a.fields.message}\n${a.agent}`,{message:a.fields.message,agent:a.agent,at:a.at,reason:String(a.fields.reason??'')});
 return [...out.values()].sort((a,b)=>a.at-b.at||(a.message<b.message?-1:1));
}

const recipient=(x:unknown)=>x===undefined||x==='owner'||recipientOf(x)!==null;
function denialOnly(x:Context,s:Snapshot,input:Row):'deny'|'steps'|null{
 const fromOwner=(m:Row)=>!(String(m.author).startsWith('agent:')||Object.values(PERSONAS).includes(m.author));
 const here=([...s.messages,...s.replies] as Row[]).filter(m=>m.taskId===input.taskId&&m.withdrawnAt===undefined),owner=here.filter(fromOwner),agent=here.filter(m=>!fromOwner(m)&&!statusPost(PERSONAS[agentOf(m.author)??'']??String(m.author),String(m.text)));
 const his=(m:Row)=>m.to!=='owner'&&isDeny(String(m.text)),deny=(id:unknown)=>owner.some(m=>m.id===id&&his(m)),named=[input.replyTo,...(input.answers as string[]|undefined)??[]];
 if(named.some(deny))return 'deny';
 const last=owner.reduce<Row|undefined>((a,m)=>!a||m.createdAt>a.createdAt?m:a,undefined),since=!!last&&!agent.some(m=>m.createdAt>last.createdAt);
 const written=last?Math.max(last.createdAt,last.currentCreatedAt??-Infinity):0;
 if(last&&his(last)&&since&&!x.workspace.denyChecks?.some(r=>r.message===last.id&&r.at>=written)&&!rows(x.journal.actions).some(a=>a.kind==='not_denied'&&a.fields?.message===last.id&&a.dropped_at===null&&a.at>=written))return 'deny';
 const t=s.tasks.find(t=>t.id===input.taskId)!,answers=named.some(id=>owner.some(m=>m.id===id))||input.answers===undefined&&since&&!his(last!);
 return waitsForSteps(t)&&s.tasks.some(c=>c.parent===t.id&&(c.state==='open'||c.state==='blocked'))&&!answers?'steps':null;
}
const DENIAL_ONLY={
 deny:'He marked that message "Deny if wrong": he wants no words back unless it is wrong. If it is right, record a tick and post nothing: answer_deny {message,wrong:false,why} (the same as not_denied {message,reason}). If it is wrong: answer_deny {message,wrong:true,why} (the same as a reply with denies:true), saying what is wrong. "Deny if X" means he expects X: say it is wrong only if X is not so. Until his newest message here is checked, any other post here is refused.',
 agrees:'That says his Deny is right, so he must not be sent it. Record the tick instead: answer_deny {message,wrong:false,why}. If it is wrong, start with what is wrong.',
 steps:'This task waits for its steps: the owner says they cover everything in it and nothing more can be done until they are done. Post here only to answer him, or with denies:true to say what the steps do not cover. Work on the steps instead.',
};
function append(x:Context,c:Grant,input:Row,actor:'agent'|'owner',author:string=PERSONAS.codex,guardDeny=false){
 if(!shape(input,'action,id,taskId,replyTo,expected,text,model',actor==='owner'?'to,live,needsReply':'answers,denies,needs_you')||!(input.denies===undefined||input.denies===true)||!(input.needs_you===undefined||typeof input.needs_you==='boolean')||!recipient(input.to)||!(input.live===undefined||input.live===true)||!(input.needsReply===undefined||input.needsReply===false)||!(input.answers===undefined||Array.isArray(input.answers)&&input.answers.length<=100&&new Set(input.answers).size===input.answers.length&&input.answers.every(id))||!id(input.id)||!id(input.taskId)||!(input.replyTo===null||id(input.replyTo))||typeof input.expected!=='string'||!/^[a-f0-9]{64}$/.test(input.expected)||typeof input.text!=='string'||!wellFormed(input.text)||!input.text.trim()||[...input.text].length>8000||!(actor==='owner'?input.model===null:typeof input.model==='string'&&!!input.model.trim()&&input.model.length<=128&&wellFormed(input.model)))fail('invalid_request');
 const fingerprint=hash(JSON.stringify(author===PERSONAS.codex?[actor,input]:[actor,input,author]));
 const s=agentSnapshot(x,c);
 if(!s.tasks.some(t=>t.id===input.taskId))fail('wrong_scope',{reason:'That task is deleted or outside this connection\'s scope, so there is nowhere to post the reply.'});
 const prior=x.journal.replies[input.id];
 if(prior){
  if(!s.tasks.some(t=>t.id===prior.receipt.taskId))fail('wrong_scope');
  if(prior.fingerprint!==fingerprint)fail('receipt_collision');
  return {receipt:prior.receipt,replayed:true};
 }
 if(s.messages.some(m=>m.id===input.id))fail('receipt_collision');
 if(input.replyTo!==null&&![...s.messages,...s.replies].some(m=>m.id===input.replyTo&&m.taskId===input.taskId))fail('wrong_thread',{reason:'The message you replied to is deleted or no longer on this task. Read a fresh snapshot and reply under a message it lists, or with replyTo null.'});
 const only=guardDeny?input.denies!==true?denialOnly(x,s,input):agrees(input.text)?'agrees':null:null;
 if(only)fail('invalid_request',{field:'denies',reason:DENIAL_ONLY[only]});
 const receipt={id:input.id,taskId:input.taskId,replyTo:input.replyTo,text:input.text,author:actor==='owner'?c.account:author,model:input.model,createdAt:x.now(),context:input.expected,...(input.to!==undefined?{to:input.to}:{}),...(input.live?{live:true}:{}),...(input.needsReply===false?{needsReply:false}:{}),...(input.answers!==undefined?{answers:input.answers}:{}),...(input.needs_you!==undefined?{needsYou:input.needs_you}:{}),...(actor==='agent'&&x.sent!==undefined?{sentAt:x.sent}:{})};
 x.journal.replies[input.id]={receipt,fingerprint,n:x.order()};
 return {receipt,replayed:false};
}

function connectKinds(x:Context,c:Grant,agent:string,task:string,persona:string,kinds:readonly string[]|null):AuthorityKind[]{
 const w=cappedAuthority(x.workspace,c.cap),now=x.now();
 if(!agentSnapshot(x,c).tasks.some(t=>t.id===task))fail('wrong_scope',{field:'task',reason:'That task is deleted or outside your scope: you may connect an agent only to a task you can see.'});
 if(!connectGrant(w,agent,task,c.root,now))fail('not_authorised',{kind:'connect',task,reason:'No permission lets you connect other agents here. The owner can allow it for you in Account, Agents, under Only if you mean it.'});
 if(!c.personas.includes(persona))fail('not_authorised',{field:'name',reason:`You may connect only ${c.personas.map(p=>PERSONAS[p]).join(' or ')}, as you are.`});
 const own:string[]=branchKinds(w,persona,task,now),given=kinds??own.filter(k=>k!=='connect'),wider=given.filter(k=>!own.includes(k));
 if(wider.length)fail('not_authorised',{field:'kinds',reason:`You may give no more than your own permissions on that branch (${own.join(', ')||'none'}), so not ${wider.join(', ')}.`});
 return GRANT_KINDS.filter(k=>given.includes(k));
}
export function connectRefusal(x:Context,c:Grant,id:string):string|null{
 const row=x.journal.connects[id];
 if(!row)return 'The request is gone.';
 if(row.gid!==null)return 'It is connected already.';
 if(row.expires_at<=x.now())return 'The ticket expired.';
 try{connectKinds(x,c,row.agent,row.task,row.persona,row.kinds);}catch(error){return error instanceof ExchangeError?String(error.detail?.reason??error.code):'It could not be checked.';}
 return null;
}

function exchange(x:Context,c:Grant){
 const view=cappedAuthority(x.workspace,c.cap),j=x.journal,now=x.now,w=()=>view;
 const snapshot=()=>agentSnapshot(x,c);
 const inScope=(s:Snapshot,task:string)=>{if(!s.tasks.some(t=>t.id===task))fail('wrong_scope');};
 const placeOf=(s:Snapshot,name:string,detail:Row)=>findPlace({places:namesSeen(x,c,s).places.map(p=>({...p,at:0}))},name)??fail('invalid_request',{...detail,reason:c.root===null?`No place called “${name}”: the snapshot's places lists them.`:UNKNOWN_NAME});
 const unknownDevice=(s:Snapshot,tags:unknown)=>{
  const tie=(tags as string[]|undefined)?.find(t=>t.startsWith('on:device:'))?.slice(10);
  return tie!==undefined&&!!x.devices&&(!x.devices.has(tie)||c.root!==null&&!namesSeen(x,c,s).devices.some(d=>d.id===tieTarget(w(),tie)));
 };
 const wholeOnly=()=>{if(c.root!==null)fail('wrong_scope',{field:'name',reason:'Places belong to the whole workspace, and you see part of it. Ask the person to do this.'});};
 const spent=(task:string)=>{
  let tokens=0,cache=0,reported=0,windows=0,end=-Infinity;
  for(const u of rows(j.usage).filter(u=>u.task===task).sort((a,b)=>a.at-b.at||a.n-b.n)){tokens+=u.input+u.output+u.cache_write;cache+=u.cache_read;reported+=u.windows;if(u.at>=end){windows++;end=u.at+WINDOW_MS;}}
  return {windows:Math.max(reported,windows),tokens,cache_read:cache};
 };
 const provisional=(task:string)=>rows(j.completions).find(r=>r.task===task&&r.resolved_at===null);
 const created=(task:string)=>{const row=j.tasks[task];return row&&(row.decision===null||row.decision==='keep')?row:undefined;};
 const cap=(kind:'open_asks'|'unresolved_created')=>{
  const tasks=new Map(w().tasks.map(t=>[t.id,t])),live=(id:string)=>{const t=tasks.get(id);return !!t&&open(t);};
  const n=kind==='open_asks'
   ?rows(j.asks).filter(a=>a.answered_at===null&&live(a.task)&&(a.placed==='thread'||!tasks.has(a.subtask_id)||live(a.subtask_id))).length
   :rows(j.tasks).filter(row=>row.resolved_at===null&&(row.materialised_at===null||tasks.has(row.id))).length;
  if(n>=LIMITS[kind])fail('invalid_request',{limit:kind});
 };
 const observe=()=>{
  const all=new Set(w().tasks.map(t=>t.id));
  for(const row of rows(j.tasks))if(row.materialised_at===null&&(row.decision===null||row.decision==='keep')&&all.has(row.id))j.tasks[row.id]={...row,materialised_at:now()};
  return all;
 };
 const reaches=(s:Snapshot,task:string)=>{
  const all=observe(),scoped=new Set(s.tasks.map(t=>t.id));
  for(let p:string|null=task,n=0;n<=10000;n++){if(p===null)return c.root===null;if(scoped.has(p))return true;if(all.has(p))return false;const row=created(p);if(!row||row.materialised_at!==null)return false;p=row.parent;}
  return false;
 };
 const outline=(s:Snapshot)=>{
  const byId=new Map(s.tasks.map(t=>[t.id,t as Row])),kids=new Map<string,Row[]>();
  for(const t of s.tasks)if(t.parent!==null){const k=kids.get(t.parent);if(k)k.push(t);else kids.set(t.parent,[t]);}
  const below=(t:Row,stack:Row[])=>{const k=kids.get(t.id);if(k)for(let i=k.length-1;i>=0;i--)stack.push(k[i]);};
  const steps=(t:Row)=>{const found:Row[]=[],todo:Row[]=[];below(t,todo);while(todo.length){const k=todo.pop()!;if(open(k))found.push(k);below(k,todo);}return found;};
  return {byId,steps};
 };
 const unplaced=(o:ReturnType<typeof outline>,task:string)=>rows(j.asks).filter(a=>a.task===task&&a.placed==='subtask'&&a.answered_at===null&&!o.byId.has(a.subtask_id));
 const unadded=(o:ReturnType<typeof outline>,task:string)=>rows(j.tasks).filter(row=>row.parent===task&&row.materialised_at===null&&(row.decision===null||row.decision==='keep')&&!o.byId.has(row.id));
 const editedAt=(m:Row):number=>m.revision!==undefined&&m.revision!==m.id&&Number.isSafeInteger(m.currentCreatedAt)?m.currentCreatedAt:-Infinity;
 const receiptAt=(message:string):number=>{
  const s=snapshot(),m=[...s.messages,...s.replies].find(m=>m.id===message) as Row,sent=Math.min(now(),x.sent??now());
  if(sent<editedAt(m))fail('stale_context',{field:'message',reason:'The owner edited that message after you sent this, so it was not recorded and the message still waits: read its new words, then answer them.'});
  return Math.max(m.createdAt,sent);
 };
 const act=(kind:string,task:string,agent:string,authority:string,fields:Row|null)=>{
  const at=RECEIPT_KINDS.includes(kind)?receiptAt(String(fields!.message)):now();
  if(rows(j.actions).filter(a=>a.by==='agent'&&a.at>now()-86400000).length>=REVIEW_LIMITS.actions_per_day)fail('invalid_request',{limit:'actions_per_day'});
  const action=crypto.randomUUID();
  j.actions[action]={id:action,kind,task,fields,before:null,after:null,agent,by:'agent',authority,cluster:null,at,applied_at:null,dropped_at:null,undone_at:null,n:x.order()};
  return action;
 };
 const pending=(kind:string,task:string,agent:string)=>rows(j.actions).find(a=>a.kind===kind&&a.task===task&&a.agent===agent&&a.applied_at===null&&a.dropped_at===null);
 const selfFix=(row:Row|undefined,t:Row|undefined,agent:string)=>!!row&&row.agent===agent&&row.decision!=='remove'&&(row.resolved_at===null||!!t&&assigned(t,agent));
 const made=(task:string,agent:string)=>w().tasks.find(t=>t.id===task)?.originSource==='agent:'+agent?'own':null;
 const askedGrant=(r:Row,agent:string,task:string):string|null=>{
  if(r.asked_in===undefined)return null;
  const m=(w().messages??[]).find(m=>m.id===r.asked_in);
  if(!m||m.author!=='local'||m.withdrawnAt!==undefined||m.createdAt>now()||m.createdAt<now()-ASKED_LIMITS.days*86400000)return null;
  if(m.to!==undefined&&m.to!=='agent:'+agent&&m.to!=='agent:'+agent+'#'+c.id)return null;
  if(m.taskId!==task)return null;
  if(rows(j.actions).filter(a=>a.authority==='asked:'+m.id).length>=ASKED_LIMITS.writes)return null;
  return 'asked:'+m.id;
 };
 const holds=(t:Row,agent:string)=>(t.tags??[]).includes('agent:'+agent);
 const assigned=(t:Row,agent:string)=>{const p=w().personal;return (t.tags??[]).includes('agent:'+agent)||typeof t.assignedActorId==='string'&&!!p&&t.assignedActorId!==p.humanId&&[p.fixtureId,p.importedAgentId].includes(t.assignedActorId);};
 const post=(s:Snapshot,task:string,agent:string,body:string,answers?:string[],denies?:true,guardDeny=false,needs_you?:boolean)=>append(x,c,{action:'reply',id:crypto.randomUUID(),taskId:task,replyTo:null,expected:s.fingerprint,text:body,model:agent,...(answers!==undefined?{answers}:{}),...(denies?{denies}:{}),...(needs_you!==undefined?{needs_you}:{})},'agent',PERSONAS[agent],guardDeny).receipt.id;
 const keyed=(r:Row,run:()=>Row)=>{
  if(r.request_id===undefined)return run();
  const fingerprint=digest(r),prior=j.requests[r.request_id];
  if(prior){if(prior.fingerprint!==fingerprint)fail('receipt_collision');return prior.response;}
  const response=run();
  j.requests[r.request_id]={request_id:r.request_id,action:r.action,fingerprint,response,at:now(),n:x.order()};
  return response;
 };
 const shelve=(r:Row,archive:boolean)=>{
  if(!shape(r,'action,task','session,agent,request_id')||!common(r)||!id(r.task))fail('invalid_request');
  return keyed(r,()=>{
   const agent=persona(r),s=snapshot();inScope(s,r.task);
   const o=outline(s),t=o.byId.get(r.task)!;
   if((t.archivedAt!==undefined)===archive)fail('invalid_request',{field:'task',reason:archive?'This task is archived already.':'This task is not archived.'});
   if(archive&&((t.state==='open'||t.state==='blocked')||o.steps(t).length))fail('invalid_request',{field:'task',reason:'Archive takes a closed branch: close or abandon its open tasks first.'});
   const grant=authorised(w(),agent,'move',t.id,c.root,now());
   if(!grant)fail('not_authorised',{kind:'move',task:t.id,reason:`No permission lets you ${archive?'archive':'restore'} this task: a move grant covering it does. Ask the owner.`});
   const kind=archive?'archive':'restore';
   return {task:t.id,action_id:pending(kind,t.id,agent)?.id??act(kind,t.id,agent,grant!,null)};
  });
 };
 const calls:Record<string,(r:Row)=>Row>={
  reply(r){const {agent,...reply}=r;if(agent!==undefined&&!Object.hasOwn(PERSONAS,agent))fail('invalid_request');return append(x,c,reply,'agent',PERSONAS[agent??'codex'],true);},
  ask(r){
   if(!shape(r,'action,task,question,default,order,estimate_minutes,remaining_minutes,reversible','options,blocking,in_reply_to,thread,session,agent,request_id')||!common(r)||!id(r.task)||!text(r.question,LIMITS.question)||!text(r.default,LIMITS.default)||!Number.isSafeInteger(r.order)||r.order<0||!minutes(r.estimate_minutes)||!minutes(r.remaining_minutes)||typeof r.reversible!=='boolean'||r.blocking!==undefined&&typeof r.blocking!=='boolean'||r.thread!==undefined&&r.thread!==true||r.options!==undefined&&!(Array.isArray(r.options)&&r.options.length<=LIMITS.options&&r.options.every((o:unknown)=>text(o,LIMITS.option)))||r.in_reply_to!==undefined&&!id(r.in_reply_to))fail('invalid_request');
   if(points(askPost(r))>LIMITS.ask_post)fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot();inScope(s,r.task);cap('open_asks');
    const prior=r.in_reply_to===undefined?null:j.asks[r.in_reply_to];
    if(r.in_reply_to!==undefined&&(!prior||prior.task!==r.task))fail('unknown_ask');
    const thread=r.thread===true||!!prior||s.messages.some(m=>m.taskId===r.task&&m.author==='local')||s.replies.some(m=>m.taskId===r.task&&m.author===c.account);
    const row={id:crypto.randomUUID(),subtask:thread?null:crypto.randomUUID(),reply:null as string|null};
    if(thread)row.reply=append(x,c,{action:'reply',id:crypto.randomUUID(),taskId:r.task,replyTo:prior?.reply_id??null,expected:s.fingerprint,text:askPost(r),model:agent},'agent',PERSONAS[agent],true).receipt.id;
    j.asks[row.id]={id:row.id,task:r.task,subtask_id:row.subtask,placed:thread?'thread':'subtask',question:r.question,default_answer:r.default,options:r.options??[],ask_order:r.order,estimate_minutes:r.estimate_minutes,remaining_minutes:r.remaining_minutes,reversible:r.reversible,blocking:r.blocking!==false,in_reply_to:r.in_reply_to??null,agent,created_at:now(),seen_at:null,answer:null,answered_by:null,answered_at:null,reply_id:row.reply,deferred_at:null,answer_seq:null,n:x.order()};
    return {ask_id:row.id,placed:thread?'thread':'subtask'};
   });
  },
  release(r){
   if(!shape(r,'action,task,reason,session','agent,request_id')||!common(r)||!id(r.task)||!id(r.session)||!text(r.reason,LIMITS.reason))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot();inScope(s,r.task);
    const t=s.tasks.find(t=>t.id===r.task)!,back=holds(t,agent)&&open(t)?pending('return',t.id,agent)?.id??act('return',t.id,agent,'release',{reason:r.reason}):null;
    return {task:r.task,released:true,comment_id:post(s,r.task,agent,`Released by ${PERSONAS[agent]}: ${r.reason}`),...(back?{action_id:back}:{})};
   });
  },
  comment(r){
   if(!shape(r,'action,task,text','session,agent,request_id,answers,denies,needs_you')||!common(r)||!id(r.task)||!text(r.text,LIMITS.comment)||!(r.denies===undefined||r.denies===true)||!(r.needs_you===undefined||typeof r.needs_you==='boolean'))fail('invalid_request');
   return keyed(r,()=>{const s=snapshot();inScope(s,r.task);return {task:r.task,comment_id:post(s,r.task,persona(r),r.text,r.answers,r.denies,true,r.needs_you)};});
  },
  record_usage(r){
   if(!shape(r,'action,task,model,input,output,source,source_ref','cache_read,cache_write,cost_estimate,windows,account,at,session,agent,request_id')||!common(r)||!id(r.task)||!id(r.model)||!id(r.source)||!id(r.source_ref)||![r.input,r.output].every(count)||![r.cache_read,r.cache_write,r.windows].every(v=>v===undefined||count(v))||r.cost_estimate!==undefined&&!(Number.isFinite(r.cost_estimate)&&r.cost_estimate>=0)||r.account!==undefined&&!id(r.account)||r.at!==undefined&&!Number.isSafeInteger(r.at))fail('invalid_request');
   return keyed(r,()=>{
    if(r.at!==undefined&&!(r.at<=now()+60000&&r.at>=now()-USAGE_AGE_MS))fail('invalid_request');
    const s=snapshot();inScope(s,r.task);
    const usage={task:r.task,model:r.model,input:r.input,output:r.output,cache_read:r.cache_read??0,cache_write:r.cache_write??0,cost_estimate:r.cost_estimate??null,windows:r.windows??0,account:r.account??null,...(r.at!==undefined?{at:r.at}:{})},fingerprint=digest(usage),key=r.source+'\n'+r.source_ref;
    const prior=j.usage[key];
    if(prior){if(prior.fingerprint!==fingerprint)fail('receipt_collision');return {task:r.task,spent:spent(r.task)};}
    j.usage[key]={...usage,session:r.session??null,agent:persona(r),source:r.source,source_ref:r.source_ref,at:r.at??now(),fingerprint,n:x.order()};
    return {task:r.task,spent:spent(r.task)};
   });
  },
  record_time(r){
   if(!shape(r,'action,task,seconds,started_at','session,agent,request_id,source')||!common(r)||!id(r.task)||!(Number.isSafeInteger(r.seconds)&&r.seconds>=1&&r.seconds<=7*86400)||!(Number.isSafeInteger(r.started_at)&&r.started_at>=0)||r.source!==undefined&&r.source!=='time&i')fail('invalid_request');
   return keyed(r,()=>{
    if(r.started_at+r.seconds*1000>now()+60000)fail('invalid_request');
    const from=r.started_at,to=from+r.seconds*1000,key=r.source==='time&i'&&r.request_id!==undefined?timeEntryId(r.request_id):null,slice=key?sliceOf(r):undefined;
    const said=(e:{id:string;task:string;start:number;end:number;mac?:string})=>{
     const takes=[{gid:c.id,journal:j},...(x.reviewable??[]).filter(g=>g.gid!==c.id)].flatMap(g=>timerTakes(g.journal,g.gid)),beside=key?besideTimers(w(),e.mac??c.id,takes,[e.start,e.end]):{kept:[],dropped:[]},off=e.end<to;
     if(!beside.dropped.length&&!off)return {entry_id:e.id,task:e.task,start:e.start,end:e.end,actor:'agent',...(r.source?{source:r.source}:{})};
     const as=(spans:(readonly [number,number])[])=>{const list=spans.map(([start,end])=>({start,end}));return list.length===1?list[0]:list;},kept=beside.dropped.length?beside.kept.length?beside.kept:[[e.start,e.start] as [number,number]]:[[e.start,e.end] as [number,number]],dropped=beside.dropped.map(([a,b]):[number,number]=>[a,b]);
     if(off){if(dropped.at(-1)?.[1]===e.end)dropped.at(-1)![1]=to;else dropped.push([e.end,to]);}
     return {entry_id:e.id,task:e.task,start:kept[0]![0],end:kept.at(-1)![1],actor:'agent',...(r.source?{source:r.source}:{}),kept:as(kept),dropped:as(dropped),
      reason:[...(beside.dropped.length?['A timer on another of the owner\'s devices has the part dropped.']:[]),...(off?['The owner switched time off on this task at the start of the part dropped.']:[])].join(' ')};
    };
    if(key){
     const had=[...w().entries.filter(e=>e.source==='time&i').map(e=>({...e,task:e.taskId})),...(x.reviewable??[]).flatMap(g=>rows(g.journal.time).map(t=>({...t,mac:g.gid}))) as {id:string;task:string;start:number;end:number;mac?:string;slice?:string;source?:string}[]].filter(e=>e.source==='time&i');
     const same=had.find(e=>e.id===key);
     if(same&&same.slice!==slice)fail('receipt_collision');
     const known=same??had.find(e=>e.slice===undefined?e.task===r.task&&e.start===from&&e.end===to:e.slice===slice);
     if(known)return said(known);
    }
    const s=snapshot(),task=mergedInto(w(),r.task);inScope(s,task);
    const off=r.source==='time&i'?timeOff(w(),task):null,end=off?Math.min(to,off.since):to;
    if(end<=from)fail('time_off',{field:'task',since:off!.since,reason:'The owner keeps no time on this task: it was switched off before this time began, so nothing was recorded.'});
    const entry=said({id:key??crypto.randomUUID(),task,start:from,end});
    j.time[entry.entry_id]={id:entry.entry_id,task,start:from,end,session:r.session??null,agent:persona(r),at:now(),n:x.order(),...(r.source?{source:r.source}:{}),...(slice?{slice}:{})};
    return entry;
   });
  },
  take_timer(r){
   if(!shape(r,'action,task,since,request_id','agent')||!common(r)||!id(r.task)||!instant(r.since)||r.since>now()+60000)fail('invalid_request');
   if(!keepsTime(c))fail('not_authorised',{reason:'Only Time&I takes the timer.'});
   return keyed(r,()=>{
    inScope(snapshot(),mergedInto(w(),r.task));
    const takes=[{id:r.request_id,gid:c.id,task:r.task,since:r.since,at:now()}],hit=coveredByTake(w(),takes);
    if(!hit&&coveredByTake(w(),takes,true))fail('timer_pressed',{field:'task',reason:'The owner started this timer himself, so it runs until he stops it.'});
    return {task:r.task,since:r.since,...(hit?{stopped:true,start:hit.start,end:r.since}:{stopped:false,reason:'No timer on another device was running on this task then.'})};
   });
  },
  complete(r){
   if(!shape(r,'action,task,summary','asked_in,session,agent,request_id')||!common(r)||!id(r.task)||!text(r.summary,LIMITS.summary))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot();inScope(s,r.task);
    const o=outline(s),t=o.byId.get(r.task)!;observe();
    const authority=made(t.id,agent)??authorised(w(),agent,'close',t.id,c.root,now())??askedGrant(r,agent,t.id);
    if(!assigned(t,agent)&&!authority)fail('not_assigned');
    if(!open(t))fail('invalid_request');
    const children=[...o.steps(t).map(k=>({task:k.id,title:k.title})),...unplaced(o,t.id).map(a=>({task:a.subtask_id,title:a.question})),...unadded(o,t.id).map(row=>({task:row.id,title:row.title}))];
    if(children.length)fail('open_children',{children});
    const existing=provisional(t.id);
    if(existing)return {task:t.id,state:'provisional',completion_id:existing.id};
    if(authority){
     const closing=pending('close',t.id,agent)?.id??act('close',t.id,agent,authority,{summary:r.summary});
     post(s,t.id,agent,closedPost(agent,r.summary));
     return {task:t.id,state:'closed',action_id:closing};
    }
    const row={id:crypto.randomUUID(),comment:post(s,t.id,agent,donePost(agent,r.summary))};
    j.completions[row.id]={id:row.id,task:t.id,summary:r.summary,session:r.session??null,agent,at:now(),comment_id:row.comment,resolved_at:null,decision:null,n:x.order()};
    return {task:t.id,state:'provisional',completion_id:row.id};
   });
  },
  create_task(r){
   if(!shape(r,'action,title,estimate_minutes,assign','parent,next_action,notes,priority,hardDeadline,due,holdUntil,repeat,body,mind,session,agent,request_id')||!common(r)||r.parent!==undefined&&!id(r.parent)||!text(r.title,LIMITS.title)||r.next_action!==undefined&&!text(r.next_action,LIMITS.next_action)||r.notes!==undefined&&!notes(r.notes)||!minutes(r.estimate_minutes)||createdPriority(r.priority,w().priorityPolicy==='decimal-v1')===undefined||!['owner','agent'].includes(r.assign)||r.hardDeadline!==undefined&&!instant(r.hardDeadline)||r.due!==undefined&&!instant(r.due)||r.holdUntil!==undefined&&!instant(r.holdUntil)||[r.body,r.mind].some(v=>v!==undefined&&!energyLevel(v)))fail('invalid_request');
   if(!tidyTitle(r.title))fail('invalid_request',{field:'title',reason:TIDY_TITLE_REASON});
   if(r.parent===undefined&&c.root===null)fail('invalid_request',{field:'parent',reason:TIDY_PARENT_REASON});
   return keyed(r,()=>{
    const repeat=r.repeat===undefined?null:repeatRule(r.repeat,now());
    const s=snapshot(),parent=r.parent??c.root;
    if(parent===null?c.root!==null:!reaches(s,parent))fail('wrong_scope');
    cap('unresolved_created');
    const above=parent===null?undefined:s.tasks.find(t=>t.id===parent);
    if(above&&!open(above))fail('invalid_request');
    const task=crypto.randomUUID();
    j.tasks[task]={id:task,parent,title:r.title,next_action:r.next_action??'',notes:r.notes??'',estimate_minutes:r.estimate_minutes,priority:createdPriority(r.priority,w().priorityPolicy==='decimal-v1'),assign:r.assign,hard_deadline:r.hardDeadline??null,due:r.due??null,hold_until:r.holdUntil??null,...(r.body?{body:r.body}:{}),...(r.mind?{mind:r.mind}:{}),agent:persona(r),session:r.session??null,created_at:now(),resolved_at:null,decision:null,repeat,materialised_at:null,n:x.order()};
    return {task_id:task,provisional:true};
   });
  },
  cluster(r){
   const kind=r?.kind,fieldsOk=(f:unknown)=>kind==='move'?shape(f,'parent','after')&&id((f as Row).parent)&&((f as Row).after===undefined||id((f as Row).after))
    :kind==='edit'?some(f,[...EDITS.slice(0,4),'add_tags'])&&(['title','next_action','notes'] as const).every(k=>(f as Row)[k]===undefined||(k==='notes'?notes((f as Row)[k]):text((f as Row)[k],LIMITS[k])))&&((f as Row).estimate_minutes===undefined||minutes((f as Row).estimate_minutes))&&((f as Row).add_tags===undefined||ruleTags((f as Row).add_tags,w()))
    :kind==='schedule'?some(f,SCHEDULES)&&((f as Row).priority===undefined||createdPriority((f as Row).priority,w().priorityPolicy==='decimal-v1')!==undefined)&&['due','hardDeadline','holdUntil','softTarget','nextReviewAt'].every(k=>(f as Row)[k]===undefined||(f as Row)[k]===null||instant((f as Row)[k]))
    :kind==='assign'?f===undefined||shape(f,'to')&&['owner','agent'].includes((f as Row).to):f===undefined;
   if(!shape(r,'action,question,kind,items','session,agent,request_id')||!common(r)||!AUTHORITY_KINDS.includes(kind)||!text(r.question,REVIEW_LIMITS.cluster_question)||!Array.isArray(r.items)||!r.items.length||r.items.length>REVIEW_LIMITS.cluster_items
    ||!r.items.every((i:unknown)=>shape(i,'task','fields,reason')&&id((i as Row).task)&&((i as Row).reason===undefined||text((i as Row).reason,REVIEW_LIMITS.cluster_reason))&&fieldsOk((i as Row).fields))||new Set(r.items.map((i:Row)=>i.task)).size!==r.items.length)fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot(),decimal=w().priorityPolicy==='decimal-v1';
    for(const i of r.items){inScope(s,i.task);if(kind==='move')inScope(s,i.fields.parent);}
    r.items.forEach((i:Row,item:number)=>{if(unknownDevice(s,i.fields?.add_tags))fail('invalid_request',{item,reason:c.root===null?'on:device:<id> names none of the owner’s devices: use an id from the snapshot’s devices.':UNKNOWN_NAME});});
    if(rows(j.clusters).filter(c=>c.by==='agent'&&c.resolved_at===null).length>=REVIEW_LIMITS.open_clusters)fail('invalid_request',{limit:'open_clusters'});
    const items=r.items.map((i:Row,item:number)=>{
     const t=w().tasks.find(t=>t.id===i.task)!;
     if(!open(t))fail('invalid_request',{item,reason:'This task is not open.'});
     const fields=i.fields===undefined?kind==='assign'?{to:'owner'}:null:kind==='schedule'&&i.fields.priority!==undefined?{...i.fields,priority:createdPriority(i.fields.priority,decimal)}:i.fields;
     return {task:i.task,fields,reason:i.reason??null,before:actionValues(w(),t,kind,fields),state:'pending'};
    });
    const cluster=crypto.randomUUID();
    j.clusters[cluster]={id:cluster,kind,question:r.question,items,agent,by:'agent',at:now(),resolved_at:null,decision:null,n:x.order()};
    return {cluster_id:cluster,items:items.length};
   });
  },
  fill_template(r){
   if(!shape(r,'action,template,answers','title,session,agent,request_id')||!common(r)||!id(r.template)||!formAnswers(r.answers)||r.title!==undefined&&!text(r.title,LIMITS.title))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r);inScope(snapshot(),r.template);
    if(!open(w().tasks.find(t=>t.id===r.template)!))fail('invalid_request',{reason:'This template is not open.'});
    if(rows(j.fills).filter(f=>f.resolved_at===null).length>=FILL_LIMITS.open_fills)fail('invalid_request',{limit:'open_fills'});
    const fill=crypto.randomUUID();
    j.fills[fill]={id:fill,template:r.template,answers:r.answers,title:r.title??null,agent,at:now(),resolved_at:null,decision:null,task:null,n:x.order()};
    return {fill_id:fill};
   });
  },
  update_task(r){
   const changes=[...EDITS,...SCHEDULES,...LINKS].filter(k=>r?.[k]!==undefined),decimal=w().priorityPolicy==='decimal-v1';
   if(!shape(r,'action,task','title,next_action,notes,estimate_minutes,repeat,body,mind,priority,due,hardDeadline,holdUntil,softTarget,nextReviewAt,add_tags,remove_tags,add_needs,remove_needs,add_places,remove_places,asked_in,session,agent,request_id')||!common(r)||!id(r.task)||!changes.length||r.title!==undefined&&!text(r.title,LIMITS.title)||r.next_action!==undefined&&!text(r.next_action,LIMITS.next_action)||r.notes!==undefined&&!notes(r.notes)||r.estimate_minutes!==undefined&&!minutes(r.estimate_minutes)||[r.body,r.mind].some(v=>v!==undefined&&!energyLevel(v))||r.priority!==undefined&&createdPriority(r.priority,decimal)===undefined||![r.due,r.hardDeadline,r.holdUntil,r.softTarget,r.nextReviewAt].every(v=>v===undefined||v===null||instant(v))
    ||![r.add_tags,r.remove_tags].every(v=>v===undefined||tagList(v))||![r.add_needs,r.remove_needs].every(v=>v===undefined||idList(v))||![r.add_places,r.remove_places].every(v=>v===undefined||placeList(v)))fail('invalid_request');
   if(r.title!==undefined&&!tidyTitle(r.title))fail('invalid_request',{field:'title',reason:TIDY_TITLE_REASON});
   return keyed(r,()=>{
    const repeat=r.repeat==null?null:repeatRule(r.repeat,now());
    const agent=persona(r),s=snapshot(),t=s.tasks.find(t=>t.id===r.task),row=created(r.task);
    if(!t&&!(row&&reaches(s,r.task)))fail('wrong_scope');
    const mine=!!row&&row.agent===agent,held=mine&&row!.resolved_at===null||(t?assigned(t,agent):mine&&row!.assign==='agent'),timed=changes.some(k=>SCHEDULES.includes(k)),linked=changes.some(k=>LINKS.includes(k));
    if(!t&&!held)fail('not_assigned');
    if(t&&!open(t))fail('invalid_request');
    if(held&&!timed&&!linked){
     const fields:Row=Object.fromEntries(changes.map(k=>[k,k==='repeat'?repeat:r[k]])),update=crypto.randomUUID();
     j.updates[update]={id:update,task:r.task,fields,agent,at:now(),applied_at:null,dropped_at:null,n:x.order(),...(selfFix(row,t,agent)?{self:true}:{})};
     if(row)j.tasks[row.id]={...row,title:fields.title??row.title,next_action:fields.next_action??row.next_action,notes:fields.notes??row.notes,estimate_minutes:fields.estimate_minutes??row.estimate_minutes,...('body' in fields?{body:fields.body}:{}),...('mind' in fields?{mind:fields.mind}:{}),repeat:'repeat' in fields?repeat:row.repeat};
     return {task:r.task,update_id:update};
    }
    if(!t)return fail('not_authorised',{kind:'schedule',task:r.task,reason:'The task is not in the workspace yet: give its priority, dates, tags and needs with create_task, or once it is added.'});
    if(r.repeat!==undefined)fail('invalid_request',{field:'repeat',reason:'Change repeat on its own, on a task you hold.'});
    for(const need of [...r.add_needs??[]]){
     inScope(s,need);
     const why=needRefusal(w(),t.id,need);if(why)fail('invalid_request',{field:'add_needs',task:need,reason:why});
    }
    const kinds:AuthorityKind[]=[...(timed?['schedule' as const]:[]),...(!held&&changes.some(k=>EDITS.includes(k)||LINKS.includes(k))?['edit' as const]:[])];
    const grants=kinds.map(k=>authorised(w(),agent,k,t.id,c.root,now())??made(t.id,agent)??askedGrant(r,agent,t.id)),missing=kinds.find((_,i)=>grants[i]===null);
    if(missing)fail('not_authorised',{kind:missing,task:t.id,reason:`No permission lets you ${missing==='edit'?'edit':'reschedule'} this task: send a cluster to ask the owner.`});
    const place=(k:string)=>(r[k] as string[]).map(name=>placeOf(s,name,{field:k,place:name}).id);
    if(c.root!==null&&unknownDevice(s,r.add_tags))fail('invalid_request',{field:'add_tags',reason:UNKNOWN_NAME});
    const fields=Object.fromEntries(changes.map(k=>[k,k==='priority'?createdPriority(r.priority,decimal):k==='add_places'||k==='remove_places'?place(k):r[k]]));
    return {task:t.id,action_id:act(kinds[0]??'edit',t.id,agent,grants[0]??'held',fields)};
   });
  },
  add_place(r){
   if(!shape(r,'action,name','session,agent,request_id')||!common(r)||typeof r.name!=='string')fail('invalid_request');
   return keyed(r,()=>{
    wholeOnly();
    const agent=persona(r),why=placeProblem(r.name,takenPlaces(w()));
    if(why)fail('invalid_request',{field:'name',reason:why==='Type a name'?'A place name is 1 to 24 characters, with no space at either end.':'Another place has that name.'});
    const grant=grantFor(w(),agent,'edit',now());
    if(!grant)fail('not_authorised',{kind:'edit',reason:'No permission lets you add a place: an edit grant does. Ask the owner.'});
    const id=crypto.randomUUID();
    return {place:id,name:r.name,action_id:act('add_place','',agent,grant!,{id,name:r.name})};
   });
  },
  rename_place(r){
   if(!shape(r,'action,place,name','session,agent,request_id')||!common(r)||!text(r.place,200)||typeof r.name!=='string')fail('invalid_request');
   return keyed(r,()=>{
    wholeOnly();
    const agent=persona(r),p=placeOf(snapshot(),r.place,{field:'place'});
    const why=placeProblem(r.name,takenPlaces(w(),p.id));
    if(why)fail('invalid_request',{field:'name',reason:why==='Type a name'?'A place name is 1 to 24 characters, with no space at either end.':'Another place has that name.'});
    const grant=grantFor(w(),agent,'edit',now());
    if(!grant)fail('not_authorised',{kind:'edit',reason:'No permission lets you rename a place: an edit grant does. Ask the owner.'});
    return {place:p.id,name:r.name,action_id:act('rename_place','',agent,grant!,{id:p.id,name:r.name})};
   });
  },
  remove_place(r){
   if(!shape(r,'action,place','session,agent,request_id')||!common(r)||!text(r.place,200))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),p=placeOf(snapshot(),r.place,{field:'place'});
    const grant=grantFor(w(),agent,'delete',now());
    if(!grant)fail('not_authorised',{kind:'delete',reason:'No permission lets you remove a place: only a delete grant does. Ask the owner.'});
    return {place:p.id,action_id:act('remove_place','',agent,grant!,{id:p.id,name:p.name})};
   });
  },
  reopen(r){
   if(!shape(r,'action,task','asked_in,session,agent,request_id')||!common(r)||!id(r.task))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot();inScope(s,r.task);
    const t=s.tasks.find(t=>t.id===r.task)!;
    if(t.archivedAt!==undefined||t.state!=='done'&&t.state!=='dropped')fail('invalid_request',{field:'task',reason:'Only a done or abandoned task that is not archived reopens.'});
    const grant=authorised(w(),agent,'close',t.id,c.root,now())??made(t.id,agent)??askedGrant(r,agent,t.id);
    if(!grant)fail('not_authorised',{kind:'close',task:t.id,reason:'No permission lets you reopen this task: a close grant covering it does. Ask the owner.'});
    return {task:t.id,action_id:pending('reopen',t.id,agent)?.id??act('reopen',t.id,agent,grant!,null)};
   });
  },
  abandon(r){
   if(!shape(r,'action,task,reason','asked_in,session,agent,request_id')||!common(r)||!id(r.task)||!text(r.reason,LIMITS.reason))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot();inScope(s,r.task);
    const o=outline(s),t=o.byId.get(r.task)!;observe();
    if(!open(t))fail('invalid_request',{field:'task',reason:'Only an open task can be abandoned.'});
    const children=[...o.steps(t).map(k=>({task:k.id,title:k.title})),...unplaced(o,t.id).map(a=>({task:a.subtask_id,title:a.question})),...unadded(o,t.id).map(row=>({task:row.id,title:row.title}))];
    if(children.length)fail('open_children',{children});
    const grant=authorised(w(),agent,'close',t.id,c.root,now())??made(t.id,agent)??askedGrant(r,agent,t.id);
    if(!grant)fail('not_authorised',{kind:'close',task:t.id,reason:'No permission lets you abandon this task: a close grant covering it does. Ask the owner.'});
    const action=pending('abandon',t.id,agent)?.id??act('abandon',t.id,agent,grant!,{reason:r.reason});
    return {task:t.id,action_id:action,comment_id:post(s,t.id,agent,`Abandoned by ${PERSONAS[agent]}: ${r.reason}`)};
   });
  },
  close_branch(r){
   if(!shape(r,'action,task,summary','session,agent,request_id')||!common(r)||!id(r.task)||!text(r.summary,LIMITS.summary))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot();inScope(s,r.task);
    const o=outline(s),t=o.byId.get(r.task)!;observe();
    if(!open(t))fail('invalid_request',{field:'task',reason:'Only an open task closes.'});
    const waiting=[...unplaced(o,t.id).map(a=>({task:a.subtask_id,title:a.question})),...unadded(o,t.id).map(row=>({task:row.id,title:row.title}))];
    if(waiting.length)fail('open_children',{children:waiting,reason:'These are not in the outline yet: wait for the owner’s Task&I to add them.'});
    const branch=[t,...o.steps(t)];
    if(branch.length>REVIEW_LIMITS.cluster_items)fail('invalid_request',{field:'task',reason:`This branch has ${branch.length} open tasks: at most ${REVIEW_LIMITS.cluster_items} close together.`});
    const grants=branch.map(k=>authorised(w(),agent,'close',k.id,c.root,now())),missing=branch.find((_,i)=>grants[i]===null);
    if(missing)fail('not_authorised',{kind:'close',task:missing.id,reason:'No permission lets you close every open task in this branch: a close grant must cover each. Ask the owner.'});
    const action=pending('close_branch',t.id,agent)?.id??act('close_branch',t.id,agent,grants[0]!,{summary:r.summary});
    post(s,t.id,agent,closedPost(agent,r.summary));
    return {task:t.id,state:'closed',tasks:branch.length,action_id:action};
   });
  },
  archive(r){return shelve(r,true);},
  restore(r){return shelve(r,false);},
  withdraw(r){
   if(!shape(r,'action,id','session,agent,request_id')||!common(r)||!id(r.id))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot(),m=[...s.messages,...s.replies].find(m=>m.id===r.id) as Row|undefined;
    if(!m)fail('not_found',{reason:'This id is not a message in your snapshot.'});
    if(m!.author!=='agent:'+agent&&m!.author!==PERSONAS[agent])fail('not_authorised',{kind:'withdraw',reason:'You may withdraw only your own messages.'});
    if(m!.withdrawnAt!==undefined)fail('invalid_request',{reason:'This message is withdrawn already.'});
    const prior=rows(j.actions).find(a=>a.kind==='withdraw'&&a.fields?.id===r.id&&a.applied_at===null&&a.dropped_at===null);
    return {id:r.id,action_id:prior?.id??act('withdraw',m!.taskId,agent,'own',{id:r.id})};
   });
  },
  not_denied(r){
   if(!shape(r,'action,message,reason','session,agent,request_id')||!common(r)||!id(r.message)||typeof r.reason!=='string'||!wellFormed(r.reason)||!r.reason.trim()||r.reason.includes('\n')||[...r.reason].length>DENY_REASON_MAX)fail('invalid_request',{field:'reason',reason:`Give one line of at most ${DENY_REASON_MAX} characters: what you checked, or why it is right.`});
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot(),m=[...s.messages,...s.replies].find(m=>m.id===r.message) as Row|undefined;
    if(!m)fail('not_found',{reason:'This id is not a message in your snapshot.'});
    const written=m!.author==='agent:'+agent||Object.values(PERSONAS).includes(m!.author)||String(m!.author).startsWith('agent:');
    if(written||!isDeny(String(m!.text)))fail('invalid_request',{field:'message',reason:'Name a message of the owner marked Deny if wrong (it has "deny":true).'});
    if(m!.to!==undefined&&m!.to!=='agent:'+agent&&m!.to!=='agent:'+agent+'#'+c.id)fail('not_authorised',{kind:'not_denied',reason:'That message is for someone else.'});
    const kept=w().messages?.find(x=>x.id===r.message),since=kept?deniedAt(kept):-Infinity;
    if(w().denyChecks?.some(c=>c.message===r.message&&c.agent===agent&&c.at>=since))return {message:r.message,recorded:true};
    const prior=rows(j.actions).find(a=>a.kind==='not_denied'&&a.fields?.message===r.message&&a.agent===agent&&a.dropped_at===null&&a.at>=since);
    return {message:r.message,action_id:prior?.id??act('not_denied',m!.taskId,agent,'own',{message:r.message,reason:r.reason})};
   });
  },
  no_reply(r){
   if(!shape(r,'action,message,reason','session,agent,request_id')||!common(r)||!id(r.message)||typeof r.reason!=='string'||!wellFormed(r.reason)||!r.reason.trim()||r.reason.includes('\n')||[...r.reason].length>NO_REPLY_REASON_MAX)fail('invalid_request',{field:'reason',reason:`Give one line of at most ${NO_REPLY_REASON_MAX} characters: why this message needs no reply.`});
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot(),m=[...s.messages,...s.replies].find(m=>m.id===r.message) as Row|undefined;
    if(!m)fail('not_found',{reason:'This id is not a message in your snapshot.'});
    const written=Object.values(PERSONAS).includes(m!.author)||String(m!.author).startsWith('agent:');
    if(written)fail('invalid_request',{field:'message',reason:'Name a message of the owner: an agent\'s own post needs no receipt.'});
    if(m!.to!==undefined&&m!.to!=='agent:'+agent&&m!.to!=='agent:'+agent+'#'+c.id)fail('not_authorised',{kind:'no_reply',reason:'That message is for someone else.'});
    const edited=editedAt(m!);
    if(w().noReplyReceipts?.some(n=>n.message===r.message&&n.agent===agent&&n.at>=edited))return {message:r.message,recorded:true};
    const prior=rows(j.actions).find(a=>a.kind==='no_reply'&&a.fields?.message===r.message&&a.agent===agent&&a.dropped_at===null&&a.at>=edited);
    return {message:r.message,action_id:prior?.id??act('no_reply',m!.taskId,agent,'own',{message:r.message,reason:r.reason})};
   });
  },
  status(r){
   const note=r.note===undefined||typeof r.note==='string'&&wellFormed(r.note)&&!!r.note.trim()&&!r.note.includes('\n')&&points(r.note)<=STATUS_NOTE_MAX;
   if(!shape(r,'action,task,message,state','eta_minutes,note,session,agent,request_id')||!common(r)||!id(r.task)||!id(r.message)||!(STATUS_STATES as readonly unknown[]).includes(r.state)||!(r.eta_minutes===undefined||Number.isSafeInteger(r.eta_minutes)&&r.eta_minutes>=1&&r.eta_minutes<=240)||!note)fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot();inScope(s,r.task);
    const at=now(),key=`${r.task}:${agent}`;
    j.statuses[key]={id:key,task:r.task,agent,message:r.message,state:r.state,eta:r.eta_minutes===undefined?null:at+r.eta_minutes*60000,note:r.note??null,at,n:x.order()};
    return {task:r.task,state:r.state,recorded:true};
   });
  },
  answered(r){
   if(!shape(r,'action,message,where','note,session,agent,request_id')||!common(r)||!id(r.message)||!id(r.where)||!(r.note===undefined||statusNote(r.note)&&wellFormed(r.note)))fail('invalid_request',{field:'note',reason:`Name the message and where it was answered, with at most one line of note of at most ${STATUS_NOTE_MAX} characters.`});
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot(),items=[...s.messages,...s.replies] as Row[],m=items.find(m=>m.id===r.message);
    if(!m)fail('not_found',{reason:'This id is not a message in your snapshot.'});
    if(Object.values(PERSONAS).includes(m!.author)||String(m!.author).startsWith('agent:'))fail('invalid_request',{field:'message',reason:'Name a message of the owner\'s.'});
    if(m!.to!==undefined&&m!.to!=='agent:'+agent&&m!.to!=='agent:'+agent+'#'+c.id)fail('not_authorised',{kind:'answered',reason:'That message is for someone else.'});
    if(r.where===r.message||!items.some(x=>x.id===r.where)&&!s.tasks.some(t=>t.id===r.where))fail('not_found',{field:'where',reason:'Name another message, or a task, in your snapshot that holds the answer.'});
    const edited=editedAt(m!);
    if(w().answeredElsewhere?.some(n=>n.message===r.message&&n.agent===agent&&n.at>=edited))return {message:r.message,recorded:true};
    const prior=rows(j.actions).find(a=>a.kind==='answered'&&a.fields?.message===r.message&&a.agent===agent&&a.dropped_at===null&&a.at>=edited);
    return {message:r.message,action_id:prior?.id??act('answered',m!.taskId,agent,'own',{message:r.message,where:r.where,...r.note!==undefined?{note:r.note}:{}})};
   });
  },
  thread_done(r){
   if(!shape(r,'action,root','session,agent,request_id')||!common(r)||!id(r.root))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot(),items=[...s.messages,...s.replies] as Row[],m=items.find(m=>m.id===r.root);
    if(!m)fail('not_found',{reason:'This id is not a message in your snapshot.'});
    if(m!.replyTo!==null&&items.find(x=>x.id===m!.replyTo)?.taskId===m!.taskId)fail('invalid_request',{field:'root',reason:'Name the first message of the conversation.'});
    const grant=authorised(w(),agent,'close',m!.taskId,c.root,now());
    if(!grant)fail('not_authorised',{kind:'close',task:m!.taskId,reason:'No permission lets you mark this conversation done: a close grant covering its task does. Ask the owner.'});
    return {root:r.root,action_id:act('thread_done',m!.taskId,agent,grant!,{root:r.root})};
   });
  },
  delete_task(r){
   const named:unknown=r.tasks===undefined?[r.task]:r.tasks;
   if(!shape(r,'action,reason','task,tasks,session,agent,request_id')||!common(r)||(r.task===undefined)===(r.tasks===undefined)||!Array.isArray(named)||!named.length||named.length>DELETE_LIMIT||new Set(named).size!==named.length||!named.every(t=>id(t))||!text(r.reason,LIMITS.reason))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),roots=named as string[],field=r.tasks===undefined?'task':'tasks',all=branchIds(w(),roots);
    if(w().tasks.some(t=>roots.includes(t.id)&&t.parent!==null&&all.has(t.parent)))fail('invalid_request',{field,reason:'One of these tasks is under another of them: name only the upper one.'});
    type Refused={code:string;detail:Row};
    const judge=(root:string):{own:boolean}|Refused=>{
     if(!w().tasks.some(t=>t.id===root)||!within(w(),root,c.root))return {code:'wrong_scope',detail:{task:root,reason:'This task is not in your connection.'}};
     if(root===c.root)return {code:'invalid_request',detail:{field,reason:'This task is where your connection starts, so it stays.'}};
     const ids=branchIds(w(),root),branch=w().tasks.filter(t=>ids.has(t.id)),own=ownBranches(w(),agent,root)&&branch.every(t=>j.tasks[t.id]?.agent===agent);
     const why=deleteRefusal(w(),root,[c.root,...(c.others??[]).map(o=>o.root)],own?agent:undefined);
     if(why)return {code:'invalid_request',detail:{field,reason:why}};
     const missing=own?undefined:branch.find(t=>authorised(w(),agent,'delete',t.id,c.root,now())===null);
     if(missing)return {code:'not_authorised',detail:{kind:'delete',task:missing.id,reason:'You delete without permission only tasks this connection added, every task under them too. For any other branch a delete grant must cover each task. Ask the owner, or abandon it.'}};
     return {own};
    };
    const judged=roots.map(root=>({root,verdict:judge(root)})),refused=judged.filter((x):x is {root:string;verdict:Refused}=>'code' in x.verdict);
    if(refused.length===roots.length)fail(refused[0].verdict.code,refused[0].verdict.detail);
    const going=(own:boolean)=>judged.filter(x=>!('code' in x.verdict)&&x.verdict.own===own).map(x=>x.root),groups=[going(true),going(false)].filter(g=>g.length),deleted=groups.flat(),count=branchIds(w(),deleted).size;
    if(count>DELETE_LIMIT)fail('invalid_request',{field,reason:`These branches have ${count} tasks: at most ${DELETE_LIMIT} are deleted at once.`});
    const ids=groups.map((g,i)=>pending('delete_task',g[0],agent)?.id??act('delete_task',g[0],agent,i===0&&going(true).length?'own':authorised(w(),agent,'delete',g[0],c.root,now())!,r.tasks===undefined?{reason:r.reason}:{reason:r.reason,tasks:g}));
    return {...(r.tasks===undefined?{task:r.task}:{deleted,skipped:refused.map(x=>({task:x.root,reason:String(x.verdict.detail.reason)}))}),tasks:count,action_id:ids[0],...(ids.length>1?{action_ids:ids}:{})};
   });
  },
  delegate(r){
   if(!shape(r,'action,task,to','session,agent,request_id')||!common(r)||!id(r.task)||r.to!=='owner'&&!Object.hasOwn(PERSONAS,r.to))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot();inScope(s,r.task);
    const t=w().tasks.find(t=>t.id===r.task)!;
    if(!open(t))fail('invalid_request',{field:'task',reason:'Only an open task is assigned.'});
    const p=w().personal,already=r.to==='owner'?(t.tags??[]).every((tag:string)=>!tag.startsWith('agent:'))&&(!p||t.assignedActorId===p.humanId):(t.tags??[]).includes('agent:'+r.to);
    if(already)fail('invalid_request',{field:'to',reason:'The task is assigned there already.'});
    const grant=authorised(w(),agent,'delegate',t.id,c.root,now());
    if(!grant)fail('not_authorised',{kind:'delegate',task:t.id,reason:'No permission lets you assign this task to someone else. Ask the owner.'});
    return {task:t.id,action_id:act('delegate',t.id,agent,grant!,{to:r.to})};
   });
  },
  assign(r){
   if(!shape(r,'action,task,to','session,agent,request_id')||!common(r)||!id(r.task)||!['owner','agent'].includes(r.to))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot();inScope(s,r.task);
    const t=s.tasks.find(t=>t.id===r.task)!;
    if(!open(t))fail('invalid_request');
    if(r.to==='owner'&&!holds(t,agent))fail('not_assigned');
    if(r.to==='agent'&&t.originSource!=='agent:'+agent)fail('not_authorised',{kind:'assign',task:t.id,reason:'You may take only a task you added. The owner assigns the rest.'});
    const raw=w().tasks.find(task=>task.id===t.id)!;
    if(r.to==='agent'&&((raw.tags??[]).some((tag:string)=>tag.startsWith('agent:'))||raw.assignedActorId!=null&&raw.assignedActorId!==w().personal?.humanId))fail('invalid_request',{field:'to',reason:holds(t,agent)?'You hold this task already.':'Someone else holds this task now.'});
    const grant=r.to==='owner'?authorised(w(),agent,'assign',t.id,c.root,now()):authorisedTake(w(),agent,t.id,c.root,now());
    if(!grant)fail('not_authorised',{kind:'assign',task:t.id,reason:'No permission lets you reassign this task: send a cluster to ask the owner.'});
    return {task:t.id,action_id:act('assign',t.id,agent,grant!,{to:r.to})};
   });
  },
  connect_agent(r){
   if(!shape(r,'action,task,name','kinds,label,session,agent,request_id')||!common(r)||!id(r.task)||typeof r.name!=='string'||r.kinds!==undefined&&!(Array.isArray(r.kinds)&&r.kinds.every((k:unknown)=>typeof k==='string'))||r.label!==undefined&&!text(r.label,CONNECT_LIMITS.label))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),kinds=connectKinds(x,c,agent,r.task,r.name,r.kinds??null);
    if(rows(j.connects).filter(row=>row.at>now()-86400000).length>=CONNECT_LIMITS.per_day)fail('invalid_request',{limit:'connects_per_day',reason:`At most ${CONNECT_LIMITS.per_day} agents a day are connected through one connection: ask the owner to connect this one.`});
    if(!x.ticket)fail('invalid_request');
    const row={id:crypto.randomUUID(),task:r.task,persona:r.name,kinds,label:r.label??null,agent,ticket:x.ticket!(),at:now(),expires_at:now()+CONNECT_LIMITS.minutes*60000,gid:null,sealed_at:null,n:x.order()};
    j.connects[row.id]=row;
    return {connect_id:row.id,task:row.task,name:row.persona,kinds,...(row.label!==null?{label:row.label}:{}),ticket:row.ticket,expires_at:row.expires_at};
   });
  },
  move(r){
   if(!shape(r,'action,task,parent','after,asked_in,session,agent,request_id')||!common(r)||!id(r.task)||!id(r.parent)||r.after!==undefined&&!id(r.after))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),s=snapshot();inScope(s,r.task);inScope(s,r.parent);
    const o=outline(s),t=o.byId.get(r.task)!,parent=o.byId.get(r.parent)!;
    if(!open(t)||!open(parent)||r.after!==undefined&&(r.after===t.id||o.byId.get(r.after)?.parent!==parent.id))fail('invalid_request');
    for(let p:Row|undefined=parent;p;p=p.parent===null?undefined:o.byId.get(p.parent))if(p.id===t.id)fail('invalid_request',{field:'parent',reason:'A task cannot move under itself or a task inside it.'});
    const grant=authorised(w(),agent,'move',t.id,c.root,now(),parent.id)??made(t.id,agent)??askedGrant(r,agent,t.id);
    if(!grant)fail('not_authorised',{kind:'move',task:t.id,reason:'No permission lets you move this task there: it and its new parent must both be inside one. Send a cluster to ask the owner.'});
    return {task:t.id,action_id:act('move',t.id,agent,grant!,{parent:parent.id,...(r.after!==undefined?{after:r.after}:{})})};
   });
  },
  review(r){
   if(!shape(r,'action,verdict,reason','action_id,cluster_id,session,agent,request_id')||!common(r)||(r.action_id===undefined)===(r.cluster_id===undefined)||!id(r.action_id??r.cluster_id)||!['approve','undo','flag'].includes(r.verdict)||!text(r.reason,REVIEW_LIMITS.cluster_reason))fail('invalid_request');
   return keyed(r,()=>{
    const agent=persona(r),table=r.action_id!==undefined?'actions':'clusters',key=r.action_id??r.cluster_id,ref=`${table}:${key}`;
    if(!reviews(w(),c.id))fail('not_authorised',{kind:'review',reason:'The owner has not made this connection a reviewer.'});
    const holder=reviewJournals(x,c).find(h=>Object.hasOwn(h.journal[table as 'actions'|'clusters'],key));
    if(!holder)fail('not_found',{reason:`No ${table==='actions'?'action':'grouped ask'} with this id.`});
    if(holder!.gid===c.id)fail('not_authorised',{kind:'review',reason:'You may not review anything made through this connection, by any agent: another connection reviews it.'});
    const item=pendingReview(x,c).find(p=>p.line.key===ref);
    if(!item)fail('invalid_request',{reason:'This is not waiting in Review: it was asked for, decided already, or is outside what you can see.'});
    const {line:l,row:a}=item!;
    if(r.verdict==='undo'&&!(l.undo&&undoable(w(),a)))fail('invalid_request',{verdict:'undo',reason:table==='clusters'?'A grouped ask has no Undo: flag it for the owner.':'Undo is not possible now: the task has changed since, or this change cannot be undone. Flag it for the owner.'});
    const verdict=crypto.randomUUID(),flag=r.verdict==='flag';
    j.verdicts[verdict]={id:verdict,ref,holder:holder!.gid,verdict:r.verdict,reason:line(r.reason),agent,at:now(),done_at:flag?now():null,outcome:flag?'done':null,reversed_at:null,
     target:{kind:a.kind,task:l.task,title:l.title,verb:l.verb,summary:l.summary,agent:a.agent,before:l.ask?null:a.before,after:l.ask?null:a.after},n:x.order()};
    return {verdict_id:verdict,ref,verdict:r.verdict,state:flag?'done':'pending'};
   });
  },
  move_messages(r){
   const bad=(field:string,reason:string)=>fail('invalid_request',{field,reason});
   if(!shape(r,'action,ids,to','expected,session,agent,request_id')||!common(r))bad('action','move_messages takes ids and to, and may take expected, session, agent and request_id.');
   if(!Array.isArray(r.ids)||!r.ids.length||r.ids.length>REVIEW_LIMITS.cluster_items||!r.ids.every(id)||new Set(r.ids).size!==r.ids.length)bad('ids',`ids is a list of 1 to ${REVIEW_LIMITS.cluster_items} message ids, each once.`);
   if(!id(r.to))bad('to','to is the id of the task to move them to.');
   if(r.expected!==undefined&&!(typeof r.expected==='string'&&/^[a-f0-9]{64}$/.test(r.expected)))bad('expected','expected is the fingerprint of the snapshot you read.');
   return keyed(r,()=>{
    try{
     const agent=persona(r),s=snapshot();
     const shown=new Map([...s.messages,...s.replies].map(m=>[m.id as string,m])),missing=(r.ids as string[]).filter(i=>!shown.has(i));
     if(missing.length)fail('not_found',{ids:missing,reason:'These ids are not messages in your snapshot.'});
     const ids=wholeConversations(w(),r.ids,s.replies as {id:string;taskId:string;replyTo:string|null;createdAt:number}[]),on=(i:string)=>(w().messages??[]).find(m=>m.id===i)?.taskId??shown.get(i)?.taskId as string,from=on(r.ids[0]);
     if(ids.some(i=>on(i)!==from))bad('ids','Move the messages of one task at a time.');
     const refused=unmovable(w(),ids);if(refused)bad('ids',refused);
     if(r.to===from)bad('to','The messages are on that task already.');
     inScope(s,r.to);
     if(!open(s.tasks.find(t=>t.id===r.to)!))bad('to','That task is not open: it is done, dropped or archived.');
     const grant=authorised(w(),agent,'move',from,c.root,now(),r.to);
     if(!grant)fail('not_authorised',{kind:'move',task:from,reason:'No permission lets you move these messages there: their task and the new one must both be inside one move grant. Ask the owner, who can move them with Move to another task on the message.'});
     return {task:from,to:r.to,ids,action_id:act('move_messages',from,agent,grant!,{ids,to:r.to})};
    }catch(e){if(e instanceof ExchangeError)throw e;return fail('invalid_request',{reason:`Task&I could not take this move: ${e instanceof Error?e.message:String(e)}`});}
   });
  },
 };
 return {calls,observe,spent,strategy:()=>{const row=j.policy.policy;return row?{...defaultStrategy(),...row.policy}:null;}};
}

const RECEIPT_KINDS:readonly string[]=['not_denied','no_reply','answered'];
export const WRITE_CALLS=['connect_agent','reply','ask','release','comment','record_usage','record_time','take_timer','complete','create_task','update_task','assign','move','move_messages','cluster','fill_template','review','reopen','abandon','close_branch','archive','restore','withdraw','thread_done','not_denied','no_reply','status','answered','delete_task','delegate','add_place','rename_place','remove_place'];
export const timerTakes=(j:Journal,gid:string):TimerTake[]=>rows(j.requests).filter(r=>r.action==='take_timer').map(r=>({id:r.request_id,gid,task:r.response.task,since:r.response.since,at:r.at}));
const REFUSALS:Record<string,string>={
 invalid_request:'Task&I refused it when it applied it: the task, or the new task\'s parent, may no longer be open, or a decimal priority was sent where the owner does not number priorities.',
 wrong_scope:'The task is deleted or outside this connection\'s scope.',
 wrong_thread:'The message you answered is deleted or not on that task.',
 not_assigned:'The task is not assigned to you now: it may have been given back or to another agent.',
 not_authorised:'No permission lets you do that alone: ask the owner.',
 not_found:'Something the request names is no longer there.',
 stale_context:'The owner changed something you can see since your snapshot: read it again.',
 receipt_collision:'That id was already used for a different request: send a new one.',
 unknown_ask:'That question is not one of yours.',
 image_unavailable:'That image is not available.',
 lease_held:'Another session is working on that task.',
 open_children:'The task still has open steps.',
 time_off:'The owner keeps no time on this task.',
 timer_pressed:'The owner started this timer himself.',
};
const REFUSAL_ROWS=100;
export function recordRefusal(x:Context,call:string,request:Row|null,request_id:string,error:ExchangeError):void{
 const j=x.journal,at=x.now(),named=error.detail?.reason,field=error.detail?.field;
 const limit=error.detail?.limit,reason=typeof named==='string'&&named.trim()&&wellFormed(named)?[...named].slice(0,LIMITS.reason).join(''):typeof limit==='string'?`A limit is reached (${limit}): wait for the owner to deal with some before sending more.`:REFUSALS[error.code]??`Task&I refused it (${error.code}).`;
 const own=call==='reply'&&typeof request?.id==='string'?request.id:request_id;
 const task=typeof request?.task==='string'?request.task:typeof request?.taskId==='string'?request.taskId:null;
 j.refusals[own]={id:own,request_id,kind:call,task,code:error.code,reason:typeof field==='string'?`${field}: ${reason}`:reason,at,n:x.order()};
 for(const r of rows(j.refusals))if(r.at<=at-REFUSED_MS)delete j.refusals[r.id];
 for(const r of rows(j.refusals).slice(0,-REFUSAL_ROWS))delete j.refusals[r.id];
}

export function applyAgentCall(x:Context,c:Grant,request:unknown):Row{
 if(!record(request)||typeof request.action!=='string'||!WRITE_CALLS.includes(request.action))fail('invalid_request');
 if(keepsTime(c)&&!((request as Row).action==='record_time'&&(request as Row).source==='time&i'||(request as Row).action==='take_timer'))fail('not_authorised',{reason:'Time&I may only record time, with source "time&i", and take the timer. It cannot reply, ask, or change a task.'});
 return exchange(x,c).calls[(request as Row).action](request as Row);
}

export function timeProjection(x:Context,c:Grant):Row{
 const w=x.workspace;if(c.root!==null&&!w.tasks.some(t=>t.id===c.root))fail('scope_missing');
 const offs=everyTimeOff(w),tasks=browserAgentView({...w,messages:[]},c.root).tasks.map(({id,title,parent,state})=>{const off=offs.get(id);return{id,title,parent,state,...(off?{time:'off',time_off_since:off.since}:{})};}),running=runningElsewhere(w,c.id,new Set(tasks.filter(t=>t.time===undefined).map(t=>t.id)));
 return {protocol:'taskandeye-time-list-v1',connection:c.id,workspace:c.workspace,root:c.root,personas:[...c.personas],fingerprint:hash(JSON.stringify(tasks)),tasks,...(running?{running}:{}),messages:[],replies:[],images:[],exchange:{asks:[],completions:[],created:[],spent:{},policy:null,personal:null}};
}

export function exchangeState(x:Context,c:Grant){
 const e=exchange(x,c),j=x.journal,rules=e.strategy(),p=x.workspace.personal;
 return {contract:CONTRACT,asks:rows(j.asks).sort((a,b)=>a.created_at-b.created_at||a.n-b.n).map(row=>({...askView(row,c.account),deferred_at:row.deferred_at})),
  completions:rows(j.completions).filter(r=>r.resolved_at===null).map(r=>({id:r.id,task:r.task,summary:r.summary,agent:r.agent,at:r.at})),
  created:rows(j.tasks).filter(r=>r.resolved_at===null).sort((a,b)=>a.created_at-b.created_at||a.n-b.n).map(createdView),
  spent:Object.fromEntries([...new Set(rows(j.usage).map(u=>u.task))].map(task=>[task,e.spent(task)])),
  policy:rules&&{defaultOnSilence:rules.defaultOnSilence,budget:rules.budget,priorityRanking:rules.priorityRanking},
  personal:p?{humanId:p.humanId,fixtureId:p.fixtureId??null,importedAgentId:p.importedAgentId??null}:null};
}

const RELEASED='released-v3.1';
function releasedBefore(x:Context,c:Grant):void{
 const j=x.journal,scope=new Set(browserAgentView(x.workspace,c.root).tasks.map(t=>t.id)),now=x.now();
 for(const agent of Object.keys(PERSONAS)){
  const prefix=`Released by ${PERSONAS[agent]}: `,later=(task:string,at:number)=>rows(j.replies).some(r=>r.receipt.taskId===task&&r.receipt.model===agent&&r.receipt.createdAt>at)
   ||[...rows(j.asks).map((r):Row=>({...r,at:r.created_at})),...rows(j.completions),...rows(j.updates),...rows(j.time)].some(r=>r.task===task&&r.agent===agent&&r.at>at)
   ||rows(j.actions).some(a=>a.task===task&&a.agent===agent);
  const released=new Map<string,{at:number;reason:string}>();
  for(const {receipt:m} of rows(j.replies))if(m.model===agent&&m.replyTo===null&&m.text.startsWith(prefix))released.set(m.taskId,{at:m.createdAt,reason:m.text.slice(prefix.length)});
  const items=x.workspace.tasks.filter(t=>scope.has(t.id)&&open(t)&&(t.tags??[]).includes('agent:'+agent)&&released.has(t.id)&&!later(t.id,released.get(t.id)!.at))
   .map(t=>({task:t.id,fields:null,reason:released.get(t.id)!.reason.slice(0,REVIEW_LIMITS.cluster_reason),before:actionValues(x.workspace,t,'return',null),state:'pending'}));
  if(!items.length)continue;
  const id=`${RELEASED}:${c.id}:${agent}`,n=items.length;
  j.clusters[id]={id,kind:'return',question:`${PERSONAS[agent]} released ${n===1?'this task':`these ${n} tasks`} before this change and still holds ${n===1?'it':'them'}.`,items,agent,by:'owner',at:now,resolved_at:null,decision:null,n:x.order()};
 }
 j.migrations[RELEASED]={name:RELEASED,at:now,n:x.order()};
}

export function ownerCall(x:Context,c:Grant,input:Row):Row{
 const e=exchange(x,c),j=x.journal,now=x.now;
 const ask=(askId:unknown)=>typeof askId==='string'?j.asks[askId]:undefined;
 const ids=(r:Row)=>shape(r,'action,update_ids','reasons')&&Array.isArray(r.update_ids)&&!!r.update_ids.length&&r.update_ids.length<=500&&r.update_ids.every(id);
 const reviewed=(table:string,key:string)=>Object.hasOwn(j.reviews,table+':'+key);
 switch(input?.action){
  case 'exchange':{
   e.observe();const rules=e.strategy();
   if(!j.migrations[RELEASED])releasedBefore(x,c);
   return {contract:CONTRACT,asks:rows(j.asks).sort((a,b)=>a.created_at-b.created_at||a.n-b.n).map(row=>({...askView(row,c.account),deferred_at:row.deferred_at})),
    time:rows(j.time).map(r=>({id:r.id,task:r.task,start:r.start,end:r.end,agent:r.agent,...(r.source?{source:r.source}:{}),...(r.slice?{slice:r.slice}:{})})),
    completions:rows(j.completions).filter(r=>r.resolved_at===null).map(r=>({id:r.id,task:r.task,summary:r.summary,agent:r.agent,at:r.at})),
    created:rows(j.tasks).filter(r=>r.resolved_at===null).sort((a,b)=>a.created_at-b.created_at||a.n-b.n).map(createdView),
    updates:rows(j.updates).filter(u=>u.applied_at===null&&u.dropped_at===null&&j.tasks[u.task]?.decision!=='remove').sort((a,b)=>a.at-b.at||a.n-b.n).map(u=>({id:u.id,task:u.task,...u.fields,agent:u.agent,at:u.at})),
    actions:actionsView(j),
    added:rows(j.tasks).filter(r=>r.decision!=='remove'&&!reviewed('tasks',r.id)).map(r=>({task_id:r.id,title:r.title,assign:r.assign,agent:r.agent,created_at:r.created_at})),
    changed:rows(j.updates).filter(u=>u.applied_at!==null&&!reviewed('updates',u.id)).map(u=>({id:u.id,task:u.task,fields:u.fields,agent:u.agent,at:u.at,...(u.self===true?{self:true}:{})})),
    clusters:clustersView(j),
    verdicts:rows(j.verdicts).filter(v=>v.reversed_at===null).map(v=>({id:v.id,ref:v.ref,holder:v.holder,reviewer:c.id,verdict:v.verdict,reason:v.reason,agent:v.agent,at:v.at,done_at:v.done_at,outcome:v.outcome,...(v.note?{note:v.note}:{}),target:v.target})),
    fills:rows(j.fills).filter(r=>r.resolved_at===null).map(r=>({id:r.id,template:r.template,answers:r.answers,title:r.title,agent:r.agent,at:r.at})),
    policy:rules&&{defaultOnSilence:rules.defaultOnSilence,budget:rules.budget,priorityRanking:rules.priorityRanking},
    spent:Object.fromEntries([...new Set(rows(j.usage).map(u=>u.task))].map(task=>[task,e.spent(task)])),
    statuses:rows(j.statuses).map(({task,agent,message,state,eta,note,at})=>({task,agent,message,state,at,...(eta!==null?{eta}:{}),...(note!==null?{note}:{})}))};
  }
  case 'completion-resolve':{
   if(!shape(input,'action,completion_id,decision')||!id(input.completion_id)||!['confirm','reopen'].includes(input.decision))fail('invalid_request');
   const row=j.completions[input.completion_id];if(!row)return fail('invalid_request');
   if(row.resolved_at===null)j.completions[row.id]={...row,resolved_at:now(),decision:input.decision};
   return {completion_id:row.id,decision:row.resolved_at===null?input.decision:row.decision};
  }
  case 'created-resolve':{
   if(!shape(input,'action,task_id,decision')||!id(input.task_id)||!['keep','remove'].includes(input.decision))fail('invalid_request');
   const row=j.tasks[input.task_id];if(!row)return fail('invalid_request');
   if(row.resolved_at===null)j.tasks[row.id]={...row,resolved_at:now(),decision:input.decision};
   return {task_id:row.id,decision:row.resolved_at===null?input.decision:row.decision};
  }
  case 'updates-applied':case 'updates-dropped':{
   if(!ids(input))fail('invalid_request');
   const field=input.action==='updates-applied'?'applied_at':'dropped_at',reasons=record(input.reasons)?input.reasons:{};
   for(const update of input.update_ids){const u=j.updates[update];if(u&&u.applied_at===null&&u.dropped_at===null)j.updates[update]={...u,[field]:now(),...(field==='dropped_at'&&text(reasons[update],LIMITS.reason)?{reason:reasons[update]}:{})};}
   return input.action==='updates-applied'?{applied:input.update_ids.length}:{dropped:input.update_ids.length};
  }
  case 'actions-applied':{
   if(!shape(input,'action,items')||!Array.isArray(input.items)||!input.items.length||input.items.length>500||!input.items.every((i:unknown)=>shape(i,'id,before,after')&&id((i as Row).id)&&record((i as Row).before)&&record((i as Row).after)))fail('invalid_request');
   for(const i of input.items){const a=j.actions[i.id];if(a&&a.applied_at===null&&a.dropped_at===null)j.actions[a.id]={...a,before:i.before,after:i.after,applied_at:now()};}
   return {applied:input.items.length};
  }
  case 'actions-redone':{
   if(!shape(input,'action,ids')||!Array.isArray(input.ids)||!input.ids.length||input.ids.length>500||!input.ids.every(id))fail('invalid_request');
   for(const k of input.ids){const a=j.actions[k];if(a&&a.undone_at!==null)j.actions[k]={...a,undone_at:null};}
   return {redone:input.ids.length};
  }
  case 'cluster-reopen':{
   if(!shape(input,'action,cluster_id,tasks')||!id(input.cluster_id)||!Array.isArray(input.tasks)||!input.tasks.length||input.tasks.length>REVIEW_LIMITS.cluster_items||!input.tasks.every(id))fail('invalid_request');
   const row=j.clusters[input.cluster_id];if(!row)return fail('invalid_request');
   if(row.resolved_at!==null&&row.decision==='apply')j.clusters[row.id]={...row,resolved_at:null,decision:null,items:row.items.map((i:Row)=>input.tasks.includes(i.task)?{...i,state:'pending'}:i)};
   return {cluster_id:row.id};
  }
  case 'verdict-done':{
   if(!shape(input,'action,verdict_id,outcome','note')||!id(input.verdict_id)||!['done','refused'].includes(input.outcome)||input.note!==undefined&&!text(input.note,LIMITS.reason))fail('invalid_request');
   const v=j.verdicts[input.verdict_id];if(!v)return fail('invalid_request');
   if(v.done_at===null)j.verdicts[v.id]={...v,done_at:now(),outcome:input.outcome,...(input.note!==undefined?{note:input.note}:{})};
   return {verdict_id:v.id,outcome:j.verdicts[v.id].outcome};
  }
  case 'verdict-reverse':{
   if(!shape(input,'action,verdict_id')||!id(input.verdict_id))fail('invalid_request');
   const v=j.verdicts[input.verdict_id];if(!v)return fail('invalid_request');
   if(v.reversed_at===null)j.verdicts[v.id]={...v,reversed_at:now()};
   return {verdict_id:v.id,reversed_at:j.verdicts[v.id].reversed_at};
  }
  case 'actions-dropped':case 'actions-undone':{
   const drop=input.action==='actions-dropped';
   if(!shape(input,'action,ids',drop?'reasons':'')||!Array.isArray(input.ids)||!input.ids.length||input.ids.length>500||!input.ids.every(id))fail('invalid_request');
   const reasons=record(input.reasons)?input.reasons:{};
   for(const k of input.ids){const a=j.actions[k],reason=reasons[k];if(a&&(drop?a.applied_at===null&&a.dropped_at===null:a.applied_at!==null&&a.undone_at===null))j.actions[k]={...a,[drop?'dropped_at':'undone_at']:now(),...(drop?{reason:text(reason,LIMITS.reason)?reason:UNAPPLIED}:{})};}
   return drop?{dropped:input.ids.length}:{undone:input.ids.length};
  }
  case 'cluster-resolve':{
   if(!shape(input,'action,cluster_id,decision','tasks,verdict,reviewer')||!id(input.cluster_id)||!['apply','decline'].includes(input.decision)||input.tasks!==undefined&&!(Array.isArray(input.tasks)&&input.tasks.length&&input.tasks.length<=REVIEW_LIMITS.cluster_items&&input.tasks.every(id))
    ||(input.verdict===undefined)!==(input.reviewer===undefined)||input.verdict!==undefined&&!(uuid(input.verdict)&&uuid(input.reviewer)&&input.decision==='apply'))fail('invalid_request');
   const by=input.verdict===undefined?{by:'owner'}:{by:'reviewer',verdict:input.verdict,reviewer:input.reviewer};
   const row=j.clusters[input.cluster_id];if(!row)return fail('invalid_request');
   const applied=()=>j.clusters[row.id].items.filter((i:Row)=>i.state==='applied').length;
   if(row.resolved_at!==null)return {cluster_id:row.id,decision:row.decision,applied:applied()};
   const scope=new Set(browserAgentView(x.workspace,c.root).tasks.map(t=>t.id)),chosen=new Set<string>(input.decision==='apply'?input.tasks??row.items.map((i:Row)=>i.task):[]);
   const items=row.items.map((i:Row)=>{
    const t=x.workspace.tasks.find(t=>t.id===i.task);
    if(!chosen.has(i.task)||!t||!scope.has(t.id)||canonical(actionValues(x.workspace,t,row.kind,i.fields))!==canonical(i.before))return {...i,state:'skipped'};
    const action=crypto.randomUUID();
    j.actions[action]={id:action,kind:row.kind,task:i.task,fields:i.fields,before:null,after:null,agent:row.agent,...by,authority:'cluster',cluster:row.id,at:now(),applied_at:null,dropped_at:null,undone_at:null,n:x.order()};
    return {...i,state:'applied'};
   });
   j.clusters[row.id]={...row,items,resolved_at:now(),decision:input.decision};
   return {cluster_id:row.id,decision:input.decision,applied:applied()};
  }
  case 'fill-resolve':{
   if(!shape(input,'action,fill_id,decision','task')||!id(input.fill_id)||!['created','dismissed'].includes(input.decision)||(input.decision==='created')!==(input.task!==undefined)||input.task!==undefined&&!id(input.task))fail('invalid_request');
   const row=j.fills[input.fill_id];if(!row)return fail('invalid_request');
   if(row.resolved_at===null)j.fills[row.id]={...row,resolved_at:now(),decision:input.decision,task:input.task??null};
   return {fill_id:row.id,decision:j.fills[row.id].decision};
  }
  case 'review':{
   if(!shape(input,'action,refs,reviewed')||typeof input.reviewed!=='boolean'||!Array.isArray(input.refs)||!input.refs.length||input.refs.length>500||!input.refs.every((r:unknown)=>typeof r==='string'&&/^(actions|tasks|updates):/.test(r)&&id(r.slice(r.indexOf(':')+1))))fail('invalid_request');
   for(const ref of input.refs as string[]){
    const table=ref.slice(0,ref.indexOf(':')) as 'actions'|'tasks'|'updates';
    if(!Object.hasOwn(j[table],ref.slice(table.length+1)))continue;
    if(!input.reviewed)delete j.reviews[ref];else if(!j.reviews[ref])j.reviews[ref]={ref,at:now(),by:c.account};
   }
   return {reviewed:input.refs.length};
  }
  case 'ask-seen':{
   if(!shape(input,'action,ask_id')||!id(input.ask_id))fail('invalid_request');
   const row=ask(input.ask_id);if(!row)return fail('unknown_ask');
   if(row.seen_at===null)j.asks[row.id]={...row,seen_at:now()};
   return {ask_id:row.id,seen_at:j.asks[row.id].seen_at};
  }
  case 'ask-defer':{
   if(!shape(input,'action,ask_id')||!id(input.ask_id))fail('invalid_request');
   const row=ask(input.ask_id);if(!row)return fail('unknown_ask');
   if(row.answered_at!==null)fail('ask_answered');
   const after=j.asks[row.id]={...row,deferred_at:row.deferred_at??now(),seen_at:row.seen_at??now()};
   return {ask_id:row.id,seen_at:after.seen_at,deferred_at:after.deferred_at};
  }
  case 'ask-answer':{
   if(!shape(input,'action,ask_id,answer')||!id(input.ask_id)||!text(input.answer,8000))fail('invalid_request');
   const row=ask(input.ask_id);if(!row)return fail('unknown_ask');
   if(row.answered_at!==null)fail('ask_answered');
   const seq=Math.max(0,...rows(j.asks).map(a=>a.answer_seq??0))+1;
   const after=j.asks[row.id]={...row,answer:input.answer,answered_by:c.account,answered_at:now(),seen_at:row.seen_at??now(),answer_seq:seq};
   return askView(after,c.account);
  }
  case 'reply':{
   if(!shape(input,'action,id,taskId,replyTo,text','to,live,needsReply'))fail('invalid_request');
   return append(x,c,{...input,expected:agentSnapshot(x,c).fingerprint,model:null},'owner');
  }
  case 'thread-done':{
   if(!shape(input,'action,root,task,done')||!id(input.root)||!id(input.task)||typeof input.done!=='boolean')fail('invalid_request');
   const root=j.replies[input.root]?.receipt;
   if(!root||postHome(x.workspace,rows(j.replies).map(r=>r.receipt))(root)!==input.task||root.replyTo!==null)fail('wrong_thread');
   if(!agentSnapshot(x,c).tasks.some(t=>t.id===input.task))fail('wrong_scope');
   const prior=j.threads[input.root];
   if(input.done||prior?.done_at!=null)j.threads[input.root]={root:input.root,task:input.task,done_at:input.done?now():null,by:c.account,n:prior?.n??x.order()};
   return {root:input.root,done_at:j.threads[input.root]?.done_at??null};
  }
  case 'connect-sealing':{
   if(!shape(input,'action,connect_id,gid')||!id(input.connect_id)||!uuid(input.gid))fail('invalid_request');
   const row=j.connects[input.connect_id];
   if(!row||row.gid!==null&&row.gid!==input.gid)fail('invalid_request');
   if(row.gid===null)j.connects[row.id]={...row,gid:input.gid,sealed_at:now()};
   return {connect_id:row.id,gid:input.gid};
  }
  case 'connect-limits':{
   if(!shape(input,'action,by,by_name,agent,kinds,task')||!uuid(input.by)||!text(input.by_name,200)||!Object.hasOwn(PERSONAS,input.agent)||!Array.isArray(input.kinds)||!input.kinds.every((k:unknown)=>GRANT_KINDS.includes(k as AuthorityKind))||!id(input.task))fail('invalid_request');
   j.limits.connection??={by:input.by,by_name:input.by_name,agent:input.agent,kinds:input.kinds,task:input.task,at:now(),n:x.order()};
   return {limits:j.limits.connection};
  }
  case 'strategy-policy':{
   if(!shape(input,'action,defaultOnSilence,budget','priorityRanking'))fail('invalid_request');
   let rules;try{rules=validateStrategy({...defaultStrategy(),defaultOnSilence:input.defaultOnSilence,budget:input.budget,priorityRanking:input.priorityRanking});}catch{fail('invalid_request');}
   const policy={defaultOnSilence:rules!.defaultOnSilence,budget:rules!.budget,...(input.priorityRanking!==undefined?{priorityRanking:rules!.priorityRanking}:{})};
   j.policy.policy={policy,at:now(),n:j.policy.policy?.n??x.order()};
   return {policy};
  }
 }
 return fail('invalid_request');
}
