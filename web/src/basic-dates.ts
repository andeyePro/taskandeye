import{linkKernel}from'./native-links';
import{validate,workspaceFeatures,type Workspace,type Task}from'./model';
import{digest}from'./personal-schema';
import{occurrenceDue}from'./repeats';
export const BASIC_DATE_KEYS=['hardDeadline','softTarget','nextReviewAt']as const;
export type BasicDates=Pick<Task,typeof BASIC_DATE_KEYS[number]>;
export type DatePreview={version:1;workspaceId:string;taskId:string;expected:string;proposal:BasicDates;hash:string};
export function basicDates(t:BasicDates):BasicDates{return Object.fromEntries(BASIC_DATE_KEYS.filter(k=>Object.hasOwn(t,k)).map(k=>[k,t[k]]));}
// A repeat occurrence's due date is the end of the occurrence (see occurrenceDue).
export function resolveTaskDates(t:BasicDates&{due?:number|null;repeat?:Task['repeat']}):{kind:'none'|'hardDeadline'|'due'|'softTarget';value:number|null}{
 const core=linkKernel(),rows:number[]=[],due=occurrenceDue(t);let present=0;
 for(const[k,i]of[['hardDeadline',0],['due',1],['softTarget',2],['nextReviewAt',3]]as const){const value=k==='due'?due:t[k],has=k==='due'?value!==undefined&&value!==null:Object.hasOwn(t,k);if(has&&(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>253402300799999))throw new Error('Basic dates/'+k+': use an exact supported UTC timestamp. Saved work is unchanged.');if(has)present|=1<<i;const n=has?value as number:0;rows.push(n%0x100000000,Math.floor(n/0x100000000));}
 const p=core.allocate(10);if(!p)throw new Error('Date memory unavailable.');try{new Uint32Array(core.memory.buffer,p,10).set(rows);const kind=core.resolve_basic_dates(p,present,p+32)>>>0;if(kind>3)throw new Error('Basic dates are outside supported bounds. Saved work is unchanged.');const out=new Uint32Array(core.memory.buffer,p+32,2);return{kind:(['none','hardDeadline','due','softTarget']as const)[kind],value:kind?out[0]+out[1]*0x100000000:null};}finally{core.release(p,10);}
}
export function validateBasicDates(input:unknown):BasicDates{
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!BASIC_DATE_KEYS.includes(k as typeof BASIC_DATE_KEYS[number])))throw new Error('Unsupported basic date field.');const dates=input as BasicDates;resolveTaskDates(dates);return structuredClone(dates);
}
export function parseUTCDate(input:string):number|undefined{if(input==='')return undefined;const n=Date.parse(input);if(!Number.isSafeInteger(n)||n<0||n>253402300799999||new Date(n).toISOString()!==input)throw new Error('Use exact UTC: YYYY-MM-DDTHH:mm:ss.sssZ, or clear the field. Saved dates are unchanged.');return n;}
const fingerprint=(p:Omit<DatePreview,'hash'>|DatePreview)=>digest([p.version,p.workspaceId,p.taskId,p.expected,p.proposal]);
export function previewBasicDates(input:Workspace,taskId:string,proposal:BasicDates):DatePreview{const w=validate(input);if(!w.tasks.some(t=>t.id===taskId))throw new Error('Date task is missing.');const p={version:1 as const,workspaceId:w.id,taskId,expected:digest(w),proposal:validateBasicDates(proposal)};return{...p,hash:fingerprint(p)};}
export function applyBasicDates(input:Workspace,p:DatePreview):Workspace|null{const w=validate(input);if(p.version!==1||p.workspaceId!==w.id||p.hash!==fingerprint(p)||p.expected!==digest(w))throw new Error('Date review is stale or changed. Preview again.');const proposal=validateBasicDates(p.proposal),t=w.tasks.find(t=>t.id===p.taskId);if(!t)throw new Error('Date task is missing.');if(digest(basicDates(t))===digest(proposal))return null;for(const k of BASIC_DATE_KEYS)delete t[k];Object.assign(t,proposal);const features=workspaceFeatures(w);if(features.length){w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...features])].sort();}return validate(w);}
