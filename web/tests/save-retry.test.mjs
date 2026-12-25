import{test}from'node:test';import assert from'node:assert/strict';import{build}from'esbuild';import{readFile}from'node:fs/promises';
const result=await build({stdin:{contents:`export * from './src/app/state';export {workspace,newTask,validate} from './src/model';export {read,write,SaveConflict,WorkspaceReplaced,StorageStalled,storageTiming} from './src/storage';export {local as held} from './src/app/state';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))},bundle:true,write:false,format:'esm',platform:'node',logLevel:'error',
 plugins:[{name:'no-core',setup(b){b.onResolve({filter:/\/core$/},()=>({path:'core',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const loadCore=async()=>({});',loader:'js'}));}}]});
const tab=n=>import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text+'\n//'+n).toString('base64')),api=await tab('first');
const data=new Map(),fail={next:0};
// As IndexedDB does, a transaction waits for every one opened before it, so no two saves interleave.
let last=Promise.resolve();
globalThis.indexedDB={open(){const r={};setTimeout(()=>{r.result={close(){},transaction(){
 let end;const before=last,tx={pending:0,done:false};last=new Promise(resolve=>{end=resolve;});
 const finish=how=>{if(tx.done)return;tx.done=true;end();setTimeout(()=>how==='abort'?tx.onabort?.():tx.oncomplete?.());},puts=[];
 const ask=run=>{const q={};tx.pending++;void before.then(()=>setTimeout(()=>{if(tx.done)return;q.result=run();if(tx.done)return;q.onsuccess?.();if(--tx.pending===0)setTimeout(()=>{if(tx.done||tx.pending)return;for(const put of puts)put();finish('complete');});}));return q;};
 tx.abort=()=>finish('abort');
 const held=()=>[...data].filter(([k])=>k.startsWith('held-tab:'));
 tx.objectStore=()=>({get:key=>ask(()=>structuredClone(data.get(key))),getAllKeys:()=>ask(()=>held().map(([k])=>k)),getAll:()=>ask(()=>structuredClone(held().map(([,v])=>v))),
  delete:key=>ask(()=>{puts.push(()=>data.delete(key));}),
  put(value,key){const copy=structuredClone(value);return ask(()=>{if(key==='active'&&fail.next>0){fail.next--;tx.error=new DOMException('The quota has been exceeded.','QuotaExceededError');finish('abort');return;}puts.push(()=>data.set(key,copy));});}});
 return tx;}};r.onsuccess?.();});return r;}};
globalThis.IDBKeyRange={bound(){return null;}};
const tick=()=>api.commit(current=>{current.workspace.tasks[0].title='Packed the invented charger';return {...current,dirty:true};});
test('a tab not told that another tab replaced the workspace does not carry on from the replacing record',async()=>{
 data.clear();await api.write({workspace:api.workspace('invented'),dirty:false,syncVersion:0,syncBound:false,generation:0});
 const a=await tab('replacing'),b=await tab('stale');await Promise.all([a.loadState(),b.loadState()]);
 await a.commit(current=>{current.workspace.tasks[0].title='Restored from an invented backup';return {...current,dirty:true};},false,{restoring:true});
 assert.equal(await b.adoptNewerSave(),false,'the record was replaced since this tab read it');
 await b.commit(current=>{current.workspace.tasks[0].title='Stale tab b';return {...current,dirty:true};});
 assert.equal((await api.read()).workspace.tasks[0].title,'Restored from an invented backup');
 assert.deepEqual((await api.read()).recoveries.map(r=>r.device.tasks[0].title),['Stale tab b'],'what tab b had not saved is in Saved conflict copies');
 await b.commit(current=>{current.workspace.tasks[0].context='And more';return {...current,dirty:true};});
 assert.deepEqual((await api.read()).recoveries.map(r=>[r.device.tasks[0].title,r.device.tasks[0].context]),[['Stale tab b','And more']],'in one copy');
 assert.equal(b.saveFailure,null);
 await a.adoptNewerSave();
 await a.commit(current=>{current.workspace.tasks[0].title='Then saved in tab a';return {...current,dirty:true};});
 const c=await tab('after');await c.loadState();await a.commit(current=>{current.workspace.tasks[0].title='Saved in tab a again';return {...current,dirty:true};});
 assert.equal(await c.adoptNewerSave(),true,'a tab that read the replacing record carries on as before');
});
// Another tab saves between this one's read and its write, `times` times over.
const race=(times,change=()=>{})=>{let left=times;return ()=>{if(left<=0)return;left--;const v=structuredClone(data.get('active'));v.generation++;change(v,times-left);data.set('active',v);};};
test('a tab that loses to another ten times over still saves, once',async()=>{
 data.clear();await api.write({workspace:api.workspace('invented'),dirty:false,syncVersion:0,syncBound:false,generation:0});
 const b=await tab('race-b');await b.loadState();
 const other=race(10,(v,n)=>{v.workspace.tasks[1].context='Other tab '+n;});
 await b.commit(current=>{other();current.workspace.tasks[0].title='Lands';return {...current,dirty:true};},true);
 const stored=(await api.read()).workspace;assert.equal(stored.tasks[0].title,'Lands');assert.equal(stored.tasks[1].context,'Other tab 10');assert.equal(b.saveFailure,null);
});
test('a change that never gets in stays on screen, is tried again by itself, and lands with the other tab\'s',async()=>{
 data.clear();await api.write({workspace:api.workspace('invented'),dirty:false,syncVersion:0,syncBound:false,generation:0});
 const b=await tab('busy-b');b.storageTiming.retryEvery=30;await b.loadState();
 const other=race(40,(v,n)=>{v.workspace.tasks[1].context='Other tab '+n;});
 await assert.rejects(b.commit(current=>{other();current.workspace.tasks[0].title='Lands in the end';return {...current,dirty:true};}),e=>e instanceof b.StorageStalled&&/^Not saved yet/.test(e.message)&&!/reload|export/i.test(e.message));
 assert.equal(b.held.workspace.tasks[0].title,'Lands in the end','still on screen');
 for(const end=Date.now()+3000;b.saveFailure&&Date.now()<end;)await new Promise(r=>setTimeout(r,20));
 const stored=(await api.read()).workspace;assert.equal(b.saveFailure,null);assert.equal(stored.tasks[0].title,'Lands in the end');assert.equal(stored.tasks[1].context,'Other tab 40');
});
test('a replacement another tab\'s save came before is refused, so that save is never taken away unseen, and the tab carries on',async()=>{
 globalThis.document={getElementById:()=>null,querySelector:()=>null};
 data.clear();await api.write({workspace:api.workspace('invented'),dirty:false,syncVersion:0,syncBound:false,generation:0});
 const c=await tab('replace-c');await c.loadState();
 race(1,v=>{v.workspace.tasks[1].context='Other tab';})();let tries=0;
 await assert.rejects(c.commit(current=>{tries++;current.workspace.tasks[0].title='Older copy';return {...current,dirty:true};},true,{replaceWorkspace:true,keepView:true}),e=>e instanceof c.SaveConflict);
 assert.equal(tries,1);assert.equal(c.held.workspace.tasks[1].context,'Other tab');assert.equal(c.saveFailure,null);
 race(1)();tries=0;
 const again=()=>c.commit(current=>{tries++;const workspace=c.workspace('invented');workspace.tasks[0].title='Restored';return {...current,workspace,dirty:true};},true,{replaceWorkspace:true});
 await assert.rejects(again(),e=>e instanceof c.SaveConflict);assert.equal(tries,1);assert.equal((await api.read()).workspace.tasks[1].context,'Other tab');
 await again();assert.equal((await api.read()).workspace.tasks[0].title,'Restored');
});
test('a tab told that another replaced the workspace puts its work aside, says so once, and sends nothing on',async()=>{
 globalThis.document={getElementById:()=>null,querySelector:()=>null};
 data.clear();await api.write({workspace:api.workspace('invented'),dirty:false,syncVersion:0,syncBound:false,generation:0});
 const d=await tab('replaced-d');await d.loadState();let told=0;d.onReplacedElsewhere(()=>{told++;});
 fail.next=1;await assert.rejects(d.commit(current=>{current.workspace.tasks[0].title='Failed before';return {...current,dirty:true};}),/quota/);
 const e=await tab('replacing-e');await e.loadState();
 await e.commit(current=>{const workspace=e.workspace('invented');workspace.tasks[0].title='Another workspace';return {...current,workspace,dirty:true};},true,{replaceWorkspace:true});
 d.noteReplacedElsewhere();d.noteReplacedElsewhere();assert.equal(told,1);assert.equal(d.isReplaced(),true);
 assert.equal(await d.keepUnsavedApart(),true);
 let stored=await api.read();assert.equal(stored.workspace.tasks[0].title,'Another workspace');assert.deepEqual(stored.recoveries.map(r=>r.device.tasks[0].title),['Failed before']);
 for(const [change,options] of [[c=>({...c,syncVersion:c.syncVersion+1,syncBound:true}),{}],[c=>({...c,workspace:d.workspace('invented')}),{replaceWorkspace:true}],[c=>{c.workspace.tasks[0].context='An agent';return c;},{agents:true}]])
  await assert.rejects(d.commit(change,true,options),x=>x instanceof d.WorkspaceReplaced);
 stored=await api.read();assert.equal(stored.workspace.tasks[0].title,'Another workspace');assert.equal(stored.recoveries.length,1);
});
test('another tab signing the same workspace in leaves this one saving, its task drafts moved with it; another account is a replacement',async()=>{
 globalThis.document={getElementById:()=>null,querySelector:()=>null};
 data.clear();await api.write({workspace:api.workspace('invented'),dirty:false,syncVersion:0,syncBound:false,generation:0});
 const b=await tab('signed-in-b');await b.loadState();const moved=[];b.setWorkspaceReady(async elsewhere=>{moved.push(elsewhere);});
 race(1,v=>{v.syncScope='invented account';})();
 await b.commit(current=>{current.workspace.tasks[0].title='After signing in elsewhere';return {...current,dirty:true};});
 let stored=await api.read();assert.equal(stored.syncScope,'invented account');assert.equal(stored.workspace.tasks[0].title,'After signing in elsewhere');assert.deepEqual(moved,[true]);
 race(1,v=>{v.syncScope='another account';})();
 await b.commit(current=>{current.workspace.tasks[0].title='On the first account';return {...current,dirty:true};});
 stored=await api.read();assert.equal(b.isReplaced(),true);assert.equal(stored.workspace.tasks[0].title,'After signing in elsewhere');assert.equal(stored.recoveries.at(-1).device.tasks[0].title,'On the first account');
});
test('a change to a task another tab deleted meanwhile brings it back, as a sync does',async()=>{
 data.clear();await api.write({workspace:api.workspace('invented'),dirty:false,syncVersion:0,syncBound:false,generation:0});
 const a=await tab('deletes-a'),b=await tab('edits-b');await Promise.all([a.loadState(),b.loadState()]);
 const w=a.held.workspace,leaf=w.tasks.find(t=>!w.tasks.some(x=>x.parent===t.id||x.dependencies.includes(t.id))).id;
 await a.commit(current=>{current.workspace.tasks=current.workspace.tasks.filter(t=>t.id!==leaf);return {...current,dirty:true};});
 await b.commit(current=>{const t=current.workspace.tasks.find(t=>t.id===leaf);if(!t)throw new Error('This task is no longer available.');t.context='Typed in tab b';return {...current,dirty:true};});
 assert.equal((await api.read()).workspace.tasks.find(t=>t.id===leaf)?.context,'Typed in tab b');assert.equal(b.saveFailure,null);
});
test('work held through the reload into a newer release is put onto what is stored by then, once',async()=>{
 data.clear();await api.write({workspace:api.workspace('invented'),dirty:false,syncVersion:0,syncBound:false,generation:0});
 const a=await tab('older-a');await a.loadState();
 fail.next=1;await assert.rejects(a.commit(current=>{current.workspace.tasks[0].title='Held through the reload';return {...current,dirty:true};}),/quota/);
 race(1,v=>{v.workspace.tasks[1].context='Newer release';})();
 await a.holdUnsaved();const b=await tab('newer-b');await b.loadState();
 const stored=(await api.read()).workspace;assert.equal(stored.tasks[0].title,'Held through the reload');assert.equal(stored.tasks[1].context,'Newer release');
 assert.deepEqual([...data.keys()].filter(k=>k.startsWith('held-tab:')),[]);
});
