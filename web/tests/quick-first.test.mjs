import{test,beforeEach}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/quick-first.ts';export{nextCandidates}from'./src/priority-navigation.ts';export{setNextMode}from'./src/next-mode.ts';export{defaultStrategy,updateStrategy,validateStrategy}from'./src/strategy.ts';export{newTask,workspace,declareFeatures,validate}from'./src/model.ts';export{applyCompletion,completionPreview}from'./src/completion.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,NOW=new Date(2026,10,18,10).getTime(),MIN=60000,H=3600000;
const task=(id,estimate,extra={})=>({...m.newTask('Invented '+id),id,priority:'1',estimate,...extra});
const space=tasks=>{const w=m.workspace('empty');w.tasks=tasks;w.priorityPolicy='decimal-v1';m.declareFeatures(w);return m.validate(w);};
const complete=(w,id,at,mode='task')=>m.applyCompletion(core,w,m.completionPreview(w,id),mode,at);
const offered=(w,at)=>m.nextCandidates(core,w,[],at,0,m.quickNow(at),new Set(),0,undefined,null,false,null);
const settle=(w,at)=>m.settleRun(w,offered(w,at),at),end=(w,at)=>settle(w,at)?.end??null,left=(w,at)=>m.quickLeft(w,at);
const five=()=>space([task('big',60,{priority:'9'}),task('a',1),task('b',2),task('c',3),task('d',3),task('e',4)]);
beforeEach(()=>{store.clear();m.updateStrategy(m.defaultStrategy());store.clear();});

test('three tasks of up to 3 minutes to begin with, a task of exactly 3 among them; a length already chosen is kept',()=>{
 assert.deepEqual(m.runChoice(),{kind:'tasks',n:3});assert.equal(m.quickLength(),3);assert.equal(m.quickFirstOn(NOW),false);assert.equal(m.quickNow(NOW),0);
 // With Now, Next and Later the core's own order does the same.
 for(const decimal of [true,false]){const w=five();if(!decimal){delete w.priorityPolicy;for(const t of w.tasks)t.priority=2;}m.setQuickFirst(true,NOW);assert.deepEqual(offered(w,NOW).filter(c=>c.reason==='quick').map(c=>c.task.id),['a','b','c','d'],String(decimal));}
 for(const n of [5,10,15])assert.equal(m.quickLength({...m.defaultStrategy(),quickWinMinutes:n}),n);
 for(const n of m.QUICK_LENGTHS){const s=m.validateStrategy(JSON.parse(JSON.stringify(m.withQuickLength(m.defaultStrategy(),n))));assert.equal(m.quickLength(s),n);const{quickWinUpTo,...older}=s;assert.ok([2,5,10,15].includes(older.quickWinMinutes),'an earlier version reads it');}
 assert.equal(m.quickLength(m.validateStrategy({...m.defaultStrategy(),quickWinMinutes:5,quickWinUpTo:7})),5,'an unknown length is passed over');
});
test('it ends once that many quick wins are done, and says so once',()=>{
 let w=five();m.setQuickFirst(true,NOW);assert.equal(end(w,NOW),null);assert.deepEqual(left(w,NOW),{left:3,of:3});
 w=complete(w,'a',NOW+MIN);w=complete(w,'b',NOW+2*MIN);assert.equal(end(w,NOW+2*MIN),null);assert.deepEqual(left(w,NOW+2*MIN),{left:1,of:3});
 w=complete(w,'c',NOW+3*MIN);assert.deepEqual(end(w,NOW+3*MIN),{why:'done',done:3});assert.equal(m.quickFirstOn(NOW+3*MIN),false);assert.equal(settle(w,NOW+3*MIN),null);
 m.setQuickFirst(true,NOW+4*MIN);assert.deepEqual(left(w,NOW+4*MIN),{left:3,of:3},'the next run counts from its own start');
});
test('an undone one, a longer one, one abandoned, and one for somebody else do not count',()=>{
 let w=five();w=complete(w,'a',NOW-MIN);m.setQuickFirst(true,NOW);assert.equal(left(w,NOW).left,3,'done before it was on');
 w=complete(w,'b',NOW+MIN);assert.equal(left(w,NOW+MIN).left,2);w=complete(w,'b',NOW+2*MIN,'reopen');assert.equal(left(w,NOW+2*MIN).left,3,'undone');
 w=complete(w,'big',NOW+3*MIN);w=complete(w,'e',NOW+3*MIN);w=complete(w,'c',NOW+3*MIN,'abandon');assert.equal(left(w,NOW+3*MIN).left,3);
 w=complete(w,'b',NOW+4*MIN);assert.equal(left(w,NOW+4*MIN).left,2,'done again, once');
 w=complete(w,'d',NOW+5*MIN);w.tasks.find(t=>t.id==='d').assignedActorId='invented-other';assert.equal(left(w,NOW+5*MIN).left,2);
});
test('completing a task with its steps is one quick win',()=>{
 let w=space([task('parent',2),task('one',1,{parent:'parent'}),task('two',1,{parent:'parent'}),task('more',1)]);m.setQuickFirst(true,NOW);
 w=complete(w,'parent',NOW+MIN,'subtree');assert.deepEqual(left(w,NOW+MIN),{left:2,of:3});
});
test('it ends when none are left or none were ready; one set aside is not left',()=>{
 let w=space([task('big',60),task('a',1),task('b',2)]);m.setQuickFirst(true,NOW);
 w.tasks[1].holdUntil=NOW+H;assert.equal(end(w,NOW),null);w=complete(w,'b',NOW+MIN);assert.deepEqual(end(w,NOW+MIN),{why:'none',done:1});assert.equal(m.quickFirstOn(NOW+MIN),false);
 m.setQuickFirst(true,NOW+2*MIN);assert.deepEqual(end(w,NOW+2*MIN),{why:'none',done:0});
 // A quick win out of time leads the list whatever is on, and is one all the same.
 w=space([task('big',60),task('late',2,{hardDeadline:NOW-H})]);m.setQuickFirst(true,NOW);assert.equal(end(w,NOW),null);
 m.setNextMode({kind:'unblock'});try{assert.equal(end(five(),NOW),null,'Unblock agents offers none, however many there are');}finally{m.setNextMode({kind:'all'});}
});
test('a number left on ends after an hour in which none was done',()=>{
 let w=five();m.setQuickFirst(true,NOW);w=complete(w,'a',NOW+30*MIN);assert.deepEqual(settle(w,NOW+H),{end:null,idleAt:NOW+30*MIN+H});
 assert.deepEqual(end(w,NOW+30*MIN+H),{why:'idle',done:1});assert.equal(m.quickFirstOn(NOW+31*MIN+H),false);
});
test('by time it goes off then, however many are done or left',()=>{
 for(const n of [15,30,60]){m.chooseRun({kind:'minutes',n},NOW);m.setQuickFirst(true,NOW);assert.equal(m.quickFirstUntil(NOW),NOW+n*MIN);assert.equal(settle(space([task('big',60)]),NOW),null);assert.equal(m.quickNow(NOW+n*MIN-1),4);assert.equal(m.quickNow(NOW+n*MIN),0);}
});
test('changed while it is on: another number or length keeps what is done; a time begins from now',()=>{
 let w=five();m.setQuickFirst(true,NOW);w=complete(w,'a',NOW+MIN);w=complete(w,'e',NOW+MIN);
 m.chooseRun({kind:'tasks',n:5},NOW+2*MIN);assert.deepEqual(left(w,NOW+2*MIN),{left:4,of:5});
 m.updateStrategy(m.withQuickLength(m.defaultStrategy(),5));assert.equal(end(w,NOW+3*MIN),null);assert.deepEqual(left(w,NOW+3*MIN),{left:4,of:5},'the 4 minutes done before do not count now');
 w=complete(w,'a',NOW+4*MIN,'reopen');assert.equal(left(w,NOW+4*MIN).left,5,'still undone after');
 m.chooseRun({kind:'minutes',n:15},NOW+5*MIN);assert.equal(m.quickFirstUntil(NOW+5*MIN),NOW+20*MIN);
 m.chooseRun({kind:'tasks',n:1},NOW+6*MIN);assert.deepEqual(left(w,NOW+6*MIN),{left:1,of:1});m.setQuickFirst(false);m.chooseRun({kind:'tasks',n:2});assert.equal(m.quickFirstOn(),false,'a choice does not switch it on');
});
test('a reload and another tab find the same run; one kept by the version before goes on; nonsense and a clock put back are off',async()=>{
 let w=five();m.setQuickFirst(true,NOW);w=complete(w,'a',NOW+MIN);
 const tab=await loadApp("export * from './src/quick-first.ts';/* another tab */");assert.deepEqual(tab.quickLeft(w,NOW+MIN),{left:2,of:3});assert.deepEqual(tab.runChoice(),{kind:'tasks',n:3});
 assert.equal(m.quickFirstOn(NOW-MIN),false);
 store.set(m.QUICK_FIRST_KEY,String(NOW+20*MIN));assert.equal(m.quickFirstUntil(NOW),NOW+20*MIN);assert.equal(m.quickFirstUntil(NOW-H),0);
 for(const bad of ['','{','null','{}','[]','"x"','{"since":1}']){store.set(m.QUICK_FIRST_KEY,bad);assert.equal(m.quickFirstOn(NOW),false,bad);assert.equal(left(w,NOW),null);}
 for(const bad of ['','7 tasks','3 hours','3']){store.set(m.QUICK_RUN_KEY,bad);assert.deepEqual(m.runChoice(),{kind:'tasks',n:3},bad);}
});
