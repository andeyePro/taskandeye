import{agentOf,taskAssignee}from'./agent-exchange';
import{openHandovers}from'./handovers';
import type{Task,Workspace}from'./model';
type Post=Parameters<typeof openHandovers>[1][number];
// Where the agent has not answered the assignment yet, all that was given in that press goes again with it, so one event covers both.
export function tellNotes(w:Workspace,id:string,posts:readonly Post[],at:number):boolean{
 const t=w.tasks.find(t=>t.id===id),to=agentOf(t&&taskAssignee(t));if(!t||!to)return false;
 const with_=new Set(openHandovers(w.tasks,posts).find(h=>h.tasks.includes(id))?.tasks??[id]);
 for(const x of w.tasks)if(with_.has(x.id))x.handed={to,at,...(x===t||x.handed?.notes?{notes:true as const}:{}),...(x.handed?.with&&with_.has(x.handed.with)?{with:x.handed.with}:{})};
 return true;
}
export const notesTold=(t:Task):boolean=>!!t.handed&&t.handed.to===agentOf(taskAssignee(t))&&(t.edited?.context??0)<=t.handed.at;

const wordsOf=(text:string):string[]=>text.normalize('NFC').replace(/’/g,"'").toLowerCase().match(/[\p{L}\p{N}]+(?:['.:/_-][\p{L}\p{N}]+)*/gu)??[];
const figure=(word:string):boolean=>/\p{N}/u.test(word),negates=(word:string):boolean=>/^(?:no|not|never|without|\p{L}+n't)$/u.test(word);
// The same word spelt otherwise: one letter out, two in a word of eight or more, or two swapped. Short words and figures are never that.
function respelt(a:string,b:string):boolean{
 if(Math.min(a.length,b.length)<4||figure(a)||figure(b))return false;
 const most=Math.min(a.length,b.length)>=8?2:1;if(Math.abs(a.length-b.length)>most)return false;
 if(a.length===b.length){const off=[...a].flatMap((c,i)=>c===b[i]?[]:[i]);if(off.length===2&&off[1]===off[0]+1&&a[off[0]]===b[off[1]]&&a[off[1]]===b[off[0]])return true;}
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+Number(a[i-1]!==b[j-1]));row=next;}
 return row[b.length]<=most;
}
export function significantChange(before:string,after:string):boolean{
 if(before===after)return false;
 const count=new Map<string,number>();for(const x of wordsOf(after))count.set(x,(count.get(x)??0)+1);for(const x of wordsOf(before))count.set(x,(count.get(x)??0)-1);
 const put=[...count].flatMap(([x,n])=>n>0?Array<string>(n).fill(x):[]),taken=[...count].flatMap(([x,n])=>n<0?Array<string>(-n).fill(x):[]);
 if([...put,...taken].some(x=>figure(x)||negates(x))||Math.abs(put.length-taken.length)>1)return true;
 // Past this many it is no matter of spelling.
 if(put.length>50)return true;
 for(const x of [...taken]){const i=put.findIndex(y=>respelt(x,y));if(i>=0){put.splice(i,1);taken.splice(taken.indexOf(x),1);}}
 return put.length+taken.length>1;
}
