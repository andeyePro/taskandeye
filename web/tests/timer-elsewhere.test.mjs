import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const{workspace,newTask,validate,declareFeatures,elapsed,startTimer,stopTimer,countedEntries}=await import('../.test-output/model.mjs');
const{linkTimeDevice}=await import('../.test-output/time-once.mjs');
const{runningElsewhere,coveredByTake,applyTakes,besideTimers}=await import('../.test-output/timer-elsewhere.mjs');
const{mergeStale}=await import('../.test-output/conflicts.mjs');
const{prepareSync}=await import('../.test-output/sync.mjs');
const{keepAway}=await import('../.test-output/away.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const MIN=60000,T0=Date.UTC(2026,10,20,9),at=m=>T0+m*MIN,MAC='invented-mac',OTHER_MAC='invented-other-mac',PHONE='invented-phone',G='invented-connection',G2='invented-other-connection';
function fixture(){
 const w=workspace('empty');for(const t of['Invented kettle','Invented ledger'])w.tasks.push(newTask(t,null,w));
 linkTimeDevice(w,MAC,G,1);linkTimeDevice(w,OTHER_MAC,G2,1);linkTimeDevice(w,PHONE,null,1);declareFeatures(w);return validate(w);
}
const start=(w,task,m,device,carried=true)=>{startTimer(w,core,w.tasks[task].id,device,at(m),carried);declareFeatures(w);};
const stop=(w,m)=>{stopTimer(w,core,at(m));declareFeatures(w);};
const slice=(w,task,a,b,id)=>{w.entries.push({id,taskId:w.tasks[task].id,start:at(a),end:at(b),actor:'agent',source:'time&i',mac:G});declareFeatures(w);};
const take=(w,task,m,id='invented-take')=>({id,gid:G,task:w.tasks[task].id,since:at(m),at:at(m+1)});
const told=(w,gid=G)=>runningElsewhere(w,gid,new Set(w.tasks.map(t=>t.id)));
const totals=(w,now=200)=>w.tasks.map(t=>elapsed(validate(w),t.id,core,at(now))/MIN);
const applied=(w,...takes)=>{const out=structuredClone(w);applyTakes(out,core,takes);declareFeatures(out);return validate(out);};
const merge=(base,mine,theirs)=>mergeStale(prepareSync({workspace:validate(mine),dirty:true,syncVersion:1,syncBound:true,generation:3,base:{version:1,workspace:structuredClone(base)}}),{version:2,workspace:validate(theirs)},new Set(),[],[],at(200),new Set(),[]).workspace;

test('a timer on the phone or on another Mac is told, with who started it; one on this Mac, or on a device not known, is not',()=>{
 for(const[device,mine,other]of[[PHONE,true,true],[OTHER_MAC,true,false],[MAC,false,true],['invented-second-browser',false,false]]){
  const w=fixture(),task=w.tasks[0].id;start(w,0,5,device,false);
  const said={task,since:at(5),pressed:true};
  assert.deepEqual(told(w),mine?said:null,device);assert.deepEqual(told(w,G2),other?said:null,device);
 }
 const second=fixture();linkTimeDevice(second,'invented-second-browser',G,1);start(second,0,5,'invented-second-browser');
 assert.equal(told(second),null,'a second browser on this Mac');assert.notEqual(told(second,G2),null);
 // A Time&I connected and not yet named by any browser is told only of a device that is no Mac.
 const w=fixture();start(w,0,5,OTHER_MAC);assert.equal(told(w,'invented-new-connection'),null);
 const phone=fixture();start(phone,0,5,PHONE);assert.deepEqual(told(phone,'invented-new-connection'),{task:phone.tasks[0].id,since:at(5)},'Task&I started it: no "pressed"');
 const unknown=fixture();start(unknown,0,5,PHONE);delete unknown.timer.run;assert.equal(told(unknown),null,'a timer that names no device');
});
test('once it ends the last one is told with its end; one that counts nothing, or on a task not shown, is not',()=>{
 const w=fixture(),[kettle,ledger]=w.tasks.map(t=>t.id);start(w,0,5,PHONE);stop(w,8);
 assert.deepEqual(told(w),{task:kettle,since:at(5),until:at(8)});
 start(w,1,8,MAC);assert.deepEqual(told(w),{task:kettle,since:at(5),until:at(8)},'a timer on this Mac changes nothing it is told');
 start(w,1,20,PHONE,false);assert.deepEqual(told(w),{task:ledger,since:at(20),pressed:true});
 assert.deepEqual(runningElsewhere(w,G,new Set([kettle])),{task:kettle,since:at(5),until:at(8)});
 stop(w,20);assert.equal(told(w).task,kettle);
});

// The phone's automatic timer on the kettle from 0; the Mac's work on the ledger from 30, which Time&I records.
test('taken at once, or after a stop, a new start and a slice: the same end, the same totals, no minute on two tasks',()=>{
 const live=fixture();start(live,0,0,PHONE);const x=take(live,0,30);
 const now=applied(live,x);assert.equal(now.timer,null);assert.deepEqual(totals(now),[30,0]);
 // What follows on the phone and the Mac, with the take landing before all of it, between, or last.
 const steps=[w=>{if(w.timer)stop(w,50);},w=>start(w,1,60,PHONE,false),w=>{stop(w,70);},w=>slice(w,1,30,50,'invented-slice')];
 const ends=[0,1,2,3,4].map(when=>{let w=structuredClone(live);steps.forEach((step,i)=>{if(i===when)w=applied(w,x);step(w);});w=applied(w,x);return w;});
 for(const w of ends){
  assert.deepEqual(totals(w),[30,30]);assert.equal(w.timer,null);
  assert.deepEqual(w.entries.map(e=>[e.taskId===w.tasks[0].id?0:1,(e.start-T0)/MIN,(e.end-T0)/MIN]).sort((a,b)=>a[1]-b[1]||a[2]-b[2]),[[0,0,30],[1,30,50],[1,60,70]]);
  assert.equal(coveredByTake(w,[x]),null,'nothing left to do');assert.deepEqual(applied(w,x),w);
 }
 // Until it arrives the phone has 30 to 50, and the take gives them to the Mac.
 const late=structuredClone(live);stop(late,50);slice(late,1,30,50,'invented-slice');assert.deepEqual(totals(late),[50,0]);assert.deepEqual(totals(applied(late,x)),[30,20]);
});
test('a new timer started since runs on, on that task or another, whenever the take arrives',()=>{
 for(const task of[0,1]){
  const w=fixture();start(w,0,0,PHONE);const x=take(w,0,30);start(w,task,40,PHONE);
  const run=w.timer.run.id,out=applied(w,x);
  assert.equal(out.timer.run.id,run);assert.deepEqual(out.entries.map(e=>(e.end-T0)/MIN),[30]);
 }
 const other=fixture();start(other,1,0,PHONE);assert.equal(coveredByTake(other,[take(other,0,30)]),null,'another task’s timer is left alone');
});
test('it leaves a timer the owner pressed, one from before the mark, one begun at or after it, one ended by then, and one on this Mac',()=>{
 const pressed=fixture();start(pressed,0,0,PHONE,false);const x=take(pressed,0,30);
 assert.equal(coveredByTake(pressed,[x]),null);assert.equal(coveredByTake(pressed,[x],true).start,T0);
 stop(pressed,50);assert.deepEqual(applied(pressed,x),pressed);
 for(const[device,m]of[[PHONE,30],[PHONE,31],[MAC,0],['invented-second-browser',0]]){const w=fixture();start(w,0,m,device);assert.equal(coveredByTake(w,[x]),null,`${device} ${m}`);}
 const done=fixture();start(done,0,0,PHONE);stop(done,30);assert.equal(coveredByTake(done,[x]),null);
});
test('a length the owner set himself after the take stands',()=>{
 const w=fixture();start(w,0,0,PHONE);stop(w,60);const x=take(w,0,30);
 const kept=keepAway(w,core,w.entries[0].id,45*MIN,at(61));assert.equal(applied(kept,x).entries[0].end,at(45));
});
test('several takes, in any order: the earliest one in a run ends it',()=>{
 const w=fixture();start(w,0,0,PHONE);const a=take(w,0,30,'invented-a'),b=take(w,0,45,'invented-b');
 for(const list of[[a,b],[b,a]])assert.equal(applied(w,...list).entries[0].end,at(30));
 assert.equal(applied(applied(w,b),a,b).entries[0].end,at(30));
});
test('two devices that both apply it, or one that was offline and stopped the timer later, end alike',()=>{
 const base=fixture();start(base,0,0,PHONE);const x=take(base,0,30),mac=applied(base,x);slice(mac,1,30,50,'invented-slice');
 const phones={'applied it too':w=>applied(w,x),'still running':w=>w,'stopped later':w=>{stop(w,50);return w;},'stopped later, then took it':w=>{stop(w,50);return applied(w,x);},'went on to the ledger':w=>{start(w,1,50,PHONE,false);return w;}};
 for(const[name,does]of Object.entries(phones)){
  const phone=validate(does(structuredClone(base)));
  const both=[merge(base,mac,phone),merge(base,phone,mac)].map(w=>applied(validate(w),x));
  for(const w of both){assert.equal(w.entries.find(e=>e.timerRun&&e.start===T0).end,at(30),name);assert.deepEqual(totals(w,60),name==='went on to the ledger'?[30,30]:[30,20],name);}
  assert.deepEqual(both[0].timer,both[1].timer,name);
  assert.equal(coveredByTake(merge(phone,both[0],both[1]),[x]),null,name);
 }
});

// Time&I on this Mac recorded the ledger; the phone, offline, had an automatic timer on the kettle, which arrives late.
const mins=(w,task)=>countedEntries(w,w.tasks[task].id).filter(e=>e.source==='time&i').map(e=>[(e.start-T0)/MIN,(e.end-T0)/MIN]);
test('an automatic timer on another device has its minutes, whichever arrives first: none counts twice and none is lost',()=>{
 // [slice, what of it counts], beside a run from 20 to 50.
 for(const[[a,b],left]of[[[0,20],[[0,20]]],[[50,60],[[50,60]]],[[10,30],[[10,20]]],[[40,60],[[50,60]]],[[10,60],[[10,20],[50,60]]],[[25,45],[]]]){
  const run=w=>{start(w,0,20,PHONE);stop(w,50);},time=w=>slice(w,1,a,b,'invented-slice'),kept=left.reduce((n,[x,y])=>n+y-x,0);
  for(const steps of[[run,time],[time,run]]){const w=fixture();for(const f of steps)f(w);assert.deepEqual(mins(w,1),left);assert.deepEqual(totals(w),[30,kept],`${a} to ${b}`);}
  const base=fixture(),phone=structuredClone(base),mac=structuredClone(base);run(phone);time(mac);
  for(const w of[merge(base,mac,phone),merge(base,phone,mac)])assert.deepEqual(totals(w),[30,kept]);
 }
});
test('one still running holds from its start until the take, or another timer, ends it; what the owner corrected stands',()=>{
 const w=fixture();slice(w,1,0,60,'invented-slice');start(w,0,20,PHONE);
 assert.deepEqual(mins(w,1),[[0,20]]);assert.deepEqual(totals(w,60),[40,20]);
 const x=take(w,0,40);assert.deepEqual(mins(applied(w,x),1),[[0,20],[40,60]]);assert.deepEqual(totals(applied(w,x)),[20,40]);
 const moved=structuredClone(w);start(moved,0,30,MAC,false);assert.deepEqual(totals(moved,60),[40,20],'then a timer pressed on the Mac');
 const ended=structuredClone(w);stop(ended,50);
 const cut=keepAway(ended,core,ended.entries.find(e=>e.timerRun).id,10*MIN,at(61));assert.deepEqual(totals(cut),[10,50]);assert.deepEqual(totals(applied(cut,x)),[10,50]);
 assert.deepEqual(totals(keepAway(ended,core,ended.entries.find(e=>e.timerRun).id,0,at(61))),[0,60],'deleted');
});
test('on this Mac, or on a device not known to be another, an automatic timer gives way to Time&I as before',()=>{
 for(const device of[MAC,'invented-second-browser']){const w=fixture();start(w,0,20,device);stop(w,50);slice(w,1,10,60,'invented-slice');assert.deepEqual(totals(w),[0,50],device);}
 const two=fixture();start(two,0,20,OTHER_MAC);stop(two,50);slice(two,1,10,60,'invented-slice');assert.deepEqual(totals(two),[30,20],'another Mac');
 two.entries.push({id:'invented-other-slice',taskId:two.tasks[1].id,start:at(30),end:at(40),actor:'agent',source:'time&i',mac:G2});assert.deepEqual(totals(validate(two)),[20,30],'where that Mac’s own Time&I says more, its slice stands');
});
test('what counts of a slice is told as the totals have it, with takes this copy has yet to apply',()=>{
 const w=fixture();start(w,0,20,PHONE);const x=take(w,0,40),span=[at(10),at(60)],said=(...a)=>{const{kept,dropped}=besideTimers(...a);return[kept,dropped].map(l=>l.map(s=>s.map(ms=>(ms-T0)/MIN)));};
 assert.deepEqual(said(w,G,[],span),[[[10,20]],[[20,60]]]);assert.deepEqual(said(w,G,[x],span),[[[10,20],[40,60]],[[20,40]]]);
 stop(w,50);assert.deepEqual(said(w,G,[x],span),[[[10,20],[40,60]],[[20,40]]]);assert.deepEqual(said(w,G2,[],span),[[[10,20],[50,60]],[[20,50]]]);
 assert.equal(w.entries[0].end,at(50),'nothing is changed');
});
