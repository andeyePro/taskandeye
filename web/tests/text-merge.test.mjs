// Notes changed in two tabs at once, line by line (text-merge.ts). Invented text.
import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';
const built=await build({entryPoints:[new URL('../src/text-merge.ts',import.meta.url).pathname],bundle:true,write:false,format:'esm'}),{joinText,joinAll}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const join=(...rows)=>joinText(...rows.map(r=>r.replaceAll('/','\n'))).text.replaceAll('\n','/');
test('what either copy added is there once, and what either took out is gone',()=>{
 assert.equal(join('a/b/c','a/b/c/mine','new/a/b/c'),'new/a/b/c/mine');
 assert.equal(join('a/b/c','a/c','a/b/c/theirs'),'a/c/theirs');
 assert.equal(join('a','a/mine','a/theirs'),'a/mine/theirs');
 assert.equal(join('','mine','theirs'),'mine/theirs');assert.equal(join('a/b','a','a'),'a');
 assert.equal(join('a','a//mine para','a//their para'),'a//mine para//their para');
 assert.equal(joinText('a','a\nmine','a\ntheirs').both,false);
});
test('a line both changed is kept as each left it, and a copy half typed is not repeated',()=>{
 const j=joinText('Buy milk','Buy oat milk','Buy two milks');assert.equal(j.text,'Buy oat milk\nBuy two milks');assert.equal(j.both,true);
 assert.equal(join('a','a/typing on','a/typing'),'a/typing on');
});
test('with no copy both began from, every line either holds is there, those alike once',()=>assert.equal(joinAll('a\nb\nmine','a\nb\ntheirs').text,'a\nb\nmine\ntheirs'));
test('a caret stays at its place in the line it was in',()=>{
 const j=joinText('a\nb','a\nb typed','new\na\nb');assert.equal(j.text,'new\na\nb typed');assert.equal(j.at('a\nb ty'.length),'new\na\nb ty'.length);assert.equal(j.at(0),4);
});
test('three copies joined in turn do not grow, and keep every line, at random',()=>{
 let x=7;const random=n=>{x=x*48271%2147483647;return x%n;};
 for(let run=0;run<200;run++){
  let store='start';const made=[],copies=[0,1,2].map(()=>({base:store,text:store}));
  for(let i=0;i<40;i++){const c=copies[random(3)];
   if(random(2)){const rows=c.text.split('\n'),word=`w${i}z`;made.push(word);if(random(3))rows.splice(random(rows.length+1),0,word);else{const k=random(rows.length);rows[k]+=' '+word;}c.text=rows.join('\n');}
   else{store=joinText(c.base,c.text,store).text;c.base=c.text=store;}}
  for(const c of copies)store=joinText(c.base,c.text,store).text;
  const words=store.split(/\s+/);assert.deepEqual(made.filter(w=>!words.includes(w)),[]);assert.ok(store.length<3000,store.length);
 }
});
