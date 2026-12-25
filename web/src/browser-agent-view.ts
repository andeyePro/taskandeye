import type {Workspace} from './model';
import {currentRevision,currentText} from './personal-schema';
import {nativeAmendmentHead} from './native-amendments';
import {taskClosedAt} from './awaiting';
import {agentWorkspace,isDiary} from './diary';

// Only saved read-model fields cross the connection boundary, never source archives.
export function browserAgentView(full:Workspace,root:string|null) {
 const w=agentWorkspace(full);
 if(w.nativeLive)throw Error('use_native_connection');
 const ids=new Set(w.tasks.filter(t=>root===null||t.id===root).map(t=>t.id));
 let count;do{count=ids.size;for(const t of w.tasks)if(t.parent!==null&&ids.has(t.parent))ids.add(t.id);}while(count!==ids.size);
 // closedAt: when a closed task closed, where that is recorded, so the agent tells what was written on it before from what came after.
 const closed=taskClosedAt(w),closedAt=(id:string)=>{const at=closed.get(id);return at!==undefined&&Number.isFinite(at)?at:undefined;};
 const tasks=w.tasks.filter(t=>ids.has(t.id)).map(t=>({
  id:t.id,parent:t.parent!==null&&ids.has(t.parent)?t.parent:null,title:t.title,context:t.context,
  action:t.action,priority:t.priority,estimate:t.estimate,due:t.due,state:t.state,holdUntil:t.holdUntil,
  dependencies:t.dependencies.filter(id=>ids.has(id)),kind:t.kind,completable:t.completable,countsInRollups:t.countsInRollups,
  tags:t.tags,promisedTo:t.promisedTo,originSource:t.originSource,estimateDuration:t.estimateDuration,
  scheduledStart:t.scheduledStart,dayAllocation:t.dayAllocation,hardDeadline:t.hardDeadline,softTarget:t.softTarget,
  nextReviewAt:t.nextReviewAt,completedAt:t.completedAt,archivedAt:t.archivedAt,assignedActorId:t.assignedActorId,
  agentAsk:t.agentAsk,allowance:t.allowance,closedAt:closedAt(t.id)
 }));
 const visible=(w.messages??[]).filter(m=>ids.has(m.taskId)),messageIds=new Set(visible.map(m=>m.id));
 const messages=visible.map(m=>{
  const r=m.revisions?.at(-1)??m;
  return {id:m.id,taskId:m.taskId,replyTo:m.replyTo!==null&&messageIds.has(m.replyTo)?m.replyTo:null,
   replyRevision:m.replyTo!==null&&messageIds.has(m.replyTo)?m.replyRevision:undefined,
   author:m.author,model:m.model,createdAt:m.createdAt,sourceAttribution:m.sourceAttribution,
   actorId:m.actorId,recipientId:m.recipientId,revision:currentRevision(m),
   text:m.withdrawnAt===undefined?currentText(m):'Message withdrawn.',withdrawnAt:m.withdrawnAt,
   images:m.withdrawnAt===undefined?m.images:undefined,
   currentAuthor:r.author,currentModel:r.model,currentCreatedAt:r.createdAt,currentSourceAttribution:r.sourceAttribution,
   amendmentHead:nativeAmendmentHead(w,m.id),
   ...isDiary(m)?{to:'owner' as const,diary:true}:{to:m.to},live:m.live,needsReply:m.needsReply,answers:m.answers,...m.rechecks?{rechecks:m.rechecks}:{}};
 });
 return {tasks,messages};
}
