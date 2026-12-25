import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,newTask,validate,elapsed,startTimer,stopTimer,declareFeatures,deletableTimeEntry,deleteTimeEntry}from'../.test-output/model.mjs';
import{previewManualTime,appendManualTime}from'../.test-output/manual-time.mjs';
import{completionPreview,applyCompletion}from'../.test-output/completion.mjs';
import{backup,restore}from'../.test-output/storage.mjs';
import{loggedLine,loggedTotalLine}from'../.test-output/time-log.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
function fixture(){const w=workspace('empty');w.tasks=[newTask('First'),newTask('Second')];return w;}
const declared=w=>({...w,version:2,requiredFeatures:['time-log-source-v1']});
test('a logged-time source needs schema version 2 and its feature flag; only next and manual are sources',()=>{
 const entry={id:'e',taskId:fixture().tasks[0].id,start:1,end:2};
 for(const value of['next','manual']){const w=fixture();w.entries=[{...entry,taskId:w.tasks[0].id,source:value}];assert.throws(()=>validate(w),/schema version 2/);assert.throws(()=>validate({...w,version:2,requiredFeatures:['timer-ownership-v1']}),/declaration is missing/);validate(declared(w));
  const running=fixture();running.timer={taskId:running.tasks[0].id,startedAt:5,source:value};assert.throws(()=>validate(running),/schema version 2/);validate(declared(running));}
 for(const bad of['timer','',null,1]){const w=declared(fixture());w.entries=[{...entry,taskId:w.tasks[0].id,source:bad}];assert.throws(()=>validate(w),/Invalid time entry/);const t=declared(fixture());t.timer={taskId:t.tasks[0].id,startedAt:5,source:bad};assert.throws(()=>validate(t),/Invalid running timer/);}
 const unknown=declared(fixture());unknown.entries=[{...entry,taskId:'missing',source:'manual'}];assert.throws(()=>validate(unknown),/Invalid time entry/);
 const negative=declared(fixture());negative.entries=[{...entry,taskId:negative.tasks[0].id,start:9,end:2,source:'manual'}];assert.throws(()=>validate(negative),/Invalid time entry/);
});
test('a timer started on the offered task carries its source onto the recorded entry',()=>{
 const w=fixture(),a=w.tasks[0].id;startTimer(w,core,a,'device',10000);w.timer.source='next';declareFeatures(w);validate(w);
 assert.equal(w.version,2);assert.ok(w.requiredFeatures.includes('time-log-source-v1'));
 stopTimer(w,core,20000);validate(w);
 assert.equal(w.timer,null);assert.equal(w.entries.length,1);assert.deepEqual([w.entries[0].source,w.entries[0].start,w.entries[0].end,w.entries[0].timerRun.ownerDeviceId],['next',10000,20000,'device']);assert.equal(elapsed(w,a,core,30000),10000);
 const plain=fixture();startTimer(plain,core,plain.tasks[0].id,'device',10000);stopTimer(plain,core,20000);assert.equal(plain.entries[0].source,undefined);assert.equal(plain.version,1);
});
test('marking the task done or abandoned stops the next-sourced run and records it',()=>{
 for(const mode of['task','abandon']){const w=fixture(),a=w.tasks[0].id;startTimer(w,core,a,'device',10000);w.timer.source='next';declareFeatures(w);
  const done=applyCompletion(core,w,completionPreview(w,a),mode,70000);validate(done);
  assert.equal(done.timer,null);assert.equal(done.entries.length,1);assert.equal(done.entries[0].source,'next');assert.equal(done.entries[0].end,70000);assert.equal(done.tasks[0].state,mode==='task'?'done':'dropped');assert.equal(elapsed(done,a,core,90000),60000);}
});
test('hand-recorded time carries its source, survives backup and can be deleted; timer runs stay',async()=>{
 const w=fixture(),a=w.tasks[0].id,p=previewManualTime(core,w,a,1000,61000,100000),added=appendManualTime(core,w,p,false,100000);
 assert.equal(added.entries[0].source,'manual');assert.ok(added.requiredFeatures.includes('time-log-source-v1'));assert.deepEqual(await restore(await backup(added)),added);
 assert.equal(deletableTimeEntry(added.entries[0]),true);const removed=deleteTimeEntry(added,added.entries[0].id);validate(removed);assert.deepEqual(removed.entries,[]);assert.ok(removed.requiredFeatures.includes('time-log-source-v1'));
 assert.throws(()=>deleteTimeEntry(added,'missing'),/no longer here/);
 const ran=fixture();startTimer(ran,core,ran.tasks[0].id,'device',10000);stopTimer(ran,core,20000);const before=structuredClone(ran);
 assert.equal(deletableTimeEntry(ran.entries[0]),false);assert.throws(()=>deleteTimeEntry(ran,ran.entries[0].id),/Timer runs stay/);assert.deepEqual(ran,before);
 assert.equal(deletableTimeEntry({id:'n',taskId:a,start:1,end:2,nativeSource:{}}),false);
});
test('the logged line names the estimate only once the log exceeds it',()=>{
 assert.equal(loggedLine(0,false,30),'Nothing logged yet.');
 assert.equal(loggedLine(0,true,30),'Logged 0 min so far, timer running.');
 assert.equal(loggedLine(10*60000,false,null),'Logged 10 min.');
 assert.equal(loggedLine(30*60000,false,30),'Logged 30 min.');
 assert.equal(loggedLine(30*60000+59000,false,30),'Logged 30 min.','under a whole minute over is not called over');
 assert.equal(loggedLine(45*60000+59000,false,30),'Logged 45 min, 15 min over the 30 min estimate.');
 assert.equal(loggedLine(65*60000+30000,true,60),'Logged 1 h 5 min so far, 5 min over the 1 h estimate. Timer running.');
 assert.equal(loggedLine(120*60000,false,90),'Logged 2 h, 30 min over the 1 h 30 min estimate.');
});
test('the beta line names focused time and never counts it against the estimate',()=>{
 const m=60000;
 assert.equal(loggedTotalLine(187*m+44000,187*m+44000,false,15),'Logged 3 h 7 min, all of it focused.');
 assert.equal(loggedTotalLine(0,0,false,15),'Nothing logged yet.');
 assert.equal(loggedTotalLine(10*m,0,false,30),'Logged 10 min.');
 assert.equal(loggedTotalLine(100*m,60*m,false,60),'Logged 1 h 40 min, 1 h of it focused.');
 assert.equal(loggedTotalLine(130*m,90*m,false,15),'40 min away, 25 min over the 15 min estimate. Plus 1 h 30 min focused.');
 assert.equal(loggedTotalLine(20*m,0,true,15),'20 min away so far, 5 min over the 15 min estimate.');
 assert.equal(loggedTotalLine(5*m,2*m,true,null),'Logged 5 min so far, counting after you leave, 2 min of it focused.');
});
