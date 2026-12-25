import{test}from'node:test';import assert from'node:assert/strict';
const L=await import('../.test-output/message-lifecycle.mjs');
const{openMessages,ownerClosed,expectsReply,noReplyNeeded,sameParty,closedContext,escalation,readKey,AWAITING_RELEASE_AT,AWAITING_ESCALATE_MS,AWAITING_ESCALATE_LIVE_MS}=L;

const T0=AWAITING_RELEASE_AT+3600000,MIN=60000;
const said=(id,at,extra={})=>({id,taskId:'t',replyTo:null,createdAt:at,text:`Invented ${id}`,to:'agent:claude',...extra});
const post=(id,at,extra={})=>({id,taskId:'t',createdAt:at,persona:'claude',...extra});
const run=(owner,posts=[],extra={})=>openMessages({owner,posts,dismissed:[],derive:()=>null,...extra});
const ids=list=>list.map(a=>a.id);

test('a post that names a message closes that one only: an interim post and an unrelated one close nothing',()=>{
 const a=said('a',T0),b=said('b',T0+MIN);
 assert.deepEqual(ids(run([a,b],[post('p',T0+5*MIN,{answers:['a']})])),['b']);
 assert.deepEqual(ids(run([a,b],[post('p',T0+5*MIN,{answers:[]})])),['a','b'],'an interim post (answers: []) clears nothing');
 assert.deepEqual(ids(run([a,b],[post('p',T0+5*MIN,{answers:['elsewhere']})])),['a','b'],'a post answering another message clears neither');
 assert.deepEqual(ids(run([a],[post('p',T0+5*MIN,{answers:['a'],taskId:'other'})])),[],'it clears the message it names wherever the post sits (a moved conversation)');
 assert.deepEqual(ids(run([a],[post('p',T0-1,{answers:['a']})])),['a'],'a post older than the message cannot have answered it');
});

test('a message sent while the agent posts about something else, or sent offline and synced late, is not answered by that post',()=>{
 const m=said('m',T0+2*MIN);
 assert.deepEqual(ids(run([m],[post('p',T0+3*MIN,{sentAt:T0+MIN})])),['m'],'legacy post: judged by when the agent sent it');
 assert.deepEqual(ids(run([m],[post('p',T0+3*MIN,{sentAt:T0+2.5*MIN})])),[],'sent after the message: answers it (today\'s rule)');
 assert.deepEqual(ids(run([m],[post('p',T0+3*MIN)])),[],'with no sent time, the time it was applied is used (today\'s rule)');
});

test('a post from an agent that predates answers keeps today\'s rule: any later post of that connection on the task',()=>{
 const m=said('m',T0);
 assert.deepEqual(ids(run([m],[post('p',T0+1)])),[]);
 assert.deepEqual(ids(run([m],[post('p',T0)])),['m']);
 assert.deepEqual(ids(run([m],[post('p',T0+1,{taskId:'other'})])),['m']);
 assert.deepEqual(ids(run([m],[post('p',T0+1,{persona:'codex'})])),['m']);
});

test('matching is by connection, the same everywhere',()=>{
 assert.equal(sameParty({persona:'claude'},{persona:'claude',gid:'g1'}),true,'a message to the persona is answered by any of its connections');
 assert.equal(sameParty({persona:'claude',gid:'g1'},{persona:'claude'}),true,'a post kept in the workspace names no connection and counts');
 assert.equal(sameParty({persona:'claude',gid:'g1'},{persona:'claude',gid:'g2'}),false,'another connection of the persona is not the one asked');
 assert.equal(sameParty({persona:'claude',gid:'g1'},{persona:'codex',gid:'g1'}),false);
 const m=said('m',T0,{to:'agent:claude#g1'});
 assert.deepEqual(ids(run([m],[post('p',T0+1,{gid:'g2'})])),['m'],'a post of another connection that names nothing is not its answer');
 assert.deepEqual(ids(run([m],[post('p',T0+1,{gid:'g1',answers:['m']})])),[]);
});

test('a post that names a message answers it from any connection of the persona',()=>{
 const m=said('m',T0,{to:'agent:claude#g1'});
 assert.deepEqual(ids(run([m],[post('p',T0+1,{gid:'g2',answers:['m']})])),[]);
 assert.deepEqual(ids(run([m],[post('p',T0+1,{answers:['m']})])),[]);
 assert.deepEqual(ids(run([m],[post('p',T0+1,{persona:'codex',gid:'g2',answers:['m']})])),['m'],'another persona does not answer for it');
 assert.deepEqual(ids(run([said('m',T0,{to:'agent:claude#g1',editedAt:T0+5})],[post('p',T0+1,{gid:'g2',answers:['m']})])),['m'],'an edit after the answer opens it again');
});

test('a no_reply receipt closes a message without a post; one from another agent does not',()=>{
 const m=said('m',T0);
 assert.deepEqual(ids(run([m],[],{receipts:[{message:'m',agent:'claude',at:T0+MIN}]})),[]);
 assert.deepEqual(ids(run([m],[],{receipts:[{message:'m',agent:'codex',at:T0+MIN}]})),['m']);
});

test('what dismisses a message: dismissal, withdrawal, a note to himself, the task or the conversation done',()=>{
 const m=said('m',T0),items=[{id:'m',taskId:'t',replyTo:null,createdAt:T0}];
 assert.deepEqual(ids(run([m],[],{dismissed:[{message:'m'}]})),[]);
 assert.deepEqual(ids(run([{...m,withdrawnAt:T0+1}])),[]);
 assert.deepEqual(ids(run([{...m,to:'owner'}])),[]);
 const taskDone=closedContext({closedTasks:new Set(['t']),items,marks:[]});
 assert.deepEqual(ids(run([m],[],{closed:taskDone})),[],'done or archived task');
 const threadDone=closedContext({closedTasks:new Set(),items,marks:[{taskId:'t',rootId:'m',at:T0+MIN}]});
 assert.deepEqual(ids(run([m],[],{closed:threadDone})),[],'Done conversation');
 const reopened=closedContext({closedTasks:new Set(),items:[...items,{id:'later',taskId:'t',replyTo:'m',createdAt:T0+2*MIN}],marks:[{taskId:'t',rootId:'m',at:T0+MIN}]});
 assert.deepEqual(ids(run([m],[],{closed:reopened})),['m'],'a later reply reopens a done conversation');
 const under=closedContext({closedTasks:new Set(),items:[...items,{id:'r',taskId:'t',replyTo:'m',createdAt:T0+MIN}],marks:[{taskId:'t',rootId:'m',at:T0+5*MIN}]});
 assert.deepEqual(ids(run([m,said('r',T0+MIN,{replyTo:'m'})],[],{closed:under})),[],'a reply inside a done conversation is closed with it');
});

test('only a message that asks or instructs expects a reply, and nothing from before the awaiting release does',()=>{
 const open=list=>list.map(m=>[m.id,m.expects]);
 assert.deepEqual(open(run([said('a',T0),said('b',T0,{needsReply:false}),said('old',AWAITING_RELEASE_AT-1),said('deny',T0,{text:'Deny: it is fine'})])),[['old',false],['a',true],['b',false],['deny',false]]);
 assert.equal(expectsReply(said('x',AWAITING_RELEASE_AT)),true);
 assert.equal(expectsReply(said('x',AWAITING_RELEASE_AT-1)),false);
 assert.equal(run([said('deny',T0,{text:'Deny: it'})])[0].deny,true,'a Deny is open for the agent to check, though the owner awaits nothing');
});

test('editing a sent message opens it again at the new revision, and the agent reads the new revision as new',()=>{
 const m=said('m',T0,{revision:'m'}),edit={...m,editedAt:T0+10*MIN,revision:'rev2'};
 assert.deepEqual(ids(run([m],[post('p',T0+MIN,{answers:['m']})])),[]);
 const again=run([edit],[post('p',T0+MIN,{answers:['m']})]);
 assert.deepEqual(ids(again),['m'],'an answer from before the edit does not cover it');
 assert.equal(again[0].revision,'rev2');
 assert.deepEqual(ids(run([edit],[post('p',T0+11*MIN,{answers:['m']})])),[],'an answer after the edit does');
 assert.deepEqual(ids(run([edit],[post('p',T0+11*MIN,{answers:['m'],sentAt:T0+9*MIN})])),['m'],'one sent before it and applied after does not');
 assert.deepEqual(ids(run([edit],[],{receipts:[{message:'m',agent:'claude',at:T0+MIN}]})),['m'],'so does a no_reply, but only one after the edit');
 assert.notEqual(readKey({id:'m',revision:'m'}),readKey({id:'m',revision:'rev2'}));
 assert.equal(readKey({id:'m',revision:'m'}),'m','an unedited message keeps the key old agents stored');
});

test('the composer expects no reply for a note to himself, Deny and a plain acknowledgement after a post that asked nothing',()=>{
 const asked={agent:true,text:'Which layout?'},told={agent:true,text:'Done: the layout is in place.'};
 const to=(text,previous=told,recipient='agent:claude')=>noReplyNeeded({to:recipient,text,previous});
 assert.equal(to('Remember this',null,'owner'),true);
 assert.equal(to('Deny: no',null),true);
 for(const thanks of ['Thanks','Thanks, great','ok','Great, thank you','Perfect.','Thanks, that works','\u{1F44D}'])assert.equal(to(thanks),true,thanks);
 // A short instruction is never taken for thanks: saved as needing no reply it would never be rung to the agent.
 for(const told of ['Delete my huge stack trace','Ship it','Revert that','Do it','Stop','No','Thanks, now deploy','Ok delete the branch','Good, merge it','Fix the footer'])assert.equal(to(told),false,told);
 assert.equal(to('Thanks, great',asked),false,'it answers a question');
 assert.equal(to('Thanks, why?'),false,'it asks');
 assert.equal(to('Now please move all of the open tasks under the new project'),false);
 assert.equal(to('Thanks',{agent:false,text:'Hello'}),false,'it follows his own message');
 assert.equal(to('Thanks',null),false);
 assert.equal(noReplyNeeded({to:undefined,text:'Thanks',previous:told}),false,'no agent is addressed');
});
test('a task done closes what was written on it before, not an instruction written on it afterwards',()=>{
 const m=said('m',T0),after=said('after',T0+10*MIN),items=[m,after].map(x=>({id:x.id,taskId:'t',replyTo:null,createdAt:x.createdAt}));
 const closed=closedContext({closedTasks:new Map([['t',T0+5*MIN]]),items,marks:[]});
 assert.deepEqual([closed({id:'m',taskId:'t',createdAt:T0}),closed({id:'after',taskId:'t',createdAt:T0+10*MIN})],[true,false]);
 assert.equal(closed({id:'m',taskId:'t',createdAt:T0,editedAt:T0+6*MIN}),false,'edited after the task closed, it is open again');
 assert.equal(closedContext({closedTasks:new Map([['t',Infinity]]),items,marks:[]})({id:'after',taskId:'t',createdAt:T0+10*MIN}),true,'a close with no time closes all');
 assert.equal(closed({id:'x',taskId:'other',createdAt:T0}),false);
});

test('escalation holds until the first full read, counts a busy agent as alive, and is quicker when he is watching',()=>{
 const a={createdAt:T0},ctx={now:T0+MIN,working:null,listening:undefined};
 assert.equal(escalation(a,{...ctx,listening:false,ready:false}),null,'nothing is judged before the first full read');
 assert.equal(escalation(a,{...ctx,listening:false,ready:true}),'not-listening');
 assert.equal(escalation(a,{...ctx,listening:false,busy:true,ready:true}),null,'busy on another task is alive, not deaf');
 assert.equal(escalation(a,{...ctx,now:T0+AWAITING_ESCALATE_MS,listening:true,busy:true}),'silent','but silence is still silence');
 assert.equal(escalation(a,{...ctx,now:T0+AWAITING_ESCALATE_LIVE_MS}),null,'away: 15 minutes');
 assert.equal(escalation({...a,live:true},{...ctx,now:T0+AWAITING_ESCALATE_LIVE_MS}),'silent','watching: 3 minutes');
 assert.equal(AWAITING_ESCALATE_LIVE_MS,3*MIN);assert.equal(AWAITING_ESCALATE_MS,15*MIN);
 assert.equal(escalation(a,{...ctx,working:{state:'working'},listening:false}),null,'a live lease on this task holds it back');
 assert.equal(escalation(a,{...ctx,working:{state:'stopped',until:T0+MIN}}),'stopped');
});

test('only the owner closing a task closes what he asked on it: an agent\'s close, abandon or archive does not',()=>{
 const closed=new Map([['mine',T0],['theirs',T0],['again',T0+2*MIN],['old',Infinity]]);
 const acts=[{kind:'close',task:'theirs',at:T0},{kind:'archive',task:'again',at:T0+MIN},{kind:'update_task',task:'mine',at:T0},{kind:'abandon',task:'old',at:T0}];
 assert.deepEqual([...ownerClosed(closed,acts).keys()],['mine','again','old'],'the agent\'s own close is left out; one he closed again later, and one with no time, stay');
 const shut=closedContext({closedTasks:ownerClosed(new Map([['t',T0+MIN]]),[{kind:'close',task:'t',at:T0+MIN}]),items:[],marks:[]});
 assert.deepEqual(ids(run([said('m',T0)],[],{closed:shut})),['m'],'the agent closing the task leaves the message waiting');
 assert.deepEqual(ids(run([said('m',T0)],[],{closed:closedContext({closedTasks:new Map([['t',T0+MIN]]),items:[],marks:[]})})),[],'his closing clears it');
});
