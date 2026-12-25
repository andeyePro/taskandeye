import{test}from'node:test';import assert from'node:assert/strict';
const model=await import('../.test-output/model.mjs');
const{awaitingMessages,needsHim,escalation,dismissAwaiting,validateDismissals,AWAITING_ESCALATE_MS}=await import('../.test-output/awaiting.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');

const T0=Date.UTC(2027,1,10,9),MIN=60000;
const said=(id,at,extra={})=>({id,taskId:'t',replyTo:null,createdAt:at,text:`Invented ${id}`,...extra});
const post=(id,at,persona='claude',extra={})=>({id,taskId:'t',createdAt:at,persona,...extra});
const none=()=>null,claude=()=>({persona:'claude'});
const ids=list=>list.map(a=>a.id);
const run=(owner,posts,extra={})=>awaitingMessages({owner,posts,dismissed:[],derive:none,...extra});

test('a message to an agent awaits until a post from that agent comes after it, and the owner having the last word never clears it',()=>{
 const m=said('m',T0,{to:'agent:claude'});
 assert.deepEqual(ids(run([m],[])),['m']);
 assert.deepEqual(ids(run([m],[post('p',T0-1)])),['m'],'an earlier post does not answer it');
 assert.deepEqual(ids(run([m],[post('p',T0)])),['m'],'nor one at the same moment');
 assert.deepEqual(ids(run([m],[post('p',T0+1)])),[],'a later post does');
 assert.deepEqual(ids(run([m,said('later',T0+5*MIN,{to:'agent:claude'})],[])),['m','later'],'the owner writing again answers nothing');
 assert.deepEqual(ids(run([m,said('note',T0+MIN,{to:'owner'})],[])),['m'],'a note to himself does not either');
 assert.deepEqual(ids(run([m],[post('p',T0+1,'codex')])),['m'],'another agent\'s post is not the answer');
 assert.deepEqual(ids(run([m],[post('p',T0+1,'claude',{taskId:'other'})])),['m'],'nor is one on another task');
 const answered=run([said('a',T0,{to:'agent:claude'}),said('b',T0+10,{to:'agent:claude'})],[post('p',T0+5)]);
 assert.deepEqual(ids(answered),['b'],'only what came before the post is answered');
});

test('the oldest comes first, each with who it waits on and its words',()=>{
 const out=run([said('b',T0+MIN,{to:'agent:codex'}),said('a',T0,{to:'agent:claude#g1'})],[]);
 assert.deepEqual(out.map(a=>[a.id,a.persona,a.gid,a.taskId,a.createdAt,a.text]),[['a','claude','g1','t',T0,'Invented a'],['b','codex',undefined,'t',T0+MIN,'Invented b']]);
});

test('a message to one connection is answered by that grant only; a post that names no grant counts for any',()=>{
 const m=said('m',T0,{to:'agent:claude#g1'});
 assert.deepEqual(ids(run([m],[post('p',T0+1,'claude',{gid:'g2'})])),['m'],'another connection of the persona');
 assert.deepEqual(ids(run([m],[post('p',T0+1,'claude',{gid:'g1'})])),[]);
 assert.deepEqual(ids(run([m],[post('p',T0+1,'claude')])),[],'a post kept in the workspace carries no grant');
 const persona=said('p',T0,{to:'agent:claude'});
 assert.deepEqual(ids(run([persona],[post('p',T0+1,'claude',{gid:'g2'})])),[],'a persona message is answered by any of its connections');
});

test('with no recipient the derived agent is the one waited on, and none means nobody waits',()=>{
 const m=said('m',T0);
 assert.deepEqual(ids(run([m],[])),[],'no derived agent');
 assert.deepEqual(run([m],[],{derive:claude}).map(a=>[a.id,a.persona]),[['m','claude']]);
 assert.deepEqual(ids(run([m],[post('p',T0+1)],{derive:claude})),[]);
 assert.deepEqual(ids(run([said('o',T0,{to:'owner'})],[],{derive:claude})),[],'a message to himself is nobody\'s to answer');
 const seen=[];run([said('x',T0,{to:'agent:codex'}),m],[],{derive:x=>{seen.push(x.id);return{persona:'claude'};}});
 assert.deepEqual(seen,['m'],'a recipient that is written is not derived');
});

test('a withdrawn message waits for nobody',()=>{
 assert.deepEqual(ids(run([said('m',T0,{to:'agent:claude',withdrawnAt:T0+5})],[])),[]);
});

test('a moved message waits on its new task, where the answer must come',()=>{
 const moved=said('m',T0,{to:'agent:claude',taskId:'new'});
 assert.deepEqual(ids(run([moved],[post('p',T0+1,'claude',{taskId:'t'})])),['m']);
 assert.deepEqual(ids(run([moved],[post('p',T0+1,'claude',{taskId:'new'})])),[]);
});

test('the owner dismisses it, and only that message',()=>{
 const list=[said('m',T0,{to:'agent:claude'}),said('n',T0+1,{to:'agent:claude'})];
 assert.deepEqual(ids(awaitingMessages({owner:list,posts:[],dismissed:[{message:'m',at:T0+MIN}],derive:none})),['n']);
});

test('escalation: a lapsed lease, silence for 15 minutes, or a connection that is not listening; a working sign holds it back',()=>{
 const a={id:'m',taskId:'t',createdAt:T0,persona:'claude'},at=(ms,ctx={})=>escalation(a,{now:T0+ms,working:null,listening:undefined,...ctx});
 assert.equal(AWAITING_ESCALATE_MS,15*MIN);
 assert.equal(at(14*MIN),null);assert.equal(at(15*MIN),'silent');
 assert.equal(at(MIN,{working:{state:'stopped',until:T0+MIN}}),'stopped','the lease lapsed without a reply');
 assert.equal(at(MIN,{working:{state:'stopped',until:T0-MIN}}),null,'a lease that lapsed before the message is not its');
 assert.equal(at(60*MIN,{working:{state:'working'}}),null,'it said it is working on it');
 assert.equal(at(MIN,{listening:false}),'not-listening','at once');
 assert.equal(at(MIN,{listening:true}),null);
 assert.equal(at(MIN,{listening:false,working:{state:'working'}}),null,'a working sign beats the health');
 assert.equal(at(20*MIN,{listening:true,working:{state:'stopped',until:T0+10*MIN}}),'stopped');
});

test('› goes to an unanswered message only where he can put it right: never for one merely slow, once for a connection not listening',()=>{
 const i=(taskId,reason,extra={})=>({taskId,persona:'claude',gid:'g1',reason,...extra});
 assert.deepEqual(needsHim([i('a',null),i('b','silent'),i('c','not-listening'),i('d','not-listening'),i('e','not-listening',{gid:'g2'}),i('f','stopped'),i('g','stopped'),i('h','unanswered')]).map(x=>x.taskId),['c','e','f','g','h']);
});

test('dismissals are an additive stored mark behind their own feature, one per message, merged by the later',()=>{
 assert.ok(model.WORKSPACE_FEATURES.includes('awaiting-dismissals-v1'));
 const w=model.workspace('empty');
 assert.equal(model.workspaceFeatures(w).includes('awaiting-dismissals-v1'),false,'a workspace that never dismisses never gains the requirement');
 assert.equal(dismissAwaiting(w,'m',T0),true);
 assert.deepEqual(w.awaitingDismissals,[{message:'m',at:T0}]);
 assert.ok(w.requiredFeatures.includes('awaiting-dismissals-v1'));model.validate(w);
 assert.equal(dismissAwaiting(w,'m',T0+1),false,'already dismissed');
 for(const bad of[[{message:'m',at:T0},{message:'m',at:T0+1}],[{message:'',at:T0}],[{message:'m'}],[{message:'m',at:T0,extra:1}],'no'])assert.throws(()=>validateDismissals({awaitingDismissals:bad}),/dismiss/i);
 const older=structuredClone(w);older.requiredFeatures=older.requiredFeatures.filter(f=>f!=='awaiting-dismissals-v1');
 assert.throws(()=>model.validate(older),/feature declaration is missing|Unsupported workspace requirements/);
 const base=model.workspace('empty'),mk=at=>{const x=structuredClone(base);dismissAwaiting(x,'m',at);return x;};
 const settled=[],m=mergeWorkspaces(base,mk(T0),mk(T0+9),model.validate,undefined,[],settled);
 assert.ok(m.workspace,m.cannot);assert.deepEqual(m.workspace.awaitingDismissals,[{message:'m',at:T0+9}]);assert.deepEqual(settled,[]);
});
