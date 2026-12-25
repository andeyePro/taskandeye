process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{denyState,recordDenyCheck,validateDenyChecks,DENY_RETURN_MS}=await import('../.test-output/deny-checks.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{applyLifecycleAction,undoLifecycleAction,LIFECYCLE_KINDS}=await import('../.test-output/agent-exchange.mjs');
const{doneByAgents,reviewLines}=await import('../.test-output/agent-review.mjs');
const{setMessageDraft,submitMessageDraft}=await import('../.test-output/conversation.mjs');
const{problem}=await import('../scripts/hosted-agent/projection.mjs');
const{guide}=await import('../scripts/hosted-agent/guide.mjs');
const nav=await import('../.test-output/priority-navigation.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const H=3600000,NOW=Date.UTC(2027,1,10,9);
const msg=(id,at)=>({id,createdAt:at});
test('denyState: unchecked, checked, then denied once an agent replies after the receipt',()=>{
 const w={denyChecks:[]},m=msg('d',NOW);
 assert.deepEqual(denyState(w,m,[],NOW+H),{state:'unchecked',checks:[],overdue:false});
 assert.equal(denyState(w,m,[],NOW+DENY_RETURN_MS-1).overdue,false);assert.equal(denyState(w,m,[],NOW+DENY_RETURN_MS).overdue,true,'two hours');
 w.denyChecks=[{message:'d',agent:'claude',at:NOW+1000,reason:'Invented reason'}];
 assert.deepEqual([denyState(w,m,[],NOW+9*H).state,denyState(w,m,[],NOW+9*H).overdue],['checked',false]);
 assert.equal(denyState(w,m,[NOW+2000],NOW+9*H).state,'denied','a reply after the receipt supersedes it');
 assert.equal(denyState(w,m,[NOW+500],NOW+9*H).state,'checked','a reply before the receipt does not');
 assert.equal(denyState({denyChecks:[]},m,[NOW+500],NOW+9*H).state,'denied');
 assert.equal(denyState({denyChecks:[]},m,[NOW-500],NOW+9*H).state,'unchecked','an earlier reply is not a reply to it');
});
test('recordDenyCheck keeps one receipt per message per agent, declares the feature and validates',()=>{
 const w=model.workspace('empty'),c={message:'d',agent:'claude',at:NOW,reason:'Invented reason'};
 assert.equal(recordDenyCheck(w,c),true);assert.equal(recordDenyCheck(w,{...c,at:NOW+1,reason:'Other'}),false);
 assert.equal(recordDenyCheck(w,{...c,agent:'codex'}),true);assert.equal(w.denyChecks.length,2);
 assert.ok(w.requiredFeatures.includes('deny-checks-v1'));model.validate(w);
 for(const bad of[[{...c,reason:''}],[{...c,reason:'a\nb'}],[{...c,reason:'x'.repeat(201)}],[c,c],[{...c,extra:1}],'no'])assert.throws(()=>validateDenyChecks({denyChecks:bad}));
});
test('merge: two devices checking one message keep the later; different messages keep both; nothing is listed as merged',()=>{
 const base=model.workspace('empty');base.id='w';model.declareFeatures(base);
 const mk=(...checks)=>{const w=structuredClone(base);if(checks.length){w.denyChecks=checks;model.declareFeatures(w);}return w;};
 const a={message:'d',agent:'claude',at:NOW,reason:'A'},b={message:'d',agent:'claude',at:NOW+5,reason:'B'},c={message:'e',agent:'claude',at:NOW,reason:'C'};
 const run=(l,r)=>{const settled=[],m=mergeWorkspaces(base,l,r,model.validate,undefined,[],settled);assert.ok(m.workspace,m.cannot);assert.deepEqual(settled,[]);return m.workspace.denyChecks.map(x=>x.reason).sort().join();};
 assert.equal(run(mk(a),mk(b)),'B');assert.equal(run(mk(b),mk(a)),'B');assert.equal(run(mk(a),mk(c)),'A,C');assert.equal(run(mk(),mk(a)),'A');
});

const setup=text=>{const t=model.newTask('Invented chore',null),w=model.workspace('empty');w.tasks=[t];setMessageDraft(w,t.id,text,null);const m=submitMessageDraft(w,t.id,NOW-5*H,'agent:claude');return{w,t,m};};
const none={replies:[],marks:[],seen:{base:-Infinity,tasks:new Map()}};
const offer=(w,now,conversation=none)=>nav.nextCandidates(core,structuredClone(w),[],now,0,2,new Set(),undefined,conversation,null);
const waits=(w,now,conversation=none)=>nav.nextWaits(core,structuredClone(w),[],now,0,new Set(),undefined,conversation,null);
test('an owner message to an agent holds the task as waiting for a reply; a Deny message rests without one',()=>{
 const plain=setup('Please check the invented thing');
 assert.equal(waits(plain.w,NOW-5*H+1000).get(plain.t.id),'reply');assert.equal(offer(plain.w,NOW-5*H+1000).length,0);
 const deny=setup('Deny: the invented thing is fine');
 assert.equal(waits(deny.w,NOW-5*H+1000).get(deny.t.id),'deny');assert.equal(offer(deny.w,NOW-5*H+1000).length,0);
});
test('a Deny message nobody checked comes back after two hours as "Nobody checked this"; a receipt or a reply ends that',()=>{
 const{w,t,m}=setup('Deny: the invented thing is fine'),at=m.createdAt;
 const reason=now=>{const c=offer(w,now);return c.length?nav.nextReasonText(c[0],now,'en-GB'):null;};
 assert.doesNotMatch(reason(at+H)??'',/Nobody checked/);
 assert.match(reason(at+DENY_RETURN_MS)??'',/^Nobody checked this/);
 const checked=structuredClone(w);recordDenyCheck(checked,{message:m.id,agent:'claude',at:at+H,reason:'Invented reason'});
 assert.equal(offer(checked,at+9*H).length,0,'ticked, it leaves him alone');
 const reply={id:'r1',taskId:t.id,replyTo:m.id,createdAt:at+H,own:false,author:'Claude',text:'It is wrong: invented correction'};
 const answered=offer(w,at+9*H,{...none,replies:[reply]});
 assert.match(nav.nextReasonText(answered[0],at+9*H,'en-GB'),/Claude says your Deny is wrong/,'a later reply is an answer that denies it');
});
test('with a focus on, an unchecked Deny outside it is still warned about; a receipt ends the warning',()=>{
 const{w,t,m}=setup('Deny: the invented thing is fine'),other=model.newTask('Invented focused',null);w.tasks.push(other);
 const now=m.createdAt+DENY_RETURN_MS;
 const warned=()=>{nav.setFocusIds(new Set([other.id]));try{return nav.urgentElsewhere(core,structuredClone(w),[],now,new Set(),undefined,none);}finally{nav.setFocusIds(null);}};
 const list=warned();assert.deepEqual(list.map(c=>c.task.id),[t.id]);
 nav.setFocusIds(new Set([other.id]));try{assert.match(nav.elsewhereText(w,list,now,'en-GB'),/^Outside your focus, nobody checked this: Invented chore/);}finally{nav.setFocusIds(null);}
 recordDenyCheck(w,{message:m.id,agent:'claude',at:now-1000,reason:'Invented reason'});
 assert.deepEqual(warned().map(c=>c.task.id),[]);
});
test('an agent Deny message to the owner needs no answer and no receipt',()=>{
 const{w,t,m}=setup('Invented question');
 const reply=text=>({id:'r1',taskId:t.id,replyTo:m.id,createdAt:m.createdAt+1000,own:false,author:'Claude',text});
 const now=m.createdAt+2000,talk=text=>({...none,replies:[reply(text)]});
 assert.match(nav.nextReasonText(offer(w,now,talk('Invented answer'))[0],now,'en-GB'),/Claude answered/);
 const denied=offer(w,now,talk('Deny: nothing to do'));
 assert.equal(denied.length,1);assert.doesNotMatch(nav.nextReasonText(denied[0],now,'en-GB'),/answered|waiting for your reply|Nobody checked/);
});

const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function exchange(){
 const w=model.workspace('empty');w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('held',{parent:'project',tags:['agent:claude']})];
 const own=(id,text,extra={})=>({id,taskId:'held',author:'local',model:null,createdAt:NOW,text,replyTo:null,...extra});
 w.messages=[own('deny','Deny: invented fact is fine',{to:'agent:claude'}),own('deny-any','deny, invented'),own('plain','Invented ask',{to:'agent:claude'}),own('deny-codex','Deny: other',{to:'agent:codex'}),own('deny-owner','Deny: x',{to:'owner'}),
  {id:'agent-deny',taskId:'held',author:'agent:claude',model:'claude',createdAt:NOW,text:'Deny: invented',replyTo:null}];
 model.declareFeatures(w);model.validate(w);
 let n=0;const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>NOW+1000,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']};
 return{x,c,call:r=>h.applyAgentCall(x,c,{agent:'claude',...r}),owner:r=>h.ownerCall(x,c,r)};
}
function ownerApplies(s){
 const due=s.owner({action:'exchange'}).actions.filter(a=>a.applied_at===null),done=[];
 for(const a of due){const made=applyLifecycleAction(core,s.x.workspace,a);if(made){s.x.workspace=made.workspace;done.push({id:a.id,...made.values});}}
 model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);
 if(done.length)s.owner({action:'actions-applied',items:done});
 return due;
}
test('not_denied: accepted for a Deny addressed to the agent, refused for a non-Deny, another recipient, an agent message or no reason',()=>{
 const s=exchange(),invalid=e=>e.code==='invalid_request';
 assert.ok(LIFECYCLE_KINDS.includes('not_denied'));
 const ok=s.call({action:'not_denied',message:'deny',reason:'Checked the invented figure; it matches'});
 assert.ok(ok.action_id);assert.equal(s.call({action:'not_denied',message:'deny',reason:'Again'}).action_id,ok.action_id,'once while it waits');
 assert.ok(s.call({action:'not_denied',message:'deny-any',reason:'Invented'}).action_id,'a Deny with no recipient is in scope');
 assert.throws(()=>s.call({action:'not_denied',message:'plain',reason:'Invented'}),invalid);
 assert.throws(()=>s.call({action:'not_denied',message:'agent-deny',reason:'Invented'}),invalid);
 assert.throws(()=>s.call({action:'not_denied',message:'deny-codex',reason:'Invented'}),e=>e.code==='not_authorised');
 assert.throws(()=>s.call({action:'not_denied',message:'deny-owner',reason:'Invented'}),e=>e.code==='not_authorised');
 assert.throws(()=>s.call({action:'not_denied',message:'nowhere',reason:'Invented'}),e=>e.code==='not_found');
 for(const reason of[undefined,'','  ','two\nlines','x'.repeat(201)])assert.throws(()=>s.call({action:'not_denied',message:'deny',...(reason===undefined?{}:{reason})}),invalid,String(reason));
 // The CLI refuses the same before sending.
 assert.ok(problem({action:'not_denied',message:'deny'}),'a reason is required');assert.equal(problem({action:'not_denied',message:'deny',reason:'Invented'}),null);
 ownerApplies(s);
 assert.deepEqual(s.x.workspace.denyChecks.map(c=>[c.message,c.agent,c.at,c.reason]).sort(),[['deny','claude',NOW+1000,'Checked the invented figure; it matches'],['deny-any','claude',NOW+1000,'Invented']]);
 assert.ok(s.x.workspace.requiredFeatures.includes('deny-checks-v1'));
 assert.equal(s.x.workspace.messages.length,6,'a receipt is not a message');
 assert.equal(s.call({action:'not_denied',message:'deny',reason:'Later'}).recorded,true,'one receipt per message per agent');
 const snap=h.agentSnapshot(s.x,s.c);
 assert.deepEqual(snap.denyChecks.map(c=>c.message).sort(),['deny','deny-any']);
 assert.equal(snap.fingerprint,h.agentSnapshot({...s.x,workspace:{...s.x.workspace,denyChecks:undefined}},s.c).fingerprint,'a receipt does not make a write stale');
});
test('a receipt is listed in Done by agents with its reason and a link to the message, awaits no approval and has no Undo',()=>{
 const s=exchange();s.call({action:'not_denied',message:'deny',reason:'Checked the invented figure'});ownerApplies(s);
 const action=s.owner({action:'exchange'}).actions.find(a=>a.kind==='not_denied');
 assert.ok(action.applied_at!==null);assert.equal(undoLifecycleAction(core,s.x.workspace,action,NOW),null);
 const line=doneByAgents({actions:[{...action,reviewed:true}]},s.x.workspace,NOW)[0];
 assert.deepEqual([line.verb,line.summary,line.message,line.undo,line.approve],['Checked, not denied','Checked the invented figure','deny',false,true]);
 assert.deepEqual(reviewLines({completions:[],actions:[action],added:[],changed:[],clusters:[]},s.x.workspace,NOW+2000).filter(l=>l.verb==='Checked, not denied').map(l=>l.asked),[true],'asked for, so Review approves it itself and lists nothing to decide');
});
test('the guide states the Deny rule and the receipt call',()=>{
 const g=guide('agent');
 assert.match(g,/"Deny if wrong"[\s\S]*answer_deny \{message,wrong:false,why\}[\s\S]*answer_deny \{message,wrong:true,why\}[\s\S]*Never just stay silent/);
 assert.match(g,/answer_deny \{message,wrong,why\} {3}/);
});
