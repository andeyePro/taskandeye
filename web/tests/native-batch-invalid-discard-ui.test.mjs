import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const repository=fileURLToPath(new URL('../../',import.meta.url));

const result=await build({entryPoints:[resolve(repository,'web/src/app/native-batch.ts')],bundle:true,write:false,format:'esm',platform:'browser',plugins:process.env.G2_CANDIDATE_ROOT?[{name:'candidate',setup(b){b.onLoad({filter:/web\/src\/app\/native-batch\.ts$/},async args=>({contents:await readFile(resolve(process.env.G2_CANDIDATE_ROOT,'web/src/app/native-batch.ts'),'utf8'),loader:'ts',resolveDir:resolve(repository,'web/src/app')}));}}]:[]});
const api=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));

test('unreadable discard requires advertised support and cancel dispatches nothing',async()=>{
 const view={workspaceId:'invented-workspace',view:'invented-view'},calls=[];
 let supported=false,state={workspace:view.workspaceId,recoveryRequired:true};
 const binding={workspaceId:view.workspaceId,supports:()=>supported,check(){},current:()=>({version:1,sourceSHA256:'a'.repeat(64)}),retain:async()=>{},acknowledge:async()=>{},apply:async()=>{},execute:async intent=>{calls.push(intent.method);if(intent.method==='batch-discard-invalid')state={...state,recoveryRequired:false};return{stage:'observed-unchanged',operationId:intent.operationId,outcomeKind:'actual-returned',returnedDTO:state};}};
 api.configureNativeBatch(()=>binding);
 await api.performNativeBatch(view,'batch-state');
 assert.doesNotMatch(api.nativeBatchComposer(view),/data-native-batch="batch-discard-invalid"/);
 await assert.rejects(api.createNativeBatchClient(binding).perform('batch-discard-invalid'),/does not support/);
 supported=true;
 assert.match(api.nativeBatchComposer(view),/data-native-batch="batch-discard-invalid"/);
 const button={dataset:{nativeBatch:'batch-discard-invalid'},disabled:false};
 const oldDocument=globalThis.document,oldConfirm=globalThis.confirm;
 let warning='',updated=0;
 globalThis.document={querySelector:()=>null,getElementById:()=>null,querySelectorAll:selector=>selector==='[data-native-batch]'?[button]:[]};
 try{
  globalThis.confirm=text=>{warning=text;return false;};
  api.bindNativeBatch(view,()=>{updated++;},error=>{throw error;});
  button.onclick();
  assert.deepEqual(calls,['batch-state']);
  assert.match(warning,/Saved delivery progress is unreadable/);
  assert.match(warning,/already delivered messages/);
  assert.equal(updated,0);
  globalThis.confirm=()=>true;
  button.onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,['batch-state','batch-discard-invalid']);
  assert.equal(updated,1);
  assert.doesNotMatch(api.nativeBatchComposer(view),/Discard saved batch/);
 }finally{globalThis.document=oldDocument;globalThis.confirm=oldConfirm;}
});
