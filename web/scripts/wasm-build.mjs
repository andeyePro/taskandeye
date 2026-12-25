import { execFileSync, spawnSync } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const flags=['--edition=2021','--crate-type=cdylib','--target=wasm32-unknown-unknown','-C','opt-level=z','-C','strip=symbols','-C','lto=fat','-C','panic=abort'];
const targets=[['core/src/lib.rs','dist/core.wasm'],['core/src/link_kernel.rs','.test-output/link-kernel.wasm']];
const digest=path=>readFile(path).then(bytes=>createHash('sha256').update(bytes).digest('hex'),()=>null);
// Skips rustc when core/src, the compiler identity and both outputs match the last stamp.
export async function buildWasm(root,rustc) {
  const version=spawnSync(rustc,['-vV'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).stdout??'';
  const hash=createHash('sha256').update(JSON.stringify([rustc,version,flags,targets]));
  for(const name of (await readdir(join(root,'core/src'))).sort())hash.update(`${name}\0`).update(await readFile(join(root,'core/src',name)));
  const sources=hash.digest('hex'),stampPath=join(root,'.test-output/wasm-stamp.json');
  const stamp=await readFile(stampPath,'utf8').then(JSON.parse,()=>null);
  const outputs=()=>Promise.all(targets.map(([,out])=>digest(join(root,out))));
  if(stamp?.sources===sources&&JSON.stringify(await outputs())===JSON.stringify(stamp.outputs))return false;
  for(const [source,out] of targets) {
    try{execFileSync(rustc,[...flags,source,'-o',out],{cwd:root,stdio:'inherit'});}
    catch(error){throw error.code==='ENOENT'?Object.assign(new Error(`RUSTC '${rustc}' not found; install Rust with the wasm32-unknown-unknown target or set RUSTC.`),{code:'RUSTC_MISSING'}):error;}
  }
  await writeFile(stampPath,JSON.stringify({sources,outputs:await outputs()})+'\n');
  return true;
}
