import{SELF}from'../participants';
import {agentCompletion,droppedReason,agentOf,personaName,taskAssignee,taskAuthor,askLaterUntil,materialiseAsk,materialiseAgentTime,materialiseCreated,applyTaskUpdate,removeCreated,applyAction,undoAction,applyLifecycleAction,deletedBranches,undoLifecycleAction,lifecycleUndoable,LIFECYCLE_KINDS,PLACE_KINDS,type ActionValues,type AgentActionRecord,type AgentAddedRecord,type AgentChangeRecord,type AgentClusterRecord,type AgentFillRecord,type AskRecord,type AgentTimeRecord,type AgentCompletionRecord,type AgentLeaseRecord,type CreatedTaskRecord,type TaskUpdateRecord} from '../agent-exchange';
import type {AuthorityGrant,ReviewerGrant} from '../agent-authority';
import {retryWait,verdictStep,type ReviewVerdict} from '../agent-review';
import {openStepsRefusal} from '../blockers';
import {completionPreview,applyCompletion} from '../completion';
import {submitBesideDraft} from '../conversation';
import {checkAgentReply} from '../message-length';
import {declareFeatures,validate,type Task,type Workspace} from '../model';
import {copyRecord} from '../copy-record';
import {whenQuiet} from '../pace';
import type {Local} from '../storage';
import {escapeHtml as esc} from '../plain-links';
import {strategyFor,type Strategy} from '../strategy';
import {FormatError} from '../e2ee';
import {listen,message} from './dom';
import {backgroundRender,commit,core,isReplaced,local,render,ringRender,workspaceView} from './state';
import {REPLY_GRACE_MS,agentAnswered,leaseLive,leaseStates,tokensSpent,trackSpans,workingState,type Lapsed,type SeenMessage,type Spent,type WorkSpan,type Working} from '../agent-working';
import {agentName as connectionAgentName,agentShown,contactFor,etaAfter,modelFor,ownerShown,personaShown,type Shown} from './agent-connections';
import{focusField,revealContent}from'./scroll-keeper';
import{oneTabAtATime}from'./one-tab';
import{applyTakes,coveredByTake,type TimerTake}from'../timer-elsewhere';
import {taskPeople,type People} from '../outline-filters';
import {STATUS_AFTER_DEFAULT,STATUS_ASKS_MAX,etaText,nextStatusAsk,statusAskOf,statusUnheard,type StatusAnswer,type StatusState} from '../status-asks';

let exchange:{scope:string;workspace:string;asks:AskRecord[];time:AgentTimeRecord[];completions:AgentCompletionRecord[];created:CreatedTaskRecord[];leases:AgentLeaseRecord[];lapsed?:Lapsed|undefined;actions:AgentActionRecord[];added:AgentAddedRecord[];changed:AgentChangeRecord[];clusters:AgentClusterRecord[];fills:AgentFillRecord[];verdicts:ReviewVerdict[];spent:Spent[];queued?:{task:string;agent:string}[];statuses?:StatusRecord[]}|null=null;
type StatusRecord={task:string;agent:string;message:string;state:StatusState;at:number;eta?:number;note?:string;gid?:string};
export const agentJournal=()=>exchange&&exchange.workspace===local.workspace.id?exchange:null;
export const awaitingOk=():ReadonlySet<string>=>new Set(agentJournal()?.completions.map(c=>c.task)??[]);
const seenRequested=new Set<string>();
const removed=new Set<string>();
// Journal records this page could not apply (an ask, agent time); each is tried once per page and reported once.
const failed=new Set<string>();
export function unkeptOwnerTasks():ReadonlySet<string>{
 return new Set(exchange&&exchange.workspace===local.workspace.id?exchange.created.filter(x=>x.assign==='owner').map(x=>x.task_id):[]);
}
type Policy=Pick<Strategy,'defaultOnSilence'|'budget'>&Partial<Pick<Strategy,'priorityRanking'>>;
const policyText=(p:Policy):string=>JSON.stringify({defaultOnSilence:{p1:p.defaultOnSilence.p1,p2:p.defaultOnSilence.p2,p3:p.defaultOnSilence.p3,none:p.defaultOnSilence.none},budget:{projectCap:p.budget.projectCap,p2:p.budget.p2,p3:p.budget.p3,none:p.budget.none},priorityRanking:p.priorityRanking});
// A policy that cannot be sealed (a budget that is not a whole number) can never be sent, so it is not tried again until it
// changes: each attempt reads the grant's exchange first, and one ran on every round. Any other failure is tried again.
let policySeen:string|null=null,policyDirty=false,policyRefused:string|null=null;
function postPolicy(scope:string,stored:Policy|null):void{
 const s=strategyFor(local.workspace),mine=policyText(s);
 if(policySeen!==null&&policySeen!==mine)policyDirty=true;
 policySeen=mine;
 if(stored!==null&&(!policyDirty||policyText(stored)===mine)){policyDirty=false;return;}
 if(policyRefused===mine)return;
 void ownerPost(scope,{action:'strategy-policy',defaultOnSilence:s.defaultOnSilence,budget:s.budget,priorityRanking:s.priorityRanking}).then(()=>{policyDirty=false;policyRefused=null;},(e:unknown)=>{policyDirty=true;if(e instanceof FormatError)policyRefused=mine;});
}
let caughtUp:(since?:number)=>boolean=()=>true;
export const setCaughtUp=(read:typeof caughtUp):void=>{caughtUp=read;};
type AgentMade={list:()=>{gid:string;line:string}[];disconnect:(gid:string,at:HTMLElement)=>Promise<void>};
let agentMade:AgentMade|null=null;
export const setAgentMadeConnections=(made:AgentMade):void=>{agentMade=made;};
export const agentMadeConnections=():AgentMade|null=>agentMade;
let ownerCall:((input:any)=>Promise<any>)|null=null;
export const setOwnerCall=(call:typeof ownerCall):void=>{ownerCall=call;};
export async function ownerPost(scope:string,input:unknown):Promise<any>{
 if(ownerCall)return ownerCall(input);
 // The beta builds carry no private agent connection (tests/beta-profile.test.mjs).
 throw Error('No agent is connected here.');
 
}
export function pullAgentExchange(scope:string,w:string,live:()=>boolean=()=>true):Promise<boolean>{return isReplaced()?Promise.resolve(false):oneTabAtATime('taskandeye-agent-round',()=>pullOnce(scope,w,live),false);}
async function pullOnce(scope:string,w:string,live:()=>boolean):Promise<boolean>{
 const result=await ownerPost(scope,{action:'exchange'});
 if(!live()||local.workspace.id!==w||local.syncScope!==scope)return false;
 // A live lease renewed or tokens recorded redraw nothing: an open working card would close. Its tokens change in place.
 const held=(x:typeof exchange)=>leaseStates(x?.leases??[],Date.now()),spent=JSON.stringify(exchange?.spent??[]),before=JSON.stringify([exchange?.completions??[],exchange?.created??[],held(exchange),exchange?.actions??[],exchange?.added??[],exchange?.changed??[],exchange?.clusters??[],exchange?.fills??[],exchange?.verdicts??[],exchange?.statuses??[]]);
 exchange={scope,workspace:w,asks:result.asks??[],time:result.time??[],completions:result.completions??[],created:result.created??[],leases:result.leases??[],lapsed:result.lapsed,actions:result.actions??[],added:result.added??[],changed:result.changed??[],clusters:result.clusters??[],fills:result.fills??[],verdicts:result.verdicts??[],spent:result.spent??[],queued:result.queued??[],statuses:result.statuses??[]};
 trackWorking(scope,w);if(JSON.stringify(exchange.spent)!==spent)showTokens();
 const updates:TaskUpdateRecord[]=result.updates??[],applied:string[]=[],dropped:string[]=[],refused:CreatedTaskRecord[]=[],problems:string[]=[];
 const due=exchange.actions.filter(a=>a.applied_at===null),done:(ActionValues&{id:string})[]=[],unapplied:string[]=[],given:string[]=[],reasons:Record<string,string>={};
 postPolicy(scope,result.policy??null);
 const pending=exchange.asks.filter(a=>a.placed==='subtask'&&a.subtask_id!==null&&!failed.has('ask:'+a.ask_id)&&(a.answered_at===null?!local.workspace.tasks.some(t=>t.id===a.subtask_id):local.workspace.tasks.find(t=>t.id===a.subtask_id)?.state==='open'));
 const time=exchange.time.filter(x=>!failed.has('time:'+x.id)&&!local.workspace.entries.some(e=>e.id===x.id));
 // Time&I took the timer for its Mac, maybe hours ago and maybe before this device heard of the timer.
 const takes:TimerTake[]=failed.has('takes')?[]:result.takes??[],taken=coveredByTake(local.workspace,takes)!==null;
 const added=exchange.created.filter(x=>!x.added&&!removed.has(x.task_id)&&!local.workspace.tasks.some(t=>t.id===x.task_id));
 const unsourced=exchange.created.filter(x=>!failed.has('origin:'+x.task_id)&&local.workspace.tasks.some(t=>t.id===x.task_id&&t.originSource===undefined));
 const settled=exchange.created.filter(x=>x.added&&local.workspace.tasks.some(t=>t.id===x.task_id));
 const decided=exchange.verdicts.filter(carryDue);
 if(!pending.length&&!time.length&&!taken&&!added.length&&!updates.length&&!unsourced.length&&!settled.length&&!due.length&&!decided.length){if(JSON.stringify([exchange.completions,exchange.created,held(exchange),exchange.actions,exchange.added,exchange.changed,exchange.clusters,exchange.fills,exchange.verdicts,exchange.statuses])!==before)backgroundRender();return false;}
 const view=workspaceView;let waiting=false;
 const failing=new Set<string>();
 await whenQuiet();
 // All of them are made and the whole checked once; where any is refused they are made again one by one, each checked, to leave out only that.
 const make=(current:Local,together:boolean):Local|null|'one by one'=>{let refusal=false;
  // A save refused because another tab saved first runs this again on that tab's record (state.ts commit): nothing an
  // earlier try found is kept.
  for(const list of [applied,dropped,refused,problems,done,unapplied,given])list.length=0;
  for(const id in reasons)delete reasons[id];
  failing.clear();waiting=false;
  if(!live()||current.workspace.id!==w)return null;let changed=false;
  // A device with no sync account is the only copy; one with an account but not yet bound (its first sync failed) is not.
  const latest=(since?:number):boolean=>current.syncScope===undefined&&!current.syncBound||current.syncBound&&!current.dirty&&!current.outgoing&&caughtUp(since);
  const apply=(run:(ws:Workspace)=>boolean,refuse:(why:string)=>void):boolean=>{
   const trial=copyRecord(current.workspace);
   try{if(!run(trial))return false;declareFeatures(trial);current.workspace=together?trial:validate(trial);changed=true;return true;}
   catch(e){if(together){refusal=true;return false;}refuse(e instanceof Error?e.message:String(e));return false;}
  };
  const says=(who:{agent:string},what:string,why:string)=>problems.push(`${agentName(who)}’s ${what} could not be applied, so it was left out. ${why}`);
  for(const a of pending){
   if(a.answered_at===null)apply(ws=>materialiseAsk(ws,a,result.policy?.priorityRanking??strategyFor(local.workspace).priorityRanking),why=>{failing.add('ask:'+a.ask_id);says(a,`question “${a.question}”`,why);});
   else try{const done=agentCompletion(core,current.workspace,a.subtask_id!,a.answered_at,'ask:'+a.ask_id);if(done){current.workspace=done;changed=true;}}catch{}
  }
  for(const x of time)apply(ws=>materialiseAgentTime(ws,x),why=>{failing.add('time:'+x.id);says(x,'time entry',why);});
  if(taken)apply(ws=>applyTakes(ws,core,takes),why=>{failing.add('takes');problems.push(`Time&I could not take the timer. ${why}`);});
  // In journal order, so a task added under another added task follows its parent.
  for(const x of added)if(!removed.has(x.task_id))apply(ws=>materialiseCreated(ws,x),why=>{refused.push(x);says(x,`new task “${x.title}”`,why);});
  for(const x of unsourced)apply(ws=>{const t=ws.tasks.find(t=>t.id===x.task_id);if(!t||t.originSource!==undefined)return false;t.originSource='agent:'+x.agent;return true;},why=>{failing.add('origin:'+x.task_id);says(x,`origin of “${x.title}”`,why);});
  for(const u of updates){
   const t=current.workspace.tasks.find(x=>x.id===u.task);
   if(!t){if(latest(u.at)){dropped.push(u.id);reasons[u.id]='The task was deleted before the change could be applied.';}else waiting=true;continue;}
   let refusedHere=false;
   apply(ws=>applyTaskUpdate(ws,u),why=>{refusedHere=true;const kept=droppedReason(why);if(kept)reasons[u.id]=kept;says(u,`change to “${t.title}”`,why);});
   (refusedHere?dropped:applied).push(u.id);
  }
  for(const a of due){
   let values:ActionValues|null=null;const said=problems.length;
   const t=current.workspace.tasks.find(x=>x.id===a.task);
   if(!t&&!latest(a.at)&&!PLACE_KINDS.includes(a.kind)){waiting=true;continue;}
   if(a.kind==='close')try{
    const closed=t&&(t.state==='open'||t.state==='blocked')&&!openStepsRefusal(core,current.workspace,t.id)?agentCompletion(core,current.workspace,t.id,a.at,'action:'+a.id):null;
    if(closed){closed.agentAuthority??={grants:[]};declareFeatures(closed);current.workspace=together?closed:validate(closed);changed=true;values={before:{state:t!.state},after:{state:'done'}};}
   }catch(e){says(a,`close of “${t?.title??a.task}”`,e instanceof Error?e.message:String(e));}
   else if(LIFECYCLE_KINDS.includes(a.kind))try{
    const made=applyLifecycleAction(core,current.workspace,a);
    if(made){made.workspace.agentAuthority??={grants:[]};declareFeatures(made.workspace);current.workspace=together?made.workspace:validate(made.workspace);changed=true;values=made.values;}
   }catch(e){const why=e instanceof Error?e.message:String(e),kept=droppedReason(why);if(kept)reasons[a.id]=kept;says(a,`${a.kind.replace('_',' ')} on “${t?.title??a.task}”`,why);}
   else{
    // Reported applied only once the save that holds it is: a change the workspace then refuses is dropped.
    let tried:ActionValues|null=null;
    if(apply(ws=>{tried=applyAction(ws,a);if(tried)ws.agentAuthority??={grants:[]};return !!tried;},why=>{const kept=droppedReason(why);if(kept)reasons[a.id]=kept;
     if(a.kind==='move_messages')problems.push(`${agentName(a)}’s move of messages to “${current.workspace.tasks.find(x=>x.id===a.fields?.to)?.title??'another task'}” was not made: ${why}`);
     else says(a,`${a.kind==='return'?'return':'change'} of “${t?.title??a.task}”`,why);}))values=tried;
   }
   if(values){done.push({id:a.id,...(values as ActionValues)});if(a.kind==='return')given.push(`${agentName(a)} gave “${t!.title}” back to you.`);}
   else if(latest(a.at))unapplied.push(a.id);
   // What it changes may be on its way here (a message just written, a task just reopened): left as one for a missing task is.
   else{waiting=true;problems.length=said;delete reasons[a.id];}
  }
  if(together&&refusal)return'one by one';
  if(together&&changed)try{current.workspace=validate(current.workspace);}catch{return'one by one';}
  return changed?{...current,dirty:true}:null;
 };
 await commit(current=>{const from=current.workspace,made=make(current,true);if(made!=='one by one')return made;current.workspace=from;return make(current,false) as Local|null;},true,{view,agents:true});
 for(const id of failing)failed.add(id);
 const failures:unknown[]=[];
 for(const input of [applied.length&&{action:'updates-applied',update_ids:applied},dropped.length&&{action:'updates-dropped',update_ids:dropped,...(dropped.some(id=>reasons[id])?{reasons:Object.fromEntries(dropped.flatMap(id=>reasons[id]?[[id,reasons[id]]]:[]))}:{})},done.length&&{action:'actions-applied',items:done},unapplied.length&&{action:'actions-dropped',ids:unapplied,...(unapplied.some(id=>reasons[id])?{reasons:Object.fromEntries(unapplied.flatMap(id=>reasons[id]?[[id,reasons[id]]]:[]))}:{})}])if(input)await ownerPost(scope,input).catch(e=>{failures.push(e);});
 if(failures.length)throw failures[0];
 if(!live())return false;
 const at=Date.now();
 if(exchange)exchange.actions=exchange.actions.flatMap(a=>{if(unapplied.includes(a.id))return [];const x=done.find(x=>x.id===a.id);return [x?{...a,before:x.before,after:x.after,applied_at:at}:a];});
 for(const x of refused){await ownerPost(scope,{action:'created-resolve',task_id:x.task_id,decision:'remove'});if(exchange)exchange.created=exchange.created.filter(y=>y.task_id!==x.task_id);}
 for(const x of settled){await ownerPost(scope,{action:'created-resolve',task_id:x.task_id,decision:'keep'});if(exchange)exchange.created=exchange.created.filter(y=>y.task_id!==x.task_id);}
 if(problems.length)message(problems.join(' '),{sticky:true});
 else if(given.length)message(given.join(' '));
 if(decided.length&&await carryOut(scope,decided)&&live())return pullOnce(scope,w,live);
 backgroundRender();
 return waiting;
}
const carried=new Set<string>(),effected=new Map<string,{outcome:'done'|'refused';note?:string;asked:boolean}>(),retry=new Map<string,{at:number;wait:number}>();
const carryDue=(v:ReviewVerdict)=>v.done_at===null&&!carried.has(v.id)&&(retry.get(v.id)?.at??0)<=Date.now();
async function carryOut(scope:string,due:readonly ReviewVerdict[]):Promise<boolean>{
 let asked=false;
 for(const v of due){
  carried.add(v.id);
  try{
   let done=effected.get(v.id);
   if(!done){
    const id=v.ref.slice(v.ref.indexOf(':')+1),a=exchange?.actions.find(x=>x.id===id),step=verdictStep(local.workspace,v,a),refuse=(note:string)=>({outcome:'refused' as const,note,asked:false});
    if('refuse' in step)done=refuse(step.refuse);
    else if(step.run==='apply'){const r=await ownerPost(scope,{action:'cluster-resolve',cluster_id:id,decision:'apply',verdict:v.id,reviewer:v.reviewer});done=r.decision==='apply'?{outcome:'done',asked:true}:refuse('You declined it already.');}
    else if(step.run==='approve'){await ownerPost(scope,{action:'review',refs:[v.ref],reviewed:true});a!.reviewed=true;done={outcome:'done',asked:false};}
    else done=(await undoAgentActions([a!])).undone?{outcome:'done',asked:false}:refuse('The task changed since, so it stays as it is.');
    effected.set(v.id,done);
   }
   await ownerPost(scope,{action:'verdict-done',verdict_id:v.id,outcome:done.outcome,...(done.note?{note:done.note}:{})});
   effected.delete(v.id);retry.delete(v.id);
   Object.assign(v,{done_at:Date.now(),outcome:done.outcome},done.note?{note:done.note}:{});
   if(done.asked)asked=true;
  }catch{
   carried.delete(v.id);
   const wait=retryWait(retry.get(v.id)?.wait);retry.set(v.id,{at:Date.now()+wait,wait});
  }
 }
 return asked;
}
export async function reverseVerdict(v:ReviewVerdict):Promise<string>{
 const j=exchange!,table=v.ref.slice(0,v.ref.indexOf(':')),id=v.ref.slice(table.length+1),done=v.outcome==='done';
 if(done&&v.verdict==='approve'&&table==='actions'){await ownerPost(j.scope,{action:'review',refs:[v.ref],reviewed:false});const a=j.actions.find(x=>x.id===id);if(a)a.reviewed=false;}
 else if(done&&v.verdict==='approve'){
  const made=j.actions.filter(a=>a.cluster===id),applied=made.filter(a=>a.applied_at!==null),unapplied=made.filter(a=>a.applied_at===null);
  const stuck=applied.filter(a=>!undoableHere(a));
  if(stuck.length)return `${stuck.map(a=>local.workspace.tasks.find(t=>t.id===a.task)?.title||'A removed task').join(', ')} changed since, so nothing was undone.`;
  const r=await undoAgentActions(applied);
  if(unapplied.length)await ownerPost(j.scope,{action:'actions-dropped',ids:unapplied.map(a=>a.id)});
  const back=[...applied.filter(a=>r.ids.includes(a.id)),...unapplied].map(a=>a.task);
  if(back.length)await ownerPost(j.scope,{action:'cluster-reopen',cluster_id:id,tasks:back});
  if(r.changed.length)return `${r.changed.join(', ')} changed since, so ${r.changed.length===1?'it stays':'they stay'} as ${r.changed.length===1?'it is':'they are'}; the rest wait in Review again.`;
 }
 else if(done&&v.verdict==='undo'&&!(await redoAgentAction(v)))return 'This task has changed since, so it stays as it is.';
 await ownerPost(j.scope,{action:'verdict-reverse',verdict_id:v.id});
 j.verdicts=j.verdicts.filter(x=>x.id!==v.id);
 return v.verdict==='flag'||!done?'Flag cleared.':v.verdict==='undo'?'Made again: it is back in Review.':'Back in Review.';
}
function undoableHere(a:AgentActionRecord):boolean{
 const t=local.workspace.tasks.find(x=>x.id===a.task);
 if(a.kind==='close')return !!t&&t.state===a.after?.state;
 if(LIFECYCLE_KINDS.includes(a.kind))return lifecycleUndoable(local.workspace,a);
 try{return undoAction(structuredClone(local.workspace),a);}catch{return false;}
}
async function redoAgentAction(v:ReviewVerdict):Promise<boolean>{
 const t=v.target,w=local.workspace.id,view=workspaceView;let redone=false;
 if(!t.before||!t.after)return false;
 await commit(current=>{
  redone=false;if(current.workspace.id!==w)return null;
  const task=current.workspace.tasks.find(x=>x.id===t.task);
  if(t.kind==='close'){
   if(!task||task.state!==t.before!.state||openStepsRefusal(core,current.workspace,task.id))return null;
   const closed=agentCompletion(core,current.workspace,task.id,Date.now(),'redo:'+v.id);if(!closed)return null;
   redone=true;return {...current,workspace:closed,dirty:true};
  }
  // A withdrawal or a done mark is not made again: the line names no message here.
  if(LIFECYCLE_KINDS.includes(t.kind)){
   const made=t.kind==='withdraw'||t.kind==='thread_done'||t.kind==='not_denied'||t.kind==='no_reply'||t.kind==='answered'?null:applyLifecycleAction(core,current.workspace,{id:'redo:'+v.id,kind:t.kind,task:t.task,agent:t.agent,fields:t.kind==='delete_task'?{tasks:deletedBranches(t.before).map(b=>b.tasks[0].id)}:null,at:Date.now()});if(!made)return null;
   redone=true;return {...current,workspace:made.workspace,dirty:true};
  }
  const trial=structuredClone(current.workspace);
  try{if(!undoAction(trial,{kind:t.kind,task:t.task,before:t.after,after:t.before}))return null;redone=true;return {...current,workspace:validate(trial),dirty:true};}catch{return null;}
 },true,{view});
 if(redone)await ownerPost(exchange!.scope,{action:'actions-redone',ids:[v.ref.slice(8)]});
 return redone;
}
export async function undoAgentActions(list:readonly AgentActionRecord[]):Promise<{undone:number;changed:string[];ids:string[]}>{
 const w=local.workspace.id,view=workspaceView,undone:string[]=[],changed:string[]=[];
 await commit(current=>{
  undone.length=0;changed.length=0;
  if(current.workspace.id!==w)return null;
  let next=current.workspace;
  for(const a of list){
   const t=next.tasks.find(x=>x.id===a.task);
   if(a.kind==='close'&&t&&t.state===a.after?.state){const reopened=applyCompletion(core,next,completionPreview(next,t.id),'reopen');if(reopened){next=reopened;undone.push(a.id);continue;}}
   else if(LIFECYCLE_KINDS.includes(a.kind)){try{const back=undoLifecycleAction(core,next,a);if(back){next=back;undone.push(a.id);continue;}}catch{/* Named as changed since. */}}
   else if(a.kind!=='close'){const trial=structuredClone(next);try{if(undoAction(trial,a)){next=validate(trial);undone.push(a.id);continue;}}catch{/* Refused by the workspace: named as changed since, the rest still undone. */}}
   changed.push(t?.title||'A removed task');
  }
  return undone.length?{...current,workspace:next,dirty:true}:null;
 },true,{view});
 if(undone.length){
  await ownerPost(exchange?.scope??'',{action:'actions-undone',ids:undone});
  if(exchange)exchange.actions=exchange.actions.filter(x=>!undone.includes(x.id));
 }
 return {undone:undone.length,changed,ids:[...undone]};
}
export async function changeGrants(change:(grants:AuthorityGrant[])=>AuthorityGrant[]):Promise<void>{
 const w=local.workspace.id,view=workspaceView;
 await commit(current=>{
  if(current.workspace.id!==w)return null;
  const next=structuredClone(current.workspace);next.agentAuthority={...next.agentAuthority,grants:change(next.agentAuthority?.grants??[])};declareFeatures(next);
  return {...current,workspace:validate(next),dirty:true};
 },true,{view});
}
export async function changeReviewers(change:(reviewers:ReviewerGrant[])=>ReviewerGrant[]):Promise<void>{
 const w=local.workspace.id,view=workspaceView;
 await commit(current=>{
  if(current.workspace.id!==w)return null;
  const next=structuredClone(current.workspace),reviewers=change(next.agentAuthority?.reviewers??[]);
  next.agentAuthority={grants:next.agentAuthority?.grants??[],...(reviewers.length?{reviewers}:{})};declareFeatures(next);
  return {...current,workspace:validate(next),dirty:true};
 },true,{view});
}
type Question={a:AskRecord;own:boolean};
// A question's first line is its heading; the rest (a permission ask's command, scripts/hosted-agent/permission.mjs) sits under it.
const askHeading=(q:string):string=>{const[head,...rest]=q.split('\n');return `<h3>${esc(head!)}</h3>${rest.length?`<p class="muted">${esc(rest.join(' '))}</p>`:''}`;};
function questions(t:Task):Question[]{
 const w=local.workspace,journal=exchange&&exchange.workspace===w.id?exchange.asks:null;
 if(journal)return [...journal.filter(a=>a.subtask_id===t.id).map(a=>({a,own:true})),...journal.filter(a=>a.placed==='thread'&&a.task===t.id&&a.answered_at===null).map(a=>({a,own:false}))];
 const q=t.agentAsk;
 return q?[{a:{ask_id:q.id,task:t.parent??'',subtask_id:t.id,placed:'subtask',question:t.title,default:q.default,options:q.options??[],order:q.order,estimate_minutes:q.estimateMinutes,remaining_minutes:q.remainingMinutes,reversible:q.reversible,blocking:q.blocking,in_reply_to:q.inReplyTo??null,agent:'codex',created_at:0,seen_at:null,answer:null,answered_by:null,answered_at:null,owner_answer:false},own:true}]:[];
}
const agentName=(a:{agent:string}):string=>personaName(a.agent);
// The agent whose exchange record (question, added task, completion or time) is newest in this workspace, by name, or
// null before there is one: the toolbar names it (walk-through 2, M8: "Claude conversation").
export function latestAgentName():string|null{
 if(!exchange||exchange.workspace!==local.workspace.id)return null;
 const records:[number,{agent:string}][]=[...exchange.asks.map(a=>[a.created_at,a]as [number,AskRecord]),...exchange.created.map(x=>[x.created_at,x]as [number,CreatedTaskRecord]),...exchange.completions.map(x=>[x.at,x]as [number,AgentCompletionRecord]),...exchange.time.map(x=>[x.end,x]as [number,AgentTimeRecord])];
 const latest=records.reduce<[number,{agent:string}]|null>((best,r)=>!best||r[0]>=best[0]?r:best,null);
 return latest?agentName(latest[1]):null;
}
const addedBy=(t:Task):CreatedTaskRecord|undefined=>exchange&&exchange.workspace===local.workspace.id?exchange.created.find(x=>x.task_id===t.id):undefined;
export function showLeases(scope:string,w:string,leases:AgentLeaseRecord[],lapsed?:Lapsed):boolean{
 if(!exchange||exchange.scope!==scope||exchange.workspace!==w||local.workspace.id!==w||local.syncScope!==scope)return false;
 const now=Date.now(),before=JSON.stringify(leaseStates(exchange.leases,now)),ended=exchange.leases.some(x=>x.until>now&&!leases.some(y=>y.task===x.task&&y.until>now));
 exchange={...exchange,leases,...lapsed?{lapsed}:{}};trackWorking(scope,w);
 if(ended||JSON.stringify(leaseStates(leases,now))!==before)ringRender(ended);
 return true;
}
// What this device has seen of each task's agent lease, per workspace and kept across reloads (agent-working.ts), so a
// lease that lapses without a reply still reads "stopped" however the page is reloaded. A page closed through the whole
// span never saw it: the agent's reply, if it comes, still lands in the conversation.
let spanState:{key:string;map:Map<string,WorkSpan>}|null=null,lapseTimer:ReturnType<typeof setTimeout>|undefined;
let seenMessages:(task:string)=>SeenMessage[]=()=>[];
export const setSeenMessages=(read:typeof seenMessages):void=>{seenMessages=read;};
const spanKey=(scope:string,w:string)=>JSON.stringify(['taskandeye-agent-working',scope,w]);
// A live lease the connection holds on another task: it is busy there, which is alive, not deaf. `gid` names the connection where the
// lease does, else the persona that holds it.
export const busyLease=(agent:string,gid:string|undefined,except:string):AgentLeaseRecord|undefined=>exchange&&exchange.workspace===local.workspace.id?exchange.leases.find(x=>x.task!==except&&x.until>Date.now()&&(gid!==undefined&&x.gid!==undefined?x.gid===gid:x.agent===agent)):undefined;
const leaseFor=(task:string):AgentLeaseRecord|undefined=>exchange&&exchange.workspace===local.workspace.id?exchange.leases.find(x=>x.task===task&&x.until>Date.now()):undefined;
// A lease lasts while its connection is alive (listening, or called lately: the "Listening" line) and for at most the lease's own cap:
// one whose connection is not listening shows no ring, whatever time it has left. Where the connection is not known it counts as alive.
const liveLease=(task:string):AgentLeaseRecord|undefined=>{const l=leaseFor(task);return l&&leaseLive(l,l.gid===undefined?undefined:contactFor(l.gid),Date.now(),spanState?.map.get(task)?.since??Date.now())?l:undefined;};
function stateOf(spans:ReadonlyMap<string,WorkSpan>,task:string,grace=REPLY_GRACE_MS,anyContact=false):Working|null{
 const lease=anyContact?leaseFor(task):liveLease(task),span=spans.get(task)??(lease?{agent:lease.agent,since:Math.min(Date.now(),lease.until),until:lease.until,...(lease.gid?{gid:lease.gid}:{})}:undefined);
 return workingState(span,lease!==undefined,seenMessages(task),Date.now(),!!span&&!!exchange?.queued?.some(q=>q.task===task&&q.agent===span.agent),grace);
}
export const workingOf=(task:string):Working|null=>stateOf(exchange&&spanState?.key===spanKey(exchange.scope,exchange.workspace)?spanState.map:new Map(),task);
export function heldBy(task:string):{agent:string;gid:string|undefined;working:boolean}|null{
 const x=exchange&&spanState?.key===spanKey(exchange.scope,exchange.workspace)?stateOf(spanState.map,task,REPLY_GRACE_MS,true):null;
 return x?{agent:x.agent,gid:x.gid,working:workingOf(task)?.state==='working'}:null;
}
// Tasks an agent is working on now, for My next task: it is answering, so Next leaves them until the lease lapses.
export const workingTasks=():ReadonlySet<string>=>new Set(exchange&&exchange.workspace===local.workspace.id?exchange.leases.filter(l=>workingOf(l.task)?.state==='working').map(l=>l.task):[]);
let statusAsker:(ask:{task:string;agent:string;message:string;gid?:string|undefined})=>Promise<void>=async()=>{},statusTimer:ReturnType<typeof setTimeout>|undefined;const statusAsking=new Set<string>();
export const setStatusAsker=(send:typeof statusAsker):void=>{statusAsker=send;};
const askedAbout=(task:string):{id:string;at:number}|null=>seenMessages(task).filter(m=>!m.agent&&m.id!==undefined).reduce<{id:string;at:number}|null>((a,m)=>!a||m.at>=a.at?{id:m.id!,at:m.at}:a,null);
// The agent's latest answer about the task since the message, from this connection where the lease names one; else the ETA it gave
// to `working`, as an answer made when the message was.
function answerOf(task:string,agent:string,since:number,gid?:string):StatusAnswer|undefined{
 const s=(exchange?.statuses??[]).filter(x=>x.task===task&&x.agent===agent&&(gid===undefined||x.gid===undefined||x.gid===gid)&&x.at>=since).reduce<StatusRecord|undefined>((a,x)=>!a||x.at>a.at?x:a,undefined);
 if(s)return{state:s.state,at:s.at,eta:s.eta,note:s.note};
 const eta=liveLease(task)?.eta;
 return eta===undefined?undefined:{state:'working',at:since,eta};
}
// How Task&I's asking stands on a task an agent is at work on: the message, how often it has asked, and the agent's answer.
function statusOf(task:string):{message:string;asked:number;at:number|undefined;answer:StatusAnswer|undefined;agent:string;gid:string|undefined;posted:number}|null{
 const x=workingOf(task),about=askedAbout(task);if(x?.state!=='working'||!about)return null;
 const ask=statusAskOf(local.workspace,about.id,x.agent);
 return{message:about.id,asked:ask?.asked??0,at:ask?.at,answer:answerOf(task,x.agent,about.at,x.gid),agent:x.agent,gid:x.gid,posted:about.at};
}
// Whether the agent at work on a task let all of Task&I's asks go unanswered: it shows as not listening (awaiting.ts).
export function statusUnheardOn(task:string,agent:string,now=Date.now()):boolean{
 const s=statusOf(task);
 return !!s&&s.agent===agent&&statusUnheard(s.at===undefined?undefined:{at:s.at,asked:s.asked},s.answer,etaAfter(),now);
}
type Unanswered={id:string;taskId:string;persona:string;gid?:string|undefined;createdAt:number};
let unanswered:readonly Unanswered[]=[];
export function askAwaiting(items:readonly Unanswered[]):void{
 if(items.length===unanswered.length&&items.every((x,i)=>x.id===unanswered[i]!.id&&x.persona===unanswered[i]!.persona))return;
 unanswered=items;askStatus();
}
function askStatus():void{
 clearTimeout(statusTimer);
 if(!exchange)return;
 const now=Date.now(),asks:{task:string;message:string;agent:string;gid:string|undefined;posted:number;asked:number;at:number|undefined;answer:StatusAnswer|undefined}[]=[];
 if(spanState&&spanState.key===spanKey(exchange.scope,exchange.workspace))for(const[task]of spanState.map){
  const s=statusOf(task);if(!s)continue;
  const ids=new Set((local.workspace.messages??[]).filter(m=>m.taskId===task).map(m=>m.id));
  const receipts=[...local.workspace.denyChecks??[],...local.workspace.noReplyReceipts??[],...local.workspace.answeredElsewhere??[]].filter(r=>ids.has(r.message)).map(r=>r.at);
  if(agentAnswered(seenMessages(task),receipts))continue;
  asks.push({task,...s});
 }
 for(const u of unanswered){
  if(asks.some(a=>a.message===u.id&&a.agent===u.persona))continue;
  const ask=statusAskOf(local.workspace,u.id,u.persona);
  asks.push({task:u.taskId,message:u.id,agent:u.persona,gid:u.gid,posted:u.createdAt,asked:ask?.asked??0,at:ask?.at,answer:answerOf(u.taskId,u.persona,u.createdAt,u.gid)});
 }
 let next=Infinity;
 for(const s of asks){
  const last=s.at===undefined?undefined:{at:s.at,asked:s.asked},at=nextStatusAsk(s.posted,last,s.answer,etaAfter());
  // The red hourglass shows once the last ask has gone unanswered long enough: the page is drawn again then.
  const unheard=s.asked>=STATUS_ASKS_MAX&&s.at!==undefined&&!(s.answer&&s.answer.at>=s.at)?s.at+(etaAfter()??STATUS_AFTER_DEFAULT)*60000:Infinity;
  if(unheard>now)next=Math.min(next,unheard);
  if(at===null)continue;
  if(at>now){next=Math.min(next,at);continue;}
  const key=`${s.message}:${s.agent}:${s.asked}`;if(statusAsking.has(key))continue;statusAsking.add(key);
  void statusAsker({task:s.task,agent:s.agent,message:s.message,gid:s.gid}).catch(()=>statusAsking.delete(key));
 }
 if(next<Infinity)statusTimer=setTimeout(()=>{askStatus();backgroundRender();},Math.min(next-now+500,2**31-1));
}
const STATE_WORDS:Record<StatusState,string>={working:'working',queued:'queued',blocked:'blocked',not_mine:'not mine'};
function statusShown(task:string):{asked:number;eta:string|null;state:StatusState|null;note:string|undefined}|null{
 const s=statusOf(task);if(!s)return null;
 const a=s.answer,eta=a?.eta!==undefined?etaText(a.eta,Date.now()):null;
 return{asked:s.asked,eta,state:a&&a.state!=='working'?a.state:null,note:a?.note};
}
// The ring goes as its lease ends, and the line that it stopped comes once a reply has had time to land: nothing else need redraw then.
function armLapse():void{
 clearTimeout(lapseTimer);
 const lapses=[...spanState!.map.values()].flatMap(x=>[x.until,x.until+REPLY_GRACE_MS]).filter(u=>u>Date.now());
 if(lapses.length)lapseTimer=setTimeout(()=>{backgroundRender();armLapse();},Math.min(...lapses)-Date.now()+1000);
}
function trackWorking(scope:string,w:string):void{
 const key=spanKey(scope,w);
 if(spanState?.key!==key){let stored:unknown=[];try{stored=JSON.parse(localStorage.getItem(key)??'[]');}catch{}spanState={key,map:new Map(Array.isArray(stored)?stored as [string,WorkSpan][]:[])};}
 spanState.map=trackSpans(spanState.map,exchange!.leases,seenMessages,Date.now(),(task,agent)=>!!exchange?.queued?.some(q=>q.task===task&&q.agent===agent),exchange!.lapsed);
 try{localStorage.setItem(key,JSON.stringify([...spanState.map]));}catch{/* The lapse is still shown while this page is open. */}
 armLapse();
 askStatus();
}
// The agent holding a live lease on the task, from the exchange's last poll, unless it has already replied.
const leaseOn=(t:Task):AgentLeaseRecord|undefined=>workingOf(t.id)?.state==='working'?liveLease(t.id):undefined;
const clock=(ms:number)=>new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'}).format(ms);
function atWork(taskId:string):{x:Working;shown:Shown|undefined;who:string;since:string}|null{
 const x=workingOf(taskId);if(x?.state!=='working')return null;
 const lease=liveLease(taskId),shown=agentShown(lease?.gid),eta=lease?.eta;
 return {x,shown,who:shown?.name??connectionAgentName(x.agent,taskId,false),since:`has been working since ${clock(x.since)}${eta===undefined?'':`, until about ${clock(eta)}`}`};
}
// The ring turns for its first half minute at work, then stands: one that turned for as long as an agent worked kept the screen, and a
// phone's battery, busy all day. A redraw starts an animation again, so an older ring is drawn standing.
const STILL=30_000,still=(a:NonNullable<ReturnType<typeof atWork>>)=>Date.now()-a.x.since>STILL?' data-still=""':'';
const ring=(a:NonNullable<ReturnType<typeof atWork>>)=>a.shown?participantAvatar(a.shown):`<span class="reply-avatar" aria-hidden="true">${AGENT_GLYPH[a.x.agent]??''}</span>`;
const askedWords=(n:number)=>`Task&I has asked ${n===1?'once':n===2?'twice':`${n} times`}`;
export function workingSign(taskId:string):string{
 const a=atWork(taskId);if(!a)return '';
 const tokens=tokensSpent(exchange?.spent??[],taskId,liveLease(taskId)?.gid),pop=`working-${taskId}`,st=statusShown(taskId),asked=st?.asked??0;
 const held=liveLease(taskId)?.gid,model=held===undefined?undefined:modelFor(held);
 const word=st?.eta??(st?.state?STATE_WORDS[st.state]:null),answer=statusOf(taskId)?.answer;
 const label=`${a.who} is working on this${st?.eta?`, ${st.eta.replace('~','about ')} left`:st?.state?`, ${STATE_WORDS[st.state]}`:''}${asked?`. ${askedWords(asked)}`:''}`;
 const said=answer&&(st?.eta||answer.state!=='working'||answer.note)?`${a.who}: ${STATE_WORDS[answer.state]}${st?.eta?`, ${st.eta}`:''}${answer.note?`. ${answer.note}`:''}`:'',line=[asked?askedWords(asked):'',said].filter(Boolean).join(' · ');
 const dots=asked?`<span class="status-asks" data-asked="${asked}" title="${esc(askedWords(asked))}" aria-hidden="true">${'•'.repeat(Math.min(asked,STATUS_ASKS_MAX))}</span>`:'';
 return `${dots}<button type="button" class="working-avatar"${still(a)}${a.shown?` data-colour="${a.shown.colour}"`:''}${word?' data-eta=""':''} popovertarget="${esc(pop)}" popovertargetaction="show" aria-label="${esc(label)}">${word?`<span class="status-eta">${esc(word)}</span>`:ring(a)}</button><div id="${esc(pop)}" class="working-popover" popover="auto" role="dialog" aria-label="${esc(`${a.who} at work`)}"><p><strong>${esc(a.who)}</strong> ${esc(a.since)}</p>${model?`<p data-working-model${model.behind?' data-behind':''}>${esc(model.behind?`On ${model.text}`:model.text)}</p>`:''}${line?`<p data-working-status>${esc(line)}</p>`:''}<p data-working-tokens="${esc(taskId)}"${tokens?'':' hidden'}>${esc(tokensText(taskId))}</p><button type="button" data-ask-eta="${esc(taskId)}" data-agent="${esc(a.x.agent)}">Ask for an ETA</button></div>`;
}
// Ask for an ETA on the card: Task&I asks the agent at work at once, in the background, as it asks by itself.
export async function askStatusNow(task:string):Promise<boolean>{
 const s=statusOf(task);if(!s)return false;
 await statusAsker({task,agent:s.agent,message:s.message,gid:s.gid});return true;
}
const tokensText=(taskId:string)=>`${tokensSpent(exchange?.spent??[],taskId,liveLease(taskId)?.gid).toLocaleString()} tokens so far`;
function showTokens():void{
 document.querySelectorAll<HTMLElement>('[data-working-tokens]').forEach(p=>{const task=p.dataset.workingTokens!;p.hidden=!tokensSpent(exchange?.spent??[],task,liveLease(task)?.gid);p.textContent=tokensText(task);});
}
// Said once, politely, when an agent starts work on the task in view, not on every redraw: the sign itself is silent.
let announced='';
export function announceWorking(taskId:string|null):void{
 const a=taskId?atWork(taskId):null,key=a?JSON.stringify([taskId,a.x.agent,a.x.since]):'';
 if(key===announced)return;announced=key;
 let region=document.getElementById('working-status');
 if(!region){region=document.createElement('p');region.id='working-status';region.className='visually-hidden';region.setAttribute('role','status');document.body.append(region);}
 region.textContent=a?`${a.who} is working on this`:'';
}
export function workingRow(taskId:string,carried:boolean):string{
 
 const x=workingOf(taskId);if(!x)return '';
 if(x.state==='working')return carried?'':`<div class="agent-working-row" data-agent-working-row="${esc(x.agent)}">${workingSign(taskId)}</div>`;
 return `<div class="agent-working-row stopped" role="status" data-agent-stopped-row="${esc(x.agent)}">${esc(agentShown(x.gid)?.name??connectionAgentName(x.agent,taskId,false))} stopped without replying <span class="muted">(${esc(clock(x.since))}–${esc(clock(x.until))})</span></div>`;
}
// On a beta outline row, inside the row's button: the same picture and ring, which says who and since when.
export function workingAvatar(t:Task,editable=false):string{
 const a=atWork(t.id);
 return a?`<span class="working-avatar"${still(a)} data-agent-working="${esc(a.x.agent)}"${a.shown?` data-colour="${a.shown.colour}"`:''} title="${esc(`${a.who} ${a.since}`)}"${editable?` data-row-edit="assign" role="button" tabindex="0" aria-label="${esc(`${a.who} is working on this, change who has it`)}"`:''}>${ring(a)}<span class="visually-hidden">${esc(`${a.who} is working on this`)}</span></span>`:'';
}
const working=(x:AgentLeaseRecord):string=>`${agentShown(x.gid)?.name??connectionAgentName(x.agent,x.task,false)} is working on this`;
function assigneeOf(t:Task):{key:string;name:string}|null{
 const p=local.workspace.personal,value=taskAssignee(t),agent=agentOf(value);
 if(agent)return {key:agent,name:connectionAgentName(agent,t.id)};
 if(value===null)return null;
 return value===p?.importedAgentId?{key:'imported',name:'Agent'}:value===p?.fixtureId?{key:'fixture',name:'Fixture agent'}:null;
}
// While an agent holds the task's lease, a mark says that agent is working on it, assigned or not.
export function workingMark(t:Task):string{
 const lease=leaseOn(t),who=assigneeOf(t);
 return lease?`<span class="assignee-mark"${who?` data-assignee="${esc(who.key)}"`:''} data-agent-working="${esc(lease.agent)}">${AGENT_GLYPH[lease.agent]??''}${esc(working(lease))}</span>`:'';
}
const glyph=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
export const PERSON_GLYPH=glyph('<circle cx="10" cy="6.5" r="3"/><path d="M4 17c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/>');
// The agents' glyphs, as the cloud sheet draws them.
export const AGENT_GLYPH:Readonly<Record<string,string>>={
 claude:glyph('<path d="M10 2.5c.6 3.9 3.6 6.9 7.5 7.5-3.9.6-6.9 3.6-7.5 7.5-.6-3.9-3.6-6.9-7.5-7.5 3.9-.6 6.9-3.6 7.5-7.5Z"/>'),
 codex:glyph('<path d="M7.5 3.5C5.5 3.5 5 4.5 5 6v2c0 1-.6 2-2 2 1.4 0 2 1 2 2v2c0 1.5.5 2.5 2.5 2.5M12.5 3.5c2 0 2.5 1 2.5 2.5v2c0 1 .6 2 2 2-1.4 0-2 1-2 2v2c0 1.5-.5 2.5-2.5 2.5"/>'),
};
// The whole-workspace Claude, the one that covers everything, is drawn as a solid star; a Claude scoped to a branch keeps the outline.
const SOLID_STAR='<svg viewBox="0 0 20 20" aria-hidden="true" data-glyph="solid"><path d="M10 2.5c.6 3.9 3.6 6.9 7.5 7.5-3.9.6-6.9 3.6-7.5 7.5-.6-3.9-3.6-6.9-7.5-7.5 3.9-.6 6.9-3.6 7.5-7.5Z"/></svg>';
const picture=(s:Shown)=>s.src?`<img alt="" src="${esc(s.src)}">`:s.emoji?esc(s.emoji):s.initials?esc(s.initials):s.persona?s.whole&&s.persona==='claude'?SOLID_STAR:AGENT_GLYPH[s.persona]??'':PERSON_GLYPH;
export const drawnIn=(s:Shown):string=>s.unpicked?'own':s.colour;
export const participantAvatar=(s:Shown,cls='reply-avatar'):string=>`<span class="${cls}" data-colour="${drawnIn(s)}" aria-hidden="true">${picture(s)}</span>`;
export const taskAvatar=(key:string,name:string,task:string):string=>{
 const s=key==='owner'?ownerShown():personaShown(key,task);
 return `<span class="avatar" data-avatar="${esc(key)}"${s?` data-colour="${drawnIn(s)}"`:''}>${s?picture(s):AGENT_GLYPH[key]??esc(name.slice(0,1))}</span>`;
};
export function avatarPair(t:Task):{html:string;label:string}|null{
 const by=taskAuthor(t)??addedBy(t)?.agent??null,author=by===null?null:{key:by,name:personaName(by)},to=assigneeOf(t);
 if(!author&&!to)return null;
 const arrow='<span class="avatar-arrow" aria-hidden="true">→</span>',target=to?taskAvatar(to.key,to.name,t.id):taskAvatar('owner',SELF,t.id);
 return {html:`${author?taskAvatar(author.key,author.name,t.id):''}${arrow}${target}`,label:author?`Added by ${author.name}, for ${to?to.name:'you'}`:`Assigned to ${to!.name}`};
}
// Who set a task and who it is for, as the outline filters name them: an agent as the connection its avatar shows.
export const peopleOf=(t:Task):People=>taskPeople(t,local.workspace.personal?.humanId,addedBy(t)?.agent,(persona,task)=>personaShown(persona,task)?.id??`agent:${persona}`);
function workingPanel(t:Task):string{
 const x=leaseOn(t);if(!x)return '';
 return `<section class="agent-ask" aria-label="Agent at work" data-agent-working-detail="${esc(x.agent)}"><span class="eyebrow">${esc(working(x))}</span></section>`;
}
// Keep and Delete never change who the task is assigned to: an agent's own task stays the agent's.
function createdPanel(t:Task):string{
 const x=addedBy(t);if(!x||true)return '';
 
}
const provisional=(t:Task):AgentCompletionRecord|undefined=>exchange&&exchange.workspace===local.workspace.id&&t.state==='open'?exchange.completions.find(x=>x.task===t.id):undefined;
function completionPanel(t:Task):string{
 const x=provisional(t);if(!x)return '';
 const [head,yes,no]=['Done, awaiting your OK','Approve','Reopen'];
 return `<section class="agent-ask" aria-label="Agent completion" data-agent-completion="${esc(x.id)}"><span class="eyebrow">${esc(head)}</span><p>${esc(x.summary)}</p><button type="button" data-completion-confirm>${yes}</button> <button type="button" data-completion-reopen>${no}</button><p role="status" data-completion-status>${esc(shownStatus.get('completion:'+x.id)??'')}</p></section>`;
}
// A task an agent closed on its own authority (its own task, or under a grant), with Undo while it is still closed.
const closedBy=(t:Task):AgentActionRecord|undefined=>exchange&&exchange.workspace===local.workspace.id&&t.state==='done'?exchange.actions.find(x=>x.kind==='close'&&x.task===t.id&&x.applied_at!==null&&x.by!=='owner'):undefined;
function closedPanel(t:Task):string{
 const x=closedBy(t);if(!x)return '';
 return `<section class="agent-ask" aria-label="Closed by an agent" data-agent-closed="${esc(x.id)}"><span class="eyebrow">Closed by ${agentName(x)}</span><p>${esc(String(x.fields?.summary??''))}</p><button type="button" data-closed-undo>Undo</button><p role="status" data-closed-status>${esc(shownStatus.get('closed:'+x.id)??'')}</p></section>`;
}
// An answer being written survives a redraw (a sync, an agent round), which draws the question afresh; sent, it goes.
const askTyped=new Map<string,string>();
// What a panel's last press says (Saving…, or why it failed) stays through a redraw until the person acts there again or it is done.
const shownStatus=new Map<string,string>();
export function agentAskPanel(t:Task):string{
 const live=exchange!==null&&exchange.workspace===local.workspace.id;
 return workingPanel(t)+createdPanel(t)+completionPanel(t)+closedPanel(t)+questions(t).map(({a,own})=>`<section class="agent-ask" aria-label="Agent question" data-agent-ask="${esc(a.ask_id)}"><span class="eyebrow">Question from ${agentName(a)}</span>${own?'':askHeading(a.question)}${a.answered_at!==null?`<p>Answered: ${esc(a.answer??'')}</p>`:`<p>Default: <strong>${esc(a.default)}</strong> · ${a.reversible?'can be undone':'cannot be undone'}</p>${a.options.length?`<div class="tool-actions">${a.options.map(o=>`<button type="button" data-ask-option="${esc(a.ask_id)}" data-option="${esc(o)}" ${live?'':'disabled'}>${esc(o)}</button>`).join('')}</div>`:''}<p class="muted">About ${a.estimate_minutes} min to answer. ${agentName(a)} needs about ${a.remaining_minutes} min more${a.blocking?' and is waiting':''}.</p>${live?`${a.deferred_at?'<p class="muted" data-ask-deferred>You put this off for later.</p>':''}<div class="tool-actions"><button type="button" data-ask-accept="${esc(a.ask_id)}">Accept default</button>${a.deferred_at?'':` <button type="button" data-ask-later="${esc(a.ask_id)}">Later</button>`}</div><form data-ask-form="${esc(a.ask_id)}"><label>Your answer<textarea id="ask-text-${esc(a.ask_id)}" data-ask-text="${esc(a.ask_id)}" rows="2">${esc(askTyped.get(a.ask_id)??'')}</textarea></label><button type="submit">Send answer</button></form>`:'<p class="muted">Answer it in the private build, where the agent connection runs.</p>'}`}<p role="status" data-ask-status="${esc(a.ask_id)}">${esc(shownStatus.get('ask:'+a.ask_id)??'')}</p></section>`).join('');
}
export function bindAgentExchange(t:Task|null,opened:boolean):void{
 if(!t||!exchange||exchange.workspace!==local.workspace.id)return;
 const {scope}=exchange,w=local.workspace.id,view=workspaceView,list=questions(t);
 // Opening the question's details is what marks it seen; a row in a list never does.
 if(opened)for(const {a} of list)if(a.answered_at===null&&a.seen_at===null&&!seenRequested.has(a.ask_id)){
  seenRequested.add(a.ask_id);
  void ownerPost(scope,{action:'ask-seen',ask_id:a.ask_id}).then(r=>{a.seen_at=r.seen_at;}).catch(()=>seenRequested.delete(a.ask_id));
 }
 const status=(id:string,text:string)=>{const el=document.querySelector<HTMLElement>(`[data-ask-status="${CSS.escape(id)}"]`);if(el)el.textContent=text;if(text)shownStatus.set('ask:'+id,text);else shownStatus.delete('ask:'+id);};
 let busy=false;
 const answer=async({a,own}:Question,text:string)=>{
  if(busy)return;if(!text.trim()){status(a.ask_id,'Write an answer or accept the default.');return;}
  busy=true;status(a.ask_id,'Sending…');
  try{
   checkAgentReply(text);
   const result=await ownerPost(scope,{action:'ask-answer',ask_id:a.ask_id,answer:text});Object.assign(a,result);
   if(own)await commit(current=>{
    if(current.workspace.id!==w)return null;
    submitBesideDraft(current.workspace,t.id,text);
    const done=agentCompletion(core,current.workspace,t.id,a.answered_at!,'ask:'+a.ask_id);
    return {...current,...(done?{workspace:done}:{}),dirty:true};
   },true,{view});
   askTyped.delete(a.ask_id);shownStatus.delete('ask:'+a.ask_id);
   render();message(own?'Answer sent. The question is done.':'Answer sent to the agent.');
  }catch(e){status(a.ask_id,e instanceof Error?e.message:String(e));}
  finally{busy=false;}
 };
 const later=async({a,own}:Question)=>{
  if(busy)return;busy=true;status(a.ask_id,'Saving…');
  try{
   const result=await ownerPost(scope,{action:'ask-defer',ask_id:a.ask_id});Object.assign(a,result);
   if(own)await commit(current=>{
    const task=current.workspace.id===w?current.workspace.tasks.find(x=>x.id===t.id):undefined;if(!task)return null;
    task.holdUntil=askLaterUntil(Date.now());return {...current,dirty:true};
   },true,{view});
   shownStatus.delete('ask:'+a.ask_id);render();message(own?'Put off until 09:00 tomorrow. You can still answer it here.':'Put off. You can still answer it here.');
  }
  catch(e){status(a.ask_id,e instanceof Error?e.message:String(e));}
  finally{busy=false;}
 };
 const added=addedBy(t);
 if(added){
  const status=(text:string)=>{const el=document.querySelector<HTMLElement>('[data-created-status]');if(el)el.textContent=text;shownStatus.set('created:'+added.task_id,text);};
  const resolve=async(decision:'keep'|'remove')=>{
   if(busy)return;busy=true;status('Saving…');
   try{
    // Checked first, so a task that cannot be removed is not marked removed for the agent.
    if(decision==='remove'){const refusal=removeCreated(structuredClone(local.workspace),t.id);if(refusal)throw Error(refusal);removed.add(added.task_id);}
    await ownerPost(scope,{action:'created-resolve',task_id:added.task_id,decision}).catch(e=>{removed.delete(added.task_id);throw e;});
    if(decision==='remove')await commit(current=>{
     if(current.workspace.id!==w)return null;
     const refusal=removeCreated(current.workspace,t.id);if(refusal)throw Error(refusal);
     return {...current,dirty:true};
    },true,{view});
    if(exchange)exchange.created=exchange.created.filter(x=>x.task_id!==added.task_id);
    shownStatus.delete('created:'+added.task_id);render();message(decision==='keep'?'Kept.':'Removed.');
   }catch(e){status(e instanceof Error?e.message:String(e));}
   finally{busy=false;}
  };
  document.querySelector('[data-created-keep]')?.addEventListener('click',()=>{void resolve('keep');});
  document.querySelector('[data-created-remove]')?.addEventListener('click',()=>{void resolve('remove');});
  document.querySelector('[data-agent-added-card]')?.addEventListener('click',()=>{const keep=document.querySelector<HTMLElement>('[data-created-keep]');if(keep){revealContent(keep,'center','agent-added');focusField(keep,'agent-added');}});
 }
 const done=provisional(t);
 if(done){
  const status=(text:string)=>{const el=document.querySelector<HTMLElement>('[data-completion-status]');if(el)el.textContent=text;shownStatus.set('completion:'+done.id,text);};
  const resolve=async(decision:'confirm'|'reopen')=>{
   if(busy)return;busy=true;status('Saving…');
   try{
    if(decision==='confirm')await commit(current=>{
     if(current.workspace.id!==w)return null;
     const refusal=openStepsRefusal(core,current.workspace,t.id);if(refusal)throw Error(refusal);
     const next=applyCompletion(core,current.workspace,completionPreview(current.workspace,t.id),'task');
     if(!next)throw Error('This task cannot be completed yet.');
     return {...current,workspace:next,dirty:true};
    },true,{view});
    await ownerPost(scope,{action:'completion-resolve',completion_id:done.id,decision});
    if(exchange)exchange.completions=exchange.completions.filter(x=>x.id!==done.id);
    shownStatus.delete('completion:'+done.id);render();message(decision==='confirm'?'Marked done.':'Kept open. The agent can take it again.');
   }catch(e){status(e instanceof Error?e.message:String(e));}
   finally{busy=false;}
  };
  document.querySelector('[data-completion-confirm]')?.addEventListener('click',()=>{void resolve('confirm');});
  document.querySelector('[data-completion-reopen]')?.addEventListener('click',()=>{void resolve('reopen');});
 }
 // Undo reopens the task only while it is still as the agent left it.
 const closed=closedBy(t);
 if(closed){
  const status=(text:string)=>{const el=document.querySelector<HTMLElement>('[data-closed-status]');if(el)el.textContent=text;shownStatus.set('closed:'+closed.id,text);};
  const undo=async()=>{
   if(busy)return;busy=true;status('Saving…');
   try{
    if(!(await undoAgentActions([closed])).undone)throw Error('This task has changed since, so it stays as it is.');
    shownStatus.delete('closed:'+closed.id);render();message('Reopened.');
   }catch(e){status(e instanceof Error?e.message:String(e));}
   finally{busy=false;}
  };
  document.querySelector('[data-closed-undo]')?.addEventListener('click',()=>{void undo();});
 }
 for(const q of list){
  const {ask_id}=q.a,text=document.querySelector<HTMLTextAreaElement>(`[data-ask-text="${CSS.escape(ask_id)}"]`);
  document.querySelector<HTMLButtonElement>(`[data-ask-accept="${CSS.escape(ask_id)}"]`)?.addEventListener('click',()=>{void answer(q,q.a.default);});
  document.querySelector<HTMLButtonElement>(`[data-ask-later="${CSS.escape(ask_id)}"]`)?.addEventListener('click',()=>{void later(q);});
  // The form and the field can be the same elements after a redraw (app.ts keeps a field being typed in), so these are forgotten with it.
  const form=document.querySelector<HTMLFormElement>(`[data-ask-form="${CSS.escape(ask_id)}"]`);if(form)listen(form,'submit',e=>{e.preventDefault();void answer(q,text?.value??'');});
  if(text)listen(text,'input',()=>{askTyped.set(ask_id,text.value);if(shownStatus.delete('ask:'+ask_id))status(ask_id,'');});
  document.querySelectorAll<HTMLButtonElement>(`[data-ask-option="${CSS.escape(ask_id)}"]`).forEach(b=>b.addEventListener('click',()=>{if(text){text.value=b.dataset.option??'';askTyped.set(ask_id,text.value);text.focus();}}));
 }
}
