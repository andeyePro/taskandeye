import{declareFeatures,timestamp,type Workspace}from'./model';
import{DEVICES}from'./platform';
export type DeviceName={id:string;at:number;name:string};
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Characters that hide or reorder text: the soft hyphen, the combining grapheme joiner, the Arabic letter and Mongolian vowel
// marks, the zero-width space, direction marks, overrides and isolates, the word joiner and invisible operators, the blank
// Braille pattern, the Hangul fillers, the byte order mark. The zero-width joiner and non-joiner, and tags, which emoji are
// built with, are allowed.
export const hiddenCharacters=(x:string):boolean=>/[\u00ad\u034f\u061c\u115f\u1160\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u2800\u3164\ufeff\uffa0]/u.test(x);
// Names compared for "Another device has that name": without the joiners, variation selectors and tags that only shape how
// a name is drawn, and ignoring case.
export const nameKey=(x:string):string=>x.replace(/[\u200c\u200d\ufe0e\ufe0f\u{e0000}-\u{e007f}]/gu,'').toLowerCase();
// 1 to 24 characters with something visible, no space at either end, no control or hidden character.
export const validDeviceName=(x:unknown):x is string=>typeof x==='string'&&x.trim()===x&&[...x].length<=24&&!/\p{Cc}/u.test(x)&&!hiddenCharacters(x)&&/[^\p{Z}\p{C}\p{M}]/u.test(x);
export const renameProblem=(name:string,taken:ReadonlySet<string>):string|null=>hiddenCharacters(name)?'That name has hidden characters.':!validDeviceName(name)?'Type a name':taken.has(nameKey(name))?'Another device has that name':null;
export function validateDeviceNames(w:Pick<Workspace,'deviceNames'>):void{
 const list:unknown=w.deviceNames,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid device names. Nothing has been replaced.');
 for(const d of list){
  if(!d||typeof d!=='object'||Object.keys(d).length!==3||typeof d.id!=='string'||!ID.test(d.id)||seen.has(d.id)||!timestamp(d.at)||!validDeviceName(d.name))throw new Error('Invalid device name. Nothing has been replaced.');
  seen.add(d.id);
 }
}
export function setDeviceName(w:Workspace,id:string,name:string,now:number):boolean{
 const before=w.deviceNames?.find(d=>d.id===id);if(before?.name===name)return false;
 w.deviceNames=[...(w.deviceNames??[]).filter(d=>d.id!==id),{id,at:Math.max(now,(before?.at??-1)+1),name}];declareFeatures(w);return true;
}
// The names of devices no longer on the account, as a device that has just read the account's directory sees it. Merge and
// validation never drop one: they may run where the directory is not known.
export function dropGoneDevices(w:Workspace,live:ReadonlySet<string>):boolean{const kept=(w.deviceNames??[]).filter(d=>live.has(d.id));if(kept.length===(w.deviceNames??[]).length)return false;w.deviceNames=kept;return true;}
export type UnlinkedDevice={id:string;at:number;name:string;to?:string;removed?:true};
// A `to` never names a record of the list, so a tie follows at most one link.
export function validateUnlinkedDevices(w:Pick<Workspace,'unlinkedDevices'>):void{
 const list:unknown=w.unlinkedDevices,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid devices not linked yet. Nothing has been replaced.');
 const ids=new Set(list.map(d=>d?.id));
 for(const d of list){
  const keys=d&&typeof d==='object'?Object.keys(d).sort().join():'',state=keys==='at,id,name'||keys==='at,id,name,to'&&typeof d.to==='string'&&ID.test(d.to)&&!ids.has(d.to)||keys==='at,id,name,removed'&&d.removed===true;
  if(!state||typeof d.id!=='string'||!ID.test(d.id)||seen.has(d.id)||!timestamp(d.at)||!validDeviceName(d.name))throw new Error('Invalid device not linked yet. Nothing has been replaced.');
  seen.add(d.id);
 }
}
// The ones still waiting for a device.
export const unlinkedDevices=(w:Pick<Workspace,'unlinkedDevices'>):UnlinkedDevice[]=>(w.unlinkedDevices??[]).filter(d=>d.to===undefined&&!d.removed);
// The id a tie to `id` names now: an unlinked device linked since is the device it was linked to.
export const tieTarget=(w:Pick<Workspace,'unlinkedDevices'>,id:string):string=>w.unlinkedDevices?.find(d=>d.id===id)?.to??id;
// A change to one record, timed after the one it replaces so it wins here.
function replace(w:Workspace,before:UnlinkedDevice,next:Omit<UnlinkedDevice,'at'>,now:number):void{
 w.unlinkedDevices=[...w.unlinkedDevices!.filter(d=>d.id!==before.id),{...next,at:Math.max(now,before.at+1)}];
}
export function addUnlinkedDevice(w:Workspace,id:string,name:string,now:number):void{
 w.unlinkedDevices=[...(w.unlinkedDevices??[]),{id,at:now,name}];declareFeatures(w);
}
export function renameUnlinkedDevice(w:Workspace,id:string,name:string,now:number):boolean{
 const d=unlinkedDevices(w).find(x=>x.id===id);if(!d||d.name===name)return false;replace(w,d,{id,name},now);return true;
}
export function removeUnlinkedDevice(w:Workspace,id:string,now:number):boolean{
 const d=unlinkedDevices(w).find(x=>x.id===id);if(!d)return false;replace(w,d,{id,name:d.name,removed:true},now);return true;
}
export function linkUnlinkedDevice(w:Workspace,id:string,here:string,now:number):boolean{
 const d=unlinkedDevices(w).find(x=>x.id===id);if(!d)return false;
 replace(w,d,{id,name:d.name,to:here},now);setDeviceName(w,here,d.name,now);
 return true;
}
// What Remove asks of one, in the Devices list and the Device popover alike.
export function unlinkedQuestion(w:Pick<Workspace,'tasks'|'unlinkedDevices'>,id:string):string{
 const name=unlinkedDevices(w).find(d=>d.id===id)!.name,tied=w.tasks.filter(t=>t.tags?.includes('on:device:'+id)).length;
 return `Remove ${name}? ${tied===0?'No task is tied to it.':tied===1?'1 task is tied to it and can then be done on any device.':`${tied} tasks are tied to it and can then be done on any device.`}`;
}
// What linking asks first, always: it cannot be undone.
export const linkQuestion=(current:string,name:string):string=>`Call this device ${name}? It is called ${current} now, and the tasks tied to ${name} become this device's.`;
export type DeviceKind={kind:string;at:number;hidden:boolean};
export function validateDeviceKinds(w:Pick<Workspace,'deviceKinds'>):void{
 const list:unknown=w.deviceKinds,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid device kinds. Nothing has been replaced.');
 for(const d of list){
  if(!d||typeof d!=='object'||Object.keys(d).sort().join()!=='at,hidden,kind'||typeof d.kind!=='string'||!Object.hasOwn(DEVICES,d.kind)||seen.has(d.kind)||!timestamp(d.at)||typeof d.hidden!=='boolean')throw new Error('Invalid device kind. Nothing has been replaced.');
  seen.add(d.kind);
 }
}
export const hiddenKinds=(w:Pick<Workspace,'deviceKinds'>):Set<string>=>new Set((w.deviceKinds??[]).filter(d=>d.hidden).map(d=>d.kind));
// Showing a kind never hidden writes nothing, so only a deliberate Hide declares the feature.
export function setKindHidden(w:Workspace,kind:string,hidden:boolean,now:number):boolean{
 const before=w.deviceKinds?.find(d=>d.kind===kind);if((before?.hidden??false)===hidden)return false;
 w.deviceKinds=[...(w.deviceKinds??[]).filter(d=>d.kind!==kind),{kind,at:Math.max(now,(before?.at??-1)+1),hidden}];declareFeatures(w);return true;
}
