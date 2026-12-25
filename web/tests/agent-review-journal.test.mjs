process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{returnTask,applyAction,undoAction,materialiseCreated}=await import('../.test-output/agent-exchange.mjs');
const{reviewLines,actionSummary,askGrant}=await import('../.test-output/agent-review.mjs');
const{nextCandidates}=await import('../.test-output/priority-navigation.mjs');
const{applyCompletion,completionPreview}=await import('../.test-output/completion.mjs');
const{checkProjection,localExchange,problem}=await import('../scripts/hosted-agent/projection.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const NOW=Date.UTC(2027,1,10,9),VALENTINE=Date.UTC(2027,1,14,9);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function setup(){
 const w=model.workspace('empty');
 w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('roses',{parent:'project',title:'Buy roses for Sam',due:VALENTINE,priority:1,tags:['agent:claude']}),task('other',{parent:'project',tags:['agent:claude']}),task('mine',{parent:'project'})];
 model.declareFeatures(w);model.validate(w);
 let n=0;
 const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>NOW,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:null,personas:['claude']};
 const call=r=>h.applyAgentCall(x,c,{agent:'claude',...r});
 const owner=r=>h.ownerCall(x,c,r);
 // The projection the agent reads, as AgentHost.projection() builds it.
 const projection=()=>checkProjection(JSON.parse(JSON.stringify({...h.agentSnapshot(x,c),exchange:h.exchangeState(x,c),images:[],at:new Date(NOW).toISOString()})));
 const nextForAgent=(r={})=>{const e=localExchange(projection(),{account:c.account,now:()=>NOW});try{return e.run({action:'next_task',agent:'claude',session:'s1',...r});}finally{e.close();}};
 return {w,x,c,call,owner,projection,nextForAgent};
}
function ownerApplies(s){
 const due=s.owner({action:'exchange'}).actions.filter(a=>a.applied_at===null),done=[],dropped=[];
 for(const a of due){
  let v=null;
  if(a.kind!=='close')v=applyAction(s.x.workspace,a);
  else if(a.kind==='close'&&s.x.workspace.tasks.find(t=>t.id===a.task)?.state==='open'){s.x.workspace=applyCompletion(core,s.x.workspace,completionPreview(s.x.workspace,a.task),'task',NOW);v={before:{state:'open'},after:{state:'done'}};}
  if(v){s.x.workspace.agentAuthority??={grants:[]};done.push({id:a.id,...v});}else dropped.push(a.id);
 }
 model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);
 if(done.length)s.owner({action:'actions-applied',items:done});
 if(dropped.length)s.owner({action:'actions-dropped',ids:dropped});
 return {done,dropped};
}
const titles=w=>nextCandidates(core,w,[],NOW,0,0).map(c=>c.task.id);

test('release gives the held task back as a return action and still posts the reason',()=>{
 const s=setup(),request_id=crypto.randomUUID();
 const answer=s.call({action:'release',task:'roses',reason:'I can’t buy anything',session:'s1',request_id});
 assert.deepEqual(Object.keys(answer).sort(),['action_id','comment_id','released','task']);
 assert.deepEqual(s.call({action:'release',task:'roses',reason:'I can’t buy anything',session:'s1',request_id}),answer,'a retry replays the same action');
 const row=s.x.journal.actions[answer.action_id];
 assert.deepEqual([row.kind,row.task,row.agent,row.by,row.authority,row.before,row.after,row.applied_at],['return','roses','claude','agent','release',null,null,null]);
 assert.equal(s.x.journal.replies[answer.comment_id].receipt.text,'Released by Claude: I can’t buy anything');
 const again=s.call({action:'release',task:'roses',reason:'Still can’t',session:'s1'});
 assert.equal(again.action_id,answer.action_id,'a second release while the first waits gives it back once');
 assert.deepEqual(s.projection().review,{actions:[{action_id:answer.action_id,kind:'return',task:'roses',state:'pending',at:NOW}],clusters:[]});
});

test('release of a task the agent does not hold answers as v3 did, and makes no action',()=>{
 const s=setup();
 const answer=s.call({action:'release',task:'mine',reason:'Not mine to do',session:'s1'});
 assert.deepEqual(Object.keys(answer).sort(),['comment_id','released','task']);
 assert.deepEqual(s.x.journal.actions,{});
 assert.equal(s.projection().review,undefined,'no review key while there is nothing in it');
 s.x.workspace.tasks.find(t=>t.id==='other').state='done';
 assert.equal('action_id' in s.call({action:'release',task:'other',reason:'Closed already',session:'s1'}),false,'nor for a closed task');
});

test('the Valentine’s Day case: a released task is the owner’s again in My next task, with its date, priority and place',()=>{
 const s=setup(),before=structuredClone(s.w.tasks.find(t=>t.id==='roses'));
 assert.equal(s.nextForAgent().task,'roses','before the release the agent is offered it');
 const {action_id}=s.call({action:'release',task:'roses',reason:'I can’t buy anything',session:'s1'});
 assert.equal(s.nextForAgent().task,'other','while the return waits, next_task passes the task by');
 assert.equal(s.nextForAgent({task:'roses'}).task,null);
 const {done}=ownerApplies(s);
 const roses=s.x.workspace.tasks.find(t=>t.id==='roses');
 assert.deepEqual([roses.tags,roses.assignedActorId],[undefined,'human']);
 for(const k of['title','due','priority','parent','state','estimate'])assert.deepEqual(roses[k],before[k],k);
 assert.deepEqual(done,[{id:action_id,before:{tags:['agent:claude']},after:{assignedActorId:'human'}}]);
 assert.ok(s.x.workspace.requiredFeatures.includes('agent-authority-v1'),'the first action applied declares agent-authority-v1');
 const row=s.x.journal.actions[action_id];
 assert.deepEqual([row.before,row.after,row.applied_at],[{tags:['agent:claude']},{assignedActorId:'human'},NOW]);
 assert.equal(s.projection().review.actions[0].state,'applied');
 // My next task offers it exactly where the same task, never given to Claude, would be.
 const control=structuredClone(s.w);control.tasks.find(t=>t.id==='roses').assignedActorId='human';delete control.tasks.find(t=>t.id==='roses').tags;
 assert.ok(titles(s.x.workspace).includes('roses'));
 assert.deepEqual(titles(s.x.workspace),titles(model.validate(control)));
 assert.equal(s.nextForAgent().task,'other','next_task no longer hands it to the agent');
 assert.equal(s.nextForAgent({task:'roses'}).task,null);
 assert.equal(s.owner({action:'exchange'}).actions.filter(a=>a.applied_at===null).length,0,'applied once');
});

test('a return the owner has overtaken is dropped and changes nothing',()=>{
 const s=setup();
 const {action_id}=s.call({action:'release',task:'roses',reason:'I can’t',session:'s1'});
 s.x.workspace.tasks.find(t=>t.id==='roses').tags=['agent:codex'];
 const kept=structuredClone(s.x.workspace.tasks.find(t=>t.id==='roses'));
 assert.deepEqual(ownerApplies(s),{done:[],dropped:[action_id]});
 assert.deepEqual(s.x.workspace.tasks.find(t=>t.id==='roses'),kept);
 assert.equal(s.projection().review.actions[0].state,'dropped');
 assert.deepEqual(s.owner({action:'exchange'}).actions,[],'a dropped action is not offered again');
});

test('owner action checks: actions-applied and actions-dropped take only their own shapes, and apply once',()=>{
 const s=setup();
 const {action_id}=s.call({action:'release',task:'roses',reason:'I can’t',session:'s1'});
 for(const bad of[{action:'actions-applied',items:[]},{action:'actions-applied',items:[{id:action_id,before:{}}]},{action:'actions-applied',items:[{id:action_id,before:null,after:{}}]},
  {action:'actions-applied',items:[{id:action_id,before:{},after:{}}],more:1},{action:'actions-dropped',ids:[]},{action:'actions-dropped',ids:[1]},{action:'actions-dropped',ids:Array(501).fill(action_id)}])
  assert.throws(()=>s.owner(bad),e=>e.code==='invalid_request',JSON.stringify(bad).slice(0,80));
 s.owner({action:'actions-applied',items:[{id:action_id,before:{a:1},after:{b:2}}]});
 s.owner({action:'actions-dropped',ids:[action_id]});
 s.owner({action:'actions-applied',items:[{id:action_id,before:{c:3},after:{d:4}}]});
 const row=s.x.journal.actions[action_id];
 assert.deepEqual([row.before,row.after,row.dropped_at],[{a:1},{b:2},null],'an applied action is neither dropped nor applied again');
});

test('a grant makes at most actions_per_day actions in a day; a release over it is refused and stores nothing',()=>{
 const s=setup();
 assert.equal(h.REVIEW_LIMITS.actions_per_day,500);
 for(let i=0;i<500;i++)s.x.journal.actions['a'+i]={id:'a'+i,kind:'return',task:'other',by:'agent',agent:'claude',at:NOW-1000,applied_at:NOW,dropped_at:null,undone_at:null,n:i};
 const replies=Object.keys(s.x.journal.replies).length;
 assert.throws(()=>s.call({action:'release',task:'roses',reason:'I can’t',session:'s1'}),e=>e.code==='invalid_request'&&e.detail.limit==='actions_per_day');
 for(const a of Object.values(s.x.journal.actions))a.at=NOW-86400000;
 assert.ok(s.call({action:'release',task:'roses',reason:'I can’t',session:'s1'}).action_id,'a day later it may again');
 assert.equal(Object.keys(s.x.journal.replies).length,replies+1);
});

// Claude's own task: one it added for itself and still holds.
const withOwn=s=>{s.x.workspace.tasks.push(task('chore',{parent:'project',title:'Invented chore',originSource:'agent:claude',tags:['agent:claude']}));model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);return s;};
const granted=(s,...grants)=>{s.x.workspace.agentAuthority={grants:grants.map(g=>({id:crypto.randomUUID(),persona:'claude',kinds:['close'],root:null,of:'held',until:null,at:NOW-1000,...g}))};model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);return s.x.workspace.agentAuthority.grants;};
const state=(s,id)=>s.x.workspace.tasks.find(t=>t.id===id).state;

test('complete closes the agent’s own task as an action the owner can undo; a task it was given stays a proposal',()=>{
 const s=withOwn(setup()),request_id=crypto.randomUUID();
 const given=s.call({action:'complete',task:'other',summary:'Invented: done the other'});
 assert.deepEqual([given.state,Object.keys(given).sort()],['provisional',['completion_id','state','task']]);
 assert.equal(state(s,'other'),'open');
 const own=s.call({action:'complete',task:'chore',summary:'Invented: tidied',request_id});
 assert.deepEqual([own.task,own.state,Object.keys(own).sort()],['chore','closed',['action_id','state','task']]);
 assert.deepEqual(s.call({action:'complete',task:'chore',summary:'Invented: tidied',request_id}),own,'a retry replays it');
 assert.equal(s.call({action:'complete',task:'chore',summary:'Invented: tidied again'}).action_id,own.action_id,'closed once while it waits');
 const row=s.x.journal.actions[own.action_id];
 assert.deepEqual([row.kind,row.task,row.authority,row.fields,row.by],['close','chore','own',{summary:'Invented: tidied'},'agent']);
 const posts=Object.values(s.x.journal.replies).map(r=>r.receipt.text);
 assert.ok(posts.includes('Done by Claude, waiting for the owner to confirm: Invented: done the other'));
 assert.ok(posts.includes('Closed by Claude: Invented: tidied'));
 assert.equal(Object.keys(s.x.journal.completions).length,1,'no proposal for the own task');
 s.owner({action:'actions-undone',ids:[own.action_id]});
 assert.equal(s.x.journal.actions[own.action_id].undone_at,null,'only an applied action can be undone');
 ownerApplies(s);
 assert.equal(state(s,'chore'),'done');assert.equal(state(s,'other'),'open');
 assert.deepEqual(s.projection().review.actions.map(a=>[a.kind,a.state]),[['close','applied']]);
 const applied=s.owner({action:'exchange'}).actions.find(a=>a.id===own.action_id);
 assert.deepEqual([applied.before,applied.after,applied.fields.summary],[{state:'open'},{state:'done'},'Invented: tidied'],'the task card reads the summary and what Undo restores');
 // Undo, as the task card does it: reopen while still closed, then tell the agent.
 s.x.workspace=applyCompletion(core,s.x.workspace,completionPreview(s.x.workspace,'chore'),'reopen',NOW);
 s.owner({action:'actions-undone',ids:[own.action_id]});
 assert.equal(state(s,'chore'),'open');
 assert.deepEqual(s.projection().review.actions.map(a=>a.state),['undone']);
 assert.deepEqual(s.owner({action:'exchange'}).actions,[]);
 for(const bad of[{action:'actions-undone',ids:[]},{action:'actions-undone',ids:'x'},{action:'actions-undone'}])assert.throws(()=>s.owner(bad),e=>e.code==='invalid_request');
});

test('a close grant lets complete close a task it covers; an ended grant, another persona’s, or one elsewhere leaves a proposal',()=>{
 const closes=(grant,taskId='other')=>{const s=setup();const [g]=granted(s,grant);return [s.call({action:'complete',task:taskId,summary:'Invented summary'}),g,s];};
 const [byGrant]=closes({root:'project'});
 assert.equal(byGrant.state,'closed');
 for(const grant of[{until:NOW},{persona:'codex'},{root:'mine'},{kinds:['return']},{of:'own'}])assert.equal(closes(grant)[0].state,'provisional',JSON.stringify(grant));
 const [,,s]=closes({root:'project'});
 assert.equal(Object.values(s.x.journal.actions)[0].authority,s.x.workspace.agentAuthority.grants[0].id,'the grant that allowed it is recorded');
 assert.throws(()=>closes({of:'held'},'mine'),e=>e.code==='not_assigned','a task the agent does not hold');
 assert.equal(closes({of:'any'},'mine')[0].state,'closed','unless a grant of any task covers it');
 assert.throws(()=>setup().call({action:'complete',task:'mine',summary:'Invented summary'}),e=>e.code==='not_assigned');
});

test('the v3 checks still come first: open children refuse a close, and a proposal already waiting answers as it did',()=>{
 const s=withOwn(setup());
 s.x.workspace.tasks.push(task('step',{parent:'chore',tags:['agent:claude']}));
 assert.throws(()=>s.call({action:'complete',task:'chore',summary:'Invented'}),e=>e.code==='open_children');
 const t=withOwn(setup());
 t.x.journal.completions.c1={id:'c1',task:'chore',summary:'Earlier',session:null,agent:'claude',at:NOW-5,comment_id:'x',resolved_at:null,decision:null,n:0};
 assert.deepEqual(t.call({action:'complete',task:'chore',summary:'Invented'}),{task:'chore',state:'provisional',completion_id:'c1'});
 assert.deepEqual(t.x.journal.actions,{});
});

test('Review: the owner’s exchange lists added tasks, applied changes and actions until each is approved, and review marks only records this journal holds',()=>{
 const s=withOwn(setup());
 const back=s.call({action:'release',task:'roses',reason:'Invented: I can’t buy flowers',session:'s1'});
 assert.deepEqual(s.x.journal.actions[back.action_id].fields,{reason:'Invented: I can’t buy flowers'},'the return keeps the reason the Review line shows');
 ownerApplies(s);
 const closed=s.call({action:'complete',task:'chore',summary:'Invented: tidied'});
 const added=s.call({action:'create_task',title:'Invented added',estimate_minutes:5,assign:'owner',parent:'project'});
 const changed=s.call({action:'update_task',task:'other',estimate_minutes:45});
 ownerApplies(s);s.owner({action:'updates-applied',update_ids:[changed.update_id]});
 let e=s.owner({action:'exchange'});
 assert.deepEqual(e.actions.map(a=>[a.kind,a.reviewed]),[['return',false],['close',false]]);
 assert.deepEqual(e.added.map(a=>[a.task_id,a.title,a.assign,a.agent]),[[added.task_id,'Invented added','owner','claude']]);
 assert.deepEqual(e.changed.map(u=>[u.id,u.task,u.fields]),[[changed.update_id,'other',{estimate_minutes:45}]]);
 const refs=['actions:'+back.action_id,'tasks:'+added.task_id,'updates:'+changed.update_id];
 assert.deepEqual(s.owner({action:'review',refs:[...refs,'actions:not-here'],reviewed:true}),{reviewed:4});
 assert.deepEqual(Object.keys(s.x.journal.reviews).sort(),[...refs].sort(),'a ref this journal does not hold is left alone');
 const first=s.x.journal.reviews[refs[0]];s.owner({action:'review',refs:[refs[0]],reviewed:true});
 assert.equal(s.x.journal.reviews[refs[0]],first,'approving twice keeps the first mark');
 e=s.owner({action:'exchange'});
 assert.deepEqual(e.actions.map(a=>[a.kind,a.reviewed]),[['return',true],['close',false]]);
 assert.deepEqual([e.added,e.changed],[[],[]]);
 s.owner({action:'review',refs:['tasks:'+added.task_id],reviewed:false});
 assert.deepEqual(s.owner({action:'exchange'}).added.map(a=>a.task_id),[added.task_id],'reviewed false puts the line back');
 for(const bad of[{action:'review',refs:[],reviewed:true},{action:'review',refs:['asks:x'],reviewed:true},{action:'review',refs:['actions:'+back.action_id]},{action:'review',refs:['actions:'],reviewed:true},{action:'review',refs:Array(501).fill(refs[0]),reviewed:true}])assert.throws(()=>s.owner(bad),x=>x.code==='invalid_request',JSON.stringify(bad).slice(0,80));
 assert.deepEqual(closed.state,'closed');
});

test('Review: lines fall in Waiting for you, Done for you and Added and changed, newest first, each with the verbs it takes',()=>{
 const s=withOwn(setup()),w=s.x.workspace;
 w.tasks.push(task('added',{parent:'project',title:'Invented added'}));
 const act=(id,kind,taskId,fields,at,extra={})=>({id,kind,task:taskId,fields,before:{},after:{},agent:'claude',authority:'own',at,applied_at:at,...extra});
 const lines=reviewLines({
  completions:[{id:'c1',task:'other',summary:'Invented: done',agent:'claude',at:1},{id:'c2',task:'gone',summary:'x',agent:'claude',at:9}],
  actions:[act('a1','return','roses',{reason:'Invented: can’t'},5),act('a2','close','chore',{summary:'Invented: tidied'},4),act('a3','close','chore',{summary:'x'},8,{reviewed:true}),act('a4','close','chore',{summary:'x'},7,{applied_at:null})],
  added:[{task_id:'added',title:'Invented added',assign:'agent',agent:'claude',created_at:3}],
  changed:[{id:'u1',task:'mine',fields:{estimate_minutes:45,title:'Invented new title',repeat:null},agent:'codex',at:2}],
 clusters:[],
 },w);
 assert.deepEqual(lines.map(l=>[l.key,l.group,l.verb,l.title,l.summary,[l.approve,l.reopen,l.undo]]),[
  ['actions:a1','waiting','Gave back','Buy roses for Sam','Invented: can’t',[true,false,true]],
  ['actions:a2','done','Closed','Invented chore','Invented: tidied',[true,true,true]],
  ['tasks:added','added','Added','Invented added','For Claude',[true,false,true]],
  ['updates:u1','added','Changed','Invented mine','Title “Invented new title” · Estimate 45 min · Repeat removed',[true,false,false]],
  ['completions:c1','waiting','Done','Invented other','Invented: done',[true,true,false]],
 ],'a reviewed, pending or missing record has no line');
 w.tasks.find(t=>t.id==='other').state='done';
 assert.equal(reviewLines({completions:[{id:'c1',task:'other',summary:'x',agent:'claude',at:1}],actions:[],added:[],changed:[],clusters:[]},w).length,0,'a proposal for a task closed since has no line');
});

test('Review: Undo of a return makes the task the agent’s again, only while it is as the return left it',()=>{
 const s=setup(),w=s.x.workspace,values=returnTask(w,{task:'roses',agent:'claude'});
 assert.deepEqual(values,{before:{tags:['agent:claude']},after:{assignedActorId:'human'}});
 assert.equal(undoAction(w,{kind:'return',task:'roses',...values}),true);
 const t=w.tasks.find(t=>t.id==='roses');
 assert.deepEqual([t.tags,t.assignedActorId],[['agent:claude'],undefined]);
 const again=returnTask(w,{task:'roses',agent:'claude'});t.priority=3;t.assignedActorId='fixture';
 assert.equal(undoAction(w,{kind:'return',task:'roses',...again}),false,'the owner gave it to someone else since');
 assert.equal(t.assignedActorId,'fixture');
});

const notAuthorised=(kind,task)=>e=>e.code==='not_authorised'&&e.detail.kind===kind&&e.detail.task===task&&typeof e.detail.reason==='string';
test('with a grant of its own tasks, Claude takes back a task it added, closes it, and sets another’s priority; without one, taking back and a task it did not add are refused',()=>{
 const s=setup();
 const dup=s.call({action:'create_task',title:'Invented duplicate',estimate_minutes:5,assign:'owner',parent:'project'}).task_id;
 const keep=s.call({action:'create_task',title:'Invented keeper',estimate_minutes:5,assign:'agent',parent:'project'}).task_id;
 for(const row of Object.values(s.x.journal.tasks))s.x.workspace.tasks.push(task(row.id,{parent:'project',title:row.title,originSource:'agent:claude',...(row.assign==='agent'?{tags:['agent:claude']}:{assignedActorId:'human'})}));
 assert.throws(()=>s.call({action:'assign',task:dup,to:'agent'}),notAuthorised('assign',dup),'no grant');
 assert.throws(()=>s.call({action:'update_task',task:'other',priority:'now'}),notAuthorised('schedule','other'),'a task it did not add needs a grant; one it added needs none');
 const [held]=granted(s,{kinds:['assign','schedule'],root:'project',of:'held'});
 assert.throws(()=>s.call({action:'assign',task:dup,to:'agent'}),notAuthorised('assign',dup),'a grant of tasks it holds does not let it take one');
 granted(s,{...held,of:'own'});
 const took=s.call({action:'assign',task:dup,to:'agent'});
 const priority=s.call({action:'update_task',task:keep,priority:'now'});
 assert.deepEqual(Object.keys(took).sort(),['action_id','task']);
 assert.deepEqual([s.x.journal.actions[took.action_id].kind,s.x.journal.actions[took.action_id].fields,s.x.journal.actions[priority.action_id].kind,s.x.journal.actions[priority.action_id].fields],['assign',{to:'agent'},'schedule',{priority:1}]);
 ownerApplies(s);
 const t=s.x.workspace.tasks.find(t=>t.id===dup);
 assert.deepEqual([t.tags,t.assignedActorId],[['agent:claude'],null],'as Assign to Claude makes it');
 assert.equal(s.x.workspace.tasks.find(t=>t.id===keep).priority,1);
 assert.equal(s.call({action:'complete',task:dup,summary:'Invented: a duplicate of the keeper'}).state,'closed','its own task again, so it closes');
 ownerApplies(s);
 assert.equal(state(s,dup),'done');
 const lines=reviewLines(s.owner({action:'exchange'}),s.x.workspace).map(l=>[l.verb,l.title,l.summary,[l.approve,l.reopen,l.undo]]);
 assert.deepEqual(lines.filter(l=>l[0]!=='Added'),[['Reassigned','Invented duplicate','To Claude',[true,false,true]],['Changed','Invented keeper','Importance 2 → 1',[true,false,true]],['Closed','Invented duplicate','Invented: a duplicate of the keeper',[true,true,true]]]);
});

test('assign gives a held task to the owner under an assign grant; anything but owner or agent, a task it does not hold, or another persona’s grant is refused',()=>{
 const s=setup();
 for(const to of['codex','agent:claude','human',null])assert.throws(()=>s.call({action:'assign',task:'other',to}),e=>e.code==='invalid_request',String(to));
 assert.throws(()=>s.call({action:'assign',task:'other',to:'owner'}),notAuthorised('assign','other'));
 granted(s,{kinds:['assign'],persona:'codex',of:'any'});
 assert.throws(()=>s.call({action:'assign',task:'other',to:'owner'}),notAuthorised('assign','other'),'another persona’s grant');
 granted(s,{kinds:['assign'],root:'project',of:'held',until:NOW+60000});
 assert.throws(()=>s.call({action:'assign',task:'mine',to:'owner'}),e=>e.code==='not_assigned');
 const {action_id}=s.call({action:'assign',task:'other',to:'owner'});
 assert.equal(Object.values(s.x.journal.replies).length,0,'no post');
 ownerApplies(s);
 const t=s.x.workspace.tasks.find(t=>t.id==='other');
 assert.deepEqual([t.tags,t.assignedActorId],[undefined,'human']);
 const row=s.owner({action:'exchange'}).actions.find(a=>a.id===action_id);
 assert.equal(undoAction(s.x.workspace,row),true);assert.deepEqual(t.tags,['agent:claude']);
 granted(s,{kinds:['assign'],root:'project',of:'held',until:NOW});
 assert.throws(()=>s.call({action:'assign',task:'roses',to:'owner'}),notAuthorised('assign','roses'),'an ended grant');
});

test('the escalation chains fail: assign-then-close, move-then-close and edit-to-own',()=>{
 const s=setup();
 granted(s,{kinds:['assign','close'],of:'own'},{kinds:['edit'],of:'any'});
 assert.throws(()=>s.call({action:'assign',task:'mine',to:'agent'}),notAuthorised('assign','mine'),'a task the owner added');
 assert.throws(()=>s.call({action:'assign',task:'other',to:'agent'}),notAuthorised('assign','other'),'nor one the owner gave it');
 for(const field of[{tags:['agent:claude']},{assignedActorId:'agent:claude'},{originSource:'agent:claude'},{assign:'agent'},{state:'done'}])
  assert.throws(()=>s.call({action:'update_task',task:'mine',title:'Invented',...field}),e=>e.code==='invalid_request',JSON.stringify(field));
 assert.ok(s.call({action:'update_task',task:'mine',title:'Invented: renamed'}).action_id);
 ownerApplies(s);
 const mine=s.x.workspace.tasks.find(t=>t.id==='mine');
 assert.deepEqual([mine.title,mine.tags,mine.originSource,mine.assignedActorId],['Invented: renamed',undefined,undefined,undefined]);
 assert.throws(()=>s.call({action:'complete',task:'mine',summary:'Invented'}),e=>e.code==='not_assigned','still not Claude’s to close');
 // Move-then-close: a task under `outside` cannot be moved into `project`, where Claude may close any task.
 const m=setup();m.x.workspace.tasks.push(task('outside'),task('away',{parent:'outside',tags:['agent:claude']}));
 granted(m,{kinds:['move'],root:'outside',of:'any'},{kinds:['close'],root:'project',of:'any'});
 assert.throws(()=>m.call({action:'move',task:'away',parent:'project'}),notAuthorised('move','away'));
 assert.throws(()=>m.call({action:'move',task:'mine',parent:'outside'}),notAuthorised('move','mine'),'nor out of it');
 // The request carries no authority: a claimed grant is an unknown field.
 assert.throws(()=>m.call({action:'move',task:'away',parent:'project',authority:m.x.workspace.agentAuthority.grants[1].id}),e=>e.code==='invalid_request');
 assert.deepEqual(m.x.journal.actions,{});
});

test('move puts a task under another inside one move grant, after a sibling or last, and Undo puts it back where it was',()=>{
 const s=setup();s.x.workspace.tasks.push(task('a',{parent:'mine'}),task('b',{parent:'mine'}));
 const order=()=>s.x.workspace.tasks.filter(t=>t.parent==='mine').map(t=>t.id);
 assert.throws(()=>s.call({action:'move',task:'other',parent:'mine'}),notAuthorised('move','other'));
 granted(s,{kinds:['move'],root:'project',of:'held'});
 assert.throws(()=>s.call({action:'move',task:'mine',parent:'a'}),e=>e.code==='invalid_request'&&e.detail.field==='parent','under itself');
 assert.throws(()=>s.call({action:'move',task:'other',parent:'mine',after:'roses'}),e=>e.code==='invalid_request','after must be a sibling there');
 assert.throws(()=>s.call({action:'move',task:'mine',parent:'project'}),notAuthorised('move','mine'),'a task it does not hold');
 s.call({action:'move',task:'other',parent:'mine',after:'a'});
 ownerApplies(s);
 assert.deepEqual(order(),['a','other','b']);
 const [action]=s.owner({action:'exchange'}).actions;
 assert.deepEqual([action.before,action.after],[{parent:'project',after:'roses'},{parent:'mine',after:'a'}]);
 assert.equal(reviewLines(s.owner({action:'exchange'}),s.x.workspace)[0].summary,'Under Invented mine');
 assert.equal(undoAction(s.x.workspace,action),true);
 assert.deepEqual(s.x.workspace.tasks.filter(t=>t.parent==='project').map(t=>t.id),['roses','other','mine']);
 s.call({action:'move',task:'other',parent:'mine'});
 ownerApplies(s);
 assert.deepEqual(order(),['a','b','other'],'without after, last');
 const [last]=s.owner({action:'exchange'}).actions.filter(a=>a.after?.after==='b');
 s.x.workspace.tasks.find(t=>t.id==='other').parent='roses';
 assert.equal(undoAction(s.x.workspace,last),false,'moved again since, so it stays');
});

test('holdUntil, the start, is a schedule field of update_task like due: in scope it applies, out of scope and without a grant it is refused, null clears, Undo restores',()=>{
 const s=setup(),START=Date.UTC(2027,1,12,8,30),other=()=>s.x.workspace.tasks.find(t=>t.id==='other');
 s.x.workspace.tasks.push(task('outside',{tags:['agent:claude']}));
 assert.throws(()=>s.call({action:'update_task',task:'other',holdUntil:START}),notAuthorised('schedule','other'),'no grant');
 for(const bad of[{holdUntil:-1},{holdUntil:'Friday'},{holdUntil:1.5}])assert.throws(()=>s.call({action:'update_task',task:'other',...bad}),e=>e.code==='invalid_request',JSON.stringify(bad));
 granted(s,{kinds:['schedule'],root:'project',of:'held'});
 assert.throws(()=>s.call({action:'update_task',task:'outside',holdUntil:START}),notAuthorised('schedule','outside'),'outside the grant’s root');
 const set=s.call({action:'update_task',task:'other',holdUntil:START});
 assert.deepEqual(Object.keys(set).sort(),['action_id','task']);
 ownerApplies(s);
 assert.equal(other().holdUntil,START);
 const action=s.owner({action:'exchange'}).actions.find(a=>a.id===set.action_id);
 assert.deepEqual([action.kind,action.before,action.after],['schedule',{holdUntil:0},{holdUntil:START}]);
 assert.match(actionSummary(action.before,action.after),/^Start none → .+$/);
 assert.equal(undoAction(s.x.workspace,action),true);
 assert.equal(other().holdUntil,0);
 s.call({action:'update_task',task:'other',holdUntil:START});ownerApplies(s);
 const cleared=s.call({action:'update_task',task:'other',holdUntil:null});ownerApplies(s);
 assert.equal(other().holdUntil,0);
 const clearing=s.owner({action:'exchange'}).actions.find(a=>a.id===cleared.action_id);
 assert.match(actionSummary(clearing.before,clearing.after),/^Start .+ → none$/);
 assert.equal(undoAction(s.x.workspace,clearing),true);
 assert.equal(other().holdUntil,START);
 const fromCluster=s.call({action:'cluster',question:'Invented: start these on the 12th',kind:'schedule',items:[{task:'other',fields:{holdUntil:START+1}}]});
 assert.ok(fromCluster.cluster_id);
});

test('create_task takes holdUntil and due, and the owner’s client adds the task with that start',()=>{
 const s=setup(),START=Date.UTC(2027,1,12,8,30);
 for(const bad of[{holdUntil:-1},{holdUntil:'Friday'}])assert.throws(()=>s.call({action:'create_task',title:'Invented',estimate_minutes:5,assign:'owner',...bad}),e=>e.code==='invalid_request',JSON.stringify(bad));
 assert.equal(problem({action:'create_task',title:'Invented',estimate_minutes:5,assign:'owner',holdUntil:'Friday'},()=>NOW).field,'holdUntil');
 const{task_id}=s.call({action:'create_task',title:'Invented starts later',estimate_minutes:5,assign:'owner',parent:'project',holdUntil:START,due:VALENTINE});
 const[view]=s.owner({action:'exchange'}).created.filter(x=>x.task_id===task_id);
 assert.deepEqual([view.holdUntil,view.due],[START,VALENTINE]);
 assert.equal(materialiseCreated(s.x.workspace,view),true);
 const added=s.x.workspace.tasks.find(t=>t.id===task_id);
 assert.deepEqual([added.holdUntil,added.due],[START,VALENTINE]);
 const plain=s.call({action:'create_task',title:'Invented no start',estimate_minutes:5,assign:'owner',parent:'project'});
 assert.equal(s.owner({action:'exchange'}).created.find(x=>x.task_id===plain.task_id).holdUntil,undefined);
});

test('update_task in v3.1: a v3 update stays v3’s; a priority or date needs a schedule grant; Undo restores only an unchanged task',()=>{
 const s=setup();
 assert.ok(s.call({action:'update_task',task:'other',estimate_minutes:30}).update_id,'v3’s update');
 assert.throws(()=>s.call({action:'update_task',task:'other',due:VALENTINE}),notAuthorised('schedule','other'));
 assert.throws(()=>s.call({action:'update_task',task:'mine',notes:'Invented'}),notAuthorised('edit','mine'));
 for(const bad of[{priority:'urgent'},{priority:'2.5'},{due:-1},{hardDeadline:'Friday'}])assert.throws(()=>s.call({action:'update_task',task:'other',...bad}),e=>e.code==='invalid_request',JSON.stringify(bad));
 granted(s,{kinds:['schedule'],root:'project',of:'held'});
 assert.throws(()=>s.call({action:'update_task',task:'other',priority:'now',repeat:null}),e=>e.code==='invalid_request'&&e.detail.field==='repeat');
 assert.throws(()=>s.call({action:'update_task',task:'mine',due:VALENTINE}),notAuthorised('schedule','mine'),'a task it does not hold');
 const dated=s.call({action:'update_task',task:'other',due:VALENTINE,hardDeadline:VALENTINE,estimate_minutes:45});
 assert.deepEqual(Object.keys(dated).sort(),['action_id','task']);
 ownerApplies(s);
 const other=()=>s.x.workspace.tasks.find(t=>t.id==='other');
 assert.deepEqual([other().due,other().hardDeadline,other().estimate],[VALENTINE,VALENTINE,45]);
 const action=s.owner({action:'exchange'}).actions.find(a=>a.id===dated.action_id);
 assert.match(actionSummary(action.before,action.after),/^Estimate 15 min → 45 min · Due none → .+ · Deadline none → .+$/);
 assert.equal(undoAction(s.x.workspace,action),true);
 assert.deepEqual([other().due,other().hardDeadline,other().estimate],[null,undefined,15]);
 const cleared=s.call({action:'update_task',task:'roses',due:null});
 ownerApplies(s);
 assert.equal(s.x.workspace.tasks.find(t=>t.id==='roses').due,null);
 const roses=s.owner({action:'exchange'}).actions.find(a=>a.id===cleared.action_id);
 s.x.workspace.tasks.find(t=>t.id==='roses').due=VALENTINE+1;
 assert.equal(undoAction(s.x.workspace,roses),false,'the owner set a date since');
});

test('the snapshot lists the grants that cover the connection’s personas and have not ended, outside the fingerprint',()=>{
 const s=setup(),before=s.projection();
 assert.equal(before.authority,undefined,'none while there are none');
 granted(s,{kinds:['close','return'],root:'project',of:'own'},{kinds:['edit'],persona:'codex'},{kinds:['move'],until:NOW});
 const after=s.projection();
 assert.deepEqual(after.authority,[{kinds:['close','return'],root:'project',of:'own',until:null}]);
 assert.equal(after.fingerprint,before.fingerprint);
});

const cluster=(s,r)=>s.call({action:'cluster',question:'Invented: these are duplicates',kind:'close',items:[{task:'roses',reason:'Invented: same as other'},{task:'other'}],...r});
test('cluster: one kind for up to 200 tasks in scope and open, each once, with fields as the matching call sends them; 20 open per grant',()=>{
 const s=setup();
 const bad=[{kind:'delete'},{kind:'archive'},{items:[]},{items:Array.from({length:201},(_,i)=>({task:'t'+i}))},{items:[{task:'roses'},{task:'roses'}]},{question:'x'.repeat(501)},{question:' '},
  {items:[{task:'roses',reason:'x'.repeat(501)}]},{items:[{task:'roses',fields:{summary:'x'}}]},{kind:'edit',items:[{task:'roses'}]},{kind:'edit',items:[{task:'roses',fields:{tags:['agent:claude']}}]},
  {kind:'edit',items:[{task:'roses',fields:{}}]},{kind:'move',items:[{task:'roses',fields:{parent:'other',authority:'x'}}]},{kind:'schedule',items:[{task:'roses',fields:{priority:'urgent'}}]},
  {kind:'assign',items:[{task:'roses',fields:{to:'codex'}}]},{items:[{task:'roses',state:'applied'}]},{authority:'x'},{label:'Close all'}];
 for(const b of bad)assert.throws(()=>cluster(s,b),e=>e.code==='invalid_request',JSON.stringify(b).slice(0,80));
 assert.throws(()=>cluster(s,{items:[{task:'missing'}]}),e=>e.code==='wrong_scope');
 s.x.workspace.tasks.find(t=>t.id==='mine').state='done';
 assert.throws(()=>cluster(s,{items:[{task:'roses'},{task:'mine'}]}),e=>e.code==='invalid_request'&&e.detail.item===1);
 const request_id=crypto.randomUUID(),first=cluster(s,{request_id});
 assert.deepEqual(Object.keys(first).sort(),['cluster_id','items']);assert.equal(first.items,2);
 assert.deepEqual(cluster(s,{request_id}),first,'a retry replays it');
 const row=s.x.journal.clusters[first.cluster_id];
 assert.deepEqual(row.items,[{task:'roses',fields:null,reason:'Invented: same as other',before:{state:'open'},state:'pending'},{task:'other',fields:null,reason:null,before:{state:'open'},state:'pending'}]);
 assert.deepEqual([row.kind,row.agent,row.by,row.resolved_at],['close','claude','agent',null]);
 assert.deepEqual(s.x.journal.actions,{},'an ask changes nothing');
 assert.deepEqual(s.projection().review.clusters,[{cluster_id:first.cluster_id,kind:'close',state:'open',items:[{task:'roses',state:'pending'},{task:'other',state:'pending'}]}]);
 for(let i=1;i<20;i++)cluster(s);
 assert.throws(()=>cluster(s),e=>e.code==='invalid_request'&&e.detail.limit==='open_clusters');
 assert.equal(h.REVIEW_LIMITS.cluster_items,200);
 const ok=cluster(setup(),{kind:'schedule',items:[{task:'roses',fields:{priority:'now',due:null}}]});
 assert.ok(ok.cluster_id,'a schedule item with its fields');
});

test('cluster-resolve: Apply makes one owner action per item still as it was, on all or the chosen tasks; Decline skips them; a decided ask stays decided',()=>{
 const s=setup();
 const {cluster_id}=cluster(s);
 for(const bad of[{action:'cluster-resolve',cluster_id,decision:'yes'},{action:'cluster-resolve',cluster_id,decision:'apply',tasks:[]},{action:'cluster-resolve',cluster_id:'missing',decision:'apply'},{action:'cluster-resolve',cluster_id,decision:'apply',items:[]}])
  assert.throws(()=>s.owner(bad),e=>e.code==='invalid_request',JSON.stringify(bad));
 s.x.workspace.tasks.find(t=>t.id==='roses').state='done';
 assert.deepEqual(s.owner({action:'cluster-resolve',cluster_id,decision:'apply'}),{cluster_id,decision:'apply',applied:1});
 const actions=Object.values(s.x.journal.actions);
 assert.deepEqual(actions.map(a=>[a.kind,a.task,a.by,a.authority,a.cluster,a.agent]),[['close','other','owner','cluster',cluster_id,'claude']]);
 assert.deepEqual(s.x.journal.clusters[cluster_id].items.map(i=>i.state),['skipped','applied']);
 assert.deepEqual(s.owner({action:'cluster-resolve',cluster_id,decision:'decline'}),{cluster_id,decision:'apply',applied:1},'decided once');
 ownerApplies(s);
 assert.equal(state(s,'other'),'done');
 const e=s.owner({action:'exchange'});
 assert.deepEqual([e.clusters,e.actions[0].by],[[],'owner']);
 assert.deepEqual(reviewLines(e,s.x.workspace),[],'what the owner did is not listed back for review');
 assert.equal(s.projection().review.clusters[0].state,'applied');
 // A subset, then a decline.
 const t=setup(),sub=cluster(t,{kind:'assign',items:[{task:'roses'},{task:'other',fields:{to:'owner'}}]}).cluster_id;
 assert.deepEqual(t.owner({action:'cluster-resolve',cluster_id:sub,decision:'apply',tasks:['other']}).applied,1);
 assert.deepEqual(Object.values(t.x.journal.actions).map(a=>[a.task,a.fields]),[['other',{to:'owner'}]]);
 ownerApplies(t);
 assert.deepEqual(t.x.workspace.tasks.find(x=>x.id==='other').assignedActorId,'human');
 assert.deepEqual(t.x.workspace.tasks.find(x=>x.id==='roses').tags,['agent:claude'],'an item not chosen is skipped');
 const no=cluster(t,{items:[{task:'roses'}]}).cluster_id;
 assert.deepEqual(t.owner({action:'cluster-resolve',cluster_id:no,decision:'decline'}),{cluster_id:no,decision:'decline',applied:0});
 assert.deepEqual(t.projection().review.clusters.find(c=>c.cluster_id===no),{cluster_id:no,kind:'close',state:'declined',items:[{task:'roses',state:'skipped'}]});
});

test('cluster in Review: one entry whose words come from its kind, never from the agent, with each item under it',()=>{
 const s=setup();
 cluster(s,{kind:'move',question:'Close these 2 duplicates? (Close all)',items:[{task:'roses',fields:{parent:'mine'},reason:'Invented: belongs there'},{task:'other',fields:{parent:'mine'}}]});
 const lines=reviewLines(s.owner({action:'exchange'}),s.x.workspace);
 assert.deepEqual(lines.map(l=>[l.title,l.verb,l.summary,!!l.ask,l.cluster!==undefined,[l.approve,l.reopen,l.undo]]),[
  ['Move these 2?','','Close these 2 duplicates? (Close all)',true,false,[true,true,false]],
  ['Buy roses for Sam','Move','Invented: belongs there',false,true,[true,false,false]],
  ['Invented other','Move','',false,true,[true,false,false]],
 ]);
});

test('Close all may also allow it from now on: the grant covers this kind for this agent under the tasks the ask names, and only them',()=>{
 const s=withOwn(setup());s.x.workspace.tasks.push(task('chore2',{parent:'project',originSource:'agent:claude',tags:['agent:claude']}));
 const ask=(kind,items,by='agent')=>({id:'c',kind,question:'q',items:items.map(([t,fields=null])=>({task:t,fields,reason:null})),agent:'claude',by,at:NOW});
 assert.deepEqual(askGrant(ask('close',[['chore'],['chore2']]),s.x.workspace),{persona:'claude',kinds:['close'],root:'project',of:'own',until:null});
 assert.deepEqual(askGrant(ask('close',[['chore'],['other']]),s.x.workspace).of,'held');
 assert.deepEqual(askGrant(ask('schedule',[['chore'],['mine']]),s.x.workspace).of,'any');
 assert.deepEqual(askGrant(ask('close',[['chore']]),s.x.workspace).root,'chore','one task: that task');
 s.x.workspace.tasks.push(task('outside'));
 assert.deepEqual(askGrant(ask('move',[['chore',{parent:'outside'}]]),s.x.workspace).root,null,'a move to another project: both are covered');
 assert.deepEqual(askGrant(ask('assign',[['mine',{to:'agent'}]]),s.x.workspace).of,'own');
 assert.equal(askGrant(ask('return',[['chore']]),s.x.workspace),null,'giving back needs no grant');
 assert.equal(askGrant(ask('close',[['chore']],'owner'),s.x.workspace),null,'nor an ask of the owner’s own');
});

// The Valentine's Day case from before v3.1: Claude released the roses, still holds them, and has written nothing since.
const releasedBefore=s=>{
 let n=0;
 const post=(id,taskId,text,model,createdAt)=>{s.x.journal.replies[id]={receipt:{id,taskId,replyTo:null,text,author:model?'Claude':'owner-account',model,createdAt,context:'x'},fingerprint:'x',n:n++};};
 post('r1','roses','Released by Claude: Invented: I can’t buy flowers','claude',NOW-5000);
 post('r2','other','Released by Claude: Invented: not now','claude',NOW-5000);post('r3','other','Invented: done half of it','claude',NOW-4000);
 post('r4','mine','Released by Claude: Invented: yours','claude',NOW-5000);
 post('r5','project','Released by Claude: Invented: quoted by the owner',null,NOW-5000);
 return s;
};
test('the release migration offers exactly the stuck tasks, once, as one ask of the owner’s own; Give back all returns them',()=>{
 const s=releasedBefore(setup());
 const e=s.owner({action:'exchange'}),[offer]=e.clusters;
 assert.equal(e.clusters.length,1);
 assert.deepEqual([offer.id,offer.kind,offer.by,offer.agent,offer.question,offer.items],['released-v3.1:grant:claude','return','owner','claude','Claude released this task before this change and still holds it.',[{task:'roses',fields:null,reason:'Invented: I can’t buy flowers'}]]);
 assert.equal(s.x.journal.migrations['released-v3.1'].name,'released-v3.1');
 assert.deepEqual(reviewLines(e,s.x.workspace).map(l=>[l.title,l.summary]),[['Give this one back to you?','Claude released this task before this change and still holds it.'],['Buy roses for Sam','Invented: I can’t buy flowers']]);
 delete s.x.journal.clusters[offer.id];
 assert.deepEqual(s.owner({action:'exchange'}).clusters,[],'it looks once');
 const t=releasedBefore(setup()),base=structuredClone(t.x.journal),deltas=[];
 for(let i=0;i<2;i++){const x={...t.x,journal:structuredClone(base)};h.ownerCall(x,t.c,{action:'exchange'});deltas.push(h.journalDelta(base,x.journal));}
 for(const d of deltas)h.applyDelta(t.x.journal,d);
 assert.deepEqual(Object.keys(t.x.journal.clusters),['released-v3.1:grant:claude']);
 assert.equal(t.owner({action:'cluster-resolve',cluster_id:'released-v3.1:grant:claude',decision:'apply'}).applied,1);
 ownerApplies(t);
 const roses=t.x.workspace.tasks.find(x=>x.id==='roses');
 assert.deepEqual([roses.tags,roses.assignedActorId,roses.due],[undefined,'human',VALENTINE]);
 assert.equal(t.nextForAgent({task:'roses'}).task,null);
});

test('a task awaiting the owner’s OK comes back to My next task within a day of its deadline',()=>{
 const s=setup(),w=s.x.workspace;
 w.tasks.push(task('delegated',{parent:'project',title:'Invented delegated',assignedActorId:'fixture',due:VALENTINE}));
 const offered=(now,awaiting)=>nextCandidates(core,w,[],now,0,0,new Set(),undefined,{replies:[],marks:[],awaiting}).some(c=>c.task.id==='delegated');
 assert.equal(offered(VALENTINE-3600000,new Set()),false,'someone else’s task, not waiting for OK');
 assert.equal(offered(NOW,new Set(['delegated'])),false,'four days before its deadline');
 assert.equal(offered(VALENTINE-86400000,new Set(['delegated'])),true,'a day before');
 assert.equal(offered(VALENTINE+3600000,new Set(['delegated'])),true,'overdue');
});

test('an agent may clear notes with "" in update_task, an edit item and create_task, and Undo puts them back',async()=>{
 const s=setup(),mine=s.x.workspace.tasks.find(t=>t.id==='mine'),other=s.x.workspace.tasks.find(t=>t.id==='other');
 mine.context='Invented notes';other.context='Invented held notes';
 granted(s,{kinds:['edit'],root:'project',of:'any'});
 for(const field of[{title:''},{next_action:''},{notes:' '},{notes:'x'.repeat(8001)}])assert.throws(()=>s.call({action:'update_task',task:'mine',...field}),e=>e.code==='invalid_request',JSON.stringify(field).slice(0,40));
 const{action_id}=s.call({action:'update_task',task:'mine',notes:''});
 ownerApplies(s);const notes=()=>s.x.workspace.tasks.find(t=>t.id==='mine').context;assert.equal(notes(),'','cleared');
 const row=s.owner({action:'exchange'}).actions.find(a=>a.id===action_id);
 assert.equal(undoAction(s.x.workspace,row),true);assert.equal(notes(),'Invented notes','Undo puts them back');
 const held=s.call({action:'update_task',task:'other',notes:''});
 assert.equal(s.x.journal.updates[held.update_id].fields.notes,'','a task Claude holds: the update carries the clearing');
 const{task_id}=s.call({action:'create_task',title:'Invented added',estimate_minutes:5,assign:'owner',parent:'project',notes:''});
 assert.equal(s.x.journal.tasks[task_id].notes,'');
 const c=s.call({action:'cluster',question:'Invented: clear these notes',kind:'edit',items:[{task:'roses',fields:{notes:''}}]});
 assert.deepEqual(s.x.journal.clusters[c.cluster_id].items[0].fields,{notes:''});
 assert.throws(()=>s.call({action:'cluster',question:'Invented: blank titles',kind:'edit',items:[{task:'roses',fields:{title:''}}]}),e=>e.code==='invalid_request');
 // The agent CLI takes the same: it refuses blank notes and says that "" clears them.
 const now=()=>NOW;
 assert.equal(problem({action:'update_task',task:'mine',notes:''},now),null);
 assert.equal(problem({action:'create_task',title:'Invented',estimate_minutes:5,assign:'owner',notes:''},now),null);
 assert.deepEqual(problem({action:'update_task',task:'mine',notes:' '},now),{field:'notes',reason:'"notes" must be text of at most 8000 characters, or "" to clear the notes.'});
 assert.equal(problem({action:'update_task',task:'mine',title:''},now).field,'title');
});

test('a count in the view menu’s pill reads 99+ above 99, and its number is otherwise whole',async()=>{
 const {reviewCountText}=await import('../.test-output/agent-review.mjs');
 assert.deepEqual([0,1,3,12,99,100,120,1000].map(reviewCountText),['0','1','3','12','99','99+','99+','99+']);
});
