import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspace,validate} from '../.test-output/model.mjs';
import {prepareSync} from '../.test-output/sync.mjs';
import {validateLocal} from '../.test-output/storage.mjs';
import {CONFLICT_HOLD_KEY,conflictHoldKey,differences,loadConflictHold,resolveConflict,saveConflictHold} from '../.test-output/conflicts.mjs';
import {enablePersonalFixture,appendFixtureQuestion,ackIntent} from '../.test-output/personal.mjs';
function preview(){const local=prepareSync({workspace:workspace('demo'),generation:4,dirty:true,syncBound:true,syncVersion:0});const remote={version:1,workspace:structuredClone(local.workspace)};remote.workspace.tasks[1].context='service text';local.workspace.tasks[1].context='my latest text';return {device:local,remote};}
test('comparison omits identical fields and shows actual changed values only',()=>{const p=preview();const diff=differences(p);assert.equal(diff.length,1);assert.match(diff[0].label,/context/);assert.match(diff[0].device,/my latest text/);assert.match(diff[0].remote,/service text/);p.remote.workspace=structuredClone(p.device.workspace);assert.deepEqual(differences(p),[]);});
test('when a field was last edited is no difference of its own',()=>{const p=preview();p.device.workspace.tasks[1].edited={context:2};p.remote.workspace.tasks[1].edited={context:1};assert.deepEqual(differences(p).map(d=>d.label.split(': ')[1]),['context']);});
test('keep-local saves both candidates and replaces old ID against inspected revision',()=>{const p=preview();const r=resolveConflict(p.device,p,p.remote,'local',1000);assert.equal(r.workspace.tasks[1].context,'my latest text');assert.equal(r.recoveries.length,1);assert.deepEqual(r.recoveries[0].device,p.device.workspace);assert.deepEqual(r.recoveries[0].remote,p.remote);assert.deepEqual(r.recoveries[0].outgoing,p.device.outgoing);assert.notEqual(r.outgoing.operationId,p.device.outgoing.operationId);assert.equal(r.outgoing.baseVersion,1);assert.equal(r.dirty,true);assert.deepEqual(validateLocal(JSON.parse(JSON.stringify(r))),r);});
test('use-service preserves displaced local edits and outgoing; does not enqueue a write',()=>{const p=preview();const r=resolveConflict(p.device,p,p.remote,'remote');assert.deepEqual(r.workspace,p.remote.workspace);assert.equal(r.dirty,false);assert.equal(r.outgoing,null);assert.deepEqual(r.recoveries[0].device,p.device.workspace);assert.deepEqual(r.recoveries[0].outgoing,p.device.outgoing);assert.deepEqual(validateLocal(r),r);});
test('local edits and remote revision/content changes invalidate preview before resolution',()=>{const p=preview();assert.throws(()=>resolveConflict({...p.device,generation:5},p,p.remote,'remote'),/Local edits changed/);assert.throws(()=>resolveConflict(p.device,p,{...p.remote,version:2},'local'),/service changed/);const changed=structuredClone(p.remote);changed.workspace.name='other';assert.throws(()=>resolveConflict(p.device,p,changed,'remote'),/service changed/);assert.equal(p.device.recoveries,undefined);});
test('lost-response identical snapshot can reconcile to service without another operation',()=>{const p=preview();p.remote.workspace=structuredClone(p.device.outgoing.workspace);const r=resolveConflict(p.device,p,p.remote,'remote');assert.equal(r.outgoing,null);assert.equal(r.syncVersion,1);assert.deepEqual(r.recoveries[0].device,p.device.workspace);});
test('prior recovery copies survive repeated resolution and malformed copies fail closed',()=>{const p=preview();const first=resolveConflict(p.device,p,p.remote,'local');first.generation++;const next={device:first,remote:{version:2,workspace:structuredClone(first.workspace)}};const second=resolveConflict(first,next,next.remote,'remote');assert.equal(second.recoveries.length,2);assert.deepEqual(second.recoveries[0],first.recoveries[0]);const bad=structuredClone(second);bad.recoveries[0].remote.workspace.id='wrong';assert.throws(()=>validateLocal(bad));});
const identical=()=>{const p=preview();p.remote.workspace=structuredClone(p.device.workspace);return p;};
test('task archive and assignment fields are compared',()=>{
  for(const [field,value] of [['archivedAt',7],['assignedActorId','h'],['assignedActorId',null]]){const p=identical();const t=p.remote.workspace.tasks[0];t[field]=value;const diff=differences(p);assert.equal(diff.length,1,field);assert.equal(diff[0].label,`${t.title}: ${field}`);}
});
test('personal actor bindings and message acknowledgments are compared',()=>{
  const p=identical();enablePersonalFixture(p.device.workspace);enablePersonalFixture(p.remote.workspace);
  let diff=differences(p);assert.equal(diff.length,1);assert.equal(diff[0].label,'Personal actor bindings');
  p.remote.workspace.personal=structuredClone(p.device.workspace.personal);assert.deepEqual(differences(p),[]);
  const m=appendFixtureQuestion(p.device.workspace,p.device.workspace.tasks[1].id,'Question?',10);p.remote.workspace.messages=structuredClone(p.device.workspace.messages);
  p.device.workspace.personalAcks=[{...ackIntent(p.device.workspace,m,'read'),at:11}];
  diff=differences(p);assert.equal(diff.length,1);assert.equal(diff[0].label,'Message acknowledgments');assert.equal(diff[0].remote,'(not present)');
});
test('the beta comparison never shows raw data or an id',async()=>{
  const {build}=await import('esbuild'),{readFile}=await import('node:fs/promises'),{fileURLToPath}=await import('node:url');
  const kernel=JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'));
  const bundled=await build({entryPoints:[fileURLToPath(new URL('../src/conflicts.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'neutral',target:'es2022',define:{TASKANDEYE_LINK_KERNEL_BASE64:kernel,'globalThis.TASKANDEYE_BETA':'true','globalThis.TASKANDEYE_HOSTED':'true'}});
  const beta=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
  const p=preview(),here=p.device.workspace,there=p.remote.workspace,[a,b,c]=here.tasks;
  there.tasks=there.tasks.filter(t=>t.id!==c.id);
  there.tasks.find(t=>t.id===b.id).dependencies=[a.id];there.tasks.find(t=>t.id===b.id).tags=['invented','tags'];
  there.messages=[{id:crypto.randomUUID(),taskId:a.id,author:'local',model:null,createdAt:1,text:'Invented',replyTo:null}];
  there.readMarks=[{who:'local',taskId:a.id,at:1}];there.folds=[{taskId:a.id,open:true,at:1}];
  const diff=beta.differences(p);
  assert.ok(diff.length>=5);
  for(const d of diff)for(const v of [d.device,d.remote])assert.doesNotMatch(v,/[{[]|"|[0-9a-f]{8}-[0-9a-f]{4}/,`${d.label}: ${v}`);
  const whole=diff.find(d=>d.label===`${c.title}: whole task`);assert.deepEqual([whole.device,whole.remote],['Kept','Deleted']);
  assert.equal(diff.find(d=>d.field==='dependencies').remote,`“${a.title}”`);
  assert.equal(diff.find(d=>d.field==='tags').remote,'invented, tags');
  assert.equal(diff.find(d=>d.label==='Conversation messages').remote,'1 item');
});
test('Decide later keeps only a marker for that conflict on this device, and a newer revision is a new conflict',()=>{
  const p=preview(),store=new Map(),storage=()=>({getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)});
  assert.equal(loadConflictHold(storage),null);
  saveConflictHold(conflictHoldKey(p),storage);
  assert.deepEqual([...store.keys()],[CONFLICT_HOLD_KEY]);
  assert.equal(loadConflictHold(storage),conflictHoldKey(p),'the same conflict is still held after a reload');
  assert.doesNotMatch(store.get(CONFLICT_HOLD_KEY),/service text|my latest text/,'no task text is kept');
  assert.notEqual(conflictHoldKey({...p,remote:{...p.remote,version:p.remote.version+1}}),loadConflictHold(storage),'a newer revision is not held');
  saveConflictHold(null,storage);assert.equal(loadConflictHold(storage),null);
  const blocked=()=>{throw new Error('storage blocked');};
  assert.equal(loadConflictHold(blocked),null);assert.doesNotThrow(()=>saveConflictHold('x',blocked));
});
