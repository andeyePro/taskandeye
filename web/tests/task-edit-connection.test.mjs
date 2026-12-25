// Task draft saves, one per key in a title or notes, share one IndexedDB connection, and open another only when the
// browser has dropped it. Invented values in a fake store.
import{test}from'node:test';import assert from'node:assert/strict';
import{writeTaskEditRecord}from'../.test-output/storage.mjs';import{emptyTaskEdits}from'../.test-output/task-edits.mjs';
function fakeIndexedDB(){
 const data=new Map(),fake={opens:0,connections:[],open(){fake.opens++;const r={},db={closed:false,close(){db.closed=true;},transaction(){if(db.closed)throw new DOMException('The database connection is closing.','InvalidStateError');
  const tx={pending:0,done:false,abort(){if(!tx.done){tx.done=true;setTimeout(()=>tx.onabort?.());}}},settle=()=>{if(--tx.pending===0)setTimeout(()=>{if(!tx.done){tx.done=true;tx.oncomplete?.();}});};
  tx.objectStore=()=>({get(key){const q={};tx.pending++;setTimeout(()=>{q.result=data.get(key);q.onsuccess?.();settle();});return q;},put(value,key){const q={};tx.pending++;setTimeout(()=>{data.set(key,value);q.onsuccess?.();settle();});return q;}});
  return tx;}};fake.connections.push(db);setTimeout(()=>{r.result=db;r.onsuccess?.();});return r;}};
 return fake;
}
test('a burst of draft saves opens one connection, and a lost one is opened again',async()=>{
 const fake=fakeIndexedDB();globalThis.indexedDB=fake;let generation=0;
 for(let i=0;i<20;i++){const value={...emptyTaskEdits('w1'),generation};generation=await writeTaskEditRecord('scope',value,generation);}
 assert.equal(generation,20);assert.equal(fake.opens,1);
 fake.connections[0].closed=true;
 assert.equal(await writeTaskEditRecord('scope',{...emptyTaskEdits('w1'),generation},generation),21);assert.equal(fake.opens,2);
});
