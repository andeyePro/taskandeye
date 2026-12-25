export type Kind='sync'|'save'|'draw'|'copy';
type Minute={at:number;ms:number;bytes:number;posts:number}&Record<Kind,number>;
const KEY='taskandeye-busy-v1',MINUTE=60_000,HOUR=60;
let minutes:Minute[]|null=null;
const store=():Storage|undefined=>{try{return globalThis.localStorage;}catch{return undefined;}};
function read():Minute[]{
 if(minutes)return minutes;
 try{const kept=JSON.parse(store()?.getItem(KEY)??'[]');minutes=Array.isArray(kept)?kept.filter(m=>Number.isFinite(m?.at)):[];}catch{minutes=[];}
 return minutes!;
}
function minute(now=Date.now()):Minute{
 const list=read(),at=Math.floor(now/MINUTE),last=list.at(-1);
 if(last?.at===at)return last;
 const next:Minute={at,ms:0,bytes:0,posts:0,sync:0,save:0,draw:0,copy:0};
 minutes=[...list.filter(m=>m.at>at-HOUR&&m.at<at),next];
 if(last)keepBusy();
 return next;
}
export function keepBusy():void{if(minutes?.length)try{store()?.setItem(KEY,JSON.stringify(minutes));}catch{/* Kept for this page. */}}
export const count=(kind:Kind):void=>{minute()[kind]++;};
export const posts=(n:number):void=>{if(n)minute().posts+=n;};
export const sent=(bytes:number):void=>{minute().bytes+=bytes;};
export const spent=(ms:number):void=>{minute().ms+=ms;};
export function timed<T>(work:()=>T):T{const start=performance.now();try{return work();}finally{spent(performance.now()-start);}}
const n=(value:number,one:string,many=one+'s')=>`${value} ${value===1?one:many}`;
export function busyText(now=Date.now()):string{
 const since=Math.floor(now/MINUTE)-HOUR,all=read().filter(m=>m.at>since),sum=(k:keyof Minute)=>all.reduce((t,m)=>t+(m[k]||0),0);
 const mb=sum('bytes')/1e6,some=(value:number,one:string,many?:string)=>value?[n(value,one,many)]:[];
 return `Last hour: ${[n(Math.round(sum('ms')/1000),'second')+' of work',...some(sum('posts'),'agent post'),...some(sum('sync'),'sync'),...some(sum('save'),'save'),...some(sum('draw'),'redraw'),...some(sum('copy'),'copy sent for agents','copies sent for agents'),...mb>=.05?[`${mb<10?mb.toFixed(1):Math.round(mb)} MB sent`]:[]].join(', ')}`;
}
