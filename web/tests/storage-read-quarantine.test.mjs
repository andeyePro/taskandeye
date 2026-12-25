import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspace} from '../.test-output/model.mjs';
import {read,replaceInvalid,write,validateLocal} from '../.test-output/storage.mjs';

function fakeIndexedDB(seed){
  const data=new Map(seed);
  return {open(){const r={};setTimeout(()=>{r.result={close(){},transaction(){
    const tx={pending:0,done:false,abort(){if(!tx.done){tx.done=true;setTimeout(()=>tx.onabort?.())}}};
    const settle=()=>{if(!tx.done&&--tx.pending===0)setTimeout(()=>{if(!tx.done){tx.done=true;tx.oncomplete?.()}})};
    tx.objectStore=()=>({get(key){const q={};tx.pending++;setTimeout(()=>{q.result=data.get(key);q.onsuccess?.();settle()});return q},
      put(value,key){const q={};tx.pending++;setTimeout(()=>{data.set(key,value);q.onsuccess?.();settle()});return q},
      delete(key){const q={};tx.pending++;setTimeout(()=>{data.delete(key);q.onsuccess?.();settle()});return q}});
    return tx}};r.onsuccess?.()});return r}};
}
const copy=()=>{const device=workspace('demo');return {id:crypto.randomUUID(),createdAt:1234,device,remote:{version:1,workspace:structuredClone(device)},outgoing:null};};
const stored=extra=>({workspace:workspace('demo'),dirty:true,syncVersion:0,syncBound:false,generation:3,...extra});

test('read() opens the live workspace and quarantines a conflict copy this validator refuses, raw and with its reason',async()=>{
  const good=copy(),bad=copy();bad.device.tasks[0].title='';
  const record=stored({recoveries:[good,bad]});globalThis.indexedDB=fakeIndexedDB([['active',record]]);
  const local=await read();
  assert.deepEqual(local.workspace,record.workspace);assert.deepEqual(local.recoveries,[good]);
  assert.deepEqual(local.quarantined.map(q=>q.kind),['conflict-copy']);assert.deepEqual(local.quarantined[0].raw,bad);assert.match(local.quarantined[0].error,/Invalid or duplicate task data/);
  assert.deepEqual(validateLocal(local),local);
  assert.equal(await write(local),4);const again=await read();assert.deepEqual(again.quarantined,local.quarantined);assert.deepEqual(again.recoveries,[good]);
});
test('read() quarantines a pending operation whose snapshot fails validation and keeps the workspace dirty',async()=>{
  const outgoing={operationId:'op-1',baseVersion:0,workspace:workspace('demo')};outgoing.workspace.tasks[0].title='';
  const record=stored({outgoing,recoveries:[copy()]});globalThis.indexedDB=fakeIndexedDB([['active',record]]);
  const local=await read();
  assert.equal(local.outgoing,null);assert.equal(local.dirty,true);assert.equal(local.recoveries.length,1);
  assert.deepEqual(local.quarantined,[{kind:'pending-operation',raw:outgoing,error:local.quarantined[0].error}]);assert.match(local.quarantined[0].error,/Invalid or duplicate task data/);
});
test('read() still refuses when the live workspace itself fails validation, and leaves a fully valid record untouched',async()=>{
  const broken=stored({});broken.workspace.tasks[0].title='';globalThis.indexedDB=fakeIndexedDB([['active',broken]]);
  await assert.rejects(read(),/Invalid or duplicate task data/);
  const record=stored({recoveries:[copy()]});globalThis.indexedDB=fakeIndexedDB([['active',record]]);
  const local=await read();assert.deepEqual(local,record);assert.equal('quarantined' in local,false);
});
test('restoring a backup over saved tasks that no longer open keeps the saved conflict copies',async()=>{
  const kept=copy(),broken=stored({});broken.workspace.tasks[0].title='';globalThis.indexedDB=fakeIndexedDB([['active',broken],['recoveries',{copies:[kept]}]]);
  const found=await read().then(()=>null,e=>e),backup=workspace('demo');backup.name='Invented backup';
  await replaceInvalid(found,backup);const local=await read();
  assert.deepEqual([local.workspace.name,local.recoveries.map(r=>r.id)],['Invented backup',[kept.id]]);
});
