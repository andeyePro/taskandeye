import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const result=await build({stdin:{contents:`export * from './src/app/native-batch'; export {newBatchReply,addBatchTarget} from './src/batch-reply'; export {taskLink} from './src/navigation';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},bundle:true,write:false,format:'esm',platform:'node'});
const api=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
const wid='10000000-0000-4000-8000-000000000001',node='20000000-0000-4000-8000-000000000001',message='30000000-0000-4000-8000-000000000001';
const view={workspaceId:wid,view:'invented-target-gate'};
async function setup(phase,recoveryRequired=false){
 let draft=api.addBatchTarget(api.newBatchReply(),{nodeID:node,messageID:message,taskTitle:'Invented <task>',preview:'Earlier "comment"',observedHead:7});
 draft.body='Retained response 🧭';draft.selection={location:4,length:3};
 if(phase==='submitted'){draft.phase=phase;draft.submittedBody=draft.body;}
 const state={workspace:wid,recoveryRequired,...(phase?{draft}:{})},commands=[];
 api.configureNativeBatch(()=>({workspaceId:wid,check(){},current:()=>({version:1,sourceSHA256:'a'.repeat(64)}),async retain(){},async acknowledge(){},async apply(){},async execute(intent){commands.push(intent.method);return {operationId:intent.operationId,stage:'observed-unchanged',outcomeKind:'actual-returned',returnedDTO:state};}}));
 await api.performNativeBatch(view,'batch-state');return {state,commands};
}
test('composing and submitted targets link the exact source without changing the Native plan',async()=>{
 for(const phase of ['composing','submitted']){
  const {state,commands}=await setup(phase),before=structuredClone(state),html=api.nativeBatchComposer(view);
  assert.ok(html.includes(`href="${api.taskLink(wid,node,message)}"`));
  assert.ok(html.includes('aria-label="Open Invented &lt;task&gt;, Earlier &quot;comment&quot;"'));
  assert.equal(html.includes('data-native-remove='),phase==='composing');
  assert.deepEqual(state,before);assert.deepEqual(commands,['batch-state']);
 }
});
test('readonly composer gate forces submitted/recovery and locks retained edits across task selection',async()=>{
 for(const [phase,recoveryRequired,forceBatch] of [[undefined,false,false],['composing',false,false],['submitted',false,true],[undefined,true,true]]){
  await setup(phase,recoveryRequired);
  for(const edit of [false,true]){
   const gate=api.nativeBatchComposerGate({...view,selectedID:'another-invented-task'},edit);
   assert.deepEqual(gate,{forceBatch,switchingLocked:forceBatch||edit});assert.ok(Object.isFrozen(gate));
  }
  assert.deepEqual(api.nativeBatchComposerGate({...view,view:'other-view'}),{forceBatch:false,switchingLocked:false});
 }
});
test('source activation captures unsaved editor text and selection before rerender without a host command',async()=>{
 const {commands}=await setup('composing');
 const editor={value:'',selectionStart:0,selectionEnd:0,setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;},addEventListener(){}},link={addEventListener(type,handler){this[type]=handler;}};
 const previous=globalThis.document;
 globalThis.document={querySelector:()=>editor,getElementById:()=>null,querySelectorAll:selector=>selector==='[data-native-target]'?[link]:[]};
 try{
  api.bindNativeBatch(view,()=>assert.fail('navigation must use router'),error=>{throw error;});
  editor.value='Unsaved e\u0301 🧭';editor.setSelectionRange(2,7);link.click();
  api.bindNativeBatch({...view,selectedID:node},()=>{},error=>{throw error;});
  assert.equal(editor.value,'Unsaved e\u0301 🧭');assert.equal(editor.selectionStart,2);assert.equal(editor.selectionEnd,7);
  assert.deepEqual(commands,['batch-state']);
 }finally{globalThis.document=previous;}
});

test('disconnected Native authority never resolves the live binding during composer rendering',async()=>{
 for(const loadFirst of [false,true]){
  let connected=true,calls=0;
  api.configureNativeBatch(()=>{calls++;if(!connected)throw Error('Synthetic Native account unavailable');return {workspaceId:wid,check(){},current:()=>({version:1,sourceSHA256:'a'.repeat(64)}),async retain(){},async acknowledge(){},async apply(){},async execute(intent){return {operationId:intent.operationId,stage:'observed-unchanged',outcomeKind:'actual-returned',returnedDTO:{workspace:wid,recoveryRequired:true}};}};},()=>connected);
  if(loadFirst)await api.performNativeBatch(view,'batch-state');
  connected=false;const before=calls;
  assert.deepEqual(api.nativeBatchComposerGate(view),{forceBatch:false,switchingLocked:false});
  assert.deepEqual(api.nativeBatchComposerGate(view,true),{forceBatch:false,switchingLocked:true});
  assert.equal(api.nativeBatchComposerForced(view),false);
  assert.match(api.nativeBatchComposer(view),/Check the private account connection for this workspace/);
  api.bindNativeBatch(view,()=>{throw Error('Unexpected render');},()=>{throw Error('Unexpected command');});
  assert.equal(calls,before);
 }
});
