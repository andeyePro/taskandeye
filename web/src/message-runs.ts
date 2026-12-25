export type Side='own'|'other'|'system';
export type Placed={side:Side;sender:string;to?:string|undefined;at:number};
export const RUN_GAP=5*60_000;
const day=(at:number)=>new Date(at).toDateString();
export function runStarts(items:readonly Placed[]):boolean[]{
 return items.map((m,i)=>{const p=items[i-1];return m.side!=='system'&&!(p&&p.side===m.side&&p.sender===m.sender&&p.to===m.to&&Math.abs(m.at-p.at)<=RUN_GAP&&day(m.at)===day(p.at));});
}
export const dayStarts=(items:readonly Placed[]):boolean[]=>items.map((m,i)=>i===0||day(m.at)!==day(items[i-1]!.at));
// Today, Yesterday, or the weekday and date in the person's locale, with the year only when it is not this year.
export function dayLabel(at:number,now=Date.now()):string{
 const d=new Date(at),today=new Date(now);
 if(day(at)===day(now))return 'Today';
 if(day(at)===new Date(today.getFullYear(),today.getMonth(),today.getDate()-1).toDateString())return 'Yesterday';
 return d.toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short',...(d.getFullYear()===today.getFullYear()?{}:{year:'numeric'})});
}
// Names show only where more than one other sender is in view; otherwise the side and picture say who it is.
export const namesShown=(items:readonly Placed[]):boolean=>new Set(items.filter(m=>m.side==='other').map(m=>m.sender)).size>1;
export type Mark='delivered'|'read'|'noreply'|'working'|'seen'|'failed'|'pending'|'';
export const sendFailed=(failing:boolean,sending:boolean,held:boolean):boolean=>failing&&(!sending||held);
export const deliveryMark=(synced:boolean,failed:boolean,taken:boolean,working=false,seen=false):Mark=>synced?working?'working':taken?'read':seen?'seen':'delivered':failed?'failed':'pending';
export const taken=(at:number,agent:string|null|undefined,evidence:readonly{agent:string|null|undefined;at:number}[]):boolean=>agent!=null&&evidence.some(e=>e.agent===agent&&e.at>at);
export const underWay=(text:string):boolean=>text.length<=400&&!text.includes('?')&&/^[\s*_#>-]*(?:(?:ok(?:ay)?|yes|sure|understood|got it|noted|thanks)[\s,.:;!–—-]+)*(?:(?:i|we)(?:[’']?m|[’']?re| am| are|[’']?ll| will)?\s+)?(?:now\s+|still\s+|already\s+|currently\s+)?(?:on it\b|on this\b|working on\b|being (?:built|made|fixed|worked on)\b|building\b|fixing\b|started\b|starting\b|looking (?:into|at)\b|in progress\b|under way\b|underway\b)/i.test(text);
export const askPosted=(text:string):boolean=>/^Question: [^]*\nDefault: /.test(text);
export const statusPost=(author:string,text:string):boolean=>[`Closed by ${author}: `,`Released by ${author}: `,`Done by ${author}, waiting for the owner to confirm: `].some(p=>text.startsWith(p));
export function firstWords(text:string,most=100):string{
 const line=(text.split('\n').find(l=>/[\p{L}\p{N}]/u.test(l))??'').replace(/`/g,'').replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/^[\s>#-]+/,'').replace(/[*_]+/g,'').replace(/\s+/g,' ').trim(),chars=[...line];
 return chars.length>most?chars.slice(0,most-1).join('').trimEnd()+'…':line;
}
