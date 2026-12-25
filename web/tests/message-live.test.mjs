import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask,validate,upgradeWorkspace,assertWorkspaceUpgrade}from'../.test-output/model.mjs';
import{beginMessageEdit,setMessageDraft,submitMessageDraft,submitMessageEdit,updateMessageEdit,withAgentPosts}from'../.test-output/conversation.mjs';
import{mergeWorkspaces}from'../.test-output/merge.mjs';
import{browserAgentView}from'../.test-output/browser-agent-view.mjs';
import*as h from'../.test-output/hosted.mjs';
import{checkProjection}from'../scripts/hosted-agent/projection.mjs';
const one=()=>{const w=workspace('empty'),t=newTask('Invented task');w.tasks.push(t);return{w,t:t.id};};
const send=(w,t,text,live,to='agent:claude',at=1000)=>{const x=structuredClone(w);setMessageDraft(x,t,text,null);const m=submitMessageDraft(x,t,at,to??undefined,live);return{w:validate(x),m};};

test('live is true or absent, and only on the owner’s own message',()=>{
 const{w,t}=one(),{w:live}=send(w,t,'Invented live question',true);
 for(const bad of[false,'yes',1,null]){const x=structuredClone(live);x.messages[0].live=bad;assert.throws(()=>validate(x),/Invalid message/,JSON.stringify(bad));}
 const agent=structuredClone(live);agent.messages.push({id:'a1',taskId:t,author:'agent:claude',model:'claude-x',createdAt:2000,text:'Invented answer',replyTo:null,live:true});agent.requiredFeatures=[...agent.requiredFeatures,'agent-posts-v1'].sort();
 assert.throws(()=>validate(agent),/Invalid message/,'an agent’s post is never live');
});

test('an edit keeps it, and it survives a merge with another device’s edit',()=>{
 const{w,t}=one(),{w:base,m}=send(w,t,'Invented live question',true);
 const edited=structuredClone(base);beginMessageEdit(edited,t,m.id);updateMessageEdit(edited,t,m.id,'Invented live question, edited');assert.equal(submitMessageEdit(edited,t,m.id,3000),true);
 assert.equal(validate(edited).messages[0].live,true,'set once at send, never edited');
 const renamed=structuredClone(base);renamed.tasks[0].title='Invented task, renamed';
 for(const[l,r]of[[edited,renamed],[renamed,edited]]){const x=mergeWorkspaces(base,l,r,validate);assert.ok('workspace' in x,x.cannot);assert.equal(x.workspace.messages[0].live,true);assert.equal(x.workspace.tasks[0].title,'Invented task, renamed');}
 const{w:other}=send(w,t,'Invented other device’s note',false,'owner',1500),both=mergeWorkspaces(w,base,other,validate);
 assert.ok('workspace' in both,both.cannot);assert.deepEqual(both.workspace.messages.map(x=>[x.text,x.live??false]).sort(),[['Invented live question',true],['Invented other device’s note',false]]);
 assert.deepEqual(both.workspace.requiredFeatures,['message-live-v1','message-recipient-v1']);
});

test('the owner’s live reply through the connection is kept with live; an agent’s post never is',()=>{
 const{w,t}=one(),posts=[{id:'p1',taskId:t,replyTo:null,text:'Invented post',author:'Claude',model:'claude-x',createdAt:1000,live:true},{id:'r1',taskId:t,replyTo:'p1',text:'Invented live reply',author:'owner-account',model:null,createdAt:2000,to:'agent:claude',live:true}];
 const next=withAgentPosts(w,posts,'owner-account');next.version=2;next.requiredFeatures=['agent-posts-v1','message-live-v1','message-recipient-v1'];
 const saved=validate(next);assert.equal(saved.messages.find(m=>m.id==='r1').live,true);assert.equal(Object.hasOwn(saved.messages.find(m=>m.id==='p1'),'live'),false);
});

test('agents see it: the snapshot’s message entries and the hosted journal’s owner replies carry live:true; a message without it is as before',()=>{
 const{w,t}=one(),{w:live,m}=send(w,t,'Invented live question',true),{w:plain}=send(w,t,'Invented question',false);
 assert.equal(browserAgentView(live,null).messages.find(x=>x.id===m.id).live,true);
 assert.equal(JSON.stringify(browserAgentView(plain,null)).includes('"live"'),false,'older data gives the same snapshot and fingerprint');
 let n=0;const x={journal:h.emptyJournal(),workspace:live,version:1,now:()=>5000,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:null,personas:['claude']};
 const reply=h.ownerCall(x,c,{action:'reply',id:'r1',taskId:t,replyTo:null,text:'Invented live reply',to:'agent:claude',live:true});
 assert.equal(reply.receipt.live,true);assert.equal(h.agentSnapshot(x,c).replies.find(r=>r.id==='r1').live,true);
 assert.equal(Object.hasOwn(h.ownerCall(x,c,{action:'reply',id:'r2',taskId:t,replyTo:null,text:'Invented reply'}).receipt,'live'),false);
 assert.throws(()=>h.ownerCall(x,c,{action:'reply',id:'r3',taskId:t,replyTo:null,text:'Invented reply',live:false}),e=>e.code==='invalid_request');
 const expected=h.agentSnapshot(x,c).fingerprint;
 assert.throws(()=>h.applyAgentCall(x,c,{action:'reply',id:'a1',taskId:t,replyTo:null,expected,text:'Invented answer',model:'claude-x',agent:'claude',live:true}),e=>e.code==='invalid_request','an agent cannot say it is live');
 const projection=JSON.parse(JSON.stringify({...h.agentSnapshot(x,c),exchange:h.exchangeState(x,c),images:[],at:new Date(5000).toISOString()}));
 assert.equal(checkProjection(projection).messages.find(x=>x.id===m.id).live,true,'the agent CLI, which knows nothing of live, takes the projection as it is');
});

test('older data: a workspace with no live message loads unchanged; an older build refuses the new requirement; every backup path keeps it',async()=>{
 const{w,t}=one();assert.deepEqual(validate(structuredClone(w)),w);
 const{validateWorkspaceFeatures}=await import('./fixtures/workspace-v2-guard-47cf60c.mjs'),{backup,restore,validateLocal}=await import('../.test-output/storage.mjs'),{incrementalBackup,restoreBackupChain}=await import('../.test-output/incremental.mjs');
 const{w:saved}=send(w,t,'Invented live question',true);
 assert.throws(()=>validateWorkspaceFeatures(saved),/Unsupported workspace requirements/);
 const base=await backup(w),inc=await incrementalBackup([base],saved);
 assert.deepEqual(await restore(await backup(saved)),saved);assert.deepEqual(await restoreBackupChain([inc,base]),saved);
 assert.deepEqual(validateLocal({workspace:saved,generation:1,dirty:true,syncVersion:0,syncBound:false}).workspace,saved);
});
