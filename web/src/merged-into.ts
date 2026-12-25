import type{Task,Workspace}from'./model';
// What is left of a task merged into another (task-merge.ts), kept on the task it went into, so a link to it opens that one.
// at: when; key: what it said then, so work another device did on it meanwhile is told from what is here already; undone: the
// merge was undone. An optional field that declares no workspace feature, as the edit times are (edit-times.ts): a build from
// before it carries it along unread and goes on syncing.
export type MergedTask={id:string;title:string;at:number;key:string;undone?:true};
const text=(x:unknown):x is string=>typeof x==='string'&&!!x;
export function validateMerged(list:unknown):void{
 if(list===undefined)return;
 if(!Array.isArray(list)||!list.length||list.some(m=>!m||!text(m.id)||!text(m.title)||!text(m.key)||!Number.isSafeInteger(m.at)||m.at<0||m.undone!==undefined&&m.undone!==true)||new Set(list.map(m=>m.id)).size!==list.length)throw new Error('Invalid record of a merged task. Nothing has been replaced.');
}
// Two lists as one, the later record of each task, in the order of their ids, so alike on every device.
export function laterMerged(l:readonly MergedTask[]=[],r:readonly MergedTask[]=[]):MergedTask[]{
 const kept=new Map<string,MergedTask>();
 for(const m of[...l,...r]){const was=kept.get(m.id);if(!was||m.at>was.at||m.at===was.at&&JSON.stringify(m)>JSON.stringify(was))kept.set(m.id,m);}
 return[...kept.values()].sort((a,b)=>a.id<b.id?-1:1);
}
type Tasks={tasks:readonly Pick<Task,'id'|'mergedFrom'>[]};
// Every merge that stands, with the task each went into, the latest first.
export const merges=(w:Tasks):{into:string;record:MergedTask}[]=>w.tasks.flatMap(t=>(t.mergedFrom??[]).filter(m=>!m.undone).map(record=>({into:t.id,record}))).sort((a,b)=>b.record.at-a.record.at||(a.into<b.into?-1:1));
// The task `id` is now: itself while it is here, else the one it was merged into. An id that is neither comes back as it is.
export const mergedInto=(w:Pick<Workspace,'tasks'>,id:string):string=>w.tasks.some(t=>t.id===id)?id:merges(w).find(m=>m.record.id===id)?.into??id;
