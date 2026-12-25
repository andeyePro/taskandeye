import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const{workspace,newTask,validate,declareFeatures,elapsed,startTimer,stopTimer,countedEntries,runningSpans}=await import('../.test-output/model.mjs');
const{mergeStale}=await import('../.test-output/conflicts.mjs');
const{prepareSync}=await import('../.test-output/sync.mjs');
const{resumesAt}=await import('../.test-output/away.mjs');
const{noteServiceTime,trueNow}=await import('../.test-output/clock.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const MIN=60000,DAY=86400000,T0=Date.UTC(2026,10,20,9),at=m=>T0+m*MIN,MAC='invented-mac',PHONE='invented-phone';
let n=0;
function fixture(){const w=workspace('empty');for(const t of['Invented kettle','Invented ledger','Invented fence'])w.tasks.push(newTask(t,null,w));return validate(w);}
const focus=(w,task,a,b,device,id=`invented-focus-${n++}`)=>{w.entries.push({id,taskId:w.tasks[task].id,start:at(a),end:at(b),source:'focus',device});declareFeatures(w);return id;};
const press=(w,task,a,device)=>{startTimer(w,core,w.tasks[task].id,device,at(a));declareFeatures(w);};
const total=(w,task,now=at(600))=>elapsed(validate(w),w.tasks[task].id,core,now)/MIN;
const totals=(w,now)=>w.tasks.map((_,i)=>total(w,i,now));
const stale=(base,mine)=>prepareSync({workspace:validate(mine),dirty:true,syncVersion:1,syncBound:true,generation:3,base:{version:1,workspace:structuredClone(base)}});
const merge=(base,mine,theirs)=>mergeStale(stale(base,mine),{version:2,workspace:validate(theirs)},new Set(),[],[],T0,new Set(),[]).workspace;
// Merged on either device: the same timer, the same totals, and a copy the app accepts.
function both(base,mac,phone,check,now){
 const [a,b]=[merge(base,mac,phone),merge(base,phone,mac)].map(validate);
 assert.deepEqual(a.timer,b.timer);assert.deepEqual(totals(a,now),totals(b,now));
 for(const w of[a,b]){assert.ok(w.entries.every(e=>e.end>=e.start));check(w);}
}

test('the Mac’s session and the phone’s overlap: the one begun later has those minutes, and nothing counts twice',()=>{
 const w=fixture();focus(w,0,0,22,MAC);focus(w,1,20,40,PHONE);assert.deepEqual(totals(w),[20,20,0]);
 const back=fixture();focus(back,0,0,60,MAC);focus(back,1,20,40,PHONE);assert.deepEqual(totals(back),[40,20,0],'still at work on the Mac afterwards');
 const one=fixture();focus(one,0,0,30,MAC);focus(one,0,10,40,PHONE);assert.deepEqual(totals(one),[40,0,0],'one task on both devices counts once');
 const three=fixture();focus(three,0,0,60,MAC);focus(three,1,10,50,PHONE);focus(three,2,20,30,'invented-tablet');assert.deepEqual(totals(three),[20,30,10]);
});
test('begun at the same millisecond on both devices: the same one has the time, whichever order it is read in',()=>{
 const w=fixture();focus(w,0,0,30,MAC,'invented-a');focus(w,1,0,30,PHONE,'invented-b');
 const other=structuredClone(w);other.entries.reverse();
 assert.deepEqual(totals(w),[0,30,0]);assert.deepEqual(totals(other),[0,30,0]);
});
test('time by hand, one device’s own entries and entries from before devices were named count whole, as before',()=>{
 const w=fixture();focus(w,0,0,30,MAC);w.entries.push({id:'invented-hand',taskId:w.tasks[1].id,start:at(10),end:at(20),source:'manual'},{id:'invented-old',taskId:w.tasks[2].id,start:at(0),end:at(30),source:'focus'});declareFeatures(w);
 focus(w,1,25,35,PHONE);assert.deepEqual(totals(w),[25,20,30]);
 const same=fixture();focus(same,0,0,30,MAC);focus(same,1,10,20,MAC);assert.deepEqual(countedEntries(same,same.tasks[0].id),[same.entries[0]]);
});
test('a running timer gives the minutes another device takes, and never reads as negative',()=>{
 const w=fixture();press(w,0,0,MAC);focus(w,0,10,20,PHONE);
 assert.deepEqual(runningSpans(w,at(30)).map(s=>s.map(x=>(x-T0)/MIN)),[[0,10],[20,30]]);assert.equal(total(w,0,at(30)),30,'one task: once');
 assert.equal(total(w,0,at(-5)),10,'a clock behind the timer’s start');
});
test('a timer on the Mac, then work on the phone while neither could sync: it ends where the phone’s work began',()=>{
 const base=fixture(),mac=structuredClone(base),phone=structuredClone(base);
 press(mac,0,0,MAC);focus(phone,1,20,40,PHONE);focus(phone,2,50,60,PHONE);
 both(base,mac,phone,w=>{assert.equal(w.timer,null);assert.deepEqual(totals(w),[20,20,10]);});
});
test('the phone worked on the timed task itself: the timer runs on and the time counts once',()=>{
 const base=fixture(),mac=structuredClone(base),phone=structuredClone(base);
 press(mac,0,0,MAC);focus(phone,0,20,40,PHONE);
 both(base,mac,phone,w=>{assert.equal(w.timer.startedAt,T0);assert.equal(total(w,0,at(60)),60);},at(60));
});
test('a timer started after the phone’s work, or beside work both had seen, is left running',()=>{
 const base=fixture();focus(base,1,10,20,PHONE);const mac=structuredClone(base),phone=structuredClone(base);
 press(mac,0,0,MAC);focus(phone,2,-5,-1,PHONE);
 both(base,mac,phone,w=>assert.equal(w.timer.startedAt,T0));
});
test('the owner went on at the Mac after the phone’s work: the timer goes on from the end of it; idle there, it does not',()=>{
 const base=fixture(),mac=structuredClone(base),phone=structuredClone(base);
 press(mac,0,0,MAC);focus(phone,1,20,22,PHONE);const run=mac.timer.run.id,w=merge(base,phone,mac),kettle=w.tasks[0].id;
 assert.deepEqual(resumesAt(w,run,at(180),at(181)),{taskId:kettle,at:at(22)});
 assert.equal(resumesAt(w,run,at(5),at(181)),null,'last used before the phone');assert.equal(resumesAt(w,run,null,at(181)),null);
 startTimer(w,core,kettle,MAC,at(22));stopTimer(w,core,at(180));assert.deepEqual(totals(w),[178,2,0],'no minute lost, none twice');
 const stopped=fixture();press(stopped,0,0,MAC);const id=stopped.timer.run.id;stopTimer(stopped,core,at(20));focus(stopped,1,30,40,PHONE);
 assert.equal(resumesAt(stopped,id,at(180),at(181)),null,'a timer stopped by hand stays stopped');
});
test('clocks that disagree make no negative or huge entry',t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 // The phone’s clock is a year ahead: the kettle’s run ends by now, not next year.
 const base=fixture(),mac=structuredClone(base),ahead=structuredClone(base),now=Date.now();
 startTimer(mac,core,mac.tasks[0].id,MAC,now-30*MIN);declareFeatures(mac);startTimer(ahead,core,ahead.tasks[1].id,PHONE,now+365*DAY);declareFeatures(ahead);
 both(base,mac,ahead,w=>{for(const e of w.entries)assert.ok(e.end-e.start<=31*MIN,String(e.end-e.start));});
 const far=structuredClone(base);far.entries.push({id:'invented-far',taskId:far.tasks[1].id,start:now+365*DAY,end:now+365*DAY+MIN,source:'focus',device:PHONE});declareFeatures(far);
 both(base,mac,far,w=>assert.ok(w.timer,'work still to come takes no timer'));
 // A flat clock battery: a run begun “in 2001” on a copy that already holds this month’s work has no known length.
 const recent=fixture();focus(recent,2,0,10,MAC);const old=structuredClone(recent),live=structuredClone(recent);
 startTimer(old,core,old.tasks[1].id,PHONE,Date.UTC(2001,0,1));declareFeatures(old);press(live,0,30,MAC);
 both(recent,live,old,w=>{assert.equal(w.timer.run.ownerDeviceId,MAC);for(const e of w.entries)assert.ok(e.end-e.start<=10*MIN);});
});
test('the service’s clock corrects a device whose own is wrong, and ordinary drift is left alone',()=>{
 const now=Date.now(),near=(x,y)=>Math.abs(x-y)<5000;
 noteServiceTime(new Date(now+20000).toUTCString(),now);assert.ok(near(trueNow(),Date.now()));
 noteServiceTime(new Date(now-365*DAY).toUTCString(),now);assert.ok(near(trueNow(),Date.now()-365*DAY));
 noteServiceTime(null);noteServiceTime('not a date');assert.ok(near(trueNow(),Date.now()-365*DAY));
 noteServiceTime(new Date(now).toUTCString(),now);assert.ok(near(trueNow(),Date.now()));
});
