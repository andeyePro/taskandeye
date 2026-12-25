import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,validate}from'../.test-output/model.mjs';import{previewNativeMigration,applyNativeMigration}from'../.test-output/native-migration.mjs';import{parseNativeBridge,nativeHash}from'../.test-output/native-schema.mjs';
const raw=await readFile(new URL('fixtures/native-export-bridge.json',import.meta.url),'utf8'),other=await readFile(new URL('fixtures/native-dependencies-bridge.json',import.meta.url),'utf8');
function changed(fn){const b=JSON.parse(raw),s=JSON.parse(b.sourceJSON),n=JSON.parse(b.snapshotJSON);fn(s,n,b);b.sourceJSON=JSON.stringify(s);b.sourceSHA256=nativeHash(b.sourceJSON);b.snapshotJSON=JSON.stringify(n);b.snapshotSHA256=nativeHash(b.snapshotJSON);return JSON.stringify(b)}
test('an unchanged bridge is parsed once: repeated parses and a fresh equal string share the verified result',()=>{
 const first=parseNativeBridge(raw);assert.equal(parseNativeBridge(raw),first);assert.equal(parseNativeBridge(Buffer.from(raw,'utf8').toString('utf8')),first);
 const w=workspace('empty'),imported=applyNativeMigration(w,previewNativeMigration(w,raw),1000);validate(imported);assert.equal(parseNativeBridge(imported.nativeImport.bridgeJSON).bridge,first.bridge);
 const copy=structuredClone(imported);copy.tasks[1].title='Edited locally';validate(copy);assert.equal(parseNativeBridge(copy.nativeImport.bridgeJSON).source,first.source);
});
test('a changed, corrupt or differently keyed bridge is re-parsed rather than served from the stale entry',()=>{
 const first=parseNativeBridge(raw),renamed=changed((s,n)=>{s.name=n.name='Renamed native workspace'}),second=parseNativeBridge(renamed);
 assert.notEqual(second,first);assert.equal(second.source.name,'Renamed native workspace');assert.equal(parseNativeBridge(renamed),second);
 assert.throws(()=>parseNativeBridge(raw.replace('taskandeye-web-native-bridge','corrupt-format')),/corrupt/);assert.throws(()=>parseNativeBridge(renamed.replace('Renamed native','Forged native')),/integrity/);
 assert.equal(parseNativeBridge(renamed),second);assert.notEqual(parseNativeBridge(raw),first);
 const policy=parseNativeBridge(other,'native-events-v1');assert.throws(()=>parseNativeBridge(other),/event-graph/);assert.equal(parseNativeBridge(other,'native-events-v1'),policy);assert.throws(()=>parseNativeBridge(other,'other-policy'),/dependency policy/);
});
test('a revalidated workspace still checks its archive hash: tampered bridgeJSON or bridgeSHA256 is rejected after earlier successful validates',()=>{
 const w=workspace('empty'),imported=applyNativeMigration(w,previewNativeMigration(w,raw),1000);validate(imported);validate(imported);
 const text=structuredClone(imported);text.nativeImport.bridgeJSON+=' ';assert.throws(()=>validate(text),/preservation archive/);
 const hash=structuredClone(imported);hash.nativeImport.bridgeSHA256=nativeHash(raw+' ');assert.throws(()=>validate(hash),/preservation archive/);
 assert.deepEqual(validate(imported),imported);
});
