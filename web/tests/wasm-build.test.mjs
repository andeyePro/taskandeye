import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWasm } from '../scripts/wasm-build.mjs';
async function sandbox(t) {
  const root=await mkdtemp(join(tmpdir(),'taskandeye-wasm-'));t.after(()=>rm(root,{recursive:true,force:true}));
  for(const dir of ['core/src','dist','.test-output'])await mkdir(join(root,dir),{recursive:true});
  for(const name of ['lib.rs','link_kernel.rs','search.rs'])await writeFile(join(root,'core/src',name),`// ${name}`);
  const rustc=join(root,'rustc');
  await writeFile(rustc,`#!/bin/sh\n[ "$1" = -vV ] && { echo "fake ${'$'}{FAKE_VERSION:-1}"; exit 0; }\nout="";for a;do [ "$prev" = -o ] && out="$a";prev="$a";done\necho "$out" >> "${join(root,'log')}"\necho compiled > "$out"\n`);await chmod(rustc,0o755);
  const calls=async()=>{const log=await readFile(join(root,'log'),'utf8').catch(()=>'');await rm(join(root,'log'),{force:true});return log.trim().split('\n').filter(Boolean);};
  return {root,rustc,calls};
}
test('wasm build reruns rustc only when sources, compiler or outputs change',async t=>{
  const {root,rustc,calls}=await sandbox(t);const both=['dist/core.wasm','.test-output/link-kernel.wasm'];
  assert.equal(await buildWasm(root,rustc),true);assert.deepEqual(await calls(),both);
  assert.equal(await buildWasm(root,rustc),false);assert.deepEqual(await calls(),[]);
  await writeFile(join(root,'core/src/search.rs'),'// changed');
  assert.equal(await buildWasm(root,rustc),true);assert.deepEqual(await calls(),both);
  await writeFile(join(root,'core/src/new.rs'),'');
  assert.equal(await buildWasm(root,rustc),true);await calls();
  await rm(join(root,'dist/core.wasm'));
  assert.equal(await buildWasm(root,rustc),true);await calls();
  await writeFile(join(root,'.test-output/link-kernel.wasm'),'stale');
  assert.equal(await buildWasm(root,rustc),true);await calls();
  process.env.FAKE_VERSION='2';t.after(()=>{delete process.env.FAKE_VERSION;});
  assert.equal(await buildWasm(root,rustc),true);await calls();
  assert.equal(await buildWasm(root,rustc),false);
});
test('build stops with a one-line hint when RUSTC cannot be found',async t=>{
  const {root}=await sandbox(t);const missing=join(root,'no-rustc');
  await assert.rejects(buildWasm(root,missing),{code:'RUSTC_MISSING'});
  const result=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/build.mjs',import.meta.url))],{cwd:root,env:{...process.env,RUSTC:missing},encoding:'utf8'});
  assert.equal(result.status,1);assert.match(result.stderr,/^build: RUSTC '.*no-rustc' not found; install Rust with the wasm32-unknown-unknown target or set RUSTC\.\n$/);
});
