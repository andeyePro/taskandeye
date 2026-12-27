import {agentOf} from './agent-exchange';
import type {AgentAuthor,Message,ThreadDone,Workspace} from './model';
import {threadRoots} from './thread-done';
import {MAX_TIME} from './time-core';
import {mergedInto} from './merged-into';

type MovedBy='local'|AgentAuthor;
export type MovedFrom={taskId:string;at:number;by:MovedBy};
const record=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x);
export const validMovedFrom=(x:unknown,taskId:string):boolean=>record(x)&&Object.keys(x).sort().join()==='at,by,taskId'&&typeof x.taskId==='string'&&!!x.taskId&&x.taskId!==taskId
 &&Number.isSafeInteger(x.at)&&(x.at as number)>=0&&(x.at as number)<=MAX_TIME&&(x.by==='local'||typeof x.by==='string'&&agentOf(x.by)!==null);

// Every message of the conversations the given messages are in, each on its own task: its root (the first message up its
// reply chain on that task) and everything under it. In the workspace's order, then `posts` (an agent connection's, not yet
// copied into the workspace, each on the task it shows on) in theirs.
type Item={id:string;taskId:string;replyTo:string|null;createdAt:number};
export function wholeConversations(w:Workspace,ids:readonly string[],posts:readonly Item[]=[]):string[]{
 const kept=new Set(posts.length?(w.messages??[]).map(m=>m.id):[]),items:readonly Item[]=posts.length?[...w.messages??[],...posts.filter(p=>!kept.has(p.id))]:w.messages??[],asked=new Set(ids);
 const tasks=new Set(items.filter(m=>asked.has(m.id)).map(m=>m.taskId)),rootOf=new Map<string,string>();
 for(const task of tasks)for(const [id,root] of threadRoots(items.filter(m=>m.taskId===task)))rootOf.set(id,root);
 const roots=new Set(ids.map(id=>rootOf.get(id)).filter(x=>x!==undefined));
 return items.filter(m=>roots.has(rootOf.get(m.id)!)).map(m=>m.id);
}
export function unmovable(w:Workspace,ids:readonly string[]):string|null{
 if(w.nativeImport&&w.requiredFeatures?.includes('native-owner-commands-v1'))return 'The Mac app owns this workspace’s conversations, so messages move there, not here. Nothing was moved.';
 const whole=new Set(wholeConversations(w,ids));
 if(w.nativeImport&&(w.messages??[]).some(m=>whole.has(m.id)&&m.author==='imported'))return 'This conversation holds messages brought from the Mac app, which stay on the task their source record puts them on. Nothing was moved.';
 if(w.personalAcks?.some(a=>whole.has(a.messageId)))return 'This conversation holds a message with a recorded acknowledgment, which is tied to its task. Nothing was moved.';
 return null;
}
// A message archived in a workspace brought from the Mac app is archived per task and message
// (nativeConversationVisibility): the record moves with it.
function moveArchive(w:Workspace,id:string,from:string,to:string):void{
 const archived=w.nativeConversationVisibility?.archived,key=from+':'+id;
 if(archived&&Object.hasOwn(archived,key)){archived[to+':'+id]=archived[key];delete archived[key];}
}

type Place={taskId:string;movedFrom?:MovedFrom};
// What a move changed, to undo it: each message's task and record before and after, and the done marks it carried.
// answered: the messages already on the new task that answered moved ones then, which Undo may leave there.
export type MoveValues={before:{messages:Record<string,Place>;done:ThreadDone[]};after:{messages:Record<string,Place>;done:ThreadDone[];answered?:string[]}};
const place=(m:Message):Place=>({taskId:m.taskId,...(m.movedFrom?{movedFrom:{...m.movedFrom}}:{})});
// Compared by value, whatever order a journal's copy holds the keys in.
const placeKey=(p:Place)=>JSON.stringify([p.taskId,p.movedFrom?[p.movedFrom.taskId,p.movedFrom.at,p.movedFrom.by]:null]);
const sameMark=(a:ThreadDone,b:ThreadDone)=>a.rootId===b.rootId&&a.taskId===b.taskId&&a.at===b.at;
// Whether a message starts a conversation on its task: it answers nothing there.
export const startsConversation=(m:Pick<Message,'taskId'|'replyTo'>,byId:ReadonlyMap<string,Pick<Message,'taskId'>>):boolean=>m.replyTo===null||byId.get(m.replyTo)?.taskId!==m.taskId;
// The marks whose conversation's first message still starts one, each on that message's task; the rest are dropped.
function settleMarks(w:Workspace,values:MoveValues):void{
 if(!w.threadsDone)return;
 const byId=new Map((w.messages??[]).map(m=>[m.id,m]));
 w.threadsDone=w.threadsDone.flatMap(d=>{
  const root=byId.get(d.rootId);
  if(!root||root.taskId===d.taskId&&startsConversation(root,byId))return [d];
  values.before.done.push(d);
  if(!startsConversation(root,byId))return [];
  const moved={...d,taskId:root.taskId};values.after.done.push(moved);return [moved];
 });
}

// Moves exactly these messages, all on one task, to `to`. A done mark goes with its conversation's first message while
// that message still starts a conversation there; a mark whose first message no longer does, moved or not (it answers a
// message moved onto its task), goes. Throws, changing nothing, when the move cannot be made.
export function moveMessages(w:Workspace,ids:readonly string[],to:string,by:MovedBy,at:number):MoveValues{
 const messages=w.messages??[],chosen=new Set(ids),moving=messages.filter(m=>chosen.has(m.id));
 const refused=unmovable(w,ids);if(refused)throw new Error(refused);
 if(!ids.length||chosen.size!==ids.length||moving.length!==ids.length)throw new Error('These messages are no longer all here. Nothing was moved.');
 const from=moving[0].taskId;
 if(moving.some(m=>m.taskId!==from))throw new Error('Choose messages on one task. Nothing was moved.');
 if(to===from)throw new Error('These messages are on that task already.');
 if(!w.tasks.some(t=>t.id===to))throw new Error('That task is no longer here. Nothing was moved.');
 if(!Number.isSafeInteger(at)||at<0||at>MAX_TIME)throw new Error('The time is outside the supported range. Nothing was moved.');
 const values:MoveValues={before:{messages:{},done:[]},after:{messages:{},done:[]}};
 for(const m of moving){values.before.messages[m.id]=place(m);moveArchive(w,m.id,from,to);m.taskId=to;m.movedFrom={taskId:from,at,by};values.after.messages[m.id]=place(m);}
 values.after.answered=messages.filter(m=>!chosen.has(m.id)&&m.taskId===to&&m.replyTo!==null&&chosen.has(m.replyTo)).map(m=>m.id);
 settleMarks(w,values);
 return values;
}
export function undoMove(w:Workspace,values:unknown,by:MovedBy,at:number):string|null{
 const v=values as MoveValues,changed='These messages changed since they moved, so they stay where they are.';
 if(!record(v?.before)||!record(v.after)||!record(v.before.messages)||!record(v.after.messages)||!Array.isArray(v.before.done)||!Array.isArray(v.after.done))return changed;
 const byId=new Map((w.messages??[]).map(m=>[m.id,m])),moved=Object.entries(v.after.messages),ids=new Set(moved.map(([id])=>id));
 if(!moved.length||moved.some(([id,after])=>{const m=byId.get(id);return !m||!record(after)||placeKey(place(m))!==placeKey(after as Place)||!record(v.before.messages[id])||!w.tasks.some(t=>t.id===v.before.messages[id].taskId)||v.before.messages[id].taskId===m.taskId;}))return changed;
 const answered=new Set(Array.isArray(v.after.answered)?v.after.answered:[]);
 if((w.messages??[]).some(m=>{const above=m.replyTo===null||ids.has(m.id)||answered.has(m.id)?undefined:byId.get(m.replyTo);return !!above&&ids.has(above.id)&&m.taskId===above.taskId;}))return 'Someone has replied to these messages where they are now, so they stay there.';
 if(!Number.isSafeInteger(at)||at<0||at>MAX_TIME)return changed;
 const back:MoveValues={before:{messages:{},done:[]},after:{messages:{},done:[]}};
 for(const [id] of moved){const m=byId.get(id)!;m.movedFrom={taskId:m.taskId,at,by};moveArchive(w,id,m.taskId,v.before.messages[id].taskId);m.taskId=v.before.messages[id].taskId;}
 for(const d of v.before.done){
  const carried=v.after.done.find(a=>a.rootId===d.rootId),marks=w.threadsDone??[],back={taskId:d.taskId,rootId:d.rootId,at:d.at,author:'local' as const};
  if(carried){if(marks.some(x=>sameMark(x,carried)))w.threadsDone=marks.map(x=>sameMark(x,carried)?back:x);}
  else if(byId.has(d.rootId)&&!marks.some(x=>x.rootId===d.rootId))w.threadsDone=[...marks,back];
 }
 settleMarks(w,back);
 return null;
}
type Post={id:string;taskId:string;replyTo:string|null};
export function postHome(w:Workspace,posts:readonly Post[]=[]):(p:Post)=>string{
 const kept=new Map((w.messages??[]).map(m=>[m.id,m])),held=new Map(posts.map(p=>[p.id,p]));
 return p=>{
  const seen=new Set<string>();
  for(let at:Post|undefined=p;at&&!seen.has(at.id);at=at.replyTo===null?undefined:held.get(at.replyTo)){
   seen.add(at.id);
   const here=kept.get(at.id)??(at.replyTo===null?undefined:kept.get(at.replyTo));
   if(here)return here.taskId;
  }
  return mergedInto(w,p.taskId);
 };
}
