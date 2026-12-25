type ModelSaid={model:string;since:number;top:string};
export type ModelRead=ModelSaid&{allowed:boolean};
export type ModelShown={text:string;name:string;behind:boolean;late:boolean;allowed:boolean;since:number};
export const MODEL_LATE_MS=15*60_000;
type Parsed={family:string;version:number[]};
function parseModel(model:string):Parsed|null{
 const parts=model.toLowerCase().replace(/\[[^\]]*\]/g,'').split(/[^a-z0-9]+/).filter(p=>p&&p!=='claude'&&!/^\d{6,}$/.test(p));
 const version=parts.filter(p=>/^\d+$/.test(p)).map(Number),family=parts.filter(p=>!/^\d+$/.test(p)).join(' ');
 return version.length&&family?{family,version}:null;
}
const TIERS=['haiku','sonnet','opus'];
export function better(a:string,b:string):boolean{
 const x=parseModel(a),y=parseModel(b);if(!x||!y)return false;
 if(x.family!==y.family)return TIERS.includes(x.family)&&TIERS.includes(y.family)&&TIERS.indexOf(x.family)>TIERS.indexOf(y.family);
 for(let i=0;i<Math.max(x.version.length,y.version.length);i++)if((x.version[i]??0)!==(y.version[i]??0))return (x.version[i]??0)>(y.version[i]??0);
 return false;
}
const tiered=(m:string)=>TIERS.includes(parseModel(m)?.family??'');
// The best of what a connection was on and is on now. A model outside the tiers never puts out one inside them.
export const topOf=(top:string,model:string):string=>better(top,model)||tiered(top)&&!tiered(model)?top:model;
const word=(w:string)=>w==='gpt'?'GPT':w.charAt(0).toUpperCase()+w.slice(1);
export function modelName(model:string):string{const p=parseModel(model);return p?`${p.family.split(' ').map(word).join(' ')} ${p.version.join('.')}`:model;}
const clock=(at:number,now:number)=>{const time=new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'}).format(at);return new Date(at).toDateString()===new Date(now).toDateString()?time:`${new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short'}).format(at)} ${time}`;};
export function modelShown(all:ReadonlyMap<string,ModelRead>,gid:string,now:number):ModelShown|undefined{
 const own=all.get(gid);if(!own)return undefined;
 let best=own.model;
 for(const m of all.values())for(const x of [m.model,m.top])if(better(x,best))best=x;
 const name=modelName(own.model),behind=best!==own.model&&!own.allowed,same=parseModel(best)?.family===parseModel(own.model)?.family;
 return{name,allowed:own.allowed,since:own.since,behind,late:behind&&now-own.since>=MODEL_LATE_MS,
  text:behind?`${name}, not ${same?parseModel(best)!.version.join('.'):modelName(best)}, since ${clock(own.since,now)}`:name};
}
const said=(x:unknown):x is ModelSaid=>{const m=x as ModelSaid|null;return typeof m?.model==='string'&&typeof m.top==='string'&&Number.isSafeInteger(m.since);};
export const readSaid=(x:unknown):ModelSaid|null=>said(x)?{model:x.model,since:x.since,top:x.top}:null;
