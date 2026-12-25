import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const{Presence,RETURN_MS,AWAY_IDLE_MS,IDLE_THRESHOLD_MS,SLEEP_MS,returned,sleptAt,endTimer,keepAway}=await import('../.test-output/away.mjs');
const{workspace,elapsed,validate,startTimer,declareFeatures}=await import('../.test-output/model.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const MIN=60000,T0=1_700_000_000_000;
// One stamp is shared by every tab on the device, as the page's localStorage is.
function tabs(){let stamp=null;const shared={read:()=>stamp,write:at=>{stamp=at;}};return{a:new Presence(shared),b:new Presence(shared)};}
test('a hidden page, back later, says when the owner left; activity without leaving says nothing',()=>{
 const{a}=tabs();a.here(T0+10*MIN);a.left(T0+12*MIN);
 assert.equal(a.here(T0+59*MIN),T0+12*MIN);assert.equal(a.here(T0+59*MIN+1000),null);
});
test('a page in front with no input for five minutes was left at its last input; less is reading',()=>{
 const{a}=tabs();a.here(T0);assert.equal(a.here(T0+AWAY_IDLE_MS-1),null);
 assert.equal(a.here(T0+2*AWAY_IDLE_MS-1),T0+AWAY_IDLE_MS-1);
});
test('activity in another tab means the owner was not away; both tabs quiet counts from the last activity',()=>{
 const{a,b}=tabs();a.left(T0+10*MIN);b.here(T0+30*MIN);b.here(T0+31*MIN);
 assert.equal(a.here(T0+32*MIN),T0+31*MIN,'left when the other tab was last used');
 a.left(T0+42*MIN);b.left(T0+45*MIN);assert.equal(a.here(T0+60*MIN),T0+45*MIN,'the later tab to go quiet');
});
test('idle or a locked screen from the browser counts without the page being hidden; the first report stands',()=>{
 const{a}=tabs();a.here(T0+10*MIN);a.idle(T0+11*MIN-IDLE_THRESHOLD_MS);
 assert.equal(a.here(T0+12*MIN),T0+10*MIN,'not before the last activity');
 a.idle(T0+30*MIN);a.idle(T0+40*MIN);assert.equal(a.here(T0+50*MIN),T0+30*MIN);
});
test('coming back ends a timer only after a minute or more away since it started; a sleeping device stops at its last beat',()=>{
 assert.equal(returned(null,T0,T0+90*MIN),false,'never left');
 assert.equal(returned(T0+10*MIN,T0,T0+10*MIN+RETURN_MS-1),false,'a glance at another app');
 assert.equal(returned(T0+10*MIN,T0,T0+10*MIN+RETURN_MS),true);
 assert.equal(returned(T0-60*MIN,T0,T0+30*1000),false,'another device last used before the timer, picked up at once');
 assert.equal(returned(T0-60*MIN,T0,T0+5*MIN),true,'another device picked up later');
 assert.equal(sleptAt(T0,T0+SLEEP_MS-1),null);assert.equal(sleptAt(T0,T0+SLEEP_MS),T0);assert.equal(sleptAt(null,T0),null);
});
function fixture(){
 const w=workspace('demo'),[,a,b]=w.tasks;w.entries=[];startTimer(w,core,a.id,'invented-device',T0);declareFeatures(w);
 return{w:validate(w),a:a.id,b:b.id};
}
test('ending the timer at the return records one run entry and names it',()=>{
 const{w,a}=fixture(),done=endTimer(w,core,T0+47*MIN);
 assert.equal(done.workspace.timer,null);assert.equal(done.workspace.entries.length,1);
 assert.deepEqual(done.counted,{entryId:done.workspace.entries[0].id,taskId:a,start:T0,end:T0+47*MIN});
 assert.equal(elapsed(done.workspace,a,core,T0+60*MIN),47*MIN);assert.ok(w.timer,'the input is untouched');
 assert.equal(endTimer(done.workspace,core,T0+50*MIN),null,'no timer, nothing to end');
});
test('keeping part lowers the run by an end correction; 0 deletes it; it never goes up; a plain entry changes in place',()=>{
 const{w,a}=fixture(),{workspace:ended,counted}=endTimer(w,core,T0+47*MIN);
 const lower=keepAway(ended,core,counted.entryId,30*MIN,T0+48*MIN);
 assert.equal(elapsed(lower,a,core,T0+60*MIN),30*MIN);
 assert.deepEqual(lower.timerCorrections.map(c=>[c.fromEnd-T0,c.end-T0,c.recoveryId]),[[47*MIN,30*MIN,'away-review:'+counted.entryId]]);
 assert.deepEqual(validate(lower),lower);
 assert.equal(keepAway(lower,core,counted.entryId,90*MIN,T0+49*MIN),null,'raising it is refused as no change');
 const gone=keepAway(lower,core,counted.entryId,0,T0+49*MIN);
 assert.equal(elapsed(gone,a,core,T0+60*MIN),0);assert.equal(gone.timerCorrections.length,2);
 const plain=structuredClone(ended);plain.entries.push({id:'invented-plain',taskId:a,start:T0,end:T0+20*MIN});
 const trimmed=keepAway(validate(plain),core,'invented-plain',5*MIN,T0);assert.equal(trimmed.entries.find(e=>e.id==='invented-plain').end,T0+5*MIN);
 assert.throws(()=>keepAway(ended,core,'no-such-entry',0),/no longer here/);
});
