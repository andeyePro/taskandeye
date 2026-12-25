import{test}from'node:test';import assert from'node:assert/strict';
const{agentAnswered,leaseLive,leaseStates,observeLeases,tokensSpent,trackSpans,workingState,REPLY_GRACE_MS,WORKING_MS}=await import('../.test-output/agent-working.mjs');
const T0=Date.parse('2026-11-09T10:42:00Z'),lease=(until,task='a')=>({task,agent:'claude',until});
const{nextStatusAsk}=await import('../.test-output/status-asks.mjs');

test('a lease seen live is working; renewals continue its span; a new lease after a lapse starts another',()=>{
 let spans=observeLeases(new Map(),[lease(T0+WORKING_MS)],T0);
 assert.deepEqual(spans.get('a'),{agent:'claude',since:T0,until:T0+WORKING_MS});
 spans=observeLeases(spans,[lease(T0+30*60000+WORKING_MS)],T0+30*60000);
 assert.deepEqual(spans.get('a'),{agent:'claude',since:T0,until:T0+30*60000+WORKING_MS},'renewed before it lapsed');
 const lapsed=spans.get('a').until;
 spans=observeLeases(spans,[lease(lapsed+60000+WORKING_MS)],lapsed+60000);
 assert.equal(spans.get('a').since,lapsed+60000,'taken again after it lapsed');
 const late=observeLeases(new Map(),[lease(T0+WORKING_MS)],T0+20*60000);
 assert.equal(late.get('a').since,T0+20*60000,'a device that looks late dates the span from when it first saw the lease: its end is the ETA, not a fixed window');
});
test('working while live; stopped once it lapses without a reply; nothing after a reply, a release or the owner\'s next message',()=>{
 const span={agent:'claude',since:T0,until:T0+WORKING_MS},now=T0+10*60000,end=span.until;
 assert.equal(workingState(span,true,[],now).state,'working');
 assert.deepEqual(workingState(span,false,[],end+REPLY_GRACE_MS),{state:'stopped',...span});
 assert.equal(workingState(span,false,[],end+REPLY_GRACE_MS+1).state,'stopped','it stays until something answers it');
 assert.equal(workingState(span,true,[{at:T0+5*60000,agent:true}],now),null,'replied');
 assert.equal(workingState(span,false,[{at:end-1,agent:true}],end),null,'replied before it lapsed');
 assert.equal(workingState(span,false,[{at:end+5,agent:true}],end+9),null,'replied after it lapsed');
 assert.equal(workingState(span,false,[],now),null,'released before it lapsed');
 assert.equal(workingState(span,false,[{at:end+5,agent:false}],end+9),null,'the owner wrote again');
 assert.equal(workingState(span,true,[{at:T0+5*60000,agent:false}],now).state,'working','the owner writing meanwhile changes nothing');
 assert.equal(workingState(undefined,true,[],now),null);
});

test('a lapse reads stopped only after the grace with no reply landed or queued; a reply landing later clears it',()=>{
 const span={agent:'claude',since:T0,until:T0+WORKING_MS},end=span.until,after=end+REPLY_GRACE_MS;
 assert.equal(workingState(span,false,[{at:end-1000,agent:true}],after+1),null,'a reply sent before the end');
 assert.equal(workingState(span,false,[],end+1000),null,'inside the grace nothing is said yet');
 assert.equal(workingState(span,false,[{at:end+30000,agent:true}],end+40000),null,'a reply within the grace after the end');
 assert.equal(workingState(span,false,[],end+1000,true),null);
 assert.equal(workingState(span,false,[],after+1,true),null,'a reply still queued from the agent holds the notice back');
 assert.deepEqual(workingState(span,false,[],after),{state:'stopped',...span},'no reply in the window: the notice is real');
 assert.equal(workingState(span,false,[{at:after+5000,agent:true}],after+6000),null,'a reply landing after the notice clears it');
 assert.equal(workingState({...span,gid:'g1'},false,[],after).gid,'g1','the connection that held it is kept, to name it');
});

test('the tokens an agent at work has spent: its own grant’s on the task, or every agent’s where the grant is not known',()=>{
 const spent=[{task:'a',gid:'g1',tokens:1200},{task:'a',gid:'g2',tokens:30},{task:'b',gid:'g1',tokens:999}];
 assert.equal(tokensSpent(spent,'a','g1'),1200);assert.equal(tokensSpent(spent,'a','g2'),30);
 assert.equal(tokensSpent(spent,'a'),1230,'an older service names no grant');
 assert.equal(tokensSpent(spent,'c','g1'),0,'nothing recorded shows nothing');assert.equal(tokensSpent([],'a'),0);
});

test('a redraw follows whether each lease is live, not each renewal: one renewed after it lapsed here redraws',()=>{
 const now=T0+1000,shown=JSON.stringify(leaseStates([{...lease(T0+5000),gid:'g1'}],now));
 assert.equal(JSON.stringify(leaseStates([{...lease(T0+9000),gid:'g1'}],now)),shown,'renewing a live lease changes nothing');
 const lapsed=JSON.stringify(leaseStates([lease(T0+500)],now));
 assert.notEqual(JSON.stringify(leaseStates([lease(T0+90000)],now)),lapsed,'renewed after it lapsed here: live again');
 assert.deepEqual(leaseStates([{...lease(T0+5000),gid:'g1'}],now),[{task:'a',agent:'claude',gid:'g1',live:true}]);
});

test('a lease belongs to its connection: only a reply from that connection ends it, and another connection’s lease starts its own span',()=>{
 const span={agent:'claude',since:T0,until:T0+WORKING_MS,gid:'g1'},now=T0+10*60000,end=span.until,at=T0+5*60000;
 assert.equal(workingState(span,true,[{at,agent:true,gid:'g2'}],now).state,'working','the other Claude replied; this one is still at work');
 assert.equal(workingState(span,true,[{at,agent:true,gid:'g1'}],now),null,'its own reply ends it');
 assert.equal(workingState(span,true,[{at,agent:true}],now),null,'a reply that names no connection counts, as before');
 assert.equal(workingState(span,false,[{at:end+5,agent:true,gid:'g2'}],end+REPLY_GRACE_MS+1).state,'stopped','the other Claude’s later reply does not clear its stop');
 assert.equal(workingState(span,false,[{at:end+5,agent:true,gid:'g1'}],end+REPLY_GRACE_MS+1),null);
 assert.equal(workingState({...span,gid:undefined},true,[{at,agent:true,gid:'g2'}],now),null,'a lease with no connection known is ended by any agent, as before');
 const spans=observeLeases(new Map(),[{...lease(T0+WORKING_MS),gid:'g1'}],T0);
 assert.equal(observeLeases(spans,[{...lease(T0+WORKING_MS),gid:'g1'}],T0+60000).get('a').since,T0,'the same connection renewing continues its span');
 assert.deepEqual(observeLeases(spans,[{...lease(T0+WORKING_MS),gid:'g2'}],T0+60000).get('a'),{agent:'claude',since:T0+60000,until:T0+WORKING_MS,gid:'g2'},'another connection’s lease is its own span');
});

test('a lease shows while its connection is alive and before its end, whatever its length, and not once the connection stops listening',()=>{
 const l={until:T0+8*3600000};
 assert.equal(leaseLive(l,{listening:true},T0+3*3600000),true,'hours of work with no ETA given, the connection still listening');
 assert.equal(leaseLive(l,{listening:true},T0+90*60000),true,'an ETA of 25 minutes long passed changes nothing');
 assert.equal(leaseLive(l,{listening:false},T0+60000),false,'the connection is not listening');
 assert.equal(leaseLive(l,undefined,T0+60000),true,'a connection nothing is known of counts as alive');
 assert.equal(leaseLive(l,{listening:true},l.until),false,'the cap ends it');
 assert.equal(leaseLive(undefined,{listening:true},T0),false);
 const span={agent:'claude',since:T0,until:l.until};
 assert.equal(workingState(span,false,[],T0+3*3600000),null,'not live and not lapsed: nothing is said of it');
 assert.equal(workingState(span,leaseLive(l,{listening:true},T0+3*3600000),[{at:T0+3*3600000-1,agent:true}],T0+3*3600000),null,'an answer ends it');
});

test('a lease first seen after the connection’s contact was read is not judged by that read',()=>{
 const l={until:T0+8*3600000},stale={listening:false,read:T0};
 assert.equal(leaseLive(l,stale,T0+5000,T0+4000),true,'taken after the read');
 assert.equal(leaseLive(l,stale,T0+60000,T0-1000),false,'seen before the read, which says not listening');
 assert.equal(leaseLive(l,{listening:false},T0+5000,T0+4000),false,'no read time: judged');
});

test('Task&I’s background ask is made once per step: the wait that delivers it, the reply and done:true never re-arm it',()=>{
 const M=60000,RING=8*3600000,s0=T0+5000,msgs=[{at:T0,agent:false,id:'q'}],read=()=>msgs;
 const state=(spans,leases,now)=>{const span=spans.get('a');return span?workingState(span,leases.some(l=>l.until>now),msgs,now):null;};
 let leases=[lease(s0+RING)],spans=trackSpans(new Map(),leases,read,s0);
 assert.equal(state(spans,leases,s0).state,'working');
 const ask=nextStatusAsk(T0,undefined,undefined,10);
 assert.equal(ask,T0+10*M,'asked 10 minutes after the owner’s message');
 spans=trackSpans(spans,leases,read,ask+2000);
 assert.equal(state(spans,leases,ask+2000).state,'working','the ask changes nothing in the ring');
 msgs.push({at:ask+25000,agent:true});
 for(const now of [ask+26000,ask+32000,ask+16*M]){
  spans=trackSpans(spans,leases,read,now);
  assert.equal(state(spans,leases,now),null,`answered: no ring and no new span at +${(now-ask)/1000}s`);
 }
 assert.equal(agentAnswered(msgs),true,'the agent has posted since the owner last wrote: Task&I asks nothing');
 // done:true releases the lease: the span goes.
 leases=[];spans=trackSpans(spans,leases,read,ask+17*M);
 assert.equal(spans.has('a'),false,'released');
 const later=ask+18*M;leases=[lease(later+RING)];msgs.push({at:later,agent:false,id:'q2'});
 spans=trackSpans(spans,leases,read,later+3000);
 assert.equal(agentAnswered(msgs),false);
 assert.equal(state(spans,leases,later+3000).state,'working');
 assert.equal(nextStatusAsk(later,undefined,undefined,10),later+10*M,'counted afresh from the new message');
});

test('a reply ends a ring whose lease is still held; the owner writing after it starts the next ring from that message',()=>{
 const RING=8*3600000,l=[lease(T0+RING)],msgs=[{at:T0-1000,agent:false}],read=()=>msgs;
 let spans=trackSpans(new Map(),l,read,T0);
 msgs.push({at:T0+60000,agent:true});
 spans=trackSpans(spans,l,read,T0+61000);spans=trackSpans(spans,l,read,T0+120000);
 assert.equal(spans.get('a').since,T0,'kept while the lease is held, not started afresh');
 assert.equal(workingState(spans.get('a'),true,msgs,T0+120000),null);
 msgs.push({at:T0+180000,agent:false});
 assert.deepEqual(workingState(spans.get('a'),true,msgs,T0+190000),{state:'working',agent:'claude',since:T0+180000,until:T0+RING},'working since the owner wrote again');
 msgs.push({at:T0+200000,agent:true});
 assert.equal(workingState(spans.get('a'),true,msgs,T0+210000),null,'answered again');
});

test('agentAnswered: an agent post after the owner\'s last message; an "ETA?" of his is his own question',()=>{
 assert.equal(agentAnswered([]),false);
 assert.equal(agentAnswered([{at:1,agent:false},{at:2,agent:true}]),true);
 assert.equal(agentAnswered([{at:1,agent:false},{at:2,agent:true},{at:3,agent:false}]),false);
 assert.equal(agentAnswered([{at:1,agent:false}],[2]),true,'a Deny checked, or a no-reply, since the owner wrote: nothing to ask');
 assert.equal(agentAnswered([{at:1,agent:false},{at:3,agent:false}],[2]),false,'the owner wrote again after the receipt');
});

test('a service that keeps lapsed leases says alike on every device which agent stopped, a page closed throughout included',()=>{
 const now=10*3600000,read=()=>[{at:now-90*60000,agent:false}],since=now-80*60000,until=now-30*60000,lapsed={read:now,leases:[{task:'t',agent:'claude',gid:'g',since,until}]};
 const watched=trackSpans(new Map([['t',{agent:'claude',since:since+5000,until}],['released',{agent:'claude',since,until}]]),[],read,now,undefined,lapsed),closed=trackSpans(new Map(),[],read,now,undefined,lapsed);
 assert.deepEqual([...watched],[...closed]);assert.equal(workingState(closed.get('t'),false,read(),now).state,'stopped');
 assert.deepEqual([...trackSpans(new Map([['t',{agent:'claude',since,until}]]),[],read,now,undefined,{read:until-1000,leases:[]}).keys()],['t']);
 assert.equal(trackSpans(new Map(),[],()=>[{at:since+1000,agent:true}],now,undefined,lapsed).size,0);
});
