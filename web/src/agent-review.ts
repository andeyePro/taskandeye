import type {AgentActionRecord,AgentAddedRecord,AgentChangeRecord,AgentClusterRecord,AgentCompletionRecord,AgentFillRecord} from './agent-exchange';
import {personaName,recipientOf} from './agent-exchange';
import {type AuthorityGrant,authorised,grantKind,holds,ownTask,reviews} from './agent-authority';
import {openStepsRefusal} from './blockers';
import {type CompletionCore,applyCompletion,completionPreview} from './completion';
import type {Task,Workspace} from './model';
import {currentText} from './personal-schema';
import type {Finished} from './priority-navigation';

type ReviewGroup='waiting'|'done'|'added';
export const REVIEW_GROUPS:readonly [ReviewGroup,string][]=[['waiting','Waiting for you'],['done','Done for you'],['added','Added and changed']];
export type ReviewLine={key:string;group:ReviewGroup;agent:string;task:string;title:string;verb:string;summary:string;at:number;approve:boolean;reopen:boolean;undo:boolean;asked:boolean;ask?:{id:string;kind:string;size:number;by:'agent'|'owner'};cluster?:string;fill?:string;flag?:{by:string;agent:string;reason:string};reviewer?:string;message?:string};

// What an agent did, for askedFor: its kind ('add' for a task it added, 'change' for an update_task change, 'close' for
// a close or a Done, else the action's kind), the task, and when. A move names where the task was (`from`, its old
// parent) and where it went (`to`); a move of messages names the task they went to (`to`).
type AgentDeed={agent:string;kind:string;task:string;at:number;from?:string|null;to?:string;self?:boolean};
const INVITED=new Set(['add','change','close','edit','schedule','move','move_messages']);
const chainOf=(byId:ReadonlyMap<string,Task>,id:string|null|undefined):string[]=>{
 const out:string[]=[];
 for(let t=id==null?undefined:byId.get(id);t&&out.length<=byId.size;t=t.parent===null?undefined:byId.get(t.parent))out.push(t.id);
 return out;
};
export function askedFor(w:Workspace,x:AgentDeed,now:number):boolean{
 // An agent's own message is its own to withdraw.
 if(x.kind==='withdraw'||x.kind==='not_denied'||x.kind==='no_reply'||x.kind==='answered')return true;
 // An agent fixing a task its own connection added (a retitle, notes or the like): the journal marks it `self`.
 if(x.self===true&&x.kind==='change')return true;
 const kind=grantKind(x.kind);
 if(kind&&authorised(w,x.agent,kind,x.task,null,now,x.kind==='move'?x.to:undefined))return true;
 if(!INVITED.has(x.kind))return false;
 const byId=new Map(w.tasks.map(t=>[t.id,t])),messages=new Map((w.messages??[]).map(m=>[m.id,m])),author='agent:'+x.agent;
 const wrote=new Set((w.messages??[]).filter(m=>m.author==='local'&&m.withdrawnAt===undefined&&m.createdAt<=x.at&&(recipientOf(m.to)?.persona===x.agent||m.to===undefined&&m.replyTo!==null&&messages.get(m.replyTo)?.author===author)).map(m=>m.taskId));
 const request=(id:string)=>{const t=byId.get(id)!;return wrote.has(id)||holds(t,x.agent)&&t.originSource!==author;};
 const moving=x.kind==='move',root=chainOf(byId,moving&&x.from!==undefined?x.from:x.task).find(id=>!(moving&&id===x.task)&&request(id));
 return root!==undefined&&(x.to===undefined||chainOf(byId,x.to).includes(root));
}
export const branchOf=(w:Workspace,task:string):string=>chainOf(new Map(w.tasks.map(t=>[t.id,t])),task).at(-1)??task;
export type ReviewVerdict={id:string;ref:string;holder:string;reviewer:string;verdict:'approve'|'undo'|'flag';reason:string;agent:string;at:number;done_at:number|null;outcome:'done'|'refused'|null;note?:string;
 target:{kind:string;task:string;title:string;verb:string;summary:string;agent:string;before:Record<string,unknown>|null;after:Record<string,unknown>|null}};
type ReviewInput={completions:AgentCompletionRecord[];actions:AgentActionRecord[];added:AgentAddedRecord[];changed:AgentChangeRecord[];clusters:AgentClusterRecord[];fills?:AgentFillRecord[];verdicts?:ReviewVerdict[]};
// The words of a grouped ask come from its kind, never from the agent: the question on its line, the button that does
// what it asks to all of them, each item's verb, and what the notice says was done.
const these=(n:number)=>n===1?'this one':`these ${n}`;
export const ASK_WORDS:Readonly<Record<string,{ask:(n:number)=>string;all:string;verb:string;done:string}>>={
 close:{ask:n=>`Close ${these(n)}?`,all:'Close all',verb:'Close',done:'Closed'},
 return:{ask:n=>`Give ${these(n)} back to you?`,all:'Give back all',verb:'Give back',done:'Given back'},
 assign:{ask:n=>`Reassign ${these(n)}?`,all:'Reassign all',verb:'Reassign',done:'Reassigned'},
 edit:{ask:n=>`Change ${these(n)}?`,all:'Change all',verb:'Change',done:'Changed'},
 move:{ask:n=>`Move ${these(n)}?`,all:'Move all',verb:'Move',done:'Moved'},
 schedule:{ask:n=>`Reschedule ${these(n)}?`,all:'Reschedule all',verb:'Reschedule',done:'Rescheduled'},
};

const text=(x:unknown):string=>typeof x==='string'?x:'';
export function changeSummary(fields:Record<string,unknown>):string{
 const words:string[]=[];
 if(fields.title!==undefined)words.push(`Title “${text(fields.title)}”`);
 if(fields.next_action!==undefined)words.push(`Next step “${text(fields.next_action)}”`);
 if(fields.notes!==undefined)words.push(fields.notes===''?'Notes cleared':`Notes “${text(fields.notes)}”`);
 if(fields.estimate_minutes!==undefined)words.push(`Estimate ${String(fields.estimate_minutes)} min`);
 if(fields.body!==undefined)words.push(`Body energy ${String(fields.body)}`);
 if(fields.mind!==undefined)words.push(`Mind energy ${String(fields.mind)}`);
 if(fields.repeat!==undefined)words.push(fields.repeat===null?'Repeat removed':'Repeat changed');
 return words.join(' · ');
}
const when=(x:unknown):string=>typeof x==='number'?new Intl.DateTimeFormat(undefined,{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(x):'none';
const quoted=(x:unknown):string=>typeof x==='string'?`“${x}”`:'none';
const FIELD_WORDS:readonly [string,string,(x:unknown)=>string][]=[['title','Title',quoted],['action','Next step',quoted],['context','Notes',quoted],['estimate','Estimate',x=>x===undefined?'none':`${String(x)} min`],['bodyEnergy','Body energy',x=>x===undefined?'none':String(x)],['mindEnergy','Mind energy',x=>x===undefined?'none':String(x)],['priority','Importance',x=>x===undefined?'none':String(x)],['due','Due',when],['hardDeadline','Deadline',when],['holdUntil','Start',x=>typeof x==='number'&&x>0?when(x):'none'],['softTarget','Target',when],['nextReviewAt','Review on',when],
 ['tags','Tags',x=>Array.isArray(x)&&x.length?x.join(', '):'none'],['dependencies','Blocked by task',x=>Array.isArray(x)?`${x.length} task${x.length===1?'':'s'}`:'none']];
export function actionSummary(before:Record<string,unknown>|null,after:Record<string,unknown>|null):string{
 return FIELD_WORDS.filter(([k])=>after&&k in after||before&&k in before).map(([k,name,show])=>`${name} ${show(before?.[k])} → ${show(after?.[k])}`).join(' · ');
}
// A filled template form's answers in words: “Edinburgh · 3 days · business · car”. The exchange carries them as
// canonical JSON, which sorts them by name, so the usual questions come first in the form's order and the rest by name.
const ANSWER_ORDER=['place','date','days','nights','purpose','transport','activities','people'];
const rank=(k:string)=>{const i=ANSWER_ORDER.indexOf(k);return i<0?ANSWER_ORDER.length:i;};
export function answersSummary(answers:AgentFillRecord['answers']):string{
 return Object.entries(answers).sort(([a],[b])=>rank(a)-rank(b)||a.localeCompare(b)).flatMap(([k,v])=>v===false||Array.isArray(v)&&!v.length?[]:[v===true?k:Array.isArray(v)?v.join(', '):typeof v==='number'?`${v} ${k}`:v]).join(' · ');
}
// An action as askedFor reads it.
const deed=(a:AgentActionRecord):AgentDeed=>a.kind==='move'?{agent:a.agent,kind:a.kind,task:a.task,at:a.at,...(a.before&&'parent' in a.before?{from:a.before.parent as string|null}:{}),to:String(a.fields?.parent)}
 :a.kind==='move_messages'?{agent:a.agent,kind:a.kind,task:a.task,at:a.at,to:String(a.fields?.to)}:{agent:a.agent,kind:a.kind,task:a.task,at:a.at};
const ownDelete=(a:AgentActionRecord):boolean=>a.kind==='delete_task'&&a.authority==='own';
function actionLines(actions:readonly AgentActionRecord[],w:Workspace,now:number,reviewed:boolean):ReviewLine[]{
 const tasks=new Map(w.tasks.map(t=>[t.id,t])),lines:ReviewLine[]=[];
 for(const a of actions){
  if(a.applied_at===null||!!a.reviewed!==reviewed||a.by==='owner')continue;
  // A deleted task is named as it was, from what the delete kept for Undo.
  const t=tasks.get(a.task)??(a.kind==='delete_task'?(a.before?.tasks as Task[]|undefined)?.[0]:a.kind.endsWith('_place')?{title:String(a.fields?.name??'')}:undefined),askedIn=a.authority.startsWith('asked:')?a.authority.slice(6):undefined,asked=a.by!=='reviewer'&&(askedIn!==undefined||askedFor(w,deed(a),now)||ownDelete(a));if(!t||reviewed&&!asked)continue;
  const line=(group:ReviewGroup,verb:string,summary:string,[approve,reopen,undo]:[boolean,boolean,boolean],message?:string)=>lines.push({key:'actions:'+a.id,group,agent:a.agent,task:a.task,title:t.title||'Untitled task',verb,summary:askedIn?`As you asked. ${summary}`.trim():summary,at:a.at,approve,reopen,undo,asked,...(message??askedIn?{message:message??askedIn}:{}),...(a.by==='reviewer'&&a.reviewer?{reviewer:a.reviewer}:{})});
  if(a.kind==='return')line('waiting','Gave back',text(a.fields?.reason),[true,false,true]);
  else if(a.kind==='close')line('done','Closed',text(a.fields?.summary),[true,true,true]);
  else if(a.kind==='reopen')line('done','Reopened','',[true,false,true]);
  else if(a.kind==='abandon')line('done','Abandoned',text(a.fields?.reason),[true,false,true]);
  else if(a.kind==='close_branch'){const n=(a.after?.closed as unknown[]|undefined)?.length??0;line('done','Closed with its steps',`${n} task${n===1?'':'s'}: ${text(a.fields?.summary)}`,[true,false,true]);}
  else if(a.kind==='archive'||a.kind==='restore')line('done',a.kind==='archive'?'Archived':'Restored','',[true,false,true]);
  else if(a.kind==='withdraw')line('done','Withdrew its message','',[true,false,true]);
  else if(a.kind==='not_denied')line('done','Checked, not denied',text(a.fields?.reason),[true,false,false],String(a.fields?.message));
  else if(a.kind==='no_reply')line('done','Read, no reply needed',text(a.fields?.reason),[true,false,false],String(a.fields?.message));
  else if(a.kind==='answered')line('done','Answered elsewhere',text(a.fields?.note),[true,false,false],String(a.fields?.message));
  else if(a.kind==='thread_done')line('done','Marked a conversation done','',[true,false,true]);
  else if(a.kind==='delete_task'){const n=(a.after?.deleted as unknown[]|undefined)?.length??1,several=Array.isArray(a.fields?.tasks)&&a.fields.tasks.length>1;line('done','Deleted',`${n===1?'':`With ${n-1} ${several?'other ':''}task${n===2?'':'s'}${several?'':' under it'}. `}${text(a.fields?.reason)}`,[true,false,true]);}
  else if(a.kind==='add_place')line('done','Added a place','',[true,false,true]);
  else if(a.kind==='rename_place')line('done','Renamed a place',`From ${text(a.before?.name)}`,[true,false,true]);
  else if(a.kind==='remove_place')line('done','Removed a place','',[true,false,false]);
  else if(a.kind==='delegate')line('done','Reassigned',a.fields?.to==='owner'?'To you':`To ${personaName(String(a.fields?.to))}`,[true,false,true]);
  else if(a.kind==='assign')line('done','Reassigned',a.fields?.to==='owner'?'To you':`To ${personaName(a.agent)}`,[true,false,true]);
  else if(a.kind==='move')line('done','Moved',`Under ${tasks.get(String(a.fields?.parent))?.title??'a removed task'}`,[true,false,true]);
  else if(a.kind==='move_messages'){const n=Object.keys((a.after?.messages??{}) as object).length||((a.fields?.ids as unknown[]|undefined)?.length??0);line('done','Moved messages',`${n} message${n===1?'':'s'} to ${tasks.get(String(a.fields?.to))?.title??'a removed task'}`,[true,false,true]);}
  else line('done','Changed',actionSummary(a.before,a.after),[true,false,true]);
 }
 return lines;
}
export function reviewLines(x:ReviewInput,w:Workspace,now=Date.now()):ReviewLine[]{
 const tasks=new Map(w.tasks.map(t=>[t.id,t])),lines:ReviewLine[]=[];
 const line=(key:string,group:ReviewGroup,d:AgentDeed,verb:string,summary:string,[approve,reopen,undo]:[boolean,boolean,boolean])=>{
  const t=tasks.get(d.task);if(t)lines.push({key,group,agent:d.agent,task:d.task,title:t.title||'Untitled task',verb,summary,at:d.at,approve,reopen,undo,asked:askedFor(w,d,now)});
 };
 for(const c of x.clusters){
  const words=ASK_WORDS[c.kind],items=c.items.filter(i=>tasks.has(i.task));if(!words||!items.length)continue;
  lines.push({key:'clusters:'+c.id,group:'waiting',agent:c.agent,task:'',title:words.ask(items.length),verb:'',summary:c.question,at:c.at,approve:true,reopen:true,undo:false,asked:false,ask:{id:c.id,kind:c.kind,size:items.length,by:c.by}});
  for(const i of items)lines.push({key:`clusters:${c.id}:${i.task}`,group:'waiting',agent:c.agent,task:i.task,title:tasks.get(i.task)!.title||'Untitled task',verb:words.verb,summary:i.reason??'',at:c.at,approve:true,reopen:false,undo:false,asked:false,cluster:c.id});
 }
 for(const f of x.fills??[]){const t=tasks.get(f.template);if(t)lines.push({key:'fills:'+f.id,group:'waiting',agent:f.agent,task:f.template,title:f.title??(t.title||'Untitled template'),verb:'Filled in',summary:answersSummary(f.answers),at:f.at,approve:false,reopen:false,undo:false,asked:false,fill:f.id});}
 for(const c of x.completions)if(tasks.get(c.task)?.state==='open')line('completions:'+c.id,'waiting',{agent:c.agent,kind:'close',task:c.task,at:c.at},'Done',c.summary,[true,true,false]);
 lines.push(...actionLines(x.actions,w,now,false));
 for(const a of x.added)line('tasks:'+a.task_id,'added',{agent:a.agent,kind:'add',task:a.task_id,at:a.created_at},'Added',a.assign==='agent'?`For ${personaName(a.agent)}`:'For you',[true,false,true]);
 for(const u of x.changed)line('updates:'+u.id,'added',{agent:u.agent,kind:'change',task:u.task,at:u.at,...(u.self===true?{self:true}:{})},'Changed',changeSummary(u.fields),[true,false,false]);
 const flags=new Map((x.verdicts??[]).filter(v=>v.verdict==='flag'||v.outcome==='refused').map(v=>[v.ref,{by:v.reviewer,agent:v.agent,reason:v.outcome==='refused'&&v.note?`${v.reason} (${v.note})`:v.reason}]));
 for(const l of lines){const f=flags.get(l.key);if(f)l.flag=f;}
 return lines.sort((a,b)=>b.at-a.at);
}
export const finishedLines=(finished:ReadonlyMap<string,Finished>,w:Workspace):ReviewLine[]=>w.tasks.flatMap(t=>{
 const f=finished.get(t.id);return f?[{key:'finished:'+f.id,group:'waiting' as const,agent:recipientOf('agent:'+f.agent.toLowerCase())?.persona??f.agent.toLowerCase(),task:t.id,title:t.title||'Untitled task',verb:'Finished',summary:f.text,at:f.at,approve:true,reopen:true,undo:false,asked:false,message:f.id}]:[];
});
// The titles from the top of the outline, or of `within` (a connection's scope), down to the task.
export const pathOf=(w:Workspace,task:string,within?:ReadonlySet<string>):string[]=>{
 const chain=chainOf(new Map(w.tasks.map(t=>[t.id,t])),task),i=within?chain.findIndex(id=>!within.has(id)):-1;
 return (i<0?chain:chain.slice(0,i)).reverse().map(id=>w.tasks.find(t=>t.id===id)!.title||'Untitled task');
};
export function askedBy(w:Workspace,agent:string,task:string,at:number,within?:ReadonlySet<string>):{message_id:string;task:string;text:string;at:number}|null{
 const messages=new Map((w.messages??[]).map(m=>[m.id,m])),author='agent:'+agent,above=new Set(chainOf(new Map(w.tasks.map(t=>[t.id,t])),task).filter(id=>!within||within.has(id)));
 const m=(w.messages??[]).filter(m=>m.author==='local'&&m.withdrawnAt===undefined&&m.createdAt<=at&&above.has(m.taskId)&&(recipientOf(m.to)?.persona===agent||m.to===undefined&&m.replyTo!==null&&messages.get(m.replyTo)?.author===author)).sort((a,b)=>b.createdAt-a.createdAt)[0];
 return m?{message_id:m.id,task:m.taskId,text:currentText(m),at:m.createdAt}:null;
}
export const doneByAgents=(x:Pick<ReviewInput,'actions'>,w:Workspace,now=Date.now()):ReviewLine[]=>actionLines(x.actions,w,now,true).sort((a,b)=>b.at-a.at);

export function approveDone(core:CompletionCore,w:Workspace,task:string):{workspace:Workspace|null;open:boolean}{
 return openStepsRefusal(core,w,task)?{workspace:null,open:true}:{workspace:applyCompletion(core,w,completionPreview(w,task),'task'),open:false};
}

export function askGrant(c:AgentClusterRecord,w:Workspace):Omit<AuthorityGrant,'id'|'at'>|null{
 const byId=new Map(w.tasks.map(t=>[t.id,t])),items=c.items.filter(i=>byId.has(i.task));
 if(c.by==='owner'||c.kind==='return'||!items.length)return null;
 const chain=(id:string)=>{const out:string[]=[];for(let t=byId.get(id);t;t=t.parent===null?undefined:byId.get(t.parent))out.push(t.id);return out;};
 const ids=[...items.map(i=>i.task),...items.flatMap(i=>typeof i.fields?.parent==='string'?[i.fields.parent]:[])],others=ids.slice(1).map(id=>new Set(chain(id)));
 const tasks=items.map(i=>byId.get(i.task)!);
 const of=c.kind==='assign'&&items.every(i=>i.fields?.to==='agent')||tasks.every(t=>ownTask(t,c.agent))?'own':tasks.every(t=>holds(t,c.agent))?'held':'any';
 return {persona:c.agent,kinds:[c.kind as AuthorityGrant['kinds'][number]],root:chain(ids[0]).find(a=>others.every(s=>s.has(a)))??null,of,until:null};
}
export function verdictStep(w:Workspace,v:Pick<ReviewVerdict,'ref'|'verdict'|'reviewer'>,a:Pick<AgentActionRecord,'reviewed'>|undefined):{refuse:string}|{run:'apply'|'approve'|'undo'}{
 if(!reviews(w,v.reviewer))return {refuse:'It no longer reviews.'};
 if(v.ref.startsWith('clusters:'))return {run:'apply'};
 if(!a)return {refuse:'It was undone or dropped already.'};
 if(v.verdict==='approve')return {run:'approve'};
 return a.reviewed?{refuse:'You approved it already.'}:{run:'undo'};
}
// How long a page waits before it tries a verdict again after a failure: 30 s, doubling to 10 min.
export const retryWait=(previous:number|undefined):number=>Math.min((previous??15_000)*2,600_000);
// A count in a small pill: two digits fit, so more than 99 reads 99+ (the full number stays in the accessible name).
export const reviewCountText=(n:number):string=>n>99?'99+':String(n);
