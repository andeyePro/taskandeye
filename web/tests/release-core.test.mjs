import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,realpath,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

test('versioned core verifies bytes even before the new worker controls the page',async t=>{
 const directory=await realpath(await mkdtemp(join(tmpdir(),'release-core-'))),output=join(directory,'core.mjs');
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});
 const bytes=await readFile(new URL('../dist/core.wasm',import.meta.url));
 const hash=createHash('sha256').update(bytes).digest('hex');
 await build({entryPoints:[fileURLToPath(new URL('../src/core.ts',import.meta.url))],bundle:true,format:'esm',platform:'neutral',target:'es2022',outfile:output,define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))}});
 const url=pathToFileURL(output);url.searchParams.set('core',hash);
 const {loadCore}=await import(url.href);let requested;
 globalThis.fetch=async value=>{requested=new URL(value);return new Response(bytes);};
 const core=await loadCore();assert.equal(typeof core.allocate,'function');
 assert.equal(requested.pathname,pathToFileURL(join(directory,'core.wasm')).pathname);assert.equal(requested.searchParams.get('v'),hash);
 // This is a valid empty Wasm module: absent hash checking, instantiation would succeed.
 globalThis.fetch=async()=>new Response(Uint8Array.of(0,97,115,109,1,0,0,0));
 await assert.rejects(loadCore(),/selection engine could not load/);
 globalThis.fetch=async()=>new Response('',{status:503});
 await assert.rejects(loadCore(),/selection engine could not load/);
});
