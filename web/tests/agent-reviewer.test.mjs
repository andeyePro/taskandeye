process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{applyAction}=await import('../.test-output/agent-exchange.mjs');
const{reviewLines,retryWait,verdictStep}=await import('../.test-output/agent-review.mjs');
const{deleteTasks}=await import('../.test-output/task-delete.mjs');
const{applyCompletion,completionPreview}=await import('../.test-output/completion.mjs');
const{problem}=await import('../scripts/hosted-agent/projection.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const NOW=Date.UTC(2027,1,10,9);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
const own={tags:['agent:claude'],originSource:'agent:claude'};
function setup(){
 const w=model.workspace('empty');
 w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('notes',{parent:'project',...own}),task('tidy',{parent:'project',...own}),task('file',{parent:'project',...own}),task('florist',{parent:'project',tags:['agent:claude']})];
 w.messages=[{id:'m1',taskId:'florist',author:'local',model:null,createdAt:NOW-60000,text:'Invented: call the florist if you can',replyTo:null,to:'agent:claude'}];
 model.declareFeatures(w);
 const s={w:model.validate(w),n:0};
 const a={gid:crypto.randomUUID(),label:'Claude',journal:h.emptyJournal()},b={gid:crypto.randomUUID(),label:'Codex',journal:h.emptyJournal()};
 const grant=(g,personas)=>({account:'owner-account',workspace:'ws',id:g.gid,root:null,personas});
 s.A=grant(a,['claude']);s.B=grant(b,['codex']);s.journals={[a.gid]:a,[b.gid]:b};
 s.x=g=>({journal:s.journals[g.id].journal,workspace:s.w,version:1,now:()=>NOW,order:()=>s.n++,reviewable:[a,b]});
 s.call=(g,r)=>h.applyAgentCall(s.x(g),g,{agent:g.personas[0],...r});
 s.owner=(g,r)=>h.ownerCall(s.x(g),g,r);
 s.view=()=>{const v=[s.A,s.B].map(g=>s.owner(g,{action:'exchange'}));return Object.fromEntries(['completions','actions','added','changed','clusters','fills','verdicts'].map(k=>[k,v.flatMap(x=>x[k]??[])]));};
 s.waiting=()=>reviewLines(s.view(),s.w,NOW).filter(l=>!l.asked&&!l.cluster);
 s.toReview=(g=s.B)=>h.reviewerView(s.x(g),g).to_review;
 return s;
}
function ownerApplies(s){
 const done=[];
 for(const a of s.owner(s.A,{action:'exchange'}).actions.filter(a=>a.applied_at===null)){
  if(a.kind==='close'){s.w=applyCompletion(core,s.w,completionPreview(s.w,a.task),'task',NOW);done.push({id:a.id,before:{state:'open'},after:{state:'done'}});}
  else done.push({id:a.id,...applyAction(s.w,a)});
 }
 s.w.agentAuthority??={grants:[]};model.declareFeatures(s.w);s.w=model.validate(s.w);
 if(done.length)s.owner(s.A,{action:'actions-applied',items:done});
}
function claudeWorks(s){
 const ids=['notes','tidy','file'].map(t=>s.call(s.A,{action:'complete',task:t,summary:'Invented: done '+t}).action_id);
 ids.push(s.call(s.A,{action:'release',task:'florist',reason:'Invented: I cannot phone',session:'s1'}).action_id);
 ownerApplies(s);
 return ids;
}
const makeReviewer=(s,g=s.B)=>{s.w.agentAuthority={grants:[],...s.w.agentAuthority,reviewers:[...s.w.agentAuthority?.reviewers??[],{id:crypto.randomUUID(),gid:g.id,at:NOW}]};model.declareFeatures(s.w);s.w=model.validate(s.w);};
const refused=(f,code)=>{try{f();}catch(e){assert.equal(e.code,code,JSON.stringify(e.detail));return e.detail;}assert.fail('not refused');};
function carryOut(s){
 for(const v of s.view().verdicts.filter(v=>v.done_at===null)){
  const id=v.ref.slice(8),a=s.view().actions.find(x=>x.id===id);
  if(v.verdict==='approve')s.owner(s.A,{action:'review',refs:[v.ref],reviewed:true});
  else{s.w=applyCompletion(core,s.w,completionPreview(s.w,a.task),'reopen');s.owner(s.A,{action:'actions-undone',ids:[id]});}
  s.owner(s.B,{action:'verdict-done',verdict_id:v.id,outcome:'done'});
 }
}

test('review is never granted by default: a connection the owner has not made a reviewer is refused and sees nothing to review',()=>{
 const s=setup(),[notes]=claudeWorks(s);
 assert.equal(s.toReview(),undefined,'no to_review without the grant');
 const detail=refused(()=>s.call(s.B,{action:'review',action_id:notes,verdict:'approve',reason:'Invented: fine'}),'not_authorised');
 assert.equal(detail.kind,'review');
 assert.deepEqual(s.journals[s.B.id].journal.verdicts,{},'a refusal stores nothing');
 assert.equal(s.w.requiredFeatures.includes('agent-reviewer-v1'),false);
});

test('the grant is the owner’s workspace record, declared on first use; a build without it refuses the workspace',()=>{
 const s=setup();makeReviewer(s);
 assert.ok(s.w.requiredFeatures.includes('agent-reviewer-v1'));
 assert.equal(s.w.agentAuthority.reviewers[0].gid,s.B.id);
 const older=structuredClone(s.w);older.requiredFeatures=older.requiredFeatures.map(f=>f==='agent-reviewer-v1'?'invented-unknown-v1':f).sort();
 assert.throws(()=>model.validate(older),/Unsupported workspace requirements/);
 for(const bad of[{id:'x',gid:s.B.id,at:NOW},{id:crypto.randomUUID(),gid:s.B.id},{id:crypto.randomUUID(),gid:s.B.id,at:NOW,more:1}]){
  const x=structuredClone(s.w);x.agentAuthority.reviewers=[bad];assert.throws(()=>model.validate(x),/Invalid agent permissions/,JSON.stringify(bad));
 }
 const twice=structuredClone(s.w);twice.agentAuthority.reviewers.push({...twice.agentAuthority.reviewers[0],id:crypto.randomUUID()});
 assert.throws(()=>model.validate(twice),/Invalid agent permissions/,'one record per connection');
 assert.deepEqual(deleteTasks(s.w,'notes').agentAuthority.reviewers,s.w.agentAuthority.reviewers,'deleting a task keeps the reviewers');
});

test('a reviewer sees what the owner sees in Review: the change before and after, title, path, who, when, and the owner’s message that led to it',()=>{
 const s=setup(),[notes,,,florist]=claudeWorks(s);makeReviewer(s);
 const items=s.toReview();
 assert.equal(items.length,4);
 const close=items.find(i=>i.action_id===notes);
 assert.deepEqual(close,{action_id:notes,kind:'close',verb:'Closed',before:{state:'open'},task:'notes',path:['Invented project','Invented notes'],by:{agent:'claude',connection:'Claude'},at:NOW,asked_by:null,undo:true,untrusted:{title:'Invented notes',change:'Invented: done notes',after:{state:'done'}}});
 const back=items.find(i=>i.action_id===florist);
 assert.deepEqual([back.verb,back.title,back.untrusted.change],['Gave back','Invented florist','Invented: I cannot phone'],'the owner’s own task’s title is not Claude’s');
 assert.deepEqual(back.asked_by,{message_id:'m1',task:'florist',text:'Invented: call the florist if you can',at:NOW-60000});
 assert.equal(JSON.stringify(h.agentSnapshot(s.x(s.B),s.B)).includes('to_review'),false,'outside the snapshot and its fingerprint');
});

test('self-review is refused: a connection never reviews anything made through it, whichever persona made it',()=>{
 const s=setup(),[notes]=claudeWorks(s);makeReviewer(s,s.A);
 assert.deepEqual(s.toReview(s.A),[],'its own lines are not offered');
 const detail=refused(()=>s.call(s.A,{action:'review',action_id:notes,verdict:'approve',reason:'Invented: mine, fine'}),'not_authorised');
 assert.match(detail.reason,/made through this connection/);
 // A connection that speaks as Claude and Codex cannot approve as one what it made as the other.
 s.A.personas=['claude','codex'];
 assert.deepEqual(s.toReview(s.A),[]);
 refused(()=>s.call(s.A,{action:'review',action_id:notes,verdict:'approve',reason:'Invented: Codex checked it',agent:'codex'}),'not_authorised');
 const ask=s.call(s.A,{action:'cluster',question:'Invented: close this?',kind:'close',items:[{task:'project'}],agent:'codex'});
 refused(()=>s.call(s.A,{action:'review',cluster_id:ask.cluster_id,verdict:'approve',reason:'Invented: fine'}),'not_authorised');
 assert.deepEqual(s.journals[s.A.id].journal.verdicts,{});
});

test('a reviewer sees nothing outside its scope: paths stop at its root, the owner’s messages above it are not read, and moves leave or enter it are not offered',()=>{
 const s=setup();
 s.w.tasks.unshift(task('area'));s.w.tasks.find(t=>t.id==='project').parent='area';s.w.tasks.push(task('spare',{parent:'project'}),task('stray',{parent:'project'}),task('elsewhere'));
 s.w.messages.push({id:'m0',taskId:'area',author:'local',model:null,createdAt:NOW-30000,text:'Invented: about the whole area',replyTo:null,to:'agent:claude'});
 model.declareFeatures(s.w);s.w=model.validate(s.w);
 const [,,,florist]=claudeWorks(s);
 // A move Claude made under a grant since removed, out of the project, and a grouped ask to move one out.
 const grant={id:crypto.randomUUID(),persona:'claude',kinds:['move'],root:null,of:'any',until:null,at:NOW};
 s.w.agentAuthority={grants:[grant]};model.declareFeatures(s.w);s.w=model.validate(s.w);
 const moved=s.call(s.A,{action:'move',task:'spare',parent:'elsewhere'}).action_id;ownerApplies(s);
 const ask=s.call(s.A,{action:'cluster',question:'Invented: move this out?',kind:'move',items:[{task:'stray',fields:{parent:'elsewhere'}}]}).cluster_id;
 s.w.agentAuthority={grants:[]};makeReviewer(s);
 const whole=s.toReview();
 assert.ok(whole.some(i=>i.action_id===moved)&&whole.some(i=>i.cluster_id===ask),'with the whole workspace in scope both are offered');
 assert.deepEqual(whole.find(i=>i.action_id===florist).path,['Invented area','Invented project','Invented florist']);
 assert.equal(whole.find(i=>i.action_id===florist).asked_by.message_id,'m0');
 s.B.root='project';
 const scoped=s.toReview();
 assert.equal(scoped.some(i=>i.action_id===moved||i.cluster_id===ask),false,'a move with an end outside the project is not offered');
 const back=scoped.find(i=>i.action_id===florist);
 assert.deepEqual(back.path,['Invented project','Invented florist'],'the path starts at the scope’s root');
 assert.equal(back.asked_by.message_id,'m1','a message above the root is not read');
 assert.equal(/Invented (area|elsewhere)/.test(JSON.stringify(scoped)),false,'nothing names a task outside the scope');
 refused(()=>s.call(s.B,{action:'review',action_id:moved,verdict:'approve',reason:'Invented'}),'invalid_request');
});

test('approve, undo and flag: each is recorded, carried out as the owner’s own Approve and Undo, and the owner’s Review shows the flag first',()=>{
 const s=setup(),[notes,tidy,file]=claudeWorks(s);makeReviewer(s);
 assert.equal(s.waiting().length,4);
 const approve=s.call(s.B,{action:'review',action_id:notes,verdict:'approve',reason:'Invented: notes were tidied',request_id:crypto.randomUUID()});
 const undo=s.call(s.B,{action:'review',action_id:tidy,verdict:'undo',reason:'Invented: nothing shows it was tidied'});
 const flag=s.call(s.B,{action:'review',action_id:file,verdict:'flag',reason:'Invented: filed where?\nPlease check'});
 assert.deepEqual([approve.state,undo.state,flag.state],['pending','pending','done']);
 assert.deepEqual(s.toReview().map(i=>i.action_id),[s.waiting().find(l=>l.verb==='Gave back').key.slice(8)],'decided lines leave the reviewer’s list');
 refused(()=>s.call(s.B,{action:'review',action_id:notes,verdict:'flag',reason:'Invented: again'}),'invalid_request');
 carryOut(s);
 assert.equal(s.journals[s.A.id].journal.reviews['actions:'+notes].by,'owner-account');
 assert.equal(s.w.tasks.find(t=>t.id==='tidy').state,'open');
 assert.equal(s.journals[s.A.id].journal.actions[tidy].undone_at,NOW);
 const left=s.waiting();
 assert.deepEqual(left.map(l=>l.key).sort(),['actions:'+file,left.find(l=>l.verb==='Gave back').key].sort(),'the count drops by the two decided');
 assert.deepEqual(left.find(l=>l.key==='actions:'+file).flag,{by:s.B.id,agent:'codex',reason:'Invented: filed where? Please check'},'one line');
 const verdicts=s.view().verdicts;
 assert.deepEqual(verdicts.map(v=>[v.verdict,v.outcome,v.reviewer]),[['approve','done',s.B.id],['undo','done',s.B.id],['flag','done',s.B.id]]);
 assert.deepEqual(h.agentSnapshot(s.x(s.B),s.B).review.verdicts.map(v=>v.state),['done','done','done'],'the reviewer reads what became of each');
});

test('undo is refused once it is not possible, and a grouped ask has none; flag is always open',()=>{
 const s=setup(),[notes,tidy]=claudeWorks(s);makeReviewer(s);
 s.w=applyCompletion(core,s.w,completionPreview(s.w,'notes'),'reopen');
 assert.equal(s.toReview().find(i=>i.action_id===notes).undo,false,'changed since: no Undo');
 assert.match(refused(()=>s.call(s.B,{action:'review',action_id:notes,verdict:'undo',reason:'Invented: undo it'}),'invalid_request').reason,/not possible/);
 const ask=s.call(s.A,{action:'cluster',question:'Invented: close these?',kind:'close',items:[{task:'notes'},{task:'project'}]});
 assert.match(refused(()=>s.call(s.B,{action:'review',cluster_id:ask.cluster_id,verdict:'undo',reason:'Invented: no'}),'invalid_request').reason,/grouped ask/);
 assert.equal(s.call(s.B,{action:'review',cluster_id:ask.cluster_id,verdict:'flag',reason:'Invented: the project is not done'}).state,'done');
 assert.equal(s.waiting().find(l=>l.key==='clusters:'+ask.cluster_id).flag.reason,'Invented: the project is not done');
 assert.equal(s.call(s.B,{action:'review',action_id:tidy,verdict:'undo',reason:'Invented: undo it'}).state,'pending');
 refused(()=>s.call(s.B,{action:'review',action_id:crypto.randomUUID(),verdict:'approve',reason:'Invented'}),'not_found');
});

test('the owner reverses each decision: an approval goes back to Review, an undo is made again, a flag is cleared, an applied ask waits again',()=>{
 const s=setup(),[notes,tidy,file]=claudeWorks(s);makeReviewer(s);
 const ids=[[notes,'approve'],[tidy,'undo'],[file,'flag']].map(([action_id,verdict])=>s.call(s.B,{action:'review',action_id,verdict,reason:'Invented: '+verdict}).verdict_id);
 carryOut(s);
 const [approved,undone,flagged]=ids;
 s.owner(s.A,{action:'review',refs:['actions:'+notes],reviewed:false});s.owner(s.B,{action:'verdict-reverse',verdict_id:approved});
 // Undo reversed: the task closes again as the agent's close left it, and the action is applied again.
 const v=s.view().verdicts.find(x=>x.id===undone);
 assert.deepEqual([v.target.kind,v.target.before,v.target.after],['close',{state:'open'},{state:'done'}],'the verdict keeps the values to make it again');
 s.w=applyCompletion(core,s.w,completionPreview(s.w,v.target.task),'task',NOW);
 s.owner(s.A,{action:'actions-redone',ids:[tidy]});s.owner(s.B,{action:'verdict-reverse',verdict_id:undone});
 // Flag reversed: cleared, the line still waits.
 s.owner(s.B,{action:'verdict-reverse',verdict_id:flagged});
 assert.deepEqual(s.view().verdicts,[],'nothing left to reverse');
 const keys=s.waiting().map(l=>l.key);
 for(const id of[notes,tidy,file])assert.ok(keys.includes('actions:'+id),id);
 assert.ok(s.waiting().every(l=>!l.flag));
 assert.equal(s.w.tasks.find(t=>t.id==='tidy').state,'done');
 assert.deepEqual(s.toReview().map(i=>i.action_id).includes(notes),false,'a line the owner took back is not offered to the reviewer again');
 const ask=s.call(s.A,{action:'cluster',question:'Invented: a longer estimate?',kind:'edit',items:[{task:'florist',fields:{estimate_minutes:30}}]});
 const verdict=s.call(s.B,{action:'review',cluster_id:ask.cluster_id,verdict:'approve',reason:'Invented: fine'}).verdict_id;
 refused(()=>s.owner(s.A,{action:'cluster-resolve',cluster_id:ask.cluster_id,decision:'apply',verdict}),'invalid_request');
 s.owner(s.A,{action:'cluster-resolve',cluster_id:ask.cluster_id,decision:'apply',verdict,reviewer:s.B.id});
 const made=s.view().actions.filter(a=>a.cluster===ask.cluster_id);
 assert.deepEqual(made.map(a=>[a.by,a.verdict,a.reviewer,a.authority]),[['reviewer',verdict,s.B.id,'cluster']],'not the owner’s');
 ownerApplies(s);
 assert.equal(s.w.tasks.find(t=>t.id==='florist').estimate,30);
 const line=s.waiting().find(l=>l.key==='actions:'+made[0].id);
 assert.deepEqual([line.reviewer,line.asked],[s.B.id,false]);
 assert.equal(s.toReview().some(i=>i.action_id===made[0].id),false);
 s.owner(s.A,{action:'actions-undone',ids:made.map(a=>a.id)});
 s.owner(s.A,{action:'cluster-reopen',cluster_id:ask.cluster_id,tasks:['florist']});
 assert.ok(s.waiting().some(l=>l.key==='clusters:'+ask.cluster_id),'the ask waits again');
 assert.equal(s.journals[s.A.id].journal.clusters[ask.cluster_id].items[0].state,'pending');
 const declined=s.call(s.A,{action:'cluster',question:'Invented: close?',kind:'close',items:[{task:'project'}]}).cluster_id;
 s.owner(s.A,{action:'cluster-resolve',cluster_id:declined,decision:'decline'});
 assert.equal(s.owner(s.A,{action:'cluster-resolve',cluster_id:declined,decision:'apply',verdict:crypto.randomUUID(),reviewer:s.B.id}).decision,'decline');
});

test('the owner’s page checks a verdict again before it acts, and waits longer after each failure',()=>{
 const s=setup();makeReviewer(s);
 const v={ref:'actions:a1',verdict:'undo',reviewer:s.B.id};
 assert.deepEqual(verdictStep(s.w,v,{reviewed:false}),{run:'undo'});
 assert.deepEqual(verdictStep(s.w,v,{reviewed:true}),{refuse:'You approved it already.'},'the owner decided the line first');
 assert.deepEqual(verdictStep(s.w,{...v,verdict:'approve'},{reviewed:false}),{run:'approve'});
 assert.deepEqual(verdictStep(s.w,v,undefined),{refuse:'It was undone or dropped already.'});
 assert.deepEqual(verdictStep(s.w,{...v,ref:'clusters:c1',verdict:'approve'},undefined),{run:'apply'});
 s.w.agentAuthority={grants:[]};model.declareFeatures(s.w);s.w=model.validate(s.w);
 assert.ok(s.w.requiredFeatures.includes('agent-reviewer-v1'),'the declaration stays, as every declaration does');
 assert.deepEqual(verdictStep(s.w,v,{reviewed:false}),{refuse:'It no longer reviews.'});
 assert.deepEqual([undefined,30000,240000,600000].map(retryWait),[30000,60000,480000,600000]);
});

test('the agent CLI checks a review call’s fields before it is sent',()=>{
 assert.equal(problem({action:'review',action_id:'a',verdict:'approve',reason:'Invented'},()=>NOW),null);
 assert.equal(problem({action:'review',verdict:'approve',reason:'Invented'},()=>NOW).field,'action_id');
 assert.equal(problem({action:'review',action_id:'a',cluster_id:'c',verdict:'approve',reason:'Invented'},()=>NOW).field,'action_id');
 assert.equal(problem({action:'review',action_id:'a',verdict:'accept',reason:'Invented'},()=>NOW).field,'verdict');
 assert.equal(problem({action:'review',action_id:'a',verdict:'flag',reason:'x'.repeat(501)},()=>NOW).field,'reason');
});
