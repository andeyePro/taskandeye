import{declareFeatures,timestamp,type Workspace}from'./model';
export type Brief={id:string;text:string;at:number;until?:number;questions?:true};
export const BRIEF_MAX=4000;
export const QUESTIONS_BRIEF='Post every question you will need answered for the coming hours now, each as a question on its own task, with your default and what you cannot do until it is answered. Then carry on with what you can do without me.';
export function validateBriefs(w:Pick<Workspace,'briefs'>):void{
 const list:unknown=w.briefs,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid briefs. Nothing has been replaced.');
 for(const r of list){
  const ok=r&&typeof r==='object'&&Object.keys(r).every(k=>['id','text','at','until','questions'].includes(k))&&typeof r.id==='string'&&r.id&&!seen.has(r.id)&&typeof r.text==='string'&&r.text.trim()&&[...r.text].length<=BRIEF_MAX&&timestamp(r.at)&&(r.until===undefined||timestamp(r.until))&&(r.questions===undefined||r.questions===true);
  if(!ok)throw new Error('Invalid brief. Nothing has been replaced.');
  seen.add(r.id);
 }
}
// The latest brief; stands: the latest of the others, which is what the agents are following while a request for questions is the latest.
export const latestBrief=(w:Pick<Workspace,'briefs'>):Brief|undefined=>(w.briefs??[]).reduce<Brief|undefined>((a,b)=>!a||b.at>a.at||b.at===a.at&&b.id>a.id?b:a,undefined);
export const standingBrief=(w:Pick<Workspace,'briefs'>):Brief|undefined=>latestBrief({briefs:(w.briefs??[]).filter(b=>!b.questions)});
// Adds a brief, stamped later than every brief there is so that the latest is the one just written. False for no words.
export function addBrief(w:Workspace,text:string,now:number,until?:number,questions=false):Brief|null{
 const words=text.trim();
 if(!words||[...words].length>BRIEF_MAX||until!==undefined&&!timestamp(until))return null;
 const last=latestBrief(w),at=last?Math.max(now,last.at+1):now,brief:Brief={id:`brief-${at.toString(36)}-${Math.random().toString(36).slice(2,8)}`,text:words,at,...until!==undefined?{until}:{},...questions?{questions:true as const}:{}};
 w.briefs=[...w.briefs??[],brief];
 declareFeatures(w);return brief;
}
// The brief as an agent reads it (the snapshot's `brief` and `standing_brief`): times as ISO text, none for no end.
export const briefView=(b:Brief)=>({id:b.id,text:b.text,until:b.until===undefined?null:new Date(b.until).toISOString(),at:new Date(b.at).toISOString(),...b.questions?{questions:true as const}:{}});
