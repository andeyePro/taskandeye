import{aiHidden}from'../hide-ai';
import{ASK_AFTER_CHOICES}from'../still-doing';
import{STRATEGY_KEY,strategyFor,shareStrategy,loadStrategy,updateStrategy,hoursProblem,ruleProblem,topLevelTasks,MARGIN_CHOICES,QUICK_LENGTHS,TIERS,type DeadlineMargin,type Effect,type ScheduleRule,type Strategy,type Tier,type Weekday,type WorkingHours}from'../strategy';
import{backgroundRender,commit,local,render,workspaceView}from'./state';
import{error}from'./dom';
import{keepPanels}from'./panel-keeper';
import type{PriorityRanking}from'../decimal-priority';
import{quickLength,withQuickLength}from'../quick-first';
import{escapeHtml as esc}from'../plain-links';
import{notificationAccess,notificationsWork,requestNotificationAccess}from'./urgent-questions';
import{notificationNote}from'../urgent-questions';
import{SETTINGS,type StrategyRow}from'../settings-registry';
import'../strategy.css';

const DAYS:readonly[Weekday,string][]=[[1,'Mon'],[2,'Tue'],[3,'Wed'],[4,'Thu'],[5,'Fri'],[6,'Sat'],[0,'Sun']];
// The beta's priorities are numbers: a rule's Now, Next or Later gives its context 3, 2 or 1 (decimalWords).
const BETA_EFFECTS:readonly[Effect,string,string][]=[[1,'3','Importance 3'],[2,'2','Importance 2'],[3,'1','Importance 1'],['off','Off','Off: after everything else']];
const MULTIPLIER_EFFECTS:readonly[Effect,string,string][]=[[1,'Now ×1.5','Now: importance ×1.5'],[2,'Next ×1','Next: importance ×1'],[3,'Later ×0.5','Later: importance ×0.5'],['off','Off','Off: after everything else']];
const TIER_NAMES:Record<Tier,string>={p1:'Now',p2:'Next',p3:'Later',none:'No importance'};
const clock=(h:number):string=>h===24?'midnight':`${String(h).padStart(2,'0')}:00`;
const option=(value:string|number,label:string,selected:boolean):string=>`<option value="${esc(String(value))}" ${selected?'selected':''}>${esc(label)}</option>`;
const deviceIcon='<svg class="sheet-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><rect x="4" y="4.5" width="12" height="8.5" rx="1"/><path d="M2 15.5h16"/></svg>';
const closeIcon='<svg class="sheet-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 5l10 10M15 5 5 15"/></svg>';
// The beta draws each setting as a row: a glyph and its name, then segments, with a line saying what it does under them. A schedule rule is a context,
// seven day circles, the hours and the priority it takes. Settings draws the same rows (strategyRow) under its own names and lines, and
// both bind them with bindStrategyRows, so each control has one implementation. The agents' rows are drawn in Settings only.
const glyph=(paths:string)=>`<svg class="sheet-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">${paths}</svg>`;
const G={
  quick:glyph('<path d="M11 2.5 4.5 11H10l-1 6.5L15.5 9H10Z"/>'),
  deadline:glyph('<rect x="3" y="4.5" width="14" height="12" rx="1.5"/><path d="M3 8.5h14M7 3v3M13 3v3"/>'),
  schedule:glyph('<circle cx="10" cy="10.5" r="6.5"/><path d="M10 7v3.5l2.5 1.5M8 2.5h4"/>'),
  rank:glyph('<path d="M5 16V9M10 16V4M15 16v-5"/>'),
  hours:glyph('<circle cx="10" cy="10" r="7"/><path d="M10 5.5V10h3.5"/>'),
  untouched:glyph('<path d="M4 4.5h5l-5 6h5M11 9.5h5l-5 6h5"/>'),
  add:glyph('<path d="M10 4.5v11M4.5 10h11"/>'),
  trash:glyph('<path d="M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11"/>')
};
const MARGIN_SHORT:Record<DeadlineMargin,[string,string]>={auto:['Auto','Auto: the work left'],0:['0','No margin'],30:['30m','30 min'],120:['2h','2 h'],1440:['1d','1 day']};
const DAY_LETTERS:Record<Weekday,string>={1:'M',2:'T',3:'W',4:'T',5:'F',6:'S',0:'S'};
const segments=(attributes:string,name:string,label:string,choices:readonly[string|number,string,string][],chosen:string|number)=>`<fieldset ${attributes} aria-label="${esc(label)}">${choices.map(([value,text,title])=>`<label title="${esc(title)}"><input type="radio" name="${name}" value="${esc(String(value))}" aria-label="${esc(title)}" ${value===chosen?'checked':''}>${esc(text)}</label>`).join('')}</fieldset>`;
const settingOf=(id:StrategyRow)=>SETTINGS.find(s=>s.control.kind==='strategy'&&s.control.row===id)!;
// Each row says what it does in a line under its name, in the sheet and in Settings; More opens the longer explanation in place.
export const strategyExplain=(id:StrategyRow,{tip}:RowParts,tag='p')=>`<${tag} class="strategy-explain">${esc(settingOf(id).explain)} <button type="button" class="strategy-more" aria-expanded="false" aria-controls="strategy-more-${id}">More</button></${tag}><${tag} class="strategy-more-text" id="strategy-more-${id}" hidden>${esc(tip)}</${tag}>`;
const row=(id:StrategyRow,parts:RowParts)=>`<div class="strategy-setting" data-strategy="${id}" data-setting="${settingOf(id).path}"><section class="strategy-row"><span class="strategy-name">${parts.icon}<span>${esc(parts.name)}</span></span>${parts.control}</section>${strategyExplain(id,parts)}${parts.after??''}</div>`;
function betaRuleMarkup(rule:ScheduleRule,index:number,contexts:readonly{id:string;title:string}[],decimal:boolean):string{
  const known=contexts.some(t=>t.id===rule.taskId),problem=ruleProblem(rule,local.workspace);
  return `<li data-rule="${index}"><select class="rule-task" aria-label="Context">${known?'':option(rule.taskId,'(no longer at the top level)',true)}${contexts.map(t=>option(t.id,t.title,t.id===rule.taskId)).join('')}</select>
  ${dayCircles('class="rule-days"','rule-day',rule.weekdays)}
  ${hourSelects('class="rule-from"','class="rule-to"',rule)}
  ${segments('class="b-segments rule-effect"',`rule-effect-${index}`,'Make it',decimal?MULTIPLIER_EFFECTS:BETA_EFFECTS,rule.effect)}
  <button type="button" class="rule-remove" aria-label="Remove rule" title="Remove rule">${G.trash}</button>
  ${problem?`<p class="rule-problem" role="alert">${esc(problem)}</p>`:''}</li>`;
}
export const dayCircles=(attributes:string,box:string,weekdays:readonly Weekday[])=>`<fieldset ${attributes} aria-label="Days">${DAYS.map(([day,name])=>`<label title="${name}"><input type="checkbox" class="${box}" value="${day}" aria-label="${name}" ${weekdays.includes(day)?'checked':''}>${DAY_LETTERS[day]}</label>`).join('')}</fieldset>`;
const hourSelects=(from:string,to:string,{from:start,to:end}:{from:number;to:number})=>`<span class="rule-hours"><select ${from} aria-label="From">${Array.from({length:24},(_,h)=>option(h,clock(h),h===start)).join('')}</select>–<select ${to} aria-label="To">${Array.from({length:24},(_,i)=>option(i+1,clock(i+1),i+1===end)).join('')}</select></span>`;
// Working hours: the hours a deadline leaves, which decide how urgent its work is (urgency.ts). Several ranges, added and removed
// as schedule rules are; the last one stays.
const hoursList=(list:readonly WorkingHours[])=>`<ul class="strategy-hours">${list.map((h,i)=>`<li data-hours="${i}"><span class="hours-line">${hourSelects('class="hours-from"','class="hours-to"',h)}${list.length>1?`<button type="button" class="rule-remove" aria-label="Remove working hours" title="Remove working hours">${G.trash}</button>`:''}</span>${dayCircles('class="rule-days"','hours-day',h.weekdays)}${hoursProblem(h)?`<p class="rule-problem" role="alert">${esc(hoursProblem(h)!)}</p>`:''}</li>`).join('')}</ul>`;
const wholeBudget=(s:Strategy)=>Object.values(s.budget).every(Number.isInteger);
const budgetProblem=(s:Strategy)=>wholeBudget(s)?'':'<p class="rule-problem" role="alert">Agents get your budget and Default on silence only when every budget is a whole number.</p>';
const SILENCE_SHORT:Record<Tier,[string,string]>={p1:['3+','Importance 3 and above'],p2:['2','Importance 2'],p3:['1','Importance 1'],none:['None','Below 1, or none']};
// tip: the longer explanation that More opens.
type RowParts={name:string;tip:string;icon:string;control:string;after?:string};
// One row's name, tooltip, glyph and control, with what goes under it (a rule list); null where it does not apply.
export function strategyRow(id:StrategyRow,s:Strategy=effective()):RowParts|null{
  const contexts=topLevelTasks(local.workspace),decimal=local.workspace.priorityPolicy==='decimal-v1';
  switch(id){
    case 'quick':return{name:'Quick wins',tip:'Quick wins come before Priority only while you switch on Quick wins first, in the clock at the top. It goes off by itself, after the number of tasks or the time you choose there.',icon:G.quick,control:segments('id="strategy-quick" class="b-segments"','strategy-quick','A quick win takes up to',QUICK_LENGTHS.map(n=>[n,`${n}m`,`${n} min`]),quickLength())};
    case 'margin':return{name:'Start early',tip:decimal?'How early a hard deadline brings back a task you put off'+(aiHidden()?'':', and makes an agent’s question urgent')+'. Auto allows for the work left.':'How early My next task brings deadline work forward. Auto allows for the work left.',icon:G.deadline,control:segments('id="strategy-margin" class="b-segments"','strategy-margin','Start deadline work early by',MARGIN_CHOICES.map(m=>[m,...MARGIN_SHORT[m]]),s.deadlineMargin)};
    // Working hours and Urgency apply to number importances only (urgency.ts); other workspaces keep their words.
    case 'hours':return decimal?{name:'Working hours',tip:'When you work, in one or more ranges. Next counts only this time before a deadline when it judges how urgent the work is.',icon:G.hours,control:`<button id="strategy-add-hours" type="button" aria-label="Add working hours" title="Add working hours">${G.add}</button>`,after:hoursList(s.workingHours)}:null;
    case 'ranking':return{name:'Rank by',tip:'How importances rank. Multiply: a task’s importance times the importance of every task above it. Own: each task by its own importance only.',icon:G.rank,control:segments('id="strategy-ranking" class="b-segments"','strategy-ranking','Rank importances by',[['multiplicative','Multiply','Multiply by the tasks above'],['absolute','Own','Own importance only']],s.priorityRanking)};
    case 'habit':{
      return null;
    }
    case 'ask':return{name:'Still doing?',tip:'Asks about a task nothing has changed on for this long, at most three a day.',icon:G.untouched,control:segments('id="strategy-ask" class="b-segments"','strategy-ask','Ask about tasks untouched for',ASK_AFTER_CHOICES.map(n=>[n,n?`${n}d`:'Off',n?`${n} days`:'Off']),s.askAfterDays)};
    case 'schedule':return{name:'Schedule',tip:'Each top-level task is a context. '+(decimal?'At set times, multiply the importance of everything in one (Now ×1.5, Next ×1, Later ×0.5), or turn it off. Tasks with no time to spare before their deadline still come through.':'Give one a different importance at set times, or turn it off. Overdue and due-today tasks still come through.')+' When rules overlap, the one with fewer days wins, then the one with fewer hours, then the lower one in the list.',icon:G.schedule,control:`<button id="strategy-add-rule" type="button" aria-label="Add schedule rule" title="Add schedule rule" ${contexts.length?'':'disabled'}>${G.add}</button>`,after:s.schedule.length?`<ul class="strategy-rules">${s.schedule.map((rule,i)=>betaRuleMarkup(rule,i,contexts,decimal)).join('')}</ul>`:''};
    case 'budget':return{name:'Budget',tip:'How many credit windows an agent may spend on one task. Now tasks get the project cap, and no task gets more than it.',icon:G.quick,control:`<div class="strategy-budget">${([['strategy-cap','Project cap',s.budget.projectCap],['strategy-p2','Next',s.budget.p2],['strategy-p3','Later',s.budget.p3],['strategy-none','None',s.budget.none]] as const).map(([id,label,value])=>`<label>${label} <input type="number" id="${id}" min="0" step="1" inputmode="numeric" value="${value}"></label>`).join('')}</div>`,after:budgetProblem(s)};
    case 'silence':return{name:'Default on silence',tip:'An agent that asks a question and gets no answer by the latest start may go ahead with the default it stated, for tasks at these importances.',icon:G.quick,control:`<fieldset id="strategy-silence" class="b-segments" aria-label="Go ahead for tasks at">${TIERS.map(tier=>{const[text,title]=decimal?SILENCE_SHORT[tier]:[TIER_NAMES[tier],TIER_NAMES[tier]];return `<label title="${esc(title)}"><input type="checkbox" id="strategy-silence-${tier}" aria-label="${esc(title)}" ${s.defaultOnSilence[tier]?'checked':''}>${esc(text)}</label>`;}).join('')}</fieldset>`,after:budgetProblem(s)};
    case 'notify':return{name:'Urgent notifications',tip:'When an agent’s question has to be answered now so a hard deadline above it can still be met, Task&I shows a notification, once per question, while it is open in a browser tab.',icon:G.quick,control:`<label class="b-switch"><input type="checkbox" role="switch" id="strategy-notify" aria-label="Notify me when an agent’s question becomes urgent" ${s.notifyUrgentQuestions?'checked':''}></label>`,after:s.notifyUrgentQuestions?`<p id="strategy-notify-status" class="settings-status">${esc(notifyStatus())}</p>`:''};
  }
}
const notifyStatus=()=>notificationNote(true,notificationAccess())||(notificationsWork()?'Notifications are on for this browser.':'This browser can’t show notifications here, so Task&I shows urgent questions in a banner at the top of the page instead.');
const SHEET_ROWS:readonly StrategyRow[]=['quick','margin','hours','ranking','habit','ask','schedule'];
function betaMarkup(s:Strategy):string{
  return `<header data-setting="strategy"><h2 id="strategy-title">Strategy</h2><span class="strategy-scope" role="img" aria-label="Saved on this device. Working hours and Rank by follow you to all your devices." title="Saved on this device. Working hours and Rank by follow you to all your devices.">${deviceIcon}</span><button id="close-strategy" type="button" aria-label="Close" title="Close" autofocus>${closeIcon}</button></header><div class="task-help-content">
  ${SHEET_ROWS.map(id=>{const parts=strategyRow(id,s);return parts?row(id,parts):'';}).join('')}</div>`;
}
// The rows' changes, wherever they are drawn: each row reads only its own controls. redraw draws the rows again, focusing a selector.
export function bindStrategyRows(root:HTMLElement,redraw:(focus?:string)=>void):void{
  const save=(next:Strategy|null,focus?:string)=>{if(!next)return;saveStrategy(next);if(focus!==undefined)redraw(focus);};
  root.addEventListener('change',event=>{
    const box=(event.target as Element).closest<HTMLElement>('[data-strategy]');if(!box||!root.contains(box))return;
    const notify=(event.target as Element).closest<HTMLInputElement>('#strategy-notify'),id=box.dataset.strategy as StrategyRow;
    if(notify?.checked)notificationsWork(true);
    // Budget and silence redraw to show or clear the whole-number line; notifications to say what the browser allows.
    save(readRow(id,box,effective()),notify?'#strategy-notify':id==='budget'||id==='silence'?'#'+(event.target as Element).id:undefined);
    if(notify?.checked&&notificationAccess()==='default')void requestNotificationAccess().then(()=>{if(root.isConnected)redraw('#strategy-notify');render();});
  });
  root.addEventListener('click',event=>{
    const target=event.target as Element,item=target.closest<HTMLElement>('[data-rule]'),range=target.closest<HTMLElement>('[data-hours]'),more=target.closest<HTMLButtonElement>('.strategy-more');
    if(more){const open=more.getAttribute('aria-expanded')!=='true',text=root.querySelector<HTMLElement>('#'+more.getAttribute('aria-controls'));more.setAttribute('aria-expanded',String(open));more.textContent=open?'Less':'More';if(text)text.hidden=!open;}
    else if(target.closest('#strategy-add-rule')){const first=topLevelTasks(local.workspace)[0];if(!first)return;const s=effective(),index=s.schedule.length;save({...s,schedule:[...s.schedule,{taskId:first.id,weekdays:[6,0],from:0,to:24,effect:1}]},`[data-rule="${index}"] .rule-task`);}
    else if(target.closest('#strategy-add-hours')){const s=effective();save({...s,workingHours:[...s.workingHours,{...s.workingHours.at(-1)!}]},`[data-hours="${s.workingHours.length}"] .hours-from`);}
    else if(range&&target.closest('.rule-remove')){const s=effective();save({...s,workingHours:s.workingHours.filter((_,i)=>i!==Number(range.dataset.hours))},'#strategy-add-hours');}
    else if(item&&target.closest('.rule-remove')){const s=effective();save({...s,schedule:s.schedule.filter((_,i)=>i!==Number(item.dataset.rule))},'#strategy-add-rule');}
  });
}
// A problem is shown beside its rule or range and nothing is saved until it is fixed.
function flagged(items:readonly HTMLElement[],problems:readonly(string|null)[]):boolean{
  let broken=false;
  items.forEach((item,i)=>{let line=item.querySelector<HTMLElement>('.rule-problem');const problem=problems[i];if(problem){broken=true;if(!line){line=document.createElement('p');line.className='rule-problem';line.setAttribute('role','alert');item.append(line);}line.textContent=problem;}else line?.remove();});
  return broken;
}
function readRow(id:StrategyRow,box:HTMLElement,s:Strategy):Strategy|null{
  switch(id){
    case 'quick':return withQuickLength(s,Number(choice(box,'#strategy-quick')));
    case 'margin':return{...s,deadlineMargin:margin(choice(box,'#strategy-margin'))};
    case 'ranking':return{...s,priorityRanking:choice(box,'#strategy-ranking') as PriorityRanking};
    case 'habit':return{...s,allowForHabit:box.querySelector<HTMLInputElement>('#strategy-habit')!.checked};
    case 'ask':return{...s,askAfterDays:Number(choice(box,'#strategy-ask'))};
    case 'schedule':{const schedule=readRules(box);return flagged([...box.querySelectorAll<HTMLElement>('[data-rule]')],schedule.map(rule=>ruleProblem(rule,local.workspace)))?null:{...s,schedule};}
    case 'hours':{const ranges=[...box.querySelectorAll<HTMLElement>('[data-hours]')],workingHours=ranges.map(item=>({weekdays:[...item.querySelectorAll<HTMLInputElement>('.hours-day:checked')].map(b=>Number(b.value) as Weekday),from:Number(choice(item,'.hours-from')),to:Number(choice(item,'.hours-to'))}));return flagged(ranges,workingHours.map(hoursProblem))?null:{...s,workingHours};}
    case 'budget':{const budget={projectCap:number(box,'strategy-cap'),p2:number(box,'strategy-p2'),p3:number(box,'strategy-p3'),none:number(box,'strategy-none')};return Object.values(budget).some(Number.isNaN)?null:{...s,budget};}
    case 'silence':{const silence={} as Record<Tier,boolean>;for(const tier of TIERS)silence[tier]=box.querySelector<HTMLInputElement>(`#strategy-silence-${tier}`)!.checked;return{...s,defaultOnSilence:silence};}
    case 'notify':return{...s,notifyUrgentQuestions:box.querySelector<HTMLInputElement>('#strategy-notify')!.checked};
  }
}
// Every place that shows the strategy hears each change: this tab's (saveStrategy) and another tab's (the storage event), and
// Next follows at once.
const watchers=new Set<()=>void>();
export function watchStrategy(redraw:()=>void):()=>void{watchers.add(redraw);return()=>{watchers.delete(redraw);};}
function saveStrategy(next:Strategy):void{save(next);for(const redraw of watchers)redraw();render();}
let pending:Strategy|undefined;
const effective=():Strategy=>pending??strategyFor(local.workspace);
function save(next:Strategy):void{
  const before=effective();updateStrategy(next);
  const ranking=next.priorityRanking!==before.priorityRanking,hours=JSON.stringify(next.workingHours)!==JSON.stringify(before.workingHours);
  if(!ranking&&!hours)return;
  const now=Date.now(),changed={...hours?{workingHours:next.workingHours}:{},...ranking?{priorityRanking:next.priorityRanking}:{}};pending=next;
  void commit(current=>shareStrategy(current.workspace,changed,now)?{...current,dirty:true}:null,false,{view:workspaceView}).then(()=>{if(pending===next)pending=undefined;},e=>{error(e);if(pending!==next)return;pending=undefined;for(const redraw of watchers)redraw();});
}
// Another tab saved: read it again. Saving what was read writes the same text, so no tab hears a storage event back.
addEventListener('storage',event=>{if(event.key!==STRATEGY_KEY&&event.key!==null)return;updateStrategy(loadStrategy());for(const redraw of watchers)redraw();backgroundRender();});
const choice=(root:ParentNode,selector:string):string=>{const control=root.querySelector(selector);return control instanceof HTMLSelectElement?control.value:control?.querySelector<HTMLInputElement>('input:checked')?.value??'';};
const margin=(value:string):DeadlineMargin=>value==='auto'?'auto':Number(value) as DeadlineMargin;
const number=(dialog:ParentNode,id:string):number=>{const input=dialog.querySelector<HTMLInputElement>('#'+id)!,value=Number(input.value);return input.value.trim()!==''&&Number.isFinite(value)&&value>=0?value:NaN;};
function readRules(dialog:ParentNode):ScheduleRule[]{
  return[...dialog.querySelectorAll<HTMLElement>('[data-rule]')].map(item=>{const value=(selector:string)=>choice(item,selector),effect=value('.rule-effect');
    return{taskId:value('.rule-task'),weekdays:[...item.querySelectorAll<HTMLInputElement>('.rule-day:checked')].map(box=>Number(box.value) as Weekday),from:Number(value('.rule-from')),to:Number(value('.rule-to')),effect:effect==='off'?'off':Number(effect) as Effect};});
}
// Reads the whole page; a rule problem is shown beside its rule and nothing is saved until it is fixed.
// The Strategy page, from Settings: every prioritisation choice on this device, saved as it changes.
export function showStrategy(invoker:Element|null=document.activeElement):void{
  const existing=document.querySelector<HTMLDialogElement>('#strategy-dialog');if(existing){existing.focus();return;}
  const dialog=document.createElement('dialog');dialog.id='strategy-dialog';dialog.className='task-help strategy-dialog';dialog.setAttribute('aria-labelledby','strategy-title');
  const draw=(focus?:string)=>{const panels=keepPanels(document,false);dialog.innerHTML=(betaMarkup)(effective());dialog.querySelector<HTMLButtonElement>('#close-strategy')!.onclick=()=>dialog.close();panels();if(focus)dialog.querySelector<HTMLElement>(focus)?.focus();};
  bindStrategyRows(dialog,draw);
const unwatch=watchStrategy(()=>{if(!dialog.contains(document.activeElement)||document.activeElement===dialog)draw();});
dialog.addEventListener('close',unwatch,{once:true});
  dialog.addEventListener('close',()=>{dialog.remove();const target=invoker instanceof HTMLElement&&invoker.isConnected&&invoker.getClientRects().length?invoker:document.getElementById('native-settings')?.getClientRects().length?document.getElementById('native-settings'):document.getElementById('native-toolbar-more');target?.focus({preventScroll:true});},{once:true});
  draw();document.body.append(dialog);dialog.showModal();
}
