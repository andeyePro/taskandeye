process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{applyAction,undoAction,applyLifecycleAction,LIFECYCLE_KINDS}=await import('../.test-output/agent-exchange.mjs');
const{doneByAgents}=await import('../.test-output/agent-review.mjs');
const{checkProjection}=await import('../scripts/hosted-agent/projection.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const{problem}=await import('../scripts/hosted-agent/projection.mjs');

const NOW=Date.UTC(2027,1,10,9),DAY=86400000,DUE=Date.UTC(2027,1,12,17);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
const say=(s,id,taskId,extra={})=>s.x.workspace.messages.push({id,taskId,author:'local',model:null,createdAt:NOW-1000,text:'Invented: please do this',replyTo:null,...extra});
function setup(){
 const w=model.workspace('empty');
 w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('plain',{parent:'project'}),task('made',{parent:'project',originSource:'agent:claude'}),task('done',{parent:'project',state:'done'}),task('other',{parent:'project'}),task('outside')];
 w.messages=[];
 model.declareFeatures(w);model.validate(w);
 let n=0;
 const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>NOW,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']};
 return {x,c,call:r=>h.applyAgentCall(x,c,{agent:'claude',...r}),owner:r=>h.ownerCall(x,c,r),find:id=>x.workspace.tasks.find(t=>t.id===id)};
}
const notAuthorised=kind=>e=>e.code==='not_authorised'&&e.detail.kind===kind;
function ownerApplies(s){
 const done=[];
 for(const a of s.owner({action:'exchange'}).actions.filter(a=>a.applied_at===null)){
  const v=LIFECYCLE_KINDS.includes(a.kind)?applyLifecycleAction(core,s.x.workspace,a)?.values:applyAction(s.x.workspace,a);
  if(v)done.push({id:a.id,...v});
 }
 if(done.length)s.owner({action:'actions-applied',items:done});
}

test('a schedule is refused with no grant and no asked_in, or an asked_in that is not a message',()=>{
 const s=setup();
 assert.throws(()=>s.call({action:'update_task',task:'plain',due:DUE}),notAuthorised('schedule'));
 assert.throws(()=>s.call({action:'update_task',task:'plain',due:DUE,asked_in:'nothing'}),notAuthorised('schedule'));
});

test('the owner’s message on that task authorises the change; the action says as asked, shows in Review with a link, and Undo works',()=>{
 const s=setup();say(s,'m1','plain');
 const{action_id}=s.call({action:'update_task',task:'plain',due:DUE,asked_in:'m1'});
 assert.equal(s.x.journal.actions[action_id].authority,'asked:m1');
 ownerApplies(s);
 assert.equal(s.find('plain').due,DUE);
 const snap=s.owner({action:'exchange'}),record=snap.actions.find(a=>a.id===action_id);
 const[line]=doneByAgents({actions:[{...record,reviewed:true}]},s.x.workspace,NOW);
 assert.deepEqual([line.asked,line.message,line.summary.startsWith('As you asked.'),line.undo],[true,'m1',true,true]);
 assert.equal(undoAction(s.x.workspace,record),true);
 assert.equal(s.find('plain').due,null);
});

test('the agent’s own receipt names the message',()=>{
 const s=setup();say(s,'m1','plain');
 const{action_id}=s.call({action:'update_task',task:'plain',holdUntil:DUE,asked_in:'m1'});
 const review=checkProjection(JSON.parse(JSON.stringify({...h.agentSnapshot(s.x,s.c),exchange:h.exchangeState(s.x,s.c),images:[],at:new Date(NOW).toISOString()}))).review.actions.find(a=>a.action_id===action_id);
 assert.equal(review.asked_in,'m1');
});

test('asked_in on a message of another task, not the owner’s, too old, for another agent, withdrawn or from the future is refused',()=>{
 const s=setup();
 say(s,'elsewhere','other');say(s,'agent','plain',{author:'agent:claude'});say(s,'old','plain',{createdAt:NOW-7*DAY-1});say(s,'codex','plain',{to:'agent:codex'});
 say(s,'owner','plain',{to:'owner'});say(s,'gone','plain',{withdrawnAt:NOW-10});say(s,'future','plain',{createdAt:NOW+1000});say(s,'other-connection','plain',{to:'agent:claude#another'});
 for(const m of ['elsewhere','agent','old','codex','owner','gone','future','other-connection'])assert.throws(()=>s.call({action:'update_task',task:'plain',due:DUE,asked_in:m}),notAuthorised('schedule'),m);
 say(s,'week','plain',{createdAt:NOW-7*DAY});say(s,'mine','plain',{to:'agent:claude'});say(s,'this','plain',{to:'agent:claude#grant'});
 for(const m of ['week','mine','this'])s.call({action:'update_task',task:'plain',due:DUE,asked_in:m});
});

test('a message on the parent does not authorise a change to a task under it',()=>{
 const s=setup();say(s,'up','project');
 assert.throws(()=>s.call({action:'update_task',task:'plain',due:DUE,asked_in:'up'}),notAuthorised('schedule'));
});

test('one message authorises at most 20 writes',()=>{
 const s=setup();say(s,'m1','plain');
 for(let i=0;i<20;i++)s.call({action:'update_task',task:'plain',due:DUE+i,asked_in:'m1'});
 assert.throws(()=>s.call({action:'update_task',task:'plain',due:DUE+99,asked_in:'m1'}),notAuthorised('schedule'));
});

test('edits of tasks the agent does not hold, move, reopen, abandon and complete are authorised by asked_in the same way',()=>{
 const s=setup();say(s,'m1','plain');say(s,'m2','done');say(s,'m3','other');
 const kinds=[{action:'update_task',task:'plain',title:'Invented new title'},{action:'move',task:'plain',parent:'other'},{action:'reopen',task:'done'},{action:'abandon',task:'other',reason:'Invented: not needed'},{action:'complete',task:'plain',summary:'Invented: done'}];
 const ask={update_task:'m1',move:'m1',reopen:'m2',abandon:'m3',complete:'m1'};
 for(const r of kinds)assert.throws(()=>s.call(r),e=>e.code==='not_authorised'||e.code==='not_assigned',r.action);
 for(const r of kinds)assert.ok(s.call({...r,asked_in:ask[r.action]}),r.action);
 assert.deepEqual(Object.values(s.x.journal.actions).map(a=>a.authority),['asked:m1','asked:m1','asked:m2','asked:m3','asked:m1']);
});

test('an agent changes a task it added with no grant and no asked_in, held or handed to the owner; another agent’s or the owner’s still needs one',()=>{
 const s=setup();
 for(const r of[{action:'update_task',task:'made',due:DUE},{action:'update_task',task:'made',title:'Invented retitle'},{action:'move',task:'made',parent:'other'},{action:'abandon',task:'made',reason:'Invented: not needed'}])assert.ok(s.call(r),r.action);
 assert.deepEqual(Object.values(s.x.journal.actions).map(a=>a.authority),['own','own','own','own']);
 s.find('made').originSource='agent:codex';
 assert.throws(()=>s.call({action:'update_task',task:'made',due:DUE+1}),notAuthorised('schedule'),'another agent’s');
 assert.throws(()=>s.call({action:'update_task',task:'plain',due:DUE}),notAuthorised('schedule'),'the owner’s');
});

test('what is not a reversible task change takes no asked_in',()=>{
 const s=setup();say(s,'m1','plain');
 for(const r of[{action:'delete_task',task:'plain',reason:'Invented'},{action:'assign',task:'plain',to:'owner'},{action:'delegate',task:'plain',to:'owner'}])assert.throws(()=>s.call({...r,asked_in:'m1'}),e=>e.code==='invalid_request',r.action);
});

test('the agent CLI accepts asked_in on the writes that take it, and names it when not text',()=>{
 assert.equal(problem({action:'update_task',task:'plain',due:DUE,asked_in:'m1'},()=>NOW),null);
 assert.equal(problem({action:'move',task:'plain',parent:'other',asked_in:7},()=>NOW).field,'asked_in');
});
