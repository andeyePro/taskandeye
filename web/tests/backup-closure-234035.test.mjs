import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {workspace,validate} from '../.test-output/model.mjs';
import {backup,encodeBackup,decodeBackup} from '../.test-output/storage.mjs';
import {incrementalBackup,restoreBackupChain} from '../.test-output/incremental.mjs';
import {FolderBackupSession} from '../.test-output/folder-backup.mjs';

const now=Date.UTC(2026,9,29,12),day=86400000;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const missing=()=>new DOMException('Synthetic entry absent','NotFoundError');

// Real disposable files, with failures on the initial full backup rather than
// the already-covered incremental path. No OS grant or browser is simulated.
class Directory {
  constructor(path,control={failure:'',writes:0}){this.path=path;this.control=control;}
  async queryPermission(){return 'granted';}
  async getDirectoryHandle(name,options){
    const path=join(this.path,name);
    if(options?.create)await mkdir(path);
    else if(!(await readdir(this.path)).includes(name))throw missing();
    return new Directory(path,this.control);
  }
  async getFileHandle(name,options){
    const path=join(this.path,name),control=this.control;
    if(options?.create)await writeFile(path,'',{flag:'wx',mode:0o600});
    else if(!(await readdir(this.path)).includes(name))throw missing();
    return {async createWritable(){
      if(control.failure==='open')throw Error('Synthetic initial open failure');
      let bytes;
      return {
        async write(blob){control.writes++;if(control.failure==='write')throw Error('Synthetic initial write failure');bytes=Buffer.from(await blob.arrayBuffer());},
        async close(){
          if(control.failure==='close')throw Error('Synthetic initial close failure');
          await writeFile(path,bytes);
          if(control.failure==='after-close')throw Error('Synthetic initial close receipt lost');
        },
        async abort(){}
      };
    }};
  }
}

async function snapshot(path){
  const files=[];
  for(const name of (await readdir(path)).sort())files.push([name,hash(await readFile(join(path,name)))]);
  return files;
}

async function freshRestore(root,files,expected){
  await writeFile(join(root,'expected.json'),JSON.stringify(expected));
  // The new process has only file paths: no session, Blob or Workspace survives.
  const result=spawnSync(process.execPath,['--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import {readFile} from 'node:fs/promises';
    import {restoreBackupChain} from ${JSON.stringify(new URL('../.test-output/incremental.mjs',import.meta.url).href)};
    const [expected,...paths]=process.argv.slice(1);
    const files=await Promise.all(paths.reverse().map(async path=>new Blob([await readFile(path)])));
    assert.deepEqual(await restoreBackupChain(files),JSON.parse(await readFile(expected,'utf8')));
  `,join(root,'expected.json'),...files],{encoding:'utf8',timeout:15000});
  assert.equal(result.status,0,result.stderr||String(result.error));
}

for(const compressed of [true,false]){
  test(`backup closure: ${compressed?'gzip':'JSON'} cross-version chain survives reopen and rejected future requirement`,async t=>{
    const root=await mkdtemp(join(tmpdir(),'backup-closure-234035-'));
    t.after(()=>rm(root,{recursive:true,force:true}));
    const originalCompression=globalThis.CompressionStream;
    try{
      if(!compressed)globalThis.CompressionStream=undefined;
      const original=workspace('demo'),base=await backup(original),before=structuredClone(original);
      const upgraded=structuredClone(original);
      upgraded.version=2;upgraded.requiredFeatures=['retained-task-metadata-v1'];
      upgraded.tasks[0].tags=['Synthetic backup 日本語'];
      upgraded.backupExtension={literal:'e\u0301\r\n\0🙂',nested:[null,false,17]};
      validate(upgraded);
      const first=await incrementalBackup([base],upgraded,now);
      const latest=structuredClone(upgraded);latest.tasks.reverse();latest.tasks[0].context='After upgrade 🙂';
      const second=await incrementalBackup([first,base],latest,now+day);
      const chain=[base,first,second],bytes=await Promise.all(chain.map(async b=>Buffer.from(await b.arrayBuffer())));
      if(compressed)assert.deepEqual([...bytes[0].subarray(0,2)],[31,139]);
      else assert.equal(base.type,'application/json');
      const paths=chain.map((_,i)=>join(root,`${i}.backup`));
      await Promise.all(paths.map((path,i)=>writeFile(path,bytes[i],{flag:'wx'})));
      const full=join(root,'latest.backup');await writeFile(full,Buffer.from(await(await backup(latest)).arrayBuffer()));
      await freshRestore(root,paths,latest);
      await freshRestore(root,[full],latest);
      await freshRestore(root,[paths[0]],before);

      // A correctly hashed delta can still require an unsupported reader.
      const future=structuredClone(latest);future.requiredFeatures.push('synthetic-future-feature-234035');
      future.requiredFeatures.sort();
      const payload=Buffer.from(JSON.stringify(future)),current=Buffer.from(JSON.stringify(latest));
      const previous=await decodeBackup(second);
      const unsupported=await encodeBackup({
        format:'taskandeye-incremental-backup',version:1,baseDigest:previous.baseDigest,
        previousDigest:hash(Buffer.from(JSON.stringify(previous))),fromDigest:hash(current),
        toDigest:hash(payload),createdAt:now+2*day,prefix:0,removed:current.length,insert:payload.toString('base64')
      });
      const futureFull=await encodeBackup(future);
      await assert.rejects(restoreBackupChain([...chain,unsupported]),/Unsupported workspace requirements/);
      await assert.rejects(restoreBackupChain([futureFull]),/Unsupported workspace requirements/);
      assert.deepEqual(original,before);
      assert.deepEqual(await Promise.all(paths.map(path=>readFile(path))),bytes);
      assert.deepEqual(await restoreBackupChain([second,base,first]),latest);
      assert.equal(await incrementalBackup([second,first,base],latest,now+3*day),null);
      latest.tasks[0].context+='\nExplicit retry after refusal';
      const retry=await incrementalBackup(chain,latest,now+3*day);
      const retryPath=join(root,'retry.backup');await writeFile(retryPath,Buffer.from(await retry.arrayBuffer()));
      await freshRestore(root,[...paths,retryPath],latest);
    }finally{globalThis.CompressionStream=originalCompression;}
  });
}

for(const failure of ['open','write','close','after-close']){
  test(`backup closure: initial full ${failure} failure retains disk artifacts and reconnects after reopen`,async t=>{
    const root=await mkdtemp(join(tmpdir(),'backup-closure-234035-'));
    t.after(()=>rm(root,{recursive:true,force:true}));
    const folder=join(root,'folder');await mkdir(folder);
    const directory=new Directory(folder),input=workspace('demo'),before=structuredClone(input);
    directory.control.failure=failure;
    const failed=new FolderBackupSession(directory,input.id);
    await assert.rejects(failed.capture(input,now),/Synthetic initial/);
    assert.equal(failed.active,false);assert.equal(failed.busy,false);
    assert.equal(failed.files,0);assert.equal(failed.lastWrittenAt,null);assert.equal(failed.lastCheckedDay,'');
    assert.match(failed.reason,/partial or unconfirmed/);
    const [oldName]=await readdir(folder),oldPath=join(folder,oldName),retained=await snapshot(oldPath);
    assert.equal(retained.length,1);
    const attempts=directory.control.writes;
    directory.control.failure='';
    assert.equal(await failed.capture(input,now+day,true),'stopped');
    assert.equal(directory.control.writes,attempts);
    if(failure==='after-close')await freshRestore(root,[join(oldPath,retained[0][0])],before);
    else assert.equal((await readFile(join(oldPath,retained[0][0]))).length,0);
    const reconnected=new FolderBackupSession(directory,input.id);
    assert.equal(await reconnected.capture(input,now+day),'written');
    assert.notEqual(reconnected.chainName,oldName);
    const newPath=join(folder,reconnected.chainName),[baseName]=await readdir(newPath);
    await freshRestore(root,[join(newPath,baseName)],before);
    input.tasks[0].context='After failed initial backup and reconnect';
    assert.equal(await reconnected.capture(input,now+2*day),'written');
    await freshRestore(root,(await readdir(newPath)).map(name=>join(newPath,name)),input);
    assert.deepEqual(await snapshot(oldPath),retained);
    assert.equal(reconnected.files,2);
  });
}
