process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{escalation}=await import('../.test-output/message-lifecycle.mjs');
const{STATUS_ASKS_MAX,etaText,nextStatusAsk,recordAnsweredElsewhere,recordStatusAsk,statusAskOf,statusUnheard,validateAnsweredElsewhere,validateStatusAsks}=await import('../.test-output/status-asks.mjs');
const{applyLifecycleAction,lifecycleUndoable,LIFECYCLE_KINDS}=await import('../.test-output/agent-exchange.mjs');
const{askedFor}=await import('../.test-output/agent-review.mjs');

const M=60000,POSTED=Date.UTC(2026,11,21,9);

test('unanswered, Task&I asks 10, then 20 and 40 minutes after each ask, and no more than three times',()=>{
 assert.equal(nextStatusAsk(POSTED,undefined,undefined,10),POSTED+10*M,'the first ask, 10 minutes after the owner’s message');
 const first=POSTED+10*M,second=first+20*M,third=second+40*M;
 assert.equal(nextStatusAsk(POSTED,{at:first,asked:1},undefined,10),second);
 assert.equal(nextStatusAsk(POSTED,{at:second,asked:2},undefined,10),third);
 assert.equal(nextStatusAsk(POSTED,{at:third,asked:3},undefined,10),null,'three asks at most, never stacking');
 assert.equal(nextStatusAsk(POSTED,undefined,undefined,5),POSTED+5*M,'the owner’s setting sets the first wait');
 assert.equal(nextStatusAsk(POSTED,{at:POSTED+5*M,asked:1},undefined,5),POSTED+15*M,'and the ones after it');
 assert.equal(nextStatusAsk(POSTED,undefined,undefined,null),null,'Never: Task&I does not ask');
});

test('an answer with an ETA is asked about again once it passes; one without, after the next wait; not_mine, never',()=>{
 const ask={at:POSTED+10*M,asked:1};
 assert.equal(nextStatusAsk(POSTED,ask,{state:'working',at:POSTED+11*M,eta:POSTED+31*M},10),POSTED+31*M,'when the ETA it gave has passed');
 assert.equal(nextStatusAsk(POSTED,ask,{state:'blocked',at:POSTED+11*M,note:'Invented'},10),POSTED+31*M,'no ETA: 20 minutes after the answer');
 assert.equal(nextStatusAsk(POSTED,ask,{state:'not_mine',at:POSTED+11*M},10),null);
 assert.equal(nextStatusAsk(POSTED,ask,{state:'working',at:POSTED+9*M,eta:POSTED+60*M},10),POSTED+30*M,'an answer from before the last ask does not answer it');
 assert.equal(nextStatusAsk(POSTED,undefined,{state:'working',at:POSTED,eta:POSTED+25*M},10),POSTED+25*M,'an ETA given with working: nothing to ask until it passes');
 assert.equal(nextStatusAsk(POSTED,{at:POSTED+70*M,asked:3},{state:'working',at:POSTED+71*M,eta:POSTED+90*M},10),null,'still three at most');
});

test('every ask unanswered for the first wait after the third: the agent is not answering',()=>{
 const third={at:POSTED+70*M,asked:STATUS_ASKS_MAX};
 assert.equal(statusUnheard(third,undefined,10,POSTED+79*M),false,'not yet');
 assert.equal(statusUnheard(third,undefined,10,POSTED+80*M),true);
 assert.equal(statusUnheard(third,{state:'working',at:POSTED+75*M,eta:POSTED+90*M},10,POSTED+85*M),false,'it answered the third');
 assert.equal(statusUnheard({at:POSTED+30*M,asked:2},undefined,10,POSTED+200*M),false,'two asks are not all of them');
 assert.equal(statusUnheard(undefined,undefined,10,POSTED+200*M),false);
 assert.equal(escalation({createdAt:POSTED},{now:POSTED+80*M,working:{state:'working'},listening:true,unheard:true,ready:true}),'unanswered','at work only in name: the hourglass turns red');
 assert.equal(escalation({createdAt:POSTED},{now:POSTED+80*M,working:{state:'working'},listening:true,ready:true}),null,'at work and answering: nothing to say');
});

test('the spinner reads the ETA as what is left of it',()=>{
 assert.equal(etaText(POSTED+20*M,POSTED),'~20 min');
 assert.equal(etaText(POSTED+20*M-30000,POSTED),'~20 min');
 assert.equal(etaText(POSTED+150*M,POSTED),'~3 h');
 assert.equal(etaText(POSTED,POSTED),null,'passed: the ring turns again');
});

const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
test('the asks are one record per owner message and agent, declared, validated, kept out of the conversation and merged by the later',()=>{
 const w=model.workspace('empty');w.tasks=[task('held')];
 w.messages=[{id:'ask',taskId:'held',author:'local',model:null,createdAt:POSTED,text:'Invented question?',replyTo:null,to:'agent:claude'}];
 model.declareFeatures(w);const base=model.validate(w),a=structuredClone(base),b=structuredClone(base);
 recordStatusAsk(a,{message:'ask',taskId:'held',agent:'claude',at:POSTED+10*M,gid:'grant'});
 const second=recordStatusAsk(a,{message:'ask',taskId:'held',agent:'claude',at:POSTED+30*M,gid:'grant'});
 assert.deepEqual(second,{message:'ask',taskId:'held',agent:'claude',at:POSTED+30*M,asked:2,gid:'grant'});
 assert.equal(a.statusAsks.length,1,'one record, counted');
 assert.deepEqual(a.messages,base.messages,'nothing goes in the conversation');
 assert.ok(model.validate(a).requiredFeatures.includes('agent-status-v1'));
 assert.throws(()=>model.validate({...a,requiredFeatures:base.requiredFeatures}),/declaration is missing/);
 recordStatusAsk(b,{message:'ask',taskId:'held',agent:'claude',at:POSTED+10*M+500});
 const merged=mergeWorkspaces(base,model.validate(a),model.validate(b),model.validate);assert.ok('workspace' in merged,merged.cannot);
 assert.deepEqual(statusAskOf(merged.workspace,'ask','claude'),second,'the later ask stands: two devices never count one twice');
 for(const bad of[{},[{message:'ask',taskId:'held',agent:'claude',at:1,asked:0}],[{message:'ask',taskId:'held',agent:'Claude',at:1,asked:1}],[{message:'ask',taskId:'held',agent:'claude',at:1,asked:1,text:'ETA?'}],
  [{message:'ask',taskId:'held',agent:'claude',at:1,asked:1},{message:'ask',taskId:'held',agent:'claude',at:2,asked:2}]])assert.throws(()=>validateStatusAsks({statusAsks:bad}),/Invalid status ask/,JSON.stringify(bad));
 validateStatusAsks({statusAsks:[{message:'ask',taskId:'held',agent:'claude',at:1,asked:1},{message:'ask',taskId:'held',agent:'codex',at:1,asked:1}]});
});

function exchange(){
 const w=model.workspace('empty');w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('held',{parent:'project',tags:['agent:claude']}),task('other',{parent:'project'}),task('outside')];
 w.messages=[{id:'ask',taskId:'held',author:'local',model:null,createdAt:POSTED,text:'Invented question?',replyTo:null,to:'agent:claude'}];
 model.declareFeatures(w);model.validate(w);
 let n=0,now=POSTED+11*M;const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>now,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude'],others:undefined};
 return{x,c,w,at:t=>{now=t;},call:r=>h.applyAgentCall(x,c,{agent:'claude',...r}),owner:r=>h.ownerCall(x,c,r)};
}

test('the agent reads Task&I’s ask in its projection, outside the fingerprint, until it answers with status, which posts nothing',()=>{
 const s=exchange(),before=h.agentSnapshot(s.x,s.c);
 assert.equal(before.status_requests,undefined,'nothing asked yet');
 recordStatusAsk(s.w,{message:'ask',taskId:'held',agent:'claude',at:POSTED+10*M,gid:'grant'});
 const asked=h.agentSnapshot(s.x,s.c);
 assert.deepEqual(asked.status_requests,[{task:'held',message:'ask',asked:1,at:POSTED+10*M}]);
 assert.equal(asked.fingerprint,before.fingerprint,'it never makes a write stale');
 assert.deepEqual(asked.messages,before.messages,'and it is no message');
 assert.deepEqual(s.call({action:'status',task:'held',message:'ask',state:'working',eta_minutes:20,note:'Invented: tests running'}),{task:'held',state:'working',recorded:true});
 const answered=h.agentSnapshot(s.x,s.c);
 assert.equal(answered.status_requests,undefined,'answered: no longer asked');
 assert.deepEqual(answered.replies,before.replies,'not a post');
 assert.deepEqual(s.owner({action:'exchange'}).statuses,[{task:'held',agent:'claude',message:'ask',state:'working',at:POSTED+11*M,eta:POSTED+31*M,note:'Invented: tests running'}],'the owner device shows it');
 // A later ask is asked again; one for another connection, another persona, or two hours old is not this connection's.
 recordStatusAsk(s.w,{message:'ask',taskId:'held',agent:'claude',at:POSTED+32*M,gid:'grant'});s.at(POSTED+33*M);
 assert.deepEqual(h.agentSnapshot(s.x,s.c).status_requests,[{task:'held',message:'ask',asked:2,at:POSTED+32*M}]);
 s.w.statusAsks=[{message:'ask',taskId:'held',agent:'claude',at:POSTED+32*M,asked:2,gid:'another'}];
 assert.equal(h.agentSnapshot(s.x,s.c).status_requests,undefined,'another connection’s');
 s.w.statusAsks=[{message:'ask',taskId:'held',agent:'codex',at:POSTED+32*M,asked:1}];
 assert.equal(h.agentSnapshot(s.x,s.c).status_requests,undefined,'another persona’s');
 s.w.statusAsks=[{message:'ask',taskId:'held',agent:'claude',at:POSTED+32*M,asked:2}];s.at(POSTED+3*24*60*M);
 assert.deepEqual(h.agentSnapshot(s.x,s.c).status_requests?.map(r=>r.message),['ask'],'days on, still asked: none may be ignored');
});

test('an ask about a message is closed only by a reply to it, answered (it was answered elsewhere) or status; a post on the task is not enough',()=>{
 const s=exchange(),asks=()=>h.agentSnapshot(s.x,s.c).status_requests?.map(r=>r.message)??[];
 recordStatusAsk(s.w,{message:'ask',taskId:'held',agent:'claude',at:POSTED+10*M});
 const reply=(id,replyTo)=>s.call({action:'reply',id,taskId:'held',replyTo,expected:h.agentSnapshot(s.x,s.c).fingerprint,text:'Invented post',model:'claude'});
 reply('loose',null);
 assert.deepEqual(asks(),['ask'],'a post that does not reply to it leaves the ask open');
 reply('answer','ask');
 assert.deepEqual(asks(),[],'a reply to the message answers it, for good');
 const t=exchange(),asks2=()=>h.agentSnapshot(t.x,t.c).status_requests?.map(r=>r.message)??[];
 recordStatusAsk(t.w,{message:'ask',taskId:'held',agent:'claude',at:POSTED+10*M});
 const said=t.call({action:'answered',message:'ask',where:'other',note:'Invented: see the other task'});
 assert.ok(said.action_id,'a record beside the message, not a post');
 assert.deepEqual(t.call({action:'answered',message:'ask',where:'other'}).action_id,said.action_id,'the same again is the same action');
 assert.deepEqual(asks2(),[],'answered closes it');
 assert.equal(h.agentSnapshot(t.x,t.c).replies.length,0);
 const [action]=t.owner({action:'exchange'}).actions.filter(a=>a.kind==='answered');
 assert.deepEqual([action.task,action.agent,action.fields],['held','claude',{message:'ask',where:'other',note:'Invented: see the other task'}]);
});

test('answered names an owner message for this connection and a message or task in scope that holds the answer, with one short line of note',()=>{
 const s=exchange();
 s.call({action:'reply',id:'post',taskId:'held',replyTo:null,expected:h.agentSnapshot(s.x,s.c).fingerprint,text:'Invented post',model:'claude'});
 s.w.messages.push({id:'theirs',taskId:'held',author:'local',model:null,createdAt:POSTED,text:'Invented other',replyTo:null,to:'agent:codex'});
 const refuse=(r,code)=>assert.throws(()=>s.call({action:'answered',message:'ask',where:'post',...r}),e=>e.code===code,JSON.stringify(r));
 refuse({message:'post'},'invalid_request');
 refuse({message:'nobody'},'not_found');
 refuse({message:'theirs'},'not_authorised');
 refuse({where:'outside'},'not_found');
 refuse({where:'ask'},'not_found');
 refuse({where:'nowhere'},'not_found');
 for(const note of['','two\nlines','x'.repeat(201),7])refuse({note},'invalid_request');
 assert.ok(s.call({action:'answered',message:'ask',where:'post'}).action_id,'a message in scope');
 assert.ok(h.ACCEPTS.includes('answered'));assert.ok(h.WRITE_CALLS.includes('answered'));
});

test('the owner device keeps answered in the workspace as soon as it reads it, never undone; its record is message, agent, where, at and note',()=>{
 const w=model.workspace('empty');w.tasks=[task('held'),task('other')];
 w.messages=[{id:'ask',taskId:'held',author:'local',model:null,createdAt:POSTED,text:'Invented question?',replyTo:null,to:'agent:claude'}];
 model.declareFeatures(w);const base=model.validate(w);
 const a={id:'act1',kind:'answered',task:'held',agent:'claude',fields:{message:'ask',where:'other',note:'Invented note'},at:POSTED+5*M};
 assert.ok(LIFECYCLE_KINDS.includes('answered'));
 assert.equal(askedFor(base,{...a,self:false},POSTED+5*M),true,'no Review wait');
 const done=applyLifecycleAction(null,base,a);
 assert.deepEqual(done.workspace.answeredElsewhere,[{message:'ask',agent:'claude',where:'other',at:POSTED+5*M,note:'Invented note'}]);
 assert.ok(model.validate(done.workspace).requiredFeatures.includes('agent-status-v1'));
 assert.deepEqual(done.workspace.messages,base.messages,'no message');
 assert.equal(applyLifecycleAction(null,done.workspace,a),null,'once per message and agent');
 assert.equal(lifecycleUndoable(done.workspace,{...a,...done.values}),false);
 const x=structuredClone(base),y=structuredClone(base);
 recordAnsweredElsewhere(x,{message:'ask',agent:'claude',where:'other',at:POSTED+5*M});
 recordAnsweredElsewhere(y,{message:'ask',agent:'claude',where:'held',at:POSTED+6*M});
 const merged=mergeWorkspaces(base,model.validate(x),model.validate(y),model.validate);assert.ok('workspace' in merged,merged.cannot);
 assert.deepEqual(merged.workspace.answeredElsewhere.map(r=>r.where),['held'],'the later stands');
 for(const bad of[{},[{message:'ask',agent:'claude',at:1}],[{message:'ask',agent:'claude',where:'x',at:1,note:''}],[{message:'ask',agent:'claude',where:'x',at:1,extra:1}],
  [{message:'ask',agent:'claude',where:'x',at:1},{message:'ask',agent:'claude',where:'y',at:2}]])assert.throws(()=>validateAnsweredElsewhere({answeredElsewhere:bad}),/Invalid answered-elsewhere/,JSON.stringify(bad));
});

test('status takes a state, and only a short ETA and one line of note; a task outside the connection is refused',()=>{
 const s=exchange(),refuse=(r,code='invalid_request')=>assert.throws(()=>s.call({action:'status',task:'held',message:'ask',state:'working',...r}),e=>e.code===code,JSON.stringify(r));
 for(const state of['done','Working',undefined])refuse({state});
 for(const eta_minutes of[0,241,1.5,'20'])refuse({eta_minutes});
 for(const note of['','two\nlines','x'.repeat(201),7])refuse({note});
 refuse({text:'Invented'});
 refuse({task:'outside'},'wrong_scope');
 for(const state of['queued','blocked','not_mine'])assert.equal(s.call({action:'status',task:'held',message:'ask',state}).state,state);
 assert.deepEqual(s.owner({action:'exchange'}).statuses.map(x=>[x.state,x.eta]),[['not_mine',undefined]],'the latest answer per task and agent stands');
 assert.ok(h.ACCEPTS.includes('status'),'the projection says this owner device takes it');
 assert.ok(h.WRITE_CALLS.includes('status'));
});
