process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const nav=await import('../.test-output/priority-navigation.mjs');
const{WAIT_STEPS_TAG,isStepOf,setWaitForSteps,waitsForSteps}=await import('../.test-output/wait-steps.mjs');
const{needRefusal}=await import('../.test-output/agent-exchange.mjs');
const{setMessageDraft,submitMessageDraft}=await import('../.test-output/conversation.mjs');
const{DENY_RETURN_MS}=await import('../.test-output/deny-checks.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const H=3600000,NOW=Date.UTC(2027,1,10,9);
const none={replies:[],marks:[],seen:{base:-Infinity,tasks:new Map()}};
function outline(){const w=model.workspace('empty'),parent=model.newTask('Invented filing',null),step=model.newTask('Reply to invented person',parent.id);w.tasks=[parent,step];return{w,parent,step};}
const offered=(w,conversation=none,now=NOW,drafts=[])=>nav.nextCandidates(core,structuredClone(w),drafts,now,0,2,new Set(),undefined,conversation,null,false,null);
const lines=(w,conversation,now=NOW,drafts)=>offered(w,conversation,now,drafts).map(c=>`${c.task.title}: ${nav.nextReasonText(c,now,'en-GB')}`);
const ownMessage=(w,task,text,at)=>{setMessageDraft(w,task,text,null);return submitMessageDraft(w,task,at,'agent:claude');};
const answer=(task,m,text)=>({...none,replies:[{id:'r1',taskId:task,replyTo:m.id,createdAt:NOW-H,own:false,author:'Claude',text}]});

test('a parent with an open step: Next goes to the step, whatever holds the step back',()=>{
 const{w,step}=outline();
 assert.deepEqual(lines(w),['Reply to invented person: Importance Next']);
 for(const hold of[t=>{t.holdUntil=NOW+24*H;},t=>{t.tags=['on:mac'];},t=>{t.dependencies=[w.tasks[0].id];}]){
  const x=structuredClone(w),s=x.tasks.find(t=>t.id===step.id);hold(s);
  assert.ok(!offered(x,none,NOW).some(c=>c.task.title==='Invented filing'),'the parent never stands in for its step');
 }
});
test('a parent comes up over its open step only for something there that needs the owner, and says why first',()=>{
 // A Deny nobody checked for two hours: the answered parent jump.
 let{w,parent}=outline();ownMessage(w,parent.id,'Deny: the steps cover everything',NOW-DENY_RETURN_MS);
 assert.deepEqual(lines(w),['Invented filing: Nobody checked this · Importance Next','Reply to invented person: Importance Next']);
 ({w,parent}=outline());let m=ownMessage(w,parent.id,'Deny: the steps cover everything',NOW-3*H);
 assert.equal(lines(w,answer(parent.id,m,'Agreed, they do.'))[0],'Invented filing: Claude says your Deny is wrong · Importance Next');
 ({w,parent}=outline());m=ownMessage(w,parent.id,'Please check the invented figure',NOW-3*H);
 assert.equal(lines(w,answer(parent.id,m,'Invented answer'))[0],'Invented filing: Claude answered · Importance Next');
 // The why comes first even when the deadline would make the line.
 ({w,parent}=outline());parent.due=NOW-H;m=ownMessage(w,parent.id,'Please check the invented figure',NOW-3*H);
 assert.equal(lines(w,answer(parent.id,m,'Invented answer'))[0],'Invented filing: Claude answered · Overdue since 08:00');
 ({w,parent}=outline());setMessageDraft(w,parent.id,'Half an invented thought',null);
 assert.equal(lines(w)[0],'Invented filing: Your draft is here · Importance Next');
 ({w,parent}=outline());assert.equal(lines(w,none,NOW,[parent.id])[0],'Invented filing: Your draft is here · Importance Next','an unsaved edit of the task too');
 // A message to an agent, waiting for its reply, brings nothing.
 ({w,parent}=outline());ownMessage(w,parent.id,'Please do the invented thing',NOW-3*H);
 assert.deepEqual(lines(w),['Reply to invented person: Importance Next']);
});
test('Wait for steps is a tag, set and cleared without touching other tags',()=>{
 const{w,parent,step}=outline();parent.tags=['errand'];
 setWaitForSteps(w,parent,true);assert.deepEqual(parent.tags,['errand',WAIT_STEPS_TAG]);assert.ok(waitsForSteps(parent));model.validate(w);
 setWaitForSteps(w,parent,true);assert.deepEqual(parent.tags,['errand',WAIT_STEPS_TAG],'once');
 setWaitForSteps(w,parent,false);assert.deepEqual(parent.tags,['errand']);
 parent.tags=[WAIT_STEPS_TAG];setWaitForSteps(w,parent,false);assert.equal(parent.tags,undefined);
 assert.equal(isStepOf(w,step.id,parent.id),true);assert.equal(isStepOf(w,parent.id,step.id),false);
});
test('a parent waiting for its steps stays out of Next while one is open, and comes back once they are all closed',()=>{
 const{w,parent,step}=outline(),other=model.newTask('Invented second step',parent.id);w.tasks.push(other);setWaitForSteps(w,parent,true);
 assert.deepEqual(offered(w).map(c=>c.task.title),['Reply to invented person','Invented second step']);
 step.state='done';assert.deepEqual(offered(w).map(c=>c.task.title),['Invented second step']);
 other.state='dropped';assert.deepEqual(lines(w),['Invented filing: All its steps are done · Importance Next']);
 // Without Wait for steps a parent whose steps are all done is not offered (Next asks about it when nothing else is left).
 const plain=structuredClone(w);setWaitForSteps(plain,plain.tasks[0],false);assert.deepEqual(offered(plain),[]);
 // Not while it waits on another task first, or is held.
 const blocked=structuredClone(w),first=model.newTask('Invented blocker',null);first.priority=3;blocked.tasks.push(first);blocked.tasks[0].dependencies=[first.id];
 assert.deepEqual(offered(blocked).map(c=>c.task.title),['Invented blocker']);
 const held=structuredClone(w);held.tasks[0].holdUntil=NOW+H;assert.deepEqual(offered(held),[]);
 // A new step makes it wait again.
 const more=structuredClone(w);more.tasks.push(model.newTask('Invented third step',parent.id));assert.deepEqual(offered(more).map(c=>c.task.title),['Invented third step']);
});
test('a parent comes up over its open step for a plain answer only until he has read it, and for one that needs him until he answers',()=>{
 const{w,parent,step}=outline();step.due=NOW+24*H;
 const m=ownMessage(w,parent.id,'Are we all done here but the invented reply?',NOW-3*H),read={...answer(parent.id,m,'Yes, nearly.'),seen:{base:-Infinity,tasks:new Map([[parent.id,NOW]])}};
 assert.deepEqual(offered(w,read).map(c=>c.task.title),['Reply to invented person'],'read, with or without Wait for steps');
 const needs={...read,replies:read.replies.map(r=>({...r,needsYou:true}))};
 assert.equal(lines(w,needs)[0],'Invented filing: Claude needs an answer: Yes, nearly. · Importance Next');
 setWaitForSteps(w,parent,true);
 assert.equal(lines(w,answer(parent.id,m,'Yes, nearly.'))[0],'Invented filing: Claude answered · Importance Next','unread, it comes up once');
 assert.deepEqual(offered(w,read).map(c=>c.task.title),['Reply to invented person'],'read, it waits for its steps again');
 assert.equal(nav.nextWaits(core,structuredClone(w),[],NOW,0,new Set(),undefined,read).get(parent.id),'steps');
 const{w:x,parent:p}=outline();setWaitForSteps(x,p,true);const d=ownMessage(x,p.id,'Deny: the steps cover everything',NOW-3*H);
 assert.equal(lines(x,{...answer(p.id,d,'They miss the invented fee.'),seen:{base:-Infinity,tasks:new Map([[p.id,NOW]])}})[0],'Invented filing: Claude says your Deny is wrong · Importance Next');
});
test('an agent asked to make a task need its own step is pointed to wait:steps',()=>{
 const{w,parent,step}=outline();
 assert.match(needRefusal(w,parent.id,step.id),/^A task cannot need one of its own steps first, or a task it sits under\. .*wait:steps/);
 assert.doesNotMatch(needRefusal(w,step.id,parent.id),/wait:steps/);
});

// The exchange's guard.
const FP='a'.repeat(64);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function exchange(messages,{waits=false,stepState='open'}={}){
 const w=model.workspace('empty');w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('held',{parent:'project',tags:['agent:claude',...waits?[WAIT_STEPS_TAG]:[]]}),task('step',{parent:'held',state:stepState})];
 w.messages=messages.map(([id,text,at,author='local'])=>({id,taskId:'held',author,model:author==='local'?null:'claude',createdAt:NOW+at,text,replyTo:null,...author==='local'?{to:'agent:claude'}:{}}));
 model.declareFeatures(w);model.validate(w);
 let n=0,clock=NOW+1000;const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>clock++,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']};
 return{call:r=>h.applyAgentCall(x,c,{agent:'claude',...r})};
}
const reply=(id,text,extra={})=>({action:'reply',id,taskId:'held',replyTo:null,expected:FP,text,model:'claude',...extra});
const refused=pattern=>e=>e.code==='invalid_request'&&pattern.test(JSON.stringify(e));
const ask={action:'ask',task:'held',question:'Invented question?',default:'Invented default',order:1,estimate_minutes:5,remaining_minutes:5,reversible:true,thread:true};
test('while the newest owner message is an unchecked Deny, every post needs denies:true, whatever it names',()=>{
 const s=exchange([['plain','Please look at the invented thing',0],['deny','Deny: the invented plan covers it',5]]);
 assert.throws(()=>s.call(reply('r1','Done',{answers:['plain']})),refused(/any other post here is refused/),'naming another message no longer gets past it');
 assert.throws(()=>s.call(ask),refused(/any other post here is refused/),'nor does a question');
 assert.ok(s.call(reply('r2','Wrong: invented step Z is missing',{answers:['plain'],denies:true})).receipt);
 const t=exchange([['deny','Deny: the invented plan covers it',0],['note','Released by Claude: invented reason',5,'agent:claude']]);
 assert.throws(()=>t.call({action:'comment',task:'held',text:'Agreed'}),refused(/not_denied/),'a Release note is no answer to it');
 const u=exchange([['plain','Please look at the invented thing',0],['deny','Deny: the invented plan covers it',5]]);
 assert.ok(u.call({action:'not_denied',message:'deny',reason:'Checked the invented plan'}).action_id);
 assert.ok(u.call(reply('r3','Done',{answers:['plain']})).receipt,'once checked, anything else may go up');
});
test('on a task waiting for its steps an agent posts only to answer the owner or to deny',()=>{
 const s=exchange([],{waits:true});
 assert.throws(()=>s.call({action:'comment',task:'held',text:'Invented progress note'}),refused(/waits for its steps/));
 assert.throws(()=>s.call(ask),refused(/waits for its steps/));
 assert.ok(s.call({action:'comment',task:'held',text:'The steps miss the invented fee',denies:true}).comment_id);
 const asked=exchange([['q','What is the invented figure?',0]],{waits:true});
 assert.ok(asked.call(reply('r1','It is 42')).receipt,'an answer to what he asked goes up');
 assert.throws(()=>asked.call(reply('r2','And another invented thought')),refused(/waits for its steps/),'but not a second post after it');
 assert.ok(asked.call(reply('r3','Named answer',{answers:['q']})).receipt,'naming his message still answers it');
 const closed=exchange([],{waits:true,stepState:'done'});
 assert.ok(closed.call({action:'comment',task:'held',text:'All invented steps are done'}).comment_id,'once its steps are closed, it is open to posts');
});
