import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export * from './src/review-days.ts';export{newTask,workspace,declareFeatures}from'./src/model.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,NOW=new Date(2026,10,18,10).getTime(),DAY=86400000;
const task=(id,priority='1',extra={})=>({...m.newTask('Invented '+id),id,priority,...extra}),talk={replies:[],marks:[]};
const space=(...tasks)=>{const w=m.workspace('empty');w.tasks=tasks;w.priorityPolicy='decimal-v1';m.declareFeatures(w);return w;};
const next=(w,now=NOW)=>m.nextCandidates(core,w,[],now,0,2,new Set(),0,talk,null,false,null),ids=(w,now)=>next(w,now).map(c=>c.task.id);
test('from the morning of its day the task says so, in the place its Priority gives it; before it, nothing',()=>{
 const w=space(task('big','9'),task('look','1',{nextReviewAt:NOW+5*3600000}));
 assert.deepEqual(ids(w,NOW-DAY),['big','look']);assert.deepEqual(ids(w),['big','look']);assert.equal(next(w,NOW-DAY)[1].review,undefined);
 assert.equal(m.nextReasonText(next(w)[1],NOW,'en-GB'),'You asked to review this today');
 assert.equal(m.nextReasonText(next(w,NOW+2*DAY)[1],NOW+2*DAY,'en-GB'),'You asked to review this on 18 Nov');
});
test('a task set aside, finished or blocked is not brought back by its date',()=>{
 for(const extra of [{holdUntil:NOW+DAY},{state:'done'},{state:'blocked'}])assert.ok(!ids(space(task('big'),task('look','1',{nextReviewAt:NOW,...extra}))).includes('look'));
});
test('once Next has moved on from it, nothing is said until it has a new date',()=>{
 const w=space(task('big','9'),task('look','1',{nextReviewAt:NOW}));m.passReview(w.tasks[0],NOW);assert.equal(store.size,0,'a task with no review leaves nothing behind');
 m.passReview(w.tasks[1],NOW);assert.equal(next(w)[1].review,undefined);
 w.tasks[1].nextReviewAt=NOW+DAY;assert.equal(next(w,NOW+DAY)[1].review,NOW+DAY);
});
