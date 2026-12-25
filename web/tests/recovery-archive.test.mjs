import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspace} from '../.test-output/model.mjs';
import {backup,restore,backupRecoveryArchive,restoreRecoveryArchive,mergeRecoveryArchive,backupName,backupStamp} from '../.test-output/storage.mjs';
import {prepareSync} from '../.test-output/sync.mjs';
function copy(){const device=workspace('demo');const outgoing=prepareSync({workspace:device,dirty:true,syncBound:false,syncVersion:0,generation:1}).outgoing;device.tasks[1].context='later local change';const remote={version:1,workspace:structuredClone(outgoing.workspace)};return {id:crypto.randomUUID(),createdAt:1234,device,remote,outgoing};}
const local=()=>prepareSync({workspace:workspace('empty'),dirty:true,syncVersion:3,syncBound:true,generation:7});
const active=state=>{const {generation,recoveries,...rest}=state;return rest;};
test('compressed archive roundtrip preserves both workspaces and historical operation',async()=>{
 const copies=[copy(),copy()];assert.deepEqual(await restoreRecoveryArchive(await backupRecoveryArchive(copies)),copies);
});
test('JSON fallback archive roundtrip and empty imports remain no-op',async()=>{
 const original=globalThis.CompressionStream;try{globalThis.CompressionStream=undefined;const r=copy();const blob=await backupRecoveryArchive([r]);assert.equal(blob.type,'application/json');assert.deepEqual(await restoreRecoveryArchive(blob),[r]);}finally{globalThis.CompressionStream=original;}
 assert.deepEqual(await restoreRecoveryArchive(await backupRecoveryArchive([])),[]);assert.equal(mergeRecoveryArchive(local(),[]),null);
});
test('fresh/overlapping merges preserve active workspace, dirty state, outgoing and revision',()=>{
 const current=local(),before=structuredClone(current),a=copy(),b=copy();const one=mergeRecoveryArchive(current,[a]);assert.deepEqual(current,before);assert.deepEqual(active(one),active(before));assert.deepEqual(one.recoveries,[a]);
 const two=mergeRecoveryArchive(one,[a,b]);assert.deepEqual(two.recoveries,[a,b]);assert.deepEqual(active(two),active(before));assert.equal(mergeRecoveryArchive(two,[a,b]),null);
});
test('record property order does not turn identical reimports into collisions',()=>{
 const a=copy(),existing={...local(),recoveries:[a]};const reordered={...a,device:Object.fromEntries(Object.entries(a.device).reverse())};assert.equal(mergeRecoveryArchive(existing,[reordered]),null);
});
test('same-ID collision rejects whole merge including a preceding valid new record',()=>{
 const a=copy(),current={...local(),recoveries:[a]},before=structuredClone(current),collision=structuredClone(a);collision.device.name='different contents';assert.throws(()=>mergeRecoveryArchive(current,[copy(),collision]),/different contents/);assert.deepEqual(current,before);
});
test('entire archive validates before import; malformed/duplicate copies and pending references reject',async()=>{
 const a=copy();for(const bad of [{...a,id:''},{...a,remote:{...a.remote,version:-1}},{...a,outgoing:{...a.outgoing,workspace:workspace('empty')}},{...a,device:{...a.device,timer:{taskId:'missing',startedAt:0}}}]){
  const file=new Blob([JSON.stringify({format:'taskandeye-conflict-copies',version:1,copies:[copy(),bad]})]);await assert.rejects(()=>restoreRecoveryArchive(file));
 }
 await assert.rejects(()=>backupRecoveryArchive([a,a]));await assert.rejects(()=>restoreRecoveryArchive(new Blob([JSON.stringify(workspace('empty'))])),/not a supported/);await assert.rejects(()=>restoreRecoveryArchive(new Blob([new Uint8Array([31,139,1,2,3])])));
});
test('each imported candidate exports as a standard restorable workspace',async()=>{
 const a=copy(),merged=mergeRecoveryArchive(local(),[a]);assert.deepEqual(await restore(await backup(merged.recoveries[0].device)),a.device);assert.deepEqual(await restore(await backup(merged.recoveries[0].remote.workspace)),a.remote.workspace);
});
test('real UTF-8 64 MiB boundary refuses unusable archive and workspace exports before download',async()=>{
 // A multibyte field exceeds the expanded bound even though gzip is tiny.
 const oversized=workspace('empty');oversized.name='é'.repeat(32*1024*1024);
 await assert.rejects(()=>backup(oversized),/over 64 MiB/);
 const a=copy();a.device.name=oversized.name;
 await assert.rejects(()=>backupRecoveryArchive([a]),/over 64 MiB/);
 assert.equal(a.device.name.length,32*1024*1024);
});
test('a backup name carries the device\'s date and time to the minute, so two in one day differ',()=>{
 assert.equal(backupStamp(new Date(2026,10,3,9,5,59).getTime()),'2026-11-03-0905');
 assert.notEqual(backupStamp(new Date(2026,10,3,9,6).getTime()),backupStamp(new Date(2026,10,3,9,5).getTime()));
});
test('backupName follows the blob encoding, so a JSON fallback is never labelled .json.gz',async()=>{
 assert.equal(backupName(await backup(workspace('demo')),'taskandeye-local-copy'),'taskandeye-local-copy.json.gz');
 const original=globalThis.CompressionStream;try{globalThis.CompressionStream=undefined;assert.equal(backupName(await backup(workspace('demo')),'taskandeye-local-copy'),'taskandeye-local-copy.json');}finally{globalThis.CompressionStream=original;}
});
