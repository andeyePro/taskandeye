import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export*from'./src/strategy.ts';export{rises,heldUp}from'./src/blockers.ts';export{orderedBy}from'./src/priority-orders.ts';export*from'./src/model.ts';");
const{checkProjection,localExchange}=await import('../scripts/hosted-agent/projection.mjs');
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const NOW=new Date(2026,11,24,10).getTime(),H=3600000,DAY=24*H,none={replies:[],marks:[]};m.updateStrategy({...m.defaultStrategy(),deadlineMargin:0});
const task=(id,priority='1',extra={})=>({...m.newTask('Invented '+id),id,priority,...extra});
const space=(...tasks)=>{const w=m.workspace('empty');w.tasks=tasks;w.priorityPolicy='decimal-v1';m.declareFeatures(w);return w;};
const next=(w,unkept=new Set())=>m.nextCandidates(core,w,[],NOW,0,0,unkept,0,none,null,false,null),ids=(...a)=>next(...a).map(c=>c.task.id);
const flag=(w,id,unkept=new Set())=>m.priorityFactors(w,id,NOW,unkept),scores=(w,...l)=>l.map(id=>flag(w,id).priority);
const list=w=>m.orderedBy(w,'priority',t=>t.state==='open'||t.state==='blocked',NOW).ids;
const due=(days)=>({due:NOW+days*DAY});

test('its own and the highest that waits for it, never the total of them all, and down the chain',()=>{
 const w=space(task('mid','5'),task('small','0.5'),task('link','1',{dependencies:['small']}),task('big','30',{dependencies:['link']}),task('other','7',{dependencies:['link','small']}));
 assert.deepEqual(scores(w,'big','other','link','small','mid'),[30,7,31,31.5,5]);assert.deepEqual(ids(w),['small','mid']);assert.deepEqual(list(w),['small','link','big','other','mid']);
 assert.equal(w.tasks[1].priority,'0.5','what he set stays');
 const f=flag(w,'small');assert.deepEqual([f.importance,f.rise.from.id,f.rise.figure,m.ownFigures(f),m.priorityFigures(f),f.rise.over],['0.5','link','31','0.5','31.5',undefined]);
 assert.equal(m.priorityTip(f),'Priority 31.5: schedule 1 × importance 0.5 × urgency 1 = 0.5, + 31 from “Invented link”, which this blocks');
 assert.equal(m.priorityWhy(next(w)[0]),'Importance 0.5 × Urgency 1 = 0.5, + 31 from “Invented link”, which this blocks = Priority 31.5');
 w.tasks[2].dependencies=[];assert.deepEqual(scores({...w},'small'),[7.5],'not blocking it any more');
});
test('what is shown adds up, and is the number on the flag of the task that waits',()=>{
 const w=space(task('home','2',due(4)),task('launch','60',{dependencies:['home'],...due(9)}));const f=flag(w,'home'),g=flag(w,'launch');
 assert.equal(f.rise.figure,m.priorityFigures(g));assert.equal(Number(m.priorityFigures(f)),Number(m.ownFigures(f))+Number(m.priorityFigures(g)));assert.ok(f.urgency>1&&g.urgency>1);
});
test('a need of the task above counts for its steps, by the highest there; steps of a blocker take what it takes, once',()=>{
 const w=space(task('hall','3'),task('fair','10',{dependencies:['hall']}),task('stall','4',{parent:'fair'}),task('key','2',{parent:'hall'}),task('done','9',{parent:'fair',state:'done'}));
 assert.deepEqual(scores(w,'fair','stall'),[10,40]);assert.deepEqual(scores(w,'hall','key'),[43,46],'3+40, and 3×2+40: not 3×2+43');
 const f=flag(w,'key');assert.equal(f.rise.over.id,'hall');assert.equal(f.rise.waiter.id,'fair');assert.match(m.priorityTip(f),/\+ 40 from “Invented stall”, which “Invented hall” blocks$/);
});
test('a task that waits only for its own steps gives them nothing: their Importance multiplies up from it already',()=>{
 const w=space(task('party','50',{tags:['wait:steps']}),task('cake','2',{parent:'party'}));assert.deepEqual(scores(w,'party','cake'),[50,100]);
 w.tasks[0].dependencies=['cake'];assert.deepEqual(scores({...w},'party','cake'),[50,100],'nor where it is listed as needing one first');
});
test('nothing passes on from a closed, archived, put off or unkept task, or one whose context is Off',()=>{
 const after=(extra,unkept)=>flag(space(task('it','2'),task('big','50',{dependencies:['it'],...extra})),'it',unkept).priority;
 assert.equal(after({}),52);for(const extra of[{state:'done'},{state:'dropped'},{state:'done',archivedAt:NOW-H},{holdUntil:NOW+DAY}])assert.equal(after(extra),2,JSON.stringify(extra));
 assert.equal(after({holdUntil:NOW-H}),52,'its day has come');assert.equal(after({state:'blocked'}),52,'Blocked, it still waits for this');assert.equal(after({},new Set(['big'])),2);
 const held=space(task('it','2'),task('top','1',{holdUntil:NOW+DAY,dependencies:['it']}),task('big','50',{parent:'top'}));assert.equal(flag(held,'it').priority,2,'put off by the task above');
 const off=space(task('it','2'),task('work','50',{dependencies:['it']}));m.updateStrategy({...m.currentStrategy(),schedule:[{taskId:'work',weekdays:[0,1,2,3,4,5,6],from:0,to:24,effect:'off'}]});
 assert.equal(flag(off,'it').priority,2);off.tasks[1].due=NOW-H;assert.ok(flag({...off},'it').priority>1000,'out of time, it is not off');m.updateStrategy({...m.currentStrategy(),schedule:[]});
});
test('a task of Importance 0 is still brought up by what waits for it, and one that frees overdue work is not behind other overdue work',()=>{
 assert.deepEqual(ids(space(task('low','1'),task('zero','0'),task('big','5',{dependencies:['zero']}))),['zero','low']);
 const w=space(task('late','1',{due:NOW-DAY}),task('free','0.1'),task('later','4',{due:NOW-DAY,dependencies:['free']}));assert.deepEqual(ids(w),['free','late']);assert.equal(next(w)[0].band,'lead');
});
test('a loop in old data ends, whatever its size, and no task falls below its own',()=>{
 const w=space(task('a','2',{dependencies:['b']}),task('b','3',{dependencies:['c']}),task('c','1',{dependencies:['a']}),task('out','7',{dependencies:['a']}));
 for(const[id,own]of[['a',2],['b',3],['c',1]]){const f=flag(w,id);assert.ok(f.priority>=own&&f.priority<=20);m.priorityFigures(f);}assert.equal(flag(w,'a').priority>=9,true);
 const ring=space(...Array.from({length:5000},(_,i)=>task('t'+i,'1',{dependencies:['t'+(i+1)%5000]})));assert.ok(flag(ring,'t0').priority<=5001);
 const self=space(task('s','3',{dependencies:['s']}));assert.equal(flag(self,'s').priority,3);
});
// The rule said plainly, one task at a time, against the one walk the app makes.
test('300 made-up trees agree with the rule worked out task by task, and Next, the list and the flag with each other',()=>{
 let seed=7;const rand=n=>(seed=seed*48271%2147483647)%n;
 for(let round=0;round<300;round++){
  const n=2+rand(14),tasks=[];
  for(let i=0;i<n;i++){const extra={};if(i&&rand(2))extra.parent='t'+rand(i);if(rand(5)===0)extra.state='done';else if(rand(6)===0)extra.holdUntil=NOW+DAY;tasks.push(task('t'+i,String(1+rand(9)),extra));}
  const by=new Map(tasks.map(t=>[t.id,t])),above=t=>{const l=[];for(let p=t;p;p=by.get(p.parent))l.push(p);return l;},shut=t=>t.state==='done',mult=t=>above(t).reduce((a,x)=>a*Number(x.priority),1);
  // Needs run from a later task to an earlier one, so there is no loop; one within a branch is skipped, as the app never makes it.
  for(let i=1;i<n;i++)for(let k=rand(3);k;k--){const b='t'+rand(i);if(!above(by.get(b)).includes(tasks[i])&&!above(tasks[i]).includes(by.get(b)))tasks[i].dependencies=[...new Set([...tasks[i].dependencies,b])];}
  const reach=(a,b)=>above(a).slice(0,(above(a).findIndex(shut)+1||above(a).length+1)-(above(a).some(shut)?1:0)).includes(b),busy=new Set();let loop=false;
  const total=t=>{if(busy.has(t)){loop=true;return 0;}busy.add(t);let most=0;for(const b of above(t)){if(shut(b))break;for(const d of tasks)if(!shut(d)&&d.dependencies.includes(b.id))for(const x of tasks)if(!shut(x)&&reach(x,d)&&!above(x).some((p,i,l)=>p.holdUntil>NOW&&!l.slice(0,i).some(shut)))most=Math.max(most,total(x));}busy.delete(t);return mult(t)+most;};
  const w=space(...tasks),open=tasks.filter(t=>!shut(t)),expected=open.map(t=>total(t));if(loop)continue;
  assert.deepEqual(open.map(t=>flag(w,t.id).priority),expected,JSON.stringify(tasks.map(t=>[t.id,t.priority,t.parent,t.state,t.holdUntil>0,t.dependencies])));
  const at=new Map(list(w).map((id,i)=>[id,i])),offered=ids(w);assert.deepEqual(offered,[...offered].sort((a,b)=>flag(w,b).priority-flag(w,a).priority||at.get(a)-at.get(b)));
 }
});
test('agents get their tasks by the same Priority, told only where it is not the order of Importance',()=>{
 const w=space(task('mid','5',{tags:['agent:claude']}),task('small','1',{tags:['agent:claude']}),task('launch','60',{dependencies:['small']}),task('mine','90')),all=new Set(w.tasks.map(t=>t.id));
 const order=m.agentOrder(w,all,NOW);assert.deepEqual(order.map(x=>x.task),['small','mid']);assert.deepEqual(m.agentOrder(w,new Set(['mid']),NOW),[]);
 const first=priority_order=>{const x=localExchange(checkProjection({tasks:w.tasks,messages:[],replies:[],root:null,fingerprint:'',at:new Date(NOW).toISOString(),images:[],exchange:{asks:[],completions:[],created:[],spent:{},policy:null,personal:null},...priority_order?{priority_order}:{}}),{account:'a',now:()=>NOW});try{return x.run({action:'next_task',agent:'claude',session:'s'}).task;}finally{x.close();}};
 assert.equal(first(order).id??first(order),'small');assert.equal(first().id??first(),'mid');
});
test('a question on a task that something with a deadline waits for still says first that it is a question',()=>{
 const w=space(task('it','1'),task('launch','9',{dependencies:['it'],hardDeadline:NOW+H,estimate:120}));w.messages=[{id:'q',taskId:'it',author:'agent:claude',model:'invented',createdAt:NOW-H,text:'Which invented hall?',replyTo:null,needsYou:true}];m.declareFeatures(w);
 const c=m.nextCandidates(core,w,[],NOW,0,0,new Set(),0,{...none,seen:{base:-Infinity,tasks:new Map([['it',NOW]])}},null,false,null)[0];assert.equal(c.task.id,'it');assert.match(m.nextReasonText(c,NOW,'en-GB'),/^Claude needs an answer: Which invented hall\? · .*for Invented launch/);
});
test('a stored Blockers rise is read and ignored',()=>{assert.equal('blockersRise' in m.validateStrategy({...m.defaultStrategy(),blockersRise:false}),false);});
test('1,000 tasks and a chain of 20,000 are quick',()=>{
 let seed=3;const rand=n=>(seed=seed*48271%2147483647)%n;
 const made=()=>space(...Array.from({length:1000},(_,i)=>task('t'+i,String(1+rand(50)),{...i&&rand(3)?{parent:'t'+rand(i)}:{},...rand(4)===0?due(rand(30)):{},dependencies:i&&rand(2)?['t'+rand(i)]:[]})));
 const time=[];for(let k=0;k<9;k++){const w=made(),start=performance.now();list(w);next(w);time.push(performance.now()-start);}
 time.sort((a,b)=>a-b);console.log(`# 1,000 tasks: the list and Next in ${time[4].toFixed(0)} ms`);assert.ok(time[4]<400,`${time[4]} ms`);
 const chain=space(...Array.from({length:20000},(_,i)=>task('t'+i,'1',i<19999?{dependencies:['t'+(i+1)]}:{}))),start=performance.now();assert.equal(flag(chain,'t19999').priority,20000);assert.ok(performance.now()-start<3000);
});
