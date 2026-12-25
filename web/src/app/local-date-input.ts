import{zoneName}from'../repeats';
import{dateFormat}from'../share-work';
// Local date-time pickers for stored UTC instants. A stored value keeps its exact
// seconds and milliseconds in the picker, so an untouched field saves unchanged.
export function localInputValue(ms:number):string{
 const text=new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,23);
 return text.endsWith(':00.000')?text.slice(0,16):text.endsWith('.000')?text.slice(0,19):text;
}
export function parseLocalInput(value:string):number|undefined{
 if(value==='')return undefined;
 const n=/^\d{4,6}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?$/.test(value)?new Date(value).getTime():NaN;
 if(!Number.isSafeInteger(n)||n<0||n>253402300799999)throw new Error('Choose a date and time between 1970 and 9999, or clear the field. Saved dates are unchanged.');
 return n;
}
export function localDisplay(ms:number):string{
 const format=dateFormat(undefined,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZoneName:'short'}),zone=zoneName(ms,format.resolvedOptions().timeZone);
 return format.formatToParts(ms).map(part=>part.type==='timeZoneName'?zone:part.value).join('');
}
