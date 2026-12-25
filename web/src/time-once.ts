import type{Entry,Workspace}from'./model';

// Which Time&I connections (grant ids) run on the Mac a browser is on, by the browser's own id (timerRun.ownerDeviceId, a focus
// entry's device). macs is empty for a phone, tablet or PC, which runs no Time&I. Each browser writes only its own row.
export type TimeDevice={device:string;macs:string[];at:number};
type Counting=Pick<Workspace,'entries'|'timer'|'timeDevices'>;
export type Span=[number,number];
type Automatic={device:string|undefined;start:number;end:number};

const text=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=200;
const TIME_MACS_MAX=50;
export function validateTimeOnce(w:Workspace):void{
 for(const e of w.entries)if(e.device!==undefined&&(!text(e.device)||e.source!=='focus')||e.mac!==undefined&&(!text(e.mac)||e.source!=='time&i')||e.slice!==undefined&&(typeof e.slice!=='string'||!/^[0-9a-f]{32}$/.test(e.slice)||e.source!=='time&i'))throw new Error('Invalid time entry device. Nothing has been replaced.');
 for(const r of[w.timer?.run,...w.entries.map(e=>e.timerRun),...w.timerTerminals??[]])if(r?.carried!==undefined&&r.carried!==true)throw new Error('Invalid timer run. Nothing has been replaced.');
 const list:unknown=w.timeDevices,seen=new Set<string>();if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid Time&I devices. Nothing has been replaced.');
 for(const r of list){
  if(!r||typeof r!=='object'||Object.keys(r).sort().join()!=='at,device,macs'||!text(r.device)||seen.has(r.device)||!Number.isSafeInteger(r.at)||r.at<0||!Array.isArray(r.macs)||r.macs.length>TIME_MACS_MAX||!r.macs.every(text)||new Set(r.macs).size!==r.macs.length)throw new Error('Invalid Time&I devices. Nothing has been replaced.');
  seen.add(r.device);
 }
}
export const needsTimeOnce=(w:Workspace):boolean=>w.timeDevices!==undefined||w.timer?.run?.carried!==undefined||w.entries.some(e=>e?.device!==undefined||e?.mac!==undefined||e?.timerRun?.carried!==undefined)||!!w.timerTerminals?.some(t=>t?.carried!==undefined);

// This browser runs on the Mac of that Time&I connection, or (null) on no Mac. A Mac keeps the connections it had before, as
// Time&I reconnected is still on it. False when the row says so already.
export function linkTimeDevice(w:Workspace,device:string,mac:string|null,at:number):boolean{
 const was=w.timeDevices?.find(r=>r.device===device);
 if(mac===null?was!==undefined:was?.macs.includes(mac))return false;
 const row={device,macs:mac===null?[]:[...was?.macs??[],mac].slice(-TIME_MACS_MAX),at:Math.max(at,(was?.at??-1)+1)};
 w.timeDevices=[...(w.timeDevices??[]).filter(r=>r.device!==device),row];return true;
}

const isTimeAndI=(e:Entry):boolean=>e.actor==='agent'&&e.source==='time&i';
const automatic=(e:Entry):boolean=>e.source==='focus'||e.timerRun?.carried===true;
const deviceOf=(e:Entry):string|undefined=>e.timerRun?.ownerDeviceId??e.device;

// Whether a browser and a Time&I connection may be on one Mac: true unless they are known to be apart, so where either is
// unknown a minute never counts twice. Browsers and connections named together, directly or through one another, are one Mac.
export function sameMac(rows:readonly TimeDevice[]):(device:string|undefined,mac:string|undefined)=>boolean{
 const up=new Map<string,string>(),find=(k:string):string=>{let at=k;while(up.get(at)!==undefined&&up.get(at)!==at)at=up.get(at)!;return at;};
 for(const r of rows)if(r.macs.length){const d='d'+r.device;up.set(d,find(d));for(const m of r.macs){const g='g'+m,a=find(d),b=find(g);up.set(g,b);up.set(b,a);}}
 const none=new Set(rows.filter(r=>!r.macs.length).map(r=>r.device));
 return(device,mac)=>{
  if(device===undefined)return true;
  if(none.has(device))return false;
  return mac===undefined||!up.has('d'+device)||!up.has('g'+mac)||find('d'+device)===find('g'+mac);
 };
}
const byStart=(a:Span,b:Span):number=>a[0]-b[0]||a[1]-b[1];
function union(spans:readonly Span[]):Span[]{
 const out:Span[]=[];
 for(const[a,b]of[...spans].sort(byStart)){const last=out.at(-1);if(last&&a<=last[1])last[1]=Math.max(last[1],b);else if(b>a)out.push([a,b]);}
 return out;
}
// What is left of a span outside `cover`, which is in order and apart. The span itself, the same object, where nothing covers it.
function outside(span:Span,cover:readonly Span[]):Span[]{
 let lo=0,hi=cover.length;while(lo<hi){const m=(lo+hi)>>1;if(cover[m]![1]<=span[0])lo=m+1;else hi=m;}
 if(lo===cover.length||cover[lo]![0]>=span[1])return[span];
 const out:Span[]=[];let at=span[0];
 for(;lo<cover.length&&cover[lo]![0]<span[1];lo++){if(cover[lo]![0]>at)out.push([at,cover[lo]![0]]);at=Math.max(at,cover[lo]![1]);}
 if(at<span[1])out.push([at,span[1]]);
 return out;
}
// A stretch counted on one known device: a focus entry or a timer run. The running timer has no end yet.
type Stretch={id:string;device:string;start:number;end:number;entry?:Entry};
const runId=(id:string):string=>'timer:'+id;
const stretchOf=(e:Entry):string|undefined=>e.actor===undefined&&(e.timerRun||e.source==='focus')?deviceOf(e):undefined;
// What each stretch loses to those another device began after it: nothing for most, so only the ones that lose are named.
function takenFrom(w:Counting):{entries:Map<Entry,Span[]>;timer:Span[]}{
 const all:Stretch[]=[],entries=new Map<Entry,Span[]>(),run=w.timer?.run;let timer:Span[]=[];
 for(const e of w.entries){const device=stretchOf(e);if(device!==undefined)all.push({id:e.id,device,start:e.start,end:e.end,entry:e});}
 if(run)all.push({id:runId(run.id),device:run.ownerDeviceId,start:w.timer!.startedAt,end:Infinity});
 if(new Set(all.map(s=>s.device)).size<2)return{entries,timer};
 all.sort((a,b)=>a.start-b.start||(a.id<b.id?-1:1));
 all.forEach((s,i)=>{
  const later:Span[]=[];for(let j=i+1;j<all.length&&all[j]!.start<s.end;j++)if(all[j]!.device!==s.device)later.push([all[j]!.start,all[j]!.end]);
  if(!later.length)return;
  if(s.entry)entries.set(s.entry,union(later));else timer=union(later);
 });
 return{entries,timer};
}
// The runs Task&I started by itself, by device, less what another device took from each. One still running has no end yet.
function carriedRuns(w:Counting,lost:ReturnType<typeof takenFrom>):{device:string;spans:Span[]}[]{
 const out=w.entries.flatMap(e=>e.timerRun?.carried&&e.actor===undefined?[{device:e.timerRun.ownerDeviceId,spans:outside([e.start,e.end],lost.entries.get(e)??[])}]:[]),t=w.timer;
 if(t?.run?.carried)out.push({device:t.run.ownerDeviceId,spans:outside([t.startedAt,Infinity],lost.timer)});
 return out;
}
const apartFrom=(runs:ReturnType<typeof carriedRuns>,same:ReturnType<typeof sameMac>,mac:string|undefined):Span[]=>union(runs.flatMap(r=>same(r.device,mac)?[]:r.spans));
// The minutes such timers on other devices hold from the Time&I of one Mac, in order.
export const heldElsewhere=(w:Counting,mac:string):Span[]=>apartFrom(carriedRuns(w,takenFrom(w)),sameMac(w.timeDevices??[]),mac);
type Ledger={byTask:Map<string,Entry[]>;covering:(device:string|undefined)=>readonly Span[];timer:readonly Span[]};
function settle(w:Counting):Ledger{
 const lost=takenFrom(w);
 const byTask=new Map<string,Entry[]>(),sent:Entry[]=[],pressed:Span[]=[],autos=new Map<string,Automatic[]>();
 const auto=(task:string,a:Automatic):void=>{const list=autos.get(task);if(list)list.push(a);else autos.set(task,[a]);};
 for(const e of w.entries){
  if(!byTask.has(e.taskId))byTask.set(e.taskId,[]);
  if(isTimeAndI(e))sent.push(e);
  else if(e.actor===undefined){
   const gone=lost.entries.get(e);
   for(const piece of gone?outside([e.start,e.end],gone).map(([start,end])=>({...e,start,end})):[e]){byTask.get(e.taskId)!.push(piece);if(automatic(e))auto(e.taskId,{device:deviceOf(e),start:piece.start,end:piece.end});else pressed.push([piece.start,piece.end]);}
  }
 }
 const none:Span[]=[];
 if(!sent.length)return{byTask,covering:()=>none,timer:lost.timer};
 // A timer still running has no end yet: it holds everything from its start.
 if(w.timer){if(w.timer.run?.carried)auto(w.timer.taskId,{device:w.timer.run.ownerDeviceId,start:w.timer.startedAt,end:Infinity});else pressed.push(...outside([w.timer.startedAt,Infinity],lost.timer));}
 const same=sameMac(w.timeDevices??[]),held=union(pressed),byMac=new Map<string|undefined,Span[]>(),taken=new Map<string,Span[]>(),added:Entry[]=[],carried=carriedRuns(w,lost),away=new Map<string|undefined,Span[]>(),apart=new Map<string,Span[]>();
 for(const e of sent.sort((a,b)=>a.start-b.start)){
  // The same task seen from another device counts once too, and there the automatic count stands, as it is that device's own.
  const key=e.taskId+'\n'+(e.mac??'');
  if(!apart.has(key))apart.set(key,union((autos.get(e.taskId)??[]).filter(a=>!same(a.device,e.mac)).map(a=>[a.start,a.end])));
  if(!away.has(e.mac))away.set(e.mac,apartFrom(carried,same,e.mac));
  const before=taken.get(e.taskId)??[];
  const pieces=[held,away.get(e.mac)!,apart.get(key)!,before].reduce<Span[]>((spans,cover)=>spans.flatMap(s=>outside(s,cover)),[[e.start,e.end]]);
  for(const[start,end]of pieces){
   added.push({...e,start,end});
   let at=before.length;while(at&&before[at-1]![0]>start)at--;if(end>start)before.splice(at,0,[start,end]);
   const list=byMac.get(e.mac);if(list)list.push([start,end]);else byMac.set(e.mac,[[start,end]]);
  }
  taken.set(e.taskId,before);
 }
 const covers=new Map<string|undefined,Span[]>(),covering=(device:string|undefined):readonly Span[]=>{
  let c=covers.get(device);if(!c)covers.set(device,c=union([...byMac].flatMap(([mac,spans])=>same(device,mac)?spans:[])));return c;
 };
 for(const[task,list]of byTask)if(autos.has(task))byTask.set(task,list.flatMap(e=>{
  if(!automatic(e))return[e];
  const span:Span=[e.start,e.end],pieces=outside(span,covering(deviceOf(e)));
  return pieces.length===1&&pieces[0]===span?[e]:pieces.map(([start,end])=>({...e,start,end}));
 }));
 for(const e of added)byTask.get(e.taskId)!.push(e);
 return{byTask,covering,timer:lost.timer};
}
const kept=new WeakMap<Entry[],{stamp:string;ledger:Ledger}>();
function stamp(w:Counting):string{
 let a=0,b=0;
 for(const e of w.entries){a=(Math.imul(a,31)+(e.start|0)+e.taskId.length)|0;b=(Math.imul(b,37)+(e.end|0)+(e.taskId.charCodeAt(0)<<24)+(e.taskId.charCodeAt(1)<<16)+(e.taskId.charCodeAt(2)<<8)+e.taskId.charCodeAt(e.taskId.length-1))|0;}
 return`${w.entries.length} ${a} ${b} ${JSON.stringify(w.timer)} ${JSON.stringify(w.timeDevices??null)}`;
}
function ledger(w:Counting):Ledger{
 const s=stamp(w),was=kept.get(w.entries);if(was?.stamp===s)return was.ledger;
 const made=settle(w);kept.set(w.entries,{stamp:s,ledger:made});return made;
}
export function countedEntries(w:Counting,taskId:string):Entry[]{
 const own:Entry[]=[];let device=w.timer?.run?.ownerDeviceId;
 for(const e of w.entries){
  const on=stretchOf(e);if(isTimeAndI(e)||on!==undefined&&device!==undefined&&on!==device)return ledger(w).byTask.get(taskId)??[];
  device??=on;if(e.taskId===taskId&&e.actor===undefined)own.push(e);
 }
 return own;
}
// Every task's at once, in the order tasks first appear among the entries.
export const countedByTask=(w:Counting):ReadonlyMap<string,Entry[]>=>ledger(w).byTask;
// What the running timer has counted by `now`: all of it but what another device took since, and for one that carried on by
// itself but what Time&I has already recorded. The last reaches `now` while it still counts.
export function runningSpans(w:Counting,now:number):Span[]{
 const t=w.timer;if(!t)return[];
 const span:Span=[t.startedAt,now],owner=t.run?.ownerDeviceId,sent=!!t.run?.carried&&w.entries.some(isTimeAndI);
 if(now<=t.startedAt||!sent&&!w.entries.some(e=>{const on=stretchOf(e);return on!==undefined&&owner!==undefined&&on!==owner;}))return[span];
 const l=ledger(w),left=outside(span,l.timer);
 return sent?left.flatMap(s=>outside(s,l.covering(owner))):left;
}
