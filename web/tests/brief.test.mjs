import{test}from'node:test';import assert from'node:assert/strict';
const model=await import('../.test-output/model.mjs');
const{addBrief,latestBrief,standingBrief,briefView,validateBriefs,QUESTIONS_BRIEF,BRIEF_MAX}=await import('../.test-output/brief.mjs');
const{unblockItems}=await import('../.test-output/unblock.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{loadNextMode}=await import('../.test-output/next-mode.mjs');

const T0=Date.UTC(2027,1,10,9),HOUR=3600000;
const task=(id,extra={})=>({id,parent:null,title:`Invented ${id}`,context:'',action:'',priority:2,estimate:0,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
const ask=(remaining=30)=>({id:'a',default:'yes',order:0,estimateMinutes:5,remainingMinutes:remaining,reversible:true,blocking:true});

test('a brief is a workspace record behind a declared feature, written only when there is one',()=>{
 const w=model.workspace('empty');
 assert.ok(model.WORKSPACE_FEATURES.includes('agent-brief-v1'));
 assert.equal(model.workspaceFeatures(w).includes('agent-brief-v1'),false,'a workspace that never briefs never gains the requirement');
 assert.equal(addBrief(w,'   ',T0),null,'no words, no brief');
 assert.equal(addBrief(w,'x'.repeat(BRIEF_MAX+1),T0),null);
 assert.equal(w.briefs,undefined);
 const b=addBrief(w,'  Finish the parser tests.  ',T0,T0+4*HOUR);
 assert.deepEqual({text:b.text,until:b.until,at:b.at},{text:'Finish the parser tests.',until:T0+4*HOUR,at:T0});
 assert.ok(w.requiredFeatures.includes('agent-brief-v1'));model.validate(w);
 const older=structuredClone(w);older.requiredFeatures=older.requiredFeatures.filter(f=>f!=='agent-brief-v1');
 assert.throws(()=>model.validate(older),/declaration is missing|Unsupported workspace requirements/);
 for(const bad of[[{id:'b',text:'x',at:T0},{id:'b',text:'y',at:T0}],[{id:'',text:'x',at:T0}],[{id:'b',text:' ',at:T0}],[{id:'b',text:'x'}],[{id:'b',text:'x',at:T0,extra:1}],[{id:'b',text:'x',at:T0,until:-1}],[{id:'b',text:'x',at:T0,questions:false}],'no'])assert.throws(()=>validateBriefs({briefs:bad}),/Invalid brief/,JSON.stringify(bad));
});

test('the latest brief stands, each is stamped after the last, and the request for questions does not replace the standing brief',()=>{
 const w=model.workspace('empty');
 const one=addBrief(w,'First',T0),two=addBrief(w,'Second',T0-HOUR);
 assert.ok(two.at>one.at,'a clock running behind does not make an older brief the latest');
 assert.equal(latestBrief(w).id,two.id);
 const ask1=addBrief(w,QUESTIONS_BRIEF,T0+HOUR,undefined,true);
 assert.equal(latestBrief(w).id,ask1.id);assert.equal(standingBrief(w).id,two.id);
 assert.match(QUESTIONS_BRIEF,/^Post every question you will need answered/);
 const view=briefView(two);
 assert.deepEqual(view,{id:two.id,text:'Second',until:null,at:new Date(two.at).toISOString()});
 assert.equal(briefView(addBrief(w,'Third',T0+2*HOUR,T0+6*HOUR)).until,new Date(T0+6*HOUR).toISOString());
 assert.equal(briefView(ask1).questions,true);
});

test('two devices that each brief keep both briefs when they merge',()=>{
 const base=model.workspace('empty');addBrief(base,'Base',T0);
 const a=structuredClone(base),b=structuredClone(base);
 addBrief(a,'From A',T0+HOUR);addBrief(b,'From B',T0+2*HOUR);
 const m=mergeWorkspaces(base,a,b);
 assert.ok(m.workspace,m.cannot);
 assert.deepEqual(m.workspace.briefs.map(x=>x.text).sort(),['Base','From A','From B']);
 assert.equal(latestBrief(m.workspace).text,'From B');
});

test('Next remembers the unblock mode on this device',()=>{
 const stored={getItem:()=>JSON.stringify({kind:'unblock'}),setItem(){}};
 assert.deepEqual(loadNextMode(()=>stored),{kind:'unblock'});
});

test('Unblock walks open questions and Review lines, the most agent work unblocked times priority first',()=>{
 const tasks=[
  task('big',{priority:2,agentAsk:ask(10)}),task('big1',{parent:'big',tags:['agent:claude'],estimate:60}),task('big2',{parent:'big',tags:['agent:codex'],estimate:60}),
  task('quick',{priority:5,agentAsk:ask(20)}),
  task('review',{priority:3,estimate:30}),
  task('own',{priority:1,agentAsk:ask(0),estimate:15}),
  task('late',{priority:9,agentAsk:ask(500),holdUntil:T0+HOUR}),
  task('done',{state:'done',agentAsk:ask(500)}),
  task('mine',{parent:'quick',estimate:500}),
 ];
 const out=unblockItems({tasks},['review','done','missing']);
 assert.deepEqual(out.map(u=>[u.task.id,u.kind,u.work,u.weight]),[
  ['big','question',120,240],['quick','question',20,100],['review','review',30,90],['own','question',15,1*15]],
  'work below it that is given to an agent, else the question\'s own estimate, else the task\'s; a question put off with Later, a done task and a stranger are out; a task of his own below is no agent work');
});

test('a task with no priority takes the nearest above it, and a question with no estimate at all still counts for a minute',()=>{
 const tasks=[task('top',{priority:4}),task('under',{parent:'top',priority:0,agentAsk:ask(0)}),task('bare',{priority:0,agentAsk:ask(0)})];
 const out=unblockItems({tasks});
 assert.deepEqual(out.map(u=>[u.task.id,u.work,u.weight]),[['under',1,4],['bare',1,1]]);
});

test('a task that has both a question and a Review line is walked once, as its question',()=>{
 const out=unblockItems({tasks:[task('t',{agentAsk:ask(10)})]},['t']);
 assert.deepEqual(out.map(u=>[u.task.id,u.kind]),[['t','question']]);
});
