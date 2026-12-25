import type{Task,Workspace}from'../model';
import{type analyze}from'../core';
import{escalationWhy,nextReasonText,priorityWhy,type NextCandidate}from'../priority-navigation';
import{waitingFor}from'../readiness';
import{nativeDraftChanged}from'../native-drafts';
import{escapeHtml as esc}from'../plain-links';
import{taskLink}from'../navigation';
import{searchNeedle}from'../search-occurrences';
import{localDisplay}from'./local-date-input';
import{completionIntent,raisedByNext,searchQuery}from'./state';
import{agentAskPanel,unkeptOwnerTasks}from'./agent-exchange';
import{emailPanel}from'./email-task';
import{escalatedBy}from'./awaiting';
import{taskShareButton}from'./task-share';
import{tellNotesButton}from'./tell-notes';
import{taskEditorPanel,taskNotesField,taskTitleField,type taskEditorValue}from'./task-editor';
import{loggedOverEstimate,loggedSummary,nothingLogged,timerPill as timerPillHtml}from'./timer';
import{nativeDraftPanel,nativeTaskPanel}from'./native';
import{dueChip,occurrencePanel}from'./outline';
import{actionView,available,completionPanel,lifecycleNotices}from'./task-panel';
import{PI,assigneeButton,headingPriority,moreButton,notesIcon,taskProperties}from'./task-properties';
import{whyThis}from'./why-next';

import type{Conversation}from'./conversation';
import{newAnswers}from'./browser-agent-connection';
import{acrossEdge,jumpMessages,messagesShown}from'./panels';
import{neighbour}from'./task-history';
import{namedDay}from'../named-day';
import{localDate,localInstant}from'../repeats';
// A why line longer than this takes a row of its own on a wide page instead of sharing the title's icons'.
const LONG=56;
// Beside Not until… on a phone, more than this has no room next to the title's icons.
const SHORT=14;
const dayWords=(ms:number)=>new Intl.DateTimeFormat(undefined,{weekday:'short',day:'numeric',month:'short'}).format(ms);
const TICK='<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const stepArrows=(w:Workspace,here:string):string=>([-1,1] as const).map(way=>{const to=neighbour(way);if(!to)return'';const name=w.tasks.find(t=>t.id===to.id)?.title,label=`${way<0?'Back':'Forward'}${to.id===here?' to the message':name?` to ${name}`:''}`;
 return `<button type="button" id="task-${way<0?'back':'forward'}" class="step-task" data-step-task="${way}" aria-label="${esc(label)}" title="${esc(label)}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${way<0?'M16 10H4M9 5l-5 5 5 5':'M4 10h12M11 5l5 5-5 5'}"/></svg></button>`;}).join('');
type TaskViewInput={w:Workspace;t:Task;editor:ReturnType<typeof taskEditorValue>;analysis:ReturnType<typeof analyze>;candidates:NextCandidate[];deviceDrafts:ReadonlySet<string>;renderNow:number;breadcrumbs:{navigation:string;reveal:string};conversation:Conversation};
// The selected task's pane: title, why line, next step, notes, timer and the task details; the beta puts the details in a chip row.
export function taskView({w,t,editor,analysis,candidates,deviceDrafts,renderNow,breadcrumbs,conversation}:TaskViewInput):string {
  // A beta parent with open steps lists them in place of its own action; its circle says how many.
  const steps=w.tasks.filter(c=>c.parent===t.id&&(c.state==='open'||c.state==='blocked'));
  // The beta's filled check is the whole of "Completed": its tooltip says when. A blocked task's circle carries the sidebar's ⊘.
  const doneAt=(t.state==='done')?w.taskOperations?.filter(op=>op.changes.some(c=>c.taskId===t.id&&c.after==='done')).at(-1)?.at:undefined;
  const doneTitle=t.state==='done'?doneAt===undefined?'Reopen task':`Completed ${localDisplay(doneAt)} · Reopen task`:(steps.length?`Complete task · ${steps.length} open step${steps.length===1?'':'s'}`:'Complete task');
  const blocked=t.state==='blocked';
  const taskActions=`<button id="done" type="button" class="conversation-completion" aria-label="${t.state==='done'?'Reopen task':'Complete task'}" title="${esc(doneTitle)}" aria-pressed="${t.state==='done'}" ${completionIntent?'disabled':''}><span class="completion-circle ${t.state==='done'?'completed':blocked?'blocked':''}" aria-hidden="true">${conversation.holdsDone?TICK:t.state==='done'?'✓':blocked?'⊘':''}</span></button>`;
  const later=`<button id="later" type="button" aria-label="Not now" title="Not now: Next leaves this task out for an hour">${PI.aside}</button>`;
  // A task My next task offers says where it stands and why, beside its title, on every press;
  // a deadline reason replaces the due chip.
  const rank=candidates.findIndex(c=>c.task.id===t.id),place=candidates[rank];
  const override=place&&(analysis.personalModes?.get(t.id)===1?'An unanswered personal message needs your reply. Task-work blockers remain shown below.':(deviceDrafts.has(t.id)||analysis.personalModes?.get(t.id)===2)?'Review your changed task or conversation draft.':'');
  const reason=place?override||nextReasonText(place,renderNow,undefined,available):waitingFor(w,t.id)||('');
  const nextSpecial=analysis.personalModes?.get(t.id)===1?'Read the current personal message below and write a reply.':analysis.personalModes?.get(t.id)===2?(nativeDraftChanged(w,t.id)?'Review the imported task draft below and choose which saved version to keep.':w.nativeAmendmentDrafts?.some(d=>d.taskId===t.id)?'Review the native edit or withdrawal draft below. Choose a local outcome or keep its source.':'Resume your message or edit draft in the conversation below.'):t.completable===false?'Choose a child task or add work under this node. Archive it when the branch has no unfinished work.':'';
  const timerAttributes=`${place?'data-timer-source="next"':''} ${''}`;
  // The beta's one time control: the task's time, counting while focused time gathers; pressing it keeps counting after you leave.
  const timerPill=timerPillHtml(w,t,timerAttributes);
  // The beta edits the next action where it is read; it saves as typed, outside the title and notes draft.
  // Notes keep the title's explicit draft and Save, so they are edited here once, with that Save beside them.
  // Beta: a parent's notes come before its steps, as a leaf's come after its action. Every task has its time, whatever its state; a closed one, or one with open steps, no ☾.
  // An open task's step list ends with a ＋ circle that starts New task inside it, so a leaf has a place for its first step.
  // Each step's circle completes it in place, as the outline's row circle does; its title opens it.
  const closed=t.state==='done'||t.state==='dropped';
  const childSteps=steps.length||!closed?`<ul class="child-steps" aria-label="Open steps">${steps.map(c=>`<li><button type="button" class="step-complete" data-step-complete="${esc(c.id)}" aria-label="Complete step" title="Complete step"><span class="completion-circle${c.state==='blocked'?' blocked':''}" aria-hidden="true">${c.state==='blocked'?'⊘':''}</span></button><a href="${esc(taskLink(w.id,c.id))}" data-child-step="${esc(c.id)}"><span>${esc(c.title)}</span></a></li>`).join('')}${closed?'':`<li><a href="#" id="add-step" role="button" data-add-step="${esc(t.id)}" aria-label="Add step" title="Add step"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg></a></li>`}</ul>`:'';
  // Beta: a task's next step is its first open subtask. Older Next step text still shows, with a press that makes it one; without text there is no line.
  const nextText=t.action.trim()?`<p class="next-step-head"><span>Next step</span>${closed?'':'<button type="button" id="next-step-subtask" class="quiet">Make it a subtask</button>'}</p>${actionView(t.action)}<label><span class="visually-hidden">Next action</span><textarea id="edit-action" rows="2">${esc(t.action)}</textarea></label>`:'';
  const nextStep=`${steps.length||!nextSpecial&&!nextText?'':`<div class="next-action">${nextSpecial?`<p>${nextSpecial}</p>`:''}${nextText}</div>`}
      <div class="context">${taskNotesField(editor.context,editor.disabled,true)}${tellNotesButton(t)}<div data-search-context="context" hidden></div>${taskEditorPanel(t)}</div>${childSteps}
      <div class="timer">${timerPill}${closed||steps.length?'':later}${nothingLogged(w,t.id)?'':`<p id="logged-summary" class="muted over-estimate" ${loggedOverEstimate(w,t)?'':'hidden'}>${esc(loggedSummary(w,t))}</p>`}</div>`;
  const says=t.state==='open'||t.state==='blocked'&&!!place?.answered?.needs,why=place&&says?esc(override||(place.reason==='priority'&&!place.slack&&!place.answered&&!place.steps&&!place.closed&&place.review===undefined?place.unblocks?.()??'':reason)):'';
  const agent=(raisedByNext===t.id&&t.state==='open')?escalatedBy(t.id):undefined,ranked=!says||override?'':agent?escalationWhy(w,t.id,agent.name,renderNow,unkeptOwnerTasks()):place?priorityWhy(place):'';
  const whyNow=whyThis(w,t,ranked,candidates,renderNow);
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,named=place&&t.state==='open'&&t.holdUntil<=renderNow&&!t.repeat?namedDay({title:t.title,action:t.action,notes:t.context},localDate(renderNow,zone)):null,from=named?localInstant(named.day,'00:00',zone):0;
  const notUntil=named?`<button type="button" id="not-until-day" class="quiet" data-until="${from}" title="Next leaves this task out until then">Not until ${esc(dayWords(from))}</button>`:'';
  // Shown while the pinned heading is scrolled to one line: back up to the notes and the property row.
  // A blank page while the task has no notes.
  const notes=!!t.context.trim(),notesJump=`<button id="jump-notes" class="task-share" type="button" aria-label="${notes?'Go to notes':'Go to notes (none yet)'}" title="${notes?'Go to notes':'Go to notes (none yet)'}">${notesIcon(notes)}</button>${conversation.empty&&messagesShown()?'':jumpMessages(messagesShown()?0:newAnswers(t.id))}`,due=dueChip(t,renderNow);
  // An agent's question is right there in the conversation, so the line only says there is one, and a press goes to it.
  const ask=says&&!override&&place?.answered?.needs&&place.answered.id&&reason.includes(`${place.answered.agent} needs an answer`)?place.answered:undefined,whyText=ask?`<button type="button" class="quiet" data-why-message="${esc(ask.id!)}" title="Go to what ${esc(ask.agent)} asked">${esc(ask.agent)} needs an answer</button>`:why;
  // What it is set to stands beside the title's icons and why Next chose it under that; a task with nothing set has why there.
  const whyLine=agent?`<section class="task-why" data-long="" aria-label="Why this task"><p class="task-why-line">${esc(agent.ask)}</p><button type="button" class="quiet" data-awaiting-action="list">Choose</button>${whyNow.tip}</section>`:why||notUntil?`<section class="task-why"${!ask&&why.length>LONG?' data-long=""':''}${place&&why.length>SHORT?' data-crowded=""':''} aria-label="Why this task">${why?`<p class="task-why-line">${whyText}</p>`:''}${why?whyNow.tip:''}${place&&place.steps!=='meeting'?notUntil||'<button type="button" id="not-until" class="quiet" aria-haspopup="dialog" aria-controls="property-start" aria-expanded="false" title="Next leaves this task out until the day you choose">Not until…</button>':''}</section>`:'',properties=taskProperties(w,t,analysis,candidates,renderNow),lead=/class="property-chip/.test(properties)?properties+whyLine+whyNow.line:whyLine+whyNow.line+properties;
  return `
      ${breadcrumbs.navigation}
      ${taskTitleField(editor.title,editor.disabled,headingPriority(w,t,renderNow)+assigneeButton(w,t)+notesJump+taskShareButton()+moreButton(w,t,renderNow)+(due?`<span class="head-due">${due}</span>`:''),(stepArrows(w,t.id))+(conversation.holdsDone?'':taskActions))}
      ${lead}
      <div class="title-search-contexts" data-search-context="title" hidden></div>
      <section id="search-occurrences" class="search-occurrences" aria-label="Search matches in selected task" ${!searchNeedle(searchQuery)?'hidden':''}>${occurrencePanel()}</section>
      <div class="detail-scroll" id="notes-panel">${globalThis.TASKANDEYE_HOSTED?agentAskPanel(t):''}${emailPanel(t)}<section class="task-essentials" aria-label="Next step"${place?' data-next-offered=""':''}>${lifecycleNotices(t)}${nextStep}</section><div data-search-context="additional" hidden></div>${nativeDraftPanel(t.id)}${nativeTaskPanel(t.id)}${completionPanel()}</div>${acrossEdge()}${conversation.body}${conversation.composer(conversation.holdsDone?taskActions:'')}`;
  
}
