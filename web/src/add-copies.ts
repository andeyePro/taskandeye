import{legacyPriority}from'./decimal-priority';
import{type Entry,type Message,type MessageDraft,type Task,type Workspace,validate,workspaceFeatures}from'./model';

// Another workspace's tasks added after this one's, as copies with fresh ids: the outline, notes, dates, priorities,
// logged time, messages and unsent message drafts come along. Edit drafts, done marks, histories, the running timer and
// fields that name the other workspace's people, agents or imports stay behind.
export function addCopies(into:Workspace,from:Workspace):Workspace{
 const ids=new Map(from.tasks.map(t=>[t.id,crypto.randomUUID()])),fresh=(id:string)=>ids.get(id)!;
 // Into decimal priorities an older value converts as the upgrade converts it; out of them, or out of range, it is Next.
 const priority=(p:number|string):number|string=>into.priorityPolicy==='decimal-v1'?typeof p==='string'?p:legacyPriority(p,from.priorityPolicy==='native-numeric-v1')
  :typeof p==='string'||!into.priorityPolicy&&(p<1||p>3)?2:p;
 const tasks=from.tasks.map(({agentAsk,allowance,assignedActorId,agentProject,nativeOccurrence,completedAt,joinedThreads,mergedFrom,handed,...t}):Task=>({...t,id:fresh(t.id),parent:t.parent&&fresh(t.parent),dependencies:t.dependencies.map(fresh),
  priority:priority(t.priority),...(completedAt!==undefined&&into.dependencyPolicy?{completedAt}:{})}));
 const entries=from.entries.map(({timerRun,nativeSource,...e}):Entry=>({...e,id:crypto.randomUUID(),taskId:fresh(e.taskId)}));
 const mids=new Map<string,string>();for(const m of from.messages??[])for(const id of[m.id,...(m.revisions??[]).map(r=>r.id)])mids.set(id,crypto.randomUUID());
 const messages=(from.messages??[]).map(({actorId,recipientId,replyRevision,...m}):Message=>({...m,id:mids.get(m.id)!,taskId:fresh(m.taskId),replyTo:m.replyTo&&mids.get(m.replyTo)!,
  ...(m.revisions?{revisions:m.revisions.map(r=>({...r,id:mids.get(r.id)!}))}:{}),...(m.archivedRevision?{archivedRevision:mids.get(m.archivedRevision)!}:{})}));
 const drafts=(from.drafts??[]).filter(d=>ids.has(d.taskId)).map(({actorId,recipientId,replyRevision,...d}):MessageDraft=>({...d,id:crypto.randomUUID(),taskId:fresh(d.taskId),replyTo:d.replyTo&&mids.get(d.replyTo)!}));
 const w:Workspace={...into,tasks:[...into.tasks,...tasks],entries:[...into.entries,...entries],...(messages.length?{messages:[...(into.messages??[]),...messages]}:{}),...(drafts.length?{drafts:[...(into.drafts??[]),...drafts]}:{})};
 const features=workspaceFeatures(w);
 if(w.version===2||features.length){w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...features])].sort();}
 return validate(w);
}
