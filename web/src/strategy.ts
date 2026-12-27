import{declareFeatures,type Task,type Workspace}from'./model';
import{ASK_AFTER_CHOICES}from'./still-doing';
import{once}from'./share-work';
import{PRIORITY_RANKINGS,decimalTier,priorityRanks,valueRanks,type PriorityRanking}from'./decimal-priority';
// The context precedence word for a context switched off: CONTEXT_OFF in the core, after every other
// non-urgent task, including tasks in contexts with no priority. Urgent tasks still break through.
export const CONTEXT_OFF=1000001;
const QUICK_WIN_CHOICES=[0,2,5,10,15] as const;
export const QUICK_LENGTHS=[2,3,5,10,15] as const;
const PRIORITY_EFFECTS=[1,2,3] as const;
export const MARGIN_CHOICES=['auto',0,30,120,1440] as const;
export type DeadlineMargin=typeof MARGIN_CHOICES[number];
// The core's margin argument: MARGIN_AUTO (UINT32_MAX) or minutes.
export const marginWord=(margin:DeadlineMargin):number=>margin==='auto'?0xffffffff:margin;
export type Weekday=0|1|2|3|4|5|6;// as Date.getDay(): 0 is Sunday
export type Effect=1|2|3|'off';
export type ScheduleRule={taskId:string;weekdays:Weekday[];from:number;to:number;effect:Effect};
export type WorkingHours={weekdays:Weekday[];from:number;to:number};
export type Tier='p1'|'p2'|'p3'|'none';
export const TIERS:readonly Tier[]=['p1','p2','p3','none'];
export type Strategy={
  version:1;
  quickWinMinutes:number;
  // The most minutes a quick win takes, once chosen (quick-first.ts); quickWinMinutes is what versions before it read.
  quickWinUpTo?:number;
  inheritance:1;
  schedule:ScheduleRule[];
  // Per tier: may an agent proceed on its stated default once the latest start has passed? All off by default.
  defaultOnSilence:Record<Tier,boolean>;
  budget:{projectCap:number;p2:number;p3:number;none:number};
  // Show a system notification when an agent's question first becomes urgent (urgent-questions.ts). Off by default.
  notifyUrgentQuestions:boolean;
  // Days without a touch before My next task asks "Still doing this?" about a task; 0 is Off.
  askAfterDays:number;
  deadlineMargin:DeadlineMargin;
  priorityRanking:PriorityRanking;
  workingHours:WorkingHours[];
  allowForHabit:boolean;
};
export const STRATEGY_KEY='taskandeye-strategy-v1';
type StorageAccess=()=>Pick<Storage,'getItem'|'setItem'>;
export function defaultStrategy():Strategy{
  return{version:1,quickWinMinutes:2,inheritance:1,schedule:[],defaultOnSilence:{p1:false,p2:false,p3:false,none:false},budget:{projectCap:10,p2:2,p3:1,none:0.5},notifyUrgentQuestions:false,askAfterDays:60,deadlineMargin:'auto',priorityRanking:'multiplicative',workingHours:[{weekdays:[0,1,2,3,4,5,6],from:8,to:22}],allowForHabit:false};
}
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const hour=(v:unknown,min:number):v is number=>Number.isInteger(v)&&(v as number)>=min&&(v as number)<=24;
// Throws a plain sentence on anything that is not a complete, consistent strategy.
export function validateStrategy(value:unknown):Strategy{
  if(!isRecord(value)||value.version!==1)throw new Error('Strategy needs version 1.');
  if(!(QUICK_WIN_CHOICES as readonly number[]).includes(value.quickWinMinutes as number))throw new Error('Quick wins must be Off, 2, 5, 10 or 15 minutes.');
  if(value.inheritance!==1)throw new Error('Importance inheritance must be version 1.');
  if(!Array.isArray(value.schedule))throw new Error('The schedule must be a list of rules.');
  const schedule=value.schedule.map(rule=>{const problem=ruleProblem(rule);if(problem)throw new Error(problem);return structuredClone(rule as ScheduleRule);});
  const silence=value.defaultOnSilence;if(!isRecord(silence)||TIERS.some(tier=>typeof silence[tier]!=='boolean'))throw new Error('Default on silence needs a yes or no for every importance.');
  // A strategy saved before the question existed takes the default.
  const askAfterDays=value.askAfterDays===undefined?60:value.askAfterDays;if(!(ASK_AFTER_CHOICES as readonly unknown[]).includes(askAfterDays))throw new Error('Ask me about untouched tasks must be Off, 30, 60 or 90 days.');
  const budget=value.budget;if(!isRecord(budget)||(['projectCap','p2','p3','none'] as const).some(key=>!windows(budget[key])))throw new Error('Budgets must be a number of credit windows, 0 or more.');
  // Absent in strategies saved before this choice existed: off.
  const notify=value.notifyUrgentQuestions??false;if(typeof notify!=='boolean')throw new Error('Urgent question notifications need a yes or no.');
  const margin=value.deadlineMargin??'auto';if(!(MARGIN_CHOICES as readonly unknown[]).includes(margin))throw new Error('Start deadline work early must be Auto, none, 30 minutes, 2 hours or 1 day.');
  const ranking=value.priorityRanking??'multiplicative';if(!(PRIORITY_RANKINGS as readonly unknown[]).includes(ranking))throw new Error('Rank importances must be multiplied or by their own number.');
  // Working hours that are absent or unreadable take the default, keeping the rest of the strategy.
  const stored=value.workingHours,hours=Array.isArray(stored)&&stored.length&&stored.every(h=>isRecord(h)&&!hoursProblem(h))?stored:defaultStrategy().workingHours;
  return{version:1,quickWinMinutes:value.quickWinMinutes as number,...(QUICK_LENGTHS as readonly unknown[]).includes(value.quickWinUpTo)?{quickWinUpTo:value.quickWinUpTo as number}:{},inheritance:1,schedule,defaultOnSilence:{p1:silence.p1 as boolean,p2:silence.p2 as boolean,p3:silence.p3 as boolean,none:silence.none as boolean},budget:{projectCap:budget.projectCap as number,p2:budget.p2 as number,p3:budget.p3 as number,none:budget.none as number},notifyUrgentQuestions:notify,askAfterDays:askAfterDays as number,deadlineMargin:margin as DeadlineMargin,priorityRanking:ranking as PriorityRanking,workingHours:hours.map(h=>({weekdays:[...h.weekdays as Weekday[]],from:h.from as number,to:h.to as number})),allowForHabit:value.allowForHabit===true};
}
const windows=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
// The first thing wrong with a rule, in plain words, or null. Pass the workspace to check the task is still at the top level.
export function ruleProblem(rule:unknown,w?:Workspace):string|null{
  if(!isRecord(rule)||typeof rule.taskId!=='string')return 'Each rule needs a task.';
  const hours=hoursProblem(rule);if(hours)return hours;
  if(rule.effect!=='off'&&!(PRIORITY_EFFECTS as readonly unknown[]).includes(rule.effect))return 'Choose Now, Next, Later or Off.';
  if(w&&!w.tasks.some(t=>t.id===rule.taskId&&t.parent===null))return 'This task is no longer at the top level, so the rule does nothing.';
  return null;
}
// The first thing wrong with a rule's days and hours, or working hours, in plain words, or null.
export function hoursProblem(v:Record<string,unknown>):string|null{
  if(!Array.isArray(v.weekdays)||!v.weekdays.length||v.weekdays.some(d=>!Number.isInteger(d)||(d as number)<0||(d as number)>6)||new Set(v.weekdays).size!==v.weekdays.length)return 'Choose at least one day.';
  if(!hour(v.from,0)||v.from===24||!hour(v.to,1)||v.from===v.to)return 'Choose a start and a different end hour.';
  return null;
}
export function loadStrategy(storage:StorageAccess=()=>localStorage):Strategy{
  try{const raw=storage().getItem(STRATEGY_KEY);if(raw!==null)return validateStrategy(JSON.parse(raw));}
  catch{/* A blocked store or an unreadable value falls back to the defaults. */}
  return defaultStrategy();
}
export function saveStrategy(strategy:Strategy,storage:StorageAccess=()=>localStorage):Strategy{
  const valid=validateStrategy(strategy);
  try{storage().setItem(STRATEGY_KEY,JSON.stringify(valid));}
  catch{/* Keep the choice for this page when persistence fails. */}
  return valid;
}
export type SharedStrategy={at:number;workingHours?:WorkingHours[];priorityRanking?:PriorityRanking};
export function validateSharedStrategy(w:Pick<Workspace,'strategyShared'>):void{
  const s:unknown=w.strategyShared;if(s===undefined)return;
  const o=s as Record<string,unknown>,keys=isRecord(s)?Object.keys(o):[],hours=o.workingHours;
  if(keys.length<2||keys.some(k=>!['at','workingHours','priorityRanking'].includes(k))||!Number.isSafeInteger(o.at)||(o.at as number)<0
    ||hours!==undefined&&(!Array.isArray(hours)||!hours.length||!hours.every(h=>isRecord(h)&&!hoursProblem(h)))
    ||o.priorityRanking!==undefined&&!(PRIORITY_RANKINGS as readonly unknown[]).includes(o.priorityRanking))throw new Error('Invalid shared strategy. Nothing has been replaced.');
}
export function shareStrategy(w:Workspace,s:Partial<Pick<Strategy,'workingHours'|'priorityRanking'>>,now:number):boolean{
  const before=w.strategyShared,hours=s.workingHours?.map(h=>({weekdays:[...h.weekdays],from:h.from,to:h.to}))??before?.workingHours,ranking=s.priorityRanking??before?.priorityRanking;
  if(!hours&&!ranking||before&&JSON.stringify(before.workingHours)===JSON.stringify(hours)&&before.priorityRanking===ranking)return false;
  // Always later than the record it replaces, so a merge of the two keeps this one whatever the clock said.
  w.strategyShared={at:before?Math.max(now,before.at+1):now,...hours?{workingHours:hours}:{},...ranking?{priorityRanking:ranking}:{}};
  declareFeatures(w);return true;
}
export const settleShared=(l:SharedStrategy|undefined,r:SharedStrategy|undefined):SharedStrategy|undefined=>!l||!r?l??r:l.at!==r.at?l.at>r.at?l:r:JSON.stringify(l)>JSON.stringify(r)?l:r;
let shared:{device:Strategy;record:SharedStrategy;value:Strategy}|undefined;
// The strategy a workspace is judged by: this device's, with the hours and ranking the workspace holds. The same object while neither changes.
export function strategyFor(w:Pick<Workspace,'strategyShared'>,device:Strategy=currentStrategy()):Strategy{
  const record=w.strategyShared;if(!record)return device;
  if(shared?.device===device&&shared.record===record)return shared.value;
  const value={...device,...record.workingHours?{workingHours:record.workingHours}:{},...record.priorityRanking?{priorityRanking:record.priorityRanking}:{}};
  shared={device,record,value};return value;
}
let active:Strategy|undefined;
// The strategy in force on this device, read once from storage.
export function currentStrategy():Strategy{return active??=loadStrategy();}
export function updateStrategy(strategy:Strategy):Strategy{return active=saveStrategy(strategy);}
// Hours a rule covers; a rule may run past midnight (22 to 6).
const width=(rule:ScheduleRule):number=>rule.from<rule.to?rule.to-rule.from:24-rule.from+rule.to;
// A rule belongs to the day it starts on: Friday 22 to 6 runs into Saturday morning.
export function ruleActive(rule:ScheduleRule,now:number):boolean{
  const d=new Date(now),day=d.getDay() as Weekday,h=d.getHours()+d.getMinutes()/60+d.getSeconds()/3600,today=rule.weekdays.includes(day);
  if(rule.from<rule.to)return today&&h>=rule.from&&h<rule.to;
  return(today&&h>=rule.from)||(rule.weekdays.includes((day+6)%7 as Weekday)&&h<rule.to);
}
const effectWord=(effect:Effect):number=>effect==='off'?CONTEXT_OFF:effect;
// The rule in force for each affected top-level task right now, by local time. Among overlapping
// rules the most specific wins (fewest days, then narrowest hours); on a tie the later rule in the list.
function scheduledRules(w:Workspace,strategy:Strategy,now:number):Map<string,ScheduleRule>{
  const topLevel=new Set<string>();for(const t of w.tasks)if(t.parent===null)topLevel.add(t.id);
  const chosen=new Map<string,{rule:ScheduleRule;days:number;hours:number}>();
  for(const rule of strategy.schedule){
    if(!topLevel.has(rule.taskId)||!ruleActive(rule,now))continue;
    const days=rule.weekdays.length,hours=width(rule),best=chosen.get(rule.taskId);
    if(!best||days<best.days||(days===best.days&&hours<=best.hours))chosen.set(rule.taskId,{rule,days,hours});
  }
  return new Map([...chosen].map(([id,{rule}])=>[id,rule]));
}
// The precedence word each scheduled top-level task takes right now: its scheduled priority, or CONTEXT_OFF.
export function scheduledPriorities(w:Workspace,strategy:Strategy,now:number):Map<string,number>{
  return new Map([...scheduledRules(w,strategy,now)].map(([id,rule])=>[id,effectWord(rule.effect)]));
}
// Each task's context, by task index: its top-level ancestor, or itself at the top level. A parent
// that is missing counts as the top, as in the core's rows.
export function taskContexts(w:Workspace):Task[]{
  const byId=new Map(w.tasks.map(t=>[t.id,t])),parent=(t:Task)=>t.parent===null?undefined:byId.get(t.parent),context=new Map<string,Task>();
  return w.tasks.map(t=>{
    const path:Task[]=[];let top=t;
    for(let up=parent(t);!context.has(top.id)&&up&&path.length<w.tasks.length;up=parent(up)){path.push(top);top=up;}
    const found=context.get(top.id)??top;for(const p of[...path,top])context.set(p.id,found);return found;
  });
}
type ContextPlan={contexts:Task[];rules:Map<string,ScheduleRule>};
export function contextPlan(w:Workspace,now:number,strategy=currentStrategy()):ContextPlan{return once(['contexts',w,now,strategy],()=>({contexts:taskContexts(w),rules:scheduledRules(w,strategy,now)}));}
// Used by nextRows in priority-navigation.ts. A scheduled Now, Next or Later replaces the priority word
// (the first word) of its top-level task, so priority inheritance follows it; Off leaves it as stored.
// Every row then gains its context's precedence word: the scheduled word, else the context's priority.
// decimal: each row's context word from decimalWords, whose ranks already carry the schedule.
export function scheduleRows(rows:number[][],w:Workspace,{contexts,rules}:ContextPlan,decimal?:readonly number[]):number[][]{
  return rows.map((row,i)=>{
    const context=contexts[i],rule=rules.get(context.id),word=rule?.effect==='off'?CONTEXT_OFF:decimal?decimal[i]:rule?rule.effect:context.priority as number;
    if(decimal){row.push(word);return row;}
    if(rule&&rule.effect!=='off'&&context===w.tasks[i])row[0]=rule.effect;
    row.push(word);return row;
  });
}
const SCHEDULED_DECIMAL={1:'3',2:'2',3:'1'} as const;
export const EFFECT_TENTHS={1:15,2:10,3:5} as const;
export function decimalWords(w:Workspace,{contexts,rules}:ContextPlan,mode:PriorityRanking,answered:ReadonlySet<string>=new Set()):{own:number[];context:number[]}{
  const value=(t:Task):string=>{const effect=rules.get(t.id)?.effect;return effect===undefined||effect==='off'?t.priority as string:SCHEDULED_DECIMAL[effect];};
  const own=priorityRanks(w.tasks,mode,value),first=answered.size?valueRanks(w.tasks,mode,value):[],tops=[...new Set(contexts)],ranks=priorityRanks(tops.map(t=>({...t,parent:null})),'absolute',value);
  const byContext=new Map(tops.map((t,i)=>[t,ranks[i]]));
  return{own:own.map((r,i)=>answered.has(w.tasks[i].id)?2*first[i]:2*r+1),context:contexts.map(t=>byContext.get(t)!)};
}
const DAY_NAMES=['Sundays','Mondays','Tuesdays','Wednesdays','Thursdays','Fridays','Saturdays'];
const hourText=(h:number):string=>h===24?'midnight':`${String(h).padStart(2,'0')}:00`;
// When a rule applies, in plain words: "on Saturdays", "at weekends", "every day from 18:00 to 23:00".
export function ruleWhen(rule:ScheduleRule):string{
  const days=[...rule.weekdays].sort((a,b)=>((a+6)%7)-((b+6)%7)),key=days.join();
  const on=days.length===7?'every day':key==='1,2,3,4,5'?'on weekdays':key==='6,0'?'at weekends':`on ${days.length>1?`${days.slice(0,-1).map(d=>DAY_NAMES[d]).join(', ')} and ${DAY_NAMES[days.at(-1)!]}`:DAY_NAMES[days[0]]}`;
  return rule.from===0&&rule.to===24?on:`${on} from ${hourText(rule.from)} to ${hourText(rule.to)}`;
}
// The "why this task" line for a task offered by its context's schedule: "Family first on Saturdays".
// decimal: the rule multiplies its context's Importance: "Family ×1.5 on Saturdays".
export function ruleReason(context:Task,rule:ScheduleRule,decimal=false):string{
  return rule.effect==='off'?`${context.title} is off ${ruleWhen(rule)}, so this comes after everything else`:`${context.title} ${decimal?`×${EFFECT_TENTHS[rule.effect]/10}`:['','first','next','later'][rule.effect]} ${ruleWhen(rule)}`;
}
// Now (and anything ranked above it) is P1, Next P2, Later P3; any other word has no tier. A decimal ranking value
// takes the tier of the word it replaced (decimalTier).
export function tierFor(priority:number|string):Tier{return typeof priority==='string'?decimalTier(priority):priority<=1?'p1':priority===2?'p2':priority===3?'p3':'none';}
export function allowanceFor(priority:number|string,strategy:Strategy):number{
  const tier=tierFor(priority),{budget}=strategy;
  return tier==='p1'?budget.projectCap:Math.min(budget[tier],budget.projectCap);
}
export function proceedsOnSilence(priority:number|string,strategy:Strategy):boolean{return strategy.defaultOnSilence[tierFor(priority)];}
// Contexts a rule can name: open top-level tasks.
export const topLevelTasks=(w:Workspace):Task[]=>w.tasks.filter(t=>t.parent===null&&t.state!=='done'&&t.state!=='dropped'&&t.archivedAt===undefined);
