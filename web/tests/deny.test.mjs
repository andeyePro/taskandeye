process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
globalThis.localStorage={getItem:()=>null,setItem(){}};
const model=await import('../.test-output/model.mjs');
const d=await import('../.test-output/deny-checks.mjs');
const{agrees,emptyDeny,isDeny,markDeny}=await import('../.test-output/message-intent.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{markRead}=await import('../.test-output/read-marks.mjs');
const nav=await import('../.test-output/priority-navigation.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const H=3600000,D=24*H,NOW=Date.UTC(2027,1,10,9);
const seen={base:-Infinity,tasks:new Map()},talk=(replies=[])=>({replies,marks:[],seen});
function setup(text='Deny: the invented venue is booked',extra={}){
 const w=model.workspace('empty'),t=model.newTask('Invented venue',null);w.tasks=[t];
 w.messages=[{id:'d',taskId:t.id,author:'local',model:null,createdAt:NOW,text,replyTo:null,to:'agent:claude',needsReply:false,...extra}];
 model.declareFeatures(w);model.validate(w);return{w,t};
}
const offer=(w,now,c=talk())=>nav.nextCandidates(core,structuredClone(w),[],now,0,2,new Set(),undefined,c,null);
const wait=(w,t,now,c=talk())=>nav.nextWaits(core,structuredClone(w),[],now,0,new Set(),undefined,c,null).get(t.id);
const line=(w,now,c)=>{const o=offer(w,now,c);return o.length?nav.nextReasonText(o[0],now,'en-GB'):null;};
const tick=(w,at=NOW+H)=>{d.recordDenyCheck(w,{message:'d',agent:'claude',at,reason:'Invented reason'});return w;};

test('the mark writes and takes away the words it stands for, and typing them turns it on',()=>{
 assert.equal(markDeny('the venue is booked',true),'Deny: the venue is booked');
 assert.equal(markDeny('Deny: the venue is booked',true),'Deny: the venue is booked');
 assert.equal(markDeny('Deny: the venue is booked',false),'the venue is booked');
 assert.equal(markDeny('deny if there is more',false),'if there is more');
 for(const t of['the venue is booked','','  spaced'])assert.equal(isDeny(markDeny(t,true)),true,t);
 assert.equal(markDeny('> Invented quote\n\nthe venue is booked',true),'> Invented quote\n\nDeny: the venue is booked');
 assert.equal(emptyDeny('Deny: '),true);assert.equal(emptyDeny(markDeny('',true)),true);assert.equal(emptyDeny('Deny: x'),false);assert.equal(emptyDeny('hello'),false);
});
test('an answer that only agrees is told from one that says it is wrong',()=>{
 for(const t of['Right: it is booked','Right.','**Correct**, it is','Agreed','That’s right, nothing more','You’re right.','Nothing to deny','Nothing for you to do here now','Nothing else for you','I don’t deny it','Not denied','✓ Confirmed'])assert.equal(agrees(t),true,t);
 for(const t of['It was never booked','Right now task Z is open','Yes, it needs you before Friday','No: the fee is missing','Wrong: step Z is missing','Correct the link first','Checked: two are missing','Nothing was booked'])assert.equal(agrees(t),false,t);
});
test('sent, a Deny leaves the task open and out of Next; ticked, it stays out',()=>{
 const{w,t}=setup();
 assert.deepEqual([offer(w,NOW+H).length,wait(w,t,NOW+H),w.tasks[0].state],[0,'deny','open']);
 tick(w);assert.deepEqual([offer(w,NOW+30*D).length,wait(w,t,NOW+30*D)],[0,'deny']);
 assert.equal(nav.emptyNextMessage(w,new Map([[t.id,'deny']])),'Nothing needs you right now.');
 // A new message, or the conversation marked done, ends it.
 const more=structuredClone(w);more.messages.push({...w.messages[0],id:'m',createdAt:NOW+2*H,text:'Invented note to self',to:'owner'});
 assert.equal(offer(more,NOW+3*H).length,1);
 const done=structuredClone(w);done.threadsDone=[{taskId:t.id,rootId:'d',at:NOW+2*H,author:'local'}];assert.equal(offer(done,NOW+3*H).length,1);
});
test('wrong, the agent\'s reply brings Next to it, read or not; a later post about something else does not undo a tick',()=>{
 const{w,t}=setup(),reply=(extra)=>({id:'r',taskId:t.id,replyTo:null,createdAt:NOW+2*H,own:false,author:'Claude',text:'It was never booked',...extra});
 assert.match(line(w,NOW+3*H,talk([reply({answers:['d']})])),/^Claude says your Deny is wrong/);
 assert.match(line(w,NOW+3*H,talk([reply({answers:[]})])),/^Claude says your Deny is wrong/,'one that names nothing, before any tick');
 const c={...talk([reply({answers:['d']})]),seen:{base:-Infinity,tasks:new Map([[t.id,NOW+3*H]])}};
 assert.match(line(w,NOW+3*H,c),/^Claude says your Deny is wrong/);
 tick(w);
 assert.match(line(w,NOW+3*H,talk([reply({answers:['d']})])),/^Claude says your Deny is wrong/,'found wrong after the tick');
 assert.doesNotMatch(line(w,NOW+3*H,talk([reply({answers:['x']})]))??'',/Deny is wrong/);
 assert.equal(offer(w,NOW+3*H,talk([reply({answers:[]})])).length,0,'a progress note after the tick');
 assert.equal(d.denyState(w,w.messages[0],[],NOW+3*H).state,'checked');
});
test('nobody checks it: after two hours Next brings him to it, and once he has seen that, not again, on any device',()=>{
 const{w,t}=setup(),late=NOW+d.DENY_RETURN_MS;
 assert.equal(offer(w,late-1).length,0);assert.match(line(w,late),/^Nobody checked this/);
 const read=structuredClone(w);markRead(read,'owner',t.id,NOW+H);assert.match(line(read,late),/^Nobody checked this/,'seen before it was late');
 markRead(read,'owner',t.id,late);model.validate(read);
 assert.deepEqual([offer(read,late+D).length,wait(read,t,late+D)],[0,'deny']);
 // This device's own record says the same, and is kept.
 const agents=nav.agentItems(w,[]);assert.deepEqual(nav.pruneSeen({base:0,replies:false,tasks:{[t.id]:late}},agents,true).tasks,{[t.id]:late});
});
test('a resting task comes back for what happened since: its start, or a deadline that has got close',()=>{
 let{w,t}=setup();tick(w);w.tasks[0].holdUntil=NOW+5*D;
 assert.equal(wait(w,t,NOW+2*D),'held');assert.equal(offer(w,NOW+5*D).length,1,'its start has come');
 ({w,t}=setup());tick(w);
 w.tasks[0].due=NOW+10*D;assert.equal(offer(w,NOW+2*D).length,0);assert.equal(offer(w,NOW+10*D-H/3).length,1,'close now');
 ({w,t}=setup());tick(w);w.tasks[0].due=NOW+H+60000*10;assert.equal(offer(w,NOW+H+60000*5).length,0,'it was as close when he said so');assert.equal(offer(w,NOW+5*H).length,1,'passed since');
});
test('only a message sent to an agent is a Deny: a note to himself, or one with no recipient, keeps its task in Next',()=>{
 for(const to of['owner',undefined]){
  const{w,t}=setup('Deny: the invented venue is booked',{to});if(to===undefined){delete w.messages[0].to;delete w.messages[0].needsReply;}model.validate(w);
  for(const at of[NOW+H,NOW+3*H,NOW+30*D]){assert.deepEqual([offer(w,at).length,wait(w,t,at)],[1,undefined],`${to} ${at-NOW}`);assert.doesNotMatch(line(w,at),/Nobody checked|Deny/);}
  assert.equal(nav.agentItems(w,[]).get(t.id).length,0);
  w.messages[0].checkAgain={at:NOW+D};assert.deepEqual(d.dueAgain(w,NOW+2*D),[]);
 }
 const{w,t}=setup();assert.equal(wait(w,t,NOW+H),'deny');w.messages[0].to='owner';assert.equal(offer(w,NOW+H).length,1);w.messages[0].to='agent:claude#invented-grant';assert.equal(wait(w,t,NOW+H),'deny');
});
test('an edited Deny is a new statement: the old tick does not stand, and it can be ticked again',()=>{
 const{w}=setup();tick(w);w.messages[0].revisions=[{id:'d2',author:'local',model:null,createdAt:NOW+2*H,text:'Deny: another invented venue is booked'}];model.validate(w);
 assert.equal(d.denyState(w,w.messages[0],[],NOW+3*H).state,'unchecked');
 assert.equal(d.recordDenyCheck(w,{message:'d',agent:'claude',at:NOW+3*H,reason:'Again'},d.deniedAt(w.messages[0])),true);
 assert.deepEqual([w.denyChecks.length,d.denyState(w,w.messages[0],[],NOW+4*H).state],[1,'checked']);
 assert.equal(d.recordDenyCheck(w,{message:'d',agent:'claude',at:NOW+4*H,reason:'Later'},d.deniedAt(w.messages[0])),false);
});
test('Check again on a day: nothing is sent before it; then the statement goes again, unchecked, once',()=>{
 const{w,t}=setup();tick(w);
 assert.equal(d.setCheckAgain(w,'d',{at:NOW+7*D}),true);model.validate(w);assert.equal(d.nextAgain(w),NOW+7*D);
 assert.ok(!w.requiredFeatures.some(f=>/again/.test(f)),'an older build can still open it');
 assert.deepEqual(d.dueAgain(w,NOW+6*D),[]);assert.equal(d.askAgain(w,'d',NOW+6*D),false);
 assert.deepEqual(d.dueAgain(w,NOW+7*D),['d']);assert.equal(d.askAgain(w,'d',NOW+7*D),true);model.validate(w);
 assert.deepEqual([w.messages.length,w.messages[0].checkAgain,w.messages[1].text,w.messages[1].to,w.messages[1].needsReply,w.messages[1].id],[2,undefined,'Deny: the invented venue is booked','agent:claude',false,'d:again']);
 assert.deepEqual([d.askedAgain('d:again'),d.dueAgain(w,NOW+8*D),wait(w,t,NOW+7*D+H)],[true,[],'deny']);
 assert.match(line(w,NOW+7*D+d.DENY_RETURN_MS),/^Nobody checked this/);
 assert.equal(d.setCheckAgain(w,'d',{at:NOW+9*D}),false,'the new message is the one to set now');
});
test('Check again once a task closes, or is deleted; not on a task he closed; and it can be called off',()=>{
 const{w,t}=setup(),other=model.newTask('Invented other',null);w.tasks.push(other);
 d.setCheckAgain(w,'d',{task:other.id});model.validate(w);assert.deepEqual([d.dueAgain(w,NOW+D),d.nextAgain(w)],[[],Infinity]);
 for(const change of[{state:'done'},{state:'dropped'},{archivedAt:NOW}]){const x=structuredClone(w);Object.assign(x.tasks[1],change);assert.deepEqual(d.dueAgain(x,NOW+D),['d'],JSON.stringify(change));}
 const gone=structuredClone(w);gone.tasks.pop();assert.deepEqual(d.dueAgain(gone,NOW+D),['d']);
 const shut=structuredClone(gone);shut.tasks[0].state='done';assert.deepEqual(d.dueAgain(shut,NOW+D),[]);
 const off=structuredClone(gone);assert.equal(d.setCheckAgain(off,'d',null),true);assert.deepEqual([off.messages[0].checkAgain,d.dueAgain(off,NOW+D)],[undefined,[]]);
 for(const bad of[{},{at:'x'},{task:''},{at:1,task:'x'},null])assert.throws(()=>model.validate({...w,messages:[{...w.messages[0],checkAgain:bad}]}));
 void t;
});
test('two devices that ask again at once make one message',()=>{
 const{w}=setup();w.id='w';d.setCheckAgain(w,'d',{at:NOW+D});
 const a=structuredClone(w),b=structuredClone(w);d.askAgain(a,'d',NOW+D);d.askAgain(b,'d',NOW+D+5000);
 for(const[l,r]of[[a,b],[b,a]]){const m=mergeWorkspaces(w,l,r,model.validate,undefined,[],[]);assert.ok(m.workspace,m.cannot);assert.deepEqual(m.workspace.messages.map(x=>x.id),['d','d:again']);assert.equal(m.workspace.messages[0].checkAgain,undefined);}
});
