import{test}from'node:test';
import assert from'node:assert/strict';
import{build}from'esbuild';
const out=await build({entryPoints:[new URL('../src/app/list-stays.ts',import.meta.url).pathname],bundle:true,write:false,format:'esm'});
const{listStays}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
test('a phone stays on the list for the row being named, unless the person asked for something else',()=>{
 assert.equal(listStays(null,'a'),false,'nothing being named: a task opened shows');assert.equal(listStays(null,null),false);
 const fresh={saved:null,asked:false};
 assert.equal(listStays(fresh,null),true,'the address cleared late, as by Start empty');assert.equal(listStays(fresh,'a'),true,'the last task named, or any other, opened late with nothing pressed');
 assert.equal(listStays({saved:null,asked:true},'b'),false,'› in the middle of a name');assert.equal(listStays({saved:'a',asked:true},'b'),false,'› after the first Return');
 assert.equal(listStays({saved:'a',asked:true},'a'),true,'the one just named is named in the list');assert.equal(listStays({saved:'a',asked:false},'a'),true);
});
