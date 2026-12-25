import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {configureNativeBatch,performNativeBatch,nativeBatchComposer,bindNativeBatch} from '../.test-output/app-native-batch.mjs';
const observations=JSON.parse(await readFile(new URL('fixtures/native-batch-composer-foundation.json',import.meta.url),'utf8')).observations;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const draft=structuredClone(observations[1].draft),delivery=draft.deliveries[0];
 draft.phase='submitted';draft.submittedBody=draft.body;
 delivery.state={blockedStale:{currentHead:17}};delivery.lastEvidence={staleRefusal:{currentHead:17}};
 const state={workspace:'invented-review',recoveryRequired:false,draft},calls=[],failures=[];
 const view={workspaceId:state.workspace,view:'invented-view',selectedID:delivery.nodeID,visibleHead:23};
 let reject=false;
 configureNativeBatch(()=>({workspaceId:state.workspace,check(){},current:()=>({version:1,sourceSHA256:'a'.repeat(64)}),async retain(){},async execute(intent){calls.push(intent);if(reject)throw Error('Invented unknown outcome');return {operationId:intent.operationId,stage:'published',outcomeKind:'actual-returned',returnedDTO:state};},async apply(){},async acknowledge(){}}));
 const button={dataset:{nativeRebase:delivery.mutationID},disabled:false};
 const oldDocument=globalThis.document;
 globalThis.document={querySelector:()=>null,getElementById:()=>null,querySelectorAll:selector=>selector==='[data-native-rebase]'?[button]:[]};
 const bind=v=>bindNativeBatch(v,()=>{},e=>failures.push(e));
 return {state,draft,delivery,view,calls,failures,button,bind,set reject(value){reject=value;},restore(){globalThis.document=oldDocument;}};
}
test('stale review uses task title and target comment link; capture sends nothing and rebase freezes the visible head',async()=>{
 const f=fixture();try{
  await performNativeBatch(f.view,'batch-state');f.calls.length=0;
  const away=nativeBatchComposer({...f.view,selectedID:'other-task'});
  assert.ok(away.includes(f.draft.targets[0].taskTitle));
  assert.ok(away.includes(encodeURIComponent(JSON.stringify([f.view.workspaceId,f.delivery.nodeID,f.draft.targets[0].messageID]))));
  assert.ok(!away.includes('data-native-rebase='));
  f.bind(f.view);f.button.onclick();assert.equal(f.calls.length,0);
  assert.ok(nativeBatchComposer(f.view).includes("I've reviewed it"));
  f.bind({...f.view,visibleHead:29});f.button.onclick();await tick();
  assert.deepEqual(f.calls.map(c=>[c.method,c.fields]),[['batch-rebase',{mutationID:f.delivery.mutationID,reviewedHead:23}]]);
  assert.ok(!nativeBatchComposer(f.view).includes("I've reviewed it"));
 }finally{f.restore();}
});
test('an unknown rebase outcome clears the review flag and reports failure without retry',async()=>{
 const f=fixture();try{
  await performNativeBatch(f.view,'batch-state');f.calls.length=0;
  f.bind(f.view);f.button.onclick();f.reject=true;f.bind(f.view);f.button.onclick();await tick();
  assert.equal(f.calls.length,1);assert.equal(f.failures.length,1);
  assert.ok(!nativeBatchComposer(f.view).includes("I've reviewed it"));
 }finally{f.restore();}
});
test('missing visible head cannot turn a stale receipt into a reviewed head',async()=>{
 const f=fixture();try{
  await performNativeBatch(f.view,'batch-state');f.calls.length=0;
  f.bind({...f.view,visibleHead:undefined});f.button.onclick();
  assert.equal(f.calls.length,0);assert.ok(!nativeBatchComposer(f.view).includes("I've reviewed it"));
 }finally{f.restore();}
});
test('Native refused Send keeps the same editor and exact decomposed input and selection',async()=>{
 const f=fixture();try{
  const raw='Invented e\u0301 😀\nSecond line';
  f.draft.phase='composing';delete f.draft.submittedBody;f.draft.body='Earlier saved body';f.draft.selection={location:9,length:2};
  f.delivery.state={pending:{}};delete f.delivery.lastEvidence;
  f.state.error={noncanonicalBody:{}};
  await performNativeBatch(f.view,'batch-state');f.calls.length=0;
  const editor={value:raw,selectionStart:9,selectionEnd:11,setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;},addEventListener(){}};
  const send={dataset:{nativeBatch:'batch-send'},disabled:false};let renders=0;
  globalThis.document={querySelector:()=>editor,getElementById:()=>null,querySelectorAll:s=>s==='[data-native-batch]'?[send]:[]};
  bindNativeBatch(f.view,()=>renders++,e=>f.failures.push(e));editor.value=raw;editor.setSelectionRange(9,11);editor.oninput();send.onclick();await tick();
  assert.equal(renders,0);assert.equal(globalThis.document.querySelector(),editor);
  assert.equal(editor.value,raw);assert.deepEqual([editor.selectionStart,editor.selectionEnd],[9,11]);
  assert.equal(f.failures.length,1);assert.match(f.failures[0].message,/decomposed Unicode/);assert.deepEqual(f.calls.map(c=>c.method),['batch-update','batch-send']);
  assert.equal(f.calls[0].fields.body,raw);assert.deepEqual(f.calls[0].fields.selection,{location:9,length:2});
 }finally{f.restore();}
});
test('unsupported preserved draft shows read-only recovery rather than a usable composer',async()=>{
 const f=fixture();try{
  delete f.state.draft;f.state.recoveryRequired=true;
  await performNativeBatch(f.view,'batch-state');
  const html=nativeBatchComposer(f.view);
  assert.ok(html.includes('unsupported or unreadable'));
  assert.ok(html.includes('original source is retained'));
  assert.ok(!html.includes('id="native-batch-editor"'));
  assert.ok(!html.includes('data-native-batch="batch-send"'));
 }finally{f.restore();}
});
