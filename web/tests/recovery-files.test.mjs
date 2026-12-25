// The screen for saved tasks that no longer open (src/app/storage-failure.ts) restores a backup that came as several files, as
// Download makes one after the first: the full file, then only what changed. Invented tasks only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadApp,stubPage} from './helpers/app-module.mjs';
stubPage();
class Node{constructor(tag){this.tag=tag;this.kids=[];}append(...kids){this.kids.push(...kids);}replaceChildren(...kids){this.kids=kids;}setAttribute(){}focus(){}get all(){return [this,...this.kids.flatMap(k=>k.all??[])];}}
document.createElement=tag=>new Node(tag);
const data=new Map(),event=(target,name)=>setTimeout(()=>target[name]?.());
// One record at a time, as replaceInvalid and read ask: each request answers, then the transaction completes.
globalThis.indexedDB={open(){const r={};r.result={close(){},transaction(){const tx={left:0};
 const ask=run=>{const q={};tx.left++;setTimeout(()=>{q.result=run();q.onsuccess?.();if(!--tx.left)event(tx,'oncomplete');});return q;};
 tx.abort=()=>event(tx,'onabort');tx.objectStore=()=>({get:key=>ask(()=>data.get(key)),put:(value,key)=>ask(()=>{data.set(key,value);}),delete:key=>ask(()=>{data.delete(key);})});return tx;}};event(r,'onsuccess');return r;}};
const app=await loadApp(`export {showStorageFailure} from './src/app/storage-failure';export {read,backup,encodeBackup} from './src/storage';export {incrementalBackup} from './src/incremental';export {newTask,workspace} from './src/model';export {readBackupFiles} from './src/app/encrypted-backup';`,['storage-failure','encrypted-backup']);
async function recover(files){
 const broken=app.workspace('demo');broken.tasks[0].title='';data.clear();data.set('active',{workspace:broken,dirty:true,syncVersion:0,syncBound:false,generation:3});
 const container=new Node('div');let opened;const again=new Promise(resolve=>{opened=resolve;});
 app.showStorageFailure(container,await app.read().then(()=>null,e=>e),()=>opened(true));
 const input=container.all.find(n=>n.type==='file');assert.equal(input.multiple,true);input.files=files;await input.onchange();
 return Promise.race([again,Promise.resolve(false)]);
}
test('a full backup and the file of what changed since, chosen together in either order, bring back the later tasks',async()=>{
 globalThis.confirm=()=>true;
 const w=app.workspace('empty');w.tasks.push(app.newTask('Invented first'));const full=await app.backup(w);
 w.tasks.push(app.newTask('Invented later'));const change=await app.incrementalBackup([full],w);
 for(const files of [[full,change],[change,full]]){assert.equal(await recover(files),true);assert.deepEqual((await app.read()).workspace.tasks.map(t=>t.title),['Invented first','Invented later']);}
 assert.equal(await recover([full]),true);assert.deepEqual((await app.read()).workspace.tasks.map(t=>t.title),['Invented first'],'one file restores as before');
});
test('files that do not belong together replace nothing',async()=>{
 globalThis.confirm=()=>true;
 const one=app.workspace('empty'),two=app.workspace('empty');one.tasks.push(app.newTask('Invented one'));two.tasks.push(app.newTask('Invented two'));
 assert.equal(await recover([await app.backup(one),await app.backup(two)]),false);assert.equal(data.get('active').generation,3);
});

const said=files=>app.readBackupFiles(files).then(()=>assert.fail('refused'),e=>e.message);
const DAMAGED='This file is damaged or isn’t a Task&I backup. Nothing was changed.';
test('a damaged, empty, cut-off or wrong file says so, and that nothing was changed',async()=>{
 const w=app.workspace('empty');w.tasks.push(app.newTask('Invented first'));const good=await app.backup(w),bytes=new Uint8Array(await good.arrayBuffer()),plain=JSON.stringify(w);
 const flipped=bytes.slice();flipped[bytes.length>>1]^=255;
 const files={empty:new Blob([]),'cut off':good.slice(0,good.size-20),flipped:new Blob([flipped]),text:new Blob(['Dear diary']),picture:new Blob([new Uint8Array([137,80,78,71,13,10,26,10])]),'other JSON':new Blob(['{"hello":1}']),
  'JSON null':new Blob(['null']),'cut-off JSON':new Blob([plain.slice(0,-30)]),'a broken task':new Blob([JSON.stringify({...w,tasks:[{id:1}]})]),'no tasks at all':new Blob([JSON.stringify({...w,tasks:7})])};
 for(const [name,file] of Object.entries(files))assert.equal(await said([file]),DAMAGED,name);
 assert.equal(await said([good,files.text]),DAMAGED,'one of several');
 assert.match(await said([new Blob([JSON.stringify({...w,version:2,requiredFeatures:['from-the-future-v1']})])]),/made by a newer Task&I/);
});
test('a file with only what changed, or only pictures, names the file it needs beside it',async()=>{
 const w=app.workspace('empty');w.tasks.push(app.newTask('Invented first'));const full=await app.backup(w),steps=[];
 for(const [i,at] of [[1,Date.UTC(2026,11,20,9)],[2,Date.UTC(2026,11,21,9)]]){w.tasks.push(app.newTask('Invented later '+i));steps.push(new File([await app.incrementalBackup([full,...steps],w,at)],`taskandeye-2026-12-2${i-1}-0900-increment-00${i}.json.gz`));}
 assert.match(await said([steps[0]]),/^This file holds only what changed since an earlier download\. Choose it together with the last file made before .*2026.* without “increment” in its name, and any increment files between them\. Nothing was changed\.$/);
 assert.match(await said([steps[1]]),/, and every increment file up to 001\./);
 assert.match(await said(steps),/only what changed/);
 assert.match(await said([full,steps[1]]),/One of these files is missing/);
 assert.deepEqual((await app.readBackupFiles([steps[1],full,steps[0]])).tasks.length,3);
 assert.match(await said([await app.encodeBackup({format:'taskandeye-image-bundle',version:1,images:{}})]),/only the pictures of a backup/);
 assert.match(await said([full,await app.backup(app.workspace('empty'))]),/two separate backups/);
});
