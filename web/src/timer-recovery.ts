import{recordedTimeEntries}from'./native-time';
import { validate, timestamp, stopTimer, type Workspace } from './model';
import type { Recovery } from './storage';
import { stopTime, type TimeCore } from './time-core';
const same = (a: unknown,b: unknown): boolean=>JSON.stringify(a)===JSON.stringify(b);
// A matching already-active local timer is retained, not newly adopted.
export function timerNeedsReview(device: Workspace, incoming: Workspace): boolean {
  return !!(device.timer || incoming.timer) && (device.id!==incoming.id || !same(device.timer,incoming.timer));
}
// The archive remains a raw snapshot. This explicit local-copy download ends
// displaced local work at capture time, so restoring it cannot inflate duration.
export function capturedDeviceWorkspace(copy: Recovery, core: TimeCore): Workspace {
  const w=validate(copy.device);
  if(copy.kind!=='timer-replacement' || !w.timer) return w;
  if(!timestamp(copy.createdAt)) throw new Error('Invalid timer capture time.');
  if(w.timer.run){stopTimer(w,core,copy.createdAt);return validate(w);}
  const timer=w.timer,ids=new Set(w.entries.map(e=>e.id));let id=`${copy.id}:captured-timer`,suffix=0;
  while(ids.has(id)) id=`${copy.id}:captured-timer:${++suffix}`;
  w.entries.push({id,taskId:timer.taskId,start:timer.startedAt,end:stopTime(core,timer.startedAt,copy.createdAt)});
  w.timer=null;
  return validate(w);
}
export function timeCsv(input: Workspace): Blob {
  const w=validate(input),titles=new Map(w.tasks.map(t=>[t.id,t.title]));
  // Treat formulas after leading whitespace/control characters as text too.
  // CSV quoting alone does not stop spreadsheet formula interpretation.
  const cell=(s:string):string=>`"${(/^(?:[\t\r\n]|[\s\u0000-\u001f\u007f]*[=+@-])/u.test(s)?"'"+s:s).replace(/"/g,'""')}"`;
  const hasHistorical=!!w.nativeHistoricalTime?.length,historical=new Map((w.nativeHistoricalTime??[]).map(e=>[e.id,e])),header=['task_id','task','start_utc','end_utc','seconds','workspace_id','workspace','entry_id',...(hasHistorical?['task_placement','native_source','native_source_ref','native_current_change','native_note']:[])];
  const rows=[header,...recordedTimeEntries(w).map(e=>{const h=historical.get(e.id),title=h?'[Native '+h.placement+' task: '+e.taskId+']':titles.get(e.taskId)!;return[e.taskId,title,new Date(e.start).toISOString(),new Date(e.end).toISOString(),String((e.end-e.start)/1000),w.id,w.name,e.id,...(hasHistorical?[h?.placement??'live',e.nativeSource?.source??'',e.nativeSource?.sourceRef??'',e.nativeSource?.currentChange??'',e.nativeSource?.note??'']:[])];})];
  return new Blob([rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv'});
}
