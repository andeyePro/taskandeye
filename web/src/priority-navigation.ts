import{reviewsDue,reviewText}from'./review-days';
import{isDiary}from'./diary';
import{nativeReplyClosedIDs}from'./native-conversation-visibility';
import type{Message,MessageRecipient,Task,Workspace}from'./model';
import{personalDraftTaskIDs,personalMessageFlags,type PersonalCore}from'./personal';
import{resolveTaskDates}from'./basic-dates';
import{heldUp,neededBy,openBlockers,planningMinutes,rises,type NeededBy,type Rise}from'./blockers';
import{isMeeting,meetingTime,meetingWaits}from'./meetings';
import{priorityLabel}from'./core';
import{MAX_TIME}from'./time-core';
import{CONTEXT_OFF,EFFECT_TENTHS,contextPlan,currentStrategy,decimalWords,marginWord,ruleReason,scheduleRows,strategyFor,type DeadlineMargin,type ScheduleRule,type Strategy}from'./strategy';
import{compareDecimal,exact,importances,outlinePlaces,rankingTexts,shownImportance,spell,type Exact}from'./decimal-priority';
import{URGENCY_MAX,latestFinish,noSlack,openWork,orderOffers,overload,priorityOf,rushedBy,slacks,unestimated,urgencyDay,type Band,type Offer,type Overload,type Slack}from'./urgency';
import{ASSISTANT,agentOf,deferredAsk,personaName,recipientOf,taskAssignee,taskAuthor}from'./agent-exchange';
import{messageArchived}from'./native-visibility';
import{DEVICES,deviceLabel,deviceNames,deviceTag,labelKinds}from'./platform';
import{activePlace,doableAt,placeName,placeNeedText,placeNeeds}from'./places';
import{nextMode,type NextMode}from'./next-mode';
import{unblockWalk}from'./unblock';
import{chains,unblocks,type Chains}from'./critical-path';
import{doneThreads,threadRoots,type ThreadItem,type ThreadMark}from'./thread-done';
import{isRecheck}from'./deny-recheck';
import{askPosted,firstWords,statusPost,underWay}from'./message-runs';import{openHandovers}from'./handovers';
import{currentText}from'./personal-schema';
import{isDeny}from'./message-intent';
import{DENY_RETURN_MS,deniedAt,deniesIt,denyState,sentDeny}from'./deny-checks';
import{AWAITING_ESCALATE_MS as ANSWER_MS}from'./message-lifecycle';
import{nameKey,tieTarget,unlinkedDevices}from'./device-names';
import{waitsForSteps}from'./wait-steps';
import{dateFormat,idsKey,once,sharing}from'./share-work';
const NO_PRIORITY=1000000;

type NativePriorityCore=PersonalCore&{native_priority_order(rows:number,count:number,out:number):number};
type TaskOrder=(rows:number,count:number,nowLow:number,nowHigh:number,endLow:number,endHigh:number,available:number,quick:number,margin:number,out:number)=>number;
export type NextCore=NativePriorityCore&{next_task_order:TaskOrder;next_task_order_ranked:TaskOrder;next_wait_reasons(rows:number,count:number,nowLow:number,nowHigh:number,available:number,margin:number,out:number):number};
// Written by an agent or another person, not by the user.
const fromSomeoneElse=(w:Workspace,m:Message):boolean=>m.actorId!==undefined?m.actorId!==w.personal?.humanId:m.author!=='local';
export type NextConversation={replies:readonly(ThreadItem&{own:boolean;to?:MessageRecipient;author:string;text:string})[];marks:readonly ThreadMark[];awaiting?:ReadonlySet<string>;working?:ReadonlySet<string>;seen?:{base:number;tasks:ReadonlyMap<string,number>};live?:ReadonlyMap<string,number>;passed?:ReadonlyMap<string,number>;review?:boolean};
export const LIVE_MS=30*60*1000;
// What this device has shown of each task's conversation, per workspace in browser storage, never sent or synced. Times are
// the items' own createdAt. base: the newest item loaded when the record began, so nothing older is ever fresh (a new
// device, cleared storage). Where an agent connection's replies are awaited (they live only in its store), the record waits
// for them and begins with them; until then nothing is fresh. Otherwise it rises only once, over the first full replies of a
// connection made after it began (raise), so a reply newer than that stays fresh. replies: whether this device has loaded all of the agent connection's replies. tasks: the newest item drawn while each task's conversation was in view
// (OnScreen).
export type SeenRecord={base:number;replies:boolean;tasks:Record<string,number>};
const newest=(items:readonly{at:number}[],from=-Infinity):number=>items.reduce((a,x)=>Math.max(a,x.at),from);
export function startSeen(r:SeenRecord|undefined,items:readonly{at:number}[],replies:readonly{at:number}[]|null,awaited:boolean,raise:boolean):SeenRecord|undefined{
  if(!r)return (items.length||replies?.length)&&!(awaited&&!replies)?{base:newest(replies??[],newest(items)),replies:replies!==null,tasks:{}}:undefined;
  return r.replies||!replies?r:{...r,base:raise?newest(replies,r.base):r.base,replies:true};
}
// Two tabs' records as one: the newer time for each task; the base of the one begun with the replies loaded, else the earlier.
export function mergeSeen(a:SeenRecord,b:SeenRecord):SeenRecord{
  const tasks={...a.tasks};for(const[id,at]of Object.entries(b.tasks))tasks[id]=Math.max(tasks[id]??-Infinity,at);
  return{base:a.replies===b.replies?Math.min(a.base,b.base):a.replies?a.base:b.base,replies:a.replies||b.replies,tasks};
}
// Each task's agent items by createdAt, withdrawn, deleted and archived ones too, as they can come back: for pruneSeen.
export function agentItems(w:Workspace,replies:readonly{taskId:string;createdAt:number;own:boolean}[]):Map<string,number[]>{
  const agents=new Map<string,number[]>(w.tasks.map(t=>[t.id,[]]));
  for(const r of replies)if(!r.own)agents.get(r.taskId)?.push(r.createdAt);
  for(const m of w.messages??[])if(agentOf(m.author)!==null)agents.get(m.taskId)?.push(m.createdAt);else if(sentDeny(currentText(m),m.to))agents.get(m.taskId)?.push(deniedAt(m)+DENY_RETURN_MS);
  return agents;
}
// agents: agentItems, for the tasks that still exist. A task's time is kept while an agent item over the base and not newer than it could become the
// answer again. Nothing is dropped while replies this device has had are not all loaded.
export function pruneSeen(r:SeenRecord,agents:ReadonlyMap<string,readonly number[]>,repliesLoaded:boolean):SeenRecord{
  if(r.replies&&!repliesLoaded)return r;
  return{...r,tasks:Object.fromEntries(Object.entries(r.tasks).filter(([id,at])=>agents.get(id)?.some(x=>x>r.base&&x<=at)))};
}
// The task whose conversation is in view, and the newest item it has shown while it stayed there. see: the task in view now
// (null: none, the page hidden, another pane) and its newest item; a task left, or hide, marks what it showed. An item counts
// once it has been there for READ_MS: a task passed on the way to another is not read. read hears it then, still in view.
const READ_MS=2000;
export class OnScreen{
  private shown:{workspace:string;task:string;at:number;items:{at:number;since:number}[]}|null=null;private timer?:ReturnType<typeof setTimeout>|undefined;
  constructor(private readonly mark:(workspace:string,task:string,at:number)=>void,private readonly read:(workspace:string,task:string,at:number)=>void=()=>{},private readonly dwell=READ_MS){}
  see(workspace:string,task:string|null,at:number,now=Date.now()):void{
    if(this.shown&&(this.shown.task!==task||this.shown.workspace!==workspace))this.hide(now);
    if(task===null)return;
    this.shown??={workspace,task,at:-Infinity,items:[]};
    if(at<=Math.max(this.shown.at,this.shown.items.at(-1)?.at??-Infinity))return;
    this.shown.items.push({at,since:now});this.wait(now);
  }
  leave(now=Date.now()):void{this.settle(now);if(this.shown&&this.shown.at>-Infinity)this.mark(this.shown.workspace,this.shown.task,this.shown.at);}
  hide(now=Date.now()):void{this.leave(now);this.shown=null;clearTimeout(this.timer);this.timer=undefined;}
  private settle(now:number):void{const s=this.shown;while(s?.items.length&&now-s.items[0]!.since>=this.dwell)s.at=s.items.shift()!.at;}
  private wait(now:number):void{
    const next=this.shown?.items[0];if(!next||this.timer!==undefined)return;
    this.timer=setTimeout(()=>{this.timer=undefined;const s=this.shown,at=Date.now();if(!s)return;const was=s.at;this.settle(at);if(s.at>was)this.read(s.workspace,s.task,s.at);this.wait(at);},Math.max(0,next.since+this.dwell-now));
  }
}
// Each task's live mode: when it was last switched or written in, and whether it is on. Two tabs': the newer per task.
export type LiveRecord=Record<string,[number,boolean]>;
export const mergeLive=(a:LiveRecord,b:LiveRecord):LiveRecord=>Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])].map(id=>[id,(a[id]?.[0]??-Infinity)>=(b[id]?.[0]??-Infinity)?a[id]:b[id]]));
const NO_CONVERSATION:NextConversation={replies:[],marks:[]};
type Talk={delegated:Set<string>;asked:Map<string,number>;closed:Map<string,Closed>;answered:Map<string,Answered>;unread:Map<string,Unread>;read:Set<string>;resting:Map<string,number>;holds:Map<string,Hold>;free:Set<string>;finished:Map<string,Finished>};
export type Finished={agent:string;id:string;at:number;text:string};
export type Hold={id:string;agent?:string;note?:true;given?:true;text:string};
export type Closed={agent:string;text:string};
export type Unread={agent:string;id:string;at:number;text:string;needs?:true};
export type Answered={agent:string;live:boolean;seen:boolean;at:number;id?:string;unchecked?:boolean;denial?:true;needs?:true;passed?:true;text?:string};
const INTERIM_MS=86400000;
const STALE_MS=7*86400000;
export const delegatedTasks=(w:Workspace,c:NextConversation,now:number):Talk=>once(['talk',w,c,now],()=>readTalk(w,c,now));
function readTalk(w:Workspace,c:NextConversation,now:number):Talk{
  type Item=ThreadItem&{own:boolean;to?:'self'|'other';toAgent?:string;agent?:string;status?:boolean;archived?:boolean;deny?:boolean;needsReply?:false;blocking?:boolean;answers?:readonly string[];needsYou?:boolean;text?:string;revisions?:readonly{createdAt:number}[]};
  // threads keeps withdrawn and deleted messages too, so a deleted first message still holds its conversation together.
  const items=new Map<string,Item[]>(),threads=new Map<string,ThreadItem[]>(),add=<T extends ThreadItem>(map:Map<string,T[]>,item:T)=>{const list=map.get(item.taskId);if(list)list.push(item);else map.set(item.taskId,[item]);};
  const to=(recipient:MessageRecipient|undefined)=>recipient===undefined?undefined:recipient==='owner'?'self':'other';
  const agent=(name:string,text:string)=>({agent:name,status:statusPost(name,text)}),sentTo=(recipient:MessageRecipient|undefined)=>{const r=recipientOf(recipient);return r?{toAgent:recipient===ASSISTANT?'Assistant':personaName(r.persona)}:{};};
  const archived=new Set((w.messages??[]).filter(m=>messageArchived(w,m)).map(m=>m.id));
  const again=new Set((w.messages??[]).filter(isRecheck).map(m=>m.id)),toThat=(m:{answers?:readonly string[];replyTo:string|null})=>again.size>0&&(m.replyTo!==null&&again.has(m.replyTo)||!!m.answers?.some(id=>again.has(id)));
  for(const m of w.messages??[]){if(isDiary(m)||isRecheck(m))continue;const by=agentOf(m.author);if(m.withdrawnAt===undefined)add(items,{...m,...(by&&toThat(m)?{needsYou:true}:{}),own:!fromSomeoneElse(w,m),to:to(m.to),...sentTo(m.to),archived:archived.has(m.id),deny:isDeny(currentText(m)),...(by?agent(m.assistant?'Assistant':personaName(by),currentText(m)):{})});add(threads,m);}
  const saved=new Map((w.messages??[]).map(m=>[m.id,m]));
  for(const r of c.replies){const blocking=saved.get(r.id)?.blocking;if(again.has(r.id))continue;add(items,{...r,...(!r.own&&toThat(r)?{needsYou:true}:{}),...(blocking===undefined?{}:{blocking}),to:to(r.to),...sentTo(r.to),archived:archived.has(r.id),deny:isDeny(r.text),...(r.own?{}:agent(r.author,r.text))});add(threads,r);}
  const holdOf=(id:string,note:boolean,list:readonly Item[]):Hold=>{
    const m=saved.get(id),r=c.replies.find(r=>r.id===id),to=recipientOf(m?.to??r?.to),agent=to?personaName(to.persona):list.filter(x=>x.agent).at(-1)?.agent;
    return{id,text:firstWords(m?currentText(m):r?.text??''),...(note?{note:true}:agent?{agent}:{})};
  };
  const byId=new Map(w.tasks.map(t=>[t.id,t])),marks=[...w.threadsDone??[],...c.marks],dismissed=new Set((w.awaitingDismissals??[]).map(d=>d.message)),receipts=new Map<string,number>(),waiting=new Set<string>(),asked=new Map<string,number>(),closedBy=new Map<string,Closed>(),answered=new Map<string,Answered>(),unread=new Map<string,Unread>(),read=new Set<string>(),resting=new Map<string,number>(),holds=new Map<string,Hold>(),free=new Set<string>(),finished=new Map<string,Finished>();
  const busy=new Set([...w.tasks.flatMap(t=>t.parent!==null&&!closed(t)?[t.parent]:[]),...personalDraftTaskIDs(w),...w.timer?[w.timer.taskId]:[]]),helper=new Set((w.messages??[]).filter(m=>m.assistant).map(m=>m.id));
  // A no_reply receipt closes the message as it stood: one edited since is open again, as the lifecycle has it.
  for(const r of [...w.noReplyReceipts??[],...w.answeredElsewhere??[]])receipts.set(r.message,Math.max(receipts.get(r.message)??-Infinity,r.at));
  const movedFrom=new Map((w.messages??[]).flatMap(m=>m.movedFrom?[[m.id,m.movedFrom] as const]:[])),readUpTo=new Map(w.readMarks?.filter(m=>m.who==='owner').map(m=>[m.taskId,m.at])),seenOn=(task:string)=>Math.max(c.seen?.tasks.get(task)??-Infinity,readUpTo.get(task)??-Infinity);
  const shown=(item:ThreadItem,task:string)=>{const f=movedFrom.get(item.id);return item.createdAt<=seenOn(task)&&(!f||f.at<=seenOn(task)||item.createdAt<=seenOn(f.taskId));};
  for(const[id,list]of items){
    const newest=list.reduce((a,b)=>b.createdAt>=a.createdAt?b:a),task=byId.get(id);if(!task)continue;
    const claim=list.filter(x=>x.own).reduce<Item|undefined>((a,b)=>a&&a.createdAt>b.createdAt?a:b,undefined),sent=!!claim?.deny&&claim.to==='other',denied=(x:Item)=>!!claim&&sent&&!!x.agent&&!x.status&&deniesIt(w,claim,x);
    const soon=(x:Item)=>underWay(x.text??'')&&now-x.createdAt<INTERIM_MS,interim=(x:Item)=>!!x.agent&&!denied(x)&&!x.status&&x.needsYou!==true&&!askPosted(x.text??'')&&(x.answers?.length===0||soon(x)),said=list.filter(x=>!interim(x));
    const newestOf=(l:readonly Item[])=>l.length?l.reduce((a,b)=>b.createdAt>=a.createdAt?b:a):newest;
    const settledBy=newestOf(said),last=newestOf(list.filter(x=>!(interim(x)&&underWay(x.text??''))));
    const thread=threads.get(id)!,roots=threadRoots(thread),done=(item:Item)=>doneThreads(thread,marks.filter(m=>m.taskId===id)).some(m=>m.rootId===roots.get(item.id));
    if(claim&&sent&&settledBy===claim&&!claim.archived&&!dismissed.has(claim.id)&&!done(claim)){
      const s=denyState(w,claim,[],now),written=deniedAt(claim);
      if(s.overdue&&!(seenOn(id)>=written+DENY_RETURN_MS))answered.set(id,{agent:'',live:false,seen:false,at:written,unchecked:true});
      else{
        const at=s.checks.reduce((a,r)=>Math.max(a,r.at),written);
        if(!(task.holdUntil>at&&task.holdUntil<=now))resting.set(id,at);
      }
      continue;
    }
    const answer=(said.some(x=>x.agent&&!x.status&&x.createdAt>Math.max(...list.filter(y=>y.own).map(y=>y.createdAt),-Infinity))?said:list).filter(x=>!x.status).reduce<Item|undefined>((a,b)=>a&&a.createdAt>b.createdAt?a:b,undefined);
    const live=now-(c.live?.get(id)??-Infinity)<LIVE_MS,his=list.filter(x=>x.own),toHim=(x:Item)=>!!x.agent&&!x.archived&&!x.deny&&x.to!=='other'&&!done(x),told=(x:Item,needs?:true):Unread=>({agent:x.agent!,id:x.id,at:x.createdAt,text:x.text??'',...(needs?{needs}:{})});
    const lastHis=his.reduce((a,b)=>Math.max(a,b.createdAt),-Infinity),replied=(x:Item)=>his.some(y=>y.createdAt>=x.createdAt&&(roots.get(y.id)===roots.get(x.id)||y.to!=='self'&&(y.toAgent===undefined||y.toAgent===x.agent)));
    const need=c.seen&&list.filter(x=>!x.status&&(x.needsYou===true||askPosted(x.text??''))&&toHim(x)&&!replied(x)).reduce<Item|undefined>((a,b)=>a&&a.createdAt>b.createdAt?a:b,undefined);
    if(answer&&!dismissed.has(answer.id)&&toHim(answer)&&lastHis<answer.createdAt&&his.length&&c.seen&&answer.createdAt>c.seen.base&&c.passed?.get(id)!==answer.createdAt){
      const seen=shown(answer,id),old=now-Math.max(answer.createdAt,task.holdUntil??0)>=STALE_MS,asked=his.reduce((a,b)=>b.createdAt>=a.createdAt?b:a),denial=denied(answer);
      if(!seen&&!old)unread.set(id,told(answer));
      if(seen&&!denial&&last===answer&&asked.to!=='self'&&!agentsTask(w,task))read.add(id);
      if(denial||!seen&&!old&&!interim(answer)&&answersHim(answer,list)&&!agentsTask(w,task)&&!c.working?.has(id))answered.set(id,{agent:answer.agent!,live:!seen&&live,seen,at:answer.createdAt,...(denial?{denial:true as const}:{})});
    }
    if(need){
      read.delete(id);
      const seen=shown(need,id),passed=c.passed?.get(id)===need.createdAt;if(!seen)unread.set(id,told(need,true));
      answered.set(id,{agent:need.agent!,live:!seen&&live,seen,at:need.createdAt,id:need.id,needs:true,text:firstWords((need.text??'').replace(/^Question: /,'')),...(passed?{passed:true as const}:{})});
    }
    const word=list.filter(x=>!x.status).reduce<Item|undefined>((a,b)=>a&&a.createdAt>b.createdAt?a:b,undefined);
    if(c.review&&!need&&task.state==='open'&&task.archivedAt===undefined&&word?.agent&&word.needsYou===false&&toHim(word)&&!settledBy.own&&!soon(word)&&!denied(word)&&!helper.has(word.id)&&!dismissed.has(word.id)&&!busy.has(id)&&!c.working?.has(id)&&!c.awaiting?.has(id)&&taskAuthor(task)!==null&&!agentsTask(w,task)){
      finished.set(id,{agent:word.agent,id:word.id,at:word.createdAt,text:firstWords(word.text??'')});answered.delete(id);read.delete(id);
    }
    const written=Math.max(last.createdAt,last.revisions?.at(-1)?.createdAt??-Infinity),settled=(receipts.get(last.id)??-Infinity)>=written;
    if(last.own&&settled&&!last.archived&&!dismissed.has(last.id)){
      const none=w.noReplyReceipts?.find(r=>r.message===last.id&&r.at>=written),elsewhere=w.answeredElsewhere?.find(r=>r.message===last.id&&r.at>=written),words=none?.reason??elsewhere?.note;
      if(words)closedBy.set(id,{agent:personaName((none??elsewhere)!.agent),text:firstWords(words)});
    }
    if(!last.own||last.archived||dismissed.has(last.id)||settled)continue;
    if(last.blocking===false){free.add(id);continue;}
    const others=list.some(x=>!x.own||x.to==='other');
    if(!last.blocking&&(last.needsReply===false||last.to==='self'||last.deny||!others&&taskAuthor(task)===null))continue;
    if(!done(last)){waiting.add(id);if(others||last.blocking){asked.set(id,written);holds.set(id,holdOf(last.id,last.to==='self'||!others,list));}}
  }
  if(w.tasks.some(t=>t.handed))for(const g of openHandovers(w.tasks,[...w.messages??[],...c.replies]))for(const id of g.tasks){
    if(asked.has(id)||free.has(id)||answered.get(id)?.needs)continue;
    read.delete(id);waiting.add(id);asked.set(id,g.at);holds.set(id,{id:'',agent:personaName(g.agent),given:true,text:''});
  }
  for(const id of read)waiting.add(id);
  return{delegated:waiting,asked,closed:closedBy,answered,unread,read,resting,holds,free,finished};
}
// The message one task waits on, for its own panel: the same rule read over that task's conversation alone. None where another person has it.
export const messageHold=(w:Workspace,c:NextConversation,t:Task,now=Date.now()):Hold|undefined=>t.assignedActorId!=null&&assignedAway(w,t)?undefined:
  delegatedTasks({...w,messages:(w.messages??[]).filter(m=>m.taskId===t.id||t.handed)},{...c,replies:c.replies.filter(r=>r.taskId===t.id||t.handed)},now).holds.get(t.id);
function answersHim(post:{id:string;createdAt:number;replyTo:string|null;answers?:readonly string[]},list:readonly{id:string;own:boolean;agent?:string;status?:boolean;createdAt:number}[]):boolean{
  const his=new Set(list.filter(x=>x.own).map(x=>x.id));
  if(post.answers!==undefined)return post.answers.some(id=>his.has(id));
  if(post.replyTo!==null&&his.has(post.replyTo))return true;
  const wrote=Math.max(...list.filter(x=>x.own&&x.createdAt<post.createdAt).map(x=>x.createdAt));
  return !list.some(x=>x.id!==post.id&&x.agent&&!x.status&&x.createdAt>wrote&&x.createdAt<post.createdAt);
}
export const unreadAnswers=(w:Workspace,c:NextConversation,now=Date.now()):Map<string,Unread>=>delegatedTasks(w,c,now).unread;
const agentsOwn=(t:Task):boolean=>agentOf(taskAssignee(t))!==null&&taskAuthor(t)!==null;
export const assignedAway=(w:Workspace,t:Task):boolean=>t.assignedActorId!=null&&t.assignedActorId!==w.personal?.humanId||(agentsOwn(t));
// The same in the builds whose assigned word does not count agents.
const agentsTask=(w:Workspace,t:Task):boolean=>assignedAway(w,t)||agentsOwn(t);
// An answer that brings its task forward: not one Next has moved on from in this page.
const fresh=(a:Answered|undefined):boolean=>!!a&&!a.passed;
// priorities: the first word of each row, when not the stored priority (decimal ranks, see nextRows).
function nativeRows(core:PersonalCore,w:Workspace,deviceDrafts:Iterable<string>,othersOnly=false,priorities?:readonly number[]):number[][]{
  const flags=personalMessageFlags(core,w),has=new Set<string>(),incoming=new Set<string>(),changed=personalDraftTaskIDs(w,deviceDrafts),byId=new Map(w.tasks.map((t,i)=>[t.id,i]));
  const closed=new Set<string>();if(w.nativeImport){const groups=new Map<string,NonNullable<Workspace['messages']>>();for(const m of w.messages??[]){const group=groups.get(m.taskId)??[];group.push(m);groups.set(m.taskId,group);}for(const[id,messages]of groups)for(const closedId of nativeReplyClosedIDs(w,id,flags,messages))closed.add(closedId);}
  for(const m of w.messages??[]){if(isDiary(m)||othersOnly&&isDeny(currentText(m)))continue;if(!othersOnly||fromSomeoneElse(w,m)&&agentOf(m.author)===null)has.add(m.taskId);if(((flags.get(m.id)??0)&1)&&!closed.has(m.id))incoming.add(m.taskId);}
  return w.tasks.map((t,i)=>[priorities?.[i]??t.priority as number,['open','done','blocked','dropped'].indexOf(t.state),t.parent===null?0xffffffff:byId.get(t.parent)??0xffffffff,Number(has.has(t.id)),Number(incoming.has(t.id)),Number(assignedAway(w,t)),Number(changed.has(t.id))]);
}
function callRows(core:PersonalCore,w:Workspace,width:number,outWords:number,rows:readonly(readonly number[])[],run:(rows:number,out:number)=>number):{n:number;out:Uint32Array}{
  const count=w.tasks.length,words=count*(width+outWords);if(words>6_000_000)throw new Error('Priority navigation exceeds this device allocation bound.');
  const pointer=core.allocate(words);if(!pointer)throw new Error('Priority navigation memory unavailable.');
  try{
    const input=new Uint32Array(core.memory.buffer,pointer,count*width);rows.forEach((row,i)=>input.set(row,i*width));
    const out=pointer+count*width*4,n=run(pointer,out)>>>0;
    if(n===0xffffffff||n>count)throw new Error('Priority navigation could not read this task outline.');
    return{n,out:new Uint32Array(core.memory.buffer.slice(out,out+count*outWords*4))};
  }finally{core.release(pointer,words);}
}
function ordered(core:PersonalCore,w:Workspace,width:number,outWords:number,rows:readonly(readonly number[])[],run:(rows:number,out:number)=>number):{indices:number[];out:Uint32Array}{
  const{n,out}=callRows(core,w,width,outWords,rows,run),indices=[...out.subarray(0,n)],seen=new Set<number>();
  for(const index of indices){if(index>=w.tasks.length||seen.has(index))throw new Error('Invalid priority navigation result.');seen.add(index);}
  return{indices,out};
}
// Native Mac parity order: priority, then outline order; only done tasks are left out.
export function nativePriorityTasks(core:NativePriorityCore,w:Workspace,deviceDrafts:Iterable<string>=[]):Task[]{
  if(!w.tasks.length)return [];
  return ordered(core,w,7,1,nativeRows(core,w,deviceDrafts),(rows,out)=>core.native_priority_order(rows,w.tasks.length,out)).indices.map(i=>w.tasks[i]);
}
function effectiveDeadline(t:Task,needed:ReadonlyMap<string,NeededBy>):{due:number|null;needed?:NeededBy}{
  const own=resolveTaskDates(t).value,derived=needed.get(t.id);
  return derived&&(own===null||derived.at<own)?{due:derived.at,needed:derived}:{due:own};
}
export function heldUntil(w:Workspace):(t:Task)=>number{
  const byId=new Map(w.tasks.map(t=>[t.id,t])),holds=new Map<string,number>(),passed=new Map<string,number>(),{meetings,points}=meetingWaits(w);
  return t=>{
    const path:Task[]=[];let up:Task|undefined=t;
    while(up&&!holds.has(up.id)&&path.length<=w.tasks.length){path.push(up);up=up.parent===null?undefined:byId.get(up.parent);}
    let above=up?passed.get(up.id)??0:0;
    for(const x of path.reverse()){const hold=Math.max(meetings.has(x.id)?0:x.holdUntil,above);holds.set(x.id,Math.max(hold,meetings.get(x.id)??0,points.get(x.id)??0));above=x.state==='done'||x.state==='dropped'?0:hold;passed.set(x.id,above);}
    return holds.get(t.id)!;
  };
}
const workOf=(w:Workspace):(t:Task)=>number=>planningMinutes;
// What each hard deadline needs first, by the same minutes.
const neededWork=(w:Workspace):Map<string,NeededBy>=>once(['needed',w],()=>neededBy(w,workOf(w)));
function marginBasis(own:number,derived:NeededBy|undefined):number{
  if(!derived)return own;
  return Math.min(0xffffffff,Math.round(((resolveTaskDates(derived.for).value??derived.at)-derived.at)/60000)+own);
}
const AWAITING_MS=86400000,MARGIN_DAY=1440;
function pressedNow(w:Workspace,t:Task,i:number,due:number|null,now:number,margin:DeadlineMargin,unkept:ReadonlySet<string>):boolean{
  if(due===null)return false;
  const slack=w.priorityPolicy==='decimal-v1'?judged(w,now,unkept,margin).slack(i):null;
  if(slack&&!slack.unknown)return rushedBy(slack);
  const work=workOf(w)(t);
  return due-now<=(work?(work+(margin==='auto'?Math.min(MARGIN_DAY,Math.max(15,work)):margin))*60000:AWAITING_MS);
}
const pressedSince=(w:Workspace,t:Task,i:number,due:number|null,at:number,now:number,margin:DeadlineMargin,unkept:ReadonlySet<string>):boolean=>
  due!==null&&(due>at&&due<=now||pressedNow(w,t,i,due,now,margin,unkept)&&!pressedNow(w,t,i,due,at,margin,unkept));
// A task waiting for its steps (wait-steps.ts) whose every step is closed comes back as a changed draft brings a parent, to
// close or continue; not while it waits on a task first, an agent or someone's reply.
function stepsDone(w:Workspace,asked:ReadonlyMap<string,number>):Set<string>{
  const byId=new Map(w.tasks.map(t=>[t.id,t])),parents=new Set<string>(),open=new Set<string>();
  for(const t of w.tasks)if(t.parent!==null){parents.add(t.parent);if(!closed(t))open.add(t.parent);}
  return new Set(w.tasks.filter(t=>t.state==='open'&&waitsForSteps(t)&&parents.has(t.id)&&!open.has(t.id)&&!asked.has(t.id)&&!assignedAway(w,t)&&!openBlockers(w,t,byId).length).map(t=>t.id));
}
const nextRows=(core:PersonalCore,w:Workspace,deviceDrafts:Iterable<string>,now:number,unkept:ReadonlySet<string>,conversation:NextConversation,margin:DeadlineMargin):readonly(readonly number[])[]=>once(['rows',core,w,idsKey(deviceDrafts),now,idsKey(unkept),conversation,margin],()=>readRows(core,w,deviceDrafts,now,unkept,conversation,margin));
function readRows(core:PersonalCore,w:Workspace,deviceDrafts:Iterable<string>,now:number,unkept:ReadonlySet<string>,conversation:NextConversation,margin:DeadlineMargin):number[][]{
  const plan=contextPlan(w,now),needed=neededWork(w),{delegated,asked,answered,read,resting,free,finished}=delegatedTasks(w,conversation,now);
  const minutes=workOf(w),{meetings,points}=meetingWaits(w),today=new Date(now),tomorrow=new Date(today.getFullYear(),today.getMonth(),today.getDate()+1).getTime(),byId=new Map(w.tasks.map(t=>[t.id,t])),done=stepsDone(w,asked),dates=w.tasks.map(t=>unkept.has(t.id)?{due:null}:effectiveDeadline(t,needed)),words=w.priorityPolicy==='decimal-v1'?decimalWords(w,plan,strategyFor(w).priorityRanking,new Set([...answered].filter(([,a])=>fresh(a)).map(([id])=>id))):undefined;
  const waited=(t:Task,due:number|null):boolean=>{const at=asked.get(t.id);return at===undefined||now-at>=(due!==null&&due>now?ANSWER_MS:AWAITING_MS);};
  const rush=w.tasks.map((t,i)=>(asked.has(t.id)||read.has(t.id))&&waited(t,dates[i].due)&&pressedNow(w,t,i,dates[i].due,now,margin,unkept));
  return scheduleRows(nativeRows(core,w,deviceDrafts,true,words?.own).map((row,i)=>{if(asked.has(w.tasks[i].id)&&!row[6]&&!rush[i]){row[3]=1;row[4]=0;}if(answered.has(w.tasks[i].id)&&!openBlockers(w,w.tasks[i],byId).length){row[3]=1;row[4]=1;}if(conversation.working?.has(w.tasks[i].id)&&!free.has(w.tasks[i].id))row[5]=1;if(answered.get(w.tasks[i].id)?.unchecked)row[5]=0;if(conversation.awaiting?.has(w.tasks[i].id)&&dates[i].due!==null&&dates[i].due!-now<=AWAITING_MS)row[5]=0;if(done.has(w.tasks[i].id))row[6]=1;const t=w.tasks[i],remind=meetings.get(t.id);if(remind!==undefined&&now>=remind)row[6]=1;else if((remind!==undefined||points.has(t.id))&&!row[4]&&!row[6])row[3]=1;const provisional=unkept.has(t.id),{due,needed:derived}=dates[i];return[...row,(due??0)%0x100000000,Math.floor((due??0)/0x100000000),Number(due!==null),t.estimate,Number(!provisional&&!deferredAsk(t)&&!points.has(t.id)&&planningMinutes(t)!==0),Number(openBlockers(w,t,byId).length>0),Number(derived!==undefined)];}),w,plan,words?.context)
    .map((row,i)=>{const t=w.tasks[i],provisional=unkept.has(t.id),hold=meetings.has(t.id)?0:t.holdUntil;const{due,needed:derived}=dates[i];const done=conversation.awaiting?.has(t.id)&&!answered.get(t.id)?.needs&&!(due!==null&&due-now<=AWAITING_MS);if((finished.has(t.id)||done)&&!row[6]||resting.has(t.id)&&!row[6]&&!pressedSince(w,t,i,due,resting.get(t.id)!,now,margin,unkept)){row[3]=1;row[4]=0;}row.push(hold%0x100000000,Math.floor(hold/0x100000000),provisional?0:marginBasis(minutes(t),derived),Number(provisional),Number(due!==null&&!derived&&resolveTaskDates(t).kind==='hardDeadline'&&!(t.holdUntil>=tomorrow&&due<now)),Number(t.state==='open'&&t.agentAsk?.blocking===true),Number(delegated.has(t.id)&&!rush[i]));return row;});
}
export type NextReason='priority'|'overdue'|'within-estimate'|'due-today'|'overdue-longer'|'quick'|'needed-by'|'start-soon'|'needed-overdue';
let focusIds:ReadonlySet<string>|null=null,firstIds:ReadonlySet<string>=new Set();
export const inFocus=(id:string):boolean=>focusIds===null||focusIds.has(id);
export const focusLimited=():boolean=>focusIds!==null;
export const setFocusIds=(ids:ReadonlySet<string>|null,first:ReadonlySet<string>=new Set()):void=>{focusIds=ids;firstIds=first;};
export type NextCandidate={task:Task;reason:NextReason;from?:Task;needed?:NeededBy;deadlineFrom?:Task;scheduled?:{context:Task;rule:ScheduleRule};left?:number;answered?:Answered;slack?:Slack;rushed?:true;urgency?:number;band?:Band;placed?:bigint;mode?:string;setAside?:number;importance?:Exact;rise?:{from:Task;figure:()=>string};over?:Task;chain?:number;unblocks?:()=>string;steps?:'answer'|'draft'|'done'|'message'|'meeting';waited?:number;closed?:Closed;review?:number};
export type OwnDevice={id:string;label:string;created:string};
type OwnDevices={here:string;devices:readonly OwnDevice[];gone?:ReadonlySet<string>};
let own:OwnDevices|null=null;
export const setOwnDevices=(d:OwnDevices|null):void=>{own=d;};
export const ownDevices=():OwnDevices|null=>own;
const known=(id:string):boolean=>!!own?.devices.some(d=>d.id===id);
type Names=Pick<Workspace,'deviceNames'|'unlinkedDevices'>;
export const unlinkedTie=(w:Names,id:string):boolean=>{const to=tieTarget(w,id);return unlinkedDevices(w).some(d=>d.id===to);};
export const deviceName=(w:Names,id:string):string|null=>{id=tieTarget(w,id);const d=own?.devices.find(d=>d.id===id);return d?w.deviceNames?.find(r=>r.id===id)?.name??d.label:unlinkedDevices(w).find(r=>r.id===id)?.name??null;};
// The names Rename and Add keep unique (nameKey): every device on the account and every one added and not linked yet, but `except`.
export const takenNames=(w:Names,except?:string):Set<string>=>new Set([...(own?.devices??[]).filter(d=>d.id!==except).map(d=>deviceName(w,d.id)!),...unlinkedDevices(w).filter(d=>d.id!==except).map(d=>d.name)].map(nameKey));
export function choosableDevices(w:Names,locale?:string):{id:string;name:string}[]{
  if(!own)return [];
  const named=new Set(w.deviceNames?.map(d=>d.id)),here=own.devices.find(d=>d.id===own!.here),stands=here&&!named.has(here.id)?here:undefined,newest=new Map<string,OwnDevice>();
  for(const d of own.devices)if(d!==here&&!named.has(d.id)){const n=newest.get(d.label);if(!n||d.created>n.created)newest.set(d.label,d);}
  const list=own.devices.filter(d=>d===here||named.has(d.id)||newest.get(d.label)===d&&!(stands&&d.label===stands.label&&d.created<stands.created)).map(d=>({...d,name:deviceName(w,d.id)!}));
  return list.map(d=>{const alike=list.filter(x=>nameKey(x.name)===nameKey(d.name));return{id:d.id,name:alike.length>1?dated(d,d.name,alike,locale):d.name};});
}
const when=(d:OwnDevice,time:boolean,locale?:string)=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',...(time?{hour:'2-digit',minute:'2-digit'}:{})}).format(new Date(d.created));
const dated=(d:OwnDevice,name:string,alike:readonly OwnDevice[],locale?:string):string=>`${name} · ${when(d,alike.some(x=>x!==d&&when(x,false,locale)===when(d,false,locale)),locale)}`;
// A tied device as chips, rows and warnings name it: its name, with when it signed in where this device has that name too.
function tieName(w:Names,id:string,locale?:string):string|null{
  id=tieTarget(w,id);const name=deviceName(w,id),d=own?.devices.find(x=>x.id===id),here=own?.devices.find(x=>x.id===own!.here);
  return name!==null&&d&&here&&d!==here&&nameKey(name)===nameKey(deviceName(w,here.id)!)?dated(d,name,[d,here],locale):name;
}
// The devices tasks in w are tied to that this device does not know and has not found gone, to read the account's devices
// again for.
// A tie to a device added and since linked asks about the device it was linked to; one waiting or removed asks nothing.
export const unknownTies=(w:Pick<Workspace,'tasks'|'unlinkedDevices'>):string[]=>[...new Set(w.tasks.flatMap(t=>(t.tags??[]).flatMap(tag=>deviceTag(tag)?.match(/^device:(.+)$/)?.[1]??[])).map(id=>tieTarget(w,id)))].filter(id=>!known(id)&&!own?.gone?.has(id)&&!w.unlinkedDevices?.some(d=>d.id===id));
// This device's names for Next: its kinds, then device:<id> once signed in; null while its kind cannot be told.
export const hereNames=():readonly string[]|null=>{const kinds=deviceNames();return kinds&&own?[...kinds,'device:'+own.here]:kinds;};
export const ownNeeds=(t:Pick<Task,'tags'>,w:Names={}):string[]=>(t.tags??[]).flatMap(tag=>{const need=deviceTag(tag);if(!need?.startsWith('device:'))return need?[need]:[];const id=tieTarget(w,need.slice(7));return known(id)||unlinkedTie(w,id)?['device:'+id]:[];});
export function deviceNeeds(w:Workspace):(t:Task)=>string[]{
  const byId=new Map(w.tasks.map(t=>[t.id,t]));
  return t=>{for(let p:Task|undefined=t;p;p=p.parent===null?undefined:byId.get(p.parent)){const own=ownNeeds(p,w);if(own.length)return own;if(anyDevice(p))return [];}return [];};
}
export const anyDevice=(t:Pick<Task,'tags'>):boolean=>!!t.tags?.includes('on:any');
// The device need a task takes from above, and the task it is set on: null when it has one of its own or says on:any.
export function inheritedNeed(w:Workspace,t:Task):{needs:string[];from:Task}|null{
  if(ownNeeds(t,w).length||anyDevice(t))return null;
  const byId=new Map(w.tasks.map(t=>[t.id,t]));
  for(let p=t.parent===null?undefined:byId.get(t.parent);p;p=p.parent===null?undefined:byId.get(p.parent)){const own=ownNeeds(p,w);if(own.length)return{needs:own,from:p};if(anyDevice(p))return null;}
  return null;
}
// here is hereNames() for this device; null, when it cannot be told, leaves nothing out.
export const doableHere=(needs:readonly string[],here:readonly string[]|null):boolean=>here===null||!needs.length||needs.some(n=>here.includes(n));
export const needText=(needs:readonly string[],w?:Names):string=>needs.map(n=>n.startsWith('device:')?(w&&tieName(w,n.slice(7)))??'another device':`${/^[aeiou]/i.test(DEVICES[n])?'an':'a'} ${DEVICES[n]}`).join(' or ');
export const needLabel=(w:Names,need:string):string=>{if(!need.startsWith('device:'))return deviceLabel(need);const id=tieTarget(w,need.slice(7));return tieName(w,id)??(own?.gone?.has(id)||w.unlinkedDevices?.some(d=>d.id===id&&d.removed)?'Removed device':'Another device');};
const NEXT_REASONS:readonly NextReason[]=['priority','overdue','within-estimate','due-today','overdue-longer','quick','needed-by','start-soon','needed-overdue'];
function questions(w:Workspace,{answered}:Talk,now:number):Set<number>{
  const byId=new Map(w.tasks.map(t=>[t.id,t])),out=new Set<number>();
  const later=(t:Task,at:number):boolean=>{const seen=new Set<string>();for(let x:Task|undefined=t;x&&!seen.has(x.id)&&!closed(x);x=x.parent===null?undefined:byId.get(x.parent)){seen.add(x.id);if(x.holdUntil>now&&(x.edited?.holdUntil??-Infinity)>=at)return true;}return false;};
  w.tasks.forEach((t,i)=>{const a=answered.get(t.id);if(a?.needs&&!closed(t)&&t.archivedAt===undefined&&!later(t,a.at))out.add(i);});
  return out;
}
export function nextCandidates(core:NextCore,w:Workspace,deviceDrafts:Iterable<string>=[],now=Date.now(),available=0,quick=0,unkept:ReadonlySet<string>=new Set(),margin=currentStrategy().deadlineMargin,conversation:NextConversation=NO_CONVERSATION,here=hereNames(),place:string|null|false=activePlace(w),focus:ReadonlySet<string>|null=focusIds):NextCandidate[]{
  return[...sharing(()=>once(['next',core,w,idsKey(deviceDrafts),now,available,quick,idsKey(unkept),margin,conversation,String(here),place,focus&&idsKey(focus),idsKey(firstIds),nextMode(),own],()=>chooseCandidates(core,w,deviceDrafts,now,available,quick,unkept,margin,conversation,here,place,focus)))];
}
function chooseCandidates(core:NextCore,w:Workspace,deviceDrafts:Iterable<string>,now:number,available:number,quick:number,unkept:ReadonlySet<string>,margin:DeadlineMargin,conversation:NextConversation,here:readonly string[]|null,place:string|null|false,focus:ReadonlySet<string>|null):NextCandidate[]{
  if(w.priorityPolicy!=='decimal-v1')lastJudged=undefined;
  if(!w.tasks.length)return [];
  const day=new Date(now),dayEnd=Math.min(MAX_TIME,new Date(day.getFullYear(),day.getMonth(),day.getDate()+1).getTime()),needed=neededWork(w),plan=contextPlan(w,now),n=w.tasks.length;
  const decimal=w.priorityPolicy==='decimal-v1',talk=delegatedTasks(w,conversation,now),asks=questions(w,talk,now),rows=nextRows(core,w,deviceDrafts,now,unkept,conversation,margin).map((row,i)=>asks.has(i)?row.map((x,k)=>k===21?0:x):row),{indices:own,out}=ordered(core,w,NEXT_WORDS,3,rows,(p,o)=>(decimal?core.next_task_order_ranked:core.next_task_order)(p,n,now%0x100000000,Math.floor(now/0x100000000),dayEnd%0x100000000,Math.floor(dayEnd/0x100000000),available,decimal?0:quick,marginWord(margin),o));
  // A question the core left out for what its task waits for comes in here.
  const indices=[...own,...[...asks].filter(i=>!own.includes(i))],byId=new Map(w.tasks.map(t=>[t.id,t])),source=(t:Task):Task|undefined=>{for(let p=t.parent===null?undefined:byId.get(t.parent);p;p=p.parent===null?undefined:byId.get(p.parent))if(p.priority!==NO_PRIORITY)return p;return undefined;};
  let work:((root:Task)=>number)|undefined;const needs=deviceNeeds(w),atPlace=placeNeeds(w);
  const parents=new Set(w.tasks.flatMap(t=>t.parent===null?[]:[t.parent])),drafts=personalDraftTaskIDs(w,deviceDrafts),done=stepsDone(w,talk.asked),{meetings}=meetingWaits(w);
  const list:NextCandidate[]=indices.map((index,k)=>{
    const added=k>=own.length,reason=added?'priority':NEXT_REASONS[out[n+k]],task=w.tasks[index],dueRow=added?0xffffffff:out[2*n+k];if(!reason||dueRow!==0xffffffff&&dueRow>=n)throw new Error('Invalid priority navigation result.');
    const deadlineFrom=dueRow===0xffffffff?undefined:w.tasks[dueRow],from=task.priority===NO_PRIORITY?source(task):undefined,derived=reason==='needed-by'||reason==='needed-overdue'?effectiveDeadline(deadlineFrom??task,needed).needed:undefined,context=plan.contexts[index],rule=plan.rules.get(context.id);
    const left=reason==='within-estimate'&&deadlineFrom?(work??=openWork(w,workOf(w)))(deadlineFrom):undefined,answered=talk.answered.get(task.id);
    const steps=answered&&parents.has(task.id)?'answer':meetings.has(task.id)?'meeting':!parents.has(task.id)?undefined:drafts.has(task.id)?'draft':done.has(task.id)?'done':'message';
    return{task,reason,...(from?{from}:{}),...(derived?{needed:derived}:{}),...(deadlineFrom?{deadlineFrom}:{}),...(rule?{scheduled:{context,rule}}:{}),...(left!==undefined?{left}:{}),...(answered?{answered}:{}),...(steps?{steps}:{}),...(talk.asked.has(task.id)&&!talk.holds.get(task.id)?.note&&!answered?{waited:now-talk.asked.get(task.id)!}:{}),...(talk.closed.has(task.id)?{closed:talk.closed.get(task.id)!}:{})};
  });
  const live=list.filter(c=>c.reason==='priority'&&c.answered?.live),at=list.findIndex(c=>c.reason==='priority');
  const offered=(decimal?decimalOrder(w,list,indices,rows,now,quick,unkept,margin,asks):live.length?[...list.slice(0,at),...live,...list.slice(at).filter(c=>!live.includes(c))]:list).filter(c=>c.answered?.live||doableHere(needs(c.task),here)&&(place===false||c.answered?.needs||doableAt(atPlace(c.task),place)));
  const reviews=decimal?reviewsDue(w.tasks,now):new Set<string>();
  for(const c of offered)if(reviews.has(c.task.id))c.review=c.task.nextReviewAt!;
  const kept=focus?offered.filter(c=>focus.has(c.task.id)):offered,inFocus=focus?[...kept.filter(c=>firstIds.has(c.task.id)),...criticalOrder(w,kept.filter(c=>!firstIds.has(c.task.id)),chains(w,focus),needed,now,talk.delegated)]:kept;
  if(nextMode().kind==='unblock')return unblocking(w,focus);
  return here===null||nextMode().kind==='all'?inFocus:inMode(core,w,inFocus,here);
}
function criticalOrder(w:Workspace,list:readonly NextCandidate[],path:Chains,needed:ReadonlyMap<string,NeededBy>,now:number,delegated:ReadonlySet<string>):NextCandidate[]{
  const byId=new Map(w.tasks.map(t=>[t.id,t])),after=(c:NextCandidate)=>path.after.get(c.task.id)!;
  // Its own fixed deadline, one above it, or one that needs it first.
  const fixed=(c:NextCandidate):boolean=>{
    for(let t:Task|undefined=c.task,steps=0;t&&!closed(t)&&steps<=w.tasks.length;t=t.parent===null?undefined:byId.get(t.parent),steps++){
      const own=resolveTaskDates(t),at=Math.min(needed.get(t.id)?.at??Infinity,own.kind==='hardDeadline'?own.value!:Infinity);
      if(at<now||at<Infinity&&pressing(c)&&at===(c.slack?.at??effectiveDeadline(c.deadlineFrom??c.task,needed).due))return true;
    }
    return false;
  };
  const sorted=[...list].sort((a,b)=>Number(delegated.has(a.task.id))-Number(delegated.has(b.task.id))||after(b)-after(a)),kept=new Set<NextCandidate>();
  // Place by place: one that must come no later than it did takes its old place, unless it has come already, and else the next in order does.
  const order:NextCandidate[]=[],placed=new Set<NextCandidate>();let at=0;
  for(const c of list){
    while(placed.has(sorted[at]!))at++;
    const next=sorted[at]!,keeps=c!==next&&!placed.has(c)&&(fresh(c.answered)||fixed(c)),take=keeps?c:next;
    if(keeps)kept.add(c);order.push(take);placed.add(take);
  }
  return order.map(c=>kept.has(c)?c:{...c,chain:after(c),unblocks:()=>unblocksText(path,w,c.task.id)});
}
// "Unblocks 3 h of Claude’s work", or of other work when no agent waits on it; '' when only the goal does.
function unblocksText(path:Chains,w:Workspace,id:string):string{
  const{agent,who,other}=unblocks(path,w,id);
  return agent?`Unblocks ${span(agent)} of ${who} work`:other?`Unblocks ${span(other)} of work`:'';
}
type HoldingUp={task:Task;text:string};
export function holdingUp(w:Workspace,offered:readonly NextCandidate[],waits:ReadonlyMap<string,NextWait>,now=Date.now(),locale?:string):HoldingUp|null{
  if(!focusIds)return null;
  const path=chains(w,focusIds),byId=new Map(w.tasks.map(t=>[t.id,t])),after=(t:Task)=>path.after.get(t.id)??0;
  let most=offered.reduce((a,c)=>Math.max(a,after(c.task)),0),task:Task|undefined;
  for(const t of w.tasks){
    const wait=waits.get(t.id);
    if(after(t)>most&&(wait==='device'||wait==='place'||wait==='held')&&!assignedAway(w,t)&&!openBlockers(w,t,byId).length){most=after(t);task=t;}
  }
  if(!task||!unblocksText(path,w,task.id))return null;
  const wait=waits.get(task.id),why=wait==='held'?`on hold until ${shortWhen(heldUntil(w)(task),now,locale,true)}`:`needs ${wait==='device'?needText(deviceNeeds(w)(task),w):placeNeedText(w,placeNeeds(w)(task))}`;
  return{task,text:`Holding everything up: ${task.title.trim().split('\n')[0]||'Untitled task'}, ${why}`};
}
const PRESSING_REASONS:readonly NextReason[]=['overdue','overdue-longer','needed-overdue','needed-by','within-estimate'];
const pressing=(c:NextCandidate):boolean=>c.rushed===true||PRESSING_REASONS.includes(c.reason);
const NOT_ESCALATED:readonly NextWait[]=['done','abandoned','held'];
type ReadyOptions={skip?:ReadonlySet<string>;selected?:string|null;focus?:(id:string)=>boolean;here?:readonly string[]|null;place?:string|null|false;first?:ReadonlySet<string>;now?:number;unkept?:ReadonlySet<string>};
export function nextReady(offered:readonly NextCandidate[],escalated:readonly string[],waits:ReadonlyMap<string,NextWait>,w:Workspace,{skip=new Set(),selected=null,focus=inFocus,here=hereNames(),place=activePlace(w),first=firstIds,now=Date.now(),unkept=new Set()}:ReadyOptions={}):{tasks:Task[];raised:Set<string>}{
  const tasks=offered.map(c=>c.task),byId=new Map(w.tasks.map(t=>[t.id,t])),needs=deviceNeeds(w),atPlace=placeNeeds(w);
  const ranked=w.priorityPolicy==='decimal-v1'&&!focusIds;
  let lead=0;while(lead<offered.length&&((ranked?offered[lead].band==='lead':pressing(offered[lead]))||first.has(offered[lead].task.id)))lead++;
  const leading=new Set(tasks.slice(0,lead).map(t=>t.id));
  const head=escalated.flatMap(id=>{
    const t=byId.get(id),wait=waits.get(id);
    return t&&t.state!=='blocked'&&!leading.has(id)&&id!==selected&&!skip.has(id)&&(wait===undefined||!NOT_ESCALATED.includes(wait))&&focus(id)&&doableHere(needs(t),here)&&(place===false||doableAt(atPlace(t),place))?[t]:[];
  });
  if(!head.length)return{tasks,raised:new Set()};
  const taken=new Set(head.map(t=>t.id));let order:Task[];
  if(w.priorityPolicy!=='decimal-v1'&&!focusIds)order=[...tasks.slice(0,lead),...head,...tasks.slice(lead).filter(t=>!taken.has(t.id))];
  else{
    const before=tasks.slice(0,lead),rest=tasks.slice(lead),after=focusIds&&chains(w,focusIds).after,{total,pressed}=after?{total:()=>0n,pressed:()=>false}:judged(w,now,unkept),index=new Map(w.tasks.map((t,i)=>[t.id,i]));
    const priority=(t:Task):bigint=>total(index.get(t.id)!),yields=(o:Task,t:Task):boolean=>after?after.get(o.id)!<=after.get(t.id)!:priority(o)<=priority(t);
    const ahead=new Set(offered.filter(c=>ranked&&c.band==='quick'||c.answered?.live).map(c=>c.task.id));
    // The first task of each band is its highest Priority.
    const tops=ranked?(['quick','live','rest'] as const).flatMap(b=>offered.find(c=>c.band===b)?.task??[]):[];
    for(const t of head){
      const i=index.get(t.id)!,own=rest.findIndex(o=>o.id===t.id);
      const at=ranked?before.findIndex(o=>!first.has(o.id)&&yields(o,t)):-1,leads=at>=0||ranked&&!!total(i)&&pressed(i)&&tops.every(o=>yields(o,t));
      if(leads){if(own>=0)rest.splice(own,1);before.splice(at<0?before.length:at,0,t);continue;}
      const place=rest.findIndex(o=>o.id!==t.id&&!ahead.has(o.id)&&yields(o,t)),to=place<0?rest.length:place;
      if(own<0)rest.splice(to,0,t);else if(to<own){rest.splice(own,1);rest.splice(to,0,t);}
    }
    order=[...before,...rest];
  }
  // How many of the tasks Next offers on its own come before each one.
  const behind=(list:readonly Task[],id:string):number=>{let n=0;for(const t of list){if(t.id===id)return n;if(!taken.has(t.id))n++;}return Infinity;};
  return{tasks:order,raised:new Set(head.filter(t=>behind(order,t.id)<behind(tasks,t.id)).map(t=>t.id))};
}
const namesOf=(id:string):string[]|null=>{const d=own?.devices.find(x=>x.id===id);return d&&id!==own!.here?[...labelKinds(d.label),'device:'+id]:null;};
const unblocking=(w:Workspace,focus:ReadonlySet<string>|null):NextCandidate[]=>unblockWalk(w).filter(u=>u.task.state!=='blocked'&&(!focus||focus.has(u.task.id))).map(u=>({task:u.task,reason:'priority' as const,mode:`${u.kind==='review'?'Waits in Review':'Asks you'}: unblocks ${work(u.work)} of agent work`}));
// Next's device modes (next-mode.ts), on what Next offers here, in its order. Only: what needs this device, by its own or an
// inherited need, which this device meets; a task any device can do is left out. Before leaving with X: what this device
// can do and X cannot, first what blocks work X can do, by the place in Priority order of the first task it unblocks, then
// its own place; then the rest as Next orders them. "Blocks": X's task, open and doable on X, lists it in its dependencies
// ("Needs first"), directly or through a chain of open tasks that do. A mode naming a device no longer on the account
// offers everything.
export function inMode(core:NativePriorityCore,w:Workspace,list:readonly NextCandidate[],here:readonly string[],mode:NextMode=nextMode()):NextCandidate[]{
  const needs=deviceNeeds(w);
  if(mode.kind==='only')return list.filter(c=>{const n=needs(c.task);return n.length>0&&doableHere(n,here);});
  const device=mode.kind==='before'?mode.device:'',there=namesOf(device);
  if(!there)return [...list];
  const name=deviceName(w,device)!,rank=new Map(nativePriorityTasks(core,w).map((t,i)=>[t.id,i])),dependents=new Map<string,Task[]>();
  for(const t of w.tasks)if(t.state==='open'||t.state==='blocked')for(const d of new Set(t.dependencies)){const l=dependents.get(d);if(l)l.push(t);else dependents.set(d,[t]);}
  const unblocks=(t:Task):Task[]=>{const seen=new Set([t.id]),out:Task[]=[],queue=[t];for(let q=queue.shift();q;q=queue.shift())for(const u of dependents.get(q.id)??[])if(!seen.has(u.id)){seen.add(u.id);queue.push(u);if(doableHere(needs(u),there))out.push(u);}return out;};
  const away=list.filter(c=>!doableHere(needs(c.task),there)).map(c=>{const u=unblocks(c.task);return{c,u:u.length,first:Math.min(...u.map(x=>rank.get(x.id)??Infinity)),own:rank.get(c.task.id)??Infinity};});
  const first=away.filter(x=>x.u).sort((a,b)=>a.first-b.first||a.own-b.own);
  return[...first.map(({c,u})=>({...c,mode:`Unblocks ${u} task${u===1?'':'s'} for ${name}`})),...away.filter(x=>!x.u).map(({c})=>({...c,mode:`Cannot be done on ${name}`}))];
}
const knownWork=(w:Workspace,unkept:ReadonlySet<string>)=>{const minutes=workOf(w),{points}=meetingWaits(w);return(t:Task):number=>unkept.has(t.id)||deferredAsk(t)||points.has(t.id)?0:minutes(t);};
// Exact values as whole numbers at one scale, so comparing them never rescales.
const oneScale=(values:readonly Exact[]):number=>values.reduce((a,v)=>Math.max(a,v.s),0);
const atOneScale=(values:readonly Exact[]):bigint[]=>{const scale=oneScale(values);return values.map(v=>v.m*10n**BigInt(scale-v.s));};
type Judged={w:Workspace;minute:number;strategy:Strategy;margin:DeadlineMargin;unkept:string;importance:bigint[];scale:number;own:bigint[];slack:(i:number)=>Slack|null;needed:ReadonlyMap<string,NeededBy>;rise:ReadonlyMap<number,Rise>;total:(i:number)=>bigint;pressed:(i:number)=>boolean;gives:(i:number)=>boolean;counts:(i:number)=>boolean;status:(i:number)=>number;texts?:string[];figures:Map<number,string>};
let lastJudged:Judged|undefined;
function judged(w:Workspace,now:number,unkept:ReadonlySet<string>,margin:DeadlineMargin=currentStrategy().deadlineMargin):Judged{
  const minute=Math.floor(now/60000)*60000,strategy=strategyFor(w),key=[...unkept].sort().join();
  if(lastJudged?.w===w&&lastJudged.minute===minute&&lastJudged.strategy===strategy&&lastJudged.margin===margin&&lastJudged.unkept===key)return lastJudged;
  const{contexts,rules}=contextPlan(w,minute,strategy),needed=neededWork(w),tenths=(i:number):bigint=>{const effect=rules.get(contexts[i].id)?.effect;return BigInt(effect===undefined||effect==='off'?10:EFFECT_TENTHS[effect]);};
  const ranked=importances(w.tasks,strategy.priorityRanking);
  const importance=atOneScale(ranked).map((v,i)=>v*tenths(i)),slack=slacks(w,minute,strategy.workingHours,needed,unkept,knownWork(w,unkept),margin),holds=heldUntil(w),alone=(i:number)=>priorityOf(importance[i],slack(i));
  const counts=(i:number):boolean=>{const t=w.tasks[i];return !closed(t)&&t.archivedAt===undefined&&!unkept.has(t.id);},gives=(i:number):boolean=>holds(w.tasks[i])<=minute&&(rules.get(contexts[i].id)?.effect!=='off'||slack(i)?.urgency===URGENCY_MAX);
  const rise=rises(w,alone,counts,gives),pressing=new Map<number,boolean>();
  // Out of time by itself, or by the task it takes its highest from, however far along.
  const pressed=(i:number):boolean=>{const path=new Set<number>();let at:number|undefined=i;while(at!==undefined&&!pressing.has(at)&&slack(at)?.urgency!==URGENCY_MAX&&!path.has(at)){path.add(at);at=rise.get(at)?.from;}const is=at!==undefined&&(pressing.get(at)??slack(at)?.urgency===URGENCY_MAX);for(const x of path)pressing.set(x,is);return is;};
  return lastJudged={w,minute,strategy,margin,unkept:key,importance,scale:oneScale(ranked)+1,own:atOneScale(w.tasks.map(t=>exact(t.priority as string))),slack,needed,rise,total:i=>alone(i)+(rise.get(i)?.by??0n),pressed,gives,counts,status:i=>Number(tenths(i))/10,figures:new Map()};
}
// Each task's Priority as Next compares it (decimalOrder), from the same working out; null outside decimal workspaces.
export function priorities(w:Workspace,now:number,unkept:ReadonlySet<string>,margin:DeadlineMargin=currentStrategy().deadlineMargin):((i:number)=>bigint)|null{
  return w.priorityPolicy==='decimal-v1'?judged(w,now,unkept,margin).total:null;
}
// Each task's own Priority as shown, and with what it takes from the task that waits for it, whose own flag shows that same number: so every
// sum on screen adds up. Worked out along the chain, the far end first.
const plusFigure=(own:string,taken:string):string=>{const n=Number(own)+Number(taken);return String(Number(n.toPrecision(Math.max(4,Math.min(21,n<1?0:Math.floor(Math.log10(n))+1)))));};
function figureOf(w:Workspace,j:Judged,i:number):string{
  j.texts??=rankingTexts(w.tasks,j.strategy.priorityRanking);
  const path:number[]=[],seen=new Set<number>();let at:number|undefined=i;
  while(at!==undefined&&!j.figures.has(at)&&!seen.has(at)){path.push(at);seen.add(at);at=j.rise.get(at)?.from;}
  let taken=at===undefined?undefined:j.figures.get(at);
  for(const x of path.reverse()){const own=shownSum(j.texts[x],j.status(x),j.slack(x)?.urgency??1).priority;taken=taken===undefined?own:plusFigure(own,taken);j.figures.set(x,taken);}
  return j.figures.get(i)!;
}
const riseOf=(w:Workspace,j:Judged,i:number):Pick<NextCandidate,'rise'>=>{const r=j.rise.get(i);return r?{rise:{from:w.tasks[r.from],figure:()=>figureOf(w,j,r.from)}}:{};};
// A quick win is the core's: not delegated, a known estimate under quick minutes, not set aside, and not in an Off context
// unless urgent. It says 'quick' unless it is rushed, when the deadline is the reason to give.
function decimalOrder(w:Workspace,list:NextCandidate[],indices:readonly number[],rows:readonly(readonly number[])[],now:number,quick:number,unkept:ReadonlySet<string>,margin:DeadlineMargin,asks:ReadonlySet<number>):NextCandidate[]{
  const j=judged(w,now,unkept,margin),{importance,scale,own,slack}=j,held=heldUp(w,j.total,asks),outline=outlinePlaces(w.tasks),holds=heldUntil(w);
  return orderOffers(list.map((c,k):[NextCandidate,Offer]=>{
    // A question counts for the most that it holds up (blockers.ts heldUp).
    const i=indices[k],by=held.get(i)??i,row=rows[i],s=slack(by),known=s&&!s.unknown?s:null,urgency=s?.urgency??1,rushed=by===i&&!!importance[i]&&(known?rushedBy(known):!row[11]&&c.reason!=='priority');
    const o:Offer={importance:importance[by],own:own[by],priority:j.total(by),pressed:j.pressed(by),urgency,finish:s?latestFinish(s):Infinity,quick:!asks.has(i)&&row[21]===0&&row[11]===1&&row[10]<quick&&(row[14]!==CONTEXT_OFF||c.reason!=='priority')&&holds(c.task)<=now,off:rows[by][14]===CONTEXT_OFF,blocking:row[20]===1,answered:fresh(c.answered),live:!!c.answered?.live,delegated:row[21]===1,outline:outline[i]};
    return[{...c,...(o.quick&&!rushed?{reason:'quick'}:{}),...(known&&by===i?{slack:known}:{}),...(rushed?{rushed}:{}),urgency,placed:o.priority,importance:{m:importance[by],s:scale},...(by!==i?{over:w.tasks[by]}:{}),...riseOf(w,j,by)},o];
  })).map(([c,band])=>{c.band=band;return c;});
}
export function nextOverload(w:Workspace,now:number,unkept:ReadonlySet<string>=new Set(),conversation:NextConversation=NO_CONVERSATION):Overload|null{
  if(w.priorityPolicy!=='decimal-v1'){lastJudged=undefined;return null;}
  const{importance,needed,counts,gives}=judged(w,now,unkept),known=knownWork(w,unkept),own=ownersWork(w,conversation,now);
  // Which to miss is by Importance alone, so what an important task needs first is as hard to give up as that task.
  const rise=rises(w,i=>importance[i],counts,gives),weights=importance.map((v,i)=>v+(rise.get(i)?.by??0n));
  const over=overload(w,now,strategyFor(w).workingHours,needed,unkept,weights,t=>own(t)?known(t):0);
  if(!over)return null;
  const unsized=unestimated(w,now,unkept,own).filter(u=>u.at<=over.at).map(u=>u.task);return{...over,unknown:unsized.length,unsized};
}
export function nextUnestimated(w:Workspace,now:number,unkept:ReadonlySet<string>=new Set(),conversation:NextConversation=NO_CONVERSATION):Task[]{
  if(w.priorityPolicy!=='decimal-v1')return [];
  return unestimated(w,now,unkept,ownersWork(w,conversation,now)).map(u=>u.task);
}
function ownersWork(w:Workspace,conversation:NextConversation,now:number):(t:Task)=>boolean{
  const{delegated,read,free}=delegatedTasks(w,conversation,now);return t=>t.state!=='blocked'&&(!delegated.has(t.id)||read.has(t.id))&&(free.has(t.id)||!conversation.working?.has(t.id))&&!assignedAway(w,t);
}
// "Won’t all fit by Fri 17:00 (9 h of work, 6 h left). Will miss: Tidy slides, then Book the room and 2 more (1 more has no estimate)"
export function overloadText({at,work,left,miss,unknown}:Overload,now=Date.now(),locale?:string):string{
  const names=miss.slice(0,2).map(t=>t.title.trim().split('\n')[0]||'Untitled task'),more=miss.length-names.length;
  return `Won’t all fit by ${moment(at,now,locale,'today')} (${span(work)} of work, ${span(left)} left). Will miss: ${names.join(', then ')}${more?` and ${more} more`:''}${unknown?` (${unknown} more ${unknown===1?'has':'have'} no estimate)`:''}`;
}
// The notice's words after its bold count: "**3 tasks** with deadlines have no estimate. Estimate them so Next can protect the deadlines."
export const unestimatedText=(count:number):[string,string]=>count===1?['1 task','with a deadline has no estimate. Estimate it so Next can protect the deadline.']:[`${count} tasks`,'with deadlines have no estimate. Estimate them so Next can protect the deadlines.'];
const warnDate=(c:NextCandidate,needed:ReadonlyMap<string,NeededBy>,unkept:ReadonlySet<string>):number|null=>c.needed?.at??(unkept.has(c.task.id)?null:effectiveDeadline(c.deadlineFrom??c.task,needed).due);
export const urgentElsewhere=(...asked:Parameters<typeof readUrgent>):NextCandidate[]=>sharing(()=>readUrgent(...asked));
function readUrgent(core:NextCore,w:Workspace,deviceDrafts:Iterable<string>,now:number,unkept:ReadonlySet<string>,margin:DeadlineMargin,conversation:NextConversation,here=hereNames(),place:string|null=activePlace(w)):NextCandidate[]{
  const needs=deviceNeeds(w),atPlace=placeNeeds(w),needed=neededWork(w),day=new Date(now),dayEnd=new Date(day.getFullYear(),day.getMonth(),day.getDate()+1).getTime();
  const all=nextCandidates(core,w,deviceDrafts,now,0,0,unkept,margin,conversation,null,false,null),found=all.flatMap(c=>{
    // A Deny message nobody checked (Answered.unchecked) is warned about outside the focus, as a deadline is.
    const unchecked=c.answered?.unchecked===true&&!!focusIds&&!focusIds.has(c.task.id);
    if(c.answered?.needs&&!c.answered.live&&!doableHere(needs(c.task),here))return[{c,at:warnDate(c,needed,unkept)??c.answered.at}];
    if(c.answered&&!unchecked||doableHere(needs(c.task),here)&&doableAt(atPlace(c.task),place)&&(!focusIds||focusIds.has(c.task.id)))return [];
    const due=warnDate(c,needed,unkept);return unchecked||c.reason!=='priority'||c.rushed||due!==null&&due<dayEnd?[{c,at:due??-Infinity}]:[];
  });
  const carried=new Set(all.flatMap(c=>c.deadlineFrom?[c.deadlineFrom.id]:[]));
  return[...found,...putOffOverdue(core,w,deviceDrafts,now,unkept,margin,conversation,needed,dayEnd,carried)].sort((a,b)=>a.at-b.at).map(x=>x.c);
}
function putOffOverdue(core:NextCore,w:Workspace,deviceDrafts:Iterable<string>,now:number,unkept:ReadonlySet<string>,margin:DeadlineMargin,conversation:NextConversation,needed:ReadonlyMap<string,NeededBy>,dayEnd:number,carried:ReadonlySet<string>):{c:NextCandidate;at:number}[]{
  const waits=nextWaits(core,w,deviceDrafts,now,0,unkept,margin,conversation,null,null),byId=new Map(w.tasks.map(t=>[t.id,t])),hold=heldUntil(w);
  return w.tasks.flatMap(t=>{
    if(waits.get(t.id)!=='held'||t.state!=='open'||unkept.has(t.id)||assignedAway(w,t)||hold(t)<dayEnd)return [];
    let due:number=Infinity,from:Task|undefined;
    for(let p:Task|undefined=t,steps=0;p&&steps<=w.tasks.length;p=p.parent===null?undefined:byId.get(p.parent),steps++){
      if(p.state==='done'||p.state==='dropped')break;
      const at=resolveTaskDates(p).value;if(at!==null&&at<due){due=at;from=p===t?undefined:p;}
    }
    const derived=needed.get(t.id),own=derived&&derived.at<due?derived:undefined;if(own)due=own.at;
    if(!own&&from&&carried.has(from.id)&&!((resolveTaskDates(t).value??Infinity)<now))return [];
    return due<now?[{c:{task:t,reason:'overdue' as const,setAside:hold(t),...own?{needed:own}:from?{deadlineFrom:from}:{}},at:due}]:[];
  });
}
// Next's warning while one applies: "Needs a Mac, due today 17:00: Send the board pack", or "Needs Study Mac, …" for a task
// tied to one device, and how many more there are. A deadline not the task's own names its task, as the reason line does:
// "Set aside until 4 Mar 13:45, overdue since Fri 16:00, from Website: …", or "… for Send the board pack" for one it is needed by.
export function elsewhereText(w:Workspace,urgent:readonly NextCandidate[],now=Date.now(),locale?:string):string{
  const c=urgent[0],devices=deviceNeeds(w)(c.task),where=placeNeeds(w)(c.task),here=hereNames(),byPlace=where.length>0&&(!devices.length||here!==null&&doableHere(devices,here)),{due,needed}=c.needed?{due:c.needed.at,needed:c.needed}:effectiveDeadline(c.deadlineFrom??c.task,neededBy(w)),soft=!needed&&resolveTaskDates(c.deadlineFrom??c.task).kind==='softTarget',more=urgent.length-1;
  const name=(t:Task)=>t.title.trim().split('\n')[0]||'Untitled task',source=needed?` for ${name(needed.for)}`:c.deadlineFrom?`, from ${name(c.deadlineFrom)}`:'';
  const when=c.answered?.needs&&(due===null||due>=now)?`and ${c.answered.agent} needs an answer`:`${due===null?soft?'past target':'overdue':due<now?`${soft?'past target':'overdue'} since ${moment(due,now,locale)}`:`${soft?'target':'due'} ${moment(due,now,locale,'today')}`}${source}`;
  if(c.setAside!==undefined)return `Set aside until ${moment(c.setAside,now,locale)}, ${when}: ${name(c.task)}${more?` · ${more} more urgent`:''}`;
  const outside=focusIds&&!focusIds.has(c.task.id)&&doableHere(devices,here)&&doableAt(where,activePlace(w));
  if(c.answered?.unchecked)return `${outside?'Outside your focus, nobody':'Nobody'} checked this: ${name(c.task)}${more?` · ${more} more urgent`:''}`;
  return `${outside?'Outside your focus':`Needs ${byPlace?placeNeedText(w,where):needText(devices,w)}`}${c.answered?.needs&&(due===null||due>=now)?' ':', '}${when}: ${name(c.task)}${more?` · ${more} more urgent ${outside?`${more===1?'task':'tasks'} outside your focus`:`${more===1?'task needs':'tasks need'} another ${byPlace?'place':'device'}`}`:''}`;
}
export type NextWait='done'|'abandoned'|'steps'|'agent'|'theirs'|'reply'|'time'|'blocked'|'held'|'device'|'place'|'deny'|'review';
const NEXT_WAITS:readonly(NextWait|null)[]=[null,'done','abandoned','steps','agent','reply','time','blocked','held'];
const NEXT_WORDS=22;
// Why My next task leaves each task out, from the same Rust rule; offered tasks are absent.
// Pass the same now, available, unkept, margin and conversation as nextCandidates.
export function nextWaits(core:NextCore,w:Workspace,deviceDrafts:Iterable<string>=[],now=Date.now(),available=0,unkept:ReadonlySet<string>=new Set(),margin=currentStrategy().deadlineMargin,conversation:NextConversation=NO_CONVERSATION,here=hereNames(),place:string|null=activePlace(w)):ReadonlyMap<string,NextWait>{
  return sharing(()=>once(['waits',core,w,idsKey(deviceDrafts),now,available,idsKey(unkept),margin,conversation,String(here),place,own],()=>readWaits(core,w,deviceDrafts,now,available,unkept,margin,conversation,here,place)));
}
function readWaits(core:NextCore,w:Workspace,deviceDrafts:Iterable<string>,now:number,available:number,unkept:ReadonlySet<string>,margin:DeadlineMargin,conversation:NextConversation,here:readonly string[]|null,place:string|null):Map<string,NextWait>{
  if(!w.tasks.length)return new Map();
  const talk=delegatedTasks(w,conversation,now),{n,out}=callRows(core,w,NEXT_WORDS,1,nextRows(core,w,deviceDrafts,now,unkept,conversation,margin),(p,o)=>core.next_wait_reasons(p,w.tasks.length,now%0x100000000,Math.floor(now/0x100000000),available,marginWord(margin),o)),waits=new Map<string,NextWait>();
  if(n!==w.tasks.length)throw new Error('Invalid priority navigation result.');
  const needs=deviceNeeds(w),atPlace=placeNeeds(w),{meetings,points}=meetingWaits(w);
  w.tasks.forEach((t,i)=>{const said=NEXT_WAITS[out[i]],wait=said==='reply'&&!talk.asked.has(t.id)&&(meetings.has(t.id)||points.has(t.id))?'held':said;if(wait===undefined)throw new Error('Invalid priority navigation result.');if(wait==='agent'&&agentsOwn(t)&&!conversation.working?.has(t.id))waits.set(t.id,talk.asked.has(t.id)?'reply':'theirs');else if(wait)waits.set(t.id,wait==='reply'&&talk.finished.has(t.id)||(wait==='reply'||wait==='agent')&&conversation.awaiting?.has(t.id)?'review':wait==='reply'&&talk.resting.has(t.id)&&!talk.asked.has(t.id)?'deny':wait);else if(!talk.answered.get(t.id)?.live&&!doableHere(needs(t),here))waits.set(t.id,'device');else if(!talk.answered.get(t.id)?.live&&!doableAt(atPlace(t),place))waits.set(t.id,'place');});
  for(const i of questions(w,talk,now)){const t=w.tasks[i],live=talk.answered.get(t.id)?.live;if(!live&&!doableHere(needs(t),here))waits.set(t.id,'device');else waits.delete(t.id);}
  return waits;
}
export const work=(minutes:number):string=>minutes<60?`${minutes} min`:`${Math.round(minutes/60)} h`;
// Exact, for working time: "45 min", "3 h", "2 h 30 min".
export const span=(minutes:number):string=>minutes<60?`${minutes} min`:`${Math.floor(minutes/60)} h${minutes%60?` ${minutes%60} min`:''}`;
// The "why this task" line for My next task; available is the Time available it was chosen with.
const priorityText=(priority:number|string):string=>{const label=priorityLabel(priority);return label.startsWith('Importance ')?label:`Importance ${label}`;};
export function nextReasonText(candidate:NextCandidate,now=Date.now(),locale?:string,available=0):string{
  if(candidate.steps==='meeting'&&isMeeting(candidate.task))return meetingTime(candidate.task)>now?'Meeting soon: send the agenda':'Meeting over: press Meeting done';
  const{steps,answered}=candidate,why=steps==='answer'?answeredText(answered!):steps==='draft'?'Your draft is here':steps==='done'?'All its steps are done':steps==='message'?'A message for you':candidate.waited!==undefined?`No answer to your message for ${work(Math.max(1,Math.floor(candidate.waited/60000)))}`:'';
  const text=why?`${why} · ${reasonText({...candidate,answered:undefined},now,locale,available)}`:reasonText(candidate,now,locale,available),hold=candidate.task.holdUntil;
  const own=candidate.review===undefined?'':reviewText(candidate.review,now,locale);
  const line=own?candidate.reason==='priority'&&!candidate.slack&&!why?own:`${own} · ${text}`:hold>now&&!answered?.needs?`Put off until ${moment(hold,now,locale)}, but ${text[0].toLowerCase()}${text.slice(1)}`:text;
  const first=candidate.mode??candidate.unblocks?.(),said=candidate.closed?`${line} · ${candidate.closed.agent}: “${candidate.closed.text}”`:line;return first?`${first} · ${said}`:said;
}
const answeredText=(a:Answered):string=>a.unchecked?'Nobody checked this':`${a.agent} ${a.denial?'says your Deny is wrong':a.needs?`needs an answer${a.text?`: ${a.text}`:''}`:'answered'}${a.live?' · live':''}`;
function reasonText(candidate:NextCandidate,now:number,locale:string|undefined,available:number):string{
  const{task:t,reason,from,needed,deadlineFrom,scheduled,left,answered,slack}=candidate,settled=slack?!rushedBy(slack)&&reason!=='quick':reason==='priority';
  if(answered?.needs&&!answered.live&&!settled)return `${answeredText(answered)} · ${reasonText({...candidate,answered:undefined},now,locale,available)}`;
  if(answered?.live&&(reason==='quick'||settled))return `${answered.agent} answered · live`;
  if(reason==='quick')return `Quick win, about ${work(t.estimate)} of work`;
  if(reason==='needed-by'||reason==='needed-overdue'){if(!needed)throw new Error('Invalid priority navigation result.');return `${reason==='needed-by'?`Needed by ${moment(needed.at,now,locale,'today')}`:`Overdue since ${moment(needed.at,now,locale)}`} for ${needed.for.title}`;}
  if(settled&&answered)return `${answeredText(answered)} · ${priorityText(t.priority===NO_PRIORITY&&from?from.priority:t.priority)}`;
  if(slack&&reason!=='overdue'&&reason!=='overdue-longer'){const soft=!slack.needed&&resolveTaskDates(slack.from??t).kind==='softTarget';return `${(!slack.from)&&!slack.needed&&t.holdUntil<=now?'':`${soft?'Target':'Due'} ${moment(slack.at,now,locale,'today')}${slack.from?`, from ${slack.from.title}`:slack.needed?` for ${slack.needed.for.title}`:''} · `}${span(slack.work)} of work, ${noSlack(slack)?slack.left?`only ${span(slack.left)} left`:'no working time left':`${span(slack.left)} of working time left${rushedBy(slack)?' · start now to finish with time to spare':''}`}`;}
  if(reason==='priority'&&scheduled)return ruleReason(scheduled.context,scheduled.rule,typeof t.priority==='string');
  if(reason==='priority')return t.priority!==NO_PRIORITY?priorityText(t.priority):from?`${priorityText(from.priority)}, from ${from.title}`:'No importance set; first in your outline';
  const{kind,value}=resolveTaskDates(deadlineFrom??t),soft=kind==='softTarget',above=deadlineFrom?`, from ${deadlineFrom.title}`:'';
  if(value===null)return soft?'Past target':'Overdue';
  if(reason==='overdue'||reason==='overdue-longer'){const since=`${soft?'Past target':'Overdue'} since ${moment(value,now,locale)}${above}`;return reason==='overdue'?since:`${since}, so offered although it takes about ${work(t.estimate)}, longer than the ${work(available)} you have`;}
  const when=`${soft?'Target':'Due'} ${moment(value,now,locale,'today')}${above}`;
  if(reason==='due-today')return when;
  if(reason==='start-soon')return `${when} · start now to finish with time to spare`;
  // Inside its work (walk-through 3, M-a): how late the work left finishes if started now, in whole minutes as the core counts them.
  const minutes=left??t.estimate,late=Math.floor(now/60000)+minutes-Math.floor(value/60000);
  return `${when} · about ${work(minutes)} of work${left!==undefined?' left':''}, ${late>0?`so about ${work(late)} late`:'start now to finish in time'}`;
}
const figures=(n:number):string=>String(Number(n.toPrecision(4)));
// An Urgency in few figures: 1.03, 3.4, 39, 355; 1000 only when it is all of it.
const urgencyFigure=(n:number):string=>n===URGENCY_MAX?String(n):n<1.1?String(Number(n.toFixed(2))):n<9.95?String(Number(n.toFixed(1))):String(Math.min(URGENCY_MAX-1,Math.round(n)));
// A Priority: as exact as the Importance while Urgency is 1, else in as few figures as Urgency.
const priorityFigure=(n:number,urgency:number):string=>urgency===1?figures(n):n<9.95?String(Number(n.toPrecision(2))):figures(Math.round(n));
export function shownSum(importance:string,status:number,urgency:number):{importance:string;urgency:string;priority:string}{
  const product=(i:number,u:number)=>Math.min(Number.MAX_VALUE,i*status*u),exactly=Number(importance);
  const same=status===1&&urgency===1,say=(n:number)=>priorityFigure(n,urgency),priority=same?shownImportance(importance):say(product(exactly,urgency));
  if(same)return{importance:priority,urgency:'1',priority};
  const least=urgencyFigure(urgency),first=least.split('.')[1]?.length??0;
  for(let digits=4;;digits++){
    const spelt=digits===4?shownImportance(importance):digits<16&&exactly<1e16?String(Number(exactly.toPrecision(digits))):importance;
    for(let places=first;places<=6;places++){
      const text=places===first?least:String(Number(urgency.toFixed(places))),u=Number(text);
      if(urgency<URGENCY_MAX&&u>=URGENCY_MAX)continue;
      if(say(product(Number(spelt),u))===priority&&say(product(exactly,u))===priority)return{importance:spelt,urgency:text,priority};
    }
    if(digits===16)return{importance:spelt,urgency:String(urgency),priority};
  }
}
const titled=(t:Task):string=>`“${t.title.trim().split('\n')[0]||'Untitled task'}”`;
const sumOf=(f:PriorityFactors)=>shownSum(f.importance,f.status,f.urgency);
export function priorityWhy(c:NextCandidate,escalated?:string):string{
  if(!c.importance)return '';
  const sum=shownSum(spell(c.importance),1,c.urgency??1),shown=`Importance ${sum.importance}${c.over?` (from ${titled(c.over)}, which waits for your answer)`:''}`,taken=c.rise?.figure();
  if(c.chain)return `${shown} · In a focus, what holds up the most work comes first: ${span(c.chain)} can only start after this`;
  const terms=`${shown} × Urgency ${sum.urgency} = ${taken===undefined?`Priority ${sum.priority}`:`${sum.priority}, + ${taken} from ${titled(c.rise!.from)}, ${c.over?`which ${titled(c.over)} blocks`:'which this blocks'} = Priority ${plusFigure(sum.priority,taken)}`}`;
  if(escalated)return `${terms} · ${escalated} hasn’t answered: ${focusIds?'placed by the work that waits on it':'before tasks of the same or lower Priority'}`;
  if(c.band==='quick')return `${terms} · Quick win: before higher Priorities while Quick wins first is on`;
  return c.band==='live'?`${terms} · ${c.answered!.agent} answered, and you set ! there: before higher Priorities`:terms;
}
// The same for a task Next brings forward as an escalation (nextReady), which its own order may not offer at all.
export function escalationWhy(w:Workspace,id:string,agent:string,now=Date.now(),unkept:ReadonlySet<string>=new Set()):string{
  const i=w.priorityPolicy==='decimal-v1'?w.tasks.findIndex(t=>t.id===id):-1;if(i<0)return '';
  const j=judged(w,now,unkept),{importance,scale,slack}=j;
  return priorityWhy({task:w.tasks[i],reason:'priority',importance:{m:importance[i],s:scale},...riseOf(w,j,i),urgency:slack(i)?.urgency??1},agent);
}
export type PriorityFactors={importance:string;rise?:{from:Task;figure:string;waiter:Task;blocker:Task;over?:Task};rank:bigint;pressed:boolean;status:number;rule?:{context:Task;rule:ScheduleRule};urgency:number;deadline?:{at:number;left:number;day:number;passed:boolean;from?:Task;needed?:Task};priority:number};
export function priorityFactors(w:Workspace,id:string,now=Date.now(),unkept:ReadonlySet<string>=new Set()):PriorityFactors|null{
  const i=w.priorityPolicy==='decimal-v1'?w.tasks.findIndex(t=>t.id===id):-1;if(i<0)return null;
  const j=judged(w,now,unkept),{strategy,slack,rise}=j,{contexts,rules}=contextPlan(w,Math.floor(now/60000)*60000,strategy),rule=rules.get(contexts[i].id),context=contexts[i],r=rise.get(i);
  const importance=(j.texts??=rankingTexts(w.tasks,strategy.priorityRanking))[i],status=j.status(i),s=slack(i),urgency=s?.urgency??1,own=Number(importance)*status*urgency;
  return{importance,...(r?{rise:{from:w.tasks[r.from],figure:figureOf(w,j,r.from),waiter:w.tasks[r.waiter],blocker:w.tasks[r.blocker],...(r.blocker===i?{}:{over:w.tasks[r.blocker]})}}:{}),rank:j.total(i),pressed:j.pressed(i),status,...(rule?{rule:{context,rule}}:{}),urgency,...(s?{deadline:{at:latestFinish(s),left:s.left,day:urgencyDay(strategy.workingHours),passed:latestFinish(s)<=now,...(s.from?{from:s.from}:{}),...(s.needed?{needed:s.needed.for}:{})}}:{}),priority:Math.min(Number.MAX_VALUE,own+(r?Number(r.by)/10**(j.scale+12):0))};
}
export function agentOrder(w:Workspace,visible:ReadonlySet<string>,now=Date.now()):{task:string}[]{
  if(w.priorityPolicy!=='decimal-v1')return [];
  const{total}=judged(w,now,new Set()),values=importances(w.tasks,strategyFor(w).priorityRanking),by=atOneScale(values),mine=w.tasks.flatMap((t,i)=>visible.has(t.id)&&(t.state==='open'||t.state==='blocked')&&agentOf(taskAssignee(t))!==null?[i]:[]);
  const place=outlinePlaces(w.tasks),sorted=(v:(i:number)=>bigint)=>[...mine].sort((a,b)=>v(a)===v(b)?place[a]-place[b]:v(b)>v(a)?1:-1).map(i=>w.tasks[i].id),order=sorted(total);
  return order.join()===sorted(i=>by[i]).join()?[]:order.map(task=>({task}));
}
// The Urgency factor as the trail shows it, and the Priority itself: the Importance, exactly as the trail spells it, while nothing
// else multiplies it.
export const urgencyFigures=(f:PriorityFactors):string=>sumOf(f).urgency;
export const importanceFigures=(f:PriorityFactors):string=>sumOf(f).importance;
// What the three multiply to, and that with what it takes from the task that waits for it.
export const ownFigures=(f:PriorityFactors):string=>sumOf(f).priority;
export const priorityFigures=(f:PriorityFactors):string=>f.rise?plusFigure(ownFigures(f),f.rise.figure):ownFigures(f);
export const waitsWords=(f:PriorityFactors):string=>`which ${f.rise!.over?titled(f.rise!.over):'this'} blocks`;
type SumTerm={name:'Schedule'|'Importance'|'Urgency';figure:string};
export const sumTerms=(f:PriorityFactors):SumTerm[]=>[...(f.status===1?[]:[{name:'Schedule' as const,figure:String(f.status)}]),{name:'Importance',figure:importanceFigures(f)},{name:'Urgency',figure:urgencyFigures(f)}];
export const sumText=(f:PriorityFactors):string=>`${sumTerms(f).map(t=>t.figure).join(' × ')} = ${f.rise?`${ownFigures(f)} + ${f.rise.figure} from ${titled(f.rise.from)} = `:''}${priorityFigures(f)}${f.rule?.rule.effect==='off'?' · Off':''}`;
// The same in at most three characters, to fit inside the flag: 21, 3.6, .04, 12k, .5M; past thousands of billions its power of ten, e26.
export function flagFigure(f:PriorityFactors):string{
  const n=f.status===1&&f.urgency===1&&!f.rise?Number(f.importance):f.priority;
  if(n<9.95)return String(Number(n.toFixed(n<.995?2:1))).replace(/^0\./,'.');
  for(const[i,unit]of['','k','M','B','T'].entries()){
    const x=n/1000**i;
    if(x<.995)return x.toFixed(1).replace(/^0/,'').replace('1.0','1')+unit;
    if(x<(i?99.5:999.5))return Math.round(x)+unit;
  }
  return `e${Math.min(99,Math.floor(Math.log10(n)))}`;
}
// "Urgency ×39: about a working day left. It rises to ×1000 as time runs out."
export function urgencyTip(f:PriorityFactors):string{
  if(!f.deadline)return 'Urgency 1: no deadline';
  const{left,day,passed}=f.deadline,days=Math.round(left/day);
  if(f.urgency===URGENCY_MAX)return `Urgency ×${URGENCY_MAX}, the most it can be: ${passed?'its deadline has passed':'no time to spare before its deadline'}.`;
  return `Urgency ×${urgencyFigures(f)}: ${left<60?`${left} min`:left<day*.75?`about ${Math.round(left/60)} h`:days<2?'about a working day':`about ${days} working days`} left. It rises to ×${URGENCY_MAX} as time runs out.`;
}
// "Priority 126: schedule 1.5 × importance 2 × urgency 42", every factor Next multiplies, and what it adds, then what changes its place in Next.
export function priorityTip(f:PriorityFactors):string{
  const off=f.rule?.rule.effect==='off'?`. ${ruleReason(f.rule.context,f.rule.rule,true)}`:'';
  return `Priority ${priorityFigures(f)}: schedule ${f.status} × importance ${importanceFigures(f)} × urgency ${urgencyFigures(f)}${f.rise?` = ${ownFigures(f)}, + ${f.rise.figure} from ${titled(f.rise.from)}, ${waitsWords(f)}`:''}${off}`;
}
const ordinal=(n:number):string=>{const tens=n%100,suffix=tens>10&&tens<14?'th':['th','st','nd','rd'][n%10]??'th';return n+suffix;};
// The card heading for a task My next task offers: the first is "Your next task", later presses say where you are.
export function nextPlace(rank:number,count:number):string{return rank===0?'Your next task':`${ordinal(rank+1)} of ${count} tasks ready`;}

export class PriorityActivation {
  private last:{id:string;at:number;view:string}|null=null;
  choose(candidates:readonly Task[],selected:string|null,view:string,now=Date.now()):Task|null{
    let next=candidates[0];if(!next)return null;
    const last=this.last;
    if(last&&last.view===view&&selected===last.id&&now>=last.at&&now-last.at<=3000){const index=candidates.findIndex(t=>t.id===last.id);if(index>=0)next=candidates[(index+1)%candidates.length];}
    this.last={id:next.id,at:now,view};return next;
  }
}

const closed=(t:Task):boolean=>t.state==='done'||t.state==='dropped';
// Next offers only leaves, so an open parent whose every step is closed never comes up.
// When Next is empty the app asks about these parents instead; the Next policy is unchanged.
// A parent whose steps are all done is offered for closing only inside a focus, as every other way into a task is (focusIds), and,
// given core, only inside Next's mode as nextCandidates applies it: Unblock agents, or a device mode where this device can tell.
// Outside them, Next says the limit leaves nothing ready instead of offering an unrelated parent as the next task.
export function finishedParents(w:Workspace,now=Date.now(),core?:NativePriorityCore,here=hereNames(),mode:NextMode=nextMode()):Task[]{
  const list=allFinishedParents(w,now).filter(t=>!focusIds||focusIds.has(t.id));
  if(!core||mode.kind==='all')return list;
  if(mode.kind==='unblock'){const asked=new Set(unblockWalk(w).map(u=>u.task.id));return list.filter(t=>asked.has(t.id));}
  return here===null?list:inMode(core,w,list.map(task=>({task,reason:'priority' as const})),here,mode).map(c=>c.task);
}
function allFinishedParents(w:Workspace,now=Date.now()):Task[]{
  const byId=new Map(w.tasks.map(t=>[t.id,t])),parents=new Set<string>(),openBelow=new Set<string>();
  for(const t of w.tasks){
    if(t.parent!==null)parents.add(t.parent);
    if(!closed(t))for(let p=t.parent;p!==null&&!openBelow.has(p);p=byId.get(p)?.parent??null)openBelow.add(p);
  }
  return w.tasks.filter(t=>t.state==='open'&&!isMeeting(t)&&t.completable!==false&&t.archivedAt===undefined&&t.holdUntil<=now&&!assignedAway(w,t)&&parents.has(t.id)&&!openBelow.has(t.id)).sort((a,b)=>typeof a.priority==='string'?compareDecimal(b.priority as string,a.priority):(a.priority as number)-(b.priority as number));
}
// The done steps directly under a parent, most recently completed first, so the offer to complete it shows what was finished.
// Completion time comes from the task history, then completedAt; steps with neither keep list order, newest last-added first.
export function doneSteps(w:Workspace,parentId:string,cap=8):{steps:Task[];more:number}{
  const at=new Map<string,number>();
  for(const op of w.taskOperations??[])for(const c of op.changes)if(c.after==='done')at.set(c.taskId,Math.max(at.get(c.taskId)??0,op.at));
  const when=(t:Task)=>at.get(t.id)??(t.completedAt===undefined?0:Date.parse(t.completedAt)),all=w.tasks.filter(t=>t.parent===parentId&&t.state==='done').reverse().sort((a,b)=>when(b)-when(a));
  return{steps:all.slice(0,cap),more:Math.max(0,all.length-cap)};
}
// What this device is called in a sentence: "iPhone", or "device" where it cannot be told.
export const hereKind=(here:readonly string[]|null):string=>{const kind=here?.filter(n=>Object.hasOwn(DEVICES,n)).at(-1);return kind?DEVICES[kind]:'device';};
// waits is nextWaits for the same workspace; the message names only the waits that apply.
// When tasks wait only for time, longer is the task My next task would offer with any time available.
// here names the device in "Nothing to do on this iPhone".
export function emptyNextMessage(w:Workspace,waits:ReadonlyMap<string,NextWait>=new Map(),available=0,longer?:Task,here=hereNames(),place:string|null=activePlace(w)):string{
  if(!w.tasks.length)return 'You have no tasks yet. Add one with New task.';
  if(w.tasks.every(closed))return 'All your tasks are done. Add the next one with New task.';
  const marked=new Set(w.tasks.filter(t=>t.state==='blocked'&&waits.get(t.id)==='blocked').map(t=>t.id)),kinds=new Set([...waits].filter(([id])=>!marked.has(id)).map(([,wait])=>wait)),reply=kinds.has('reply'),agent=kinds.has('agent');
  if(marked.size&&![...kinds].some(k=>k!=='done'&&k!=='abandoned'&&k!=='steps'))return `Nothing is ready for ${'Next'}. Your open tasks are marked Blocked; unblock one when you can carry on.`;
  if(kinds.has('time')&&longer)return `Nothing fits in ${work(available)}. Your next task takes about ${work(longer.estimate)}.`;
  if(kinds.has('device')){const elsewhere=w.tasks.filter(t=>waits.get(t.id)==='device'),needs=deviceNeeds(w);return `Nothing to do on this ${hereKind(here)}. ${elsewhere.length} ${elsewhere.length===1?'task needs':'tasks need'} ${needText([...new Set(elsewhere.flatMap(needs))],w)}.`;}
  if(kinds.has('place')){const elsewhere=w.tasks.filter(t=>waits.get(t.id)==='place'),needs=placeNeeds(w),n=elsewhere.length;const at=place&&placeName(w,place);return `Nothing to do ${at?`at ${at}`:'here'}. ${n} ${n===1?'task needs':'tasks need'} ${placeNeedText(w,[...new Set(elsewhere.flatMap(needs))])}.`;}
  if(reply||agent)return `Nothing needs you right now. ${reply&&agent?'Your open tasks are waiting for a reply in their conversation, or an agent is working on them.':reply?'Your open tasks are waiting for a reply in their conversation.':'An agent is working on your open tasks.'}`;
  if(kinds.has('theirs')&&![...kinds].some(k=>k==='deny'||k==='review'||k==='blocked'||k==='held'))return 'Nothing needs you right now. What is left is an agent’s own work.';
  if(kinds.has('deny')||kinds.has('review'))return kinds.has('review')?'Nothing is ready for Next. What agents have finished waits in Review.':'Nothing needs you right now.';
  if(kinds.has('blocked'))return `Nothing is ready for ${'Next'}. Your open tasks are waiting for other tasks to be done first; open one to see which.`;
  if(kinds.has('held'))return `Nothing is ready for ${'Next'}. Your open tasks are set aside until later; open one to see until when.`;
  return `Nothing is ready for ${'Next'}. Open a task and look in More details to see why.`;
}
// Local calendar days, so "tomorrow" follows the device clock across daylight-saving changes.
const localDay=(ms:number):number=>{const d=new Date(ms);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;};
// A day and time as the reason lines say it.
export const deadlineWhen=(at:number,now=Date.now(),locale?:string):string=>moment(at,now,locale,'today');
function moment(value:number,now:number,locale:string|undefined,today=''):string{
  const days=localDay(value)-localDay(now),date=new Date(value),time=dateFormat(locale,{hour:'2-digit',minute:'2-digit'}).format(date);
  const day=days===0?today:days===1?'tomorrow':days===-1?'yesterday':Math.abs(days)<7?dateFormat(locale,{weekday:'short'}).format(date):dateFormat(locale,{day:'numeric',month:'short'}).format(date);
  return day?`${day} ${time}`:time;
}
export function shortWhen(ms:number,now:number,locale?:string,bareToday=false):string{
  const days=localDay(ms)-localDay(now),d=new Date(ms),start=new Date(now);
  const time=d.getHours()===23&&d.getMinutes()===59?'':dateFormat(locale,{hour:'2-digit',minute:'2-digit'}).format(d);
  return days===0?bareToday&&time?time:`Today ${time}`.trim():days>0&&days<7?`${dateFormat(locale,{weekday:'short'}).format(d)} ${time}`.trim():dateFormat(locale,{day:'numeric',month:'short',...(d.getFullYear()===start.getFullYear()?{}:{year:'numeric'})}).format(d);
}
function dueWhen(value:number,now:number,locale?:string):string{
  return shortWhen(value,now,locale);
  
}
export function dueLabel(t:Task,now=Date.now(),locale?:string):{text:string;overdue:boolean}|null{
  if(closed(t))return null;
  const {kind,value}=resolveTaskDates(t);if(value===null)return null;
  const prefix=kind==='softTarget'?'Target':'Due';
  if(value<now)return {text:kind==='softTarget'?'Past target':'Overdue',overdue:true};
  return {text:`${prefix} ${dueWhen(value,now,locale)}`,overdue:false};
}

export function dueOutside(core:NextCore,w:Workspace,deviceDrafts:Iterable<string>,now:number,unkept:ReadonlySet<string>,margin:DeadlineMargin,conversation:NextConversation,ids:ReadonlySet<string>,until?:number,locale?:string):{task:Task;why:string}[]{
  const due=w.tasks.flatMap(task=>{
    if(closed(task)||task.archivedAt!==undefined||ids.has(task.id))return [];
    const{kind,value}=resolveTaskDates(task),dates=[...value!==null&&kind!=='softTarget'?[{word:'Deadline',at:value}]:[],...task.softTarget!==undefined?[{word:'Target',at:task.softTarget}]:[]].filter(d=>d.at<(until??now)).sort((a,b)=>a.at-b.at);
    return dates.length?[{task,...dates[0]}]:[];
  });
  if(!due.length)return [];
  const order=new Map(nextCandidates(core,w,deviceDrafts,now,0,0,unkept,margin,conversation,null,false,null).map((c,i)=>[c.task.id,i]));
  return due.sort((a,b)=>(order.get(a.task.id)??Infinity)-(order.get(b.task.id)??Infinity)||a.at-b.at).map(({task,word,at})=>({task,why:`${word} ${shortWhen(at,now,locale).replace(/^Today/,'today')}${at<now?`, ${late(at,now)}`:''}`}));
}
const late=(at:number,now:number):string=>{
  const days=localDay(now)-localDay(at),hours=Math.floor((now-at)/3600000),minutes=Math.max(1,Math.floor((now-at)/60000)),[n,unit]=days>0?[days,'day']:hours>0?[hours,'hour']:[minutes,'minute'];
  return `${n} ${unit}${n===1?'':'s'} late`;
};
