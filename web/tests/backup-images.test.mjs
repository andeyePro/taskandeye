// Folder (incremental) backup chains and conflict-copy archives carry the bytes of the images their workspaces
// reference, each verified by SHA-256 on restore; a workspace without images backs up exactly as before.
import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask,upgradeWorkspace}from'../.test-output/model.mjs';
import{sha256Hex,toBase64}from'../.test-output/message-images.mjs';
import{setDraftImages,submitMessageDraft}from'../.test-output/conversation.mjs';
import{MAX_BACKUP_BYTES,backup,decodeBackup,encodeBackup,exportBackup,backupRecoveryArchive,restore,restoreRecoveryArchive}from'../.test-output/storage.mjs';
import{fullExport,incrementalBackup,restoreBackupChain}from'../.test-output/incremental.mjs';
import{FolderBackupSession}from'../.test-output/folder-backup.mjs';
import{prepareSync}from'../.test-output/sync.mjs';
const D=86400000,now=Date.UTC(2026,10,2,12),missing=()=>new DOMException('Fixture entry absent','NotFoundError');
// Invented bytes: a PNG signature and filler is enough where nothing decodes the picture.
const png=(fill,size=64)=>{const b=new Uint8Array(size).fill(fill);b.set([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);return b;};
async function image(fill){const data=png(fill);return {ref:{sha256:await sha256Hex(data),type:'image/png',bytes:data.length,width:640,height:400},bytes:{type:'image/png',data}};}
class Directory{
 constructor(){this.dirs=new Map;this.files=new Map}
 async queryPermission(){return 'granted'}
 async getDirectoryHandle(name,options){if(!this.dirs.has(name)){if(!options?.create)throw missing();this.dirs.set(name,new Directory)}return this.dirs.get(name)}
 async getFileHandle(name,options){if(!this.files.has(name)){if(!options?.create)throw missing();this.files.set(name,new Blob)}const self=this;return{async createWritable(){let data;return{async write(b){data=b},async close(){self.files.set(name,data)},async abort(){}}}}}
}
const only=root=>[...root.dirs.values()][0];
function post(w,t,refs,at){setDraftImages(w,t.id,refs);submitMessageDraft(w,t.id,at);return upgradeWorkspace(w);}
const keeper=()=>{const kept=new Map();return {kept,save:async(sha,b)=>{kept.set(sha,b);}};};
test('a folder backup chain writes each referenced image once, beside the workspace files, and restores it verified',async()=>{
 const w=workspace('empty'),t=newTask('Invented screenshot task');w.tasks=[t];
 const a=await image(1),b=await image(2),c=await image(3),device=new Map([[a.ref.sha256,a.bytes],[b.ref.sha256,b.bytes]]);
 let saved=post(w,t,[a.ref,b.ref],1000);
 const root=new Directory,s=new FolderBackupSession(root,saved.id,async sha=>device.get(sha)??null);
 assert.equal(await s.capture(saved,now),'written');
 const dir=only(root),names=()=>[...dir.files.keys()].sort();
 assert.deepEqual(names(),['base.json.gz',`image-${a.ref.sha256}.json.gz`,`image-${b.ref.sha256}.json.gz`].sort());
 const file=await decodeBackup(dir.files.get(`image-${a.ref.sha256}.json.gz`));
 assert.deepEqual(file,{format:'taskandeye-message-image',version:1,sha256:a.ref.sha256,type:'image/png',data:toBase64(a.bytes.data)});
 assert.deepEqual(await decodeBackup(dir.files.get('base.json.gz')),JSON.parse(JSON.stringify(saved)),'the base stays a plain workspace');
 // An image this device lacks is skipped, then written with the next file once its bytes are here.
 saved=post(saved,t,[c.ref],2000);assert.equal(await s.capture(saved,now+D),'written');
 assert.equal(names().length,4);assert.equal(dir.files.has(`image-${c.ref.sha256}.json.gz`),false);
 device.set(c.ref.sha256,c.bytes);saved.name='Renamed invented workspace';assert.equal(await s.capture(saved,now+2*D),'written');
 assert.equal(names().length,6);assert.ok(dir.files.has(`image-${c.ref.sha256}.json.gz`));
 const {kept,save}=keeper(),files=[...dir.files.values()].reverse();
 assert.deepEqual(await restoreBackupChain(files,save),saved);
 assert.deepEqual([...kept.keys()].sort(),[a.ref.sha256,b.ref.sha256,c.ref.sha256].sort());
 for(const x of [a,b,c])assert.deepEqual(kept.get(x.ref.sha256).data,x.bytes.data);
 // A chain restored without its image files still restores the workspace, with nothing kept.
 const bare=keeper();assert.deepEqual(await restoreBackupChain([...dir.files].filter(([n])=>!n.startsWith('image-')).map(([,f])=>f),bare.save),saved);assert.equal(bare.kept.size,0);
 // Choosing the image files with the chain does not disturb preparing a manual increment.
 const next=structuredClone(saved);next.name='Again renamed';assert.ok(await incrementalBackup(files,next,now+3*D));
});
test('a tampered image file refuses the whole chain restore and keeps nothing',async()=>{
 const w=workspace('empty'),t=newTask('Invented screenshot task');w.tasks=[t];const a=await image(4),saved=post(w,t,[a.ref],1000);
 const root=new Directory,s=new FolderBackupSession(root,saved.id,async()=>a.bytes);await s.capture(saved,now);
 const dir=only(root),name=`image-${a.ref.sha256}.json.gz`,good=await decodeBackup(dir.files.get(name));
 for(const bad of [{...good,data:toBase64(png(9))},{...good,type:'image/jpeg'},{...good,extra:1},{...good,version:2}]){
  dir.files.set(name,await encodeBackup(bad));
  await assert.rejects(restoreBackupChain([...dir.files.values()],async()=>assert.fail('nothing is kept from a refused chain')),/Invalid image file/);
 }
});
test('without images, folder backup files are byte-identical to the plain backup and nothing reads the image store',async()=>{
 const w=workspace('demo'),root=new Directory,s=new FolderBackupSession(root,w.id,async()=>assert.fail('no image read'));
 await s.capture(w,now);const dir=only(root);assert.deepEqual([...dir.files.keys()],['base.json.gz']);
 assert.deepEqual(new Uint8Array(await dir.files.get('base.json.gz').arrayBuffer()),new Uint8Array(await (await backup(w)).arrayBuffer()));
 w.tasks[0].context='changed';await s.capture(w,now+D);assert.deepEqual([...dir.files.keys()],['base.json.gz','increment-001.json.gz']);
 assert.deepEqual(await restoreBackupChain([...dir.files.values()],async()=>assert.fail('no image saved')),w);
});
test('an exported backup with images serves as a manual chain base and restores its images',async()=>{
 const w=workspace('empty'),t=newTask('Invented screenshot task');w.tasks=[t];const a=await image(5),saved=post(w,t,[a.ref],1000);
 const base=await exportBackup(saved,async()=>a.bytes),changed=structuredClone(saved);changed.name='Changed after export';
 const delta=await incrementalBackup([base],changed,now);assert.ok(delta);
 const {kept,save}=keeper();assert.deepEqual(await restoreBackupChain([delta,base],save),changed);assert.deepEqual(kept.get(a.ref.sha256).data,a.bytes.data);
});
function copy(w){const outgoing=prepareSync({workspace:structuredClone(w),dirty:true,syncBound:false,syncVersion:0,generation:1}).outgoing;return {id:crypto.randomUUID(),createdAt:1234,device:structuredClone(w),remote:{version:1,workspace:structuredClone(outgoing.workspace)},outgoing};}
test('a conflict-copy archive holds the copies only, whatever images they reference; a version 2 archive from before still restores its images',async()=>{
 const w=workspace('empty'),t=newTask('Invented screenshot task');w.tasks=[t];const a=await image(6),b=await image(7),saved=post(w,t,[a.ref,b.ref],1000),copies=[copy(saved)];
 const archive=await backupRecoveryArchive(copies);
 assert.deepEqual(await decodeBackup(archive),JSON.parse(JSON.stringify({format:'taskandeye-conflict-copies',version:1,copies})));
 const {kept,save}=keeper();assert.deepEqual(await restoreRecoveryArchive(archive,save),copies);assert.equal(kept.size,0);
 const old=await encodeBackup({format:'taskandeye-conflict-copies',version:2,copies,images:{[a.ref.sha256]:{type:'image/png',data:toBase64(a.bytes.data)}}});
 assert.deepEqual(await restoreRecoveryArchive(old,save),copies);assert.deepEqual([...kept.keys()],[a.ref.sha256]);assert.deepEqual(kept.get(a.ref.sha256).data,a.bytes.data);
 const raw=await decodeBackup(old);
 for(const bad of [{...raw,images:{[a.ref.sha256]:{type:'image/png',data:toBase64(png(9))}}},{...raw,images:[]},{...raw,extra:1}])
  await assert.rejects(restoreRecoveryArchive(await encodeBackup(bad),async()=>assert.fail('nothing is kept from a refused archive')),/do not match|not a supported|Invalid image/);
});
test('an export whose images take it past the 64 MiB workspace bound still exports and imports, up to 512 MiB',async()=>{
 const w=workspace('empty'),t=newTask('Invented photo-heavy task');w.tasks=[t];
 const device=new Map();let saved=w;
 for(let m=0;m<6;m++){
  const refs=[];
  for(let i=0;i<10;i++){const data=png(m*10+i+1,1024*1024),ref={sha256:await sha256Hex(data),type:'image/png',bytes:data.length,width:640,height:400};device.set(ref.sha256,{type:'image/png',data});refs.push(ref);}
  saved=post(saved,t,refs,1000+m);
 }
 await assert.rejects(()=>encodeBackup({images:[...device.values()].map(b=>toBase64(b.data))}),/over 64 MiB/,'the workspace bound is unchanged');
 const file=await exportBackup(saved,async sha=>device.get(sha)??null);
 const {kept,save}=keeper(),restored=await (await import('../.test-output/storage.mjs')).restore(file,save);
 assert.equal(restored.tasks.length,1);assert.equal(kept.size,60,'every image comes back');
});

async function photos(w,t,from,count,device){
 for(let i=0;i<count;i+=10){
  const refs=[];
  for(let j=i;j<Math.min(i+10,count);j++){const data=png(from+j,1024*1024),ref={sha256:await sha256Hex(data),type:'image/png',bytes:data.length,width:640,height:400};device.set(ref.sha256,{type:'image/png',data});refs.push(ref);}
  w=post(w,t,refs,1000+from+i);
 }
 return w;
}
test('a workspace with over 64 MiB of images downloads as a small workspace file and images files, and restores whole',async()=>{
 const w=workspace('empty'),t=newTask('Invented photo-heavy task');w.tasks=[t];const device=new Map(),read=async sha=>device.get(sha)??null;
 const saved=await photos(w,t,1,60,device);
 const out=await fullExport(saved,'taskandeye-x',read);assert.equal(out.missing,0);
 const [data,...parts]=out.files;
 assert.equal(data.name,'taskandeye-x.json.gz');assert.ok(data.blob.size<100000,'the workspace file holds no image bytes');
 assert.ok(parts.length>=3);assert.deepEqual(parts.map(p=>p.name),parts.map((_,i)=>`taskandeye-x-images-00${i+1}.json.gz`));
 for(const p of parts)assert.ok(p.blob.size<=MAX_BACKUP_BYTES);
 const kept=keeper();assert.deepEqual(await restoreBackupChain(out.files.map(f=>f.blob).reverse(),kept.save),saved);assert.equal(kept.kept.size,60);
 for(const[sha,b]of device)assert.deepEqual(kept.kept.get(sha).data,b.data);
 // The workspace file alone restores, with no image kept and no error; so does Restore's single-file path.
 const bare=keeper();assert.deepEqual(await restore(data.blob,bare.save),saved);assert.equal(bare.kept.size,0);
 assert.deepEqual(await restoreBackupChain([data.blob],bare.save),saved);assert.equal(bare.kept.size,0);
 // One images file with the workspace file restores the images it holds.
 const some=keeper();await restoreBackupChain([data.blob,parts[0].blob],some.save);assert.ok(some.kept.size>0&&some.kept.size<60);
});
test('every download is complete by itself: a later one alone brings back what an earlier one held, with its images',async()=>{
 const w=workspace('empty'),t=newTask('Invented photo-heavy task');w.tasks=[t];const device=new Map(),read=async sha=>device.get(sha)??null;
 let saved=await photos(w,t,1,3,device);const first=await fullExport(saved,'taskandeye-a',read);
 saved.name='Renamed invented workspace';saved=await photos(saved,t,10,2,device);
 const second=await fullExport(saved,'taskandeye-b',read);
 assert.deepEqual([first,second].map(x=>x.files.map(f=>f.name)),[['taskandeye-a.json.gz','taskandeye-a-images-001.json.gz'],['taskandeye-b.json.gz','taskandeye-b-images-001.json.gz']]);
 assert.deepEqual(await restore(second.files[0].blob,async()=>{}),saved,'the workspace file alone');
 const kept=keeper();assert.deepEqual(await restoreBackupChain(second.files.map(f=>f.blob),kept.save),saved);assert.equal(kept.kept.size,5);
 // An image this device lacks is counted, so the page can say so.
 device.delete([...device.keys()].at(-1));assert.equal((await fullExport(saved,'taskandeye-c',read)).missing,1);
});
test('an images file with a wrong image, a wrong shape or too much text is refused whole',async()=>{
 const w=workspace('empty'),t=newTask('Invented screenshot task');w.tasks=[t];const a=await image(8),saved=post(w,t,[a.ref],1000);
 const out=await fullExport(saved,'taskandeye-x',async()=>a.bytes),good=await decodeBackup(out.files[1].blob);
 for(const bad of [{...good,images:{[a.ref.sha256]:{type:'image/png',data:toBase64(png(9))}}},{...good,extra:1},{...good,version:2}])
  await assert.rejects(restoreBackupChain([out.files[0].blob,await encodeBackup(bad)],async()=>assert.fail('nothing is kept from a refused file')),/Invalid images file|do not match/);
});
