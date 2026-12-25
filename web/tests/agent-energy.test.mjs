process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{materialiseCreated,applyTaskUpdate}=await import('../.test-output/agent-exchange.mjs');
const{changeSummary,actionSummary}=await import('../.test-output/agent-review.mjs');
const{problem,capabilities,localExchange}=await import('../scripts/hosted-agent/projection.mjs');

const NOW=Date.UTC(2027,1,10,9);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function setup(root='project'){
 const w=model.workspace('empty');
 w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('child',{parent:'project'})];
 let n=0;
 const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>NOW,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root,personas:['claude']};
 return {x,call:r=>h.applyAgentCall(x,c,{agent:'claude',...r})};
}
const add={action:'create_task',title:'Choose layout',estimate_minutes:5,assign:'agent'};
const invalid=e=>e.code==='invalid_request';

test('create_task takes body and mind, and the task joins the workspace rated',()=>{
 const s=setup(),made=s.call({...add,body:2,mind:1});
 const created=h.ownerCall(s.x,{account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']},{action:'exchange'}).created.find(c=>c.task_id===made.task_id);
 assert.equal(created.body,2);assert.equal(created.mind,1);
 assert.equal(materialiseCreated(s.x.workspace,created),true);
 const t=s.x.workspace.tasks.find(t=>t.id===made.task_id);assert.equal(t.bodyEnergy,2);assert.equal(t.mindEnergy,1);
 assert.ok(model.workspaceFeatures(s.x.workspace).includes('energy-v1'));
});
test('0 or nothing is not rated: no field is written',()=>{
 const s=setup(),made=s.call({...add,body:0});
 const created=h.ownerCall(s.x,{account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']},{action:'exchange'}).created.find(c=>c.task_id===made.task_id);
 assert.equal(created.body,undefined);materialiseCreated(s.x.workspace,created);
 const t=s.x.workspace.tasks.find(t=>t.id===made.task_id);assert.equal(t.bodyEnergy,undefined);assert.equal(t.mindEnergy,undefined);
});
test('a level that is not a whole number of 0 or more is refused on create_task and update_task',()=>{
 const s=setup(),own=s.call(add).task_id;
 for(const bad of [-1,1.5,'2',null,NaN,Infinity,[1]]){
  assert.throws(()=>s.call({...add,body:bad}),invalid,JSON.stringify(bad));
  assert.throws(()=>s.call({...add,mind:bad}),invalid,JSON.stringify(bad));
  assert.throws(()=>s.call({action:'update_task',task:own,body:bad}),invalid,JSON.stringify(bad));
  assert.throws(()=>s.call({action:'update_task',task:own,mind:bad}),invalid,JSON.stringify(bad));
 }
});
test('update_task sets or takes away a level on a task the agent holds, and the owner device applies it',()=>{
 const s=setup(),own=s.call(add).task_id,owner=r=>h.ownerCall(s.x,{account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']},r);
 materialiseCreated(s.x.workspace,owner({action:'exchange'}).created.find(c=>c.task_id===own));
 const first=s.call({action:'update_task',task:own,body:3,mind:2});assert.ok(first.update_id);
 const fix=owner({action:'exchange'}).updates.find(u=>u.id===first.update_id);
 assert.equal(fix.body,3);assert.equal(applyTaskUpdate(s.x.workspace,fix),true);
 let t=s.x.workspace.tasks.find(t=>t.id===own);assert.equal(t.bodyEnergy,3);assert.equal(t.mindEnergy,2);
 const clear=s.call({action:'update_task',task:own,body:0});
 applyTaskUpdate(s.x.workspace,owner({action:'exchange'}).updates.find(u=>u.id===clear.update_id));
 t=s.x.workspace.tasks.find(t=>t.id===own);assert.equal(t.bodyEnergy,undefined,'0 takes the level away');assert.equal(t.mindEnergy,2);
});
test('on a task the agent does not hold, a level needs an edit grant, as the estimate does',()=>{
 const s=setup();
 assert.throws(()=>s.call({action:'update_task',task:'child',body:2}),e=>e.code==='not_assigned'||e.code==='not_authorised');
});
test('a change in words says the level',()=>{
 assert.equal(changeSummary({body:2,mind:0}),'Body energy 2 · Mind energy 0');
 assert.equal(actionSummary({bodyEnergy:undefined},{bodyEnergy:3}),'Body energy none → 3');
});
test('the agent CLI checks the fields, and capabilities advertises agent-energy-v1',()=>{
 assert.equal(problem({...add,body:2,mind:0},()=>NOW),null);
 assert.equal(problem({action:'update_task',task:'child',mind:1},()=>NOW),null);
 for(const bad of [-1,1.5,'1'])for(const call of [{...add,body:bad},{action:'update_task',task:'child',mind:bad}])assert.equal(problem(call,()=>NOW)?.field,Object.hasOwn(call,'body')?'body':'mind');
 const x=localExchange({tasks:[],messages:[],replies:[],root:'project',fingerprint:'',images:[],exchange:{asks:[],completions:[],created:[],spent:{},policy:null,personal:null}},{account:'a',now:()=>NOW});
 try{assert.ok(capabilities(x,{action:'capabilities'}).features.includes('agent-energy-v1'));}finally{x.close();}
});
test('help describes both levels in the terse style',async()=>{
 const{GUIDE,guide}=await import('../scripts/hosted-agent/guide.mjs').then(m=>({GUIDE:m.GUIDE,guide:m.default??m.help??m.guide}));
 const text=typeof GUIDE==='string'?GUIDE:typeof guide==='function'?String(guide()):'';
 assert.match(text,/create_task \/ update_task \{body\?,mind\?\}/);assert.match(text,/agent-energy-v1/);
});
