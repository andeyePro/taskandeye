process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{problem}=await import('../scripts/hosted-agent/projection.mjs');
const{guide}=await import('../scripts/hosted-agent/guide.mjs');
const NOW=Date.UTC(2027,1,10,9),FP='a'.repeat(64);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function exchange(messages){
 const w=model.workspace('empty');w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('held',{parent:'project',tags:['agent:claude']})];
 w.messages=messages.map(([id,text,at,to='agent:claude'])=>({id,taskId:'held',author:'local',model:null,createdAt:NOW+at,text,replyTo:null,to}));
 model.declareFeatures(w);model.validate(w);
 let n=0,clock=NOW+1000;const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>clock++,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']};
 return{call:r=>h.applyAgentCall(x,c,{agent:'claude',...r})};
}
const reply=(id,text,extra={})=>({action:'reply',id,taskId:'held',replyTo:null,expected:FP,text,model:'claude',...extra});
const refused=e=>e.code==='invalid_request';
const DENY='Deny: all outstanding work is covered by the invented plan';

test('a plain reply that answers a Deny is refused, by id, by replyTo or by default; the message points to not_denied',()=>{
 const s=exchange([['deny',DENY,0]]);
 for(const r of[reply('r1','Right: it is all covered',{answers:['deny']}),reply('r2','Right: it is all covered',{replyTo:'deny',answers:[]}),reply('r3','Right: it is all covered'),{action:'comment',task:'held',text:'Right: it is all covered',answers:['deny']},{action:'comment',task:'held',text:'Right: it is all covered'}])
  assert.throws(()=>s.call(r),e=>refused(e)&&/not_denied/.test(JSON.stringify(e)),JSON.stringify(r).slice(0,60));
});
test('denies:true lets a reply or comment through, and a Deny being right is recorded with not_denied instead',()=>{
 const s=exchange([['deny',DENY,0]]);
 assert.equal(s.call(reply('r1','That is wrong: invented task Z is not covered',{answers:['deny'],denies:true})).receipt.id,'r1');
 assert.ok(s.call({action:'comment',task:'held',text:'Wrong: invented task Z is not covered',denies:true}).comment_id);
 const t=exchange([['deny',DENY,0]]);
 assert.ok(t.call({action:'not_denied',message:'deny',reason:'Checked the invented plan; it covers everything'}).action_id);
 assert.ok(t.call(reply('r2','Working on something else',{answers:[]})).receipt,'a status post answers nothing');
 assert.ok(t.call(reply('r3','Status after the receipt')).receipt,'a checked Deny no longer counts as waiting');
});
test('replies to other messages wait for a newer Deny to be checked, and denies must be true',()=>{
 const s=exchange([['plain','Please look at the invented thing',0],['deny',DENY,5]]);
 assert.throws(()=>s.call(reply('r1','Done',{answers:['plain']})),refused);
 assert.ok(s.call({action:'not_denied',message:'deny',reason:'Checked the invented plan'}).action_id);
 assert.ok(s.call(reply('r1','Done',{answers:['plain']})).receipt);
 const t=exchange([['deny',DENY,0],['plain','Please look at the invented thing',5]]);
 assert.ok(t.call(reply('r2','Done')).receipt,'the newest message is not a Deny');
 assert.throws(()=>t.call(reply('r3','x',{denies:false})),e=>e.code==='invalid_request');
});
test('a note to himself that begins Deny keeps no agent from posting',()=>{
 const s=exchange([['plain','Please look at the invented thing',0],['note',DENY,5,'owner']]);
 assert.ok(s.call(reply('r1','Done',{answers:['plain']})).receipt);assert.ok(s.call({action:'comment',task:'held',text:'Invented report'}).comment_id);
});
test('the CLI checks the field and the guide states the rule',()=>{
 assert.equal(problem(reply('r1','x',{denies:true})),null);
 assert.ok(problem(reply('r1','x',{denies:false})));
 assert.match(guide('agent'),/denies/);
});
test('a conditional Deny is read as what the owner expects: agreeing with it is refused, and the guide and refusal say so',()=>{
 const s=exchange([['deny','Deny if there is nothing for me to do in this task',0]]);
 assert.throws(()=>s.call(reply('r1','Nothing for you to do here now',{answers:['deny']})),e=>refused(e)&&/Deny if X/.test(JSON.stringify(e)));
 assert.match(guide("agent"),/"Deny if there is nothing for me to do" means "I expect there is nothing for me to do"/);
});
test('the guide asks for one task per action, found by searching before create_task',()=>{
 assert.match(guide('agent'),/One action, one task\. Before create_task, search/);
});
