import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspace,validate,stopTimer} from '../.test-output/model.mjs';
import {backup,decodeBackup,encodeBackup} from '../.test-output/storage.mjs';
import {incrementalBackup,restoreBackupChain,restoreOrderedBackupChain} from '../.test-output/incremental.mjs';
import {setMessageDraft,submitMessageDraft,beginMessageEdit,updateMessageEdit,submitMessageEdit,setMessageArchived} from '../.test-output/conversation.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
async function chain(){const w=workspace('demo');w.opaque={z:['🙂','cafe\u0301'],a:{'a/b~c':false,'__not_proto__':'literal'},keep:null};const base=await backup(w);w.tasks[1].context='Changed 🙂 first';setMessageDraft(w,w.tasks[1].id,'Message original',null);const m=submitMessageDraft(w,w.tasks[1].id,1000);const first=await incrementalBackup([base],w,2000);w.tasks.reverse();w.timer={taskId:m.taskId,startedAt:3000};stopTimer(w,core,9000);beginMessageEdit(w,m.taskId,m.id);updateMessageEdit(w,m.taskId,m.id,'Edited 🧠 message');submitMessageEdit(w,m.taskId,m.id,4000);setMessageArchived(w,m.taskId,m.id,true);w.opaque.z.reverse();delete w.opaque.keep;w.opaque.added=['order','retained'];const second=await incrementalBackup([first,base],w,500);return {w,base,first,second};}
test('full base and multiple deltas restore tasks/order/timing/messages/history and unknown JSON fields losslessly',async()=>{
 const {w,base,first,second}=await chain();assert.deepEqual(await restoreOrderedBackupChain(base,[first,second]),w);assert.deepEqual(await restoreBackupChain([second,first,base]),w);assert.equal(JSON.stringify(await restoreBackupChain([base,second,first])),JSON.stringify(w));assert.deepEqual(await restoreBackupChain([await backup(w)]),w);
});
test('ordered application rejects reordered, missing, wrong-base and duplicate links',async()=>{
 const {base,first,second}=await chain();await assert.rejects(restoreOrderedBackupChain(base,[second,first]),/Missing|reordered|wrong-base/);await assert.rejects(restoreBackupChain([base,second]),/missing|match/);await assert.rejects(restoreBackupChain([first]),/only what changed since an earlier download/);await assert.rejects(restoreBackupChain([base,first,first]),/Duplicate|branching/);await assert.rejects(restoreBackupChain([base,base,first]),/two separate backups/);await assert.rejects(restoreBackupChain([await backup(workspace('demo')),first]),/belongs to another backup/);
});
test('content, predecessor, base and result hashes bind every link; corruption never changes caller data',async()=>{
 const {w,base,first,second}=await chain(),before=JSON.stringify(w),d=await decodeBackup(first);
 for(const mutation of [x=>x.baseDigest='0'.repeat(64),x=>x.previousDigest='0'.repeat(64),x=>x.fromDigest='0'.repeat(64),x=>x.toDigest='0'.repeat(64),x=>x.insert=btoa('corrupt replacement'),x=>x.prefix=64*1024*1024,x=>x.insert='!!not-base64']){const bad=structuredClone(d);mutation(bad);await assert.rejects(restoreBackupChain([base,await encodeBackup(bad),second]));assert.equal(JSON.stringify(w),before);}
 const changedTime={...d,createdAt:d.createdAt+1};await assert.rejects(restoreBackupChain([base,await encodeBackup(changedTime),second]),/missing|match/);
});
test('export is stateless, no-op produces no file, and different/unsupported workspaces fail explicitly',async()=>{
 const w=workspace('demo'),base=await backup(w),before=JSON.stringify(w);assert.equal(await incrementalBackup([base],w,1),null);assert.equal(JSON.stringify(w),before);await assert.rejects(incrementalBackup([base],workspace('empty'),1),/another workspace/);await assert.rejects(incrementalBackup([base],w,-1),/timestamp/);w.unknown=new Date(0);await assert.rejects(incrementalBackup([base],w,1),/non-JSON/);w.unknown=NaN;await assert.rejects(incrementalBackup([base],w,1),/JSON-compatible/);w.unknown=[,1];await assert.rejects(incrementalBackup([base],w,1),/sparse/);
});
test('unsupported delta versions/fields/ranges reject; branching exports require explicit separate chains',async()=>{
 const {base,first}=await chain(),d=await decodeBackup(first);for(const mutate of [x=>x.version=2,x=>x.extra='unsupported',x=>x.createdAt=true,x=>x.removed=-1,x=>x.prefix=0.5,x=>x.toDigest='bad']){const bad=structuredClone(d);mutate(bad);await assert.rejects(restoreBackupChain([base,await encodeBackup(bad)]),/Unsupported|invalid/);}
 const fork=structuredClone(d);fork.createdAt++;await assert.rejects(restoreBackupChain([base,first,await encodeBackup(fork)]),/branching/);
});
test('byte-splices preserve differing multibyte prefixes/suffixes, removals and arbitrary property keys',async()=>{
 const w=workspace('empty');w.unknown=JSON.parse('{"__proto__":{"literal":true},"x":"🙂é漢"}');const base=await backup(w);w.unknown.x='🙃è字';const first=await incrementalBackup([base],w,1);delete w.unknown.x;const second=await incrementalBackup([base,first],w,2);const restored=await restoreBackupChain([second,base,first]);assert.deepEqual(restored,w);assert.equal(Object.hasOwn(restored.unknown,'__proto__'),true);assert.equal({}.literal,undefined);assert.deepEqual(validate(restored),w);
});
test('result must remain valid workspace identity, even if a crafted patch has a matching digest',async()=>{
 const w=workspace('empty'),base=await backup(w);w.name='Changed';const file=await incrementalBackup([base],w,1),d=await decodeBackup(file),other=workspace('empty'),bytes=new TextEncoder().encode(JSON.stringify(other));const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');const source=await restoreBackupChain([base]);d.prefix=0;d.removed=new TextEncoder().encode(JSON.stringify(source)).length;d.insert=btoa(String.fromCharCode(...bytes));d.toDigest=hash;await assert.rejects(restoreBackupChain([base,await encodeBackup(d)]),/workspace identity/);
});
test('unsupported non-enumerable, symbol and accessor properties reject before clone/export without mutating input',async()=>{
 for(const kind of ['object-hidden','array-symbol','array-hidden','array-accessor','object-accessor','array-subclass']){
  const w=workspace('empty'),base=await backup(w);let reads=0;
  if(kind==='object-hidden'){w.opaque={};Object.defineProperty(w.opaque,'retained',{value:'must not silently disappear',enumerable:false});}
  if(kind==='array-symbol'){w.opaque=[1];w.opaque[Symbol('unsupported')]='retained';}
  if(kind==='array-hidden'){w.opaque=[1];Object.defineProperty(w.opaque,'hidden',{value:'retained',enumerable:false});}
  if(kind==='array-accessor'){w.opaque=[];Object.defineProperty(w.opaque,'0',{get(){reads++;return 'retained'},enumerable:true});}
  if(kind==='object-accessor'){w.opaque={};Object.defineProperty(w.opaque,'retained',{get(){reads++;return 'retained'},enumerable:true});}
  if(kind==='array-subclass'){class A extends Array{toJSON(){reads++;return []}}w.opaque=new A(1,2);}
  const originalKeys=Reflect.ownKeys(w.opaque);await assert.rejects(incrementalBackup([base],w,1),/Unsupported/);assert.deepEqual(Reflect.ownKeys(w.opaque),originalKeys);assert.equal(reads,0);assert.equal(w.tasks.length,0);
 }
});

test('inherited serialization hooks on standard prototypes reject before toJSON can drop data',async()=>{
 const w=workspace('empty'),base=await backup(w);w.opaque=[1,2];
 for(const proto of [Array.prototype,Object.prototype]){let calls=0;Object.defineProperty(proto,'toJSON',{configurable:true,value(){calls++;return []}});try{await assert.rejects(incrementalBackup([base],w,1),/serialization hook/);assert.equal(calls,0);}finally{delete proto.toJSON;}}
});
