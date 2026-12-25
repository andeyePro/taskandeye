import type {Task,Workspace} from './model';
import {Blocker} from './core';
import {openBlockers,titleList} from './blockers';
import {deviceNeeds,heldUntil,needText,work,type NextReason,type NextWait} from './priority-navigation';
import {placeNeedText,placeNeeds} from './places';
const N='Next';
const WHY:Record<Exclude<NextWait,'time'|'blocked'|'device'|'place'>,string>={
  done:`${N} leaves it out because it is completed.`,
  abandoned:`${N} leaves it out because it was abandoned.`,
  steps:`${N} offers the steps under this task instead of the task itself.`,
  agent:`${N} leaves it out while an agent is working on it. It comes back when the agent writes to you.`,
  theirs:`${N} leaves it to the agent that added it.`,
  reply:`${N} leaves it out while it waits for a reply in its conversation. It comes back when someone replies to you.`,
  deny:`${N} leaves it out because of your Deny. It comes back if an agent says it is wrong, or its deadline gets close.`,
  review:`${N} leaves it out: an agent has finished there and needs nothing from you. Close it or keep it, on the answer or in Review.`,
  held:`${N} leaves it out while it is set aside. It comes back at the time shown below.`,
};
const blockedByText=(tasks:readonly Task[]):string=>`Blocked by ${tasks.length===1?'task':'tasks'}: ${titleList(tasks)}`;
// The plain wait line for a task that needs other tasks done first; empty when none is open.
export function waitingFor(w:Workspace,id:string):string{const t=w.tasks.find(t=>t.id===id);const open=t?openBlockers(w,t):[];return open.length?blockedByText(open):'';}
export function readinessDetails(w:Workspace,id:string,blockers:Map<string,number>,available:number,rank:number,reason='',wait?:NextWait,offered?:NextReason) {
  const task=w.tasks.find(t=>t.id===id),flags=blockers.get(id);
  if(!task || flags===undefined)throw new Error('Task readiness is unavailable.');
  // Time available is explained only by My next task's own rule, never by the scheduler's time flag.
  const longer=`it takes about ${work(task.estimate)}, longer than the ${work(available)} you have`;
  const waiting=wait==='blocked'?openBlockers(w,task):[];
  // Set aside with a project above it: the time is that project's, and the line names it.
  const hold=wait==='held'&&!(flags&Blocker.held)?heldUntil(w)(task):0,byId=new Map(w.tasks.map(t=>[t.id,t]));
  let above=hold?task:undefined;while(above&&above.holdUntil!==hold)above=above.parent===null?undefined:byId.get(above.parent);
  const notices:string[]=rank<0&&wait?[wait==='time'?`${N} leaves it out because ${longer}. Set Time available to Any to include it.`:wait==='blocked'&&task.state==='blocked'?`${N} leaves it out because it is marked Blocked. Unblock it when you can continue.`:wait==='blocked'?`${blockedByText(waiting)}. ${N} offers it when ${waiting.length===1?'that task is':'those tasks are'} done or abandoned.`:wait==='device'?`Needs ${needText(deviceNeeds(w)(task),w)}. ${N} offers it there, not on this device.`:wait==='place'?`Needs ${placeNeedText(w,placeNeeds(w)(task))}. ${N} offers it there, not at the place you are.`:wait==='held'&&above&&above!==task?`${N} leaves it out while ${above.title.trim().split('\n')[0]||'Untitled task'} is set aside. It comes back at the time shown below.`:WHY[wait]]:rank>=0&&offered==='overdue-longer'?[`${N} offers it because it is overdue, although ${longer}.`]:[];
  if(flags&Blocker.abandoned)notices.push('This task was abandoned, not completed. Reopen it to make it active again. Its dependants treat abandonment as resolved.');
  if(flags&Blocker.notCompletable)notices.push('This node cannot be marked done. Next can still select a personal conversation or draft here.');
  if(flags&Blocker.done)notices.push('This task is completed. Reopen it to work on it again.');
  if(flags&Blocker.blocked&&!(rank<0&&wait==='blocked'))notices.push('This task is marked blocked. Unblock it when you can continue.');
  if(flags&Blocker.children)notices.push('This task has children. Next selects leaf tasks, including when its children are already completed.');
  if(flags&Blocker.dependency&&wait!=='blocked')notices.push('Finish every task that blocks this one before it is ready.');
  if(flags&Blocker.typedDependency)notices.push('A typed start constraint is waiting. Personal conversations and drafts can still be selected here.');
  if(flags&(Blocker.invalidPriority|Blocker.invalidState))notices.push('Task data needs review before Next.');
  const children=flags&Blocker.children?w.tasks.filter(t=>t.parent===id):[];
  const dependencies=flags&Blocker.dependency?[...new Set(task.dependencies)].filter(dep=>{
    const state=blockers.get(dep);if(state===undefined)throw new Error('A prerequisite is unavailable.');return !(state&(Blocker.done|Blocker.abandoned));
  }).map(dep=>byId.get(dep)!):[];
  return {flags,summary:rank===0?`Your next task: ${reason}`:rank>0?(flags?`Another task comes first for ${N}`:`Ready to work; another task comes first for ${N}`):`${N} does not offer this task`,notices,children,dependencies,holdUntil:flags&Blocker.held?task.holdUntil:hold||null};
}
