// Storage that hangs or loses its connection (WebKit after the page slept) is tried again on a fresh connection without the
// person doing anything; a save that landed meanwhile is adopted, not made twice. Fake IndexedDB; invented tasks.
import{test}from'node:test';import assert from'node:assert/strict';import{build}from'esbuild';import{readFile}from'node:fs/promises';
const result=await build({stdin:{contents:`export * from './src/app/state';export {workspace} from './src/model';export {SaveConflict,read,write,StorageStalled,storageTiming,resumeStorage,onStorageWaiting} from './src/storage';export {local as held} from './src/app/state';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))},bundle:true,write:false,format:'esm',platform:'node',logLevel:'silent',
 plugins:[{name:'no-core',setup(b){b.onResolve({filter:/\/core$/},()=>({path:'core',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const loadCore=async()=>({});',loader:'js'}));}}]});
const api=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
Object.assign(api.storageTiming,{attempt:40,total:1500,backoff:5,backoffMax:20,retryEvery:30});
const data=new Map(),plan={opens:[],txs:[]},seen={opens:0,txs:0,closed:0,puts:0};
// plan.opens / plan.txs: what each try does, in order, then 'ok': 'hang', 'lost', 'late' (opens after the try was given up on), 'landed-hang' (a transaction that commits but never says so).
globalThis.indexedDB={open(){const r={},how=plan.opens.shift()??'ok';seen.opens++;
 const db={close(){seen.closed++;},transaction(){const mode=plan.txs.shift()??'ok';seen.txs++;
  if(mode==='lost')throw new DOMException('The database connection is closing.','InvalidStateError');
  const tx={pending:0,done:false,error:null},settle=()=>{if(--tx.pending===0&&mode!=='landed-hang'&&mode!=='hang')setTimeout(()=>{if(!tx.done){tx.done=true;tx.oncomplete?.();}});};
  tx.abort=()=>{if(!tx.done){tx.done=true;setTimeout(()=>tx.onabort?.());}};
  tx.objectStore=()=>({get(key){const q={};tx.pending++;setTimeout(()=>{if(tx.done)return;q.result=data.get(key);q.onsuccess?.();settle();});return q;},
   put(value,key){const q={};tx.pending++;setTimeout(()=>{if(tx.done)return;if(mode==='abort-lost'){tx.error=new DOMException('Connection to Indexed Database server lost.','UnknownError');tx.done=true;tx.onabort?.();return;}seen.puts++;data.set(key,structuredClone(value));q.onsuccess?.();settle();});return q;},delete(){}});
  return tx;}};
 if(how==='hang')return r;
 setTimeout(()=>{if(how==='lost'){r.error=new DOMException('Connection to Indexed Database server lost.','UnknownError');r.onerror?.();return;}r.result=db;r.onsuccess?.();},how==='late'?120:0);return r;}};
const base=()=>({workspace:api.workspace('invented'),dirty:false,syncVersion:0,syncBound:false,generation:0});
const reset=()=>{data.clear();plan.opens=[];plan.txs=[];Object.assign(seen,{opens:0,txs:0,closed:0,puts:0});};
test('an open that hangs twice is tried again on a fresh connection and the save lands with no help',async()=>{
 reset();plan.opens=['hang','late'];
 assert.equal(await api.write(base()),1);
 assert.equal(data.get('active').generation,1);assert.equal(seen.puts,1);
 await new Promise(r=>setTimeout(r,150));assert.ok(seen.closed>=2,'the connection that opened after it was given up on was closed');
});
test('a lost connection, on open or on a transaction, is tried again and saves once',async()=>{
 reset();plan.opens=['lost'];plan.txs=['lost','abort-lost'];
 assert.equal(await api.write(base()),1);assert.equal(seen.puts,1);assert.equal(data.get('active').generation,1);
});
test('a transaction that committed but never said so is adopted, not saved twice or refused as another tab\'s',async()=>{
 reset();plan.txs=['landed-hang'];
 assert.equal(await api.write(base()),1);
 assert.equal(data.get('active').generation,1);assert.equal(seen.puts,1);
});
test('a first try that finds the same record already stored is a conflict; only a retry of the same save adopts it',async()=>{
 reset();assert.equal(await api.write(base()),1);
 await assert.rejects(api.write(base()),e=>e instanceof api.SaveConflict);
 reset();plan.txs=['landed-hang'];assert.equal(await api.write(base()),1,'its own earlier try had landed');
});
test('a resume event ends the wait at once',async()=>{
 reset();Object.assign(api.storageTiming,{backoff:60_000,backoffMax:60_000});plan.opens=['lost'];
 const saving=api.write(base());await new Promise(r=>setTimeout(r,50));api.resumeStorage();
 assert.equal(await saving,1);Object.assign(api.storageTiming,{backoff:5,backoffMax:20});
});
test('storage down past the bound keeps the change, says what to do, and saves by itself when it answers again',async()=>{
 reset();const waits=[],recovered=[];api.onStorageWaiting(w=>waits.push(w));api.onStorageRecovered(()=>recovered.push(1));
 await api.write(base());await api.loadState();
 plan.opens=Array(500).fill('hang');
 const edit=api.commit(c=>{c.workspace.tasks[0].title='Packed the invented charger';return {...c,dirty:true};});
 await assert.rejects(edit,e=>e instanceof api.StorageStalled&&/Not saved yet.*leave it open/.test(e.message));
 assert.equal(api.held.workspace.tasks[0].title,'Packed the invented charger');assert.ok(api.saveFailure instanceof api.StorageStalled);
 assert.deepEqual(waits,[true,false]);assert.notEqual(data.get('active').workspace.tasks[0].title,'Packed the invented charger');
 plan.opens=[];
 for(let n=0;n<100&&api.saveFailure;n++)await new Promise(r=>setTimeout(r,20));
 assert.equal(api.saveFailure,null);assert.equal(data.get('active').workspace.tasks[0].title,'Packed the invented charger');
 assert.deepEqual(recovered,[1],'told once, so the notice can go');
});
