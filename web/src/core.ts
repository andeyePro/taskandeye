import{estimateLabel,planDuration}from'./estimate-duration';
import{resolveTaskDates}from'./basic-dates';
import{workspaceDependencyReport,type DependencyCore,type DependencyReport}from'./native-dependencies';
import{hasCapabilities,withCapabilities,type CapabilityCore}from'./capabilities';
import type {LifecycleCore} from './lifecycle';
import {withPersonal,type PersonalCore} from './personal';
import type { Task, Workspace } from './model';
import type { ManualTimeCore } from './manual-time';
import type { TreeCore } from './task-tree';
import type { CompletionCore } from './completion';
import { MAX_TIME, type TimeCore } from './time-core';
import{priorityRanks}from'./decimal-priority';
import{strategyFor}from'./strategy';
type Core = import('./priority-navigation').NextCore & DependencyCore & CapabilityCore & import('./timer-reconcile').TimerReconcileCore & LifecycleCore & PersonalCore & TimeCore & CompletionCore & TreeCore & ManualTimeCore & {
  pick_typed_task(p:number,n:number,deps:number,depCount:number,messages:number,messageCount:number,metadata:number,caps:number,numeric:number,starts:number,lo:number,hi:number,available:number,modes:number,flags:number):number;
  pick_numeric_task(p:number,n:number,deps:number,depCount:number,messages:number,messageCount:number,metadata:number,lo:number,hi:number,available:number,modes:number,flags:number):number;
  pick_lifecycle_task(p:number,n:number,deps:number,depCount:number,nowLow:number,nowHigh:number,available:number):number;
  explain_lifecycle_tasks(p:number,n:number,deps:number,depCount:number,nowLow:number,nowHigh:number,available:number,out:number):number;
  pick_task(p: number, n: number, deps: number, depCount: number, nowLow: number, nowHigh: number, available: number): number;
  deadline_urgency(hasDue:number,dueLow:number,dueHigh:number,estimate:number,nowLow:number,nowHigh:number):number;
  explain_tasks(p:number,n:number,deps:number,depCount:number,nowLow:number,nowHigh:number,available:number,out:number):number };
export async function loadCore(): Promise<Core> {
  const url = new URL('./core.wasm', import.meta.url);
  const version = new URL(import.meta.url).searchParams.get('core');
  if (version) url.searchParams.set('v', version);
  const response = await fetch(url);
  if (!response.ok) throw new Error('The selection engine could not load. Reload when connected.');
  const bytes = await response.arrayBuffer();
  if (version) {
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    const actual = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
    if (actual !== version) throw new Error('The selection engine could not load. Reload when connected.');
  }
  const module = await WebAssembly.instantiate(bytes, {});
  return module.instance.exports as unknown as Core;
}
export const Blocker={done:1,abandoned:256,blocked:2,held:4,children:8,dependency:16,time:32,invalidPriority:64,invalidState:128,notCompletable:512,typedDependency:1024} as const;
function encodedGraph<T>(core:Core,w:Workspace,available:number,now:number,run:(p:number,depCount:number)=>T,empty:T):T {
  if (!Number.isSafeInteger(now) || now < 0 || now > MAX_TIME ||
    !Number.isSafeInteger(available) || available < 0 || available > 0xffffffff)
    throw new Error('Selection time is outside the supported range.');
  const indices = new Map(w.tasks.map((t,i) => [t.id,i]));
  const depCount=w.tasks.reduce((n,t)=>n+t.dependencies.length,0), words=w.tasks.length*10+depCount;
  if (!words) return empty;
  if (!Number.isSafeInteger(words) || words>6_000_000) throw new Error('The device could not allocate selection memory.');
  const pointer = core.allocate(words);
  if (!pointer) throw new Error('The device could not allocate selection memory.');
  try {
    const rows = new Uint32Array(core.memory.buffer, pointer, words);
    const ranks=w.priorityPolicy==='decimal-v1'?priorityRanks(w.tasks,strategyFor(w).priorityRanking):undefined;
    let offset=0;
    w.tasks.forEach((t, i) => {
      if(w.priorityPolicy==='native-numeric-v1'&&(!Number.isSafeInteger(t.priority)||(t.priority as number)<0||(t.priority as number)>1000000))throw new Error('Numeric importance must be0..999999 or unprioritised.');
      if (!Number.isSafeInteger(t.estimate) || t.estimate < 1 || t.estimate > 0xffffffff ||
        !Number.isSafeInteger(t.holdUntil) || t.holdUntil<0 || t.holdUntil>MAX_TIME ||
        (t.due !== null && (!Number.isSafeInteger(t.due) || t.due < 0 || t.due > MAX_TIME)))
        throw new Error('Task timing is outside the supported selection range.');
      const deadline=resolveTaskDates(t).value;
      rows.set([ranks?.[i]??t.priority as number, deadline === null ? 0 : Math.floor(deadline / 60000) + 1, t.estimate,
        t.state==='open'?0:t.state==='done'?1:t.state==='blocked'?2:3,t.parent===null?0xffffffff:indices.get(t.parent)??0xffffffff,
        t.holdUntil%0x100000000,Math.floor(t.holdUntil/0x100000000),offset,t.dependencies.length,i],i*10);
      for(const id of t.dependencies) rows[w.tasks.length*10+offset++]=indices.get(id)??0xffffffff;
    });
    return run(pointer,depCount);
  } finally { core.release(pointer, words); }
}
function numericPick(core:Core,w:Workspace,p:number,depCount:number,available:number,now:number):{index:number;modes:Map<string,number>;blockers?:Map<string,number>}{
  const n=w.tasks.length,out=core.allocate(n*2);if(!out)throw new Error('Numeric importance memory unavailable.');
  try{new Uint32Array(core.memory.buffer,out,n*2).fill(0xffffffff);const run=(messages:number,count:number,metadata:number)=>{const index=core.pick_numeric_task(p,n,p+n*40,depCount,messages,count,metadata,now%0x100000000,Math.floor(now/0x100000000),available,out,out+n*4)>>>0,values=new Uint32Array(core.memory.buffer,out,n),modes=new Map<string,number>();for(let i=0;i<n;i++){if(values[i]>4)throw new Error('Invalid numeric personal graph.');modes.set(w.tasks[i].id,values[i]);}const flags=new Uint32Array(core.memory.buffer,out+n*4,n),blockers=new Map<string,number>();for(let i=0;i<n;i++){if(flags[i]>511)throw new Error('Invalid numeric readiness graph.');blockers.set(w.tasks[i].id,flags[i]);}return{index,modes,blockers};};return w.personal?withPersonal(core,w,t=>run(t.messages,t.count,t.metadata)):run(0,0,0);}finally{core.release(out,n*2);}
}
function capabilityPick(core:Core,w:Workspace,p:number,depCount:number,available:number,now:number){
 const n=w.tasks.length,dependencies=workspaceDependencyReport(core,w,now),out=core.allocate(n*3);if(!out)throw new Error('Capability selection memory unavailable.');
 try{return withCapabilities(core,w,caps=>{const run=(messages:number,count:number,metadata:number)=>{
  new Uint32Array(core.memory.buffer,out,n*2).fill(0xffffffff);
  if(dependencies)new Uint32Array(core.memory.buffer,out+n*8,n).set(w.tasks.map(t=>Number(dependencies.nodes[t.id].blocked_now)));
  const args=[p,n,p+n*40,depCount,messages,count,metadata,caps,Number(w.priorityPolicy!==undefined)] as const;
  const index=(dependencies?core.pick_typed_task(...args,out+n*8,now%0x100000000,Math.floor(now/0x100000000),available,out,out+n*4):core.pick_capability_task(...args,now%0x100000000,Math.floor(now/0x100000000),available,out,out+n*4))>>>0;
  const values=new Uint32Array(core.memory.buffer,out,n),flags=new Uint32Array(core.memory.buffer,out+n*4,n),modes=new Map<string,number>(),blockers=new Map<string,number>();
  for(let i=0;i<n;i++){if(values[i]>4||flags[i]>2047)throw new Error('Invalid node capability readiness.');modes.set(w.tasks[i].id,values[i]);blockers.set(w.tasks[i].id,flags[i]);}
  return{index,modes,blockers,...(dependencies?{dependencies}:{})};
 };return w.personal?withPersonal(core,w,t=>run(t.messages,t.count,t.metadata)):run(0,0,0);});}finally{core.release(out,n*3);}
}
function personalPick(core:Core,w:Workspace,p:number,depCount:number,available:number,now:number):{index:number;modes:Map<string,number>;blockers?:Map<string,number>;dependencies?:DependencyReport}{
  if(hasCapabilities(w)||w.dependencyPolicy)return capabilityPick(core,w,p,depCount,available,now);
  if(w.priorityPolicy!==undefined)return numericPick(core,w,p,depCount,available,now);
  if(!w.personal)return {index:(w.tasks.some(t=>t.state==='dropped')?core.pick_lifecycle_task:core.pick_task)(p,w.tasks.length,p+w.tasks.length*40,depCount,now%0x100000000,Math.floor(now/0x100000000),available)>>>0,modes:new Map()};
  return withPersonal(core,w,t=>{const index=(w.tasks.some(t=>t.state==='dropped')?core.pick_personal_lifecycle_task:core.pick_personal_task)(p,w.tasks.length,p+w.tasks.length*40,depCount,t.messages,t.count,t.metadata,now%0x100000000,Math.floor(now/0x100000000),available,t.modes)>>>0,values=new Uint32Array(core.memory.buffer,t.modes,w.tasks.length),modes=new Map<string,number>();for(let i=0;i<w.tasks.length;i++){if(values[i]>4)throw new Error('Invalid personal selection graph.');modes.set(w.tasks[i].id,values[i]);}return {index,modes};});
}
export function select(core:Core,w:Workspace,available:number,now=Date.now()):Task|null {
  return encodedGraph(core,w,available,now,(p,depCount)=>{
    const {index}=personalPick(core,w,p,depCount,available,now);
    return index===0xffffffff?null:w.tasks[index]??null;
  },null);
}
export function analyze(core:Core,w:Workspace,available:number,now=Date.now()):{next:Task|null;blockers:Map<string,number>;personalModes?:Map<string,number>;dependencies?:DependencyReport} {
  return encodedGraph(core,w,available,now,(p,depCount)=>{
    const n=w.tasks.length,{index,modes,blockers:numericBlockers,dependencies}=personalPick(core,w,p,depCount,available,now);
    if(numericBlockers)return{next:index===0xffffffff?null:w.tasks[index]??null,blockers:numericBlockers,...(dependencies?{dependencies}:{}),...(w.personal?{personalModes:modes}:{})};
    const out=core.allocate(n);if(!out)throw new Error('The device could not allocate readiness memory.');
    try {
      const result=(w.tasks.some(t=>t.state==='dropped')?core.explain_lifecycle_tasks:core.explain_tasks)(p,n,p+n*40,depCount,now%0x100000000,Math.floor(now/0x100000000),available,out)>>>0;
      if(result!==0)throw new Error('Task readiness could not be read.');
      const flags=new Uint32Array(core.memory.buffer,out,n),blockers=new Map<string,number>();
      for(let i=0;i<n;i++){if(flags[i]>511)throw new Error('Invalid task readiness.');blockers.set(w.tasks[i].id,flags[i]);}
      return {next:index===0xffffffff?null:w.tasks[index]??null,blockers,...(w.personal?{personalModes:modes}:{})};
    }finally{core.release(out,n);}
  },{next:null,blockers:new Map<string,number>()});
}
export function reason(core:Core,t:Task,now=Date.now()):string {
  if(!Number.isSafeInteger(now)||now<0||now>MAX_TIME||!Number.isSafeInteger(t.estimate)||t.estimate<1||t.estimate>0xffffffff||
     (t.due!==null&&(!Number.isSafeInteger(t.due)||t.due<0||t.due>MAX_TIME)))throw new Error('Deadline explanation is outside the supported range.');
  const selected=resolveTaskDates(t),due=selected.value??0,urgent=core.deadline_urgency(selected.value===null?0:1,due%0x100000000,Math.floor(due/0x100000000),t.estimate,now%0x100000000,Math.floor(now/0x100000000))>>>0;
  if(urgent>1)throw new Error('Deadline urgency could not be read.');
  if(urgent)return selected.kind==='hardDeadline'?'Its hard deadline is close enough that it needs attention now.':selected.kind==='softTarget'?'Its target is close enough that it needs attention now.':'Its deadline is close enough that it needs attention now.';
  return `Your ${priorityLabel(t.priority)} importance · ${t.estimateDuration!==undefined&&!planDuration(t.estimateDuration).estimated?estimateLabel(t):`${t.estimate} minutes`} · start prerequisites satisfied`;
}

export const priorityLabel=(priority:number|string):string=>typeof priority==='string'?'Importance '+priority:priority===1000000?'Unprioritised':(['','Now','Next','Later'][priority]||'Importance '+priority);
