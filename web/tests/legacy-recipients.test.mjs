import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const{workspace,newTask,validate}=await import('../.test-output/model.mjs');
const{withLegacyRecipients,legacyRecipientsRun,legacyRecipientsKey,workedWithClaude,withAgentPosts,setMessageDraft,submitMessageDraft}=await import('../.test-output/conversation.mjs');
const{nextCandidates}=await import('../.test-output/priority-navigation.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

function setup(){
 const w=workspace('empty'),fix=newTask('Fix issues'),other=newTask('Other');w.tasks=[fix,other];fix.priority=1;other.priority=2;
 const send=(t,at,to)=>{setMessageDraft(w,t.id,'Invented message',null);return submitMessageDraft(w,t.id,at,to).id;};
 const ids={old1:send(fix,1000),old2:send(fix,1100),note:send(other,1000,'owner'),codex:send(other,1100,'agent:codex')};
 const post={id:'post-1',taskId:other.id,replyTo:null,text:'Invented post',author:'Claude',model:'claude-invented',createdAt:1200};
 return{w:validate(withAgentPosts(w,[post],'invented-account')),ids};
}
test('the owner’s messages with no To are set To Claude; others are untouched, and a second run changes nothing',()=>{
 const{w,ids}=setup(),before=structuredClone(w),next=validate(withLegacyRecipients(w,'agent:claude'));
 assert.deepEqual(w,before,'the input is left as it is');
 const to=Object.fromEntries(next.messages.map(m=>[m.id,m.to]));
 assert.deepEqual(to,{[ids.old1]:'agent:claude',[ids.old2]:'agent:claude',[ids.note]:'owner',[ids.codex]:'agent:codex','post-1':undefined});
 assert.ok(next.requiredFeatures.includes('message-recipient-v1'));
 assert.equal(withLegacyRecipients(next,'agent:claude'),null,'a second run changes nothing');
});
test('a workspace Claude has never worked in is not changed',()=>{
 const w=workspace('empty'),t=newTask('Note to self');w.tasks=[t];
 setMessageDraft(w,t.id,'Invented note',null);submitMessageDraft(w,t.id,1000);
 assert.equal(workedWithClaude(w),false);
 assert.equal(workedWithClaude(setup().w),true,'a post by Claude');
 t.originSource='agent:claude';assert.equal(workedWithClaude(w),true,'a task Claude added');
});
test('after the change Next leaves out the tasks whose old messages wait on Claude',()=>{
 const{w}=setup(),titles=x=>nextCandidates(core,x).map(c=>c.task.title);
 assert.deepEqual(titles(w),['Fix issues','Other'],'before: the old messages are notes');
 assert.deepEqual(titles(validate(withLegacyRecipients(w,'agent:claude'))),['Other']);
});
test('the second marker runs the change once more per workspace, leaving messages that have a recipient alone',()=>{
 const{w,ids}=setup(),items=new Map(),store={getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v)};
 items.set(`taskandeye.legacy-recipients.scope.${w.id}`,'1');
 assert.ok(!legacyRecipientsKey('scope',w.id).startsWith('taskandeye.legacy-recipients.'),'the first marker does not gate it');
 assert.equal(legacyRecipientsRun(w,'scope',false,store),null,'nothing runs, or is marked, until Claude is involved');assert.equal(items.size,1);
 const first=legacyRecipientsRun(w,'scope',true,store);assert.equal(first.next.messages.find(m=>m.id===ids.old1).to,'agent:claude');
 assert.equal(first.next.messages.find(m=>m.id===ids.note).to,'owner');assert.equal(first.next.messages.find(m=>m.id===ids.codex).to,'agent:codex');
 assert.equal(legacyRecipientsRun(w,'scope',true,store).next.messages.length,w.messages.length,'not marked until the change is saved');
 first.mark();assert.equal(legacyRecipientsRun(w,'scope',true,store),null,'then it does not run again');
 assert.notEqual(legacyRecipientsRun(w,'scope2',true,store),null,'another account is its own run');
});
test('a message with no To written after the composer began saving its To is left as it is',()=>{
 const{w,ids}=setup(),t=w.tasks.find(t=>t.title==='Fix issues'),cutoff=Date.UTC(2026,10,9,11,12,38);
 setMessageDraft(w,t.id,'Invented note',null);const before=submitMessageDraft(w,t.id,cutoff-1).id;
 setMessageDraft(w,t.id,'Invented note',null);const after=submitMessageDraft(w,t.id,cutoff).id;
 const next=validate(withLegacyRecipients(w,'agent:claude')),to=id=>next.messages.find(m=>m.id===id).to;
 assert.equal(to(ids.old1),'agent:claude');assert.equal(to(before),'agent:claude');assert.equal(to(after),undefined);
});
