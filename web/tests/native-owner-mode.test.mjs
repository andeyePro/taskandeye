import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {workspace,validate,assertWorkspaceUpgrade,assertNativeProjection,previewNativeLive,applyNativeLive} from '../dist/model.mjs';
import {applyNativeMigration,previewNativeMigration} from '../.test-output/native-migration.mjs';
import {nativeHash} from '../.test-output/native-schema.mjs';
const raw=await readFile(new URL('fixtures/native-export-bridge.json',import.meta.url),'utf8'),flag='native-owner-commands-v1';
const imported=()=>{const w=workspace('invented');return applyNativeMigration(w,previewNativeMigration(w,raw),1000);};
const mode=w=>{const out=structuredClone(w);out.version=2;out.requiredFeatures=[...new Set([...(out.requiredFeatures??[]),flag])].sort();return validate(out);};
function successor(){const b=JSON.parse(raw),s=JSON.parse(b.sourceJSON);s.provenance.description+=' Constructed next observation';b.sourceJSON=JSON.stringify(s);b.sourceSHA256=nativeHash(b.sourceJSON);return JSON.stringify(b);}

test('native command mode is a required portable feature with an actual imported projection',()=>{
 const w=mode(imported());assert.ok(w.requiredFeatures.includes(flag));assert.deepEqual(validate(JSON.parse(JSON.stringify(w))),w);
 const plain=workspace('invented');plain.version=2;plain.requiredFeatures=[flag];assert.throws(()=>validate(plain),/Native import/);
 const old=structuredClone(w);old.requiredFeatures=old.requiredFeatures.filter(f=>f!==flag);assert.throws(()=>assertWorkspaceUpgrade(w,old),/downgraded/);
});
test('connected mode refuses all web-only canonical task and conversation changes',()=>{
 const original=mode(imported()),before=JSON.stringify(original);
 for(const change of [w=>w.tasks[0].title+=' changed',w=>w.tasks[0].priority++,w=>w.tasks[0].state=w.tasks[0].state==='done'?'open':'done',w=>w.messages[0].text+=' changed',w=>w.personalAcks=[],w=>w.nativeDraftDecisions=[]]){
  const edited=structuredClone(original);change(edited);assert.throws(()=>validate(edited));assert.equal(JSON.stringify(original),before);
 }
});
test('ordinary raw drafts and archive choices stay local without altering the native projection',()=>{
 const w=mode(imported());w.drafts=[{id:'invented-draft',taskId:w.tasks[0].id,text:'Raw e\u0301\r\n😀',replyTo:null}];
 assert.equal(validate(w).drafts[0].text,w.drafts[0].text);assert.doesNotThrow(()=>assertNativeProjection(w));
});
test('fresh native continuity retains command compatibility while preserving the exact original import',()=>{
 const before=mode(imported()),after=applyNativeLive(before,previewNativeLive(before,successor(),2000));
 assert.ok(after.requiredFeatures.includes(flag));assert.doesNotThrow(()=>assertWorkspaceUpgrade(before,after));assert.equal(after.nativeLive.original.sourceSHA256,before.nativeImport.sourceSHA256);assert.deepEqual(validate(after),after);
});
