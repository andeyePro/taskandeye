import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import{workspace,newTask}from'../.test-output/model.mjs';import{select,reason}from'../.test-output/core.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,urgent='Its deadline is close enough that it needs attention now.';
function pair(due,estimate=1){const w=workspace('empty'),a=newTask('Deadline task'),b=newTask('Priority task');a.priority=3;a.due=due;a.estimate=estimate;b.priority=1;w.tasks=[a,b];return w;}
test('minute-edge counterexample selects urgent task and now explains its actual deadline instead of Later priority',()=>{
 const w=pair(119999);assert.equal(select(core,w,0,59000).id,w.tasks[0].id);assert.equal(reason(core,w.tasks[0],59000),urgent);w.tasks[0].due=120000;assert.equal(select(core,w,0,59000).id,w.tasks[1].id);assert.match(reason(core,w.tasks[0],59000),/Later importance/);assert.equal(select(core,w,0,60000).id,w.tasks[0].id);assert.equal(reason(core,w.tasks[0],60000),urgent);
});
test('absent deadline is distinct from present epoch zero; backward clocks and saturation follow existing policy',()=>{
 const w=pair(null);assert.match(reason(core,w.tasks[0],0),/Later importance/);w.tasks[0].due=0;assert.equal(reason(core,w.tasks[0],0),urgent);w.tasks[0].due=120000;assert.equal(reason(core,w.tasks[0],60000),urgent);assert.match(reason(core,w.tasks[0],59000),/Later importance/);w.tasks[0].due=253402300799999;w.tasks[0].estimate=0xffffffff;assert.equal(reason(core,w.tasks[0],253402300799999),urgent);assert.equal(select(core,w,0,253402300799999).id,w.tasks[0].id);
});
test('500 deterministic deadline vectors match legacy minute/saturation oracle and actual graph selection',()=>{
 let seed=203;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};for(let i=0;i<500;i++){const now=random(5_000_000),due=random(3)?random(5_000_000):null,estimate=1+random(90),w=pair(due,estimate),expected=due!==null&&Math.floor(due/60000)+1<=Math.min(0xffffffff,Math.floor(now/60000)+1+estimate);assert.equal(reason(core,w.tasks[0],now)===urgent,expected);assert.equal(select(core,w,0,now).id,w.tasks[expected?0:1].id);}
});
test('priority and manual ties remain unchanged while explanation remains truthful for both urgency states',()=>{
 const w=pair(null);w.tasks[0].priority=1;assert.equal(select(core,w,0,59000).id,w.tasks[0].id);assert.match(reason(core,w.tasks[0],59000),/Now importance/);w.tasks[0].due=119999;w.tasks[1].due=119999;w.tasks[1].estimate=1;assert.equal(select(core,w,0,59000).id,w.tasks[0].id);w.tasks.reverse();assert.equal(select(core,w,0,59000).id,w.tasks[0].id);assert.equal(reason(core,w.tasks[0],59000),urgent);
});
test('invalid deadline/clock/estimate and core errors reject instead of using JavaScript urgency fallback',()=>{
 const w=pair(0);for(const mutate of[t=>t.due=-1,t=>t.due=253402300800000,t=>t.estimate=0,t=>t.estimate=0x100000000]){const t=structuredClone(w.tasks[0]);mutate(t);assert.throws(()=>reason(core,t,0),/range/);}assert.throws(()=>reason(core,w.tasks[0],-1),/range/);assert.throws(()=>reason({deadline_urgency:()=>0xffffffff},w.tasks[0],0),/could not/);assert.equal(core.deadline_urgency(2,0,0,1,0,0)>>>0,0xffffffff);
});
