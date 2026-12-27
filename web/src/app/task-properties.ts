// Beta task card: one row of chips for the properties a task has, a "+" menu for the ones it could have and a ⋯ for
// the rare actions. Each popover edits one property with the existing control ids and saves as soon as a value is chosen.
import{aiHidden}from'../hide-ai';
import{SELF}from'../participants';
import{MESSAGES}from'./panels';
import{declareFeatures,type Task,type Workspace}from'../model';
import type{analyze}from'../core';
import{anyDevice,assignedAway,choosableDevices,deviceNeeds,doableHere,hereNames,inheritedNeed,needLabel,needText,ownDevices,ownNeeds,flagFigure,ownFigures,waitsWords,priorityFactors,priorityFigures,priorityTip,sumTerms,urgencyFigures,messageHold,urgencyTip,shortWhen,unlinkedTie,type NextCandidate}from'../priority-navigation';
import{KINDS_SHOWN,deviceLabel,deviceTag,isMac}from'../platform';
import{effectiveAgentProject,vibeLink}from'../agent-project';
import{priorityLabel}from'../core';
import{DEFAULT_PRIORITY}from'../decimal-priority';
import{repeatLabel,ruleText}from'../repeats';
import{metadata}from'../task-metadata';
import{escapeHtml as esc}from'../plain-links';
import{localDisplay,localInputValue,parseLocalInput}from'./local-date-input';
import{commit,local,render,selectTask,selected,taskLifecycleIntent,workspaceView}from'./state';
import{hiddenKinds,tieTarget,unlinkedDevices}from'../device-names';
import{activePlace,doableAt,inheritedPlaces,livePlaces,placeName,placeNeeds,placeNeedText,placeTag,ownPlaces}from'../places';
import{error,message as notice}from'./dom';
import{setMessageBlocking}from'../conversation';
import{dismissAwaiting}from'../awaiting';
import{nextConversation}from'./browser-agent-connection';
import{isMeetingTag}from'../meetings';
import{ESTIMATE_UNITS,chosenEstimateUnit,estimateDisplay,estimateText,stepEstimate,type EstimateUnit}from'../estimate-units';
import{AGENT_PERSONAS,agentOf,assignTask,taskAssignee}from'../agent-exchange';
import{awaitingBadge}from'./awaiting';
import{AGENT_GLYPH,PERSON_GLYPH,avatarPair,unkeptOwnerTasks,workingMark}from'./agent-exchange';
import{agentName,connectedPersonas}from'./agent-connections';
import{importanceTrail,prerequisiteChips,prerequisitesPopoverBody}from'./outline';
import{repeatPopoverBody}from'./repeat';
import{allStepsDone,changeTask,dateEditor,deadlineField,estimateEditor,pinIcon,promisedEditor,readinessStatus,saveBasicDate,saveDeadline,saveDeadlineFixed,saveQuantity,saveStart,secondDeadline,shownDeadline,tagsEditor,taskOverflow,trashIcon}from'./task-panel';
import{flushTaskEditor}from'./task-editor';
import{infoTip}from'./detail-groups';
import{openTaskPopover,popoverAnchor}from'../task-content-preferences';
import{bulkPicking,provideBulkParts}from'./bulk-select';
import{holdDateChanges}from'./date-hold';
import{coarsePointer}from'../keyboard-shortcuts';
import{blockedBy,openBlockers,titleList}from'../blockers';
import{taskLink}from'../navigation';
import{ruleReason}from'../strategy';
import{WAIT_STEPS_TAG,waitsForSteps}from'../wait-steps';
import{provideClosePopover,waitForSteps}from'./wait-for-steps';
import{importanceShown}from'./top-bar-setting';
import{SCHEDULE_GLYPH,flagGlyph,orderGlyph}from'./bar-glyphs';
import{NEED_GLYPHS}from'./need-glyphs';
import{blockedNow,blockerChange,blockerGlyph,blockerWords}from'./blocked-rows';
import{closeFinished,finishedPost,keepFinished}from'./finished';
import type{Blocker}from'../blocked';
import{keepPanels}from'./panel-keeper';

const icon=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
export const PI={
 ...NEED_GLYPHS,
 priority:icon('<path d="M5 17.5V3M5 3.5h9.5l-2 3.5 2 3.5H5"/>'),
 deadline:icon('<rect x="3" y="4.5" width="14" height="12" rx="2"/><path d="M3 8.5h14M7 2.5v4M13 2.5v4"/>'),
 fixed:pinIcon,
 aim:icon('<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3"/>'),
 review:icon('<path d="M2 10s3-5.5 8-5.5 8 5.5 8 5.5-3 5.5-8 5.5S2 10 2 10z"/><circle cx="10" cy="10" r="2.5"/>'),
 // The clock is an amount of time, as Time available's in the top bar is: what the task needs, what you have.
 estimate:icon('<circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3 2"/>'),
 repeat:icon('<path d="M4 9V8a3 3 0 0 1 3-3h9M13.5 2.5 16 5l-2.5 2.5M16 11v1a3 3 0 0 1-3 3H4M6.5 17.5 4 15l2.5-2.5"/>'),
 tag:icon('<path d="M8 3 6 17M14 3l-2 14M3.5 7.5h13M3 12.5h13"/>'),
 promised:icon('<path d="M3 10h9M9 6.5l3.5 3.5L9 13.5"/><circle cx="16" cy="10" r="1.5"/>'),
terminal:icon('<path d="M3.5 5.5 8 10l-4.5 4.5M10 15h6.5"/>'),
 open:icon('<path d="M7 13 14 6M8 6h6v6"/>'),
 status:icon('<circle cx="10" cy="10" r="7"/><path d="M10 9v5M10 6.5h.01"/>'),
 add:icon('<path d="M3 6h2M9 6h8M3 14h8M15 14h2"/><circle cx="7" cy="6" r="2"/><circle cx="13" cy="14" r="2"/>'),
 clock:icon('<circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3 2"/>'),
 link:icon('<path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-1 1M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l1-1"/>'),
 share:icon('<path d="M6 7H4v10h12V7h-2M10 12V2m-3 3 3-3 3 3"/>'),
 more:icon('<path d="M3 10h.01M10 10h.01M17 10h.01"/>'),
 remove:icon('<path d="m6 6 8 8M14 6l-8 8"/>'),
 trash:trashIcon,
 now:icon('<path d="M5 17.5V3M5 3.5h9.5l-2 3.5 2 3.5H5" fill="currentColor"/>'),
 later:icon('<path d="M5 17.5V3M5 3.5h9.5l-2 3.5 2 3.5H5" stroke-dasharray="2 2"/>'),
 play:icon('<path d="M7 5v10l8-5z"/>'),
 stop:icon('<rect x="5.5" y="5.5" width="9" height="9" rx="1"/>'),
 person:PERSON_GLYPH,
 edit:icon('<path d="M4 16l.8-3.6L13 4.2l2.8 2.8-8.2 8.2Z"/><path d="M11.2 6l2.8 2.8"/>'),
 alert:icon('<path d="M10 3 2.5 16.5h15Z"/><path d="M10 8v4M10 14.2v.3"/>'),
 nobody:icon('<circle cx="10" cy="6.5" r="3"/><path d="M4 17c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M3 3l14 14"/>'),
 steps:icon('<path d="M3 4h8M5 4v11.5h3M5 10h3M10 10h7M10 15.5h7"/>'),
};
type Property='priority'|'deadline'|'aim'|'review'|'start'|'estimate'|'repeat'|'needs'|'device'|'place'|'tags'|'promised'|'assign'|'project';
// The agents connected to this workspace, and any agent that already has a task here, so its chip can be changed.
export const assignable=(w:Workspace)=>Object.keys(AGENT_PERSONAS).filter(p=>connectedPersonas().includes(p)||w.tasks.some(t=>t.tags?.includes('agent:'+p)));
// Assign is offered while there is an agent to choose, or in the hosted build where one can be connected from it, for an
// open task or one an agent has.
const canAssign=(w:Workspace,t:Task)=>(assignable(w).length>0||!!globalThis.TASKANDEYE_HOSTED&&!aiHidden())&&(t.state==='open'||t.state==='blocked'||agentOf(taskAssignee(t))!==null);
// Connect an agent… in Assign and in the message box's To: Account's agents, as Settings › Agents › Connected agents opens them.
export const connectAgent=():void=>{if(globalThis.TASKANDEYE_HOSTED)void import('./settings').then(m=>m.openSheet('agents')).catch(error);};
const openSteps=(w:Workspace,id:string)=>w.tasks.filter(c=>c.parent===id&&(c.state==='open'||c.state==='blocked'));
// Assign hands the task, and with Include subtasks every open step below it, to one assignee. It asks nothing of an agent: a message does.
let includeSteps=true;
function assignBranch(w:Workspace,t:Task,value:string|null,steps:boolean):void{
 const branch=[t];if(steps)for(let i=0;i<branch.length;i++)branch.push(...openSteps(w,branch[i].id));
 for(const x of branch)assignTask(x,value);if(branch.some(x=>x.tags))declareFeatures(w);
}
const defaultPriority=(w:Workspace)=>w.priorityPolicy==='decimal-v1'?DEFAULT_PRIORITY:w.priorityPolicy==='native-numeric-v1'?1000000:2;
// A 15-minute estimate is the default every new task gets, so only another value, or an exact duration, is shown.
const estimateShown=(t:Task)=>t.estimate!==15||t.estimateDuration!==undefined;
// Right-click on a chip, or on its list, opens the Settings that change it (settings.ts).
const settingOf=(property:Property)=>property==='device'?' data-setting="devices"':property==='place'?' data-setting="places"':'';
const chip=(property:Property,glyph:string,label:string,name:string,extra='',after='')=>`<button type="button" class="property-chip${extra}" data-property="${property}"${settingOf(property)} aria-controls="property-${property}" aria-expanded="false" aria-label="${esc(name)}" title="${esc(name)}">${glyph}<span>${esc(label)}</span>${after}</button>`;
// Shown in a popover opened from the flag's panel: back to it (data-from-flag, task-content-preferences.ts).
const BACK=`<button type="button" class="flag-back" data-flag-back aria-label="Back to Priority" title="Back to Priority">${icon('<path d="M12.5 4.5 7 10l5.5 5.5"/>')}</button>`;
// Removing is a trash at the foot of the popover: × would read as close, and Escape or a press outside closes.
const popover=(property:Property,label:string,body:string,remove='',removeId='')=>`<div id="property-${property}" class="property-popover"${settingOf(property)} role="dialog" aria-label="${label}" hidden>${`${BACK}<span class="flag-back-name" aria-hidden="true">${label}</span>`}${body}${remove?`<div class="property-foot"><button type="button"${removeId?` id="${removeId}"`:''} class="property-remove" data-remove-property="${property}" aria-label="${remove}" title="${remove}">${PI.trash}</button></div>`:''}</div>`;
// Value controls that save on press: Priority's three flags and Estimate's common minutes.
const segment=(attr:string,value:number,pressed:boolean,name:string,content:string)=>`<button type="button" ${attr}="${value}" aria-pressed="${pressed}" title="${esc(name)}">${content}</button>`;
// What tasks like this one really took (learned.ts), under the estimate, with one press to use it.
function similarLine(w:Workspace,t:Task):string{
 return'';
 
}
// Dates: Today, Tomorrow and Next week set the field at a usual hour; "…" reveals the field itself, prefixed with the property's glyph.
// The field stays revealed while it has a date, or after "…", across re-renders. Start has no Today: its 17:00 would set aside
// a task that can start now.
const revealedDates=new Set<string>();
const datePick=(t:Task,property:Property,field:string,has:boolean,body:string)=>{const key=JSON.stringify([t.id,property]);return `<div class="date-pick"><div class="property-segments" role="group" aria-label="Quick dates">${([[0,'Today','Today at 17:00, or the next hour once that has passed'],[1,'Tomorrow','Tomorrow at 09:00'],[7,'Next week','Next Monday at 09:00']]as const).filter(([days])=>days||property!=='start').map(([days,name,when])=>`<button type="button" data-date-quick="${days}" data-date-field="${field}" title="${when}">${name}</button>`).join('')}</div><details class="date-more" data-date-key="${esc(key)}" ${has||revealedDates.has(key)?'open':''}><summary aria-label="Choose a date" title="Choose a date">…</summary><div class="date-field">${PI[property==='start'?'aside':property as 'deadline'|'aim'|'review']}${body}</div></details></div>`;};
// One step in the chosen unit (15 minutes for minutes) from the arrows, the keyboard's Up and Down, or the Less and More buttons.
function stepEstimateField(direction:1|-1){
 const number=document.getElementById('edit-estimate')as HTMLInputElement|null,unit=document.getElementById('edit-estimate-unit')as HTMLSelectElement|null;if(!number||!unit)return;
 const current=number.value===''?0:Number(number.value),next=stepEstimate(current,unit.value as EstimateUnit,direction);
 if(!Number.isFinite(current)||next===current)return;number.value=String(next);number.dispatchEvent(new Event('change',{bubbles:true}));
}
// Today is 17:00, or the next hour once that has passed; Tomorrow is 09:00; Next week is the coming Monday at 09:00.
function quickDate(days:number,now=new Date()):number{
 const d=new Date(now);d.setSeconds(0,0);
 if(days===0){d.setMinutes(0);const hour=Math.max(17,now.getHours()+1);if(hour>23)d.setHours(23,59);else d.setHours(hour);return d.getTime();}
 d.setDate(d.getDate()+(days===1?1:7-(d.getDay()+6)%7));d.setHours(9,0);return d.getTime();
}
// A menu item names its property and shows its value when set; its tooltip starts with its name and says the whole value,
// or that it is not set.
const itemTitle=(label:string,value?:Shown)=>!value?`${label}: not set`:value.name.startsWith(label)?value.name:`${label}: ${value.name}`;
const item=(property:Property,glyph:string,label:string,focus:string,value?:Shown,role=' role="menuitem"')=>`<button type="button"${role} data-property="${property}" aria-controls="property-${property}" data-focus="${focus}" title="${esc(itemTitle(label,value))}">${glyph}<span>${label}</span>${value?`<small>${esc(value.label)}</small>`:''}</button>`;
// One of ⋯'s details, drawn as a menu item is, among the panel's buttons.
const detail=(p:Property,value?:Shown)=>item(p,GLYPH[p]!,ITEM[p]![0],ITEM[p]![1],value,'');

// What a task is tied to, a device added and since linked read as the device it was linked to.
const tiedTo=(t:Task,w:Workspace)=>(t.tags??[]).flatMap(tag=>{const need=deviceTag(tag);return need?.startsWith('device:')?['device:'+tieTarget(w,need.slice(7))]:need??[];});
function deviceChoices(w:Workspace,tied:readonly string[],from?:Task):string{
 const hidden=hiddenKinds(w),here=ownDevices()?.here,pressed=(need:string)=>`data-device-choice="${esc(need)}" aria-pressed="${tied.includes(need)}"`;
 const set=from?`<p class="device-inherited">Set on <button type="button" data-open-task="${esc(from.id)}">${esc(from.title||'Untitled task')}</button></p>`:'';
 const kinds=KINDS_SHOWN.filter(k=>!hidden.has(k)||tied.includes(k)).map(k=>`<button type="button" ${pressed(k)}>${esc(deviceLabel(k))}</button>`);
 const own=[...choosableDevices(w).map(({id,name})=>`<button type="button" ${pressed('device:'+id)}${id===here?' title="This device"':''}><span>${esc(name)}</span></button>`),
  ...unlinkedDevices(w).map(({id,name})=>`<button type="button" class="unlinked" ${pressed('device:'+id)} aria-label="${esc(name)}, not linked to a device yet"><span>${esc(name)}</span><small>Not linked yet</small></button>`)];
 const edit='<button type="button" class="device-edit" data-device-edit aria-label="Edit devices">Edit</button>';
 return `${set}<div class="property-segments" role="group" aria-label="Device">${kinds.join('')}${own.length?'':edit}</div>${own.length?`<div class="property-segments own-devices" role="group" aria-label="Your devices">${own.join('')}${edit}</div>`:''}<button type="button" class="device-done" data-device-done>Done</button>`;
}

// The places a task is tied to, even one since removed, so its chip can say so.
const tiedPlaces=(t:Task)=>[...new Set((t.tags??[]).flatMap(tag=>placeTag(tag)??[]))];
function placeChoices(w:Workspace,tied:readonly string[],from?:Task):string{
 const set=from?`<p class="device-inherited">Set on <button type="button" data-open-task="${esc(from.id)}">${esc(from.title||'Untitled task')}</button></p>`:'';
 const list=livePlaces(w),words=list.length?'Edit':'Add a place';
 const choices=list.map(p=>`<button type="button" data-place-choice="${esc(p.id)}" aria-pressed="${tied.includes(p.id)}"><span>${esc(p.name)}</span></button>`).join('');
 return `${set}<div class="property-segments own-devices" role="group" aria-label="Places">${choices}${`<button type="button" class="device-edit" data-place-edit aria-label="${list.length?'Edit places':'Add a place'}">${words}</button>`}</div><button type="button" class="device-done" data-device-done>Done</button>`;
}

// Every property's popover for one task, hidden: the task card's own, and the one a row of the outline opens (rowEditor).
function propertyPopovers(w:Workspace,t:Task,now:number):string{
 const deadline=shownDeadline(t),meta=metadata(t),tied=tiedTo(t,w),inherited=tied.length?null:inheritedNeed(w,t),any=!tied.length&&anyDevice(t),promised=meta.promisedTo,open=t.state==='open'||t.state==='blocked';
 const placed=tiedPlaces(t),placeFrom=placed.length?null:inheritedPlaces(w,t),held=t.holdUntil>now,agents=assignable(w),assignee=taskAssignee(t);
 const effective=effectiveAgentProject(w,t.id),setter=effective!==null||agents.length>0,priority=t.priority!==defaultPriority(w);
 // Imported numeric priorities have no Next to fall back to, so they are changed, not removed; their own value shows as a fourth segment.
 const flags=[[1,PI.now,'Now'],[2,PI.priority,'Next'],[3,PI.later,'Later']]as const,custom=typeof t.priority==='number'&&![1,2,3].includes(t.priority);
 // A decimal priority is typed: bigger first, 0 for none; the empty field is the default 1.
 const priorities=typeof t.priority==='string'?`<div class="property-segments" role="group" aria-label="Importance"><label for="edit-priority">Importance</label><input id="edit-priority" type="text" inputmode="text" autocomplete="off" value="${t.priority===DEFAULT_PRIORITY?'':esc(t.priority)}" placeholder="${DEFAULT_PRIORITY}" title="Bigger comes first. 0 is no importance."></div>`:`<input id="edit-priority" type="hidden" value="${t.priority}"><div class="property-segments" role="group" aria-label="Importance">${custom?segment('data-priority-choice',t.priority as number,true,priorityLabel(t.priority),`<span>${esc(priorityLabel(t.priority))}</span>`):''}${flags.map(([n,glyph,name])=>segment('data-priority-choice',n,n===t.priority,name,`${glyph}<span>${name}</span>`)).join('')}</div>`;
 const minutes=t.estimateDuration===undefined&&[5,15,30,60].includes(t.estimate);
 const shown=estimateDisplay(t.estimate,chosenEstimateUnit(t.id));
 const estimate=`<div class="property-segments" role="group" aria-label="Estimate">${[5,15,30,60].map(n=>segment('data-estimate-quick',n,minutes&&t.estimate===n,`${n} minutes`,String(n))).join('')}</div><div class="property-segments estimate-amount" role="group" aria-label="Estimate amount"><button type="button" data-estimate-step="-1" aria-label="Less" title="Less">−</button><input id="edit-estimate" type="number" min="0" step="any" inputmode="decimal" value="${shown.value}" aria-label="Estimate amount" title="Amount"><button type="button" data-estimate-step="1" aria-label="More" title="More">+</button><select id="edit-estimate-unit" aria-label="Estimate unit" title="Unit">${ESTIMATE_UNITS.map(u=>`<option value="${u.id}"${u.id===shown.unit?' selected':''}>${u.many}</option>`).join('')}</select></div>${similarLine(w,t)}${estimateEditor(w,t)}`;
 const me=w.personal?.humanId??'',choices:[string,string,string][]=[[me,PI.person,SELF],...(w.personal?[['',PI.nobody,'Nobody']as [string,string,string]]:[]),...agents.map(p=>['agent:'+p,AGENT_GLYPH[p],agentName(p,t.id)]as [string,string,string])];
 const assign=`<div class="property-segments" role="group" aria-label="Assign to" data-setting="agents">${choices.map(([value,glyph,name])=>`<button type="button" data-assign-choice="${esc(value)}" aria-pressed="${(assignee??'')===value}" title="${esc(name)}">${glyph}<span>${esc(name)}</span></button>`).join('')}${globalThis.TASKANDEYE_HOSTED&&!aiHidden()?'<button type="button" class="device-edit" data-connect-agent>Connect an agent…</button>':''}</div>${openSteps(w,t.id).length?`<label class="assign-steps"><input type="checkbox" id="assign-subtasks" ${includeSteps?'checked':''}>Include subtasks</label>`:''}`;
 return [
  popover('priority','Importance',priorities,priority&&w.priorityPolicy!=='native-numeric-v1'?'Remove importance':''),
  popover('deadline','Deadline',`${datePick(t,'deadline','edit-due',deadline.value!==null,deadlineField(t))}${secondDeadline(t)}`,deadline.value!==null?'Remove deadline':''),
  popover('aim','Target',datePick(t,'aim','date-softTarget',t.softTarget!==undefined,dateEditor(t,'softTarget')),t.softTarget!==undefined?'Remove target':''),
  popover('review','Review on',datePick(t,'review','date-nextReviewAt',t.nextReviewAt!==undefined,dateEditor(t,'nextReviewAt')),t.nextReviewAt!==undefined?'Remove review date':''),
  popover('start','Start',datePick(t,'start','date-holdUntil',held,`<input id="date-holdUntil" type="datetime-local" aria-label="Start" value="${held?esc(localInputValue(t.holdUntil)):''}">`),held?'Make available now':'','resume'),
  popover('estimate','Estimate',estimate,estimateShown(t)?'Remove estimate':''),
  popover('repeat','Repeat',`<section class="repeat" aria-label="Repeat">${repeatPopoverBody(w,t)}</section>`,t.repeat&&open?'Stop repeating':'','repeat-remove'),
  popover('needs','Blocked by task',`<div class="prerequisites">${prerequisitesPopoverBody(t)}</div>`),
  popover('device','Device',deviceChoices(w,tied.length?tied:inherited?.needs??[],inherited?.from),tied.length||any?'Remove device':''),
  popover('place','Place',placeChoices(w,placed.length?placed:placeFrom?.places??[],placeFrom?.from),placed.length?'Remove place':''),
  popover('tags','Tags',tagsEditor(t)),
  popover('promised','Promised to',promisedEditor(t),promised?'Remove promise':''),
  canAssign(w,t)?popover('assign','Assign',assign):'',
  setter?popover('project','Agent project',`<input id="agent-project-name" aria-label="Agent project" placeholder="${esc(effective?.name??'vibe project')}" maxlength="64" autocomplete="off" spellcheck="false" value="${esc(t.agentProject??'')}">`,t.agentProject!==undefined?'Remove agent project':''):'',
 ].join('');
}

// What each property of a task is set to: the short label its chip shows and the sentence its tooltip says. The chips, the
// title bar's menus and the title bar's hover summaries all read this, so they never disagree. A property not set has none.
type Shown={label:string;name:string};
function shownValues(w:Workspace,t:Task,now:number){
 const deadline=shownDeadline(t),fixed=deadline.field==='hardDeadline',open=t.state==='open'||t.state==='blocked',overdue=deadline.value!==null&&deadline.value<now&&open;
 const meta=metadata(t),tags=(meta.tags??[]).filter(tag=>agentOf(tag)===null&&deviceTag(tag)===null&&placeTag(tag)===null&&tag!=='on:any'&&tag!==WAIT_STEPS_TAG&&!isMeetingTag(tag)),needs=ownNeeds(t,w),tied=tiedTo(t,w),inherited=tied.length?null:inheritedNeed(w,t),any=!tied.length&&anyDevice(t),promised=meta.promisedTo;
 const placed=tiedPlaces(t),placeFrom=placed.length?null:inheritedPlaces(w,t),placeNames=(ids:readonly string[])=>ids.map(id=>placeName(w,id)??'Removed place').join(' or ');
 const held=t.holdUntil>now,first=openBlockers(w,t);
 const v:Partial<Record<Property,Shown>>={};
 if(t.priority!==defaultPriority(w))v.priority=typeof t.priority==='string'?{label:t.priority,name:`Importance ${t.priority}`}:{label:priorityLabel(t.priority),name:`Importance: ${priorityLabel(t.priority)}`};
 if(held)v.start={label:`Starts ${shortWhen(t.holdUntil,now)}`,name:`Starts ${localDisplay(t.holdUntil)}`};
 if(deadline.value!==null)v.deadline={label:shortWhen(deadline.value,now),name:`Deadline: ${localDisplay(deadline.value)}${fixed?', fixed':''}${overdue?', overdue':''}`};
 if(t.softTarget!==undefined)v.aim={label:shortWhen(t.softTarget,now),name:`Target ${localDisplay(t.softTarget)}`};
 if(t.nextReviewAt!==undefined)v.review={label:shortWhen(t.nextReviewAt,now),name:`Review on ${localDisplay(t.nextReviewAt)}`};
 if(estimateShown(t))v.estimate={label:estimateText(t.estimate,chosenEstimateUnit(t.id)),name:`Estimate: ${t.estimate} minutes`};
 if(t.repeat)v.repeat={label:repeatLabel(t.repeat.rule),name:`Repeat: ${ruleText(t.repeat.rule)}`};
 if(placed.length)v.place={label:placeNames(placed),name:ownPlaces(t,new Set(livePlaces(w).map(p=>p.id))).length?`Only at ${placeNeedText(w,placed)}`:'Removed place. Any place can do it'};
 else if(placeFrom)v.place={label:`${placeNames(placeFrom.places)}, from ${placeFrom.from.title||'Untitled task'}`,name:`Only at ${placeNeedText(w,placeFrom.places)}, set on ${placeFrom.from.title||'Untitled task'}`};
 if(tied.length)v.device={label:tied.map(n=>needLabel(w,n)).join(' or '),name:needs.length?`Needs ${needText(needs,w)}`:tied.some(n=>needLabel(w,n)==='Removed device')?'Removed device. Any device can do it':'Tied to another device'};
 else if(inherited)v.device={label:`${inherited.needs.map(n=>needLabel(w,n)).join(' or ')}, from ${inherited.from.title||'Untitled task'}`,name:`Needs ${inherited.needs.map(n=>needLabel(w,n)).join(' or ')}, set on ${inherited.from.title||'Untitled task'}`};
 else if(any)v.device={label:'Any device',name:'Any device'};
 if(first.length)v.needs={label:first.length===1?'1 task':`${first.length} tasks`,name:`Blocked by task${first.length>1?'s':''}: ${first.map(b=>b.title||'Untitled task').join(', ')}`};
 if(tags.length)v.tags={label:tags.join(', '),name:`${tags.length===1?'Tag':'Tags'}: ${tags.join(', ')}`};
 if(promised)v.promised={label:promised,name:`Promised to ${promised}`};
 if(t.agentProject!==undefined)v.project={label:t.agentProject,name:`Agent project: ${t.agentProject}`};
 return{v,fixed,overdue,open,tags,tied,inherited,placed,placeFrom,held};
}
const TIME=['deadline','start','estimate','aim','review','repeat']as const,NEEDS=['place','device','needs']as const;
const DETAILS=['tags','promised','project']as const;
const ITEM:Partial<Record<Property,[string,string]>>={priority:['Importance',''],start:['Start',''],deadline:['Deadline',''],aim:['Target',''],review:['Review on',''],estimate:['Estimate',''],repeat:['Repeat',''],place:['Place',''],device:['Device',''],needs:['Blocked by task','prerequisite-filter'],tags:['Tag','metadata-add'],promised:['Promised to','metadata-promise'],project:['Agent project','agent-project-name']};
const GLYPH:Partial<Record<Property,string>>={priority:orderGlyph('importance'),start:PI.aside,deadline:PI.deadline,aim:PI.aim,review:PI.review,estimate:PI.estimate,repeat:PI.repeat,place:PI.place,device:PI.device,needs:PI.needs,tags:PI.tag,promised:PI.promised,project:PI.terminal};
// The title bar button whose panel holds a property: where its popover hangs and focus returns when it was opened from there.
const homeButton=(property:string):string=>[...TIME as readonly string[],...NEEDS].includes(property)||property==='priority'&&!!document.querySelector('.flag-panel [data-property=priority]')?'heading-priority':'task-more';
// Whether a menu offers a property for this task: Start and Repeat only while it is open or set, Place where there are
// places, Agent project where agents are used.
function offered(w:Workspace,t:Task,property:Property,v:Partial<Record<Property,Shown>>,open:boolean):boolean{
 if(property==='start'||property==='repeat')return open||!!v[property];
 if(property==='place')return !!v.place||true||livePlaces(w).length>0;
 if(property==='project')return effectiveAgentProject(w,t.id)!==null||assignable(w).length>0;
 return true;
}
// The Share menu: the link copied, or handed to another app through the system's own share sheet where the browser has one.
const shareMenu=()=>`<div id="property-share" class="property-popover property-menu" role="menu" aria-label="Share" hidden><button type="button" role="menuitem" id="share-task-copy" title="Copy link to this task">${PI.link}<span>Copy link</span></button>${typeof navigator!=='undefined'&&typeof navigator.share==='function'?`<button type="button" role="menuitem" id="share-task-system" title="Share with another app…: the system's own share sheet">${PI.share}<span>Share with another app…</span></button>`:''}</div>`;

// A blank page while the task has no notes.
export const notesIcon=(notes:boolean):string=>icon(`<path d="M5 2.5h10v15H5z${notes?'M8 6.5h4M8 9.5h4M8 12.5h2.5':''}"/>`);
// ⋯ starts with a row for each of the title bar's icons, shown while that one is folded for the title's sake (ui.ts fitHeading); a
// row presses the icon it stands for (workspace-toolbar.ts data-unfold).
function foldedRows(w:Workspace,t:Task):string{
 const row=(id:string,glyph:string,label:string)=>`<button type="button" data-unfold="${id}" title="${label}" hidden>${glyph}<span>${label}</span></button>`;
 return `<div id="heading-folded" class="heading-folded" role="group" aria-label="Icons with no room beside the title" hidden>${canAssign(w,t)?row('task-assignee',PI.person,'Assign'):''}${row('jump-notes',notesIcon(!!t.context.trim()),'Go to notes')}${row('jump-messages',MESSAGES,'Go to messages')}${row('share-task-link',PI.share,'Share')}</div>`;
}

// More tags than this are counted on one chip, which opens them all.
const TAGS_SHOWN=3;
export function taskProperties(w:Workspace,t:Task,analysis:ReturnType<typeof analyze>,candidates:readonly NextCandidate[],now:number):string{
 const{v,fixed,overdue,open,tags,tied,inherited,placed,placeFrom,held}=shownValues(w,t,now),needs=prerequisiteChips(t);
 const offeredNext=candidates.some(c=>c.task.id===t.id),status=readinessStatus(w,t.id,analysis.blockers,candidates,now);
 // Agent project is for people who use agents: offered with one connected or a project already in effect, and the link only on a Mac.
 const effective=effectiveAgentProject(w,t.id),href=effective&&isMac()?vibeLink(effective.name,t.id):null;
 const shown=(property:Property,glyph:string,extra='',after='')=>{const s=v[property];return s?chip(property,glyph,s.label,s.name,extra,after):'';};
 const importance=importanceShown()&&w.priorityPolicy!=='decimal-v1'?shown('priority',GLYPH.priority!,t.priority===1?' accent':''):'';
 const chips=[
  importance,
  shown('deadline',`${PI.deadline}${overdue?orderGlyph('urgency'):''}`,overdue?' overdue':'',fixed?PI.fixed:''),
  shown('start',PI.aside,' property-aside'),
  shown('aim',PI.aim),shown('review',PI.review),shown('estimate',PI.estimate),shown('repeat',PI.repeat),
  shown('device',PI.device,tied.length?tied.some(n=>n.startsWith('device:')&&unlinkedTie(w,n.slice(7)))?' unlinked':'':inherited?' inherited':''),
  shown('place',PI.place,placed.length||!placeFrom?'':' inherited'),
  shown('promised',PI.promised),shown('project',PI.terminal),
  href?`<a id="open-in-vibe" class="property-chip property-link" href="${esc(href)}" aria-label="Open in vibe: ${esc(effective!.name)}" title="Open in vibe: ${esc(effective!.name)}">${PI.open}<span>Open in vibe</span></a>`:'',
  open&&waitsForSteps(t)?`<span class="property-chip property-waits">${PI.steps}<span>Waiting on its steps</span><button type="button" data-wait-steps="off" aria-label="Stop waiting for its steps" title="Stop waiting for its steps">${PI.remove}</button></span>`:'',
  t.state==='blocked'?`<span class="property-chip property-blocked">${PI.blocked}<span>Blocked</span><button id="block" type="button" aria-label="Unblock" title="Unblock">${PI.remove}</button></span>`:'',
  !offeredNext&&!held&&open&&t.state!=='blocked'&&!t.dependencies.length&&!w.tasks.some(c=>c.parent===t.id&&(c.state==='open'||c.state==='blocked'))&&!allStepsDone(t)&&status?infoTip('property-status-text',status,PI.status,'property-status'):'',
 ].join('');
 // Tags come last: they are the first to go behind the count where two rows are not enough (../chips-fit.ts).
 const tagged=tags.slice(0,TAGS_SHOWN).map(tag=>chip('tags',PI.tag,tag,`Tag: ${tag}`)).join('')+(tags.length>TAGS_SHOWN?chip('tags',PI.tag,`+${tags.length-TAGS_SHOWN}`,`${tags.length-TAGS_SHOWN} more: ${tags.slice(TAGS_SHOWN).join(', ')}`):'');
 const popovers=propertyPopovers(w,t,now);
 // The ⋯ menu stays open while one of its confirmations is asked, and shows only that.
 const confirming=taskLifecycleIntent?.taskId===t.id;
 return `<div class="task-properties" id="task-properties"><div class="property-chips" role="group" aria-label="Task properties">${chips}${needs.chips}${needs.more?chip('needs',PI.needs,needs.more.label,needs.more.name):''}${blocksChip(w,t)}${workingMark(t)}${awaitingBadge(t.id)}${tagged}${`<button type="button" class="property-more" data-chips-more="${esc(t.id)}" aria-expanded="false" hidden></button>`}</div>${flagPanel(w,t,now)}${shareMenu()}${popovers}<div id="property-overflow" class="property-popover property-overflow" role="dialog" aria-label="More" ${confirming?'data-confirming=""':'hidden'}>${confirming?'':`${foldedRows(w,t)}<div class="property-details" role="group" aria-label="Details">${(importanceShown()?DETAILS:['priority',...DETAILS]as const).filter(p=>offered(w,t,p,v,open)).map(p=>detail(p,v[p])).join('')}</div>`}${taskOverflow(w,t)}</div></div>`;
}
// Beta: the flag, first in the title row whatever the scroll: the task's Priority, the figure the trail's calculator ends with,
// shortened to fit inside it, and in full with every factor and what is set in its tooltip. A press opens its panel, where the page is.
export function headingPriority(w:Workspace,t:Task,now:number):string{
 const f=priorityFactors(w,t.id,now,unkeptOwnerTasks()),{v}=shownValues(w,t,now),name=f&&importanceShown()?priorityTip(f):'Priority, time and blockers';
 const set=[...[...TIME,...NEEDS].flatMap(p=>v[p]?.name??[]),...t.state==='blocked'?['Blocked']:[],...(t.state==='open'||t.state==='blocked')&&waitsForSteps(t)?['Waiting on its steps']:[]];
 return `<button type="button" id="heading-priority" class="property-icon" aria-haspopup="dialog" aria-controls="property-flag" aria-expanded="false" aria-label="${esc(name)}" title="${esc([name,...set].join('\n'))}">${flagGlyph(f&&importanceShown()?flagFigure(f):'')}</button>`;
}
const TICK=icon('<path d="M4.5 10.5l3.5 3.5 7.5-8"/>'),CROSS=icon('<circle cx="10" cy="10" r="9" fill="currentColor" stroke="none"/><path d="m6.5 6.5 7 7M13.5 6.5l-7 7" stroke="var(--b-sheet-bg,var(--surface))"/>');
type Need={id:string;glyph:string;label:string;value:string;met:boolean;why:string;attributes:string};
const needRow=(n:Need)=>`<div class="flag-need" data-met="${n.met}"><button type="button" class="flag-row" ${n.attributes} title="${esc(n.why)}">${n.glyph}<span>${n.label}</span><small>${esc(n.value)}</small></button>${infoTip(`flag-why-${n.id}`,`${n.met?'Met now':'Not met now'}: ${n.why}`,n.met?TICK:CROSS,'flag-met')}</div>`;
// The other way round: what this task blocks, on a chip that goes there and, in full, last in the flag's panel.
const taskName=(t:Task):string=>t.title.trim().split('\n')[0]||'Untitled task';
function blocksChip(w:Workspace,t:Task):string{
 const blocks=blockedBy(w,t);if(!blocks.length)return '';
 const all=`Blocks: ${blocks.map(taskName).join(', ')}`;
 return `<a class="property-chip property-link property-blocks" href="${esc(taskLink(w.id,blocks[0]!.id))}" aria-label="${esc(all)}" title="${esc(all)}">${PI.needs}<span>${esc(`${blocks.length>1?`Blocks ${blocks.length} tasks`:'Blocks'}: ${blocks.map(taskName).join(', ')}`)}</span></a>`;
}
const blocksLine=(w:Workspace,t:Task):string=>{const blocks=blockedBy(w,t);return blocks.length?`<p class="flag-blocks">Blocks: ${blocks.map(b=>`<a href="${esc(taskLink(w.id,b.id))}">${esc(taskName(b))}</a>`).join(', ')}</p>`:'';};
function needRows(w:Workspace,t:Task,v:Partial<Record<Property,Shown>>,open:boolean):string{
 const opens=(p:Property)=>`data-property="${p}" aria-controls="property-${p}" data-focus="${ITEM[p]?.[1]??''}"`,rows:Need[]=[];
 const places=placeNeeds(w)(t),there=doableAt(places,activePlace(w));
 rows.push({id:'place',glyph:PI.place,label:'Place',value:v.place?.label??'Any',met:there,why:!places.length?'any place will do':there?'you’re there':`› skips this until you’re at ${placeNeedText(w,places)}`,attributes:opens('place')});
 const devices=deviceNeeds(w)(t),here=doableHere(devices,hereNames());
 rows.push({id:'device',glyph:PI.device,label:'Device',value:v.device?.label??'Any',met:here,why:!devices.length?'any device will do':here?'this one will do':`› skips this until you’re on ${needText(devices,w)}`,attributes:opens('device')});
 const persona=agentOf(taskAssignee(t)),away=assignedAway(w,t),who=persona?agentName(persona,t.id,false):away?'Someone else':SELF;
 const message=open?messageHold(w,nextConversation(),t):undefined,given=!!message?.given;
 if(canAssign(w,t)||away)rows.push({id:'person',glyph:PI.person,label:'Person',value:who,met:!away&&!given,why:given?`you gave this to ${who}, so › skips it until ${who} answers or you take it back`:away?persona?`${who} added this for itself, so › leaves it to ${who}`:'› skips this while it is with them':persona?`${who}’s name is on it, but › skips it only while something you asked waits for an answer, or ${who} is working on it`:'it is with you',attributes:canAssign(w,t)?opens('assign'):'disabled'});
 const first=openBlockers(w,t),names=titleList(first.slice(0,2).map(b=>({...b,title:b.title||'Untitled task'})));
 rows.push({id:'waits',glyph:PI.needs,label:'Blocked by task',value:v.needs?.label??'Nothing',met:!first.length,why:first.length?`› skips this until ${first.length>2?`${first.length} tasks are`:`${names} ${first.length>1?'are':'is'}`} done`:'no other task blocks it',attributes:opens('needs')});
 if(message&&!given)rows.push({id:'message',glyph:PI.message,label:'Unblock',value:message.note?'Your note':`${message.agent??'Someone'}’s answer`,met:false,why:`› skips this until ${message.note?'you unblock it':'it is answered or you unblock it'}: “${message.text}”`,attributes:`data-unblock-message="${esc(message.id)}"`});
 // Blocked is a need too: something outside Task&I the task waits for. Unblock presses the Blocked chip's own ×.
 if(t.state==='blocked')rows.push({id:'blocked',glyph:PI.blocked,label:'Unblock',value:'Blocked',met:false,why:'› skips this until you unblock it',attributes:'data-unblock=""'});
 const waiting=open&&waitsForSteps(t);
 if(waiting)rows.push({id:'steps',glyph:PI.steps,label:'Stop waiting for steps',value:'Waiting',met:false,why:'› brings this back once its steps are all done',attributes:'data-wait-steps="off"'});
 // What it could be made to wait for: Blocked on an open task, and its steps while it has open ones.
 const action=(glyph:string,label:string,tip:string,attributes:string)=>`<button type="button" class="flag-row" ${attributes} title="${tip}">${glyph}<span>${label}</span></button>`;
 return rows.map(needRow).join('')+(t.state==='open'?action(PI.blocked,'Blocked','Something outside Task&amp;I holds it up','id="block"'):'')+(!waiting&&open&&openSteps(w,t.id).length?action(PI.steps,'Wait for steps','Its steps cover everything here','data-wait-steps="on"'):'');
}
// Everything that decides when the task comes up, in one panel: the schedule's factor where one applies, first as in the trail, Importance,
// set on the trail's own levels, Time with the Urgency it makes, the Priority they multiply to, read as ★ × ! = ⚑, and what the task needs. The scores
// are read only from priorityFactors, and there are none where importances are not numbers.
function flagPanel(w:Workspace,t:Task,now:number):string{
 const{v,open}=shownValues(w,t,now),f=priorityFactors(w,t.id,now,unkeptOwnerTasks()),off=f?.rule?.rule.effect==='off';
 const row=(p:Property)=>item(p,GLYPH[p]!,ITEM[p]![0],ITEM[p]![1],v[p],' class="flag-row"');
 const score=(id:string,glyph:string,name:string,figure:string,tip:string)=>`<p class="flag-score">${glyph}<span>${name}</span>${infoTip(`flag-why-${id}`,tip)}<strong>${esc(figure)}</strong></p>`;
 const heading=(part:string,name:string)=>`<h3 data-flag-heading="${part}" title="${name}">${name}</h3>`,factor=(glyph:string,name:string,figure:string)=>`<span title="${name}">${glyph}<span class="visually-hidden">${name} </span>${esc(figure)}</span>`;
 return `<div id="property-flag" class="property-popover flag-panel" role="dialog" aria-label="Priority" hidden>
 ${f&&(f.status!==1||off)?`<section data-flag="schedule">${score('schedule',SCHEDULE_GLYPH,'Schedule',off?'Off':`×${f.status}`,ruleReason(f.rule!.context,f.rule!.rule,true))}</section>`:''}
 <section data-flag="importance">${f?`<h3 data-flag-heading="importance" title="Importance">${orderGlyph('importance')}Importance</h3>${importanceTrail(w,t.id)}`:heading('importance','Importance')+row('priority')}</section>
 <section data-flag="time">${heading('time','Time')}${TIME.filter(p=>offered(w,t,p,v,open)).map(row).join('')}${f?score('urgency',orderGlyph('urgency'),'Urgency',urgencyFigures(f),urgencyTip(f)):''}</section>
 ${f?.rise?`<p class="flag-waits">${orderGlyph('priority')}<span>+ <strong>${esc(f.rise.figure)}</strong> from <a href="${esc(taskLink(w.id,f.rise.from.id))}">${esc(f.rise.from.title.trim()||'Untitled task')}</a>, ${esc(waitsWords(f))}</span><button type="button" data-stop-need="${esc(f.rise.waiter.id)}" data-need="${esc(f.rise.blocker.id)}" title="${esc(`“${f.rise.waiter.title}” will no longer be blocked by “${f.rise.blocker.title}”`)}">Stop waiting</button></p>`:''}
 ${f?`<p class="flag-priority" title="${esc(priorityTip(f))}">${sumTerms(f).map(t=>factor(t.name==='Schedule'?SCHEDULE_GLYPH:orderGlyph(t.name==='Importance'?'importance':'urgency'),t.name,t.figure)).join(' × ')}${f.rise?` = ${esc(ownFigures(f))} + ${esc(f.rise.figure)}`:''} = <strong>${factor(orderGlyph('priority'),'Priority',priorityFigures(f))}</strong></p>`:''}
 <section data-flag="needs">${heading('needs','Blockers')}${needRows(w,t,v,open)}${blocksLine(w,t)}</section></div>`;
}
// Beta: ⋯, last in the title row: the details and the rare actions. Its tooltip lists the details that are set.
export function moreButton(w:Workspace,t:Task,now:number):string{
 const{v}=shownValues(w,t,now),set=DETAILS.flatMap(p=>v[p]?.name??[]),confirming=taskLifecycleIntent?.taskId===t.id;
 return `<button id="task-more" type="button" class="property-icon property-more" aria-haspopup="dialog" aria-controls="property-overflow" aria-expanded="${confirming}" aria-label="More" title="${esc(['More',...set].join('\n'))}">${PI.more}</button>`;
}
export function assigneeButton(w:Workspace,t:Task):string{
 const pair=avatarPair(t),label=pair?.label??'Assign';
 if(!canAssign(w,t))return pair?`<span class="task-avatars" data-setting="agents" role="img" aria-label="${esc(label)}" title="${esc(label)}">${pair.html}</span>`:'';
 return `<button type="button" id="task-assignee" class="task-avatars${pair?'':' empty'}" data-setting="agents" aria-controls="property-assign" aria-expanded="false" aria-label="${esc(label)}" title="${esc(label)}">${pair?.html??`${PI.person}<span>Assign</span>`}</button>`;
}

// The devices a task can be done on, each an on:<device> or on:device:<id> tag; several mean any of them. A plain press on a
// device not chosen chooses it alone and closes the list; on one chosen it takes it off. With several (Cmd, Ctrl or Shift held,
// or on a touch screen) a press adds or takes off one and the list stays open. None chosen where the task would take a device
// from above stores on:any; the trash takes every device tag off, so it takes its device from above again.
function chooseDevice(current:Element,id:string|null,view:string,name:string|undefined,several:boolean):void{
 if(!local.workspace.tasks.some(t=>t.id===id))return;
 if(!several||name===undefined)leave(current);
 // From the task as it is saved, not as it was at the press: a save refused because another tab saved first runs this
 // again on that tab's record (state.ts commit), and a device it chose meanwhile stays.
 void flushTaskEditor().then(()=>changeTask(id,view,(w,t)=>{
  const shown=tiedTo(t,w),before=shown.length?shown:inheritedNeed(w,t)?.needs??[];
  const after=name===undefined?null:before.includes(name)?before.filter(n=>n!==name):several?[...before,name]:[name];
  const kept=(t.tags??[]).filter(tag=>deviceTag(tag)===null&&tag!=='on:any'),bare={...t,tags:kept};
  const tags=after===null?kept:after.length?[...kept,...after.map(n=>'on:'+n)]:inheritedNeed(w,bare)?[...kept,'on:any']:kept;
  if(tags.length)t.tags=tags;else delete t.tags;if(t.tags)declareFeatures(w);
 },undoLabel(current,'changed the device of'))).then(()=>{refreshed(current);if(several&&name)(current===rowEdit?current:document).querySelector<HTMLElement>(`#property-device [data-device-choice="${CSS.escape(name)}"]`)?.focus({preventScroll:true});}).catch(error);
}
// The places a task can be done at, each an at:place:<id> tag; several mean any of them. A press on a place chooses it alone
// and closes the list, on one chosen takes it off; with several held (as for devices) it adds or takes off and stays open.
function choosePlace(current:Element,taskId:string|null,view:string,id:string|undefined,several:boolean):void{
 if(!local.workspace.tasks.some(t=>t.id===taskId))return;
 if(!several||id===undefined)leave(current);
 void flushTaskEditor().then(()=>changeTask(taskId,view,(w,t)=>{
  const own=tiedPlaces(t).filter(x=>placeName(w,x)!==null),shown=own.length?own:inheritedPlaces(w,t)?.places??[];
  const after=id===undefined?[]:shown.includes(id)?shown.filter(x=>x!==id):several?[...shown,id]:[id];
  const tags=[...(t.tags??[]).filter(tag=>placeTag(tag)===null),...after.map(x=>'at:place:'+x)];
  if(tags.length)t.tags=tags;else delete t.tags;if(t.tags)declareFeatures(w);
 },undoLabel(current,'changed the place of'))).then(()=>{refreshed(current);if(several&&id)(current===rowEdit?current:document).querySelector<HTMLElement>(`#property-place [data-place-choice="${CSS.escape(id)}"]`)?.focus({preventScroll:true});}).catch(error);
}
// Closing Settings puts focus back on the task's Device or Place chip, or on the flag when the task has none.
const chipAgain=(id:string)=>()=>{const current=root();if(current)triggerOf(current,id)?.focus({preventScroll:true});};
const deviceChipAgain=chipAgain('property-device');
// A popover opened from a title bar menu returns to that menu's button; one opened from its chip, to the chip.
const triggerOf=(root:Element,id:string)=>{
 if(root===rowEdit)return anchorOf();
 const from=popoverAnchor(),opener=from?document.getElementById(from):null;if(opener?.getClientRects().length)return opener;
 return [...document.querySelectorAll<HTMLElement>(`.property-chips [aria-controls="${id}"],:is(.task-heading,.task-why)>[aria-controls="${id}"]`)].find(e=>e.getClientRects().length)??document.getElementById(id==='property-overflow'?'task-more':homeButton(id.replace(/^property-/,'')));
};
const entryPoint=(popover:Element)=>popover.querySelector<HTMLElement>('.flag-trail li:last-child button,.needs-first a,.property-segments>[aria-pressed=true],.date-more[open] input[type=datetime-local],#metadata-add')??focusable(popover);
const focusable=(popover:Element)=>[...popover.querySelectorAll<HTMLElement>('input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled),button:not(:disabled):not(.property-remove,.flag-back),summary')].find(e=>e.getClientRects().length);
const menuItems=(popover:Element)=>[...popover.querySelectorAll<HTMLElement>(popover.getAttribute('role')==='menu'?'[role=menuitem]:not(:disabled)':popover.id==='property-flag'?'.flag-row:not(:disabled)':'.heading-folded>button:not([hidden]),.property-details>button,.task-overflow>button:not(.command-pin),.task-overflow>details>summary,.task-lifecycle>button:not(:disabled,.command-pin)')];
// The title bar's buttons sit outside the chip row, so their expanded state is set here too. from: the title bar button a
// popover was opened from, through its menu, which it then hangs from.
function pop(root:Element,id:string|null,from:string|null=null):void{openTaskPopover(root,id,from);if(root!==rowEdit)for(const button of document.querySelectorAll<HTMLElement>(':is(.task-heading,.task-why)>[aria-controls]'))button.setAttribute('aria-expanded',String(button.getAttribute('aria-controls')===id));}
const leave=(current:Element)=>current===rowEdit?close(current,true):pop(current,null);
const refreshed=(current:Element)=>{if(current===rowEdit)paintRow();};
const undoLabel=(current:Element,text:string)=>current===rowEdit?text:undefined;
function close(root:Element,focus:boolean):void{
 const open=root.querySelector<HTMLElement>('.property-popover:not([hidden])');if(!open)return;
 const trigger=triggerOf(root,open.id);pop(root,null);
 if(open.id==='property-overflow')document.getElementById('cancel-task-lifecycle')?.click();
 if(focus)trigger?.focus({preventScroll:true});
 // A press outside leaves a phone's focus in the hidden popover, where a held date would wait unsaved and hold every redraw.
 else if(open.contains(document.activeElement))(document.activeElement as HTMLElement).blur();
 if(root===rowEdit){delete rowEdit.dataset.open;queueMicrotask(()=>{if(!rowEdit.dataset.open)rowEdit.replaceChildren();});}
}
function show(root:Element,id:string,focus?:string,from:string|null=null):void{
 pop(root,id,from);const popover=document.getElementById(id);if(!popover)return;
 const target=(focus&&document.getElementById(focus))||(popover.getAttribute('role')==='menu'||id==='property-overflow'?menuItems(popover)[0]:entryPoint(popover));
 target?.focus({preventScroll:true});
}
// What the trash of each simple property sets its field to; Repeat binds its own.
const REMOVE:Partial<Record<Property,[string,string]>>={priority:['edit-priority',''],estimate:['edit-estimate','15'],deadline:['edit-due',''],aim:['date-softTarget',''],review:['date-nextReviewAt',''],promised:['metadata-promise',''],project:['agent-project-name','']};
// One set of document listeners serves every render of the chip row: triggers toggle their popover, a press outside and
// Escape close it, arrows move in menus. Menu choices are taken in the capture phase, so a render an item starts sees the menu closed.
// On a phone the popover is a sheet over a dimmed page, so the press that dismisses it does nothing else.
const root=()=>document.getElementById('task-properties');
const openRoot=()=>rowEdit.dataset.open?rowEdit:root();
// Settings opened from a popover closes it first: on a phone its sheet would take the next press, Settings' own.
export function closeTaskPopover():void{for(const current of[root(),rowEdit.dataset.open?rowEdit:null])if(current)close(current,false);}
provideClosePopover(closeTaskPopover);
const ours=(current:Element,target:EventTarget|null)=>current.contains(target as Node)||(current===rowEdit?!!anchorOf()?.contains(target as Node):!!(target as Element).closest?.(':is(.task-heading,.task-why)>[aria-controls]'));
// A row of the outline (outline.ts rowEdit) opens the popover of what it shows, as the task card builds it, for that task and
// anchored to the element: the task card keeps showing the task it had. Its controls carry the task card's ids, so while it is
// open the card's own come second in the page, and everything here looks only inside this element.
const rowEdit=typeof document==='undefined'?null!:Object.assign(document.createElement('div'),{id:'row-edit',className:'row-edit'});
const phone=()=>matchMedia('(max-width:759px)').matches;
// row: the row pressed, where the task edited is another, as a start taken from the task above is.
const anchorOf=():HTMLElement|null=>{
 const listed=document.querySelector<HTMLElement>(`#why-next [data-row-blocker="${CSS.escape(rowEdit.dataset.row??'')}"]`);if(rowEdit.dataset.blocker&&listed)return listed;
 const row=document.querySelector<HTMLElement>(`[data-outline-task="${CSS.escape(rowEdit.dataset.row??rowEdit.dataset.task??'')}"]`);
 return (rowEdit.dataset.blocker?row?.querySelector<HTMLElement>('[data-row-blocker]'):null)??row?.querySelector<HTMLElement>(`[data-row-edit="${rowEdit.dataset.property}"]`)??row?.querySelector<HTMLElement>('[data-task]')??null;
};
const rowAgain=()=>anchorOf()?.focus({preventScroll:true});
const controls=()=>[...rowEdit.querySelectorAll<HTMLElement>('input:not([type=hidden]),button,select,summary')];
// The popover's place is a rule of a constructed style sheet, which a strict Content-Security-Policy allows where an element's own style is not.
const placement=typeof CSSStyleSheet==='undefined'?null:new CSSStyleSheet();
function placeRow():void{
 const popover=rowEdit.firstElementChild as HTMLElement|null,box=anchorOf()?.getBoundingClientRect();if(!popover||!placement)return;
 if(phone()){placement.replaceSync('');return;}
 if(!box)return;
 const width=Math.min(360,innerWidth-8),height=popover.offsetHeight,below=box.bottom+4;
 const left=Math.max(4,Math.min(box.left,innerWidth-width-4)),top=below+height>innerHeight-4&&box.top-4-height>4?box.top-4-height:Math.max(4,Math.min(below,innerHeight-4-height));
 placement.replaceSync(`#row-edit>.property-popover{left:${Math.round(left)}px;top:${Math.round(top)}px}`);
}
// Drawn again from the task as saved after each change, keeping focus on the same control.
function paintRow():void{
 if(!rowEdit.dataset.open)return;
 const t=local.workspace.tasks.find(x=>x.id===rowEdit.dataset.task),holder=document.createElement('template');
 const blocker=rowEdit.dataset.blocker,why=blocker?blockedNow().get(rowEdit.dataset.row!):undefined;
 if(t)holder.innerHTML=propertyPopovers(local.workspace,t,Date.now())+(blocker?blockerPanel(blocker,why):'');
 const popover=holder.content.querySelector<HTMLElement>(`#property-${rowEdit.dataset.property}`);
 // What blocked it no longer does: there is nothing left to change here.
 if(blocker&&t&&popover&&!why?.some(b=>b.kind===blocker)){const focus=rowEdit.contains(document.activeElement);delete rowEdit.dataset.open;rowEdit.replaceChildren();if(focus)rowAgain();return;}
 if(blocker&&popover){popover.querySelector('.prerequisites-picker')?.remove();if(blocker==='needs')popover.insertAdjacentHTML('afterbegin','<p class="blocker-title" aria-hidden="true">Blocked by task</p>');popover.insertAdjacentHTML('beforeend',otherBlockers(blocker,why!));}
 if(!t||!popover){delete rowEdit.dataset.open;rowEdit.replaceChildren();return;}
 const at=rowEdit.contains(document.activeElement)?controls().indexOf(document.activeElement as HTMLElement):-1;
 popover.hidden=false;popover.setAttribute('aria-label',`${popover.getAttribute('aria-label')}, ${t.title||'Untitled task'}`);
 for(const label of popover.querySelectorAll<HTMLLabelElement>('label[for]')){popover.querySelector(`#${CSS.escape(label.htmlFor)}`)?.setAttribute('aria-label',label.textContent??'');label.removeAttribute('for');}
 const panels=keepPanels(rowEdit,false);rowEdit.replaceChildren(popover);placeRow();panels();
 if(at>=0)controls()[at]?.focus({preventScroll:true});
}
// Where a blocked row's reason is changed: the place, device, start or who has it, as the task card edits them, or for the rest a panel
// that says what it is with the one press that ends it. A start taken from the task above is changed there.
const BLOCKER_PANEL:Record<Blocker['kind'],Property|'blocker'>={place:'place',device:'device',held:'start',needs:'needs',agent:'assign',marked:'blocker',message:'blocker',deny:'blocker',review:'blocker'};
function openBlocker(id:string,kind?:string):boolean{
 const why=blockedNow().get(id),b=why?.find(x=>x.kind===kind)??why?.[0],t=local.workspace.tasks.find(x=>x.id===id);if(!b||!t)return false;
 const property=b.kind==='agent'&&!canAssign(local.workspace,t)?'blocker':BLOCKER_PANEL[b.kind];
 openRowEditor(b.kind==='held'?b.from.id:id,property,{row:id,blocker:b.kind});return true;
}
function blockerPanel(kind:string,why:readonly Blocker[]|undefined):string{
 const b=why?.find(x=>x.kind===kind),t=local.workspace.tasks.find(x=>x.id===rowEdit.dataset.row);if(!b||!t)return '';
 const message=b.kind==='message'&&!b.hold?.given?b.hold:undefined,press=(act:string,glyph:string,label:string)=>`<button type="button" data-blocker-act="${act}">${glyph}<span>${label}</span></button>`;
 return `<div id="property-blocker" class="property-popover blocker-panel" role="dialog" aria-label="${esc(blockerWords(local.workspace,t,b))}" hidden><p>${esc(blockerWords(local.workspace,t,b))}${message&&!message.note?`: “${esc(message.text)}”`:''}</p><div class="property-segments">${b.kind==='marked'?press('unblock',PI.blocked,'Unblock'):b.kind==='review'&&finishedPost(t.id)?press('close',PI.message,'Close task')+press('keep',PI.blocked,'Keep')+press('open',PI.open,'Read it'):message?press('message',PI.message,'Open it')+press('release',PI.blocked,'Unblock'):press('open',PI.open,'Open the task')}</div></div>`;
}
const otherBlockers=(kind:string,why:readonly Blocker[]):string=>{
 const t=local.workspace.tasks.find(x=>x.id===rowEdit.dataset.row)!,rest=why.filter(b=>b.kind!==kind);
 return rest.length?`<div class="blocker-others" role="group" aria-label="Also blocked by"><p aria-hidden="true">Also blocked by</p>${rest.map(b=>`<button type="button" data-blocker-other="${b.kind}" title="${blockerChange(b)}">${blockerGlyph(b)}<span>${esc(blockerWords(local.workspace,t,b))}</span></button>`).join('')}</div>`:'';
};
function openRowEditor(id:string,property:Property|'blocker',from?:{row:string;blocker:string}):void{
 closeTaskPopover();
 if(!rowEdit.isConnected)document.body.append(rowEdit);
 for(const key of['row','blocker']as const)if(from)rowEdit.dataset[key]=from[key];else delete rowEdit.dataset[key];
 Object.assign(rowEdit.dataset,{task:id,property,view:workspaceView,open:'1'});
 paintRow();const popover=rowEdit.firstElementChild;if(popover)(entryPoint(popover))?.focus({preventScroll:true});
}
if(typeof document!=='undefined'){
 if(placement)document.adoptedStyleSheets=[...document.adoptedStyleSheets,placement];
 holdDateChanges(rowEdit,coarsePointer,()=>{});
 rowEdit.addEventListener('change',e=>{
  const input=e.target as HTMLInputElement,id=rowEdit.dataset.task!,view=rowEdit.dataset.view!;
  const run=(job:Promise<void>)=>void job.then(()=>{if(rowEdit.dataset.open)paintRow();}).catch(error);
  if(input.id==='edit-due')run(saveDeadline(input,rowEdit.querySelector<HTMLInputElement>('#edit-deadline-fixed')?.checked===true,id,view,'changed the deadline of'));
  else if(input.id==='edit-deadline-fixed')run(saveDeadlineFixed(input,id,view,'changed the deadline of'));
  else if(input.dataset.basicDate)run(saveBasicDate(id,view,input.dataset.basicDate as Parameters<typeof saveBasicDate>[2],input.value,'changed the date of'));
  else if(input.id==='date-holdUntil')run(saveStart(parseLocalInput(input.value)??0,id,view,'changed the start of'));
  else if(input.id==='edit-priority')run(saveQuantity('priority',input,id,view,'changed the importance of'));
 });
 const activate=(chip:HTMLElement):boolean=>{
  const id=chip.closest<HTMLElement>('[data-outline-task]')?.dataset.outlineTask??chip.closest<HTMLElement>('[data-why-task]')?.dataset.whyTask;
  if(id&&chip.dataset.rowBlocker!==undefined){if(rowEdit.dataset.open&&rowEdit.dataset.row===id){close(rowEdit,true);return true;}return openBlocker(id);}
  const property=chip.dataset.rowEdit as Property,t=local.workspace.tasks.find(x=>x.id===id);
  if(!id||!t||property==='assign'&&!canAssign(local.workspace,t))return false;
  if(rowEdit.dataset.open&&!rowEdit.dataset.blocker&&rowEdit.dataset.task===id&&rowEdit.dataset.property===property)close(rowEdit,true);else openRowEditor(id,property);
  return true;
 };
 // A selection under way takes the press as it does on any row; the Shift, Cmd and Ctrl presses that start one go to the row too.
 document.addEventListener('click',e=>{
  const chip=(e.target as Element).closest<HTMLElement>('[data-row-edit],[data-row-blocker]');
  if(!chip||e.shiftKey||e.metaKey||e.ctrlKey||bulkPicking()||!activate(chip))return;
  e.preventDefault();e.stopPropagation();
 },true);
 document.addEventListener('keydown',e=>{
  const chip=(e.target as Element).closest?.<HTMLElement>('[data-row-edit]');
  if(!chip||e.isComposing||e.key!=='Enter'&&e.key!==' '||e.altKey||e.ctrlKey||e.metaKey||!activate(chip))return;
  e.preventDefault();e.stopPropagation();
 },true);
 document.addEventListener('keyup',e=>{if(e.key===' '&&(e.target as Element).closest?.('[data-row-edit]'))e.preventDefault();},true);
 addEventListener('resize',()=>{if(rowEdit.dataset.open)placeRow();});
 document.addEventListener('scroll',e=>{if(rowEdit.dataset.open&&!rowEdit.contains(e.target as Node))placeRow();},true);
}
async function unblockMessage(id:string,view:string):Promise<void>{
 await commit(c=>setMessageBlocking(c.workspace,id,false)||!c.workspace.messages?.some(m=>m.id===id)&&dismissAwaiting(c.workspace,id,Date.now())?{...c,dirty:true}:null,true,{view});
 notice('Unblocked. This task no longer waits for your message.');render();
}
let dismissedSheetAt=-Infinity;
if(typeof document!=='undefined'){
 document.addEventListener('pointerdown',e=>{for(const current of[root(),rowEdit.dataset.open?rowEdit:null]){if(!current||ours(current,e.target))continue;const open=current.querySelector<HTMLElement>('.property-popover:not([hidden])');if(open&&phone())dismissedSheetAt=e.timeStamp;close(current,false);}});
 window.addEventListener('click',e=>{if(e.timeStamp-dismissedSheetAt<800){dismissedSheetAt=-Infinity;e.preventDefault();e.stopPropagation();}},true);
 document.addEventListener('click',e=>{
  const target=e.target as Element,inRow=rowEdit.contains(target),current=inRow?rowEdit:root();if(!current||!ours(current,target))return;
  const subject=inRow?rowEdit.dataset.task!:selected,view=inRow?rowEdit.dataset.view!:workspaceView;
  if(inRow&&view!==workspaceView){close(current,false);return;}
  const stop=target.closest<HTMLElement>('[data-stop-need]');
  if(stop){const need=stop.dataset.need;void changeTask(stop.dataset.stopNeed!,view,(_w,t)=>{t.dependencies=t.dependencies.filter(d=>d!==need);},'changed what blocks a task').then(()=>document.getElementById('heading-priority')?.focus({preventScroll:true})).catch(error);return;}
  const choice=target.closest<HTMLElement>('.property-menu [role=menuitem],.property-details>[data-property],.flag-panel .flag-row');
  if(choice){pop(current,null);if(!choice.dataset.property&&choice.closest('.flag-panel'))document.getElementById('heading-priority')?.focus({preventScroll:true});if(choice.dataset.property)show(current,`property-${choice.dataset.property}`,choice.dataset.focus,choice.closest('.flag-panel')?'heading-priority':homeButton(choice.dataset.property));else if(choice.dataset.unblockMessage)void unblockMessage(choice.dataset.unblockMessage,view).catch(error);else if(choice.dataset.unblock!==undefined)document.getElementById('block')?.click();else if(choice.dataset.waitSteps)void waitForSteps(subject!,view,choice.dataset.waitSteps==='on').catch(error);return;}
  if(inRow&&rowEdit.dataset.blocker){
   const other=target.closest<HTMLElement>('[data-blocker-other]'),act=target.closest<HTMLElement>('[data-blocker-act]')?.dataset.blockerAct,gone=target.closest<HTMLElement>('[data-remove-prerequisite]'),row=rowEdit.dataset.row!;
   if(other){openBlocker(row,other.dataset.blockerOther);return;}
   if(gone){const id=gone.dataset.removePrerequisite;void changeTask(row,view,(_w,t)=>{t.dependencies=t.dependencies.filter(d=>d!==id);},'changed what blocks a task').then(paintRow).catch(error);return;}
   if(act){
    const b=blockedNow().get(row)?.find(x=>x.kind===rowEdit.dataset.blocker),message=b?.kind==='message'?b.hold:undefined;
    if(act==='unblock')void changeTask(row,view,(_w,t)=>{t.state='open';},'unblocked').then(paintRow).catch(error);
    else if(act==='close'){close(current,false);closeFinished(row);}
    else if(act==='keep')void keepFinished(row).then(paintRow).catch(error);
    else if(act==='release'&&message)void unblockMessage(message.id,view).then(paintRow).catch(error);
    else{close(current,false);selectTask(row,act==='message'?message?.id:b?.kind==='review'?finishedPost(row)?.id:undefined);}
    return;
   }
   if(target.closest('a[href]')){close(current,false);return;}
   if(target.closest('[data-remove-property=start]')){void saveStart(0,subject!,view,'made available').then(paintRow).catch(error);return;}
  }
  if(target.closest('[data-flag-back]')){const from=target.closest('.property-popover')!.id;show(current,'property-flag');current.querySelector<HTMLElement>(`#property-flag [aria-controls="${from}"]`)?.focus({preventScroll:true});return;}
  if(target.closest('.heading-folded>button')){pop(current,null);return;}
  if(target.closest('.property-chips [data-wait-steps]')){void waitForSteps(subject!,view,false).catch(error);return;}
  const trigger=target.closest<HTMLElement>('.property-chips [aria-controls],:is(.task-heading,.task-why)>[aria-controls]');
  if(trigger){const id=trigger.getAttribute('aria-controls')!;if(document.getElementById(id)?.hidden===false)close(current,true);else show(current,id);return;}
  // The Settings page is the beta's; loaded only there, so the private bundle carries none of it.
  if(target.closest('[data-device-edit]')){close(current,false);void import('./settings').then(m=>m.openSettings('devices/devices',inRow?rowAgain:deviceChipAgain)).catch(error);return;}
  // With the task chosen, so the connection offers to see it and its subtasks.
  if(target.closest('[data-connect-agent]')){close(current,false);if(subject&&subject!==selected)selectTask(subject);connectAgent();return;}
  if(target.closest('[data-place-edit]')){close(current,false);void import('./settings').then(m=>m.openSettings('places/places',inRow?rowAgain:chipAgain('property-place'))).catch(error);return;}
  const stepper=target.closest<HTMLElement>('[data-estimate-step]');
  if(stepper){stepEstimateField(Number(stepper.dataset.estimateStep)as 1|-1);return;}
  const assign=target.closest<HTMLElement>('[data-assign-choice]');
  if(assign){const value=assign.dataset.assignChoice||null,steps=includeSteps;void flushTaskEditor().then(()=>changeTask(subject,view,(w,t)=>assignBranch(w,t,value,steps),undoLabel(current,'changed who has'))).then(()=>refreshed(current)).catch(error);return;}
  if(target.closest('[data-device-done]')){close(current,true);return;}
  const above=target.closest<HTMLElement>('[data-open-task]');if(above){close(current,false);selectTask(above.dataset.openTask!);return;}
  const device=target.closest<HTMLElement>('[data-device-choice],[data-remove-property=device]');
  if(device){chooseDevice(current,subject,view,device.dataset.deviceChoice,e.metaKey||e.ctrlKey||e.shiftKey||matchMedia('(pointer:coarse)').matches);return;}
  const place=target.closest<HTMLElement>('[data-place-choice],[data-remove-property=place]');
  if(place){choosePlace(current,subject,view,place.dataset.placeChoice,e.metaKey||e.ctrlKey||e.shiftKey||matchMedia('(pointer:coarse)').matches);return;}
  const quick=target.closest<HTMLElement>('[data-estimate-quick],[data-priority-choice]'),remove=target.closest<HTMLElement>('[data-remove-property]');
  if(remove){if(inRow)leave(current);else{pop(current,null);document.getElementById(homeButton(remove.dataset.removeProperty!))?.focus({preventScroll:true});}}
  const date=target.closest<HTMLElement>('[data-date-quick]');
  const fillEstimate=(minutes:number)=>{const shown=estimateDisplay(minutes),unit=document.getElementById('edit-estimate-unit')as HTMLSelectElement|null;if(unit)unit.value=shown.unit;return String(unit?shown.value:minutes);};
  const [id,value]=date?[date.dataset.dateField!,localInputValue(quickDate(Number(date.dataset.dateQuick)))]:quick?quick.dataset.estimateQuick?['edit-estimate',fillEstimate(Number(quick.dataset.estimateQuick))]:['edit-priority',quick.dataset.priorityChoice!]:remove?(remove.dataset.removeProperty==='estimate'?['edit-estimate',fillEstimate(15)]:REMOVE[remove.dataset.removeProperty as Property])??[]:[];
  const field=id&&current.querySelector<HTMLInputElement>('#'+CSS.escape(id));if(!field)return;
  field.value=value!;field.dispatchEvent(new Event('change',{bubbles:true}));
 },true);
 document.addEventListener('change',e=>{const box=e.target as HTMLInputElement;if(box.id==='assign-subtasks')includeSteps=box.checked;},true);
 document.addEventListener('toggle',e=>{const details=e.target as HTMLDetailsElement;if(!(details instanceof HTMLDetailsElement)||!details.dataset.dateKey)return;if(details.open)revealedDates.add(details.dataset.dateKey);else revealedDates.delete(details.dataset.dateKey);},true);
 // Right-click, press and hold, or Shift+F10 on the Device chip or in the Device list open Settings › Devices through the
 // Settings page's shared data-setting handler (settings.ts), which chooses nothing and opens no browser menu.
 document.addEventListener('keydown',e=>{if((e.key==='ArrowUp'||e.key==='ArrowDown')&&(e.target as Element).id==='edit-estimate'&&document.getElementById('edit-estimate-unit')){e.preventDefault();stepEstimateField(e.key==='ArrowUp'?1:-1);}},true);
 document.addEventListener('keydown',e=>{
  const current=openRoot(),open=current?.querySelector<HTMLElement>('.property-popover:not([hidden])');if(!current||!open)return;
  if(e.key==='Escape'){if(document.querySelector('dialog[open]')||!((current===rowEdit?ours(current,e.target):current.contains(e.target as Node))||e.target===document.body))return;e.preventDefault();e.stopPropagation();close(current,true);return;}
  if(!current.contains(e.target as Node))return;
  if(open.getAttribute('role')==='menu'&&e.key==='Tab'){pop(current,null);return;}
  // From the flag's trail, above its rows, Down goes to the first of them and Up to the last.
  const items=menuItems(open),at=items.indexOf(document.activeElement as HTMLElement);if(at<0&&!document.activeElement?.matches('.flag-trail button'))return;
  const to={ArrowDown:at+1,ArrowUp:Math.max(at,0)-1,Home:0,End:items.length-1}[e.key];if(to===undefined)return;
  e.preventDefault();items[(to+items.length)%items.length].focus();
 });
}
provideBulkParts({PI,assignable,quickDate});
