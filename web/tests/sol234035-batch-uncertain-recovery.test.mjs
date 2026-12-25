import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';

const source=new URL('../src/app/batch-reply.ts',import.meta.url).pathname;
const bundled=await build({entryPoints:[source],bundle:true,write:false,format:'esm',platform:'node',plugins:[{
 name:'sol234035-batch-services',setup(builder){
  builder.onResolve({filter:/^\.\/(state|dom)$/},args=>args.importer===source?{path:args.path,namespace:'services'}:undefined);
  builder.onLoad({filter:/.*/,namespace:'services'},args=>({contents:(args.path==='./state'
   ?['commit','local','recoverPreparedWrite','render','saveQueue','selected','selectTask','workspaceView']
   :['error','message','on']).map(name=>`export const ${name}=globalThis.sol234035[${JSON.stringify(name)}];`).join('\n')}));
 }
}]});
const domain=await build({stdin:{contents:`export {workspace,newTask} from './src/model';export {newBatchReply,addBatchTarget,updateBatchReply} from './src/batch-reply';export {setMessageDraft,submitMessageDraft} from './src/conversation';export {batchTaskRevision} from './src/batch-execution';`,resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,format:'esm',platform:'node'});

// Execute real UI handlers and batch mutations; only DOM and persistence are substituted.
test('uncertain batch writes require exact recovery before any further batch mutation',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sol234035-batch-')),previousDocument=globalThis.document,previousConfirm=globalThis.confirm;
 const handlers=new Map(),errors=[],messages=[],local={workspace:{}},view='synthetic-view';let stored,writes=0,readFailure=true,fault,committed;
 globalThis.document={querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null};
 globalThis.confirm=()=>{throw Error('Stop must not ask for consent before recovery');};
 globalThis.sol234035={local,workspaceView:view,saveQueue:Promise.resolve(),selected:null,render:()=>{},selectTask:()=>{},
  on:(id,event,fn)=>handlers.set(id,fn),error:e=>errors.push(e),message:m=>messages.push(m),
  commit:async transform=>{const candidate=transform(structuredClone(local));if(!candidate)return structuredClone(local);writes++;
   if(fault?.(candidate.workspace)){fault=null;if(committed)stored={...structuredClone(candidate),generation:local.generation+1};throw Error('Synthetic lost storage acknowledgment');}
   Object.assign(local,candidate,{generation:local.generation+1});stored=structuredClone(local);return structuredClone(local);
  },
  recoverPreparedWrite:async(v,before,prepared)=>{
   assert.equal(v,view);assert.deepEqual(local,before);if(readFailure)throw Error('Synthetic storage read unavailable');
   if(JSON.stringify(stored)===JSON.stringify({...prepared,generation:before.generation+1})){Object.assign(local,structuredClone(stored));return 'saved';}
   assert.deepEqual(stored,before);return 'absent';
  }
 };
 async function settle(predicate){for(let i=0;i<100;i++){if(predicate())return;await new Promise(resolve=>setImmediate(resolve));}assert.fail('Batch handler did not settle');}
 try{
  await writeFile(join(dir,'batch.mjs'),bundled.outputFiles[0].text);await writeFile(join(dir,'domain.mjs'),domain.outputFiles[0].text);
  const app=await import(pathToFileURL(join(dir,'batch.mjs'))),d=await import(pathToFileURL(join(dir,'domain.mjs')));
  for(const phase of ['prepare','partial','finish'])for(const persisted of [false,true])await t.test(`${phase}: uncertain write ${persisted?'committed':'absent'}`,async()=>{
   const w=d.workspace('empty');w.tasks=[d.newTask('Synthetic first'),d.newTask('Synthetic second')];
   for(const task of w.tasks){d.setMessageDraft(w,task.id,'Synthetic original',null);d.submitMessageDraft(w,task.id,1000);}
   let draft=d.newBatchReply();for(const m of w.messages){draft=d.addBatchTarget(draft,{nodeID:m.taskId,messageID:m.id,taskTitle:w.tasks.find(t=>t.id===m.taskId).title,preview:m.text,observedHead:null});draft.webVersions={...draft.webVersions,[m.taskId]:d.batchTaskRevision(w,m.taskId)};}
   w.batchReply=d.updateBatchReply(draft,'Synthetic batch response',{location:0,length:0});
   Object.assign(local,{workspace:w,generation:0,dirty:false});stored=structuredClone(local);const original=structuredClone(w.messages),ids=draft.deliveries.map(x=>x.expectedMessageID);
   writes=0;errors.length=0;messages.length=0;app.batchWriteRecoveries.clear();readFailure=true;committed=persisted;
   fault=next=>phase==='prepare'?!!next.batchExecution:phase==='partial'?next.batchExecution?.attempts[1]?.state==='saved':!next.batchReply;
   app.bindBatchComposer();handlers.get('batch-send')();await settle(()=>errors.length===1);
   assert.match(errors[0].message,/storage read unavailable/);assert.equal(app.batchWriteRecoveries.size,1);
   const paused=structuredClone(local),pausedStored=structuredClone(stored),pausedWrites=writes;
   const html=app.batchComposer(local.workspace);assert.match(html,/id="batch-recover"/);assert.doesNotMatch(html,/id="batch-send"|id="batch-retry"|id="batch-stop"|id="batch-reply-editor"/);
   // Even handlers retained from an earlier render cannot bypass the recovery barrier.
   handlers.get('batch-retry')();await settle(()=>errors.length===2);assert.match(errors[1].message,/Recover the saved batch/);
   handlers.get('batch-stop')();await settle(()=>errors.length===3);assert.match(errors[2].message,/Recover the saved batch/);
   handlers.get('batch-discard')();await settle(()=>errors.length===4);assert.match(errors[3].message,/Recover the saved batch/);
   const target=original[0];await assert.rejects(app.addConversationBatchTarget(target.taskId,target.id,{revision:target.id,text:target.text},view),/Recover the saved batch/);
   assert.equal(writes,pausedWrites);assert.deepEqual(local,paused);assert.deepEqual(stored,pausedStored);
   handlers.get('batch-recover')();await settle(()=>errors.length===5);assert.equal(app.batchWriteRecoveries.size,1);assert.deepEqual(local,paused);
   readFailure=false;handlers.get('batch-recover')();await settle(()=>app.batchWriteRecoveries.size===0&&messages.length>0);
   if(local.workspace.batchReply){app.bindBatchComposer();handlers.get(local.workspace.batchExecution?'batch-retry':'batch-send')();await settle(()=>!local.workspace.batchReply||errors.length>5);}
   assert.equal(errors.length,5);assert.equal(local.workspace.batchReply,undefined);assert.equal(local.workspace.batchExecution,undefined);
   assert.deepEqual(local.workspace.messages.slice(0,2),original);
   for(let i=0;i<ids.length;i++){const replies=local.workspace.messages.filter(m=>m.id===ids[i]);assert.equal(replies.length,1);assert.equal(replies[0].taskId,w.tasks[i].id);assert.equal(replies[0].author,'local');assert.equal(replies[0].model,null);}
   assert.equal(local.workspace.personalAcks,undefined);assert.deepEqual(stored,local);
  });
 }finally{globalThis.document=previousDocument;globalThis.confirm=previousConfirm;delete globalThis.sol234035;await rm(dir,{recursive:true,force:true});}
});
