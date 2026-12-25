import{batchBlock,updateBatchReply,validateBatchReply}from'./batch-reply';
import{nativeReplyLinks}from'./native-conversation-visibility';
import{setMessageDraft,submitMessageDraft}from'./conversation';
import{currentRevision,currentText,digest}from'./personal-schema';
import{workspaceFeatures,type Workspace,type Message}from'./model';
type BatchReceipt={kind:'web-local-message-v1';messageID:string;textSHA256:string;createdAt:number};
type BatchAttempt={taskId:string;messageID:string;primaryTargetID:string;targetIDs:string[];expected:string;state:'pending'|'attempting'|'saved'|'blocked-stale'|'blocked-target'|'blocked-receipt'|'blocked-write';receipt?:BatchReceipt;error?:string};
export type BatchExecution={version:1;kind:'web-local-batch-v1';batchID:string;body:string;attempts:BatchAttempt[]};
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export const batchTaskRevision=(w:Workspace,id:string)=>digest([w.tasks.find(t=>t.id===id)??null,(w.messages??[]).filter(m=>m.taskId===id).map(m=>[m.id,currentRevision(m),currentText(m),m.withdrawnAt??null]),w.nativeCapacity?.nodes[id]?.head??null]);
const live=(w:Workspace,a:BatchAttempt)=>w.tasks.some(t=>t.id===a.taskId)&&a.targetIDs.every(id=>w.messages?.some(m=>m.id===id&&m.taskId===a.taskId&&m.withdrawnAt===undefined));
function features(w:Workspace):void{w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...workspaceFeatures(w)])].sort();}
export function validateBatchExecution(w:Workspace):void{
 const run=w.batchExecution;if(run===undefined)return;const fail=():never=>{throw Error('Saved batch delivery state is unreadable. Existing data is unchanged.');},d=w.batchReply;
 if(!d||!object(run)||Object.keys(run).some(k=>!['version','kind','batchID','body','attempts'].includes(k))||run.version!==1||run.kind!=='web-local-batch-v1'||run.batchID!==d.batchID||run.body!==d.body||!Array.isArray(run.attempts)||run.attempts.length!==d.deliveries.length||!run.attempts.length)return fail();
 for(let i=0;i<run.attempts.length;i++){const a=run.attempts[i],p=d.deliveries[i];
  if(!object(a)||Object.keys(a).some(k=>!['taskId','messageID','primaryTargetID','targetIDs','expected','state','receipt','error'].includes(k))||a.taskId!==p.nodeID||a.messageID!==p.expectedMessageID||!uuid(a.messageID)||a.primaryTargetID!==p.primaryTargetID||JSON.stringify(a.targetIDs)!==JSON.stringify(p.retainedTargetIDs)||typeof a.expected!=='string'||!/^[a-f0-9]{64}$/.test(a.expected)||!['pending','attempting','saved','blocked-stale','blocked-target','blocked-receipt','blocked-write'].includes(a.state)||a.error!==undefined&&typeof a.error!=='string')return fail();
  if(a.state==='saved'&&!a.receipt)return fail();
  if(a.receipt){const r=a.receipt;if(!object(r)||Object.keys(r).some(k=>!['kind','messageID','textSHA256','createdAt'].includes(k))||r.kind!=='web-local-message-v1'||r.messageID!==a.messageID||typeof r.textSHA256!=='string'||!/^[a-f0-9]{64}$/.test(r.textSHA256)||!Number.isSafeInteger(r.createdAt)||r.createdAt<0)return fail();}
 }
}
export function prepareBatchExecution(w:Workspace):void{
 if(w.batchExecution)throw Error('This batch was already submitted. Recover or retry its saved attempts.');const d=w.batchReply;if(!d)throw Error('Choose a reply target first.');validateBatchReply(d);if(!d.targets.length)throw Error('Choose a reply target first.');if(w.editDrafts?.length)throw Error('Save or discard the message edit before sending a batch.');
 let body=d.body;for(const t of d.targets)if(!nativeReplyLinks(body).some(x=>x.nodeID===t.nodeID&&x.messageID===t.messageID))body+=batchBlock(t);
 const frozen=updateBatchReply(d,body,{location:body.length,length:0}),run:BatchExecution={version:1,kind:'web-local-batch-v1',batchID:frozen.batchID,body,attempts:frozen.deliveries.map(p=>({taskId:p.nodeID,messageID:p.expectedMessageID,primaryTargetID:p.primaryTargetID,targetIDs:[...p.retainedTargetIDs],expected:d.webVersions?.[p.nodeID]??batchTaskRevision(w,p.nodeID),state:d.webVersions?.[p.nodeID]!==undefined&&d.webVersions[p.nodeID]!==batchTaskRevision(w,p.nodeID)||w.nativeImport!==undefined&&p.baseHead!==null&&p.baseHead!==(w.nativeCapacity?.nodes[p.nodeID]?.head??null)?'blocked-stale':'pending'}))};
 if(run.attempts.some(a=>!live(w,a)))throw Error('A reply target is unavailable. Keep this draft and review its targets.');
 if(w.drafts?.some(d=>run.attempts.some(a=>a.taskId===d.taskId)&&d.text.length))throw Error('Save or discard existing task message drafts before sending this batch.');
 w.batchReply=frozen;w.batchExecution=run;features(w);
}
function messageMatches(w:Workspace,run:BatchExecution,a:BatchAttempt,m:Message):boolean{return m.id===a.messageID&&m.taskId===a.taskId&&m.author==='local'&&m.model===null&&m.withdrawnAt===undefined&&currentText(m)===run.body&&m.replyTo===a.primaryTargetID&&(!w.personal||m.actorId===w.personal.humanId||m.actorId===undefined&&w.messages?.find(t=>t.id===a.primaryTargetID)?.actorId===undefined);}
export function reconcileBatchAttempt(w:Workspace,index:number):'saved'|'absent'|'conflict'{
 const run=w.batchExecution,a=run?.attempts[index];if(!run||!a)throw Error('The saved batch is unavailable.');const m=w.messages?.find(m=>m.id===a.messageID);
 if(m){if(!messageMatches(w,run,a,m)||a.receipt!==undefined&&(a.receipt.textSHA256!==digest(m.text)||a.receipt.createdAt!==m.createdAt)){a.state='blocked-receipt';return'conflict';}a.receipt={kind:'web-local-message-v1',messageID:m.id,textSHA256:digest(m.text),createdAt:m.createdAt};a.state='saved';delete a.error;return'saved';}
 if(a.state==='saved'||a.receipt){a.state='blocked-receipt';return'conflict';}return'absent';
}
export function beginBatchAttempt(w:Workspace,index:number):boolean{
 const run=w.batchExecution,a=run?.attempts[index];if(!run||!a)throw Error('The saved batch is unavailable.');const evidence=reconcileBatchAttempt(w,index);if(evidence==='saved'||evidence==='conflict')return false;
 if(a.state==='blocked-stale'||a.state==='blocked-target')return false;
 if(!live(w,a)){a.state='blocked-target';return false;}if(batchTaskRevision(w,a.taskId)!==a.expected){a.state='blocked-stale';return false;}a.state='attempting';delete a.error;return true;
}
export function appendBatchAttempt(w:Workspace,index:number,at=Date.now()):boolean{
 const run=w.batchExecution,a=run?.attempts[index];if(!run||!a||a.state!=='attempting')throw Error('A durable attempt must be recorded before saving this reply.');const result=reconcileBatchAttempt(w,index);if(result==='saved')return false;if(result==='conflict')throw Error('A conflicting message uses this batch identity. Nothing was duplicated.');if(!live(w,a)||batchTaskRevision(w,a.taskId)!==a.expected)throw Error('The task changed after its reply attempt was recorded. Review before retrying.');
 const candidate=structuredClone(w);setMessageDraft(candidate,a.taskId,run.body,a.primaryTargetID);candidate.drafts!.find(d=>d.taskId===a.taskId)!.id=a.messageID;submitMessageDraft(candidate,a.taskId,at);reconcileBatchAttempt(candidate,index);Object.assign(w,candidate);return true;
}
export function rebaseBatchAttempt(w:Workspace,index:number,expectedCurrent:string):void{
 const run=w.batchExecution,a=run?.attempts[index];if(!run||!a||a.state!=='blocked-stale'||!live(w,a)||batchTaskRevision(w,a.taskId)!==expectedCurrent)throw Error('The task changed again. Review its current conversation before retrying.');if(reconcileBatchAttempt(w,index)!=='absent')throw Error('Review the saved reply receipt before rebasing.');a.expected=expectedCurrent;a.state='pending';delete a.error;
}
export const batchAttemptRevision=(w:Workspace,index:number):string=>batchTaskRevision(w,w.batchExecution!.attempts[index].taskId);
export function finishBatchExecution(w:Workspace):boolean{const run=w.batchExecution;if(!run)return false;for(let i=0;i<run.attempts.length;i++)if(reconcileBatchAttempt(w,i)!=='saved')return false;delete w.batchExecution;delete w.batchReply;return true;}
export function stopBatchExecution(w:Workspace):{saved:number;remaining:number}{const run=w.batchExecution;if(!run)throw Error('The saved batch is unavailable.');let saved=0;for(let i=0;i<run.attempts.length;i++){const result=reconcileBatchAttempt(w,i);if(result==='conflict')throw Error('A saved reply receipt conflicts. The batch stays locked.');if(result==='saved')saved++;else if(run.attempts[i].state==='attempting')throw Error('A reply attempt still needs recovery. The batch stays locked.');}const result={saved,remaining:run.attempts.length-saved};delete w.batchExecution;delete w.batchReply;return result;}
