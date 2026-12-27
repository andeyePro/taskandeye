import{test}from'node:test';
import assert from'node:assert/strict';
import{build}from'esbuild';
const out=await build({entryPoints:[new URL('../src/app/drop-place.ts',import.meta.url).pathname],bundle:true,write:false,format:'esm'});
const{dropPlace}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
// a, its step a1, whose step is a11; b.
const rows=[['a',0],['a1',1],['a11',2],['b',0]].map(([id,depth])=>({id,depth}));
test('a row let go in a gap lands at the level its finger is at, or the nearest the gap can take',()=>{
 assert.deepEqual(dropPlace(rows,0,3),{to:{kind:'before',sibling:'a'},depth:0},'above the first row there is one level');
 assert.deepEqual(dropPlace(rows,1,0),{to:{kind:'before',sibling:'a1'},depth:1},'between a task and its first step, only its step');
 assert.deepEqual(dropPlace(rows,2,2),{to:{kind:'before',sibling:'a11'},depth:2});
 assert.deepEqual(dropPlace(rows,3,-4),{to:{kind:'before',sibling:'b'},depth:0});
 assert.deepEqual(dropPlace(rows,3,1),{to:{kind:'after',sibling:'a1'},depth:1});
 assert.deepEqual(dropPlace(rows,3,2),{to:{kind:'after',sibling:'a11'},depth:2});
 assert.deepEqual(dropPlace(rows,3,9),{to:{kind:'parent',parent:'a11'},depth:3},'and one further in');
 assert.deepEqual(dropPlace(rows,4,1),{to:{kind:'parent',parent:'b'},depth:1});assert.deepEqual(dropPlace(rows,4,0),{to:{kind:'after',sibling:'b'},depth:0});
 assert.equal(dropPlace([],0,0),null);
});
