import{deviceNames}from'../platform';
import{linkTimeDevice}from'../time-once';
import{declareFeatures,type Workspace}from'../model';
import{browserDeviceId,commit}from'./state';
const TIME_AND_I_FRESH_MS=600_000;
const CHOSEN='taskandeye-timeandi-v1',SEEN='taskandeye-timeandi-seen-v1';
// The Time&I connections of the account signed in here, oldest first; undefined while that is not known.
export type TimeConnection={gid:string;created:string};
let connections:()=>readonly TimeConnection[]|undefined=()=>undefined;
export const setTimeConnections=(read:typeof connections):void=>{connections=read;};
export const timeConnections=():readonly TimeConnection[]|undefined=>connections();

export function timeAndIChosen():string|null{try{return localStorage.getItem(CHOSEN);}catch{return null;}}
// When each connection last checked in, by this device's clock, shared between its tabs.
function seen():Record<string,number>{try{const v=JSON.parse(localStorage.getItem(SEEN)??'{}');return v&&typeof v==='object'?v:{};}catch{return {};}}
export const timeAndISeen=(gid:string):number|null=>{const at=seen()[gid];return typeof at==='number'?at:null;};
export function timeAndIKeeps(now=Date.now()):boolean{
 if(!globalThis.TASKANDEYE_HOSTED)return false;
 const gid=timeAndIChosen(),at=gid===null?null:timeAndISeen(gid),list=at===null?undefined:connections();
 if(list&&!list.some(c=>c.gid===gid))return false;
 return at!==null&&Math.abs(now-at)<TIME_AND_I_FRESH_MS;
}
const listeners=new Set<()=>void>();
export function onTimeAndI(run:()=>void):()=>void{listeners.add(run);return()=>listeners.delete(run);}
let lapse:ReturnType<typeof setTimeout>|undefined;
function changed():void{
 clearTimeout(lapse);lapse=undefined;
 const gid=timeAndIChosen(),at=gid===null?null:timeAndISeen(gid);
 if(timeAndIKeeps())lapse=setTimeout(changed,at!+TIME_AND_I_FRESH_MS-Date.now()+50);
 for(const run of listeners)run();
}
export function heardTimeAndI(list:unknown):void{
 if(!Array.isArray(list))return;
 const now=Date.now(),known=seen(),fresh=list.filter((r):r is{gid:string;age:number}=>!!r&&typeof r.gid==='string'&&Number.isSafeInteger(r.age)&&r.age>=0);
 if(!fresh.length)return;
 for(const r of fresh)known[r.gid]=now-r.age;
 // Connections not heard from for a day are forgotten.
 try{localStorage.setItem(SEEN,JSON.stringify(Object.fromEntries(Object.entries(known).filter(([,at])=>now-at<86_400_000))));}catch{/* Then this device counts by itself, and P4 settles any overlap (time-once.ts). */}
 changed();
}
// On, with the connection on this Mac, or off. On also tells the workspace that this browser is on that Mac, which stays true
// after switching off, so time both kept is counted once.
export async function chooseTimeAndI(gid:string|null):Promise<void>{
 try{if(gid===null)localStorage.removeItem(CHOSEN);else localStorage.setItem(CHOSEN,gid);}catch{/* Not kept: the switch goes back. */}
 changed();
 if(gid!==null)await commit(c=>{if(!linkTimeDevice(c.workspace,browserDeviceId,gid,Date.now()))return null;declareFeatures(c.workspace);return{...c,dirty:true};},true);
}
// A phone, tablet or PC says once that it is no Mac, beside the first time it gathers: its time is never the Mac's.
export function noteWhichDevice(w:Workspace):void{const names=deviceNames();if(names&&!names.includes('mac'))linkTimeDevice(w,browserDeviceId,null,Date.now());}
// The timer started by hand says so too, as it may be the first thing done on a phone, and Time&I on the Mac hears of it only then.
export function notePressed(w:Workspace):void{if(globalThis.TASKANDEYE_HOSTED&&w.timer?.run?.ownerDeviceId===browserDeviceId){noteWhichDevice(w);declareFeatures(w);}}
// Once, with the focused-time clock.
export function startTimeAndI():void{addEventListener('storage',event=>{if(event.key===CHOSEN||event.key===SEEN)changed();});changed();}
