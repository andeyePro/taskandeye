import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const{workspace,newTask,validate,declareFeatures,elapsed,countedEntries,startTimer,stopTimer}=await import('../.test-output/model.mjs');
const{linkTimeDevice}=await import('../.test-output/time-once.mjs');
const{materialiseAgentTime}=await import('../.test-output/agent-exchange.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{mergeImport}=await import('../.test-output/workspace-import.mjs');
const{timeSlices}=await import('../.test-output/time-view-data.mjs');
const{focusedTime}=await import('../.test-output/focus-time.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const MIN=60000,T0=1_763_719_200_000,END=T0+6000*MIN;
let n=0;
function fixture(tasks=2){const w=workspace('empty');for(let i=0;i<tasks;i++)w.tasks.push(newTask(`Invented ${i}`,null,w));return validate(w);}
const put=(w,task,a,b,extra)=>{const e={id:`invented-${n++}`,taskId:w.tasks[task].id,start:T0+a*MIN,end:T0+b*MIN,...extra};w.entries.push(e);return e;};
const tai=(w,task,a,b,mac)=>put(w,task,a,b,{actor:'agent',source:'time&i',...(mac?{mac}:{})});
const focus=(w,task,a,b,device)=>put(w,task,a,b,{source:'focus',...(device?{device}:{})});
const run=(w,task,a,b,device,carried)=>{startTimer(w,core,w.tasks[task].id,device,T0+a*MIN,carried);if(b!==null)stopTimer(w,core,T0+b*MIN);};
const total=(w,task,now=END)=>{const x=structuredClone(w);declareFeatures(x);return elapsed(validate(x),x.tasks[task].id,core,now)/MIN;};
const pieces=(w,task,keep=()=>true)=>countedEntries(w,w.tasks[task].id).filter(keep).map(e=>[(e.start-T0)/MIN,(e.end-T0)/MIN]);

test('Time&I gives way to time by hand, a pressed timer, an unmarked run and a plain entry, on another task too',()=>{
 for(const [what,add]of[['by hand',w=>put(w,0,10,20,{source:'manual'})],['a plain entry',w=>put(w,0,10,20,{})],['a pressed timer',w=>run(w,0,10,20,'browser-a')],['My next task’s',w=>put(w,0,10,20,{source:'next'})]]){
  const w=fixture();add(w);tai(w,1,0,30,'mac-1');
  assert.deepEqual([total(w,0),total(w,1)],[10,20],what);assert.deepEqual(pieces(w,1),[[0,10],[20,30]],what);
 }
 const w=fixture();run(w,0,20,null,'browser-a');tai(w,1,0,30,'mac-1');
 assert.deepEqual([total(w,0,T0+40*MIN),total(w,1)],[20,20],'a pressed timer still running holds everything from its start');
});
test('focused time and a carried run give way to Time&I on any task, and what is left of each still counts',()=>{
 const w=fixture();focus(w,0,0,30);tai(w,1,10,20,'mac-1');
 assert.deepEqual([total(w,0),total(w,1)],[20,10]);assert.deepEqual(pieces(w,0),[[0,10],[20,30]]);
 const c=fixture();run(c,0,0,30,'browser-a',true);tai(c,1,10,40,'mac-1');
 assert.deepEqual([total(c,0),total(c,1)],[10,30]);
 const same=fixture();focus(same,0,0,30);tai(same,0,10,40,'mac-1');assert.equal(total(same,0),40,'one task: the union, as before');
 assert.equal(focusedTime(same,same.tasks[0].id)/MIN,10,'and the focused part is what still counts as focused');
 const live=fixture();run(live,0,0,null,'browser-a',true);tai(live,1,10,20,'mac-1');
 assert.equal(total(live,0,T0+30*MIN),20,'a carried run still counting');assert.equal(total(live,0,T0+20*MIN),10,'its live part held to its end');
 assert.deepEqual(timeSlices(live,T0+30*MIN).filter(s=>s.live).map(s=>[(s.start-T0)/MIN,(s.end-T0)/MIN]),[[0,10],[20,30]]);
});
test('automatic counting on another device stands: only the same Mac’s gives way',()=>{
 const w=fixture();
 focus(w,0,0,30,'browser-a');tai(w,1,0,30,'mac-1');assert.deepEqual([total(w,0),total(w,1)],[0,30],'a browser that says nothing may be on that Mac');
 linkTimeDevice(w,'browser-a','mac-1',1);assert.deepEqual([total(w,0),total(w,1)],[0,30],'the same Mac');
 const phone=fixture();focus(phone,0,0,30,'phone');tai(phone,1,0,30,'mac-1');linkTimeDevice(phone,'phone',null,1);
 assert.deepEqual([total(phone,0),total(phone,1)],[30,30],'a phone in use while the Mac was');
 const two=fixture();focus(two,0,0,30,'browser-b');tai(two,1,0,30,'mac-1');linkTimeDevice(two,'browser-a','mac-1',1);linkTimeDevice(two,'browser-b','mac-2',1);
 assert.deepEqual([total(two,0),total(two,1)],[30,30],'two Macs, each with its own Time&I');
 tai(two,1,40,50);focus(two,0,40,50,'browser-b');assert.deepEqual([total(two,0),total(two,1)],[30,40],'a Time&I entry that names no Mac counts, the focus under it does not');
});
test('Time&I reconnected on one Mac, and a second browser there, are still that Mac',()=>{
 const w=fixture();linkTimeDevice(w,'browser-a','mac-1',1);linkTimeDevice(w,'browser-b','mac-1',1);linkTimeDevice(w,'browser-a','mac-1b',2);linkTimeDevice(w,'browser-c','mac-2',1);
 assert.deepEqual(w.timeDevices.find(r=>r.device==='browser-a').macs,['mac-1','mac-1b']);
 focus(w,0,0,10,'browser-b');focus(w,0,20,30,'browser-c');tai(w,1,0,30,'mac-1b');
 assert.deepEqual([total(w,0),total(w,1)],[10,30],'browser-b was only ever linked to the first connection');
 assert.equal(linkTimeDevice(w,'browser-a','mac-1b',9),false,'said once');
});
test('one task on two devices counts once: the other device’s automatic count stands',()=>{
 for(const add of[w=>focus(w,0,10,20,'phone'),w=>run(w,0,10,20,'phone',true)]){const w=fixture();linkTimeDevice(w,'phone',null,1);add(w);tai(w,0,0,30,'mac-1');assert.equal(total(w,0),30);assert.deepEqual(pieces(w,0,e=>e.source==='time&i'),[[0,10],[20,30]]);}
});
test('focus under time by hand still counts whole where Time&I counts nothing there',()=>{
 const w=fixture(3);put(w,0,0,10,{source:'manual'});focus(w,1,0,20);tai(w,2,0,20,'mac-1');
 assert.deepEqual([total(w,0),total(w,1),total(w,2)],[10,10,10],'the first ten minutes are the owner’s two entries, as today; the next ten are Time&I’s');
});

const before=(entries,id)=>entries.filter(e=>e.taskId===id&&e.actor===undefined);
const random=seed=>()=>{seed=seed*1103515245+12345&0x7fffffff;return seed/0x7fffffff;};
test('with no Time&I entry nothing changes by a millisecond, whatever overlaps',()=>{
 const r=random(7);
 for(let round=0;round<60;round++){
  const w=fixture(4);linkTimeDevice(w,'browser-a','mac-1',1);
  for(let i=0;i<40;i++){
   const task=Math.floor(r()*4),a=Math.floor(r()*500*MIN),b=a+Math.floor(r()*60*MIN),kind=Math.floor(r()*6),e={id:`r-${round}-${i}`,taskId:w.tasks[task].id,start:T0+a,end:T0+b};
   if(kind<4)w.entries.push({...e,...[{},{source:'manual'},{source:'focus'},{source:'focus',device:'browser-a'}][kind]});
   else if(kind===4)w.entries.push({...e,actor:'agent'});
   else{startTimer(w,core,e.taskId,'browser-a',e.start,r()<.5);stopTimer(w,core,e.end);}
  }
  if(r()<.5)startTimer(w,core,w.tasks[0].id,'browser-a',T0+490*MIN,r()<.5);
  const now=T0+700*MIN;
  for(const t of w.tasks){
   const was=before(w.entries,t.id);assert.deepEqual(countedEntries(w,t.id),was);
   assert.equal(elapsed(w,t.id,core,now),was.reduce((s,e)=>s+e.end-e.start,0)+(w.timer?.taskId===t.id?now-w.timer.startedAt:0));
  }
 }
});
test('with Time&I entries no minute of the Mac’s automatic counting is counted beside one of them, and nothing stored changes',()=>{
 const r=random(11);
 for(let round=0;round<40;round++){
  const w=fixture(4);
  for(let i=0;i<30;i++){const task=Math.floor(r()*4),a=Math.floor(r()*300),b=a+1+Math.floor(r()*40);[()=>focus(w,task,a,b,'browser-a'),()=>tai(w,task,a,b,'mac-1'),()=>put(w,task,a,b,{source:'manual'}),()=>run(w,task,a,b,'browser-a',true),()=>run(w,task,a,b,'browser-a')][i%5]();}
  const stored=JSON.stringify(w),counted=w.tasks.flatMap(t=>countedEntries(w,t.id)),at=m=>counted.filter(e=>e.start<=T0+m*MIN&&e.end>T0+m*MIN);
  for(let m=0;m<340;m++){
   const here=at(m),t=here.filter(e=>e.source==='time&i'),raw=w.entries.filter(e=>e.start<=T0+m*MIN&&e.end>T0+m*MIN);
   const auto=e=>e.source==='focus'||e.timerRun?.carried,pressed=raw.filter(e=>e.actor===undefined&&!auto(e));
   if(t.length)assert.ok(!here.some(e=>e.actor===undefined),`minute ${m}: Time&I beside an owner entry`);
   if(pressed.length)assert.deepEqual(here.filter(e=>!auto(e)).map(e=>e.id).sort(),pressed.map(e=>e.id).sort());
   else if(raw.some(e=>e.source==='time&i'))assert.ok(t.length>0,`minute ${m}: a minute lost`);
   assert.equal(new Set(t.map(e=>e.taskId)).size,t.length,'once on each task');
  }
  assert.equal(JSON.stringify(w),stored);
 }
});
test('totals follow a change made in place, so the kept answer is never stale',()=>{
 const w=fixture();const f=focus(w,0,0,10);tai(w,1,20,30);
 assert.equal(elapsed(w,w.tasks[0].id,core,END)/MIN,10);f.end+=20*MIN;assert.equal(elapsed(w,w.tasks[0].id,core,END)/MIN,20);
 tai(w,1,0,5);assert.equal(elapsed(w,w.tasks[0].id,core,END)/MIN,15);
 startTimer(w,core,w.tasks[0].id,'browser-a',T0+2*MIN);assert.deepEqual(pieces(w,1),[[0,2]],'a timer pressed since');
});

test('the marks are optional fields that declare time-once-v1; without them nothing new is declared, and wrong ones are refused',()=>{
 const plain=fixture();focus(plain,0,0,10);run(plain,0,20,30,'browser-a');declareFeatures(plain);assert.ok(!validate(plain).requiredFeatures.includes('time-once-v1'));
 for(const add of[w=>focus(w,0,0,10,'browser-a'),w=>tai(w,0,0,10,'mac-1'),w=>run(w,0,0,10,'browser-a',true),w=>run(w,0,0,null,'browser-a',true),w=>linkTimeDevice(w,'browser-a',null,1)]){
  const w=fixture();add(w);assert.throws(()=>validate({...w,version:2,requiredFeatures:['time-log-source-v1']}),/declaration is missing|not supported|Unsupported/);
  declareFeatures(w);assert.ok(validate(w).requiredFeatures.includes('time-once-v1'));
 }
 for(const bad of[w=>put(w,0,0,1,{source:'manual',device:'browser-a'}),w=>focus(w,0,0,1).device='',w=>tai(w,0,0,1).mac=7,w=>put(w,0,0,1,{mac:'mac-1'}),w=>{run(w,0,0,null,'b');w.timer.run.carried=false;},w=>{w.timeDevices=[{device:'a',macs:['m','m'],at:1}];},w=>{w.timeDevices=[{device:'a',macs:[],at:1},{device:'a',macs:[],at:2}];},w=>{w.timeDevices=[{device:'a',macs:[],at:1,name:'x'}];}]){
  const w=fixture();bad(w);declareFeatures(w);assert.throws(()=>validate(w),/Invalid (time entry device|timer run|Time&I devices)/);
 }
});
test('a carried run keeps its mark through its stop, and a pressed one has none',()=>{
 const w=fixture();run(w,0,0,10,'browser-a',true);run(w,0,20,30,'browser-a');declareFeatures(w);
 assert.deepEqual(validate(w).entries.map(e=>e.timerRun.carried),[true,undefined]);assert.deepEqual(w.timerTerminals.map(t=>t.carried),[true,undefined]);
});
test('two devices’ marks merge: each browser’s row by its latest, entries whole, and one slice applied on both is one entry',()=>{
 const base=fixture();put(base,0,900,901,{source:'manual'});declareFeatures(base);const b=validate(base),l=structuredClone(b),r=structuredClone(b);
 linkTimeDevice(l,'browser-a','mac-1',5);focus(l,0,0,30,'browser-a');linkTimeDevice(r,'phone',null,6);focus(r,0,0,30,'phone');
 for(const w of[l,r])materialiseAgentTime(w,{id:'slice',task:w.tasks[1].id,start:T0,end:T0+30*MIN,agent:'timeandi',source:'time&i',gid:'mac-1'});
 for(const w of[l,r])declareFeatures(w);
 const settled=[],{workspace:m,cannot}=mergeWorkspaces(b,validate(l),validate(r),undefined,undefined,[],settled);assert.equal(cannot,undefined);
 assert.deepEqual(settled,[]);assert.deepEqual(m.timeDevices.map(d=>[d.device,d.macs]).sort(),[['browser-a',['mac-1']],['phone',[]]]);
 assert.equal(m.entries.filter(e=>e.id==='slice').length,1);assert.equal(m.entries.find(e=>e.id==='slice').mac,'mac-1');
 assert.deepEqual([total(m,0),total(m,1)],[31,30],'the phone’s half hour stands, the Mac’s own does not');
});
test('an import counts each side by the same rule',()=>{
 const here=fixture();focus(here,0,0,10);declareFeatures(here);
 const backup=structuredClone(here);tai(backup,1,0,10,'mac-1');focus(backup,0,20,40);declareFeatures(backup);
 const{workspace:w,counts}=mergeImport(validate(here),validate(backup));
 assert.equal(counts.timed,2);assert.deepEqual([total(w,0),total(w,1)],[20,10]);
});
test('the Time window’s bars are the pieces that count, and a session still gathering goes on from its saved end',()=>{
 const w=fixture(),f=focus(w,0,0,30);tai(w,1,10,20,'mac-1');
 const slices=timeSlices(w,T0+35*MIN,{focus:{id:f.id,taskId:f.taskId,start:f.start}});
 assert.deepEqual(slices.map(s=>[s.kind,(s.start-T0)/MIN,(s.end-T0)/MIN,!!s.live]),[['focused',0,10,false],['timed',10,20,false],['focused',20,35,true]]);
});
test('forty thousand entries stay quick: every task’s total, over and over',()=>{
 const w=fixture(200),r=random(3);let at=0;
 for(let i=0;i<40000;i++){const task=Math.floor(r()*200),len=5+Math.floor(r()*30);[()=>focus(w,task,at,at+len,'browser-a'),()=>tai(w,task,at+2,at+len+3,'mac-1'),()=>put(w,task,at,at+3,{source:'manual'}),()=>focus(w,task,at,at+len)][i%4]();at+=Math.floor(r()*12);}
 const ids=w.tasks.map(t=>t.id),far=T0+at*MIN+9e8,time=f=>{const s=performance.now();f();return performance.now()-s;};
 const first=time(()=>elapsed(w,ids[0],core,far)),each=time(()=>ids.forEach(id=>elapsed(w,id,core,far)))/ids.length;
 console.log(`40,000 entries: first ${first.toFixed(1)} ms, then ${each.toFixed(2)} ms a task`);
 assert.ok(first<1500&&each<30,`first ${first} ms, each ${each} ms`);
});
