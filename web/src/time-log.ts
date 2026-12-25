// Plain words for logged time. The estimate is named only once the log exceeds it;
// nothing changes the estimate itself.
export function loggedWords(ms:number):string{const m=Math.floor(ms/60000),h=Math.floor(m/60);return h?`${h} h${m%60?` ${m%60} min`:''}`:`${m} min`;}
export function loggedLine(ms:number,running:boolean,estimateMinutes:number|null):string{
 if(!ms&&!running)return 'Nothing logged yet.';
 if(!overEstimate(ms,estimateMinutes))return `Logged ${loggedWords(ms)}${running?' so far, timer running':''}.`;
 const over=`${loggedWords(ms-estimateMinutes!*60000)} over the ${loggedWords(estimateMinutes!*60000)} estimate`;
 return running?`Logged ${loggedWords(ms)} so far, ${over}. Timer running.`:`Logged ${loggedWords(ms)}, ${over}.`;
}
// Whole minutes, as loggedWords shows them, so the line never reads "0 min over".
export function overEstimate(ms:number,estimateMinutes:number|null):boolean{return estimateMinutes!==null&&Math.floor(ms/60000)>estimateMinutes;}
export function loggedTotalLine(ms:number,focused:number,running:boolean,estimateMinutes:number|null):string{
 if(!ms&&!running)return 'Nothing logged yet.';
 const away=Math.max(0,ms-focused),also=focused>=60000?` Plus ${loggedWords(focused)} focused.`:'';
 if(overEstimate(away,estimateMinutes))return `${loggedWords(away)} away${running?' so far':''}, ${loggedWords(away-estimateMinutes!*60000)} over the ${loggedWords(estimateMinutes!*60000)} estimate.${also}`;
 if(focused>=60000&&away<60000&&!running)return `Logged ${loggedWords(ms)}, all of it focused.`;
 return `Logged ${loggedWords(ms)}${running?' so far, counting after you leave':''}${focused>=60000?`, ${loggedWords(focused)} of it focused`:''}.`;
}
