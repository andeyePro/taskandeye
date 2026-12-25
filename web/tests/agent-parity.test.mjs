process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{applyAction,undoAction,materialiseCreated,applyLifecycleAction,undoLifecycleAction,LIFECYCLE_KINDS}=await import('../.test-output/agent-exchange.mjs');
const{actionSummary,doneByAgents,reviewLines}=await import('../.test-output/agent-review.mjs');
const{applyCompletion,completionPreview}=await import('../.test-output/completion.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const{problem}=await import('../scripts/hosted-agent/projection.mjs');

const NOW=Date.UTC(2027,1,10,9);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function setup(){
 const w=model.workspace('empty');
 w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('held',{parent:'project',tags:['agent:claude']}),task('mine',{parent:'project'}),task('outside')];
 model.declareFeatures(w);model.validate(w);
 let n=0;
 const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>NOW,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']};
 return {x,c,call:r=>h.applyAgentCall(x,c,{agent:'claude',...r}),owner:r=>h.ownerCall(x,c,r),find:id=>x.workspace.tasks.find(t=>t.id===id)};
}
const granted=(s,...grants)=>{s.x.workspace.agentAuthority={grants:grants.map(g=>({id:crypto.randomUUID(),persona:'claude',kinds:['schedule'],root:'project',of:'any',until:null,at:NOW-1000,...g}))};model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);};
const notAuthorised=kind=>e=>e.code==='not_authorised'&&e.detail.kind===kind;
const invalid=e=>e.code==='invalid_request';
function ownerApplies(s){
 const due=s.owner({action:'exchange'}).actions.filter(a=>a.applied_at===null),done=[];
 for(const a of due){
  let v=null;
  if(LIFECYCLE_KINDS.includes(a.kind)){const made=applyLifecycleAction(core,s.x.workspace,a);if(made){s.x.workspace=made.workspace;v=made.values;}}
  else v=applyAction(s.x.workspace,a);
  if(v){s.x.workspace.agentAuthority??={grants:[]};done.push({id:a.id,...v});}
 }
 model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);
 if(done.length)s.owner({action:'actions-applied',items:done});
 return done;
}
const applied=(s,id)=>s.owner({action:'exchange'}).actions.find(a=>a.id===id);

test('end times: under a schedule grant an agent sets Deadline and a fixed deadline to a time of day, clears them, and Undo puts them back',()=>{
 const s=setup(),FIVE=Date.UTC(2027,1,12,17,30),NINE=Date.UTC(2027,1,13,9,15);
 assert.throws(()=>s.call({action:'update_task',task:'mine',due:FIVE}),notAuthorised('schedule'),'no grant');
 granted(s,{kinds:['schedule']});
 const set=s.call({action:'update_task',task:'mine',due:FIVE,hardDeadline:NINE,holdUntil:Date.UTC(2027,1,11,8,45)});
 ownerApplies(s);
 assert.deepEqual([s.find('mine').due,s.find('mine').hardDeadline,s.find('mine').holdUntil],[FIVE,NINE,Date.UTC(2027,1,11,8,45)],'each to the minute');
 const action=applied(s,set.action_id);
 const at=new Intl.DateTimeFormat(undefined,{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format;
 assert.equal(actionSummary(action.before,action.after),`Due none → ${at(FIVE)} · Deadline none → ${at(NINE)} · Start none → ${at(Date.UTC(2027,1,11,8,45))}`,'Review says each with its time of day');
 assert.match(at(FIVE),/17:30|5:30/);
 const cleared=s.call({action:'update_task',task:'mine',due:null,hardDeadline:null});
 ownerApplies(s);
 assert.equal(s.find('mine').due,null);assert.equal('hardDeadline' in s.find('mine'),false,'a cleared fixed deadline is gone, as the owner’s Remove deadline leaves it');
 assert.equal(undoAction(s.x.workspace,applied(s,cleared.action_id)),true);
 assert.deepEqual([s.find('mine').due,s.find('mine').hardDeadline],[FIVE,NINE]);
 assert.ok(s.call({action:'cluster',question:'Invented: due at five',kind:'schedule',items:[{task:'held',fields:{due:FIVE,hardDeadline:null}}]}).cluster_id,'a grouped ask takes the same');
 assert.equal(problem({action:'update_task',task:'mine',due:'17:30'},()=>NOW).field,'due','the CLI says which field before anything is sent');
});

test('end times: create_task takes a due and a fixed deadline with their time of day',()=>{
 const s=setup(),FIVE=Date.UTC(2027,1,12,17,30);
 const{task_id}=s.call({action:'create_task',title:'Invented with an end',estimate_minutes:5,assign:'owner',due:FIVE,hardDeadline:FIVE+3600000});
 const view=s.owner({action:'exchange'}).created.find(x=>x.task_id===task_id);
 assert.equal(materialiseCreated(s.x.workspace,view),true);
 const added=s.find(task_id);
 assert.deepEqual([added.due,added.hardDeadline],[FIVE,FIVE+3600000]);
 assert.throws(()=>s.call({action:'create_task',title:'Invented',estimate_minutes:5,assign:'owner',hardDeadline:-1}),invalid);
});

test('reopen and abandon: a close grant covers both, as actions the owner can undo; Abandon posts its reason and needs the steps closed first',()=>{
 const s=setup();
 assert.throws(()=>s.call({action:'abandon',task:'mine',reason:'Invented: no longer wanted'}),notAuthorised('close'),'no grant');
 granted(s,{kinds:['close']});
 const dropped=s.call({action:'abandon',task:'mine',reason:'Invented: no longer wanted'});
 assert.equal(s.x.journal.replies[dropped.comment_id].receipt.text,'Abandoned by Claude: Invented: no longer wanted');
 ownerApplies(s);
 assert.equal(s.find('mine').state,'dropped');
 const action=applied(s,dropped.action_id);
 assert.deepEqual([action.before,action.after],[{state:'open'},{state:'dropped'}]);
 const[line]=reviewLines({actions:[action],completions:[],added:[],changed:[],clusters:[]},s.x.workspace,NOW);
 assert.deepEqual([line.verb,line.summary,line.undo,line.asked],['Abandoned','Invented: no longer wanted',true,true],'the grant makes it asked for');
 s.x.workspace=undoLifecycleAction(core,s.x.workspace,action,NOW);
 assert.equal(s.find('mine').state,'open','Undo reopens it');
 s.x.workspace=applyCompletion(core,s.x.workspace,completionPreview(s.x.workspace,'mine'),'task',NOW);
 const reopened=s.call({action:'reopen',task:'mine'});ownerApplies(s);
 assert.equal(s.find('mine').state,'open');
 s.x.workspace=undoLifecycleAction(core,s.x.workspace,applied(s,reopened.action_id),NOW);
 assert.equal(s.find('mine').state,'done','Undo of a reopen closes it again');
 assert.throws(()=>s.call({action:'reopen',task:'held'}),invalid,'an open task does not reopen');
 assert.throws(()=>s.call({action:'abandon',task:'project',reason:'Invented'}),e=>e.code==='open_children','open steps first');
 assert.throws(()=>s.call({action:'abandon',task:'outside',reason:'Invented'}),e=>e.code==='wrong_scope');
 assert.equal(problem({action:'abandon',task:'mine'},()=>NOW).field,'reason');
});

test('tags and device needs: an edit on a task the agent holds needs no grant, another task needs an edit grant; never an assignment; Undo puts them back',()=>{
 const s=setup();
 const tagged=s.call({action:'update_task',task:'held',add_tags:['errand','on:mac']});
 assert.ok(tagged.action_id,'an action even on a held task, so the owner can undo it');
 ownerApplies(s);
 assert.deepEqual(s.find('held').tags,['agent:claude','errand','on:mac']);
 s.call({action:'update_task',task:'held',add_tags:['on:phone'],remove_tags:['errand']});ownerApplies(s);
 assert.deepEqual(s.find('held').tags,['agent:claude','on:phone'],'a device need replaces the one before');
 assert.equal(undoAction(s.x.workspace,s.owner({action:'exchange'}).actions.at(-1)),true);
 assert.deepEqual(s.find('held').tags,['agent:claude','errand','on:mac']);
 for(const bad of[['agent:codex'],['on:mars'],['on:mac','on:phone'],[''],['two\nlines']])assert.throws(()=>s.call({action:'update_task',task:'held',add_tags:bad}),invalid,JSON.stringify(bad));
 assert.throws(()=>s.call({action:'update_task',task:'held',remove_tags:['agent:claude']}),invalid,'taking an assignment off is give back, not a tag');
 assert.throws(()=>s.call({action:'update_task',task:'mine',add_tags:['errand']}),notAuthorised('edit'));
 granted(s,{kinds:['edit']});
 s.call({action:'update_task',task:'mine',add_tags:['errand']});ownerApplies(s);
 assert.deepEqual(s.find('mine').tags,['errand']);
 assert.equal(problem({action:'update_task',task:'mine',add_tags:['agent:codex']},()=>NOW).field,'add_tags');
});

test('Needs first: add and remove needs under the same rule; never itself, a task above or below it, one that waits on it, or one out of sight',()=>{
 const s=setup();
 s.x.workspace.tasks.push(task('step',{parent:'mine'}));
 const needs=s.call({action:'update_task',task:'held',add_needs:['mine']});ownerApplies(s);
 assert.deepEqual(s.find('held').dependencies,['mine']);
 const action=applied(s,needs.action_id);
 assert.equal(actionSummary(action.before,action.after),'Blocked by task 0 tasks → 1 task');
 granted(s,{kinds:['edit']});
 for(const[t,need]of[['mine','held'],['mine','mine'],['mine','step'],['step','mine']])assert.throws(()=>s.call({action:'update_task',task:t,add_needs:[need]}),e=>e.code==='invalid_request'&&typeof e.detail.reason==='string',t+' needs '+need);
 assert.throws(()=>s.call({action:'update_task',task:'held',add_needs:['outside']}),e=>e.code==='wrong_scope');
 s.call({action:'update_task',task:'held',remove_needs:['mine']});ownerApplies(s);
 assert.deepEqual(s.find('held').dependencies,[]);
 assert.equal(undoAction(s.x.workspace,action),false,'changed since, so it stays');
});

test('aim and review dates: a schedule grant sets and clears Target and Review on, which declare basic dates',()=>{
 const s=setup(),AIM=Date.UTC(2027,1,20,12),REVIEW=Date.UTC(2027,2,1,9);
 assert.throws(()=>s.call({action:'update_task',task:'held',softTarget:AIM}),notAuthorised('schedule'),'a date needs the grant even on a held task');
 granted(s,{kinds:['schedule']});
 const set=s.call({action:'update_task',task:'mine',softTarget:AIM,nextReviewAt:REVIEW});ownerApplies(s);
 assert.deepEqual([s.find('mine').softTarget,s.find('mine').nextReviewAt],[AIM,REVIEW]);
 assert.ok(s.x.workspace.requiredFeatures.includes('basic-date-continuity-v1'));
 assert.match(actionSummary(applied(s,set.action_id).before,applied(s,set.action_id).after),/^Target none → .+ · Review on none → .+$/);
 s.call({action:'update_task',task:'mine',softTarget:null});ownerApplies(s);
 assert.equal('softTarget' in s.find('mine'),false);
 assert.ok(s.call({action:'cluster',question:'Invented: review these',kind:'schedule',items:[{task:'held',fields:{nextReviewAt:REVIEW}}]}).cluster_id);
});

test('Done for a whole branch: a close grant covering every open task in it closes them together, and Undo reopens each',()=>{
 const s=setup();
 s.x.workspace.tasks.push(task('step',{parent:'mine'}),task('done-step',{parent:'mine',state:'done'}));
 granted(s,{kinds:['close'],of:'held'});
 assert.throws(()=>s.call({action:'close_branch',task:'mine',summary:'Invented: all done'}),notAuthorised('close'),'a grant of held tasks covers neither');
 granted(s,{kinds:['close']});
 const closed=s.call({action:'close_branch',task:'mine',summary:'Invented: all done'});
 assert.deepEqual([closed.state,closed.tasks],['closed',2]);
 ownerApplies(s);
 assert.deepEqual(['mine','step','done-step'].map(id=>s.find(id).state),['done','done','done']);
 const action=applied(s,closed.action_id);
 const[line]=reviewLines({actions:[action],completions:[],added:[],changed:[],clusters:[]},s.x.workspace,NOW);
 assert.deepEqual([line.verb,line.summary,line.asked],['Closed with its steps','2 tasks: Invented: all done',true]);
 s.x.workspace=undoLifecycleAction(core,s.x.workspace,action,NOW);
 assert.deepEqual(['mine','step','done-step'].map(id=>s.find(id).state),['open','open','done'],'Undo reopens what it closed, nothing else');
 assert.throws(()=>s.call({action:'close_branch',task:'outside',summary:'Invented'}),e=>e.code==='wrong_scope');
 assert.equal(problem({action:'close_branch',task:'mine'},()=>NOW).field,'summary');
});

test('Archive and Restore: a move grant archives a closed branch and restores it, as the owner’s Archive; an open one is refused',()=>{
 const s=setup();
 s.x.workspace=applyCompletion(core,s.x.workspace,completionPreview(s.x.workspace,'mine'),'task',NOW);
 assert.throws(()=>s.call({action:'archive',task:'mine'}),notAuthorised('move'));
 granted(s,{kinds:['move']});
 assert.throws(()=>s.call({action:'archive',task:'held'}),invalid,'an open task stays out of the archive');
 const archived=s.call({action:'archive',task:'mine'});ownerApplies(s);
 assert.equal(s.find('mine').archivedAt,NOW);
 assert.equal(s.x.workspace.archiveOperations.at(-1).kind,'archive','by the owner’s own path');
 const action=applied(s,archived.action_id);
 assert.deepEqual([action.before,action.after],[{archivedAt:null},{archivedAt:NOW}]);
 assert.throws(()=>s.call({action:'archive',task:'mine'}),invalid,'archived already');
 s.x.workspace=undoLifecycleAction(core,s.x.workspace,action,NOW+1);
 assert.equal(s.find('mine').archivedAt,undefined,'Undo restores it');
 s.x.workspace=applyLifecycleAction(core,s.x.workspace,{id:'again',kind:'archive',task:'mine',agent:'claude',fields:null,at:NOW+2}).workspace;
 const restored=s.call({action:'restore',task:'mine'});ownerApplies(s);
 assert.equal(s.find('mine').archivedAt,undefined);
 assert.ok(restored.action_id);
});

test('withdraw: an agent withdraws its own message with no grant, never another’s; its snapshot reads it withdrawn; Undo brings it back',()=>{
 const s=setup();
 const{comment_id}=s.call({action:'comment',task:'held',text:'Invented: a wrong figure'});
 s.x.workspace.messages=[{id:comment_id,taskId:'held',author:'agent:claude',model:'claude',createdAt:NOW,text:'Invented: a wrong figure',replyTo:null},{id:'from-owner',taskId:'held',author:'local',model:null,createdAt:NOW,text:'Invented: please check',replyTo:null}];
 model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);
 assert.throws(()=>s.call({action:'withdraw',id:'from-owner'}),notAuthorised('withdraw'));
 assert.throws(()=>s.call({action:'withdraw',id:'nowhere'}),e=>e.code==='not_found');
 const gone=s.call({action:'withdraw',id:comment_id});
 assert.equal(s.call({action:'withdraw',id:comment_id}).action_id,gone.action_id,'once while it waits');
 ownerApplies(s);
 assert.equal(s.x.workspace.messages.find(m=>m.id===comment_id).withdrawnAt,NOW);
 const reply=h.agentSnapshot(s.x,s.c).replies.find(r=>r.id===comment_id);
 assert.deepEqual([reply.text,reply.withdrawnAt],['Message withdrawn.',NOW]);
 assert.throws(()=>s.call({action:'withdraw',id:comment_id}),invalid,'withdrawn already');
 s.x.workspace=undoLifecycleAction(core,s.x.workspace,applied(s,gone.action_id),NOW);
 assert.equal(s.x.workspace.messages.find(m=>m.id===comment_id).withdrawnAt,undefined);
});

test('Done on a conversation: a close grant covering its task marks it done as the owner’s Done; only its first message names it; Undo takes the mark off',()=>{
 const s=setup();
 s.x.workspace.messages=[{id:'ask',taskId:'held',author:'local',model:null,createdAt:NOW-2,text:'Invented: can you?',replyTo:null,to:'agent:claude'},{id:'answer',taskId:'held',author:'local',model:null,createdAt:NOW-1,text:'Invented: also this',replyTo:'ask'}];
 model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);
 assert.throws(()=>s.call({action:'thread_done',root:'ask'}),notAuthorised('close'));
 granted(s,{kinds:['close']});
 assert.throws(()=>s.call({action:'thread_done',root:'answer'}),invalid,'a reply is not the first message');
 const done=s.call({action:'thread_done',root:'ask'});ownerApplies(s);
 assert.deepEqual(s.x.workspace.threadsDone.map(d=>[d.rootId,d.at]),[['ask',NOW]]);
 assert.deepEqual(h.agentSnapshot(s.x,s.c).threadsDone.map(d=>d.rootId),['ask'],'the agent reads it done');
 s.x.workspace=undoLifecycleAction(core,s.x.workspace,applied(s,done.action_id),NOW);
 assert.deepEqual(s.x.workspace.threadsDone,[]);
});

test('a grant with delete or delegate declares agent-authority-v2, and says them in words',async()=>{
 const{grantWords,grantLine}=await import('../.test-output/agent-authority.mjs');
 const s=setup();
 granted(s,{kinds:['close']});
 assert.equal(s.x.workspace.requiredFeatures.includes('agent-authority-v2'),false,'not for the reversible kinds');
 granted(s,{kinds:['close','delegate','delete']});
 assert.ok(s.x.workspace.requiredFeatures.includes('agent-authority-v2'));
 const older=structuredClone(s.x.workspace);older.requiredFeatures=older.requiredFeatures.filter(f=>f!=='agent-authority-v2');
 assert.throws(()=>model.validate(older),'a grant with them and no declaration is refused');
 const g={kinds:['close','delegate','delete'],root:'project',of:'any',until:null};
 assert.equal(grantWords(g,'Invented project'),'May close, assign to others and delete any task under Invented project, until removed');
 assert.deepEqual(grantLine({...g,kinds:['assign','close','delete','edit','move','return','schedule']},'Invented project').what,'May close, give back, reassign, edit, move, reschedule and delete any task','“anything” never hides a delete');
});

test('delete: only under a delete grant, by the owner’s own delete, of a branch nothing else refers to; it waits in Review, whose Undo puts it back where it was',()=>{
 const s=setup();
 s.x.workspace.tasks.push(task('step',{parent:'mine'}),task('after',{parent:'project'}));
 assert.throws(()=>s.call({action:'delete_task',task:'mine',reason:'Invented: a duplicate'}),notAuthorised('delete'));
 granted(s,{kinds:['close','edit','move','schedule']});
 assert.throws(()=>s.call({action:'delete_task',task:'mine',reason:'Invented: a duplicate'}),notAuthorised('delete'),'no other kind deletes');
 granted(s,{kinds:['delete']});
 assert.throws(()=>s.call({action:'delete_task',task:'project',reason:'Invented'}),invalid,'where the connection starts');
 s.x.workspace.entries=[{id:'e',taskId:'step',start:NOW-60000,end:NOW}];
 assert.throws(()=>s.call({action:'delete_task',task:'mine',reason:'Invented'}),e=>e.code==='invalid_request'&&/time/.test(e.detail.reason),'time is kept');
 s.x.workspace.entries=[];
 s.find('held').dependencies=['step'];
 assert.throws(()=>s.call({action:'delete_task',task:'mine',reason:'Invented'}),e=>e.code==='invalid_request'&&/needs/.test(e.detail.reason));
 s.find('held').dependencies=[];
 const gone=s.call({action:'delete_task',task:'mine',reason:'Invented: a duplicate'});
 assert.equal(gone.tasks,2);
 ownerApplies(s);
 assert.equal(s.find('mine'),undefined);assert.equal(s.find('step'),undefined);
 const action=applied(s,gone.action_id);
 const[line]=reviewLines({actions:[action],completions:[],added:[],changed:[],clusters:[]},s.x.workspace,NOW);
 assert.deepEqual([line.verb,line.title,line.summary,line.undo,line.asked],['Deleted','Invented mine','With 1 task under it. Invented: a duplicate',true,false],'always left for the owner to see');
 s.x.workspace=model.validate(undoLifecycleAction(core,s.x.workspace,action,NOW));
 assert.deepEqual(s.x.workspace.tasks.filter(t=>t.parent==='project').map(t=>t.id),['held','mine','after'],'back where it was');
 assert.equal(s.find('step').parent,'mine');
});

test('delete: tasks this connection added go at once with no delete grant, several as one change that Undo puts back; a task the owner or another agent added, or wrote on, keeps the rule',()=>{
 const s=setup(),reason='Invented: added by mistake';
 const add=(title,extra={})=>{const{task_id}=s.call({action:'create_task',title,estimate_minutes:5,assign:'owner',...extra});assert.equal(materialiseCreated(s.x.workspace,s.owner({action:'exchange'}).created.find(x=>x.task_id===task_id)),true);return task_id;};
 const a=add('Invented a'),step=add('Invented step',{parent:a}),b=add('Invented b');
 assert.throws(()=>s.call({action:'delete_task',task:'mine',reason}),notAuthorised('delete'),'the owner added it');
 s.find('mine').originSource='agent:claude';
 assert.throws(()=>s.call({action:'delete_task',task:'mine',reason}),notAuthorised('delete'),'added as Claude, but not through this connection');
 delete s.find('mine').originSource;
 s.find(b).originSource='agent:codex';
 assert.throws(()=>s.call({action:'delete_task',task:b,reason}),notAuthorised('delete'),'another agent added it');
 s.find(b).originSource='agent:claude';
 s.x.workspace.tasks.push(task('owners-step',{parent:a}));
 assert.throws(()=>s.call({action:'delete_task',task:a,reason}),notAuthorised('delete'),'a branch with a task the owner added');
 s.x.workspace.tasks=s.x.workspace.tasks.filter(t=>t.id!=='owners-step');
 s.x.workspace.messages=[{id:'from-owner',taskId:step,author:'local',model:null,createdAt:NOW,text:'Invented: keep this one',replyTo:null}];
 assert.throws(()=>s.call({action:'delete_task',task:a,reason}),e=>invalid(e)&&/written/.test(e.detail.reason),'the owner wrote on it');
 granted(s,{kinds:['delete']});
 assert.throws(()=>s.call({action:'delete_task',task:a,reason}),e=>invalid(e)&&/written/.test(e.detail.reason),'as under a delete grant');
 s.x.workspace.messages=[];s.x.workspace.agentAuthority={grants:[]};
 assert.throws(()=>s.call({action:'delete_task',tasks:[a,step],reason}),invalid,'one named under another');
 assert.throws(()=>s.call({action:'delete_task',task:a,tasks:[b],reason}),invalid);
 assert.equal(problem({action:'delete_task',tasks:[a,b],reason},()=>NOW),null);
 assert.equal(problem({action:'delete_task',task:a,tasks:[b],reason},()=>NOW).field,'task');
 assert.equal(problem({action:'delete_task',reason},()=>NOW).field,'task');
 const gone=s.call({action:'delete_task',tasks:[a,b],reason});
 assert.equal(gone.tasks,3);
 ownerApplies(s);
 assert.deepEqual([a,step,b].map(id=>s.find(id)),[undefined,undefined,undefined],'gone at once, with no grant');
 const action=applied(s,gone.action_id);
 assert.equal(action.authority,'own');
 const[line]=reviewLines({actions:[action],completions:[],added:[],changed:[],clusters:[]},s.x.workspace,NOW);
 assert.deepEqual([line.verb,line.title,line.summary,line.undo,line.asked],['Deleted','Invented a','With 2 other tasks. '+reason,true,true],'approved on its own, so it does not wait in Review');
 assert.deepEqual(doneByAgents({actions:[{...action,reviewed:true}]},s.x.workspace,NOW).map(l=>[l.verb,l.undo]),[['Deleted',true]],'and stays under Done by agents with Undo');
 s.x.workspace=model.validate(undoLifecycleAction(core,s.x.workspace,action,NOW));
 assert.deepEqual(s.x.workspace.tasks.filter(t=>t.parent==='project').map(t=>t.id),['held','mine',a,b],'one Undo puts both back where they were');
 assert.equal(s.find(step).parent,a);
 s.call({action:'delete_task',task:b,reason});
 s.x.workspace.tasks.push(task('owners-late',{parent:b}));
 assert.throws(()=>ownerApplies(s),/did not add/);
 assert.ok(s.find(b));
});

test('delete: its own tasks go closed or not, their time to the parent, with its own messages, and Undo brings those back; several go where they may and the rest are named',()=>{
 const s=setup(),reason='Invented: added by mistake';
 const add=title=>{const{task_id}=s.call({action:'create_task',title,estimate_minutes:5,assign:'owner'});assert.equal(materialiseCreated(s.x.workspace,s.owner({action:'exchange'}).created.find(x=>x.task_id===task_id)),true);return task_id;};
 const a=add('Invented a'),b=add('Invented b'),d=add('Invented d');
 s.find(a).state='done';s.find(b).state='dropped';
 const time={id:'e1',taskId:a,start:NOW-60000,end:NOW-30000},note={id:'note',taskId:b,author:'agent:claude',model:'claude',createdAt:NOW,text:'Invented: my own note',replyTo:null},owners=id=>({id:'from-owner-'+id,taskId:id,author:'local',model:null,createdAt:NOW,text:'Invented: keep this one',replyTo:null});
 s.x.workspace.entries=[time];s.x.workspace.messages=[note,owners(d)];
 model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);
 assert.throws(()=>s.call({action:'delete_task',tasks:[d,'mine'],reason}),e=>invalid(e)&&/written/.test(e.detail.reason),'refused only when none may go');
 const gone=s.call({action:'delete_task',tasks:[a,b,d,'mine'],reason});
 assert.deepEqual([gone.deleted,gone.tasks,gone.skipped.map(x=>x.task)],[[a,b],2,[d,'mine']]);
 assert.match(gone.skipped[0].reason,/written/);assert.match(gone.skipped[1].reason,/delete grant/);
 ownerApplies(s);
 assert.deepEqual([s.find(a),s.find(b),s.x.workspace.entries,s.x.workspace.messages.map(m=>m.id)],[undefined,undefined,[{...time,taskId:'project'}],['from-owner-'+d]],'its own note goes with them, its time to the parent');
 const action=applied(s,gone.action_id);
 s.x.workspace=model.validate(undoLifecycleAction(core,s.x.workspace,action,NOW));
 assert.deepEqual([s.find(a).state,s.find(b).state,s.x.workspace.entries,s.x.workspace.messages.find(m=>m.id==='note')],['done','dropped',[time],note],'Undo puts the tasks, the time and the note back');
 const again=s.call({action:'delete_task',tasks:[a,b],reason});
 s.x.workspace.messages.push(owners(b));
 ownerApplies(s);
 assert.deepEqual([s.find(a),!!s.find(b)],[undefined,true]);
 assert.deepEqual(applied(s,again.action_id).after.skipped.map(x=>[x.task,/written/.test(x.reason)]),[[b,true]]);
 // Under a delete grant, time still keeps a branch.
 granted(s,{kinds:['delete']});
 s.x.workspace.entries=[{...time,taskId:'mine'}];
 assert.throws(()=>s.call({action:'delete_task',task:'mine',reason}),e=>invalid(e)&&/time/.test(e.detail.reason));
});

test('delegate: under a delegate grant a task goes to the owner or to another agent; Undo gives it back',()=>{
 const s=setup();
 assert.throws(()=>s.call({action:'delegate',task:'mine',to:'codex'}),notAuthorised('delegate'));
 granted(s,{kinds:['assign']});
 assert.throws(()=>s.call({action:'delegate',task:'mine',to:'codex'}),notAuthorised('delegate'),'reassign covers only its own give and take');
 granted(s,{kinds:['delegate']});
 assert.throws(()=>s.call({action:'delegate',task:'held',to:'claude'}),invalid,'there already');
 assert.throws(()=>s.call({action:'delegate',task:'mine',to:'someone'}),invalid);
 const given=s.call({action:'delegate',task:'held',to:'codex'});ownerApplies(s);
 assert.deepEqual(s.find('held').tags,['agent:codex']);
 const action=applied(s,given.action_id);
 const[line]=reviewLines({actions:[action],completions:[],added:[],changed:[],clusters:[]},s.x.workspace,NOW);
 assert.deepEqual([line.verb,line.summary,line.asked],['Reassigned','To Codex',true]);
 assert.equal(undoAction(s.x.workspace,action),true);
 assert.deepEqual(s.find('held').tags,['agent:claude']);
 s.call({action:'delegate',task:'held',to:'owner'});ownerApplies(s);
 assert.deepEqual([s.find('held').tags,s.find('held').assignedActorId],[undefined,'human'],'to the owner, as their Assign to you');
 assert.equal(problem({action:'delegate',task:'held',to:'someone'},()=>NOW).field,'to');
});

test('places: an edit grant adds and renames the owner’s places as Settings does; tasks are tied by name or id; removing one needs a delete grant and stays',async()=>{
 const{livePlaces}=await import('../.test-output/places.mjs');
 const s=setup();s.c.root=null;
 assert.throws(()=>s.call({action:'add_place',name:'Invented studio'}),notAuthorised('edit'));
 granted(s,{kinds:['edit']});
 for(const bad of['',' Studio','A name far longer than twenty-four'])assert.throws(()=>s.call({action:'add_place',name:bad}),invalid,JSON.stringify(bad));
 const added=s.call({action:'add_place',name:'Invented studio'});ownerApplies(s);
 assert.deepEqual(livePlaces(s.x.workspace).map(p=>[p.id,p.name]),[[added.place,'Invented studio']]);
 assert.ok(s.x.workspace.requiredFeatures.includes('places-v1'),'the first place declares places-v1');
 assert.throws(()=>s.call({action:'add_place',name:'invented STUDIO'}),invalid,'a name another place has, ignoring case');
 const tied=s.call({action:'update_task',task:'held',add_places:['invented studio']});ownerApplies(s);
 assert.deepEqual(s.find('held').tags,['agent:claude','at:place:'+added.place],'tied by its id, whatever the case of the name');
 assert.equal(s.x.journal.actions[tied.action_id].fields.add_places[0],added.place);
 assert.throws(()=>s.call({action:'update_task',task:'held',add_places:['Invented nowhere']}),e=>e.code==='invalid_request'&&/No place called/.test(e.detail.reason));
 const renamed=s.call({action:'rename_place',place:added.place,name:'Invented workshop'});ownerApplies(s);
 assert.equal(livePlaces(s.x.workspace)[0].name,'Invented workshop');
 assert.deepEqual(s.find('held').tags,['agent:claude','at:place:'+added.place],'a rename keeps every tie');
 const rename=applied(s,renamed.action_id);
 const[line]=reviewLines({actions:[rename],completions:[],added:[],changed:[],clusters:[]},s.x.workspace,NOW);
 assert.deepEqual([line.verb,line.title,line.summary,line.undo],['Renamed a place','Invented workshop','From Invented studio',true]);
 s.x.workspace=undoLifecycleAction(core,s.x.workspace,rename,NOW+1);
 assert.equal(livePlaces(s.x.workspace)[0].name,'Invented studio','Undo names it as before');
 s.call({action:'update_task',task:'held',remove_places:[added.place]});ownerApplies(s);
 assert.deepEqual(s.find('held').tags,['agent:claude']);
 assert.throws(()=>s.call({action:'remove_place',place:'Invented studio'}),notAuthorised('delete'));
 granted(s,{kinds:['delete']});
 const removed=s.call({action:'remove_place',place:'Invented studio'});ownerApplies(s);
 assert.deepEqual(livePlaces(s.x.workspace),[]);
 assert.equal(undoLifecycleAction(core,s.x.workspace,applied(s,removed.action_id),NOW+2),null,'a removal stays, as places-v1 merges it');
 assert.equal(problem({action:'update_task',task:'held',add_places:'Studio'},()=>NOW).field,'add_places');
 assert.equal(problem({action:'add_place',name:' Studio'},()=>NOW).field,'name');
});
