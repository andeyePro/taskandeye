import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask,validate,upgradeWorkspace,assertWorkspaceUpgrade}from'../.test-output/model.mjs';
import{setMessageDraft,submitMessageDraft,withAgentPosts}from'../.test-output/conversation.mjs';
import{mergeWorkspaces}from'../.test-output/merge.mjs';
import{browserAgentView}from'../.test-output/browser-agent-view.mjs';
import{recordNoReply,validateNoReplies}from'../.test-output/no-reply.mjs';
const one=()=>{const w=workspace('empty'),t=newTask('Invented task');w.tasks.push(t);return{w,t:t.id};};
const send=(w,t,text,noReply,to='agent:claude',at=1000)=>{const x=structuredClone(w);setMessageDraft(x,t,text,null);const m=submitMessageDraft(x,t,at,to??undefined,false,noReply);return{w:validate(x),m};};

test('needsReply is false or absent, and only on the owner’s own message',()=>{
 const{w,t}=one(),{w:quiet}=send(w,t,'Invented thanks',true);
 for(const bad of[true,'no',0,null]){const x=structuredClone(quiet);x.messages[0].needsReply=bad;assert.throws(()=>validate(x),/Invalid message/,JSON.stringify(bad));}
 const agent=structuredClone(quiet);agent.messages.push({id:'a1',taskId:t,author:'agent:claude',model:'claude-x',createdAt:2000,text:'Invented answer',replyTo:null,needsReply:false});agent.requiredFeatures=[...agent.requiredFeatures,'agent-posts-v1'].sort();
 assert.throws(()=>validate(agent),/Invalid message/,'an agent’s post is never "no reply needed"');
});

test('answers is a list of ids on an agent’s post only; a copy of a connection’s post keeps it, and the owner’s reply keeps needsReply',()=>{
 const{w,t}=one(),posts=[{id:'p1',taskId:t,replyTo:null,text:'Invented post',author:'Claude',model:'claude-x',createdAt:1000,answers:['m1','m2']},{id:'r1',taskId:t,replyTo:'p1',text:'Invented thanks',author:'owner-account',model:null,createdAt:2000,to:'agent:claude',needsReply:false,answers:['ignored']}];
 const next=withAgentPosts(w,posts,'owner-account');
 assert.deepEqual(next.messages.find(m=>m.id==='p1').answers,['m1','m2']);
 assert.equal(next.messages.find(m=>m.id==='r1').needsReply,false);assert.equal(Object.hasOwn(next.messages.find(m=>m.id==='r1'),'answers'),false,'his words answer nothing');
 const saved=validate(next);assert.ok(saved.requiredFeatures.includes('reply-lifecycle-v1'));
 for(const bad of['m1',[1],[''],Array.from({length:101},(_,i)=>`m${i}`)]){const x=structuredClone(saved);x.messages.find(m=>m.id==='p1').answers=bad;assert.throws(()=>validate(x),/Invalid message/,JSON.stringify(bad).slice(0,40));}
 const own=structuredClone(saved);own.messages.find(m=>m.id==='r1').answers=['x'];assert.throws(()=>validate(own),/Invalid message/,'only on an agent’s post');
 assert.deepEqual(browserAgentView(saved,null).messages.map(m=>[m.id,m.needsReply,m.answers]),[['p1',undefined,['m1','m2']],['r1',false,undefined]],'both reach the agent’s snapshot');
});

test('a receipt for the words before an edit gives way to one for the words after it, and to no other',()=>{
 const{w,t}=one(),{w:sent,m}=send(w,t,'Invented thanks',false);
 recordNoReply(sent,{message:m.id,agent:'claude',at:2000,reason:'A thanks.'});
 sent.messages.find(x=>x.id===m.id).revisions=[{id:'rev2',author:'local',model:null,createdAt:3000,text:'Invented question'}];
 assert.equal(recordNoReply(sent,{message:m.id,agent:'claude',at:4000,reason:'Read again.'}),true);
 assert.equal(recordNoReply(sent,{message:m.id,agent:'claude',at:5000,reason:'Once more.'}),false);
 assert.deepEqual(sent.noReplyReceipts.map(r=>r.at),[4000]);
});

test('no-reply receipts: one per message and agent, validated, declared, and the later one wins a merge',()=>{
 const{w,t}=one(),{w:base,m}=send(w,t,'Invented thanks',false);
 const a=structuredClone(base),b=structuredClone(base);
 assert.equal(recordNoReply(a,{message:m.id,agent:'claude',at:2000,reason:'A thanks.'}),true);
 assert.equal(recordNoReply(a,{message:m.id,agent:'claude',at:2500,reason:'Again.'}),false,'one per message and agent');
 assert.equal(recordNoReply(b,{message:m.id,agent:'claude',at:3000,reason:'Later, other device.'}),true);
 assert.ok(validate(a).requiredFeatures.includes('reply-lifecycle-v1'));
 const merged=mergeWorkspaces(base,validate(a),validate(b),validate);assert.ok('workspace' in merged,merged.cannot);
 assert.deepEqual(merged.workspace.noReplyReceipts.map(r=>[r.message,r.agent,r.at]),[[m.id,'claude',3000]]);
 for(const bad of[[{message:'x',agent:'claude',at:1}],[{message:'x',agent:'claude',at:1,reason:'two\nlines'}],[{message:'x',agent:'claude',at:1,reason:'x'.repeat(201)}],[{message:'x',agent:'claude',at:1,reason:'a'},{message:'x',agent:'claude',at:2,reason:'b'}],'no'])assert.throws(()=>validateNoReplies({noReplyReceipts:bad}),/Invalid no-reply/);
 validateNoReplies({noReplyReceipts:[{message:'x',agent:'claude',at:1,reason:'a'},{message:'x',agent:'codex',at:1,reason:'b'}]});
});
