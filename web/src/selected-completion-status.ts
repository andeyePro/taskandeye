import{type Workspace}from'./model';
import{parseNativeBridge}from'./native-schema';
import{escapeHtml}from'./plain-links';
const object=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const localLabel=(state:string):string=>state==='done'?'Completed':state==='dropped'?'Abandoned':state==='open'||state==='blocked'?'Open':'Status unavailable';
export function completionStatusLabel(raw:unknown):string{
 if(raw===undefined||raw==='open')return 'Open';
 if(raw==='done')return 'Completed';
 if(raw==='dropped')return 'Abandoned';
 return typeof raw==='string'?`Unknown status (${raw})`:'Unknown status';
}
export function selectedCompletionStatus(w:Workspace,id:string):string{
 const t=w.tasks.find(t=>t.id===id);if(!t)return 'Status unavailable';
 if(!w.nativeImport)return localLabel(t.state);
 try{
  const{bridge,source}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy);
  if(bridge.snapshot.workspace!==w.id||bridge.sourceSHA256!==w.nativeImport.sourceSHA256)return 'Status unavailable';
  const n=bridge.snapshot.nodes.find(n=>n.id===id);
  if(!n)return source.nodes.some(n=>n.id===id)?'Status unavailable':localLabel(t.state);
  const s=n.fieldSnapshot;if(!object(s)||!object(s.fields))return 'Status unavailable';
  const raw=s.fields.status,normalized=n.fields.status??'open';
  // A reopen can return to the imported fallback, so state inequality alone is insufficient.
  const change=w.taskOperations?.flatMap(op=>op.changes).filter(c=>c.taskId===id).at(-1);
  if(change?.after===t.state||t.state!==normalized)return localLabel(t.state);
  return completionStatusLabel(raw);
 }catch{return 'Status unavailable';}
}
export function selectedCompletionStatusHTML(w:Workspace,id:string):string{
 return `<p id="selected-completion-status" class="selected-completion-status">${escapeHtml(selectedCompletionStatus(w,id))}</p>`;
}
