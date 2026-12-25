import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export*from'./src/blocked.ts';export*from'./src/why-next.ts';export*from'./src/strategy.ts';export{orderedBy}from'./src/priority-orders.ts';export*from'./src/model.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const NOW=new Date(2026,10,18,10).getTime(),MIN=60000,DAY=86400000,STUDIO='00000000-0000-4000-8000-0000000000b1';m.updateStrategy({...m.defaultStrategy(),deadlineMargin:0,blockersRise:false});
const task=(id,priority='1',extra={})=>({...m.newTask('Invented '+id),id,priority,...extra});
const space=(...tasks)=>{const w=m.workspace('empty');w.tasks=tasks;w.priorityPolicy='decimal-v1';w.places=[{id:STUDIO,name:'Invented studio',at:1}];m.declareFeatures(w);return w;};
// What Next did from this device, as task-panel.ts asks it, and why for the task it chose or the one given.
function next(w,{available=0,quick=0,talk={replies:[],marks:[]},here=['windows'],id,within=()=>true,passed=[],raised=false}={}){
 const candidates=m.nextCandidates(core,w,[],NOW,available,quick,new Set(),0,talk,here,null),waits=m.nextWaits(core,w,[],NOW,available,new Set(),0,talk,here,null),{holds,free}=m.delegatedTasks(w,talk,NOW);
 const blocked=m.blockedTasks(w,m.nextWaits(core,w,[],NOW,0,new Set(),0,talk,here,null),{holds,free,here,place:null},NOW),offered=candidates.filter(c=>within(c.task.id)),chosen=id??offered[0]?.task.id;
 return{candidates,chosen,above:m.aboveNext(w,chosen,{candidates,offered,waits,blocked,priority:m.priorities(w,NOW,new Set(),0),inFocus:m.inFocus,focused:m.focusLimited(),mode:false,passed:new Set(passed),raised})};
}
test('an agent’s own work above it is said to be the agent’s, and is not called blocked',()=>{
 const r=next(space(task('here','5'),task('own','40',{tags:['agent:claude'],originSource:'agent:claude'})));assert.deepEqual([r.chosen,told(r.above)],['here',[['own','theirs']]]);
});
const told=list=>list.map(a=>[a.task.id,a.why.kind==='blocked'?a.why.by[0].kind:a.why.kind==='after'?'after '+a.why.why:a.why.kind]);

test('each higher task is named with what keeps it from being done, highest first, and lower or finished ones are not',()=>{
 const w=space(task('here','5'),task('lower','2'),task('done','99',{state:'done'}),task('aside','60',{holdUntil:NOW+9*DAY}),task('mac','50',{tags:['on:mac']}),task('agent','40',{assignedActorId:'someone'}),task('marked','30',{state:'blocked'}),task('after','15',{dependencies:['agent']}),task('place','10',{tags:['at:place:'+STUDIO]}));
 // What waits for the agent’s task adds its own 15 to it (blockers.ts rises).
 const r=next(w);assert.equal(r.chosen,'here');
 assert.deepEqual(told(r.above),[['aside','held'],['agent','agent'],['mac','device'],['marked','marked'],['after','needs'],['place','place']]);assert.equal(m.notNow(r.above).length,6);
});
test('nothing is said when Next chose the highest, nor of the tasks this one is a step of',()=>{
 assert.deepEqual(next(space(task('top','5'),task('low','2'))).above,[]);
 const r=next(space(task('trip','9'),task('pack','0.5',{parent:'trip'}),task('low','2')));assert.equal(r.chosen,'pack');assert.deepEqual(r.above,[]);
});
test('a parent whose steps are held, one too long for the time he has, and one held for energy each say so',()=>{
 const w=space(task('here','5',{estimate:10}),task('long','50',{estimate:120}),task('move','40'),task('box','0.5',{parent:'move',holdUntil:NOW+DAY,estimate:5}),task('tiring','30',{estimate:5}));
 assert.deepEqual(told(next(w,{available:15,within:id=>id!=='tiring'}).above),[['long','time'],['move','steps'],['tiring','energy'],['box','held']]);
});
test('outside the focus says that; one he has gone past, and quick wins put first, are higher but later, not beyond him',()=>{
 const w=space(task('here','5',{estimate:1}),task('big','50',{estimate:60}),task('past','40',{estimate:60}));
 m.setFocusIds(new Set(['here']));try{assert.deepEqual(told(next(w).above),[['big','focus'],['past','focus']]);}finally{m.setFocusIds(null);}
 const quick=next(w,{quick:2,passed:['past']});assert.equal(quick.chosen,'here');assert.deepEqual(told(quick.above),[['big','after quick'],['past','after passed']]);assert.deepEqual(m.notNow(quick.above),[]);
 assert.deepEqual(told(next(w,{id:'here',raised:true}).above),[['big','after raised'],['past','after raised']]);
});
test('exactly what Next did, over 400 mixed tasks: every open one higher by the Priority order is there once, and each reason is Next’s own',()=>{
 let seed=7;const rand=n=>(seed=(seed*1103515245+12345)%2147483648)%n,tasks=[];
 for(let i=0;i<400;i++){
  const t=task('t'+i,String(1+rand(90)),{parent:i>20&&rand(3)===0?'t'+rand(20):null,state:['open','open','open','open','blocked','done','dropped'][rand(7)],estimate:5*(1+rand(20))});
  if(!rand(5))t.holdUntil=NOW+rand(9)*DAY;if(!rand(6))t.tags=['on:mac'];else if(!rand(6))t.tags=['at:place:'+STUDIO];else if(!rand(6))t.tags=['agent:claude'];if(i&&!rand(6))t.dependencies=['t'+rand(i)];if(!rand(5))t.due=NOW+(rand(20)-3)*DAY;tasks.push(t);
 }
 const w=m.validate(space(...tasks));
 for(const available of[0,30]){
  const first=next(w,{available}),free=new Set(first.candidates.map(c=>c.task.id)),order=m.orderedBy(w,'priority',t=>t.state==='open'||t.state==='blocked',NOW).ids;
  for(const id of[first.chosen,first.candidates.at(-1).task.id,first.candidates[Math.floor(first.candidates.length/2)].task.id]){
   const{above}=next(w,{available,id}),mine=m.priorities(w,NOW,new Set(),0)(w.tasks.findIndex(t=>t.id===id)),over=new Set();for(let p=w.tasks.find(t=>t.id===id).parent;p!==null;p=w.tasks.find(t=>t.id===p).parent)over.add(p);
   assert.deepEqual(above.map(a=>a.task.id).sort(),order.filter(x=>!over.has(x)&&m.priorities(w,NOW,new Set(),0)(w.tasks.findIndex(t=>t.id===x))>mine).sort());
   assert.ok(above.length>3);
   for(const a of above){assert.equal(a.why.kind==='after',free.has(a.task.id),a.task.id);assert.ok(!['focus','mode','energy'].includes(a.why.kind),`${a.task.id}: ${JSON.stringify(a.why)}`);if(a.why.kind==='time')assert.equal(available,30);}
  }
 }
});
test('a question is compared by what it holds up: nothing below that is above it, and one he has gone past is there without its small number',()=>{
 const talk={replies:[],marks:[],seen:{base:-Infinity,tasks:new Map()}},w=space(task('goal','50'),task('it','0.5',{state:'blocked',parent:'goal'}),task('here','9'),task('far','80',{holdUntil:NOW+DAY}));
 w.messages=[{id:'q',taskId:'it',author:'agent:claude',model:'invented',createdAt:NOW-MIN,text:'Invented question?',replyTo:null,needsYou:true}];m.declareFeatures(w);
 const r=next(w,{talk});assert.equal(r.chosen,'it');assert.deepEqual(told(r.above),[['far','held']],'the goal it is a step of is level with it, not above');
 const past=next(w,{talk,id:'here',passed:['it']}).above;assert.deepEqual(told(past),[['far','held'],['goal','steps'],['it','after passed']]);assert.deepEqual(past.map(a=>!!a.lifted),[false,false,true]);
});
test('1,000 tasks take a moment',()=>{
 const w=space(...Array.from({length:1000},(_,i)=>task('t'+i,String(1000-i),i<900?{holdUntil:NOW+DAY}:{})));next(w);const began=performance.now();for(let i=0;i<5;i++)next(w);const ms=(performance.now()-began)/5;console.log(`# all of Next and why, 1,000 tasks: ${ms.toFixed(1)} ms`);
 const candidates=m.nextCandidates(core,w,[],NOW,0,0,new Set(),0,{replies:[],marks:[]},['windows'],null),waits=m.nextWaits(core,w,[],NOW,0,new Set(),0,{replies:[],marks:[]},['windows'],null),blocked=m.blockedTasks(w,waits,{holds:new Map(),here:['windows'],place:null},NOW),c={candidates,offered:candidates,waits,blocked,priority:m.priorities(w,NOW,new Set(),0),inFocus:()=>true,focused:false,mode:false,passed:new Set(),raised:false};
 const start=performance.now();assert.equal(m.aboveNext(w,'t900',c).length,900);const own=performance.now()-start;console.log(`# the list alone: ${own.toFixed(1)} ms`);assert.ok(own<50,`${own} ms`);
});
