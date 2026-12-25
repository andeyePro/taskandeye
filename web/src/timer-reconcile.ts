import{startTimer,stopTimer,validate,timestamp,type Workspace}from'./model';
import{stopTime,timeWords,type TimeCore}from'./time-core';
import{resolveConflict,type Preview}from'./conflicts';
import{prepareSync,type SyncResult}from'./sync';
import type{Local}from'./storage';
export type TimerReconcileCore=TimeCore&{timer_correction_allowed(a:number,b:number,c:number,d:number,e:number,f:number,g:number):number};
export function transferTimer(input:Workspace,core:TimeCore,deviceId:string,now=Date.now()):Workspace{
 const w=validate(input),t=w.timer;
 if(!t?.run)throw new Error('Only an identified timer can transfer; keep the original backup and finish the legacy timer explicitly.');
 if(t.run.ownerDeviceId===deviceId)throw new Error('This timer already belongs to this browser.');
 if(!deviceId||deviceId.length>200||!timestamp(now))throw new Error('Invalid transfer identity or time.');
 const at=stopTime(core,t.startedAt,now),previous=structuredClone(t);stopTimer(w,core,at);startTimer(w,core,t.taskId,deviceId,at);
 w.timerHandoffs=[...(w.timerHandoffs??[]),{id:crypto.randomUUID(),fromRunId:previous.run!.id,toRunId:w.timer!.run!.id,fromDeviceId:previous.run!.ownerDeviceId,toDeviceId:deviceId,taskId:t.taskId,at}];
 return validate(w);
}
export function correctTimerEnd(input:Workspace,core:TimerReconcileCore,runId:string,end:number,recoveryId:string,now=Date.now()):Workspace|null{
 const w=validate(input),t=w.timerTerminals?.find(t=>t.id===runId),e=t?.entryId?w.entries.find(e=>e.id===t.entryId):undefined;
 if(!t||t.kind!=='stopped'||!e)throw new Error('This run has no stopped interval to correct.');
 if(!timestamp(now)||!recoveryId||recoveryId.length>200)throw new Error('Invalid correction source or time.');
 const limit=w.timerHandoffs?.find(h=>h.fromRunId===runId)?.at,[a,b]=timeWords(t.start),[c,d]=timeWords(end),[f,g]=timeWords(limit??0);
 if(core.timer_correction_allowed(a,b,c,d,Number(limit!==undefined),f,g)!==1)throw new Error(limit!==undefined&&end>limit?'That end extends beyond the recorded handoff. Keep the service interval or review separate activity; no overlap was added.':'The proposed end is before this run starts or outside the supported range.');
 if(e.end===end)return null;
 w.timerCorrections=[...(w.timerCorrections??[]),{id:crypto.randomUUID(),runId,fromEnd:e.end,end,at:now,recoveryId}];e.end=end;return validate(w);
}
function stoppedTimerChoices(preview:Preview):{runId:string;taskId:string;localEnd:number;serviceEnd:number|null}[]{
 const remote=preview.remote.workspace,local=preview.device.workspace;if(local.id!==remote.id)return[];
 const entries=new Map(local.entries.filter(e=>e.timerRun).map(e=>[e.timerRun!.id,e]));
 const choices:ReturnType<typeof stoppedTimerChoices>=remote.entries.flatMap(e=>{const a=e.timerRun?entries.get(e.timerRun.id):undefined;return a&&a.taskId===e.taskId&&a.start===e.start&&a.timerRun!.ownerDeviceId===e.timerRun!.ownerDeviceId&&a.end!==e.end?[{runId:e.timerRun!.id,taskId:e.taskId,localEnd:a.end,serviceEnd:e.end}]:[];});
 const live=remote.timer,stopped=live?.run?entries.get(live.run.id):undefined;if(live?.run&&stopped&&stopped.taskId===live.taskId&&stopped.start===live.startedAt&&stopped.timerRun!.ownerDeviceId===live.run.ownerDeviceId)choices.push({runId:live.run.id,taskId:live.taskId,localEnd:stopped.end,serviceEnd:null});return choices;
}
export function takeOverServiceTimer(current:Local,preview:Preview,checked:SyncResult,core:TimeCore,deviceId:string,now=Date.now()):Local{
 const candidate=resolveConflict(current,preview,checked,'remote-observe',now);candidate.workspace=transferTimer(candidate.workspace,core,deviceId,now);candidate.dirty=true;return prepareSync(candidate);
}
export function reconcileTimerEnd(current:Local,preview:Preview,checked:SyncResult,core:TimerReconcileCore,runId:string,now=Date.now()):Local{
 const choice=stoppedTimerChoices(preview).find(c=>c.runId===runId);if(!choice)throw new Error('This timer comparison changed; inspect both copies again.');
 const candidate=resolveConflict(current,preview,checked,'remote-observe',now),copy=candidate.recoveries!.at(-1)!;
 if(choice.serviceEnd===null){
  const w=candidate.workspace,mine=preview.device.workspace;stopTimer(w,core,choice.localEnd);
  for(let h,run=runId;(h=mine.timerHandoffs?.find(h=>h.fromRunId===run));run=h.toRunId){
   const next=h.toRunId,t=mine.timerTerminals?.find(t=>t.id===next);w.timerHandoffs=[...(w.timerHandoffs??[]),h];
   if(!t){w.timer=structuredClone(mine.timer);continue;}
   w.timerTerminals=[...(w.timerTerminals??[]),t];w.entries.push(...mine.entries.filter(e=>e.timerRun?.id===next));const fixes=mine.timerCorrections?.filter(c=>c.runId===next)??[];if(fixes.length)w.timerCorrections=[...(w.timerCorrections??[]),...fixes];
  }
  candidate.workspace=validate(w);
 }else{const corrected=correctTimerEnd(candidate.workspace,core,runId,choice.localEnd,copy.id,now);if(!corrected)throw new Error('The accepted timer end already matches.');candidate.workspace=corrected;}candidate.dirty=true;return prepareSync(candidate);
}
