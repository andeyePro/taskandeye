process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const model=await import('../.test-output/model.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const e=await import('../.test-output/energy.mjs');
const{applyTaskUpdate}=await import('../.test-output/agent-exchange.mjs');
const{HOUR}=e;
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:'1',estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
const desk=(...tasks)=>({format:'taskandeye-web-validation',version:1,id:'ws',name:'Invented',tasks,entries:[],timer:null});
const NOW=Date.UTC(2026,11,8,9,0);
const offered=(w,now)=>e.offerable(w,w.tasks.map(task=>({task})),now).offers.map(o=>o.task.id);
const level=(w,axis,now)=>e.standing(w.energy,axis,now)?.level??null;

test('the feature is required once a task has a level, or the workspace has energy or its log, and not before',()=>{
 assert.ok(!model.workspaceFeatures(desk(task('a'))).includes('energy-v1'));
 assert.ok(model.workspaceFeatures(desk(task('a',{bodyEnergy:0}))).includes('energy-v1'));
 assert.ok(model.workspaceFeatures(desk(task('a',{mindEnergy:3}))).includes('energy-v1'));
 const w=desk(task('a'));w.energyLog=[];assert.ok(model.workspaceFeatures(w).includes('energy-v1'));
 const x=desk(task('a'));x.energy={at:1,session:1};assert.ok(model.workspaceFeatures(x).includes('energy-v1'));
 assert.ok(model.WORKSPACE_FEATURES.includes('energy-v1'));
 const y=desk(task('a'));e.refuse(y,'body','a',NOW);assert.ok(y.requiredFeatures.includes('energy-v1'));assert.equal(y.version,2);
});
test('a task level is a whole number, 0 or more, with no upper limit',()=>{
 for(const ok of [0,1,7,1e9])assert.doesNotThrow(()=>e.validateEnergy(desk(task('a',{bodyEnergy:ok,mindEnergy:ok}))));
 for(const bad of [-1,1.5,'2',null,NaN,Infinity])assert.throws(()=>e.validateEnergy(desk(task('a',{bodyEnergy:bad}))),/energy level/);
 assert.throws(()=>e.validateEnergy(desk(task('a',{mindEnergy:-1}))),/energy level/);
});
test('the stored energy has one shape, and the log rows too',()=>{
 const good={at:5,session:1,body:{level:2,at:3,cap:3,refused:['a']},mind:{level:0,at:3,refused:[]},breakMs:HOUR,riseMs:HOUR};
 assert.doesNotThrow(()=>e.validateEnergy({tasks:[],energy:good}));
 for(const bad of [{},{at:5},{at:5,session:1,extra:1},{at:5,session:1,body:{level:-1,at:3,refused:[]}},{at:5,session:1,body:{level:1,at:3}},{at:5,session:1,body:{level:1,at:3,refused:['a','a']}},
  {at:5,session:1,body:{level:1,at:3,refused:[],extra:1}},{at:5,session:1,breakMs:10},{at:5,session:1,riseMs:1.5},{at:-1,session:1},[]])
  assert.throws(()=>e.validateEnergy({tasks:[],energy:bad}),/Invalid energy/,JSON.stringify(bad));
 const row={id:'r',at:1,kind:'refuse',axis:'body',task:'a',rating:1,level:0,cause:'refuse'};
 assert.doesNotThrow(()=>e.validateEnergy({tasks:[],energyLog:[row,{id:'s',at:2,kind:'session'}]}));
 for(const bad of [{...row,kind:'x'},{...row,axis:'heart'},{...row,extra:1},{...row,id:''},{...row,rating:-1},{...row,at:'1'}])assert.throws(()=>e.validateEnergy({tasks:[],energyLog:[bad]}),/Invalid energy log/);
 assert.throws(()=>e.validateEnergy({tasks:[],energyLog:[row,row]}),/Invalid energy log/);
 assert.throws(()=>e.validateEnergy({tasks:[],energyLog:{}}),/Invalid energy log/);
});

test('each press takes the level down by one, 9, 8 … 0, and the task needs more than the level it was refused at',()=>{
 const many=Array.from({length:12},(_,i)=>task('t'+i)),w=desk(...many,task('rated',{bodyEnergy:3})),levels=[],needs=[];
 for(let i=0;i<12;i++){assert.equal(e.refuse(w,'body','t'+i,NOW+i),true);levels.push(level(w,'body',NOW+i));needs.push(w.tasks[i].bodyEnergy);assert.ok(!offered(w,NOW+i).includes('t'+i),'skipped at once');}
 assert.deepEqual(levels,[9,8,7,6,5,4,3,2,1,0,0,0]);
 assert.deepEqual(needs,[10,10,9,8,7,6,5,4,3,2,1,1]);
 assert.equal(level(w,'mind',NOW),null,'the other axis is untouched');
 e.setLevel(w,'body',5,NOW+20);assert.ok(offered(w,NOW+20).includes('t7'),'needs 4: back at 5');assert.ok(!offered(w,NOW+20).includes('t5'),'needs 6: refused at 5, so not back at 5');
 e.setLevel(w,'body',2,NOW+21);e.refuse(w,'body','rated',NOW+22);assert.equal(w.tasks[12].bodyEnergy,4,'a rated task needs one more than before when that is higher');assert.equal(level(w,'body',NOW+22),1);
});
test('each further press on one task asks for more, to 10 and no further; a higher rating from an older build is left alone',()=>{
 const w=desk(task('a'),task('old',{mindEnergy:12}));e.setLevel(w,'mind',2,NOW);
 for(const[i,need]of[3,4,5,6,7,8,9,10,10].entries()){e.refuse(w,'mind','a',NOW+i);assert.equal(w.tasks[0].mindEnergy,need);}
 assert.equal(level(w,'mind',NOW+9),0);
 e.refuse(w,'mind','old',NOW+10);assert.equal(w.tasks[1].mindEnergy,12);
});
test('refused when full, a task comes back once full again: after rest or a new session, never by finishing others',()=>{
 const w=desk(task('a'),task('b'),task('c'));e.refuse(w,'body','a',NOW);
 assert.equal(w.tasks[0].bodyEnergy,10);
 e.finish(w,'b',NOW+1);e.finish(w,'c',NOW+2);assert.equal(level(w,'body',NOW+2),9,'finishing does not bring back what he refused');
 assert.equal(w.energy.body.at,NOW,'nor put off the next rise');
 assert.equal(level(w,'body',NOW+2*HOUR),null,'two hours on he is full');assert.ok(offered(w,NOW+2*HOUR).includes('a'));
 assert.ok(offered(w,NOW+7*HOUR).includes('a'),'and in a new session');
 e.refuse(w,'body','a',NOW+2*HOUR);assert.equal(level(w,'body',NOW+2*HOUR),9,'risen to 10, the next press is 9 again');
 assert.doesNotThrow(()=>e.validateEnergy(w));
});
test('an agent’s lower guess never undoes what he said; a higher one stands, as does any on a task he has not refused',()=>{
 const w=desk(task('a'),task('b',{bodyEnergy:5}));e.refuse(w,'body','a',NOW);
 const fix=(id,body)=>applyTaskUpdate(w,{id:'u',task:id,body,agent:'claude',at:NOW});
 fix('a',2);assert.equal(w.tasks[0].bodyEnergy,10);fix('a',0);assert.equal(w.tasks[0].bodyEnergy,10);
 fix('b',2);assert.equal(w.tasks[1].bodyEnergy,2);fix('b',0);assert.equal(w.tasks[1].bodyEnergy,undefined);
});
test('a closed or missing task cannot be refused',()=>{
 const w=desk(task('a',{state:'done'}));
 assert.equal(e.refuse(w,'body','a',NOW),false);assert.equal(e.refuse(w,'body','zz',NOW),false);assert.equal(w.energy,undefined);
});

// Rule 5: Next offers the highest-priority task among those not skipped: the filter keeps the order it is given.
test('what is left keeps the order Next gave it',()=>{
 const w=desk(task('a',{bodyEnergy:5}),task('b'),task('c',{bodyEnergy:1}),task('d'));
 e.setLevel(w,'body',1,NOW);
 assert.deepEqual(offered(w,NOW),['b','c','d']);
 const order=['d','c','b','a'].map(id=>({task:w.tasks.find(t=>t.id===id)}));
 assert.deepEqual(e.offerable(w,order,NOW).offers.map(o=>o.task.id),['d','c','b'],'the highest-priority of the rest comes first');
});

// Rule 3: sessions.
test('a session ends after a break with no use; the new one starts full, and a longer or shorter break can be set',()=>{
 const w=desk(task('a'),task('b',{bodyEnergy:4}));
 e.setLevel(w,'body',1,NOW);
 assert.deepEqual(offered(w,NOW+HOUR),['a'],'the level holds inside the session');
 assert.equal(e.standing(w.energy,'body',NOW+6*HOUR-1)!==null,true);
 assert.equal(e.standing(w.energy,'body',NOW+6*HOUR),null,'6 hours with no use: full');
 assert.deepEqual(offered(w,NOW+6*HOUR),['a','b']);
 e.setBreak(w,2*HOUR,NOW+HOUR);assert.equal(e.standing(w.energy,'body',NOW+3*HOUR),null);assert.ok(e.standing(w.energy,'body',NOW+3*HOUR-1));
});
test('a use keeps the session going, on any device, and a new use after the break starts a new session with the log saying so',()=>{
 const w=desk(task('a'));
 e.setLevel(w,'body',2,NOW);
 assert.equal(e.touch(w,NOW+5*60000),false,'a use within ten minutes writes nothing');
 assert.equal(e.touch(w,NOW+5*HOUR),true);assert.equal(w.energy.at,NOW+5*HOUR);
 assert.ok(e.standing(w.energy,'body',NOW+10*HOUR),'5 hours after the touch is inside the break');
 assert.equal(e.touch(w,NOW+20*HOUR),true);
 assert.equal(w.energy.body,undefined,'both levels are full again');assert.equal(w.energy.session,NOW+20*HOUR);
 assert.equal(w.energyLog.at(-1).kind,'session');
 assert.equal(e.touch(desk(task('a')),NOW),false,'no energy record, nothing to keep');
});

// Rule 4: finishing raises the level, never enough to bring back a refused task.
test('finishing raises the level by one, to one less than the least a refused task needs; others at that level come back',()=>{
 const w=desk(task('a'),task('hard'),task('three',{bodyEnergy:3}),task('four',{bodyEnergy:4}));
 e.setLevel(w,'body',4,NOW);e.refuse(w,'body','hard',NOW+1);
 assert.equal(w.tasks[1].bodyEnergy,5);assert.equal(level(w,'body',NOW+1),3);assert.deepEqual(offered(w,NOW+1),['a','three']);
 e.finish(w,'a',NOW+2);assert.equal(level(w,'body',NOW+2),4);assert.deepEqual(offered(w,NOW+2),['a','three','four'],'the easy win lets a task at that level come up');
 e.finish(w,'a',NOW+3);assert.equal(level(w,'body',NOW+3),4,'and no more: the refused task needs 5');
 e.setLevel(w,'body',4,NOW+4);e.finish(w,'a',NOW+5);assert.equal(level(w,'body',NOW+5),5,'a level the person set rises freely');
 for(let i=0;i<9;i++)e.finish(w,'a',NOW+6+i);assert.equal(level(w,'body',NOW+20),null,'to full');assert.equal(w.energy.body.level,10,'and never past it');
 assert.equal(e.finish(desk(task('a')),'a',NOW),false,'no energy yet: nothing happens, nothing logged');
});

// Rule 7: time.
test('the level rises by one every two hours, or as often as set, and each rise is logged when it is written',()=>{
 const w=desk(task('a'));e.setLevel(w,'body',1,NOW);
 assert.equal(level(w,'body',NOW+2*HOUR-1),1);assert.equal(level(w,'body',NOW+2*HOUR),2);assert.equal(level(w,'body',NOW+5*HOUR),3);
 assert.equal(e.nextRise(w.energy,'body',NOW+3*HOUR),NOW+4*HOUR);
 e.setRise(w,HOUR,NOW+30*60000);assert.equal(level(w,'body',NOW+3*HOUR),4,'every hour from the last change');
 e.touch(w,NOW+3*HOUR);
 const rises=w.energyLog.filter(r=>r.cause==='time');assert.ok(rises.length>=1);assert.ok(rises.every(r=>r.kind==='level'&&r.axis==='body'));
 e.riseIn(w,'body',10*60000,NOW+3*HOUR);assert.equal(e.nextRise(w.energy,'body',NOW+3*HOUR),NOW+3*HOUR+10*60000,'"goes up in 10 minutes"');
});

// Rule 8: finishing a task above the level lowers its level.
test('finishing a task rated above the person lowers it by one; at one it becomes unrated; one within the level is left alone',()=>{
 const w=desk(task('a',{bodyEnergy:3,mindEnergy:1}),task('b',{bodyEnergy:1}),task('c',{bodyEnergy:2}));
 e.setLevel(w,'body',1,NOW);e.setLevel(w,'mind',0,NOW);
 e.finish(w,'a',NOW+1);
 assert.equal(w.tasks[0].bodyEnergy,2,'3 was above 1');assert.equal(w.tasks[0].mindEnergy,undefined,'1 was above 0: unrated now');
 e.finish(w,'b',NOW+2);assert.equal(w.tasks[1].bodyEnergy,1,'1 was not above the level');
 const row=w.energyLog.filter(r=>r.kind==='finish'&&r.task==='a');assert.equal(row.length,2);assert.deepEqual(row.map(r=>r.rating).sort(),[0,2]);
});

// Rule 9: two refusals in one branch.
test('two tasks refused under one parent skip that branch\'s unrated tasks, however deep; one refusal does not',()=>{
 const w=desk(task('p'),task('x',{parent:'p'}),task('y',{parent:'p'}),task('z',{parent:'p'}),task('deep',{parent:'z'}),task('other'));
 e.refuse(w,'body','x',NOW);
 assert.deepEqual(offered(w,NOW),['p','y','z','deep','other'],'one refusal in a branch skips nothing else');
 e.refuse(w,'body','y',NOW+1);
 assert.deepEqual(offered(w,NOW+1),['p','other'],'the unrated tasks under p go; p itself and other branches stay');
 assert.deepEqual(offered(w,NOW+1+4*HOUR),['p','x','y','z','deep','other'],'rested, the refused two are back and so is the branch');
});
test('two refused tasks at the top level are not a branch',()=>{
 const w=desk(task('a'),task('b'),task('c'));e.refuse(w,'mind','a',NOW);e.refuse(w,'mind','b',NOW+1);
 assert.deepEqual(offered(w,NOW+1),['c']);
 const ws=desk(task('a'),task('b'),task('c',{bodyEnergy:0}));e.refuse(ws,'body','a',NOW);e.refuse(ws,'body','b',NOW+1);assert.deepEqual(offered(ws,NOW+1),['c']);
});

// Rule 10: held back and due today.
test('a refused task due today stays out and Next says so in one quiet line',()=>{
 const due=new Date(NOW+3*HOUR).getTime(),w=desk(task('a',{due}),task('b'),task('c',{due:NOW+3*86400000}),task('d',{hardDeadline:NOW+HOUR}));
 e.refuse(w,'body','a',NOW);e.refuse(w,'mind','c',NOW);e.refuse(w,'mind','d',NOW);
 const r=e.offerable(w,w.tasks.map(task=>({task})),NOW);
 assert.deepEqual(r.offers.map(o=>o.task.id),['b']);
 assert.equal(r.dueToday,2,'the one due today and the fixed deadline today; the one in three days is not counted');
 assert.equal(e.heldText(1),'1 task due today held back: needs energy');
 assert.equal(e.heldText(2),'2 tasks due today held back: needs energy');
 assert.equal(e.offerable(desk(task('a',{due})),[{task:task('a',{due})}],NOW).dueToday,0,'nothing skipped, nothing said');
});
test('only the offers Next had count as held back',()=>{
 const w=desk(task('a',{due:NOW}),task('b'));e.refuse(w,'body','a',NOW);
 assert.equal(e.offerable(w,[{task:w.tasks[1]}],NOW).dueToday,0);
});

// What the button's picture and tooltip say.
test('an axis stands at the level set, one higher every two hours, and at none when full',()=>{
 const w=desk(task('a',{bodyEnergy:3}),task('b')),level=(axis,now=NOW)=>e.standing(w.energy,axis,now)?.level??null;
 assert.equal(level('body'),null);
 e.setLevel(w,'body',1,NOW);assert.equal(level('body'),1);assert.equal(level('body',NOW+4*HOUR),3);
 assert.equal(level('mind'),null);
 e.setLevel(w,'body',null,NOW);assert.equal(level('body'),null);assert.equal(w.energy.body,undefined);
 assert.equal(w.energyLog.at(-1).level,undefined,'full is logged as no level');
});

// Rule 12: the log.
test('every refusal, finish and level change is logged with its time, ids are unique, and the log is trimmed',()=>{
 const w=desk(task('a'),task('b'));
 e.refuse(w,'body','a',NOW);e.setLevel(w,'mind',2,NOW+1);e.finish(w,'b',NOW+2);
 assert.deepEqual(w.energyLog.map(r=>[r.kind,r.at,r.axis]),[['refuse',NOW,'body'],['level',NOW+1,'mind'],['finish',NOW+2,'body'],['finish',NOW+2,'mind']]);
 assert.equal(new Set(w.energyLog.map(r=>r.id)).size,w.energyLog.length);
 assert.doesNotThrow(()=>e.validateEnergy(w));
 for(let i=0;i<5200;i++)e.setLevel(w,'body',i%3,NOW+10+i);
 assert.equal(w.energyLog.length,5000);assert.equal(w.energyLog.at(-1).at,NOW+10+5199);
});

// Merging.
test('two devices: the later session stands; inside one, each axis takes its later change and every refusal is kept',()=>{
 const a={at:10,session:1,body:{level:2,at:5,cap:3,refused:['x']},mind:{level:1,at:9,refused:['m']}},b={at:12,session:1,body:{level:0,at:8,cap:1,refused:['y']}};
 const s=e.settleEnergy(a,b);
 assert.equal(s.at,12);assert.deepEqual(s.body,{level:0,at:8,cap:1,refused:['x','y']});assert.deepEqual(s.mind,a.mind,'an axis only one device has is kept');
 assert.deepEqual(e.settleEnergy(a,{...b,session:1+7*HOUR}),{...b,session:1+7*HOUR},'a session begun after the break ran out stands whole');
 assert.equal(e.settleEnergy(a,{...b,session:1+HOUR}).session,1,'one begun within it joins it');assert.deepEqual(e.settleEnergy(undefined,a),a);assert.equal(e.settleEnergy(undefined,undefined),undefined);
 assert.deepEqual(e.settleEnergy(a,b),e.settleEnergy(b,a),'alike whichever device merges');
});
test('the merge of whole workspaces keeps both devices\' log rows and a level one device rated',()=>{
 const base=desk(task('a'),task('b'));base.requiredFeatures=['energy-v1'];base.version=2;base.energy={at:1,session:1};base.energyLog=[];
 const l=structuredClone(base),r=structuredClone(base);
 e.refuse(l,'body','a',NOW);e.refuse(r,'mind','b',NOW+5);
 const out=mergeWorkspaces(base,l,r,w=>w);
 assert.ok(out.workspace,out.cannot);
 assert.equal(out.workspace.energyLog.filter(r=>r.kind==='refuse').length,2);assert.equal(out.workspace.tasks[0].bodyEnergy,10);assert.equal(out.workspace.tasks[1].mindEnergy,10);
 assert.ok(out.workspace.energy.body&&out.workspace.energy.mind,'both refusals stand');
});

// Keys: Option-, body, Option-. Next, Option-/ brain, by code, without Shift.
const{energyShortcut,workspaceShortcut}=await import('../.test-output/keyboard-shortcuts.mjs');
const key=(code,extra={})=>({code,key:'≥',altKey:true,shiftKey:false,ctrlKey:false,metaKey:false,repeat:false,isComposing:false,keyCode:190,defaultPrevented:false,getModifierState:()=>false,...extra});
test('the three keys are read by their physical key, whatever Option makes of event.key, and never with Shift or another modifier',()=>{
 assert.equal(energyShortcut(key('Comma',{key:'≤'})),'body');
 assert.equal(energyShortcut(key('Period')),'next');
 assert.equal(energyShortcut(key('Slash',{key:'÷'})),'mind');
 assert.equal(energyShortcut(key('Period',{key:'.'})),'next');
 for(const extra of [{shiftKey:true},{altKey:false},{ctrlKey:true},{metaKey:true},{repeat:true},{isComposing:true},{keyCode:229},{defaultPrevented:true},{getModifierState:()=>true}])assert.equal(energyShortcut(key('Comma',extra)),null,JSON.stringify(Object.keys(extra)));
 assert.equal(energyShortcut(key('KeyM')),null);
});
test('the existing Next shortcut is untouched by Option',()=>{
 const cmd={code:'Period',key:'.',altKey:false,shiftKey:false,ctrlKey:false,metaKey:true,repeat:false,isComposing:false,keyCode:190,defaultPrevented:false,getModifierState:()=>false};
 assert.equal(workspaceShortcut(cmd,true,true),'next');assert.equal(energyShortcut(cmd),null);
 assert.equal(workspaceShortcut(key('Period'),true,true),null,'Option-. is the energy module\'s');
});
test('offerable counts every offer held back, and those due today',()=>{
 const w=desk(task('a',{due:NOW}),task('b'),task('c'));e.refuse(w,'body','a',NOW);e.refuse(w,'mind','c',NOW);
 const r=e.offerable(w,w.tasks.map(task=>({task})),NOW);
 assert.deepEqual([r.offers.length,r.held,r.dueToday],[1,2,1]);
});

test('too tired for two of the first steps does not hold back the rest',async()=>{
 const m=await import('../.test-output/model.mjs');
 for(const axis of['body','mind']){
  const w=m.upgradeWorkspace(m.workspace('steps')),[,...steps]=w.tasks,now=1798027200000;
  for(let i=0;i<4;i++){
   assert.equal(e.refuse(w,axis,steps[i].id,now+i),true);
   assert.deepEqual([...e.skipped(w,now+i).keys()].sort(),steps.slice(0,i+1).map(t=>t.id).sort(),`${axis}, ${i+1} refused`);
  }
  m.validate(w);
 }
});
