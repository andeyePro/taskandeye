// Fields whose whole text is saved as typed keep text another tab or device stored meanwhile beside the typed text
// (app/typed-over.ts). Two focused tabs typing in turn must not copy each other's text again on every save. Invented text.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';

const bundle=await build({entryPoints:[fileURLToPath(new URL('../src/app/typed-over.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'node',logLevel:'error',plugins:[{name:'typed-over-dom',setup(b){b.onResolve({filter:/^\.\/dom$/},()=>({path:'dom',namespace:'typed-over-mock'}));b.onLoad({filter:/.*/,namespace:'typed-over-mock'},()=>({contents:'export const message=()=>{};',loader:'js'}));}}]});
const dir=await mkdtemp(join(tmpdir(),'taskandeye-typed-over-'));
const file=join(dir,'typed-over.mjs');await writeFile(file,bundle.outputFiles[0].text);
let m;try{m=await import(pathToFileURL(file).href);}finally{await rm(dir,{recursive:true,force:true});}

// One tab's field: what it holds now, saved through overStored and settled as conversation.ts does.
function tab(stored){const field={isConnected:false};m.drawn(field,stored);return{field,value:stored};}
// Typing goes on at the end of the tab's own first paragraph, ahead of the other tab's text kept after it.
const typeOn=(value,more)=>{const i=value.indexOf('\n\n');return i<0?value+more:value.slice(0,i)+more+value.slice(i);};
function save(t,store,typed){t.value=typed;const text=m.overStored(t.field,typed,store.text);store.text=text;m.settled(t.field,typed,text);t.value=text;}
test('two focused tabs typing in turn keep both texts, and never the same paragraph twice',()=>{
 const store={text:'Invented start'},a=tab(store.text),b=tab(store.text);
 save(a,store,'Invented start, from A');
 save(b,store,'Invented start, from B');
 assert.equal(store.text,'Invented start, from B\n\nInvented start, from A','B keeps A’s text');
 for(let i=1;i<=5;i++){save(a,store,typeOn(a.value,' a'+i));save(b,store,typeOn(b.value,' b'+i));}
 for(const part of ['from A','from B',' a5',' b5'])assert.ok(store.text.includes(part),part);
 const parts=store.text.split('\n\n');assert.equal(new Set(parts).size,parts.length,'no paragraph copied again: '+JSON.stringify(store.text));
});
test('typing on while a save joins another tab’s text in keeps that text, and a send leaves only it as the draft',()=>{
 const field={isConnected:false};m.drawn(field,'Invented');
 const first=m.overStored(field,'Invented mine','Invented theirs');assert.equal(first,'Invented mine\n\nInvented theirs');
 assert.equal(m.overStored(field,'Invented mine, more',first),'Invented mine, more\n\nInvented theirs');
 assert.equal(m.unseen(field,'Invented mine, more',first),'Invented theirs');
});
test('text another tab stored is kept beside the typed text once, and not when it is already there',()=>{
 const field={isConnected:false};m.drawn(field,'Invented old');
 assert.equal(m.overStored(field,'Invented mine','Invented theirs'),'Invented mine\n\nInvented theirs');
 assert.equal(m.overStored(field,'Invented mine\n\nInvented theirs','Invented theirs'),'Invented mine\n\nInvented theirs');
 assert.equal(m.overStored(field,'Invented mine','Invented theirs\n\nInvented mine'),'Invented mine\n\nInvented theirs','only what the typed text lacks');
});
test('a send whose own draft save shows the field another tab’s text first still leaves that text as the draft',()=>{
 const field={isConnected:false};m.drawn(field,'');const before=m.lastShown(field),typed='Invented mine';
 const saved=m.overStored(field,typed,'Invented theirs');m.settled(field,typed,saved);
 assert.equal(m.unseen(field,typed,saved,before),'Invented theirs');
 assert.equal(m.overStored(field,typed,saved,before),saved,'an edit submitted then keeps both, to check first');
});
