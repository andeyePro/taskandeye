process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{applyAction,undoAction,droppedReason}=await import('../.test-output/agent-exchange.mjs');
const{reviewLines}=await import('../.test-output/agent-review.mjs');
const{problem}=await import('../scripts/hosted-agent/projection.mjs');

const NOW=Date.UTC(2027,1,10,9);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function setup(root=null){
 const w=model.workspace('empty');
 w.tasks=[task('project'),task('wrong',{parent:'project',tags:['agent:claude']}),task('right',{parent:'project'}),task('outside')];
 const say=(id,minute,replyTo=null,claude=false)=>({id,taskId:'wrong',author:claude?'agent:claude':'local',model:claude?'claude-x':null,createdAt:NOW-60*60_000+minute*60_000,text:'Invented '+id,replyTo});
 w.messages=[say('ask',0),say('answer',1,'ask',true),say('note',2),say('again',3,'answer')];
 model.declareFeatures(w);
 let n=0;
 const x={journal:h.emptyJournal(),workspace:model.validate(w),version:1,now:()=>NOW,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root,personas:['claude']};
 const call=r=>h.applyAgentCall(x,c,{agent:'claude',request_id:crypto.randomUUID(),...r});
 const owner=r=>h.ownerCall(x,c,r);
 return {x,c,call,owner};
}
const granted=(s,...grants)=>{s.x.workspace.agentAuthority={grants:grants.map(g=>({id:crypto.randomUUID(),persona:'claude',kinds:['move'],root:'project',of:'any',until:null,at:NOW-1000,...g}))};model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);};
function ownerApplies(s){
 const done=[],dropped=[];
 for(const a of s.owner({action:'exchange'}).actions.filter(a=>a.applied_at===null)){
  const trial=structuredClone(s.x.workspace);
  try{const v=applyAction(trial,a);model.declareFeatures(trial);s.x.workspace=model.validate(trial);done.push({id:a.id,...v});}catch(e){dropped.push({id:a.id,reason:e.message});}
 }
 if(done.length)s.owner({action:'actions-applied',items:done});
 if(dropped.length)s.owner({action:'actions-dropped',ids:dropped.map(d=>d.id),reasons:Object.fromEntries(dropped.map(d=>[d.id,d.reason]))});
 return {done,dropped};
}
const on=(s,id)=>s.x.workspace.messages.find(m=>m.id===id).taskId;

test('move_messages moves the whole conversation under a move grant, as an action the owner can undo',()=>{
 const s=setup();granted(s,{});
 const request_id=crypto.randomUUID(),answer=s.call({action:'move_messages',ids:['answer'],to:'right',request_id});
 assert.deepEqual({...answer,action_id:typeof answer.action_id},{task:'wrong',to:'right',ids:['ask','answer','again'],action_id:'string'});
 assert.deepEqual(s.call({action:'move_messages',ids:['answer'],to:'right',request_id}),answer,'a retry gets the same answer and moves nothing more');
 assert.equal(on(s,'ask'),'wrong','nothing moves until the owner device applies it');
 assert.equal(model.workspaceFeatures(s.x.workspace).includes('message-moves-v1'),false);
 ownerApplies(s);
 assert.deepEqual(['ask','answer','note','again'].map(id=>on(s,id)),['right','right','wrong','right']);
 assert.deepEqual(s.x.workspace.messages.find(m=>m.id==='ask').movedFrom,{taskId:'wrong',at:NOW,by:'agent:claude'});
 assert.ok(s.x.workspace.requiredFeatures.includes('message-moves-v1'),'declared on the first move');
 const exchange=s.owner({action:'exchange'}),[line]=reviewLines(exchange,s.x.workspace);
 assert.deepEqual([line.verb,line.title,line.summary,line.undo],['Moved messages','Invented wrong','3 messages to Invented right',true]);
 assert.deepEqual(h.agentSnapshot(s.x,s.c).review.actions.map(a=>[a.kind,a.state]),[['move_messages','applied']]);
 assert.equal(undoAction(s.x.workspace,exchange.actions[0],NOW+1),true);
 model.validate(s.x.workspace);
 assert.deepEqual(['ask','answer','again'].map(id=>on(s,id)),['wrong','wrong','wrong']);
 assert.deepEqual(s.x.workspace.messages.find(m=>m.id==='ask').movedFrom,{taskId:'right',at:NOW+1,by:'local'},'Undo is the owner’s move back');
});

test('move_messages refuses without a grant covering both tasks, outside the scope, for ids not seen, and when stale',()=>{
 const notAuthorised=e=>e.code==='not_authorised'&&e.detail.kind==='move'&&e.detail.task==='wrong'&&typeof e.detail.reason==='string';
 const s=setup();
 assert.throws(()=>s.call({action:'move_messages',ids:['ask'],to:'right'}),notAuthorised,'no grant');
 granted(s,{root:'right'});
 assert.throws(()=>s.call({action:'move_messages',ids:['ask'],to:'right'}),notAuthorised,'a grant covering only the new task');
 granted(s,{of:'own'});
 assert.throws(()=>s.call({action:'move_messages',ids:['ask'],to:'right'}),notAuthorised,'a grant of its own tasks only');
 granted(s,{root:'project'});
 assert.throws(()=>s.call({action:'move_messages',ids:['ask'],to:'outside'}),notAuthorised,'into a task outside the grant');
 assert.throws(()=>s.call({action:'move_messages',ids:['nobody'],to:'right'}),e=>e.code==='not_found'&&e.detail.ids[0]==='nobody');
 assert.throws(()=>s.call({action:'move_messages',ids:['ask'],to:'wrong'}),e=>e.code==='invalid_request'&&e.detail.field==='to');
 for(const bad of [{ids:[],to:'right'},{ids:['ask','ask'],to:'right'},{ids:'ask',to:'right'},{ids:['ask']},{ids:['ask'],to:'right',expected:'x'},{ids:['ask'],to:'right',extra:1}])assert.throws(()=>s.call({action:'move_messages',...bad}),e=>e.code==='invalid_request',JSON.stringify(bad));
 const {fingerprint}=h.agentSnapshot(s.x,s.c);
 s.x.workspace.messages.push({id:'later',taskId:'wrong',author:'local',model:null,createdAt:NOW,text:'Invented later',replyTo:null});
 assert.ok(s.call({action:'move_messages',ids:['ask'],to:'right',expected:fingerprint}).action_id,'the owner wrote since the snapshot read: the fingerprint is not compared, the move is checked against what the owner has now');
 const scoped=setup('right');granted(scoped,{});
 assert.throws(()=>scoped.call({action:'move_messages',ids:['ask'],to:'right'}),e=>e.code==='not_found','a message outside the connection’s scope is not seen');
 const mine=setup('wrong');granted(mine,{});
 assert.throws(()=>mine.call({action:'move_messages',ids:['ask'],to:'right'}),e=>e.code==='wrong_scope','nor may it move one out of its scope');
});

test('the owner device drops a move whose messages have gone, and a reply written since goes along',()=>{
 const s=setup();granted(s,{});
 s.call({action:'move_messages',ids:['note'],to:'right'});
 s.x.workspace.messages=s.x.workspace.messages.filter(m=>m.id!=='note');
 assert.equal(ownerApplies(s).dropped.length,1);
 s.call({action:'move_messages',ids:['ask'],to:'right'});
 s.x.workspace.messages.push({id:'since',taskId:'wrong',author:'local',model:null,createdAt:NOW,text:'Invented since',replyTo:'again'});
 ownerApplies(s);
 assert.equal(on(s,'since'),'right','the conversation goes as it is when applied');
});

test('the owner device re-checks at apply time that the new task is open and a grant still covers the move',()=>{
 const s=setup();granted(s,{});
 s.call({action:'move_messages',ids:['note'],to:'right'});
 s.x.workspace.tasks.find(t=>t.id==='right').state='done';
 assert.equal(ownerApplies(s).dropped.length,1,'the new task closed since');
 s.x.workspace.tasks.find(t=>t.id==='right').state='open';
 s.call({action:'move_messages',ids:['note'],to:'right'});
 s.x.workspace.agentAuthority={grants:[]};
 assert.equal(ownerApplies(s).dropped.length,1,'the grant removed since');
 assert.equal(on(s,'note'),'wrong');
});

test('a moved agent post is listed on its new task in the snapshot, with its done mark, and the owner may answer it there',()=>{
 const s=setup();granted(s,{});
 const {fingerprint}=h.agentSnapshot(s.x,s.c);
 const post=h.applyAgentCall(s.x,s.c,{action:'reply',agent:'claude',id:'post',taskId:'wrong',replyTo:null,expected:fingerprint,text:'Invented post',model:'claude-x'});
 s.x.workspace.messages.push({id:'post',taskId:'wrong',author:'agent:claude',model:'claude-x',createdAt:post.receipt.createdAt,text:'Invented post',replyTo:null});
 s.owner({action:'thread-done',root:'post',task:'wrong',done:true});
 s.call({action:'move_messages',ids:['post'],to:'right'});ownerApplies(s);
 const snap=h.agentSnapshot(s.x,s.c);
 assert.equal(snap.replies.find(r=>r.id==='post').taskId,'right');
 assert.deepEqual(snap.threadsDone.map(d=>[d.rootId,d.taskId]),[['post','right']]);
 assert.equal(snap.messages.some(m=>m.id==='post'),false,'listed once, as the reply it is');
 assert.equal(s.owner({action:'reply',id:'owner-reply',taskId:'right',replyTo:'post',text:'Invented answer'}).receipt.taskId,'right');
 assert.throws(()=>s.owner({action:'reply',id:'owner-reply-2',taskId:'wrong',replyTo:'post',text:'Invented answer'}),e=>e.code==='wrong_thread');
});

test('the agent CLI checks move_messages before sending it',()=>{
 assert.equal(problem({action:'move_messages',ids:['a','b'],to:'t'},()=>NOW),null);
 assert.equal(problem({action:'move_messages',ids:['a'],to:'t',expected:'f'.repeat(64),request_id:crypto.randomUUID()},()=>NOW),null);
 assert.equal(problem({action:'move_messages',ids:[],to:'t'},()=>NOW).field,'ids');
 assert.equal(problem({action:'move_messages',ids:['a','a'],to:'t'},()=>NOW).field,'ids');
 assert.equal(problem({action:'move_messages',ids:['a']},()=>NOW).field,'to');
 assert.equal(problem({action:'move_messages',ids:['a'],to:'t',task:'x'},()=>NOW).field,'task');
});

test('a post of the agent’s not yet copied into the workspace goes with the move once the owner device copies it',()=>{
 const s=setup();granted(s,{});
 const {fingerprint}=h.agentSnapshot(s.x,s.c);
 const post=h.applyAgentCall(s.x,s.c,{action:'reply',agent:'claude',id:'fresh',taskId:'wrong',replyTo:null,expected:fingerprint,text:'Invented fresh comment',model:'claude-x'});
 const answer=s.call({action:'move_messages',ids:['fresh','note'],to:'right'});
 assert.deepEqual(answer.ids.sort(),['fresh','note']);
 s.x.workspace.messages.push({id:'fresh',taskId:'wrong',author:'agent:claude',model:'claude-x',createdAt:post.receipt.createdAt,text:'Invented fresh comment',replyTo:null});
 ownerApplies(s);
 assert.deepEqual([on(s,'fresh'),on(s,'note')],['right','right']);
});

test('every refusal says why: at the call, and in review.actions when the owner device drops it',()=>{
 const s=setup();granted(s,{});
 for(const [bad,field] of [[{ids:[],to:'right'},'ids'],[{ids:['ask']},'action'],[{ids:['ask'],to:'right',expected:'x'},'expected']])
  assert.throws(()=>s.call({action:'move_messages',...bad}),e=>e.code==='invalid_request'&&e.detail.field===field&&typeof e.detail.reason==='string',JSON.stringify(bad));
 assert.throws(()=>s.call({action:'move_messages',ids:['ask'],to:'wrong'}),e=>/already/.test(e.detail.reason));
 assert.throws(()=>s.call({action:'move_messages',ids:['nobody'],to:'right'}),e=>e.code==='not_found'&&typeof e.detail.reason==='string');
 s.x.workspace.tasks.find(t=>t.id==='right').state='done';
 assert.throws(()=>s.call({action:'move_messages',ids:['ask'],to:'right'}),e=>/not open/.test(e.detail.reason));
 s.x.workspace.tasks.find(t=>t.id==='right').state='open';
 const {action_id}=s.call({action:'move_messages',ids:['note'],to:'right'});
 s.x.workspace.tasks.find(t=>t.id==='right').state='done';
 const {dropped}=ownerApplies(s);
 assert.deepEqual(dropped.map(d=>d.id),[action_id]);
 assert.deepEqual(h.agentSnapshot(s.x,s.c).review.actions.map(a=>[a.state,a.reason]),[['dropped','The task to move them to is no longer open.']]);
});

test('a dropped move’s reason is kept only as text the agent can read, and a bad one never holds the drop back',()=>{
 assert.equal(droppedReason('a'.repeat(2000)+'😀'),'a'.repeat(2000),'cut by code points');
 assert.equal(droppedReason('a'.repeat(1999)+'😀'),'a'.repeat(1999)+'😀','a pair is never split');
 for(const bad of ['   ','\ud800 lone','\n'])assert.equal(droppedReason(bad),undefined,JSON.stringify(bad));
 const s=setup();granted(s,{});
 const {action_id}=s.call({action:'move_messages',ids:['note'],to:'right'});
 s.owner({action:'actions-dropped',ids:[action_id],reasons:{[action_id]:'\udc00'}});
 assert.deepEqual(h.agentSnapshot(s.x,s.c).review.actions.map(a=>[a.state,a.reason]),[['dropped',h.agentSnapshot(s.x,s.c).review.actions[0].reason]]);
 assert.match(h.agentSnapshot(s.x,s.c).review.actions[0].reason,/could not apply this/,'a drop with no readable reason still says why');
});
