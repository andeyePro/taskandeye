process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const model=await import('../.test-output/model.mjs');
const nav=await import('../.test-output/priority-navigation.mjs');
const f=await import('../.test-output/focus.mjs');
const p=await import('../.test-output/critical-path.mjs');
const{localExchange,checkProjection}=await import('../scripts/hosted-agent/projection.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const v=JSON.parse(await readFile(new URL('fixtures/critical-path.json',import.meta.url),'utf8')),NOW=v.now;
const bare=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:'1',estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
// The plain build takes a task as an agent's by its actor, the beta by its tag; both are given.
const build=(tasks,goal)=>{const w=model.workspace('empty');w.priorityPolicy='decimal-v1';w.tasks=tasks.map(t=>bare(t.id,t));if(goal)f.startFocus(w,goal,1);model.declareFeatures(w);const x=model.validate(w);for(const t of x.tasks)if(t.tags?.includes('agent:claude'))t.assignedActorId='agent-actor';return x;};
const launch=(change=()=>{},goal=v.goal)=>{const tasks=structuredClone(v.tasks);change(Object.fromEntries(tasks.map(t=>[t.id,t])));return build(tasks,goal);};
const scoped=(w,run)=>{const s=f.focusScope(w,NOW);nav.setFocusIds(s?.ids??null,s?.first);try{return run();}finally{nav.setFocusIds(null);}};
const next=(w,{here=['mac'],conversation,quick=20,place=false}={})=>scoped(w,()=>nav.nextCandidates(core,w,[],NOW,0,quick,new Set(),'auto',conversation,here,place));
const ids=list=>list.map(c=>c.task.id);
const waits=(w,here)=>nav.nextWaits(core,w,[],NOW,0,new Set(),'auto',undefined,here,null);
const holding=(w,here=['mac'])=>{const offered=next(w,{here});return scoped(w,()=>nav.holdingUp(w,offered,waits(w,here),NOW,'en-GB'))?.text;};
const after=(w,goal=v.goal)=>p.chains(w,f.branchWithNeeds(w.tasks,goal)).after;
const projection=(w,visible=w.tasks.map(t=>t.id))=>({tasks:w.tasks,messages:[],replies:[],root:null,fingerprint:'',at:new Date(NOW).toISOString(),images:[],exchange:{asks:[],completions:[],created:[],spent:{},policy:null,personal:null},...w.focus?{focus_order:p.focusOrder(w,f.focusScope(w,NOW).ids,new Set(visible))}:{}});
// Every task next_task hands out, one session after another, each still held by the one before.
const handed=proj=>{const x=localExchange(checkProjection(proj),{account:'a',now:()=>NOW}),out=[];try{for(let i=0;;i++){const r=x.run({action:'next_task',agent:'claude',session:'s'+i});if(!r.task)return out;out.push(r.task);}}finally{x.close();}};

test('each task\'s chain is the longest work that can only start after it',()=>{
 assert.deepEqual(Object.fromEntries(after(launch())),v.after);
});
test('Next goes down the critical path, over quick wins and Importance; an overdue fixed deadline keeps its place',()=>{
 const w=launch();assert.deepEqual(ids(next(w)),v.owner);assert.deepEqual(ids(next(w,{here:['windows']})),v.owner_with_windows);
 const say=id=>nav.nextReasonText(next(w,{here:['windows']}).find(c=>c.task.id===id),NOW,'en-GB');
 assert.match(say('pane'),/^Unblocks 4 h 30 min of Claude’s work · /);assert.match(say('shop'),/^Unblocks 1 h 30 min of Claude’s work · /);
 assert.match(say('terms'),/^Unblocks 1 h of work · /);assert.doesNotMatch(say('note'),/Unblocks/);assert.match(say('sign'),/^Overdue since/);
 assert.match(nav.priorityWhy(next(w)[1]),/what holds up the most work comes first: 5 h 45 min can only start after this$/);
});
test('with no focus nothing changes: the usual order, no reason of its own, and the agent\'s usual next task',()=>{
 const w=launch(undefined,null),list=next(w,{quick:0}).filter(c=>c.task.id!=='errand');assert.equal(list[0].task.id,'sign');assert.equal(list[1].task.id,'note','the most Importance');
 assert.ok(list.every(c=>c.chain===undefined&&c.mode===undefined));assert.equal(ids(list.filter(c=>v.owner.includes(c.task.id))).at(-1),'terms','pane, of the least Importance, holds up the longer line of tasks');
 assert.deepEqual(handed(projection(w)).slice(0,3),['elsewhere','sums','backup'],'by Importance');assert.equal(holding(w),undefined);
});
test('a fixed deadline with no slack left keeps its place; a due date does not',()=>{
 const soon=NOW+20*60000;
 assert.deepEqual(ids(next(launch(t=>{t.note.hardDeadline=soon;}))).slice(0,2),['note','sign']);
 assert.deepEqual(ids(next(launch(t=>{t.note.due=soon;}))),['pane','sign','terms','note']);
});
test('an overdue fixed deadline that also holds work up rises by its chain',()=>{
 const w=launch(t=>{t.note.due=t.terms.due=NOW-5*86400000;t.shop.hardDeadline=NOW-60000;});
 assert.deepEqual(ids(next(w,{here:['windows']})),['pane','shop','sign','terms','note']);
});
test('an answer waiting for him keeps its place, and tasks to do first still lead',()=>{
 const w=launch();w.messages=[{id:'q',taskId:'note',author:'local',model:null,createdAt:NOW-9000,text:'Invented question',replyTo:null,to:'agent:claude'}];
 const conversation={replies:[{id:'r',taskId:'note',createdAt:NOW-5000,replyTo:'q',own:false,to:'owner',author:'Claude',text:'Invented answer'}],marks:[],seen:{base:0,tasks:new Map()}};
 const was=scoped(launch(undefined,null),()=>ids(nav.nextCandidates(core,{...w,focus:undefined},[],NOW,0,20,new Set(),'auto',conversation,['mac'],false,new Set(f.focusScope(w,NOW).ids)))).indexOf('note');
 assert.equal(ids(next(w,{conversation})).indexOf('note'),was);assert.equal(was,1);
 const queued=launch();queued.focus.queue=['note'];assert.equal(ids(next(queued))[0],'note');
});
test('the critical task he cannot do here is named: another device, on hold, or not when Next offers one as critical',()=>{
 assert.equal(holding(launch()),undefined,'Invented pane holds up more than Invented shop');
 assert.equal(holding(launch(t=>{t.pane.tags=['on:windows'];})),'Holding everything up: Invented pane, needs a Windows PC');
 assert.equal(holding(launch(t=>{t.pane.tags=['on:windows'];}),['windows']),undefined);
 assert.equal(holding(launch(t=>{t.pane.holdUntil=NOW+3*86400000;})),'Holding everything up: Invented pane, on hold until Sat 10:00');
 assert.equal(holding(launch(t=>{t.pane.tags=['agent:claude'];t.shop.state='done';t.terms.state='done';t.note.holdUntil=NOW+86400000;t.sign.state='done';})),undefined,'only the goal waits on it');
});
test('a message no agent has answered goes where its task\'s chain puts it, not before the critical path',()=>{
 const w=launch(),run=id=>scoped(w,()=>nav.nextReady(nav.nextCandidates(core,w,[],NOW,0,20,new Set(),'auto',undefined,['mac'],false),[id],new Map(),w,{here:['mac'],place:false,first:new Set(),now:NOW}).tasks.map(t=>t.id));
 assert.deepEqual(run('tests'),['sign','pane','tests','terms','note']);assert.deepEqual(run('sums'),['sign','pane','terms','sums','note']);
});
test('agents get the longest chain first, then the longest estimate, then their other work, and never one task twice',()=>{
 const w=launch(),list=projection(w).focus_order;
 assert.deepEqual(list.map(x=>[x.task,x.minutes]),v.focus_order);assert.deepEqual(handed(projection(w)),v.agent);
 const tied=launch(t=>{t.backup.estimate=30;t.backup.dependencies=[];t.sums.estimate=90;t.pay.estimate=30;t.pay.priority='0.1';});
 assert.deepEqual(handed(projection(tied)).slice(0,5),['review','sums','guide-draft','backup','pay'],'four chains of 105: the longest estimate first among equals, then Importance');
});
test('an agent is told only of tasks it can see, and nothing once the focus is over',()=>{
 const w=launch();assert.deepEqual(projection(w,['pay','shop']).focus_order,[{task:'pay',minutes:255}]);
 assert.equal(projection(launch(undefined,null)).focus_order,undefined);
});
test('no estimate counts 15 minutes, a heading none; finished tasks count nothing; waiting ones count in full',()=>{
 const goal=(...need)=>({id:'g',estimate:15,dependencies:need});
 assert.equal(p.chainMinutes({estimate:0}),p.UNKNOWN_MINUTES);
 assert.equal(after(build([{...goal(),completable:false},{id:'a',parent:'g'}],'g'),'g').get('a'),0);
 const chain=state=>build([goal('b'),{id:'b',estimate:60,dependencies:['a'],...state},{id:'a'}],'g');
 assert.equal(after(chain({}),'g').get('a'),75);assert.equal(after(chain({holdUntil:NOW*2}),'g').get('a'),75);assert.equal(after(chain({state:'done'}),'g').get('a'),undefined,'a finished task no longer brings its needs in');
});
test('a shared task takes its longest chain; a loop of needs ends and the rest still counts',()=>{
 const tasks=[{id:'g',dependencies:['x','y']},{id:'x',estimate:30,dependencies:['s','y']},{id:'y',estimate:60,dependencies:['x']},{id:'s'}].map(t=>bare(t.id,t)),{after:a}=p.chains({tasks},new Set(['g','x','y','s']));
 assert.ok([...a.values()].every(Number.isFinite));assert.equal(a.size,4);assert.ok(a.get('s')>=45);
});
test('5,000 tasks: a chain of them all is worked out in well under a tenth of a second',()=>{
 const n=5000,tasks=Array.from({length:n},(_,i)=>bare('t'+i,{dependencies:[i+1,i+2,i+7].filter(k=>k<n).map(k=>'t'+k)})),all=new Set(tasks.map(t=>t.id)),w={tasks};
 p.chains(w,all);const from=performance.now(),path=p.chains(w,all);p.unblocks(path,w,'t'+(n-1));const took=performance.now()-from;
 assert.equal(path.after.get('t'+(n-1)),(n-1)*15);assert.ok(took<100,took+' ms');
 // Next itself, with every task ready and needed by the goal: the focus adds little to what Next costs without one.
 const flat=Array.from({length:n},(_,i)=>bare('t'+i,{hardDeadline:NOW-60000*(i%50+1)})),x=build([{id:'g',dependencies:flat.map(t=>t.id)},...flat],'g'),time=run=>{run();const at=performance.now();run();return performance.now()-at;};
 const goal=new Set(x.tasks.map(t=>t.id)),cost=focus=>time(()=>nav.nextCandidates(core,x,[],NOW,0,20,new Set(),'auto',undefined,['mac'],false,focus)),alone=cost(null),within=cost(goal);
 assert.ok(within<alone+250,`${within} ms in a focus, ${alone} ms without`);
});
