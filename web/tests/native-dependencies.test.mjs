import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{evaluateDependencyGraph}from'../.test-output/native-dependencies.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const evaluate=input=>evaluateDependencyGraph(core,input);
const fixture=JSON.parse(await readFile(new URL('fixtures/native-dependency-vectors.json',import.meta.url),'utf8'));
for(const v of fixture.vectors)test('shared typed event graph matches native Python oracle '+v.name,()=>{
 const before=structuredClone(v.input);assert.deepEqual(evaluate(v.input),v.report);assert.deepEqual(v.input,before);
 const reverse=structuredClone(v.input);reverse.nodes.reverse();reverse.links=Object.fromEntries(Object.entries(reverse.links).reverse());assert.deepEqual(evaluate(reverse),v.report);
});
test('typed event adapter refuses malformed representation without changing input',()=>{
 const v=fixture.vectors[0].input,id=Object.keys(v.links)[0];
 for(const mutate of[x=>x.nodes.push(x.nodes[0]),x=>x.nodes[0].parent=x.nodes[0].id,x=>{x.nodes[0].parent=x.nodes[1].id;x.nodes[1].parent=x.nodes[0].id},x=>x.nodes[0].parent='00000000-0000-0000-0000-000000000000',x=>x.nodes[0].completable=1,x=>x.nodes[0].status='blocked',x=>x.nodes[0].completedAt='2026-02-31T00:00:00.000Z',x=>x.nodes[0].ownStart='0000-01-01T00:00:00.000Z',x=>x.now='2026-01-01T00:00:00Z',x=>x.links[id].from=1,x=>delete x.links[id].created_at,x=>x.links[id].type='unknown',x=>x.links[id].lag=3155760001,x=>x.links[id].lag=-3155760001,x=>x.links[id].lag=.5,x=>x.links[id].lag=NaN,x=>x.links[id].blocking='true']){const bad=structuredClone(v);mutate(bad);const before=structuredClone(bad);assert.throws(()=>evaluate(bad),/Typed dependency input/);assert.deepEqual(bad,before);}
});
test('empty graph and distinct missing endpoints retain precise inert classifications',()=>{assert.deepEqual(evaluate({now:fixture.vectors[0].input.now,nodes:[],links:{}}),{nodes:{},edges:{}});const v=structuredClone(fixture.vectors.find(v=>v.name==='all-inert-and-reference').input);v.nodes=[];const out=evaluate(v);for(const e of Object.values(out.edges)){assert.equal(e.effective_blocking,false);assert.equal(e.satisfied,null);assert.ok(e.flags.includes('dangling_predecessor'));assert.ok(e.flags.includes('dangling_successor'));}});
