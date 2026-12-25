import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask}from'../.test-output/model.mjs';import{searchTasks}from'../.test-output/navigation.mjs';
import{NO_PEOPLE_FILTER,UNAVAILABLE,filtering,narrowPeople,peopleAllow,taskPeople,unavailableAllow}from'../.test-output/outline-filters.mjs';
const opt={scope:'all',author:'any'},agent=(persona,task)=>persona==='claude'?'grant:c1':`agent:${persona}`;
const people=w=>t=>taskPeople(t,w.personal?.humanId,undefined,agent);
function fixture(){
 const w=workspace('empty'),add=(title,parent=null,fields={})=>{const t=Object.assign(newTask(title,parent),fields);w.tasks.push(t);return t;};
 const project=add('Invented project'),quote=add('Invented quote',project.id,{originSource:'agent:claude'}),log=add('Invented log',null,{originSource:'agent:claude',tags:['agent:claude']});
 const review=add('Invented review',null,{tags:['agent:claude']}),errand=add('Invented errand'),done=add('Invented filed note',project.id,{originSource:'agent:codex',state:'done'});
 return {w,project,quote,log,review,errand,done};
}
const ids=r=>[...r.matches].sort();
test('who set a task and who it is for: the owner, an agent by its connection, nobody only where the workspace names a person',()=>{
 const {w,project,quote,log,review,done}=fixture(),of=people(w);
 assert.deepEqual(of(project),{setBy:'owner',assignedTo:'owner'});assert.deepEqual(of(quote),{setBy:'grant:c1',assignedTo:'owner'});
 assert.deepEqual(of(log),{setBy:'grant:c1',assignedTo:'grant:c1'});assert.deepEqual(of(review),{setBy:'owner',assignedTo:'grant:c1'});
 assert.deepEqual(of(done),{setBy:'agent:codex',assignedTo:'owner'},'an agent with no connection is its persona');
 assert.equal(taskPeople(project,undefined,'claude',agent).setBy,'grant:c1','the journal names the author until the origin does');
 const me='human-1';assert.equal(taskPeople(project,me,undefined,agent).assignedTo,'nobody');assert.equal(taskPeople({...project,assignedActorId:me},me,undefined,agent).assignedTo,'owner');
 assert.equal(taskPeople({...project,assignedActorId:'imported-1'},me,undefined,agent).assignedTo,'other');
});
test('choices are either-or within a filter and must all hold across the two',()=>{
 const p={setBy:'grant:c1',assignedTo:'owner'};
 assert.equal(filtering(NO_PEOPLE_FILTER),false);assert.equal(peopleAllow(NO_PEOPLE_FILTER,p),true);
 assert.equal(peopleAllow({setBy:['owner','grant:c1'],assignedTo:[]},p),true);assert.equal(peopleAllow({setBy:['owner'],assignedTo:[]},p),false);
 assert.equal(peopleAllow({setBy:[],assignedTo:['grant:c1','owner']},p),true);assert.equal(peopleAllow({setBy:['grant:c1'],assignedTo:['grant:c1']},p),false);
 assert.equal(peopleAllow({setBy:['grant:c1'],assignedTo:['owner']},p),true);assert.equal(filtering({setBy:[],assignedTo:['nobody']}),true);
});
test('set by, assigned to and both narrow each view, keeping ancestors as context and the tree unchanged',()=>{
 const {w,project,quote,log,review,errand,done}=fixture(),before=structuredClone(w),narrow=(status,f,query='')=>narrowPeople(w.tasks,searchTasks(w,query,opt,status),f,people(w));
 const byClaude={setBy:['grant:c1'],assignedTo:[]},forClaude={setBy:[],assignedTo:['grant:c1']},both={setBy:['grant:c1'],assignedTo:['owner']};
 assert.deepEqual(ids(narrow('all',byClaude)),[quote.id,log.id].sort());assert.deepEqual([...narrow('all',byClaude).visible].sort(),[project.id,quote.id,log.id].sort(),'the project stays above Claude’s quote');
 assert.deepEqual(ids(narrow('not-completed',forClaude)),[log.id,review.id].sort());
 assert.deepEqual(ids(narrow('not-completed',both)),[quote.id]);assert.deepEqual([...narrow('not-completed',both).visible].sort(),[project.id,quote.id].sort());
 assert.deepEqual(ids(narrow('completed',byClaude)),[]);assert.deepEqual(ids(narrow('completed',{setBy:['agent:codex','grant:c1'],assignedTo:[]})),[done.id]);
 assert.deepEqual([...narrow('completed',{setBy:['agent:codex'],assignedTo:[]}).visible].sort(),[project.id,done.id].sort(),'an open ancestor stays above a completed match');
 assert.deepEqual(ids(narrow('not-completed',{setBy:['owner'],assignedTo:['owner']})),[project.id,errand.id].sort());
 assert.deepEqual(ids(narrow('all',{setBy:[],assignedTo:['nobody']})),[],'nobody is never the owner’s own task where the workspace names no person');
 assert.deepEqual(ids(narrow('all',NO_PEOPLE_FILTER)),ids(searchTasks(w,'',opt,'all')),'no filter leaves the view as it is');
 assert.deepEqual(w,before);
});
test('filters and search must both hold; a message hit goes with its task',()=>{
 const {w,quote,review}=fixture();w.messages=[{id:'m1',taskId:review.id,author:'local',model:null,text:'invented needle',createdAt:1000,replyTo:null},{id:'m2',taskId:quote.id,author:'local',model:null,text:'invented needle',createdAt:1000,replyTo:null}];
 const found=searchTasks(w,'needle',opt,'not-completed'),r=narrowPeople(w.tasks,found,{setBy:['owner'],assignedTo:[]},people(w));
 assert.deepEqual(ids(found),[quote.id,review.id].sort());assert.deepEqual(ids(r),[review.id]);assert.deepEqual([...r.messageHits.keys()],[review.id]);
});
const WAITS={'future-start':'held','needs-first':'blocked','another-device':'device','another-place':'place','with-agent':'agent','awaiting-reply':'reply'};
test('Available lists the six reasons Next leaves a task out for, in the order the menu shows them',()=>{
 assert.deepEqual(UNAVAILABLE.map(u=>[u.key,u.wait,u.label]),[['future-start','held','Future start'],['needs-first','blocked','Blocked by task'],['another-device','device','Another device'],['another-place','place','Another place'],['with-agent','agent','With an agent'],['awaiting-reply','reply','Awaiting a reply']]);
 assert.deepEqual(Object.fromEntries(UNAVAILABLE.map(u=>[u.key,u.wait])),WAITS);
});
test('each Available reason hides only the tasks Next leaves out for it',()=>{
 for(const [key,wait] of Object.entries(WAITS)){
  const f={setBy:[],assignedTo:[],unavailable:[key]};
  assert.equal(filtering(f),true,key);assert.equal(unavailableAllow(f,wait),false,`${key} hides ${wait}`);
  for(const other of Object.values(WAITS).filter(w=>w!==wait))assert.equal(unavailableAllow(f,other),true,`${key} leaves ${other}`);
  for(const view of ['done','abandoned','steps','time',undefined])assert.equal(unavailableAllow(f,view),true,`${key} never hides ${view}`);
 }
});
test('every reason ticked hides every unavailable task but never a done, abandoned or parent task, and none ticked hides nothing',()=>{
 const all={setBy:[],assignedTo:[],unavailable:UNAVAILABLE.map(u=>u.key)};
 for(const wait of Object.values(WAITS))assert.equal(unavailableAllow(all,wait),false,wait);
 for(const view of ['done','abandoned','steps','time',undefined])assert.equal(unavailableAllow(all,view),true,String(view));
 for(const f of [NO_PEOPLE_FILTER,{setBy:[],assignedTo:[],unavailable:[]}]){assert.equal(filtering(f),false);for(const wait of Object.values(WAITS))assert.equal(unavailableAllow(f,wait),true);}
 assert.equal(peopleAllow(all,{setBy:'owner',assignedTo:'owner'},'held'),false);assert.equal(peopleAllow(all,{setBy:'owner',assignedTo:'owner'}),true,'no wait, no hiding');
});
test('Available narrows each view with the people filters and keeps a hidden parent visible above an available step',()=>{
 const {w,project,quote,log,review,errand}=fixture(),of=people(w),before=structuredClone(w);
 const waits=new Map([[project.id,'held'],[log.id,'blocked'],[review.id,'agent'],[errand.id,'device']]),wait=t=>waits.get(t.id);
 const narrow=(f,status='not-completed')=>narrowPeople(w.tasks,searchTasks(w,'',opt,status),f,of,wait);
 assert.deepEqual(ids(narrow({setBy:[],assignedTo:[],unavailable:['needs-first']})),[project.id,quote.id,review.id,errand.id].sort(),'one kind');
 assert.deepEqual(ids(narrow({setBy:[],assignedTo:[],unavailable:Object.keys(WAITS)})),[quote.id],'every kind');
 const stepsOnly=narrow({setBy:[],assignedTo:[],unavailable:Object.keys(WAITS)});
 assert.deepEqual([...stepsOnly.visible].sort(),[project.id,quote.id].sort(),'the held project stays as context for Claude’s quote');
 assert.deepEqual(ids(narrow({setBy:['grant:c1'],assignedTo:[],unavailable:['future-start']})),[quote.id,log.id].sort(),'with Set by, both must hold');
 assert.deepEqual(ids(narrow({setBy:['grant:c1'],assignedTo:[],unavailable:['needs-first']})),[quote.id],'a task hidden for its reason is out whoever set it');
 assert.deepEqual(ids(narrowPeople(w.tasks,searchTasks(w,'',opt,'not-completed'),{setBy:[],assignedTo:[],unavailable:Object.keys(WAITS)},of)),ids(searchTasks(w,'',opt,'not-completed')),'with no waits given, nothing is unavailable');
 assert.deepEqual(w,before,'the tree is unchanged');
});
