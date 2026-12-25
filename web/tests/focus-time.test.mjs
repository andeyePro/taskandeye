// The focused-time accumulator: what counts as time at the computer, and how it becomes one entry per session.
import{test}from'node:test';import assert from'node:assert/strict';
const{FocusClock,focusedTime,FOCUS_IDLE_MS,FOCUS_FLUSH_MS}=await import('../.test-output/focus-time.mjs');
const{workspace,newTask,validate,declareFeatures}=await import('../.test-output/model.mjs');
const SEC=1000,MIN=60*SEC,T0=1_700_000_000_000;
const here=(taskId,over={})=>({taskId,enabled:true,present:true,timerStart:null,...over});
function rig(){let n=0;const spans=[],clock=new FocusClock(s=>spans.push({...s}),()=>'s'+(++n));return{clock,spans};}
test('time with the task open, the page in front and activity counts, and ends when the page is hidden',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));clock.update(T0+30*SEC,here('a'));assert.deepEqual(spans,[]);
 clock.update(T0+40*SEC,here('a',{present:false}));
 assert.deepEqual(spans,[{id:'s1',taskId:'a',start:T0,end:T0+40*SEC,continued:false}]);
 clock.update(T0+90*SEC,here('a',{present:false}));assert.equal(spans.length,1);
});
test('a lost window focus ends the session the same way, and activity on return starts a new one',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));clock.update(T0+20*SEC,here('a',{present:false}));
 clock.activity(T0+50*SEC,here('a'));clock.update(T0+70*SEC,here('a',{present:false}));
 assert.deepEqual(spans.map(s=>[s.id,s.start-T0,s.end-T0]),[['s1',0,20*SEC],['s2',50*SEC,70*SEC]]);
});
test('two minutes without activity end the session at the idle limit; later activity starts another',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));clock.update(T0+60*SEC,here('a'));clock.activity(T0+80*SEC,here('a'));
 clock.update(T0+80*SEC+FOCUS_IDLE_MS-1,here('a'));assert.deepEqual(spans,[]);
 clock.update(T0+10*MIN,here('a'));
 assert.deepEqual(spans.map(s=>[s.start-T0,s.end-T0]),[[0,80*SEC+FOCUS_IDLE_MS]]);
 clock.update(T0+11*MIN,here('a'));assert.equal(spans.length,1);
 clock.activity(T0+12*MIN,here('a'));clock.update(T0+12*MIN+30*SEC,here('a',{present:false}));
 assert.deepEqual(spans.at(-1),{id:'s2',taskId:'a',start:T0+12*MIN,end:T0+12*MIN+30*SEC,continued:false});
});
test('activity after an unnoticed idle gap closes the old session at the limit, not at the activity',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));clock.activity(T0+30*MIN,here('a'));
 assert.deepEqual(spans.map(s=>[s.start-T0,s.end-T0]),[[0,FOCUS_IDLE_MS]]);
});
test('opening another task ends one session and starts the next, with no overlap',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));clock.update(T0+40*SEC,here('b'));clock.update(T0+100*SEC,here('b',{present:false}));
 assert.deepEqual(spans.map(s=>[s.taskId,s.start-T0,s.end-T0]),[['a',0,40*SEC],['b',40*SEC,100*SEC]]);
});
test('a running timer on the open task wins: the session is cut where the timer began and none counts while it runs',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));clock.update(T0+50*SEC,here('a',{timerStart:T0+45*SEC}));
 assert.deepEqual(spans.map(s=>[s.start-T0,s.end-T0]),[[0,45*SEC]]);
 clock.activity(T0+80*SEC,here('a',{timerStart:T0+45*SEC}));clock.update(T0+8*MIN,here('a',{timerStart:T0+45*SEC}));assert.equal(spans.length,1);
 clock.activity(T0+9*MIN,here('a'));clock.update(T0+9*MIN+20*SEC,here('a',{present:false}));
 assert.deepEqual(spans.at(-1).start,T0+9*MIN);
});
test('a timer on another task does not stop the open task counting',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));clock.update(T0+30*SEC,here('a',{present:false}));assert.equal(spans.length,1);
});
test('the setting off stops counting at once and nothing starts while it is off',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));clock.update(T0+30*SEC,here('a',{enabled:false}));clock.activity(T0+40*SEC,here('a',{enabled:false}));clock.update(T0+90*SEC,here('a',{enabled:false}));
 assert.deepEqual(spans.map(s=>[s.start-T0,s.end-T0]),[[0,30*SEC]]);
});
test('a visit shorter than five seconds is not recorded',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));clock.update(T0+3*SEC,here('b'));clock.update(T0+4*SEC,here('b',{present:false}));assert.deepEqual(spans,[]);
});
test('a long session is saved every five minutes as the same entry, then closed with its last stretch',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));
 for(let t=SEC;t<=11*MIN;t+=SEC){if(t%(90*SEC)===0)clock.activity(T0+t,here('a'));else clock.update(T0+t,here('a'));}
 assert.deepEqual(spans.map(s=>[s.id,s.start-T0,s.end-T0,s.continued]),[['s1',0,FOCUS_FLUSH_MS,false],['s1',0,2*FOCUS_FLUSH_MS,true]]);
 clock.update(T0+11*MIN+10*SEC,here('a',{present:false}));
 assert.deepEqual(spans.at(-1),{id:'s1',taskId:'a',start:T0,end:T0+11*MIN+10*SEC,continued:true});assert.equal(spans.length,3);
});
test('folding the spans into a workspace leaves one focus entry that validates, declares its feature and counts in the total',()=>{
 const w=workspace('empty'),t=newTask('Invented task');w.tasks.push(t);
 const{clock,spans}=rig();clock.activity(T0,here(t.id));for(const m of[1.5,3,4.5,6])clock.activity(T0+m*MIN,here(t.id));clock.update(7*MIN+T0,here(t.id,{present:false}));
 for(const s of spans){const e=w.entries.find(e=>e.id===s.id);if(e)e.end=s.end;else w.entries.push({id:s.id,taskId:s.taskId,start:s.start,end:s.end,source:'focus'});}
 assert.throws(()=>validate(w),/schema version 2/);declareFeatures(w);validate(w);
 assert.ok(w.requiredFeatures.includes('focus-time-v1'));assert.equal(w.entries.length,1);
 assert.equal(focusedTime(w,t.id),7*MIN);assert.equal(focusedTime(w,'other'),0);
});

test('the clock says while a session is open, so the page reads it only then',()=>{
 const spans=[],c=new FocusClock(s=>spans.push(s),()=>'invented-session');
 const on={taskId:'invented-task',enabled:true,present:true,timerStart:null};
 assert.equal(c.open,false);
 c.update(0,{...on,enabled:false});assert.equal(c.open,false,'not logging: nothing to read');
 c.activity(1000,on);assert.equal(c.open,true);
 c.update(1000+FOCUS_IDLE_MS+1,on);assert.equal(c.open,false,'ended by the idle limit');
 c.activity(400000,on);c.update(401000,{...on,present:false});assert.equal(c.open,false,'ended when the page is left');
});

test('a carried session keeps counting while the owner is away, past the idle limit, and ends where it is told',()=>{
 const{clock,spans}=rig();
 clock.activity(T0,here('a'));clock.update(T0+10*SEC,here('a',{present:false,carry:true}));
 clock.update(T0+10*MIN,here('a',{present:false,carry:true}));assert.equal(clock.open,true,'still open while carried');
 assert.deepEqual(spans.map(s=>[s.id,s.start-T0,s.end-T0]),[['s1',0,10*MIN]],'saved as it goes');
 clock.end(T0+30*SEC);assert.equal(clock.open,false);
 assert.deepEqual(spans.map(s=>s.end-T0),[10*MIN],'never ends before what is already saved');
 const two=rig();two.clock.activity(T0,here('a'));two.clock.update(T0+10*SEC,here('a',{present:false,carry:true}));
 two.clock.activity(T0+50*SEC,here('a',{carry:true}));two.clock.update(T0+70*SEC,here('a',{present:false}));
 assert.deepEqual(two.spans.map(s=>[s.start-T0,s.end-T0]),[[0,70*SEC]],'back within the minute: one session');
 const three=rig();three.clock.update(T0,here('a',{present:false,carry:true}));assert.equal(three.clock.open,false,'carrying never starts a session');
 const four=rig();four.clock.activity(T0,here('a'));four.clock.update(T0+10*SEC,here('a',{present:false,carry:true}));four.clock.end(T0+10*SEC);
 assert.deepEqual(four.spans.map(s=>[s.start-T0,s.end-T0]),[[0,10*SEC]],'handed to the timer at the moment the owner left');
});
