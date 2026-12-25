// Tabs of one browser run agent rounds and syncs one at a time (app/one-tab.ts). A lock another tab holds past 20 s (a
// frozen tab) is not waited for, and the work is skipped rather than run without the lock. Invented names only.
import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';

const bundle=await build({entryPoints:[fileURLToPath(new URL('../src/app/one-tab.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'node',logLevel:'error'});
const dir=await mkdtemp(join(tmpdir(),'taskandeye-one-tab-'));
const file=join(dir,'one-tab.mjs');await writeFile(file,bundle.outputFiles[0].text);
let m;try{m=await import(pathToFileURL(file).href);}finally{await rm(dir,{recursive:true,force:true});}

// Web Locks with one lock name held by another tab until released; a request aborted before its grant rejects, as browsers do.
function locks(){
 const held=new Set();
 return{held,request(name,{signal},grant){
  return new Promise((resolve,reject)=>{
   const go=()=>{if(held.has(name))return setTimeout(go,10);held.add(name);Promise.resolve().then(grant).then(resolve,reject).finally(()=>held.delete(name));};
   signal.addEventListener('abort',()=>reject(new DOMException('The request was aborted.','AbortError')));go();
  });
 }};
}
const withLocks=l=>Object.defineProperty(globalThis,'navigator',{value:{locks:l},configurable:true});

test('a lock held past 20 s skips the work, resolving the skipped value, and never runs it without the lock',async()=>{
 const l=locks();withLocks(l);l.held.add('invented-round');
 mock.timers.enable({apis:['setTimeout']});
 try{
  let ran=false;const result=m.oneTabAtATime('invented-round',async()=>{ran=true;return true;},false);
  mock.timers.tick(20000);
  assert.equal(await result,false);assert.equal(ran,false);
 }finally{mock.timers.reset();}
});
test('a lock granted in time runs the work once, and its own failure is not mistaken for a skip',async()=>{
 const l=locks();withLocks(l);
 assert.equal(await m.oneTabAtATime('invented-round',async()=>'done','skipped'),'done');
 await assert.rejects(m.oneTabAtATime('invented-round',async()=>{throw Error('Invented failure');},'skipped'),/Invented failure/);
});
