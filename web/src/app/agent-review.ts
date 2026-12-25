import'./agent-review.css';
import{grantWords}from'../agent-authority';
import{ASK_WORDS,REVIEW_GROUPS,type ReviewLine,type ReviewVerdict,approveDone,askGrant,branchOf,doneByAgents,finishedLines,reviewLines}from'../agent-review';
import{personaName,removeCreated}from'../agent-exchange';
import{applyCompletion,completionPreview}from'../completion';
import type{Workspace}from'../model';
import{taskLink}from'../navigation';
import{escapeHtml as esc}from'../plain-links';
import{agentJournal,agentMadeConnections,taskAvatar,changeGrants,ownerPost,pullAgentExchange,reverseVerdict,undoAgentActions}from'./agent-exchange';
import{agentShown}from'./agent-connections';
import{bindBulkRows,bulkAdd,bulkClick,bulkSelected,bulkToggle,keepShown}from'./bulk-select';
import{message}from'./dom';
import{finishedTasks,keepFinished}from'./finished';
import{backgroundRender,commit,core,local,render,workspaceView}from'./state';
import{templateFormOpener}from'./template-form-seam';
import{setReviewTasks}from'../unblock';

const all=(w:Workspace):ReviewLine[]=>{const j=agentJournal();return j?[...finishedLines(finishedTasks(),w),...reviewLines(j,w)].sort((a,b)=>b.at-a.at):[];};
const lines=(w:Workspace):ReviewLine[]=>all(w).filter(l=>!l.asked);
setReviewTasks(()=>lines(local.workspace).filter(l=>l.group==='waiting'&&!l.key.startsWith('finished:')).map(l=>l.task));
export const reviewCount=():number|null=>agentJournal()?lines(local.workspace).filter(l=>!l.cluster).length:null;
// Summaries opened in place, asks whose items Show me lists, and asks whose "without asking" box is ticked.
const expanded=new Set<string>(),shown=new Set<string>(),allowed=new Set<string>();
const visible=(w:Workspace)=>lines(w).filter(l=>!l.cluster||shown.has(l.cluster));
const bulkable=(l:ReviewLine)=>l.approve&&!l.ask&&!l.cluster&&!l.fill&&!l.flag;
const reviewerName=(gid:string,agent:string)=>agentShown(gid)?.name??personaName(agent);
const flagHtml=(l:ReviewLine)=>l.flag?`<span class="review-flag">Flagged by ${esc(reviewerName(l.flag.by,l.flag.agent))}: ${esc(l.flag.reason)}</span>`:l.reviewer?`<span class="review-applied">Applied on ${esc(agentShown(l.reviewer)?.name??'a reviewer')}’s approval</span>`:'';
const doneHere:ReviewLine[]=[];
let doneOpen=false;
const ask=(id:string)=>agentJournal()?.clusters.find(c=>c.id===id);
const CHECK='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10.5l3.5 3.5 6.5-7.5"/></svg>';
function askHtml(w:Workspace,l:ReviewLine):string{
 const {id,kind,by}=l.ask!,chosen=bulkSelected(l.key),open=expanded.has(l.key),c=ask(id),grant=c?askGrant(c,w):null,name=personaName(l.agent);
 const offer=grant?`<label class="review-allow"><input type="checkbox" data-cluster-allow="${esc(id)}"${allowed.has(id)?' checked':''}><span>Also let ${esc(name)} do this without asking</span></label><small class="review-allow-words">${esc(grantWords(grant,w.tasks.find(t=>t.id===grant.root)?.title??''))}</small>`:'';
 return `<li class="review-line review-ask${chosen?' bulk-selected':''}" data-review-line="${esc(l.key)}" data-review-by="${by}"><button type="button" class="review-pick" data-review-pick="${esc(l.key)}" aria-pressed="${chosen}" aria-label="Select: ${esc(l.title)}" title="Select">${chosen?CHECK:''}</button>${taskAvatar(l.agent,'',l.task)}<span class="review-text"><strong class="review-ask-title">${esc(l.title)}</strong>${flagHtml(l)}${l.summary?`<button type="button" class="review-summary" data-review-summary="${esc(l.key)}" aria-expanded="${open}">${esc(l.summary)}</button>`:''}<span class="review-ask-actions"><button type="button" class="review-ask-all" data-cluster-apply="${esc(id)}">${ASK_WORDS[kind].all}</button><button type="button" class="review-ask-show" data-cluster-show="${esc(id)}" aria-expanded="${shown.has(id)}">Show me</button></span>${offer}</span></li>`;
}
// A filled template form: its answers, Open form, which shows the template's form with them filled in, and Dismiss.
const fillHtml=(l:ReviewLine)=>l.fill?`<span class="review-ask-actions"><button type="button" class="review-ask-all" data-fill-open="${esc(l.fill)}"${templateFormOpener()?'':' disabled title="This build has no template forms yet."'}>Open form</button><button type="button" class="review-ask-show" data-fill-dismiss="${esc(l.fill)}">Dismiss</button></span>`:'';
function lineHtml(w:Workspace,l:ReviewLine):string{
 if(l.ask)return askHtml(w,l);
 const chosen=bulkSelected(l.key),open=expanded.has(l.key);
 return `<li class="review-line${l.cluster?' review-item':''}${chosen?' bulk-selected':''}" data-review-line="${esc(l.key)}"><button type="button" class="review-pick" data-review-pick="${esc(l.key)}" aria-pressed="${chosen}" aria-label="Select: ${esc(l.verb)}, ${esc(l.title)}" title="Select">${chosen?CHECK:''}</button>${taskAvatar(l.agent,'',l.task)}<span class="review-text"><span class="review-top"><span class="review-verb">${esc(l.verb)}</span><a class="review-title" href="${esc(taskLink(w.id,l.task,l.message))}">${esc(l.title)}</a></span>${flagHtml(l)}${l.summary?`<button type="button" class="review-summary" data-review-summary="${esc(l.key)}" aria-expanded="${open}">${esc(l.summary)}</button>`:''}${fillHtml(l)}</span></li>`;
}
// Approve all for each agent and each branch with 3 lines or more, over the groups.
function bulkHtml(w:Workspace,list:ReviewLine[]):string{
 const ready=list.filter(bulkable),count=(key:(l:ReviewLine)=>string)=>{const n=new Map<string,number>();for(const l of ready)n.set(key(l),(n.get(key(l))??0)+1);return [...n];};
 const row=(attr:string,id:string,face:string,name:string,n:number,label:string)=>`<li class="review-bulk-row">${face}<span class="review-bulk-name">${esc(name)}</span><span class="review-bulk-count">${n}</span><button type="button" class="review-approve-all" ${attr}="${esc(id)}" aria-label="Approve all ${n} ${esc(label)}">Approve all</button></li>`;
 const agents=count(l=>l.agent).filter(([,n])=>n>=3).map(([a,n])=>row('data-approve-agent',a,taskAvatar(a,'',''),personaName(a),n,'from '+personaName(a)));
 const branches=count(l=>branchOf(w,l.task)).filter(([,n])=>n>=3).map(([b,n])=>{const title=w.tasks.find(t=>t.id===b)?.title||'Untitled task';return row('data-approve-branch',b,'',title,n,'in '+title);});
 return agents.length||branches.length?`<ul class="review-bulk" aria-label="Approve all">${agents.join('')}${branches.join('')}</ul>`:'';
}
const doneItems=(w:Workspace):ReviewLine[]=>{
 const j=agentJournal();if(!j)return [];
 const here=doneHere.filter(l=>w.tasks.some(t=>t.id===l.task)),keys=new Set(here.map(l=>l.key));
 return [...here,...doneByAgents(j,w).filter(l=>!keys.has(l.key))].sort((a,b)=>b.at-a.at);
};
function doneHtml(w:Workspace):string{
 const items=doneItems(w);
 if(!items.length)return '';
 return `<details class="review-done"${doneOpen?' open':''}><summary>Done by agents <span class="review-bulk-count">${items.length}</span></summary><ul>${items.map(l=>`<li class="review-line" data-done-line="${esc(l.key)}">${taskAvatar(l.agent,'',l.task)}<span class="review-text"><span class="review-top"><span class="review-verb">${esc(l.verb)}</span><a class="review-title" href="${esc(taskLink(w.id,l.task,l.message))}">${esc(l.title)}</a></span>${l.summary?`<span class="review-done-summary">${esc(l.summary)}</span>`:''}</span>${l.undo?`<button type="button" class="review-done-undo" data-done-undo="${esc(l.key)}">Undo</button>`:''}</li>`).join('')}</ul></details>`;
}
const VERDICT_WORDS={approve:['Approved','Review again'],undo:['Undid','Redo'],flag:['Flagged','Clear flag']} as const;
function reviewedHtml(w:Workspace,list:readonly ReviewLine[]):string{
 const j=agentJournal();if(!j)return '';
 const waiting=new Set(list.map(l=>l.key)),by=new Map<string,ReviewVerdict[]>();
 for(const v of j.verdicts)if(v.done_at!==null&&(v.verdict!=='flag'&&v.outcome==='done'||waiting.has(v.ref)))by.set(v.reviewer,[...by.get(v.reviewer)??[],v]);
 return [...by].map(([gid,verdicts])=>{
  const name=reviewerName(gid,verdicts[0].agent),open=reviewedOpen.has(gid);
  return `<details class="review-done review-reviewed" data-reviewed-by="${esc(gid)}"${open?' open':''}><summary>Reviewed by ${esc(name)} <span class="review-bulk-count">${verdicts.length}</span></summary><ul>${[...verdicts].sort((a,b)=>b.at-a.at).map(v=>{
   const [verb,reverse]=v.outcome==='refused'?VERDICT_WORDS.flag:VERDICT_WORDS[v.verdict],t=v.target,cluster=v.ref.startsWith('clusters:');
   const title=cluster||!w.tasks.some(x=>x.id===t.task)?`<span class="review-title">${esc(t.title)}</span>`:`<a class="review-title" href="${esc(taskLink(w.id,t.task))}">${esc(t.title)}</a>`;
   return `<li class="review-line" data-verdict="${esc(v.id)}">${taskAvatar(t.agent,'',t.task)}<span class="review-text"><span class="review-top"><span class="review-verb">${verb}</span>${title}</span><span class="review-done-summary">${esc(v.reason)}</span></span><button type="button" class="review-done-undo" data-verdict-reverse="${esc(v.id)}">${cluster&&v.verdict==='approve'&&v.outcome==='done'?'Undo':reverse}</button></li>`;
  }).join('')}</ul></details>`;
 }).join('');
}
const reviewedOpen=new Set<string>();
let connectedOpen=false;
function connectedHtml():string{
 const list=agentMadeConnections()?.list()??[];
 if(!list.length)return '';
 return `<details class="review-done review-connected"${connectedOpen?' open':''}><summary>Connected by agents <span class="review-bulk-count">${list.length}</span></summary><ul>${list.map(c=>`<li class="review-line" data-connected="${esc(c.gid)}"><span class="review-text"><span class="review-done-summary">${esc(c.line)}</span></span><button type="button" class="review-done-undo" data-connected-disconnect="${esc(c.gid)}">Disconnect</button></li>`).join('')}</ul></details>`;
}
export function reviewList(w:Workspace):string{
 const list=visible(w);keepShown(list.map(l=>l.key));
 const asks=new Set(list.filter(l=>l.ask&&l.flag).map(l=>l.ask!.id)),flagged=list.filter(l=>l.flag||l.cluster!==undefined&&asks.has(l.cluster));
 const groups=[...flagged.length?[['flagged','Flagged for you',flagged] as const]:[],...REVIEW_GROUPS.map(([group,name])=>[group,name,list.filter(l=>l.group===group&&!flagged.includes(l))] as const)].filter(([,,shown])=>shown.length);
 const done=doneHtml(w)+reviewedHtml(w,list)+connectedHtml();
 if(!groups.length)return `<p class="review-empty">Nothing to review.</p>${done}`;
 return `<div class="review-list">${bulkHtml(w,list)}${groups.map(([group,name,shown])=>`<section class="review-group" data-group="${group}" aria-label="${name}"><div class="review-head"><h3>${name}</h3><button type="button" class="review-all" data-review-all="${group}">Select all</button></div><ul>${shown.map(l=>lineHtml(w,l)).join('')}</ul></section>`).join('')}${done}</div>`;
}

type Verb='approve'|'reopen'|'undo';
const plural=(n:number)=>`${n} line${n===1?'':'s'}`;
function barHtml(ids:readonly string[]):string{
 const chosen=visible(local.workspace).filter(l=>ids.includes(l.key));
 return (['approve','reopen','undo'] as const).map(verb=>{const n=chosen.filter(l=>l[verb]).length,name=verb[0].toUpperCase()+verb.slice(1);return `<button type="button" class="review-verb-button" data-bulk-view="${verb}" ${n?'':'disabled'} aria-label="${name} ${plural(n)}">${name} ${n}</button>`;}).join('');
}
const refs=(chosen:ReviewLine[])=>chosen.map(l=>l.key);
const changedSince=(n:number)=>n?` ${n} changed since, so ${n===1?'it stays':'they stay'} as ${n===1?'it is':'they are'}.`:'';
// Applies what a grouped ask recommends to all its items, or to `tasks`, then applies the actions that makes here. With
// the box ticked, the same press also grants the agent this kind of change here from now on.
async function applyAsk(id:string,tasks?:string[]):Promise<{applied:number;asked:number;granted:string}>{
 const j=agentJournal()!,c=ask(id)!,grant=allowed.has(id)?askGrant(c,local.workspace):null;
 const result=await ownerPost(j.scope,{action:'cluster-resolve',cluster_id:id,decision:'apply',...(tasks?{tasks}:{})});
 if(grant)await changeGrants(grants=>[...grants,{id:crypto.randomUUID(),...grant,at:Date.now()}]);
 j.clusters=j.clusters.filter(x=>x.id!==id);shown.delete(id);allowed.delete(id);
 await pullAgentExchange(j.scope,local.workspace.id);
 return {applied:result.applied,asked:tasks?.length??c.items.length,granted:grant?` ${personaName(c.agent)} may do this without asking from now on.`:''};
}
// The asks among the chosen lines: a chosen ask applies to all its items, otherwise only its chosen items do.
function asks(chosen:ReviewLine[]):Map<string,string[]|undefined>{
 const out=new Map<string,string[]|undefined>(chosen.filter(l=>l.ask).map(l=>[l.ask!.id,undefined]));
 for(const l of chosen)if(l.cluster&&!(out.has(l.cluster)&&out.get(l.cluster)===undefined))out.set(l.cluster,[...out.get(l.cluster)??[],l.task]);
 return out;
}
const ids=(chosen:ReviewLine[],table:string)=>chosen.filter(l=>l.key.startsWith(table+':')).map(l=>l.key.slice(table.length+1));
type Approved={text:string;n:number;marks:string[];closed:{key:string;task:string}[];failed:string[]};
// Approve closes a task an agent says is done (approveDone: one with open steps is approved and stays open), and
// acknowledges every other line.
async function approve(chosen:ReviewLine[]):Promise<Approved>{
 let applied=0,stayed=0;
 for(const [id,tasks] of asks(chosen)){const r=await applyAsk(id,tasks);applied+=r.applied;stayed+=r.asked-r.applied;}
 chosen=chosen.filter(l=>!l.ask&&!l.cluster);
 const j=agentJournal()!,w=local.workspace.id,view=workspaceView,done=ids(chosen,'completions'),finished=chosen.filter(l=>l.key.startsWith('finished:')),confirmed:string[]=[],open:string[]=[],failed:string[]=[],closed:Approved['closed']=[],unclosed:string[]=[];
 const title=(id:string)=>chosen.find(l=>l.key==='completions:'+id)!.title;
 if(done.length||finished.length)await commit(current=>{
  // Run again on a newer record when another tab saved first (state.ts commit): only the last try's outcome counts.
  for(const list of [confirmed,open,failed,closed,unclosed])list.length=0;
  if(current.workspace.id!==w)return null;let next=current.workspace;
  for(const id of done){
   const c=j.completions.find(x=>x.id===id)!;
   const r=approveDone(core,next,c.task);
   if(r.open){confirmed.push(id);open.push(title(id));}
   else if(r.workspace){next=r.workspace;confirmed.push(id);closed.push({key:'completions:'+id,task:c.task});}else{failed.push(title(id));unclosed.push('completions:'+id);}
  }
  for(const l of finished){const r=approveDone(core,next,l.task);if(r.workspace){next=r.workspace;closed.push({key:l.key,task:l.task});}else{failed.push(l.title);unclosed.push(l.key);}}
  return closed.length?{...current,workspace:next,dirty:true}:null;
 },true,{view});
 for(const id of confirmed)await ownerPost(j.scope,{action:'completion-resolve',completion_id:id,decision:'confirm'});
 j.completions=j.completions.filter(x=>!confirmed.includes(x.id));
 const marks=refs(chosen.filter(l=>!/^(completions|finished):/.test(l.key)));
 if(marks.length){
  await ownerPost(j.scope,{action:'review',refs:marks,reviewed:true});
  for(const a of j.actions)if(marks.includes('actions:'+a.id))a.reviewed=true;
  j.added=j.added.filter(x=>!marks.includes('tasks:'+x.task_id));j.changed=j.changed.filter(x=>!marks.includes('updates:'+x.id));
 }
 const n=confirmed.length+closed.filter(c=>c.key.startsWith('finished:')).length+marks.length+applied,they=(list:string[])=>list.length===1;
 return {n,marks,closed,failed:unclosed,text:`Approved ${plural(n)}.${open.length?` ${open.join(', ')} ${they(open)?'stays':'stay'} open until ${they(open)?'its':'their'} open steps are done.`:''}${failed.length?` ${failed.join(', ')} could not be closed, so ${they(failed)?'it stays':'they stay'} here.`:''}${changedSince(stayed)}`};
}
// Approve all, and its Undo while the notice shows: the approved lines come back, and a task it closed opens again.
async function approveAll(chosen:ReviewLine[]):Promise<void>{
 const r=await approve(chosen),j=agentJournal()!;
 const actions=document.createElement('div'),undo=document.createElement('button');
 actions.className='next-prompt-actions';undo.type='button';undo.id='review-undo-all';undo.textContent='Undo';actions.append(undo);
 undo.onclick=()=>press(async()=>{
  message('');
  if(r.marks.length)await ownerPost(j.scope,{action:'review',refs:r.marks,reviewed:false});
  const reopened=await reopenClosed(r.closed.map(c=>c.task));
  await pullAgentExchange(j.scope,local.workspace.id);
  message(`Undone ${plural(r.marks.length+reopened)}.`);
 });
 message(r.text,{actions,ms:10000});
}
async function reopenClosed(tasks:string[]):Promise<number>{
 let n=0;const w=local.workspace.id,view=workspaceView;
 if(tasks.length)await commit(current=>{
  n=0;if(current.workspace.id!==w)return null;let next=current.workspace;
  for(const id of tasks)if(next.tasks.find(t=>t.id===id)?.state==='done'){const after=applyCompletion(core,next,completionPreview(next,id),'reopen');if(after){next=after;n++;}}
  return n?{...current,workspace:next,dirty:true}:null;
 },true,{view});
 for(let i=doneHere.length-1;i>=0;i--)if(doneHere[i].key.startsWith('completions:')&&tasks.includes(doneHere[i].task))doneHere.splice(i,1);
 return n;
}
const triedAsked=new Set<string>();
async function approveAsked():Promise<void>{
 const asked=all(local.workspace).filter(l=>l.asked&&!triedAsked.has(l.key));
 if(!asked.length)return;
 for(const l of asked)triedAsked.add(l.key);
 const r=await approve(asked),closed=new Set(r.closed.map(c=>c.key));
 // A Done that closed its task is undone by reopening it; one left open (it has open steps) has nothing to undo.
 for(const l of asked)if(!r.failed.includes(l.key))doneHere.push(l.key.startsWith('completions:')?{...l,verb:closed.has(l.key)?'Closed':'Done',undo:closed.has(l.key)}:l);
 if(r.n)message(`Approved ${r.n} change${r.n===1?'':'s'} agents made at your request.`);
}
// Undo of a close or a return puts the task back; Undo of an added task removes it, while nothing else refers to it.
async function undo(chosen:ReviewLine[]):Promise<string>{
 const j=agentJournal()!,actions=j.actions.filter(a=>chosen.some(l=>l.key==='actions:'+a.id)),result=await undoAgentActions(actions);
 const added=ids(chosen,'tasks'),removed:string[]=[],kept:string[]=[],w=local.workspace.id,view=workspaceView;
 if(added.length)await commit(current=>{
  removed.length=0;kept.length=0;
  if(current.workspace.id!==w)return null;let n=0;
  for(const id of added){if(removeCreated(current.workspace,id))kept.push(chosen.find(l=>l.key==='tasks:'+id)!.title);else{removed.push(id);n++;}}
  return n?{...current,dirty:true}:null;
 },true,{view});
 for(const id of removed)if(j.created.some(x=>x.task_id===id))await ownerPost(j.scope,{action:'created-resolve',task_id:id,decision:'remove'});
 if(removed.length){await ownerPost(j.scope,{action:'review',refs:removed.map(id=>'tasks:'+id),reviewed:true});j.added=j.added.filter(x=>!removed.includes(x.task_id));j.created=j.created.filter(x=>!removed.includes(x.task_id));}
 const stayed=[...result.changed,...kept];
 return `Undone ${plural(result.undone+removed.length)}.${stayed.length?` ${stayed.join(', ')} changed since, so ${stayed.length===1?'it stays':'they stay'} as ${stayed.length===1?'it is':'they are'}.`:''}`;
}
// Reopen keeps a task an agent says is done open, with the agent, and reopens a task an agent closed.
async function reopen(chosen:ReviewLine[]):Promise<string>{
 for(const l of chosen)if(l.key.startsWith('finished:'))await keepFinished(l.task);
 const own=chosen.filter(l=>l.key.startsWith('finished:')).length,j=agentJournal()!,kept=ids(chosen,'completions'),declined=chosen.filter(l=>l.ask).map(l=>l.ask!.id);
 for(const id of declined)await ownerPost(j.scope,{action:'cluster-resolve',cluster_id:id,decision:'decline'});
 j.clusters=j.clusters.filter(x=>!declined.includes(x.id));
 for(const id of kept)await ownerPost(j.scope,{action:'completion-resolve',completion_id:id,decision:'reopen'});
 j.completions=j.completions.filter(x=>!kept.includes(x.id));
 const result=await undoAgentActions(j.actions.filter(a=>chosen.some(l=>l.key==='actions:'+a.id)));
 return `Reopened ${plural(own+kept.length+result.undone+declined.length)}.${result.changed.length?` ${result.changed.join(', ')} changed since, so ${result.changed.length===1?'it stays':'they stay'} as ${result.changed.length===1?'it is':'they are'}.`:''}`;
}
let busy=false,itself:Promise<void>|null=null;
const says=(e:unknown):void=>message(e instanceof Error?e.message:String(e));
async function run(verb:string,selected:readonly string[]):Promise<void>{
 if(busy)return;busy=true;
 try{await itself;const chosen=visible(local.workspace).filter(l=>selected.includes(l.key)&&l[verb as Verb]);if(chosen.length)message(verb==='approve'?(await approve(chosen)).text:await (verb==='reopen'?reopen:undo)(chosen));}
 finally{busy=false;render();}
}
function press(work:()=>Promise<void>):void{if(busy)return;busy=true;void (async()=>{await itself;await work();})().catch(says).finally(()=>{busy=false;render();});}
export function bindReview(refresh:()=>void):void{
 const nav=document.querySelector<HTMLElement>('nav[aria-label="Task outline"]');if(!nav)return;
 const keys=()=>visible(local.workspace).map(l=>l.key);
 bindBulkRows(nav,{rows:keys,refresh,focus:key=>nav.querySelector<HTMLElement>(`[data-review-pick="${CSS.escape(key)}"]`)?.focus({preventScroll:true}),bar:{html:barHtml,run}});
 nav.querySelectorAll<HTMLButtonElement>('[data-review-pick]').forEach(b=>b.onclick=e=>{const key=b.dataset.reviewPick!;if(!(e.shiftKey||e.metaKey||e.ctrlKey)||!bulkClick(e,key))bulkToggle(key);});
 // Select all takes the lines its own section shows, so a flagged line is chosen with the flagged ones only.
 nav.querySelectorAll<HTMLButtonElement>('[data-review-all]').forEach(b=>b.onclick=()=>bulkAdd([...nav.querySelectorAll<HTMLElement>(`section[data-group="${CSS.escape(b.dataset.reviewAll!)}"] [data-review-line]`)].map(e=>e.dataset.reviewLine!)));
 nav.querySelectorAll<HTMLButtonElement>('[data-cluster-show]').forEach(b=>b.onclick=()=>{const id=b.dataset.clusterShow!;if(!shown.delete(id))shown.add(id);refresh();});
 nav.querySelectorAll<HTMLInputElement>('[data-cluster-allow]').forEach(b=>b.onchange=()=>{if(b.checked)allowed.add(b.dataset.clusterAllow!);else allowed.delete(b.dataset.clusterAllow!);});
 nav.querySelectorAll<HTMLButtonElement>('[data-cluster-apply]').forEach(b=>b.onclick=()=>press(async()=>{
  const id=b.dataset.clusterApply!,c=ask(id);if(!c)return;
  const r=await applyAsk(id);message(`${ASK_WORDS[c.kind].done} ${r.applied}.${changedSince(r.asked-r.applied)}${r.granted}`);
 }));
 nav.querySelectorAll<HTMLButtonElement>('[data-fill-open]').forEach(b=>b.onclick=()=>{
  const j=agentJournal(),f=j?.fills.find(x=>x.id===b.dataset.fillOpen),open=templateFormOpener();if(!j||!f||!open)return;
  open(f.template,f.answers,task=>{void ownerPost(j.scope,{action:'fill-resolve',fill_id:f.id,decision:'created',task}).then(()=>{j.fills=j.fills.filter(x=>x.id!==f.id);render();},e=>message(e instanceof Error?e.message:String(e)));});
 });
 nav.querySelectorAll<HTMLButtonElement>('[data-fill-dismiss]').forEach(b=>b.onclick=()=>press(async()=>{
  const j=agentJournal(),id=b.dataset.fillDismiss!;if(!j)return;
  await ownerPost(j.scope,{action:'fill-resolve',fill_id:id,decision:'dismissed'});j.fills=j.fills.filter(x=>x.id!==id);message('Dismissed.');
 }));
 nav.querySelectorAll<HTMLButtonElement>('[data-approve-agent]').forEach(b=>b.onclick=()=>press(()=>approveAll(lines(local.workspace).filter(l=>bulkable(l)&&l.agent===b.dataset.approveAgent))));
 nav.querySelectorAll<HTMLButtonElement>('[data-approve-branch]').forEach(b=>b.onclick=()=>press(()=>approveAll(lines(local.workspace).filter(l=>bulkable(l)&&branchOf(local.workspace,l.task)===b.dataset.approveBranch))));
 nav.querySelector<HTMLDetailsElement>('.review-connected')?.addEventListener('toggle',e=>{connectedOpen=(e.currentTarget as HTMLDetailsElement).open;});
 nav.querySelectorAll<HTMLButtonElement>('[data-connected-disconnect]').forEach(b=>b.onclick=()=>void agentMadeConnections()?.disconnect(b.dataset.connectedDisconnect!,b).catch(e=>message(e instanceof Error?e.message:String(e))));
 nav.querySelector<HTMLDetailsElement>('.review-done:not(.review-reviewed):not(.review-connected)')?.addEventListener('toggle',e=>{doneOpen=(e.currentTarget as HTMLDetailsElement).open;});
 nav.querySelectorAll<HTMLDetailsElement>('[data-reviewed-by]').forEach(d=>d.addEventListener('toggle',()=>{if(d.open)reviewedOpen.add(d.dataset.reviewedBy!);else reviewedOpen.delete(d.dataset.reviewedBy!);}));
 nav.querySelectorAll<HTMLButtonElement>('[data-verdict-reverse]').forEach(b=>b.onclick=()=>press(async()=>{
  const j=agentJournal()!,v=j.verdicts.find(x=>x.id===b.dataset.verdictReverse);if(!v)return;
  message(await reverseVerdict(v));
  await pullAgentExchange(j.scope,local.workspace.id);
 }));
 nav.querySelectorAll<HTMLButtonElement>('[data-done-undo]').forEach(b=>b.onclick=()=>press(async()=>{
  const key=b.dataset.doneUndo!,j=agentJournal()!,l=doneItems(local.workspace).find(x=>x.key===key);if(!l)return;
  const a=j.actions.find(x=>'actions:'+x.id===key);
  const ok=a?(await undoAgentActions([a])).undone>0:key.startsWith('completions:')?await reopenClosed([l.task])>0:(await undo([l]),!local.workspace.tasks.some(t=>t.id===l.task));
  if(ok){const i=doneHere.findIndex(x=>x.key===key);if(i>=0)doneHere.splice(i,1);}
  message(ok?'Undone.':'This task has changed since, so it stays as it is.');
 }));
 if(!busy&&!itself&&all(local.workspace).some(l=>l.asked&&!triedAsked.has(l.key)))itself=approveAsked().catch(says).finally(()=>{itself=null;backgroundRender();});
 nav.querySelectorAll<HTMLButtonElement>('[data-review-summary]').forEach(b=>b.onclick=()=>{const key=b.dataset.reviewSummary!,open=!expanded.has(key);if(open)expanded.add(key);else expanded.delete(key);b.setAttribute('aria-expanded',String(open));});
}
