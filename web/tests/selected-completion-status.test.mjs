import{test}from'node:test';
import assert from'node:assert/strict';
import{readFile}from'node:fs/promises';
import{createHash}from'node:crypto';
import{completionStatusLabel,selectedCompletionStatus,selectedCompletionStatusHTML}from'../.test-output/selected-completion-status.mjs';
const original=await readFile(new URL('fixtures/native-capabilities-bridge.json',import.meta.url),'utf8');
function imported(raw){
 const b=JSON.parse(original),s=JSON.parse(b.snapshotJSON),n=s.nodes[0];
 if(raw===undefined)delete n.fieldSnapshot.fields.status;else n.fieldSnapshot.fields.status=raw;
 if(['open','done','dropped'].includes(raw))n.fields.status=raw;else delete n.fields.status;
 b.snapshotJSON=JSON.stringify(s);b.snapshotSHA256=createHash('sha256').update(b.snapshotJSON).digest('hex');
 return{id:s.workspace,tasks:[{id:n.id,state:n.fields.status??'open'}],nativeImport:{bridgeJSON:JSON.stringify(b),sourceSHA256:b.sourceSHA256}};
}
test('native raw status distinguishes absence, known values and unknown JSON values',()=>{
 for(const[raw,label]of [[undefined,'Open'],['open','Open'],['done','Completed'],['dropped','Abandoned'],['future','Unknown status (future)'],['','Unknown status ()'],[null,'Unknown status'],[42,'Unknown status'],[false,'Unknown status'],[{},'Unknown status']]){
  assert.equal(completionStatusLabel(raw),label);const w=imported(raw);assert.equal(selectedCompletionStatus(w,w.tasks[0].id),label);
 }
});
test('ordinary current state and missing selection are explicit',()=>{
 for(const[state,label]of [['open','Open'],['blocked','Open'],['done','Completed'],['dropped','Abandoned']])assert.equal(selectedCompletionStatus({tasks:[{id:'task',state}]},'task'),label);
 assert.equal(selectedCompletionStatus({tasks:[]},'missing'),'Status unavailable');
});
test('local completion and reopen supersede original unknown source, even at the normalized fallback',()=>{
 const w=imported('future'),id=w.tasks[0].id,before=structuredClone(w);assert.equal(selectedCompletionStatus(w,id),'Unknown status (future)');assert.deepEqual(w,before);
 w.tasks[0].state='done';w.taskOperations=[{changes:[{taskId:id,before:'open',after:'done'}]}];assert.equal(selectedCompletionStatus(w,id),'Completed');
 w.taskOperations.push({changes:[{taskId:id,before:'done',after:'open'}]});w.tasks[0].state='open';assert.equal(selectedCompletionStatus(w,id),'Open');assert.equal(w.nativeImport.bridgeJSON,before.nativeImport.bridgeJSON);
 assert.equal(selectedCompletionStatus(JSON.parse(JSON.stringify(w)),id),'Open');
});
test('corrupt or mismatched source never falls back to Open',()=>{
 for(const mutate of [w=>w.id='another-workspace',w=>w.nativeImport.sourceSHA256='mismatch',w=>w.nativeImport.bridgeJSON='{}']){const w=imported();mutate(w);assert.equal(selectedCompletionStatus(w,w.tasks[0].id),'Status unavailable');}
});
test('caption HTML escapes unsafe unknown raw strings',()=>{
 const w=imported('<img src=x onerror="bad()">&'),html=selectedCompletionStatusHTML(w,w.tasks[0].id);
 assert.match(html,/Unknown status \(&lt;img src=x onerror=&quot;bad\(\)&quot;&gt;&amp;\)/);assert.doesNotMatch(html,/<img/);
});
