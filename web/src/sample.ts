import{type Task,type Workspace,workspace}from'./model';
import type{Local,Recovery}from'./storage';

// The first-run sample as the person reads it: each task's title, action and context, and its parent's title. State,
// priority, dates, time, ids and every other field are left out, so looking around, timing or ticking off never counts.
const key=(w:Workspace,t:Task)=>JSON.stringify([t.title,t.action,t.context,w.tasks.find(p=>p.id===t.parent)?.title??null]);
const REWORDED:Record<string,string>={
 'Tick this off, then press ›':'Press the circle beside the title above. That marks the task done.\n\nThen press ›, the purple button at the top. It opens the next thing to do.',
 'Add a task of your own':'Press + at the top, type something you need to do, then press Return.\n\nCome back here from the list and tick this off. On a phone, ‹ at the top shows the list.',
 'Break your task into steps':'Open your task from the list. Press the + under its title, type the first small step, then press Return.\n\nA small step is easier to start than a whole job, and › offers you steps, never the whole job.',
 'Give your task a deadline':'Open your task and press the calendar icon. Choose Deadline, then Tomorrow.\n\n› brings a task forward as its deadline gets closer.',
};
let seeded:Set<string>[]|undefined;
const samples=()=>seeded??=(()=>{const steps=workspace('steps'),before={...steps,tasks:steps.tasks.map(t=>({...t,context:REWORDED[t.title]??t.context}))};return[steps,before,workspace('demo')].map(s=>new Set(s.tasks.map(t=>key(s,t))));})();

function untouched(w:Workspace):Set<string>{
 const wrote=new Set([...(w.messages??[]).filter(m=>m.author==='local').map(m=>m.taskId),...(w.drafts??[]).filter(d=>d.text.trim()).map(d=>d.taskId)]);
 return new Set(w.tasks.filter(t=>samples().some(s=>s.has(key(w,t)))&&!wrote.has(t.id)).map(t=>t.id));
}
const neverSynced=(l:Pick<Local,'syncBound'|'syncScope'>)=>!l.syncBound&&!l.syncScope;

// Exactly the sample's tasks, each once and untouched: nothing of the person's own.
export const onlySample=(w:Workspace):boolean=>samples().some(s=>w.tasks.length===s.size&&w.tasks.every(t=>s.has(key(w,t))))&&untouched(w).size===w.tasks.length&&new Set(w.tasks.map(t=>key(w,t))).size===w.tasks.length;
// No tasks, or a device that has never synced holding only the sample.
export function throwaway(l:Pick<Local,'workspace'|'syncBound'|'syncScope'>):boolean{
 return !l.workspace.tasks.length||neverSynced(l)&&onlySample(l.workspace);
}
// What Both adds to an account: a device that has never synced leaves out untouched sample tasks, except a parent of
// a task it keeps, with their time and messages.
export function withoutSample(l:Pick<Local,'workspace'|'syncBound'|'syncScope'>):Workspace{
 const w=l.workspace;if(!neverSynced(l))return w;
 const sample=untouched(w);let kept=w.tasks;
 for(let before=-1;before!==kept.length;){before=kept.length;const parents=new Set(kept.map(t=>t.parent));kept=kept.filter(t=>!sample.has(t.id)||parents.has(t.id));}
 const ids=new Set(kept.map(t=>t.id));
 return{...w,tasks:kept.map(t=>({...t,dependencies:t.dependencies.filter(d=>ids.has(d))})),entries:w.entries.filter(e=>ids.has(e.taskId)),...(w.messages?{messages:w.messages.filter(m=>ids.has(m.taskId))}:{})};
}
// What signing out of the account `scope` leaves here (app/hosted.ts), so its tasks cannot be read on this device
// afterwards: an empty workspace bound to nothing, which the next sign-in treats as throwaway and pulls over without
// asking, with only the conflict copies of other workspaces. Null leaves the record as it is: tasks that are not the
// account's (local-only use, or a first pull not yet done), or an edit not yet sent, unless the account is `deleted`,
// which loses that edit anyway.
export function afterSignOut(l:Local,scope:string,deleted=false):Local|null{
 if(l.syncScope!==scope||!l.syncBound||!deleted&&(l.dirty||l.outgoing))return null;
 const id=l.workspace.id,recoveries=l.recoveries?.filter(r=>!ofWorkspace(r,id));
 return{workspace:workspace('empty'),dirty:true,syncVersion:0,syncBound:false,generation:l.generation,...recoveries?.length?{recoveries}:{},...l.quarantined?{quarantined:l.quarantined}:{}};
}
const ofWorkspace=(r:Recovery,id:string)=>r.device.id===id||r.remote.workspace.id===id;
// How many conflict copies signing out of `scope` deletes (afterSignOut).
export const signOutCopies=(l:Local,scope:string):number=>l.syncScope===scope&&l.syncBound?(l.recoveries??[]).filter(r=>ofWorkspace(r,l.workspace.id)).length:0;
export function signOutQuestion(l:Local,scope:string,chat=false):string{
 const copies=signOutCopies(l,scope);
 return `Sign out? Your tasks leave this device until you sign in again.${copies?` This also deletes ${copies===1?'1 older conflict copy':`${copies} older conflict copies`} kept on this device.`:''}${chat&&l.syncScope===scope&&l.syncBound?' A support chat kept only on this device is deleted, and won’t come back.':''}`;
}
