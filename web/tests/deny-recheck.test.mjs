process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
globalThis.localStorage={getItem:()=>null,setItem(){}};
const model=await import('../.test-output/model.mjs');
const d=await import('../.test-output/deny-checks.mjs');
const r=await import('../.test-output/deny-recheck.mjs');
const{isDeny}=await import('../.test-output/message-intent.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const nav=await import('../.test-output/priority-navigation.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const H=3600000,D=24*H,NOW=Date.UTC(2027,0,11,9);// a Monday
const none=()=>[],link=(task,m)=>`#t/${task}/${m}`,any=()=>'';
const deny=(id,taskId,at,to='agent:claude')=>({id,taskId,author:'local',model:null,createdAt:at,text:`Deny: invented ${id}`,replyTo:null,to,needsReply:false});
function setup(){
 const w=model.workspace('empty');w.tasks=['Invented hall','Invented band','Invented [cake]','Invented done'].map(t=>model.newTask(t,null));const[a,b,c,e]=w.tasks;e.state='done';
 w.messages=[deny('one',a.id,NOW),deny('two',b.id,NOW+1),deny('three',c.id,NOW+2,'agent:codex'),deny('closed',e.id,NOW+3),deny('open',a.id,NOW+4)];
 for(const[i,m,by]of[[1,'one','claude'],[2,'two','claude'],[3,'three','codex'],[4,'closed','claude']])d.recordDenyCheck(w,{message:m,agent:by,at:NOW+i*H,reason:'Invented reason'});
 model.declareFeatures(w);model.validate(w);return w;
}
const ids=l=>l.map(x=>x.message.id);
const send=(w,at,slot=at,reader=any)=>r.askAll(w,r.asksFor(r.ticked(w,none,at),reader).asks,slot,at,link);

test('listed: what an agent ticked, on tasks still open, the longest ago first',()=>{
 const w=setup();assert.deepEqual(r.ticked(w,none,NOW+D).map(x=>[x.message.id,x.says,x.by,x.at]),[['one','invented one','claude',NOW+H],['two','invented two','claude',NOW+2*H],['three','invented three','codex',NOW+3*H]]);
 assert.deepEqual(ids(r.ticked(w,m=>m.id==='one'?[NOW+5*H]:[],NOW+D)),['two','three'],'one since said to be wrong is not');
 w.messages[0].withdrawnAt=NOW+D;assert.deepEqual(ids(r.ticked(w,none,NOW+D)),['two','three'],'nor one he deleted');
});
test('one message for each agent, a Deny that names and links each statement; a second press at the same time adds none',()=>{
 const w=setup();assert.equal(send(w,NOW+D),2);model.validate(w);const[codex,claude]=w.messages.slice(-2);
 assert.deepEqual([claude.to,claude.taskId,claude.rechecks,claude.needsReply,isDeny(claude.text)],['agent:claude',w.tasks[1].id,['two','one'],false,true]);
 assert.match(claude.text,/^Deny: these are all still right\.\n\n1\. \[Invented band\]\(#t\/[^)]+\/two\): invented two\n2\. \[Invented hall\]\([^)]+\/one\): invented one\n/);
 assert.deepEqual([codex.to,codex.rechecks],['agent:codex',['three']]);assert.match(codex.text,/^Deny: this is still right\.\n\n1\. \[Invented cake\]/);
 assert.equal(send(w,NOW+D+5,NOW+D),0);assert.equal(w.requiredFeatures.includes('deny-schedule-v1'),false);
 assert.deepEqual(r.lastAsked(w),{at:NOW+D,covers:3,waiting:['Codex','Claude']});
});
test('each agent by the connection that reads the task; one nobody reads is left out and counted',()=>{
 const w=setup(),x=r.asksFor(r.ticked(w,none,NOW+D),(to,task)=>to.persona==='codex'?null:task===w.tasks[0].id?'g1':'g2');
 assert.deepEqual(x.asks.map(a=>[a.persona,a.key,ids(a.items)]),[['claude','g2',['two']],['claude','g1',['one']]]);assert.deepEqual(ids(x.unread),['three']);
});
test('its tick checks all it covers, but not what was said to be wrong since it asked; it is not itself listed',()=>{
 const w=setup();send(w,NOW+D);const m=w.messages.at(-1);
 d.recordDenyCheck(w,{message:m.id,agent:'claude',at:NOW+D+H,reason:'Invented: the rest are right'});
 assert.deepEqual(r.ticked(w,none,NOW+2*D).map(x=>[x.message.id,x.at]),[['three',NOW+3*H],['one',NOW+D+H],['two',NOW+D+H]]);
 assert.deepEqual(r.ticked(w,m=>m.id==='one'?[NOW+D+H/2]:[],NOW+2*D).map(x=>[x.message.id,x.at]),[['three',NOW+3*H],['two',NOW+D+H]]);
 assert.deepEqual(r.lastAsked(w).waiting,['Codex']);
});
test('it moves nothing in Next: the tasks are as they were, before and after its tick, however long nobody answers',()=>{
 const w=setup(),talk={replies:[],marks:[],seen:{base:-Infinity,tasks:new Map()}},offers=(x,at)=>nav.nextCandidates(core,structuredClone(x),[],at,0,9,new Set(),undefined,talk,null).map(o=>o.task?.id??o.id).sort().join();
 for(const at of[NOW+D+H,NOW+D+5*H]){const plain=setup(),asked=setup();asked.tasks=structuredClone(plain.tasks);for(const[i,m]of asked.messages.entries())m.taskId=plain.messages[i].taskId;send(asked,NOW+D);assert.equal(offers(asked,at),offers(plain,at));}
 assert.ok(w);
});
test('two devices that ask for the same time make one message',()=>{
 const base=setup(),a=structuredClone(base),b=structuredClone(base);assert.equal(send(a,NOW+D+10,NOW+D),2);assert.equal(send(b,NOW+D+900,NOW+D),2);
 for(const[l,q]of[[a,b],[b,a]]){const m=mergeWorkspaces(base,l,q,model.validate,undefined,[],[]);assert.ok(m.workspace,m.cannot);assert.equal(m.workspace.messages.length,base.messages.length+2);}
});
test('the days and time: off until he chooses a day, by the clock where he is, never for a time before he set it',()=>{
 const w=setup();assert.equal(r.setDenySchedule(w,[],540,NOW),false,'nothing chosen is nothing saved');assert.equal(r.nextDue(w.denySchedule,NOW),null);
 assert.equal(r.setDenySchedule(w,[5,1],9*60+30,NOW),true);model.validate(w);assert.deepEqual(w.denySchedule,{at:NOW,days:[1,5],time:570});assert.ok(w.requiredFeatures.includes('deny-schedule-v1'));
 assert.equal(r.lastDue(w.denySchedule,NOW),null);assert.equal(r.nextDue(w.denySchedule,NOW),NOW+H/2);assert.equal(r.lastDue(w.denySchedule,NOW+H),NOW+H/2);
 assert.equal(r.nextDue(w.denySchedule,NOW+H),NOW+4*D+H/2);assert.equal(r.lastDue(w.denySchedule,NOW+3*D),NOW+H/2,'one missed is caught up');
 const summer=Date.UTC(2027,3,2,8,30);assert.equal(r.nextDue(w.denySchedule,summer-H),summer,'09:30 is 09:30 in summer time too');
 assert.equal(r.setDenySchedule(w,[],570,NOW+H),true);assert.equal(r.nextDue(w.denySchedule,NOW+H),null);
 for(const bad of[{at:1,days:[7],time:1},{at:1,days:[1,1],time:1},{at:1,days:[1],time:1440},{at:1,days:[1]},{at:1,days:[1],time:1,more:1}])assert.throws(()=>r.validateDenySchedule({denySchedule:bad}),/Deny schedule/);
});
test('at its time it asks only about what was not checked since, and not where he has just asked himself',()=>{
 const w=setup(),slot=NOW+2.5*H;assert.deepEqual(ids(r.dueThen(r.ticked(w,none,slot),slot,w)),['one','two']);
 send(w,slot+5);assert.deepEqual(r.dueThen(r.ticked(w,none,slot+H),slot,w),[]);
});
test('the later choice of days stands, whichever device made it',()=>{
 const base=setup(),a=structuredClone(base),b=structuredClone(base);r.setDenySchedule(a,[1],540,NOW+5);r.setDenySchedule(b,[2],600,NOW+9);
 for(const[l,q]of[[a,b],[b,a]])assert.deepEqual(mergeWorkspaces(base,l,q,model.validate,undefined,[],[]).workspace.denySchedule,{at:NOW+9,days:[2],time:600});
});
