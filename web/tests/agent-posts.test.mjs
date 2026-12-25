import{test}from'node:test';import assert from'node:assert/strict';
const{workspace,newTask,validate,workspaceFeatures}=await import('../.test-output/model.mjs');
const{withAgentPosts,setMessageDraft,submitMessageDraft}=await import('../.test-output/conversation.mjs');
const{backup,restore}=await import('../.test-output/storage.mjs');
const{incrementalBackup,restoreBackupChain}=await import('../.test-output/incremental.mjs');

const OWNER='invented-account';
function setup(){
 const w=workspace('empty'),t=newTask('Invented conversation');w.tasks=[t];
 setMessageDraft(w,t.id,'Invented note',null);const note=submitMessageDraft(w,t.id,1000).id;
 const posts=[
  {id:'post-1',taskId:t.id,replyTo:null,text:'Invented question from Claude',author:'Claude',model:'claude',createdAt:2000,context:'x'},
  {id:'reply-1',taskId:t.id,replyTo:'post-1',text:'Invented answer',author:OWNER,model:null,createdAt:3000,context:'x',to:'agent:claude'},
  {id:'reply-2',taskId:t.id,replyTo:'reply-1',text:'Invented follow-up',author:'Claude',model:'claude-opus-invented',createdAt:4000,context:'x'},
 ];
 return {w:validate(w),t,note,posts};
}

test('an agent connection’s posts become workspace messages and declare agent-posts-v1',()=>{
 const {w,t,posts}=setup(),before=structuredClone(w);
 assert.equal(workspaceFeatures(w).includes('agent-posts-v1'),false,'a workspace without agent posts does not declare it');
 const saved=validate(withAgentPosts(w,posts,OWNER));
 assert.deepEqual(w,before,'the workspace passed in is left as it is');
 assert.deepEqual(saved.messages.slice(1).map(m=>[m.id,m.taskId,m.author,m.model,m.replyTo,m.text,m.createdAt,m.to]),[
  ['post-1',t.id,'agent:claude','claude',null,'Invented question from Claude',2000,undefined],
  ['reply-1',t.id,'local',null,'post-1','Invented answer',3000,'agent:claude'],
  ['reply-2',t.id,'agent:claude','claude-opus-invented','reply-1','Invented follow-up',4000,undefined],
 ]);
 assert.equal('context' in saved.messages[1],false,'only message fields are kept');
 assert.equal(saved.version,2);
 assert.ok(saved.requiredFeatures.includes('agent-posts-v1'));
 assert.ok(saved.requiredFeatures.includes('message-recipient-v1'),'the owner’s chosen recipient comes with its own feature');
 assert.equal('threadsDone' in saved,false,'no mark is written for a conversation not marked done');
});

test('copying again, or from a second device’s copy of the same posts, changes nothing',()=>{
 const {w,posts}=setup(),once=validate(withAgentPosts(w,posts,OWNER));
 assert.equal(withAgentPosts(once,posts,OWNER),null);
 assert.equal(withAgentPosts(once,[...posts].reverse(),OWNER),null);
 assert.equal(withAgentPosts(once,posts.slice(0,1),OWNER),null);
});

test('a post on a missing task, answering a missing message, or by an unknown author is left out; a reply timed before its post follows it',()=>{
 const {w,posts}=setup();
 const odd=[
  {...posts[0],id:'gone',taskId:'no-such-task'},
  {...posts[0],id:'orphan',replyTo:'no-such-message'},
  {...posts[0],id:'stranger',author:'Someone else'},
  {...posts[0],id:'no-model',model:null},
 ];
 const early={...posts[2],createdAt:1500};
 const saved=validate(withAgentPosts(w,[...odd,early,posts[1],posts[0]],OWNER));
 assert.deepEqual(saved.messages.map(m=>m.id).slice(1),['post-1','reply-1','reply-2']);
});

test('while the connection holds a conversation’s root, its done mark here follows the connection’s latest; after, it stays',()=>{
 const {w,t,posts,note}=setup();
 const mine={taskId:t.id,rootId:note,at:1100,author:'local'};w.threadsDone=[mine];
 const marks=[{taskId:t.id,rootId:'post-1',at:3500},{taskId:t.id,rootId:'post-1',at:3600}];
 const done=validate(withAgentPosts(w,posts,OWNER,marks));
 assert.deepEqual(done.threadsDone,[mine,{taskId:t.id,rootId:'post-1',at:3600,author:'local'}]);
 assert.ok(done.requiredFeatures.includes('thread-done-v1'));
 assert.equal(withAgentPosts(done,posts,OWNER,marks),null,'already the same');
 // Reopened on the connection: the mark here goes too, and a workspace conversation's own mark stays.
 const reopened=validate(withAgentPosts(done,posts,OWNER,[]));
 assert.deepEqual(reopened.threadsDone,[mine]);
 // Marked again later on the connection.
 assert.deepEqual(withAgentPosts(reopened,posts,OWNER,[{taskId:t.id,rootId:'post-1',at:5000}]).threadsDone.at(-1).at,5000);
 // Disconnected: the connection holds nothing, so the mark kept here is left as it is.
 assert.equal(withAgentPosts(done,[],OWNER,[]),null);
});

test('agent posts are in every backup and restore exactly',async()=>{
 const {w,posts}=setup(),base=await backup(w),saved=validate(withAgentPosts(w,posts,OWNER));
 assert.deepEqual(await restore(await backup(saved)),saved);
 assert.deepEqual(await restoreBackupChain([await incrementalBackup([base],saved),base]),saved);
});

test('the model refuses a malformed agent post, and schema 1 and an older build refuse agent posts',async()=>{
 const {w,posts}=setup(),saved=validate(withAgentPosts(w,posts,OWNER));
 const broken=change=>{const x=structuredClone(saved);change(x.messages[1]);return x;};
 assert.throws(()=>validate(broken(m=>{m.author='agent:someone';})),/Invalid message/);
 assert.throws(()=>validate(broken(m=>{m.model=null;})),/Invalid message/);
 assert.throws(()=>validate(broken(m=>{m.model=' ';})),/Invalid message/);
 assert.throws(()=>validate(broken(m=>{m.model='m'.repeat(129);})),/Invalid message/);
 const undeclared=structuredClone(saved);undeclared.requiredFeatures=undeclared.requiredFeatures.filter(f=>f!=='agent-posts-v1');
 assert.throws(()=>validate(undeclared),/feature declaration is missing/);
 const v1=structuredClone(saved);v1.version=1;delete v1.requiredFeatures;delete v1.messages[2].to;
 assert.throws(()=>validate(v1),/Agent posts require workspace schema version 2/);
 const{validateWorkspaceFeatures}=await import('./fixtures/workspace-v2-guard-47cf60c.mjs');
 assert.throws(()=>validateWorkspaceFeatures(saved),/Unsupported workspace requirements/);
});

test('My next task treats a kept agent post as it treats the connection’s: it does not make the task wait for a reply',async()=>{
 const{readFile}=await import('node:fs/promises'),{nextCandidates,nextWaits}=await import('../.test-output/priority-navigation.mjs');
 const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
 const {w,t,posts}=setup(),saved=validate(withAgentPosts(w,posts,OWNER));
 assert.equal(nextWaits(core,saved).get(t.id),undefined);
 assert.deepEqual(nextCandidates(core,saved).map(c=>c.task.id),nextCandidates(core,w).map(c=>c.task.id));
 assert.deepEqual(nextCandidates(core,saved).map(c=>c.task.id),[t.id]);
});

test('a post whose id is a revision id of a saved message is left out, and the same root twice marks one done row',()=>{
 const {w,t,note,posts}=setup();
 const edited=structuredClone(w),m=edited.messages.find(x=>x.id===note);m.revisions=[{id:'rev-1',text:'Invented edit',createdAt:1500,author:m.author,model:m.model}];
 const clash=[{id:'rev-1',taskId:t.id,replyTo:null,text:'Invented colliding reply',author:'Claude',model:'claude',createdAt:5000,context:'x'},...posts];
 const saved=validate(withAgentPosts(validate(edited),clash,OWNER));
 assert.equal(saved.messages.filter(x=>x.id==='rev-1').length,0);assert.ok(saved.messages.some(x=>x.id==='post-1'));
 const twice=withAgentPosts(w,[...posts,posts[0]],OWNER,[{rootId:'post-1',at:9000}]);
 assert.deepEqual(validate(twice).threadsDone.map(d=>d.rootId),['post-1']);
});
