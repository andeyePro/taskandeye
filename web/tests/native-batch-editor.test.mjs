import test from'node:test';
import assert from'node:assert/strict';
import{readFile}from'node:fs/promises';
import{createBatchEditorSession,nativeBatchUnsaved}from'../.test-output/app-native-batch-editor.mjs';
import{configureNativeBatch,performNativeBatch,bindNativeBatch,recoverBatchView,nativeBatchComposer}from'../.test-output/app-native-batch.mjs';
const tick=()=>new Promise(r=>setImmediate(r));
const base=JSON.parse(await readFile(new URL('fixtures/native-batch-composer-foundation.json',import.meta.url))).observations[1].draft;
let counter=0;
function fixture(storage,isAvailable=()=>true){
 const view={workspaceId:'invented-editor',view:'editor-'+(++counter)},draft=structuredClone(base),calls=[],failures=[];
 const state={workspace:view.workspaceId,recoveryRequired:false,draft};
 let unblock,hold=false,renders=0;
 configureNativeBatch(()=>({workspaceId:view.workspaceId,editor:storage,check(){},current:()=>({version:1,sourceSHA256:'a'.repeat(64)}),async retain(){},async execute(intent){calls.push(intent);if(hold){hold=false;await new Promise(r=>unblock=r);}return{operationId:intent.operationId,stage:'published',outcomeKind:'actual-returned',returnedDTO:state};},async apply(){},async acknowledge(){},async recover(){return{stage:'observed-unchanged',outcomeKind:'user-reviewed-observation',returnedDTO:null};}}),isAvailable);
 const events={},editor={value:draft.body,selectionStart:0,selectionEnd:0,readOnly:false,setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;},addEventListener(k,v){events[k]=v;}};
 const save={dataset:{nativeBatch:'batch-update'}},send={dataset:{nativeBatch:'batch-send'}};
 const prior=globalThis.document;globalThis.document={querySelector:()=>editor,getElementById:()=>null,querySelectorAll:s=>s==='[data-native-batch]'?[save,send]:[]};
 return{view,state,draft,calls,failures,editor,events,save,send,get renders(){return renders;},set hold(v){hold=v;},release:()=>unblock(),bind:()=>bindNativeBatch(view,()=>renders++,e=>failures.push(e)),restore:()=>globalThis.document=prior};
}
test('Save Draft ack preserves newer text, selection, same node and focus boundary',async()=>{
 const f=fixture();try{
  await performNativeBatch(f.view,'batch-state');f.calls.length=0;f.bind();
  f.editor.value='old e\u0301';f.editor.oninput();f.hold=true;f.save.onclick();await tick();
  f.editor.value='new e\u0301 😀';f.editor.selectionStart=4;f.editor.selectionEnd=6;f.editor.oninput();f.release();await tick();
  assert.equal(f.calls[0].fields.body,'old e\u0301');assert.equal(f.editor.value,'new e\u0301 😀');assert.equal(f.renders,0);
  f.save.onclick();await tick();assert.equal(f.calls[1].fields.body,'new e\u0301 😀');assert.deepEqual(f.calls[1].fields.selection,{location:4,length:2});
 }finally{f.restore();}
});
test('explicit recovery reset allows Batch state while older held input remains reviewable',async()=>{
 const f=fixture();try{
  await performNativeBatch(f.view,'batch-state');f.bind();f.editor.value='retained unknown e\u0301';f.editor.oninput();
  await recoverBatchView(f.view);await performNativeBatch(f.view,'batch-state');
  delete f.state.draft;await performNativeBatch(f.view,'batch-state');assert.match(nativeBatchComposer(f.view),/retained unknown/);
 }finally{f.restore();}
});
test('shortcut ignores composition, repeat and modifiers; one guarded Send freezes input',async()=>{
 const f=fixture();try{
  await performNativeBatch(f.view,'batch-state');f.calls.length=0;f.bind();f.editor.value='Invented keyboard reply';f.editor.oninput();
  const key=extra=>({key:'Enter',metaKey:true,ctrlKey:false,getModifierState:()=>false,preventDefault(){},...extra});
  for(const extra of [{isComposing:true},{keyCode:229},{defaultPrevented:true},{getModifierState:()=>true},{repeat:true},{altKey:true},{shiftKey:true},{ctrlKey:true},{key:'x'},{metaKey:false}])f.editor.onkeydown(key(extra));
  f.events.compositionstart();f.editor.onkeydown(key({}));assert.equal(f.calls.length,0);f.events.compositionend();
  f.hold=true;f.editor.onkeydown(key({metaKey:false,ctrlKey:true}));f.editor.onkeydown(key({}));await tick();
  assert.equal(f.editor.readOnly,true);f.release();await tick();assert.deepEqual(f.calls.map(c=>c.method),['batch-update','batch-send']);assert.equal(f.editor.readOnly,false);
  assert.match(nativeBatchComposer(f.view),/aria-keyshortcuts="Meta\+Enter Control\+Enter"/);
 }finally{f.restore();}
});
test('MOCK editor backend: reload preserves raw UTF-16; CAS retains other tab and failed local input',async()=>{
 const key='invented-session-'+(++counter);let record={generation:0,workspaceId:'invented',epoch:'a'.repeat(64),editors:[]};
 const storage={key,read:async()=>structuredClone(record),write:async next=>{if(next.generation!==record.generation)throw Error('CAS conflict');record={...structuredClone(next),generation:record.generation+1};return structuredClone(record);}};
 const a=createBatchEditorSession(storage),b=createBatchEditorSession(storage);await a.load();await b.load();
 const raw={batchID:'invented-batch',body:'e\u0301\r\n😀',selection:{location:4,length:2}};
 await a.save(raw);await a.flush();const reloaded=createBatchEditorSession(storage);await reloaded.load();assert.deepEqual(reloaded.get(raw.batchID),raw);
 const other={...raw,batchID:'invented-other-batch',body:'other tab'};await b.save(other);await assert.rejects(b.flush(),/CAS/);assert.deepEqual(record.editors,[raw]);assert.ok([...nativeBatchUnsaved.values()].includes(other));
 await b.retry();assert.deepEqual(record.editors,[raw,other]);
});
test('gone Native batch retains orphan text and permits choosing a fresh reply without reload',async()=>{
 const f=fixture();try{
  await performNativeBatch(f.view,'batch-state');f.bind();f.editor.value='orphan before new reply';f.editor.oninput();
  delete f.state.draft;await performNativeBatch(f.view,'batch-state');await performNativeBatch(f.view,'batch-add',{node:'invented',messageID:'invented'});
  assert.match(nativeBatchComposer(f.view),/orphan before new reply/);
  assert.equal(f.calls.at(-1).method,'batch-add');
 }finally{f.restore();}
});
test('MOCK device write refusal leaves exact input visible and prevents Send dispatch',async()=>{
 const storage={key:'invented-refusal',read:async()=>({generation:0,workspaceId:'invented-editor',epoch:'a'.repeat(64),editors:[]}),write:async()=>{throw Error('Invented quota failure');}};
 const f=fixture(storage);try{
  await performNativeBatch(f.view,'batch-state');f.calls.length=0;f.bind();
  f.editor.value='refused e\u0301 😀';f.editor.selectionStart=8;f.editor.selectionEnd=10;f.editor.oninput();await tick();f.send.onclick();await tick();
  assert.equal(f.calls.length,0);assert.equal(f.failures.length,1);assert.equal(f.editor.value,'refused e\u0301 😀');assert.deepEqual([f.editor.selectionStart,f.editor.selectionEnd],[8,10]);assert.equal(f.renders,0);
  assert.match(nativeBatchComposer(f.view),/Download device Batch text/);
 }finally{f.restore();}
});
test('target change drains frozen text and retains typing arriving during its update response',async()=>{
 const f=fixture();try{
  await performNativeBatch(f.view,'batch-state');f.calls.length=0;f.bind();f.editor.value='before target removal';f.editor.oninput();
  f.hold=true;const changing=performNativeBatch(f.view,'batch-remove',{node:'invented-node',messageID:'invented-comment'});await tick();
  f.editor.value='typed while update response held';f.editor.selectionStart=3;f.editor.selectionEnd=7;f.editor.oninput();f.release();await changing;
  f.save.onclick();await tick();assert.deepEqual(f.calls.map(c=>c.method),['batch-update','batch-remove','batch-update']);
  assert.equal(f.calls[0].fields.body,'before target removal');assert.equal(f.calls[2].fields.body,'typed while update response held');assert.deepEqual(f.calls[2].fields.selection,{location:3,length:4});
 }finally{f.restore();}
});

test('MOCK stale-tab retry keeps another tab\'s version of the same Batch editor beside its own',async()=>{
 const key='invented-conflict-'+(++counter);let record={generation:0,workspaceId:'invented',epoch:'a'.repeat(64),editors:[]};
 const storage={key,read:async()=>structuredClone(record),write:async next=>{if(next.generation!==record.generation)throw Error('CAS conflict');record={...structuredClone(next),generation:record.generation+1};return structuredClone(record);}};
 const a=createBatchEditorSession(storage),b=createBatchEditorSession(storage);await a.load();await b.load();
 const first={batchID:'same-batch',body:'other tab e\u0301\r\n😀',selection:{location:0,length:2}},second={...first,body:'local retained e\u0301'};
 await a.save(first);await a.flush();await b.save(second);await assert.rejects(b.flush(),/CAS conflict/);
 await b.retry();const [other,mine]=record.editors;assert.equal(record.editors.length,2);
 assert.deepEqual({...other,batchID:first.batchID},first);assert.match(other.batchID,/another tab/);assert.deepEqual(mine,second);
 assert.deepEqual(b.get(first.batchID),second);assert.ok(b.all().some(e=>e.batchID===other.batchID),'shown among the earlier editors');assert.ok(![...nativeBatchUnsaved.values()].includes(second));
});

test('disconnected reload renders Batch guidance without constructing an account binding',()=>{
 let bindings=0;configureNativeBatch(()=>{bindings++;throw Error('Account not checked yet');},()=>false);
 const view={workspaceId:'invented-reload',view:'invented-offline'};
 assert.match(nativeBatchComposer(view),/Check the private account connection/);
 assert.doesNotThrow(()=>bindNativeBatch(view,()=>{},()=>{}));assert.equal(bindings,0);
});

test('MOCK checked-account transition keeps the exact persisted and held Batch editor',async()=>{
 let available=true,record={generation:0,workspaceId:'invented-editor',epoch:'a'.repeat(64),editors:[]};
 const storage={key:'invented-reconnect-'+(++counter),read:async()=>structuredClone(record),write:async next=>{record={...structuredClone(next),generation:record.generation+1};return structuredClone(record);}};
 const f=fixture(storage,()=>available);try{
  await performNativeBatch(f.view,'batch-state');f.bind();f.editor.value='Retained e\u0301 😀';f.editor.selectionStart=9;f.editor.selectionEnd=11;f.editor.oninput();await tick();
  const saved=structuredClone(record);available=false;
  assert.match(nativeBatchComposer(f.view),/Check the private account connection/);f.bind();assert.deepEqual(record,saved);
  available=true;await performNativeBatch(f.view,'batch-state');f.bind();
  assert.equal(f.editor.value,'Retained e\u0301 😀');assert.deepEqual([f.editor.selectionStart,f.editor.selectionEnd],[9,11]);assert.deepEqual(record,saved);
 }finally{f.restore();}
});

test('MOCK selection events for an unchanged Native editor do not advance device generation',async()=>{
 let writes=0;const storage={key:'invented-noop-'+(++counter),read:async()=>({generation:0,workspaceId:'invented-editor',epoch:'a'.repeat(64),editors:[]}),write:async record=>{writes++;return {...record,generation:record.generation+1};}};
 const f=fixture(storage);try{
  await performNativeBatch(f.view,'batch-state');f.bind();f.editor.onselect();f.editor.onselect();await tick();assert.equal(writes,0);
  f.events.compositionstart();f.editor.value='Composed e\u0301';f.editor.oninput();await tick();assert.equal(writes,0);
  f.events.compositionend();await tick();assert.equal(writes,1);
 }finally{f.restore();}
});

function deviceStore(editors){
 let record={generation:0,workspaceId:'invented',epoch:'a'.repeat(64),editors:structuredClone(editors)};
 return{key:'invented-session-'+(++counter),read:async()=>structuredClone(record),write:async next=>{record={...structuredClone(next),generation:record.generation+1};return structuredClone(record);}};
}
const copy=(body,from)=>({batchID:base.batchID,body,selection:{location:0,length:0},base:from});
test('a device copy typed against an older Native text is not sent over the newer Native draft',async()=>{
 const f=fixture(deviceStore([copy('older device text','older device text')]));try{
  await performNativeBatch(f.view,'batch-state');f.calls.length=0;f.bind();
  assert.equal(f.editor.value,base.body);f.editor.onkeydown({key:'Enter',metaKey:true,ctrlKey:false,getModifierState:()=>false,preventDefault(){}});await tick();
  assert.deepEqual(f.calls.map(c=>c.method),['batch-send']);
 }finally{f.restore();}
});
test('a device copy typed against the current Native text is kept for Send',async()=>{
 const f=fixture(deviceStore([copy('typed since the last save',base.body)]));try{
  await performNativeBatch(f.view,'batch-state');f.calls.length=0;f.bind();
  assert.equal(f.editor.value,'typed since the last save');
 }finally{f.restore();}
});
test('typing against an older Native text is kept for review, not sent over the newer Native draft',async()=>{
 const f=fixture(deviceStore([copy('typed before it moved','an even older text')]));try{
  await performNativeBatch(f.view,'batch-state');f.bind();
  assert.equal(f.editor.value,base.body);assert.match(nativeBatchComposer(f.view),/typed before it moved/);
 }finally{f.restore();}
});
