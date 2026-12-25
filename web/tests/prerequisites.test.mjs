import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,newTask,validate}from'../.test-output/model.mjs';import{setPrerequisite}from'../.test-output/prerequisites.mjs';import{select}from'../.test-output/core.mjs';import{backup,restore}from'../.test-output/storage.mjs';import{incrementalBackup,restoreBackupChain}from'../.test-output/incremental.mjs';import{prepareSync,settleSync}from'../.test-output/sync.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
function fixture(){const w=workspace('empty');w.tasks=['Target','A','B','C'].map(t=>newTask(t));w.tasks[0].priority=1;w.tasks[0].dependencies=[w.tasks[1].id,w.tasks[2].id];return w;}
test('toggle one imported prerequisite preserves the others, order, unknown fields and original input',()=>{
 const w=fixture(),[t,a,b,c]=w.tasks;w.extra={kept:true};const before=structuredClone(w),removed=setPrerequisite(w,t.id,a.id,false);assert.deepEqual(removed.tasks[0].dependencies,[b.id]);assert.deepEqual(w,before);const added=setPrerequisite(removed,t.id,c.id,true);assert.deepEqual(added.tasks[0].dependencies,[b.id,c.id]);assert.deepEqual(added.extra,w.extra);assert.equal(setPrerequisite(added,t.id,c.id,true),null);assert.equal(setPrerequisite(added,t.id,a.id,false),null);
});
test('legacy duplicate arrays remain accepted and unchanged until that relationship is explicitly removed',()=>{
 const w=fixture(),[t,a,b,c]=w.tasks;t.dependencies=[a.id,a.id,b.id];assert.deepEqual(validate(w),w);assert.equal(setPrerequisite(w,t.id,a.id,true),null);const added=setPrerequisite(w,t.id,c.id,true);assert.deepEqual(added.tasks[0].dependencies,[a.id,a.id,b.id,c.id]);assert.deepEqual(setPrerequisite(added,t.id,a.id,false).tasks[0].dependencies,[b.id,c.id]);
});
test('self/missing/invalid choices reject safely without silently repairing invalid imports',()=>{
 const w=fixture(),[t,a]=w.tasks,before=structuredClone(w);for(const args of [[t.id,t.id,true],['missing',a.id,false],[t.id,'missing',false],[t.id,a.id,1]])assert.throws(()=>setPrerequisite(w,...args));assert.deepEqual(w,before);const bad=structuredClone(w);bad.tasks[0].dependencies.push('missing');assert.throws(()=>setPrerequisite(bad,t.id,a.id,false),/context/);assert.ok(bad.tasks[0].dependencies.includes('missing'));
});
test('sequential independent intents apply to the latest candidate, never a stale whole-array snapshot',()=>{
 const w=fixture(),[t,a,b,c]=w.tasks;let latest=setPrerequisite(w,t.id,c.id,true);latest=setPrerequisite(latest,t.id,a.id,false);assert.deepEqual(latest.tasks[0].dependencies,[b.id,c.id]);latest=setPrerequisite(latest,t.id,b.id,false);assert.deepEqual(latest.tasks[0].dependencies,[c.id]);
});
test('actual Rust WASM eligibility still requires every selected prerequisite done',()=>{
 const w=fixture(),[t,a,b,c]=w.tasks;for(const x of[a,b,c])x.state='blocked';assert.equal(select(core,w,0,1000),null);a.state='done';assert.equal(select(core,w,0,1000),null);b.state='done';assert.equal(select(core,w,0,1000).id,t.id);const added=setPrerequisite(w,t.id,c.id,true);assert.equal(select(core,added,0,1000),null);added.tasks[3].state='done';assert.equal(select(core,added,0,1000).id,t.id);
});
test('full and incremental backups retain multiple selected prerequisites and unrelated edits',async()=>{
 const w=fixture(),[t,a,,c]=w.tasks,base=await backup(w);const changed=setPrerequisite(w,t.id,c.id,true);changed.tasks[0].context='Keep unrelated context';const delta=await incrementalBackup([base],changed);assert.deepEqual(await restore(await backup(changed)),changed);assert.deepEqual(await restoreBackupChain([delta,base]),changed);assert.deepEqual((await restore(base)).tasks[0].dependencies,w.tasks[0].dependencies);assert.ok(changed.tasks[0].dependencies.includes(a.id));
});
test('retry settlement preserves newer prerequisite intents alongside immutable outgoing relationships',()=>{
 const w=fixture(),[t,a,,c]=w.tasks,sent=prepareSync({workspace:w,dirty:true,syncBound:false,syncVersion:0,generation:1,outgoing:null}),current=structuredClone(sent);current.workspace=setPrerequisite(current.workspace,t.id,c.id,true);current.workspace=setPrerequisite(current.workspace,t.id,a.id,false);const out=structuredClone(sent.outgoing);const settled=settleSync(current,sent,{version:1,workspace:out.workspace});assert.deepEqual(sent.outgoing,out);assert.deepEqual(settled.workspace.tasks[0].dependencies,[w.tasks[2].id,c.id]);assert.equal(settled.dirty,true);
});
test('direct and transitive prerequisite cycles are refused and leave the input unchanged (M19)',()=>{
 const w=fixture(),[t,a,b,c]=w.tasks;t.dependencies=[];let chain=setPrerequisite(w,a.id,b.id,true);assert.throws(()=>setPrerequisite(chain,b.id,a.id,true),/neither could ever be finished/);chain=setPrerequisite(chain,b.id,c.id,true);const before=structuredClone(chain);assert.throws(()=>setPrerequisite(chain,c.id,a.id,true),/neither could ever be finished/);assert.deepEqual(chain,before);assert.deepEqual(setPrerequisite(chain,a.id,c.id,true).tasks[1].dependencies,[b.id,c.id]);assert.deepEqual(setPrerequisite(chain,t.id,a.id,true).tasks[0].dependencies,[a.id]);
});
test('a task cannot need one whose open steps already need it, which would leave none of them ever offered',()=>{
 const w=workspace('empty'),a=newTask('A'),b=newTask('B'),step=newTask('Step of B',b.id);w.tasks=[a,b,step];step.dependencies=[a.id];
 assert.throws(()=>setPrerequisite(w,a.id,b.id,true),/neither could ever be finished/);
 step.state='done';assert.deepEqual(setPrerequisite(w,a.id,b.id,true).tasks[0].dependencies,[b.id],'a finished step holds nothing up');
});
