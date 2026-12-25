import{test}from'node:test';import assert from'node:assert/strict';import{PAGE_SIZE,pageSlice,TaskPage}from'../.test-output/paging.mjs';
const rows=Array.from({length:10001},(_,i)=>({id:'task-'+i,value:i}));
test('pages cover every stored item exactly once without mutating order or references',()=>{
 const found=[];for(let i=0;i<Math.ceil(rows.length/PAGE_SIZE);i++){const p=pageSlice(rows,i);assert.ok(p.items.length<=PAGE_SIZE);assert.equal(p.end-p.start,p.items.length);found.push(...p.items)}assert.deepEqual(found,rows);assert.equal(found[10000],rows[10000]);
});
test('empty, invalid and out-of-range page requests stay within valid boundaries',()=>{
 assert.deepEqual(pageSlice([],999),{items:[],page:0,pages:1,start:0,end:0,total:0});for(const i of[-1,NaN,Infinity,.5])assert.equal(pageSlice(rows,i).page,0);assert.equal(pageSlice(rows,99999).items[0],rows[10000]);assert.throws(()=>pageSlice(rows,0,0));assert.throws(()=>pageSlice(rows,0,Infinity));
});
test('selected anchors are revealed on scope/selection/placement changes but paging elsewhere persists',()=>{
 const p=new TaskPage();assert.equal(p.show(rows,'workspace-a','task-9999').page,99);p.page=1;assert.equal(p.show(rows,'workspace-a','task-9999').page,1);assert.equal(p.show(rows,'workspace-a','task-10000').page,100);assert.equal(p.show(rows,'workspace-b','task-1').page,0);p.page=99;assert.equal(p.show([...rows.slice(9000),...rows.slice(0,9000)],'workspace-b','task-1').page,10);
});
test('explicit reveal, filtered missing anchors and shrinking results do not create stored-data limits',()=>{
 const p=new TaskPage();p.show(rows,'filter-a',null);p.reveal(rows,'task-9999');assert.equal(p.show(rows,'filter-a',null).page,99);p.reveal(rows,'missing');assert.equal(p.show(rows,'filter-a',null).page,99);assert.equal(p.show(rows.slice(0,4),'filter-a',null).page,0);assert.equal(p.show(rows,'filter-b','missing').page,0);assert.equal(rows.length,10001);
});
