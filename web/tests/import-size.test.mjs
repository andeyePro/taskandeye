import{test}from'node:test';import assert from'node:assert/strict';import{oversizedGzip}from'./fixtures/import-size.mjs';import{workspace}from'../.test-output/model.mjs';import{decodeBackup,backup,restore,restoreRecoveryArchive,backupRecoveryArchive}from'../.test-output/storage.mjs';import{restoreBackupChain,restoreOrderedBackupChain,incrementalBackup}from'../.test-output/incremental.mjs';
const gzip=new Blob([await oversizedGzip()]);
test('compact real gzip expansion is rejected by the streamed decoded-byte guard through every import API',async()=>{
 assert.ok(gzip.size<100000);const w=workspace('demo'),before=structuredClone(w),base=await backup(w);
 for(const operation of[()=>decodeBackup(gzip),()=>restoreRecoveryArchive(gzip),()=>restoreOrderedBackupChain(gzip,[]),()=>restoreOrderedBackupChain(base,[gzip]),()=>restoreBackupChain([gzip,base]),()=>restoreBackupChain([base,gzip]),()=>incrementalBackup([base,gzip],w)]){await assert.rejects(operation,/once unpacked/);assert.deepEqual(w,before)}
});
test('a portable export with its images is bounded at 512 MiB on import, by the same streamed guard',async()=>{
 const big=new Blob([await oversizedGzip(512*1024*1024+1)]);assert.ok(big.size<1000000);
 await assert.rejects(()=>restore(big),/once unpacked/);
});
test('normal full, unordered/ordered incremental and conflict-copy imports still round-trip after a rejected expansion',async()=>{
 const w=workspace('demo'),base=await backup(w);w.tasks[1].context='After rejected expansion, 日本語🙂';const link=await incrementalBackup([base],w,1000);assert.ok(link);assert.deepEqual(await restore(base),(await restoreOrderedBackupChain(base,[])));assert.deepEqual(await restoreBackupChain([link,base]),w);assert.deepEqual(await restoreOrderedBackupChain(base,[link]),w);const r={id:'size-recovery',createdAt:1000,device:w,remote:{version:1,workspace:structuredClone(w)},outgoing:null};assert.deepEqual(await restoreRecoveryArchive(await backupRecoveryArchive([r])),[r])
});
