process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const model=await import('../.test-output/model.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const nav=await import('../.test-output/priority-navigation.mjs');
const f=await import('../.test-output/focus.mjs');
const{deleteTasks}=await import('../.test-output/task-delete.mjs');
const h=await import('../.test-output/hosted.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const fri=(hh,m=0)=>Date.UTC(2026,9,30,hh,m);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
const DESK=(()=>{const w=model.workspace('empty');w.tasks=[task('proj'),task('step1',{parent:'proj'}),task('step2',{parent:'proj',tags:['on:mac']}),task('sub',{parent:'step1'}),task('other',{priority:1}),task('later')];model.declareFeatures(w);return model.validate(w);})();
const desk=()=>structuredClone(DESK);
const focused=(w,taskId='proj',at=10,until)=>{const x=structuredClone(w);f.startFocus(x,taskId,at,until);return model.validate(x);};
const next=(w,now=fri(9),here=null)=>{const s=f.focusScope(w,now);nav.setFocusIds(s?.ids??null,s?.first);try{return nav.nextCandidates(core,w,[],now,0,2,new Set(),'auto',undefined,here,false).map(c=>c.task.id);}finally{nav.setFocusIds(null);}};
const merged=(base,local,remote)=>mergeWorkspaces(base,local,remote,model.validate,undefined,[],[]);

test('focus needs its feature declared, and the record has one shape',()=>{
 const w=desk();w.focus={taskId:'proj',startedAt:10};w.requiredFeatures=['retained-task-metadata-v1'];
 assert.throws(()=>model.validate(w),/declaration|requirements/i);
 model.declareFeatures(w);assert.ok(w.requiredFeatures.includes('focus-v1'));assert.deepEqual(model.validate(w).focus,{taskId:'proj',startedAt:10});
 for(const bad of [{},{startedAt:1},{taskId:'',startedAt:1},{taskId:'a',startedAt:-1},{taskId:'a',startedAt:1,until:'x'},{taskId:'a',startedAt:1,extra:1},{taskId:'a',startedAt:1,queue:[]},{taskId:'a',startedAt:1,queue:['b','b']},'a'])
  assert.throws(()=>f.validateFocus({focus:bad}),/Invalid focus/);
 f.validateFocus({focus:{taskId:'a',startedAt:1,until:9,queue:['b']}});
});
test('a workspace with no focus is as before; starting one declares focus-v1, ending it clears the record',()=>{
 const w=desk();assert.equal(w.focus,undefined);assert.ok(!(w.requiredFeatures??[]).includes('focus-v1'));
 f.startFocus(w,'proj',100,500);assert.deepEqual(w.focus,{taskId:'proj',startedAt:100,until:500});assert.ok(w.requiredFeatures.includes('focus-v1'));
 assert.equal(f.endFocus(w),true);assert.equal(w.focus,undefined);assert.equal(f.endFocus(w),false);
});
test('Next offers only the focus task and what is under it, in the usual order, and everything again when it ends',()=>{
 const all=next(desk());assert.ok(all.includes('other')&&all.includes('later'));
 const inside=next(focused(desk()));assert.ok(inside.length&&inside.every(id=>['proj','step1','step2','sub'].includes(id)),inside.join());
 assert.deepEqual(next(focused(desk(),'step1')).every(id=>['step1','sub'].includes(id)),true);
 const order=all.filter(id=>inside.includes(id));assert.deepEqual(inside,order,'the order is the usual one');
});
test('the availability rules still apply inside the focus: a task needing a Mac is offered on a Mac and left out on a phone',()=>{
 const w=focused(desk());
 assert.ok(next(w,fri(9),['mac']).includes('step2'));assert.ok(!next(w,fri(9),['iphone']).includes('step2'));
});
test('the focus ends at its time and when its task closes or goes',()=>{
 const w=focused(desk(),'proj',fri(8),fri(10));
 assert.ok(f.focusScope(w,fri(9)));assert.equal(f.focusScope(w,fri(10)),null,'at the time it has ended');assert.equal(f.focusScope(w,fri(11)),null);
 assert.ok(next(w,fri(11)).includes('other'),'Next is whole again');
 for(const state of ['done','dropped']){const x=focused(desk());x.tasks.find(t=>t.id==='proj').state=state;assert.equal(f.focusScope(x,fri(9)),null,state);}
 const gone=deleteTasks(focused(desk()),'proj');assert.equal(gone.focus,undefined);
 const orphan=focused(desk());orphan.tasks=orphan.tasks.filter(t=>t.id!=='proj');assert.equal(f.focusScope(orphan,fri(9)),null);
});
test('a deadline outside the focus is still warned about, and one inside is not',()=>{
 const w=desk();w.tasks.find(t=>t.id==='other').due=fri(12);w.tasks.find(t=>t.id==='step1').due=fri(12);
 const x=focused(w);nav.setFocusIds(f.focusScope(x,fri(9)).ids);
 try{
  const urgent=nav.urgentElsewhere(core,x,[],fri(9),new Set(),'auto',undefined,['mac'],null);
  assert.deepEqual(urgent.map(c=>c.task.id),['other']);
  assert.match(nav.elsewhereText(x,urgent,fri(9),'en-GB'),/^Outside your focus, due today 12:00: Invented other/);
 }finally{nav.setFocusIds(null);}
 assert.deepEqual(nav.urgentElsewhere(core,x,[],fri(9),new Set(),'auto',undefined,['mac'],null),[],'with no focus it is for Next to offer');
});
test('two devices: the later focus wins, an ended one stays ended, one for a deleted task goes, nothing is listed as merged',()=>{
 const base=desk(),a=focused(base,'proj',10),b=focused(base,'step1',20);
 for(const [l,r] of [[a,b],[b,a]]){const m=merged(base,l,r);assert.ok(m.workspace,m.cannot);assert.equal(m.workspace.focus.taskId,'step1');}
 const ended=structuredClone(a);delete ended.focus;
 assert.equal(merged(a,ended,a).workspace.focus,undefined,'ended on one device, untouched on the other');
 const m2=merged(a,ended,focused(a,'proj',10,fri(10)));assert.deepEqual(m2.workspace.focus.until,fri(10),'a change over an end keeps the focus');
 const del=merged(a,a,deleteTasks(a,'proj'));assert.equal(del.workspace?.focus,undefined);
 const keep=merged(base,a,b);assert.ok(keep.workspace);
});
test('an agent\'s projection never carries the owner\'s focus',()=>{
 const w=model.workspace('empty');w.personal={version:1,humanId:'human',fixtureId:'fixture'};w.tasks=[task('project'),task('step',{parent:'project'})];
 const x={journal:h.emptyJournal(),workspace:focused(w,'project'),version:1,now:()=>1,order:()=>0},c={account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']};
 const text=JSON.stringify(h.agentSnapshot(x,c)),without=JSON.stringify(h.agentSnapshot({...x,workspace:w},c));
 assert.ok(text.includes('Invented step'));assert.ok(!text.includes('focus'),'no focus is in it');assert.equal(text,without);
});

test('several tasks in one focus: the record lists the others in also, declares focus-many-v1 only then, and Next offers all their branches',()=>{
 const w=desk();f.startFocus(w,['step1','other','step1'],100);
 assert.deepEqual(w.focus,{taskId:'step1',startedAt:100,also:['other']},'in the order chosen, once each');assert.ok(w.requiredFeatures.includes('focus-many-v1'));model.validate(structuredClone(w));
 const one=desk();f.startFocus(one,['proj'],100);assert.deepEqual(one.focus,{taskId:'proj',startedAt:100});assert.ok(!one.requiredFeatures.includes('focus-many-v1'),'one task needs nothing new');
 const offered=next(model.validate(structuredClone(w)));assert.ok(offered.includes('other')&&offered.some(id=>['step1','sub'].includes(id)),offered.join());assert.ok(offered.every(id=>['step1','sub','other'].includes(id)),offered.join());
 const scope=f.focusScope(w,fri(9));assert.deepEqual(scope.tasks.map(t=>t.id),['step1','other']);assert.equal(scope.task.id,'step1');
 for(const bad of [{taskId:'a',startedAt:1,also:[]},{taskId:'a',startedAt:1,also:['a']},{taskId:'a',startedAt:1,also:['b','b']},{taskId:'a',startedAt:1,also:'b'}])assert.throws(()=>f.validateFocus({focus:bad}),/Invalid focus/);
 const undeclared=structuredClone(w);undeclared.requiredFeatures=undeclared.requiredFeatures.filter(x=>x!=='focus-many-v1');assert.throws(()=>model.validate(undeclared),/declaration/i);
 assert.throws(()=>f.startFocus(desk(),[],1),/Choose a task/);
});
test('a focus on several ends only when all its tasks are closed or gone; deleting one leaves the rest, the next leading',()=>{
 const w=desk();f.startFocus(w,['step1','other'],100);
 const closed=structuredClone(w);closed.tasks.find(t=>t.id==='step1').state='done';const scope=f.focusScope(closed,fri(9));assert.equal(scope.task.id,'other');assert.ok(!scope.ids.has('step1'),'a closed one is out of Next');
 closed.tasks.find(t=>t.id==='other').state='dropped';assert.equal(f.focusScope(closed,fri(9)),null);
 const gone=deleteTasks(model.validate(structuredClone(w)),'step1');assert.deepEqual(gone.focus,{taskId:'other',startedAt:100});
 assert.equal(deleteTasks(gone,'other').focus,undefined);
 assert.deepEqual(f.withoutFocusTasks({taskId:'a',startedAt:1,also:['b','c']},id=>id==='b'),{taskId:'a',startedAt:1,also:['c']});
});
test('two devices: a focus on several survives a merge, losing only a task the other device deleted',()=>{
 const base=desk(),a=structuredClone(base);f.startFocus(a,['proj','other'],10);const b=deleteTasks(model.validate(structuredClone(base)),'other');
 const m=merged(base,model.validate(a),b);assert.ok(m.workspace,m.cannot);assert.deepEqual(m.workspace.focus,{taskId:'proj',startedAt:10});
});

const decks=await import('../.test-output/decks.mjs');
test('tasks chosen to do first lead Next but never block it: one that cannot be done here leaves Next going on inside the focus',()=>{
 const w=desk();f.startFocus(w,'proj',10,undefined,['other']);const x=model.validate(structuredClone(w));
 assert.equal(f.focusScope(x,fri(9)).queue,1);const all=next(x);assert.equal(all[0],'other','the queued task comes first');assert.ok(all.slice(1).every(id=>['proj','step1','step2','sub'].includes(id)),'then the focus, and nothing else');assert.ok(all.length>1);
 const away=model.validate(structuredClone(x));away.tasks.find(t=>t.id==='other').tags=['on:mac'];
 const here=next(away,fri(9),['iphone']);assert.ok(!here.includes('other')&&here.length&&here.every(id=>['proj','step1','step2','sub'].includes(id)),'not doable here: Next goes on into the focus: '+here.join());
 const held=model.validate(structuredClone(x));held.tasks.find(t=>t.id==='other').holdUntil=fri(20);assert.ok(next(held).length&&!next(held).includes('other'),'not yet startable: the focus goes on');
 x.tasks.find(t=>t.id==='other').state='done';assert.equal(f.focusScope(x,fri(9)).queue,undefined);
 const gone=model.validate(structuredClone(w));gone.tasks=gone.tasks.filter(t=>t.id!=='other');assert.equal(f.focusScope(gone,fri(9)).queue,undefined);
 assert.deepEqual(w.focus.queue,['other'],'the queue holds what Do first chose');f.validateFocus(w);
});
test('an empty list under a focus stays empty: nothing outside is offered, whatever its state',()=>{
 const w=desk();for(const id of ['proj','step1','step2','sub'])w.tasks.find(t=>t.id===id).holdUntil=fri(20);
 w.tasks.find(t=>t.id==='other').tags=['agent:claude'];w.tasks.find(t=>t.id==='other').due=fri(10);w.tasks.find(t=>t.id==='later').due=fri(10);
 const x=focused(model.validate(structuredClone(w)));
 assert.deepEqual(next(x),[],'everything inside is held, and nothing outside is offered instead');
 nav.setFocusIds(f.focusScope(x,fri(9)).ids);try{assert.deepEqual(nav.nextCandidates(core,x,[],fri(9),0,2,new Set(),'auto',{replies:[],marks:[],awaiting:new Set(['other']),working:new Set()},null,false),[]);}finally{nav.setFocusIds(null);}
 assert.ok(next(model.validate(structuredClone(w))).length,'with no focus they are offered');
});
test('Clear the decks lists overdue tasks, deadlines before the time (or a day), and what Next warns about; not the focus, closed, soft or later ones',()=>{
 const w=desk(),at=id=>w.tasks.find(t=>t.id===id);
 at('other').due=fri(8);at('later').hardDeadline=fri(14);at('step2').due=fri(12);at('sub').softTarget=fri(10);at('step1').due=fri(9)+3*86400000;
 const ids=(until,skip=[],urgent=[])=>decks.deckItems(w,fri(9),until,new Set(skip),new Set(urgent)).map(i=>`${i.id}:${i.kind}`);
 assert.deepEqual(ids(fri(13)),['other:overdue','step2:due']);
 assert.deepEqual(ids(fri(15)),['other:overdue','step2:due','later:due']);
 assert.deepEqual(ids(undefined),['other:overdue','step2:due','later:due'],'a day ahead when there is no time');
 assert.deepEqual(ids(fri(13),['step2']),['other:overdue'],'the focus branch is left out');
 assert.deepEqual(ids(fri(13),[],['proj']),['other:overdue','step2:due','proj:urgent'],'a warned task is listed');
 at('other').state='done';assert.deepEqual(ids(fri(13)),['step2:due']);
 at('step2').assignedActorId='someone-else';assert.deepEqual(ids(fri(13)),[]);
 assert.match(decks.deckWhy({id:'x',title:'t',kind:'due',at:fri(15,30)},fri(9),'en-GB'),/^due 15:30$/);
});

test('"!" on a task while a focus is on makes Next offer it first, wherever it sits, until it is closed or the mark is cleared',()=>{
 const w=focused(desk());assert.equal(f.markBreakIn(w,'later',true),true);assert.deepEqual(w.focus.breakIn,['later']);model.validate(structuredClone(w));
 const scope=f.focusScope(w,fri(9));assert.equal(scope.urgent,1);assert.ok(scope.ids.has('later')&&scope.first.has('later'));
 const run=()=>{nav.setFocusIds(scope.ids,scope.first);try{return nav.nextCandidates(core,w,[],fri(9),0,2,new Set(),'auto',undefined,null,false).map(c=>c.task.id);}finally{nav.setFocusIds(null);}};
 const offered=run();assert.equal(offered[0],'later');assert.ok(!offered.includes('other'),'the rest of the outside is still left out');assert.ok(offered.slice(1).every(id=>['proj','step1','step2','sub'].includes(id)));
 assert.equal(f.markBreakIn(w,'later',true),false,'marking again changes nothing');
 const closed=structuredClone(w);closed.tasks.find(t=>t.id==='later').state='done';assert.equal(f.focusScope(closed,fri(9)).urgent,undefined,'done, it no longer breaks in');
 assert.equal(f.markBreakIn(w,'later',false),true);assert.equal(w.focus.breakIn,undefined);assert.equal(f.focusScope(w,fri(9)).urgent,undefined);
 assert.equal(f.markBreakIn(desk(),'later',true),false,'with no focus there is nothing to break into');
 const kept=focused(desk());f.markBreakIn(kept,'later',true);f.startFocus(kept,'proj',20,fri(12));assert.deepEqual(kept.focus.breakIn,['later'],'changing the focus keeps the marks');
 f.validateFocus({focus:{taskId:'a',startedAt:1,breakIn:['b']}});assert.throws(()=>f.validateFocus({focus:{taskId:'a',startedAt:1,breakIn:[]}}),/Invalid focus/);
});
test('the "!" marks made on two devices both stand after a merge',()=>{
 const base=focused(desk()),a=structuredClone(base),b=structuredClone(base);f.markBreakIn(a,'later',true);f.markBreakIn(b,'other',true);
 for(const [l,r] of [[a,b],[b,a]]){const m=merged(base,model.validate(l),model.validate(r));assert.ok(m.workspace,m.cannot);assert.deepEqual([...m.workspace.focus.breakIn].sort(),['later','other']);}
});
test('Clear the decks says when a deadline is tomorrow',()=>{
 assert.match(decks.deckWhy({id:'x',title:'t',kind:'due',at:fri(9)+86400000},fri(9),'en-GB'),/^due tomorrow 09:00$/);
 assert.match(decks.deckWhy({id:'x',title:'t',kind:'overdue',at:fri(8)},fri(9),'en-GB'),/^overdue since 08:00$/);
});

// Every way into a task Next can take: the offers (an answer waiting, an urgent deadline), the parent whose steps are all done, and "Still doing this?".
const talk=(taskId)=>({replies:[{id:'q-'+taskId,taskId,createdAt:fri(8)-1000,at:fri(8)-1000,own:true,author:'me',text:'question',replyTo:null},{id:'a-'+taskId,taskId,createdAt:fri(8),at:fri(8),own:false,author:'Claude',text:'an answer',replyTo:null}],marks:[],seen:{base:50,tasks:new Map()}});
const both={replies:[...talk('step1').replies,...talk('other').replies],marks:[],seen:{base:50,tasks:new Map()}};
const offers=(w,now=fri(9))=>{nav.setFocusIds(f.focusScope(w,now)?.ids??null);try{return nav.nextCandidates(core,w,[],now,0,2,new Set(),'auto',both,null,false).map(c=>[c.task.id,!!c.answered]);}finally{nav.setFocusIds(null);}};
test('an agent\'s answer is offered with no focus, but with a focus on only inside it',()=>{
 const free=offers(desk());assert.ok(free.some(([id,a])=>id==='other'&&a)&&free.some(([id,a])=>id==='step1'&&a),'both answers are offered with no focus');
 const inFocus=offers(focused(desk()));assert.ok(inFocus.some(([id,a])=>id==='step1'&&a),'the answer inside is offered');assert.ok(!inFocus.some(([id])=>id==='other'),'the answer outside is not');
 const live=structuredClone(both);const w=focused(desk());nav.setFocusIds(f.focusScope(w,fri(9)).ids);
 try{assert.ok(!nav.nextCandidates(core,w,[],fri(9),0,2,new Set(),'auto',{...live,live:new Map([['other',fri(9)]])},null,false).some(c=>c.task.id==='other'),'a live answer outside is not offered either');}finally{nav.setFocusIds(null);}
});
test('a parent whose steps are all done is offered for closing only inside the focus',()=>{
 const w=desk();w.tasks.find(t=>t.id==='sub').state='done';
 w.tasks.push(task('lecture'),task('slide',{parent:'lecture',state:'done'}));const x=model.validate(structuredClone(w));
 assert.deepEqual(nav.finishedParents(x).map(t=>t.id).sort(),['lecture','step1'].sort(),'with no focus both are offered');
 const scope=f.focusScope(focused(x),fri(9));nav.setFocusIds(scope.ids);
 try{assert.deepEqual(nav.finishedParents(x).map(t=>t.id),['step1'],'only the one inside the focus');
 }finally{nav.setFocusIds(null);}
 assert.equal(nav.focusLimited(),false);nav.setFocusIds(new Set());assert.equal(nav.focusLimited(),true);nav.setFocusIds(null);
});

test('the bottom of the focus lists what falls due outside it before it ends, in Next\'s order, each with why; with no end only what is overdue',()=>{
 const w=desk(),day=86400000;
 w.tasks.find(t=>t.id==='other').softTarget=fri(9)-11*day;w.tasks.find(t=>t.id==='later').hardDeadline=fri(15);w.tasks.find(t=>t.id==='step1').due=fri(8);
 w.tasks.push(task('hour',{due:fri(6)}),task('both',{hardDeadline:fri(16),softTarget:fri(7,30)}),task('after',{due:fri(18)}),task('shut',{due:fri(8),state:'done'}),task('stored',{due:fri(8),archivedAt:1}));
 model.declareFeatures(w);const x=model.validate(w),due=(until)=>{const y=focused(x,'proj',10,until),scope=f.focusScope(y,fri(9));return nav.dueOutside(core,y,[],fri(9),new Set(),'auto',undefined,scope.ids,scope.until,'en-GB');};
 const out=due(fri(17)),why=Object.fromEntries(out.map(o=>[o.task.id,o.why]));
 assert.deepEqual(Object.keys(why).sort(),['both','hour','later','other'],'before the end or passed, outside the focus, open and not archived');
 assert.equal(why.other,'Target 19 Oct, 11 days late');assert.equal(why.later,'Deadline today 15:00');assert.equal(why.hour,'Deadline today 06:00, 3 hours late');
 assert.equal(why.both,'Target today 07:30, 1 hour late','the earlier of a deadline and a target');
 const order=nav.nextCandidates(core,x,[],fri(9),0,0,new Set(),'auto',undefined,null,false,null).map(c=>c.task.id).filter(id=>id in why);
 assert.deepEqual(out.map(o=>o.task.id).slice(0,order.length),order,'in Next\'s order');
 assert.deepEqual(due(undefined).map(o=>o.task.id).sort(),['both','hour','other'],'with no end, only what has passed');
 assert.deepEqual(due(fri(10)).map(o=>o.task.id).sort(),['both','hour','other']);
 const none=desk(),y=focused(none,'proj',10);assert.deepEqual(nav.dueOutside(core,y,[],fri(9),new Set(),'auto',undefined,f.focusScope(y,fri(9)).ids),[],'nothing due: nothing to list');
});
test('the focus list puts what a task needs first above it, in the order it must be done; the rest keep their order',()=>{
 const list=[task('focus'),task('step',{parent:'focus',dependencies:['website']}),task('b',{parent:'focus',dependencies:['a']}),task('a',{parent:'focus'}),task('c',{parent:'focus',dependencies:['gone']}),task('gone',{state:'done'}),task('website',{dependencies:['domain']}),task('domain'),task('x',{dependencies:['y']}),task('y',{dependencies:['x']})];
 assert.deepEqual(f.needsFirst(list).map(t=>t.id),['domain','website','focus','step','a','b','c','gone','y','x']);
});
test('a parent whose steps are all done is not offered for closing while its Start is in the future or while it is given to an agent, focus or not',()=>{
 const w=desk();w.tasks.push(task('lecture',{holdUntil:fri(15)}),task('slide',{parent:'lecture',state:'done'}),task('sync',{assignedActorId:'an-agent'}),task('fix',{parent:'sync',state:'done'}),task('plain'),task('step',{parent:'plain',state:'done'}));
 const x=structuredClone(w);
 assert.deepEqual(nav.finishedParents(x,fri(9)).map(t=>t.id),['plain'],'held and agent-assigned parents are left out');
 assert.deepEqual(nav.finishedParents(x,fri(16)).map(t=>t.id).sort(),['lecture','plain'],'once the Start has passed it is offered');
 nav.setFocusIds(new Set(['proj']));try{assert.deepEqual(nav.finishedParents(x,fri(16)),[],'and with a focus on only inside it');}finally{nav.setFocusIds(null);}
});

test('a limit that leaves nothing ready offers no finished parent from outside it: Only this device, Unblock agents',()=>{
 const w=model.workspace('empty');w.tasks=[task('chores'),task('swept',{parent:'chores',state:'done'}),task('rig',{tags:['on:mac']}),task('wired',{parent:'rig',state:'done'})];model.declareFeatures(w);
 const x=model.validate(w),ids=(mode,here=['computer','mac'])=>nav.finishedParents(x,fri(9),core,here,mode).map(t=>t.id).sort();
 assert.deepEqual(ids({kind:'all'}),['chores','rig']);
 assert.deepEqual(ids({kind:'only'}),['rig'],'Only this device: a parent any device can close is outside it');
 assert.deepEqual(ids({kind:'only'},['phone','iphone']),[],'and nothing on a device the parent does not need');
 assert.deepEqual(ids({kind:'unblock'}),[],'Unblock agents: no agent waits on a finished parent');
 assert.deepEqual(nav.finishedParents(x,fri(9)).map(t=>t.id).sort(),['chores','rig'],'without core no mode applies');
});
const needsWs=(tasks)=>{const w=model.workspace('empty');w.tasks=tasks;model.declareFeatures(w);f.startFocus(w,'proj',1);return w;};
const scopeIds=(w,id='proj')=>[...f.focusScope(focused(w,id),fri(9)).ids].sort();
test('a task the focus needs first joins the scope, and Next offers it before the task that waits on it',()=>{
 const w=needsWs([task('proj'),task('step',{parent:'proj',dependencies:['pre']}),task('pre',{priority:3}),task('far')]);
 assert.deepEqual(scopeIds(w),['pre','proj','step']);
 const x=focused(w);
 assert.ok(next(x).includes('pre')&&!next(x).includes('step')&&!next(x).includes('far'),next(x).join());
 x.tasks.find(t=>t.id==='pre').state='done';assert.ok(next(x).includes('step'));
});
test('needs are followed through needs, and a need that is a parent brings its open steps',()=>{
 const w=needsWs([task('proj'),task('step',{parent:'proj',dependencies:['n1']}),task('n1',{dependencies:['n2']}),task('n2',{dependencies:['n3']}),task('n3'),task('n3a',{parent:'n3'}),task('n3done',{parent:'n3',state:'done'}),task('far')]);
 assert.deepEqual(scopeIds(w),['n1','n2','n3','n3a','n3done','proj','step']);
 const x=focused(w);assert.ok(next(x).includes('n3a'));assert.ok(!next(x).includes('far'));
});
test('a closed need is not added',()=>{
 for(const state of ['done','dropped']){const w=needsWs([task('proj'),task('step',{parent:'proj',dependencies:['pre']}),task('pre',{state}),task('preKid',{parent:'pre'}),task('pre2',{dependencies:['pre']})]);
  assert.deepEqual(scopeIds(w),['proj','step'],state);}
});
test('needs that form a cycle end the search, and a need already in the branch adds nothing',()=>{
 const c=needsWs([task('proj'),task('step',{parent:'proj',dependencies:['a']}),task('a',{dependencies:['b']}),task('b',{dependencies:['a','step']})]);
 assert.deepEqual(scopeIds(c),['a','b','proj','step']);
 const i=needsWs([task('proj'),task('s1',{parent:'proj'}),task('s2',{parent:'proj',dependencies:['s1']}),task('far')]);
 assert.deepEqual(scopeIds(i),['proj','s1','s2']);
});
test('a closed task in the branch asks for nothing, and the marked and do-first tasks keep leading',()=>{
 const w=needsWs([task('proj'),task('step',{parent:'proj',state:'done',dependencies:['pre']}),task('pre'),task('q',{priority:1})]);
 assert.deepEqual(scopeIds(w),['proj','step']);
 const x=focused(w);x.focus.queue=['q'];const s=f.focusScope(x,fri(9));assert.ok(s.ids.has('q')&&s.first.has('q')&&!s.first.has('pre'));
});
test('a needed task is not outside the focus: it is not warned about or listed as due outside it',()=>{
 const w=needsWs([task('proj'),task('step',{parent:'proj',dependencies:['pre']}),task('pre',{due:fri(12)})]);
 const x=focused(w);nav.setFocusIds(f.focusScope(x,fri(9)).ids);
 try{assert.deepEqual(nav.urgentElsewhere(core,x,[],fri(9),new Set(),'auto',undefined,['mac'],null).map(c=>c.task.id),[]);}finally{nav.setFocusIds(null);}
});
test('a focus sets apart what is with someone else, except one that holds a task of his',()=>{
 const his=n=>task('his'+n,{parent:'root'}),away=n=>task('away'+n,{parent:'root'}),tasks=[task('root'),...[1,2,3,4,5,6,7].map(his),...[1,2,3,4].map(away),
  task('holder',{parent:'root'}),task('under',{parent:'holder'}),task('kept',{parent:'away1',state:'done'}),task('awayA'),task('awayB',{parent:'awayA'})];
 const others=f.leftToOthers(tasks,t=>/^(away|holder)/.test(t.id));
 assert.deepEqual([...others].sort(),['away1','away2','away3','away4','awayA','awayB'],'a closed task of his under one holds nothing back');
 assert.equal(f.leftToOthers(tasks,()=>false).size,0);
});
