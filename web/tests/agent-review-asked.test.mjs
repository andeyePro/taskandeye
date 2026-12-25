import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const model=await import('../.test-output/model.mjs');
const{askedFor,approveDone,branchOf,doneByAgents,reviewLines}=await import('../.test-output/agent-review.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const NOW=Date.UTC(2027,1,10,9);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function setup(){
 const w=model.workspace('empty');
 w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('rosie',{title:'Rosie',tags:['agent:claude']}),task('step',{parent:'rosie'}),task('added',{parent:'step',originSource:'agent:claude',tags:['agent:claude']}),
  task('errands'),task('milk',{parent:'errands'}),task('notes',{originSource:'agent:claude',tags:['agent:claude']}),task('plan'),task('venue',{parent:'plan'})];
 w.messages=[];
 model.declareFeatures(w);return model.validate(w);
}
const say=(w,id,taskId,at,extra={})=>w.messages.push({id,taskId,author:'local',model:null,createdAt:at,text:'Invented: please sort this',replyTo:null,...extra});
const asked=(w,kind,taskId,extra={})=>askedFor(w,{agent:'claude',kind,task:taskId,at:NOW,...extra},NOW);

test('asked for: a change on a task the owner gave the agent, or anywhere under it, needs no review; one elsewhere does',()=>{
 const w=setup();
 for(const id of['rosie','step','added'])assert.equal(asked(w,'edit',id),true,id);
 for(const id of['errands','milk'])assert.equal(asked(w,'edit',id),false,id);
 assert.equal(asked(w,'close','notes'),false,'a task the agent added for itself is not a request');
 assert.equal(askedFor(w,{agent:'codex',kind:'edit',task:'step',at:NOW},NOW),false,'Rosie was given to Claude, not Codex');
 assert.equal(branchOf(w,'added'),'rosie');assert.equal(branchOf(w,'rosie'),'rosie');
});

test('asked for: only the kinds a request invites; giving back and reassigning still wait',()=>{
 const w=setup();
 for(const kind of['add','change','close','edit','schedule'])assert.equal(asked(w,kind,'step'),true,kind);
 for(const kind of['return','assign','delete','grant'])assert.equal(asked(w,kind,'rosie'),false,kind);
});

test('asked for: a move counts only inside the branch, and the branch’s own task never moves on its own say',()=>{
 const w=setup();
 assert.equal(asked(w,'move','added',{from:'step',to:'rosie'}),true,'from a step to the branch’s top');
 assert.equal(asked(w,'move','step',{from:'rosie',to:'errands'}),false,'out of the branch');
 assert.equal(asked(w,'move','milk',{from:'errands',to:'rosie'}),false,'into it from outside');
 assert.equal(asked(w,'move','rosie',{from:null,to:'plan'}),false,'the branch itself');
 assert.equal(asked(w,'move','rosie',{to:'step'}),false,'the branch itself, where it was not recorded');
 assert.equal(asked(w,'move_messages','step',{to:'added'}),true,'messages to a task in the branch');
 assert.equal(asked(w,'move_messages','step',{to:'milk'}),false,'messages out of it');
});

test('asked for: the owner wrote to the agent on a task, before the change: a message to it, or a reply to its message',()=>{
 const w=setup();
 assert.equal(asked(w,'edit','venue'),false,'nothing was said');
 say(w,'m1','plan',NOW+1,{to:'agent:claude'});
 assert.equal(asked(w,'edit','venue'),false,'said after the change');
 say(w,'m2','plan',NOW-5,{to:'agent:codex'});
 assert.equal(asked(w,'edit','venue'),false,'said to Codex');
 say(w,'m3','plan',NOW-4,{to:'agent:claude',withdrawnAt:NOW-3});
 assert.equal(asked(w,'edit','venue'),false,'withdrawn');
 say(w,'m4','plan',NOW-2,{to:'agent:claude'});
 assert.equal(asked(w,'edit','venue'),true,'a message to Claude on the branch’s top');
 assert.equal(asked(w,'add','venue'),true);assert.equal(asked(w,'return','plan'),false,'still not a give-back');
 const v=setup();
 v.messages.push({id:'c1',taskId:'errands',author:'agent:claude',model:'invented-model',createdAt:NOW-9,text:'Invented: shall I?',replyTo:null});
 say(v,'r1','errands',NOW-8,{replyTo:'c1'});
 assert.equal(asked(v,'close','milk'),true,'a reply to Claude’s message, with no To');
 say(v,'r2','plan',NOW-8);
 assert.equal(asked(v,'edit','venue'),false,'a message to nobody in particular');
});

test('asked for: a kind the owner allowed without asking needs no review wherever the grant covers it, until it ends',()=>{
 const w=setup(),grant=(g)=>{w.agentAuthority={grants:[{id:'5f0c8a7e-0000-4000-8000-000000000001',persona:'claude',kinds:['edit'],root:'errands',of:'any',until:null,at:NOW-1,...g}]};};
 grant({});
 assert.equal(asked(w,'edit','milk'),true);assert.equal(asked(w,'schedule','milk'),false,'another kind');
 assert.equal(asked(w,'edit','plan'),false,'outside its root');
 grant({until:NOW});assert.equal(asked(w,'edit','milk'),false,'ended');
 grant({persona:'codex'});assert.equal(asked(w,'edit','milk'),false,'Codex’s grant');
 grant({kinds:['close'],root:null,of:'own'});assert.equal(asked(w,'close','notes'),true,'its own task, closed under a close grant');
});

const act=(id,kind,taskId,fields,at,extra={})=>({id,kind,task:taskId,fields,before:{},after:{},agent:'claude',authority:'own',at,applied_at:at,...extra});
const journal=()=>({
 completions:[{id:'c1',task:'rosie',summary:'Invented: done my part',agent:'claude',at:9}],
 actions:[act('a1','return','step',{reason:'Invented: can’t'},8),act('a2','close','notes',{summary:'Invented: tidied'},7),act('a3','edit','added',{},6),act('a4','edit','milk',{},5),act('a5','edit','step',{},4,{reviewed:true}),act('a6','edit','milk',{},3,{reviewed:true})],
 added:[{task_id:'added',title:'Invented added',assign:'agent',agent:'claude',created_at:2}],
 changed:[{id:'u1',task:'milk',fields:{estimate_minutes:45},agent:'claude',at:1}],
 clusters:[],
});

test('Review: lines say which were asked for; Review lists the rest, and Done by agents keeps the approved asked ones',()=>{
 const w=setup(),lines=reviewLines(journal(),w,NOW);
 assert.deepEqual(lines.map(l=>[l.key,l.verb,l.asked]),[
  ['completions:c1','Done',true],['actions:a1','Gave back',false],['actions:a2','Closed',false],['actions:a3','Changed',true],
  ['actions:a4','Changed',false],['tasks:added','Added',true],['updates:u1','Changed',false],
 ]);
 assert.deepEqual(lines.filter(l=>!l.asked).map(l=>l.key),['actions:a1','actions:a2','actions:a4','updates:u1'],'what Review still lists');
 assert.deepEqual(doneByAgents(journal(),w,NOW).map(l=>[l.key,l.verb,l.undo]),[['actions:a5','Changed',true]],'approved and asked for, with Undo; an approved unasked one is not listed');
 w.tasks.find(t=>t.id==='rosie').tags=undefined;
 assert.equal(reviewLines(journal(),w,NOW)[0].asked,false,'once the owner takes Rosie back, its Done waits in Review');
});

test('the Rosie case: Approve on a Done whose task has open steps approves it and leaves the task open; without steps it closes',()=>{
 const w=setup();
 const r=approveDone(core,w,'rosie');
 assert.deepEqual([r.open,r.workspace],[true,null],'approved, and Rosie stays open: its steps are not Review lines');
 assert.equal(w.tasks.find(t=>t.id==='rosie').state,'open');
 const line=reviewLines(journal(),w,NOW).find(l=>l.key==='completions:c1');
 assert.deepEqual([line.title,line.approve],['Rosie',true]);
 const done=approveDone(core,w,'milk');
 assert.equal(done.open,false);assert.equal(done.workspace.tasks.find(t=>t.id==='milk').state,'done');
});
