process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{localExchange,problem,capabilities}=await import('../scripts/hosted-agent/projection.mjs');
const{TIDY_PARENT_REASON,TIDY_TITLE_REASON}=await import('../scripts/agent-exchange.mjs');

const NOW=Date.UTC(2027,1,10,9);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function setup(root){
 const w=model.workspace('empty');
 w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('child',{parent:'project'}),task('outside')];
 model.declareFeatures(w);model.validate(w);
 let n=0;
 const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>NOW,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root,personas:['claude']};
 return {x,call:r=>h.applyAgentCall(x,c,{agent:'claude',...r})};
}
const add={action:'create_task',title:'Choose layout',estimate_minutes:5,assign:'owner'};
const refusal=(field,reason)=>e=>e.code==='invalid_request'&&e.detail?.field===field&&e.detail.reason===reason;
const local=root=>localExchange({tasks:[],messages:[],replies:[],root,fingerprint:'',images:[],exchange:{asks:[],completions:[],created:[],spent:{},policy:null,personal:null}},{account:'a',now:()=>NOW});

test('a whole-workspace connection must say which branch a new task goes under; one with a root defaults to it',()=>{
 const whole=setup(null);
 assert.throws(()=>whole.call(add),refusal('parent',TIDY_PARENT_REASON));
 assert.equal(Object.keys(whole.x.journal.tasks).length,0,'nothing was queued');
 assert.ok(whole.call({...add,parent:'child'}).task_id);
 const rooted=setup('project'),made=rooted.call(add);
 assert.equal(Object.values(rooted.x.journal.tasks).find(t=>t.id===made.task_id).parent,'project');
});

test('the agent CLI refuses a parentless create_task of a whole-workspace connection before anything is sent',()=>{
 const whole=local(null),rooted=local('project');
 try{
  assert.throws(()=>whole.check(add),refusal('parent',TIDY_PARENT_REASON));
  assert.doesNotThrow(()=>whole.check({...add,parent:'child'}));
  assert.doesNotThrow(()=>rooted.check(add));
 }finally{whole.close();rooted.close();}
});

const untidy=['x'.repeat(61),'Choose\nlayout','Choose layout\r','Choose layout'];
test('a title over 60 characters or with a line break is refused on create_task and update_task, with the field and reason',()=>{
 const s=setup('project');
 for(const title of untidy){
  assert.throws(()=>s.call({...add,title}),refusal('title',TIDY_TITLE_REASON),JSON.stringify(title));
  assert.throws(()=>s.call({action:'update_task',task:'child',title}),refusal('title',TIDY_TITLE_REASON),JSON.stringify(title));
 }
 assert.ok(s.call({...add,title:'é'.repeat(60)}).task_id,'60 characters is allowed, counted as characters');
 const kept=s.call({action:'update_task',task:s.call({...add}).task_id,title:'Pick the colours'});
 assert.ok(kept.update_id);
});

test('the owner’s own long titles and an existing task’s title are not touched by the rule',()=>{
 const s=setup('project');
 s.x.workspace.tasks.find(t=>t.id==='child').title='x'.repeat(200);
 assert.doesNotThrow(()=>model.validate(s.x.workspace));
 assert.ok(s.call({action:'update_task',task:s.call(add).task_id,notes:'Long detail belongs in the notes.'}).update_id);
});

test('the agent CLI refuses an untidy title, alone or with fields only problem() knows, and capabilities advertises agent-tidy-v1',()=>{
 const x=local('project');
 try{
  for(const title of untidy){
   assert.throws(()=>x.check({...add,title}),refusal('title',TIDY_TITLE_REASON));
   assert.throws(()=>x.check({action:'update_task',task:'child',title}),refusal('title',TIDY_TITLE_REASON));
   assert.deepEqual(problem({action:'update_task',task:'child',title,priority:'now'},()=>NOW),{field:'title',reason:TIDY_TITLE_REASON});
   assert.deepEqual(problem({...add,title},()=>NOW),{field:'title',reason:TIDY_TITLE_REASON});
  }
  assert.doesNotThrow(()=>x.check(add));
  assert.deepEqual(capabilities(x,{action:'capabilities'}).features,['agent-tidy-v1','agent-energy-v1']);
  assert.equal(capabilities(x,{action:'capabilities'}).limits.title,500,'the published limit is unchanged');
 }finally{x.close();}
});

const{materialiseCreated,applyTaskUpdate}=await import('../.test-output/agent-exchange.mjs');
const{reviewLines}=await import('../.test-output/agent-review.mjs');
const{askedFor}=await import('../.test-output/agent-review.mjs');

test('a retitle or notes edit of a task the same connection added and still holds is asked-for, so Review lists nothing',()=>{
 const s=setup('project'),owner=r=>h.ownerCall(s.x,{account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']},r);
 const added=s.call({...add,assign:'agent'}).task_id;
 assert.equal(materialiseCreated(s.x.workspace,owner({action:'exchange'}).created.find(x=>x.task_id===added)),true);
 const update=s.call({action:'update_task',task:added,title:'Pick the colours',notes:'Invented notes'});
 const fix=owner({action:'exchange'}).updates.find(u=>u.id===update.update_id);
 assert.equal(applyTaskUpdate(s.x.workspace,fix),true);
 owner({action:'updates-applied',update_ids:[update.update_id]});
 const changed=owner({action:'exchange'}).changed;
 assert.equal(changed.length,1);assert.equal(changed[0].self,true);
 const lines=reviewLines({completions:[],actions:[],added:[],changed,clusters:[]},s.x.workspace,NOW+1);
 assert.deepEqual(lines.map(l=>[l.verb,l.asked]),[['Changed',true]],'listed as asked: the pane approves it itself and keeps it under Done by agents');
});

test('a change without the connection’s own mark is not asked-for by this rule',()=>{
 const w=model.workspace('empty');w.tasks=[task('t',{originSource:'agent:claude'})];
 const deed={agent:'claude',kind:'change',task:'t',at:NOW};
 assert.equal(askedFor(w,deed,NOW),false,'added as Claude, but not marked as this connection’s own');
 assert.equal(askedFor(w,{...deed,self:true},NOW),true);
 assert.equal(askedFor(w,{...deed,kind:'close',self:true},NOW),false,'only fixes, never a close or a Done');
});
