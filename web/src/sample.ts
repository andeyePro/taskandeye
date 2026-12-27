import{type Task,type Workspace,validate,workspace}from'./model';
import{AI_STEP,TIRED_STEPS,guideTexts,stepName}from'./guide-steps';
import{OLD_AI_STEP,OLD_GUIDES,type OldGuide}from'./old-guide';
import type{Local,Recovery}from'./storage';

// The first-run sample as the person reads it: each task's title, action and context, and its parent's title. State,
// priority, dates, time, ids and every other field are left out, so looking around, timing or ticking off never counts.
const key=(w:Workspace,t:Task)=>JSON.stringify([stepName(t.title),t.action,t.context,w.tasks.find(p=>p.id===t.parent)?.title??null]);
const oldKey=(t:OldGuide[number])=>JSON.stringify([stepName(t.title),'',t.context,t.parent]);
let seeded:Set<string>[]|undefined;
const samples=()=>seeded??=[...[workspace('steps',false),workspace('steps',true),workspace('demo')].map(s=>new Set(s.tasks.map(t=>key(s,t)))),...OLD_GUIDES.map(g=>new Set(g.map(oldKey)))];

function untouched(w:Workspace):Set<string>{
 const wrote=new Set([...(w.messages??[]).filter(m=>m.author==='local').map(m=>m.taskId),...(w.drafts??[]).filter(d=>d.text.trim()).map(d=>d.taskId)]);
 return new Set(w.tasks.filter(t=>samples().some(s=>s.has(key(w,t)))&&!wrote.has(t.id)).map(t=>t.id));
}
// Hiding AI takes away the step about it, where nothing has been done with it yet, and those left say nothing of AI, the last that it is the last.
export function withoutAiStep(w:Workspace):Workspace{
 const step=w.tasks.find(t=>(t.title===AI_STEP||t.title===OLD_AI_STEP)&&untouched(w).has(t.id));
 if(!step||w.timer?.taskId===step.id||w.entries.some(e=>e.taskId===step.id)||(w.messages??[]).some(m=>m.taskId===step.id)||w.tasks.some(t=>t.parent===step.id||t.dependencies.includes(step.id)))return w;
 const then=guideTexts(true),words=new Map(guideTexts(false).steps.map(s=>[JSON.stringify([s.title,s.context]),then.steps.find(x=>x.title===s.title)?.context])),old=OLD_GUIDES[0]![0]!.context;
 return{...w,tasks:w.tasks.filter(t=>t!==step).map(t=>t.parent===step.parent&&words.get(JSON.stringify([t.title,t.context]))!==undefined&&words.get(JSON.stringify([t.title,t.context]))!==t.context?{...t,context:words.get(JSON.stringify([t.title,t.context]))!}:t.id===step.parent&&t.context===old?{...t,context:OLD_GUIDES[2]![0]!.context}:t)};
}
// An earlier build's guide nobody has touched becomes today's: the same tasks with today's words, and those it no longer needs taken away, and
// those it lacks added under ids that follow from its own, so that two devices that do it at once come to the same. Today's with last year's date is an
// earlier one too. Touched is anything at all: ticked, moved, tagged, dated, timed, written on or added
// to. Then theirs is left as it is. The same object back where there is nothing to do.
export function withTodaysGuide(w:Workspace,noAi:boolean,now=Date.now()):Workspace{
 const texts=(ai:boolean)=>guideTexts(ai,now),own=(ai:boolean):[OldGuide,ReturnType<typeof guideTexts>]=>{const g=texts(ai);return[[{...g.parent,parent:null},...g.steps.map(s=>({...s,parent:g.parent.title}))],g];};
 for(const[guide,today]of[...OLD_GUIDES.map(g=>[g,texts(noAi)] as const),own(false),own(true)]){
  const keys=new Set(guide.map(oldKey)),parent=w.tasks.find(t=>t.parent===null&&t.title===guide[0]!.title&&t.context===guide[0]!.context);if(!parent)continue;
  const steps=w.tasks.filter(t=>t.parent===parent.id),all=[parent,...steps],ids=new Set(all.map(t=>t.id)),fresh=untouched(w);
  if(steps.length!==guide.length-1||new Set(all.map(t=>key(w,t))).size!==keys.size||!all.every((t,i)=>fresh.has(t.id)&&keys.has(key(w,t))&&stepName(t.title)===stepName(guide[i]!.title)&&plain(t)))continue;
  if(w.tasks.some(t=>!ids.has(t.id)&&(ids.has(t.parent??'')||t.dependencies.some(d=>ids.has(d))))||w.entries.some(e=>ids.has(e.taskId))||w.timer&&ids.has(w.timer.taskId)||(w.messages??[]).some(m=>ids.has(m.taskId))||w.focus&&[w.focus.taskId,...w.focus.also??[]].some(id=>ids.has(id)))continue;
  const words=new Map<string,{title:string;context:string}>([[parent.id,today.parent],...today.steps.slice(0,steps.length).map((s,i)=>[steps[i]!.id,s] as const)]);
  if(steps.length===today.steps.length&&all.every(t=>words.get(t.id)!.title===t.title&&words.get(t.id)!.context===t.context))return w;
  const more=today.steps.slice(steps.length).map((s,i)=>({...steps[0]!,...s,id:parent.id.slice(0,-1)+(parseInt(parent.id.slice(-1),16)^i+1).toString(16)}));
  return{...w,tasks:w.tasks.flatMap(t=>{const s=words.get(t.id);return[...s?[{...t,...s,...t.id===parent.id?{}:{priority:steps[0]!.priority}}]:ids.has(t.id)?[]:[t],...t===steps.at(-1)?more:[]];})};
 }
 return w;
}
const plain=(t:Task):boolean=>t.state==='open'&&t.due===null&&t.holdUntil===0&&!t.dependencies.length&&!t.tags?.length&&t.archivedAt===undefined&&!t.repeat&&!t.hardDeadline&&!t.softTarget&&!t.scheduledStart&&!t.nextReviewAt&&!t.assignedActorId&&!t.edited&&!t.handed&&!tooMuch(t);
// Said to be too much, which a step isn't when it is made (model.ts gives each 1).
const tooMuch=(t:Task):boolean=>(t.bodyEnergy??0)>1||(t.mindEnergy??0)>1;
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
// What a device that has never agreed a copy with its account brings to the one another device began (conflicts.ts): its tasks under
// their own ids, without the sample tasks nobody touched and what was kept of them. Only the sample, or nothing: the account's copy alone.
export function ownToJoin(w:Workspace,into:Workspace):Workspace{
 if(!w.tasks.length||onlySample(w))return into;
 const mine={...w,id:into.id},ids=new Set(withoutSample({workspace:w,syncBound:false}).tasks.map(t=>t.id)),of=(x:unknown)=>{const id=(x as{taskId?:unknown}|null)?.taskId;return typeof id!=='string'||ids.has(id);};
 if(ids.size===w.tasks.length)return mine;
 const{focus,...rest}=Object.fromEntries(Object.entries(mine).map(([k,v])=>[k,Array.isArray(v)?v.filter(of):k==='timer'&&!of(v)?null:v])) as Workspace;
 // Where something still names a sample task, the sample stays too: nothing of theirs is dropped to tidy it away.
 try{return validate({...rest,tasks:rest.tasks.filter(t=>ids.has(t.id)).map(t=>({...t,dependencies:t.dependencies.filter(d=>ids.has(d))})),...focus&&[focus.taskId,...focus.also??[]].every(id=>ids.has(id))?{focus}:{}});}catch{return mine;}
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
export function finishedGuide(w:Workspace):{guide:Task;own:string[];later:string[]}|undefined{
 const known=new Set([guideTexts(false).parent,...OLD_GUIDES.map(g=>g[0]!)].map(p=>`${p.title}\n${p.context}`)),guide=w.tasks.find(t=>t.parent===null&&t.state==='open'&&t.archivedAt===undefined&&known.has(`${t.title}\n${t.context}`));if(!guide)return undefined;
 const named=new Set([...guideTexts(false).steps,...OLD_GUIDES.flat()].map(s=>stepName(s.title))),inside=w.tasks.filter(t=>t.parent===guide.id),later=inside.filter(t=>t.state==='open'&&tooMuch(t)&&TIRED_STEPS.includes(stepName(t.title))),steps=inside.filter(t=>named.has(stepName(t.title))&&!later.includes(t));
 return steps.length&&steps.every(t=>t.state==='done'||t.state==='dropped')?{guide,own:inside.filter(t=>!steps.includes(t)).map(t=>t.id),later:later.map(t=>t.id)}:undefined;
}
