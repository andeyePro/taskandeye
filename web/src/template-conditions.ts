export type Condition=
 |{kind:'if'|'not';answer:string}
 |{kind:'length';unit:'days'|'nights';op:'>'|'<';n:number}
 |{kind:'check'|'stowed'};

// Answers match whatever their case and spacing: "Family  Event" and "family event" are one answer.
export const answerKey=(value:string):string=>value.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();

export function parseCondition(tag:string):Condition|null{
 if(tag==='check'||tag==='stowed')return{kind:tag};
 const length=/^if:\s*(days|nights)\s*([<>])\s*(\d{1,4})$/.exec(tag);
 if(length)return{kind:'length',unit:length[1]as'days'|'nights',op:length[2]as'>'|'<',n:Number(length[3])};
 const answer=/^(if|not):(.+)$/.exec(tag),key=answer?answerKey(answer[2]):'';
 // A length condition written wrongly (if:days>) is not taken for an answer.
 return answer&&key&&!/^(days|nights)\s*[<>]/.test(key)?{kind:answer[1]as'if'|'not',answer:key}:null;
}
export function formatCondition(c:Condition):string{
 if(c.kind==='length')return `if:${c.unit}${c.op}${c.n}`;
 return 'answer' in c?`${c.kind}:${answerKey(c.answer)}`:c.kind;
}
export const isConditionTag=(tag:string):boolean=>parseCondition(tag)!==null;

// Quantity placeholders in a title: {days}, {nights}, {days+1}, {nights-1}, with an optional cap, {days+1 max 7}.
// Braces that do not match this exactly stay as typed, so a title may still hold other braces.
const PLACEHOLDER=/\{(days|nights)(?:\s*([+-])\s*(\d{1,4}))?(?:\s+max\s+(\d{1,4}))?\}/g;
export const hasQuantity=(title:string):boolean=>new RegExp(PLACEHOLDER.source).test(title);
// The title with each placeholder worked out, or null when one comes to nothing (0 or less): that task is left out.
export function renderQuantities(title:string,length:{days:number;nights:number}):string|null{
 let none=false;
 const out=title.replace(PLACEHOLDER,(_m,unit:'days'|'nights',sign?:string,offset?:string,max?:string)=>{
  let n=length[unit]+(offset?(sign==='-'?-1:1)*Number(offset):0);
  if(max!==undefined)n=Math.min(n,Number(max));
  if(n<=0)none=true;
  return String(n);
 });
 return none?null:out;
}
