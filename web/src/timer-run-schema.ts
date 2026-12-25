import type {Workspace,Entry}from'./model';
export type TimerRun={id:string;ownerDeviceId:string;carried?:true};
export type TimerHandoff={id:string;fromRunId:string;toRunId:string;fromDeviceId:string;toDeviceId:string;taskId:string;at:number};
export type TimerCorrection={id:string;runId:string;fromEnd:number;end:number;at:number;recoveryId:string};
export type TimerTerminal=TimerRun&{taskId:string;start:number;kind:'stopped'|'discarded';end:number|null;entryId:string|null};
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const identity=(r:unknown):r is TimerRun=>object(r)&&typeof r.id==='string'&&r.id.length>0&&r.id.length<=200&&typeof r.ownerDeviceId==='string'&&r.ownerDeviceId.length>0&&r.ownerDeviceId.length<=200;
export const timerEntryId=(run:TimerRun):string=>'timer:'+run.id;
export function validateTimerRuns(w:Workspace):void{
 if(w.timer?.run!==undefined&&!identity(w.timer.run))throw new Error('Invalid timer run identity.');
 if(w.timerTerminals!==undefined&&!Array.isArray(w.timerTerminals))throw new Error('Invalid timer terminal history.');
 const taskIds=new Set(w.tasks.map(t=>t.id));
 const terminals=new Map<string,TimerTerminal>(),entries=new Map(w.entries.map(e=>[e.id,e]));
 for(const t of w.timerTerminals??[]){if(!identity(t)||terminals.has(t.id)||!taskIds.has(t.taskId)||!Number.isSafeInteger(t.start)||t.start<0||t.start>253402300799999||!['stopped','discarded'].includes(t.kind))throw new Error('Invalid or duplicate terminal timer run.');
  if(t.kind==='discarded'){if(t.end!==null||t.entryId!==null)throw new Error('Discarded timer cannot claim elapsed work.');}
  else{const e=entries.get(timerEntryId(t));if(t.entryId!==timerEntryId(t)||!e||e.taskId!==t.taskId||e.start!==t.start||e.timerRun?.id!==t.id||e.timerRun.ownerDeviceId!==t.ownerDeviceId)throw new Error('Terminal timer requires its exact recorded entry.');}
  terminals.set(t.id,t);
 }
 const moment=(n:unknown):n is number=>Number.isSafeInteger(n)&&Number(n)>=0&&Number(n)<=253402300799999;
 const key=(n:unknown):n is string=>typeof n==='string'&&n.length>0&&n.length<=200;
 if(w.timerHandoffs!==undefined&&!Array.isArray(w.timerHandoffs)||w.timerCorrections!==undefined&&!Array.isArray(w.timerCorrections))throw new Error('Invalid timer reconciliation history.');
 const limits=new Map<string,number>(),handoffIds=new Set<string>(),successors=new Set<string>();
 for(const h of w.timerHandoffs??[]){if(!object(h))throw new Error('Invalid timer handoff record.');const from=terminals.get(h.fromRunId),to=terminals.get(h.toRunId),live=w.timer?.run?.id===h.toRunId?w.timer:null;
  if(!object(h)||!key(h.id)||handoffIds.has(h.id)||limits.has(h.fromRunId)||limits.has(h.toRunId)||successors.has(h.toRunId)||h.fromRunId===h.toRunId||!moment(h.at)||!from||from.kind!=='stopped'||from.end!==h.at||from.taskId!==h.taskId||from.ownerDeviceId!==h.fromDeviceId||h.fromDeviceId===h.toDeviceId||!(to?to.start===h.at&&to.taskId===h.taskId&&to.ownerDeviceId===h.toDeviceId:live?.startedAt===h.at&&live.taskId===h.taskId&&live.run!.ownerDeviceId===h.toDeviceId))throw new Error('Invalid or forked timer handoff history.');
  handoffIds.add(h.id);limits.set(h.fromRunId,h.at);successors.add(h.toRunId);
 }
 const ends=new Map<string,number>(),correctionIds=new Set<string>();for(const t of terminals.values())if(t.kind==='stopped'){if(!moment(t.end)||t.end<t.start)throw new Error('Invalid original timer stop.');ends.set(t.id,t.end);}
 for(const c of w.timerCorrections??[]){if(!object(c))throw new Error('Invalid timer correction record.');const t=terminals.get(c.runId);if(!object(c)||!key(c.id)||correctionIds.has(c.id)||!key(c.recoveryId)||!moment(c.at)||!t||t.kind!=='stopped'||c.fromEnd!==ends.get(c.runId)||!moment(c.end)||c.end<t.start||c.end===c.fromEnd||c.end>(limits.get(c.runId)??253402300799999))throw new Error('Invalid timer correction or extension beyond handoff.');correctionIds.add(c.id);ends.set(c.runId,c.end);}
 for(const t of terminals.values())if(t.kind==='stopped'&&entries.get(t.entryId!)?.end!==ends.get(t.id))throw new Error('Timer effective interval must match its complete correction history.');
 const runIds=new Set<string>();for(const e of w.entries){if(e.timerRun===undefined)continue;const r=e.timerRun;if(!identity(r))throw new Error('Invalid timer entry run identity.');const t=terminals.get(r.id);if(runIds.has(r.id)||e.id!==timerEntryId(r)||!t||t.kind!=='stopped'||t.ownerDeviceId!==r.ownerDeviceId||t.entryId!==e.id)throw new Error('One timer run must have exactly one matching terminal entry.');runIds.add(r.id);}
 if(w.timer?.run&&terminals.has(w.timer.run.id))throw new Error('A terminal timer run cannot restart; compare the saved copies.');
}
export function terminalTimerEntry(w:Workspace,run:TimerRun,taskId:string,start:number,end:number):Entry{
 const prior=w.timerTerminals?.find(t=>t.id===run.id);
 if(prior){if(prior.kind!=='stopped'||prior.taskId!==taskId||prior.start!==start||prior.ownerDeviceId!==run.ownerDeviceId)throw new Error('This timer run already has a different terminal resolution. Compare saved copies.');const e=w.entries.find(e=>e.id===prior.entryId);if(!e)throw new Error('The accepted timer entry is missing.');return e;}
 const id=timerEntryId(run);if(w.entries.some(e=>e.id===id||e.timerRun?.id===run.id))throw new Error('Timer entry identity collides; no existing work was overwritten.');
 const e:Entry={id,taskId,start,end,timerRun:{...run}};w.entries.push(e);w.timerTerminals=[...(w.timerTerminals??[]),{...run,taskId,start,end,entryId:id,kind:'stopped'}];return e;
}
export function discardTimer(w:Workspace):void{const t=w.timer;if(!t)return;if(t.run){if(w.timerTerminals?.some(x=>x.id===t.run!.id))throw new Error('Timer already resolved; compare both copies.');w.timerTerminals=[...(w.timerTerminals??[]),{...t.run,taskId:t.taskId,start:t.startedAt,end:null,entryId:null,kind:'discarded'}];}w.timer=null;}
