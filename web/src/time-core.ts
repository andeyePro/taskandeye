import type { Entry } from './model';
export const MAX_TIME=253402300799999;
// WASM exposes i64 as signed BigInt: all-one error bits are -1n; valid
// exact totals are nonnegative and at most Number.MAX_SAFE_INTEGER.
export type TimeCore = {memory:WebAssembly.Memory;allocate(n:number):number;release(p:number,n:number):void;
  timer_end(startLow:number,startHigh:number,nowLow:number,nowHigh:number):bigint;
  elapsed_time(p:number,count:number,hasActive:number,startLow:number,startHigh:number,nowLow:number,nowHigh:number):bigint};
export function timeWords(n:number):[number,number]{if(!Number.isSafeInteger(n) || n<0 || n>MAX_TIME)throw new Error('Time is outside the supported epoch range.');return [n%0x100000000,Math.floor(n/0x100000000)];}
export function timeResult(value:bigint,max=Number.MAX_SAFE_INTEGER):number {if(typeof value!=='bigint' || value<0n || value>BigInt(max))throw new Error('Time total is outside the supported exact range. Export the entries for review.');return Number(value);}
export function stopTime(core:TimeCore,start:number,now:number):number {const [a,b]=timeWords(start),[c,d]=timeWords(now);return timeResult(core.timer_end(a,b,c,d),MAX_TIME);}
export function withIntervals<T>(core:TimeCore,entries:Entry[],run:(p:number,count:number)=>T):T {
  const count=entries.length,totalWords=count*4;
  if(!Number.isSafeInteger(totalWords) || totalWords>6_000_000)throw new Error('The device could not allocate time calculation memory.');
  const p=count?core.allocate(totalWords):0;if(count && !p)throw new Error('The device could not allocate time calculation memory.');
  try{
    if(count){const rows=new Uint32Array(core.memory.buffer,p,totalWords);entries.forEach((e,i)=>{const [slo,shi]=timeWords(e.start),[elo,ehi]=timeWords(e.end);rows.set([slo,shi,elo,ehi],i*4);});}
    return run(p,count);
  }finally{if(count)core.release(p,totalWords);}
}
export function elapsedTime(core:TimeCore,entries:Entry[],activeStart:number|null,now:number):number {
  const [lo,hi]=timeWords(now),[activeLo,activeHi]=timeWords(activeStart??0);
  return withIntervals(core,entries,(p,count)=>timeResult(core.elapsed_time(p,count,+(activeStart!==null),activeLo,activeHi,lo,hi)));
}
