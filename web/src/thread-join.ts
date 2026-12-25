import {timestamp,type Workspace} from './model';
export type JoinedThreads=Record<string,{on:boolean;at:number}>;
const record=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x);
const ends=(pair:string)=>pair.split('\n') as [string,string];
export const validJoins=(x:unknown):boolean=>record(x)&&Object.entries(x).every(([pair,j])=>{const [a,b,...more]=ends(pair);return !!a&&!!b&&a<b&&!more.length&&record(j)&&Object.keys(j).length===2&&typeof j.on==='boolean'&&timestamp(j.at);});
// Each conversation's thread, by its first message's id: one name for all that are joined, straight or through others.
export function threadOf(joins:JoinedThreads|undefined):(root:string)=>string{
 const above=new Map<string,string>(),top=(id:string):string=>{let at=id;while(above.has(at))at=above.get(at)!;return at;};
 for(const [pair,{on}] of Object.entries(joins??{}))if(on){const [a,b]=ends(pair).map(top).sort() as [string,string];if(a!==b)above.set(b,a);}
 return top;
}
export function laterJoins(l:unknown,r:unknown):JoinedThreads{
 const out:JoinedThreads={...l as JoinedThreads|undefined};
 for(const [pair,j] of Object.entries((r??{}) as JoinedThreads)){const was=out[pair];if(!was||j.at>was.at||j.at===was.at&&j.on)out[pair]=j;}
 return out;
}
const taskOf=(w:Workspace,taskId:string)=>{const t=w.tasks.find(t=>t.id===taskId);if(!t)throw new Error('This task is no longer here. Nothing was changed.');return t;};
export function setJoins(w:Workspace,taskId:string,pairs:readonly string[],on:boolean,at:number):void{
 const t=taskOf(w,taskId),joins={...t.joinedThreads};
 for(const pair of pairs)joins[pair]={on,at:Math.max(at,(joins[pair]?.at??-1)+1)};
 if(pairs.length)t.joinedThreads=joins;
}
// Joins the threads these conversations are in; returns the pairs joined, none where they are one thread already.
export function joinThreads(w:Workspace,taskId:string,roots:readonly string[],at:number):string[]{
 const [first,...rest]=[...new Set(roots.map(threadOf(taskOf(w,taskId).joinedThreads)))].sort(),pairs=rest.map(id=>`${first}\n${id}`);
 setJoins(w,taskId,pairs,true,at);return pairs;
}
// Puts every conversation of this one's thread back on its own; returns the pairs parted.
export function splitThread(w:Workspace,taskId:string,root:string,at:number):string[]{
 const joins=taskOf(w,taskId).joinedThreads??{},thread=threadOf(joins),pairs=Object.keys(joins).filter(pair=>joins[pair]!.on&&thread(ends(pair)[0])===thread(root));
 setJoins(w,taskId,pairs,false,at);return pairs;
}
