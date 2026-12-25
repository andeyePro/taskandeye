import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const{workspace,newTask,validate,declareFeatures,elapsed,countedEntries}=await import('../.test-output/model.mjs');
const{materialiseAgentTime}=await import('../.test-output/agent-exchange.mjs');
const{mergeTasks}=await import('../.test-output/task-merge.mjs');
const h=await import('../.test-output/hosted.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const MIN=60000,T0=1_763_719_200_000;
function fixture(){const w=workspace('empty');w.tasks.push(newTask('Invented report',null,w),newTask('Invented other',null,w));return validate(w);}
const focus=(w,id,a,b)=>w.entries.push({id,taskId:w.tasks[0].id,start:T0+a*MIN,end:T0+b*MIN,source:'focus'});
const timeAndI=(w,id,a,b,task=w.tasks[0].id)=>w.entries.push({id,taskId:task,start:T0+a*MIN,end:T0+b*MIN,actor:'agent',source:'time&i'});
const total=w=>{declareFeatures(w);return elapsed(validate(w),w.tasks[0].id,core,T0+600*MIN)/MIN;};

test('Time&I time counts in the task total; another agent’s time does not',()=>{
 const w=fixture();timeAndI(w,'invented-tai',0,30);w.entries.push({id:'invented-agent',taskId:w.tasks[0].id,start:T0,end:T0+45*MIN,actor:'agent'});
 assert.equal(total(w),30);
 timeAndI(w,'invented-tai-other-task',0,10,w.tasks[1].id);assert.equal(total(w),30,'only this task’s');
});
test('where a Time&I entry overlaps a focus entry on the same task, the overlap counts once',()=>{
 const w=fixture();focus(w,'invented-focus',0,10);timeAndI(w,'invented-tai',5,20);
 assert.equal(total(w),20,'0 to 20 minutes, not 25');
 focus(w,'invented-focus-2',12,14);assert.equal(total(w),20,'a focus entry inside it changes nothing');
 timeAndI(w,'invented-tai-again',15,25);assert.equal(total(w),25,'two Time&I entries over the same minutes count once too');
 declareFeatures(w);const pieces=countedEntries(validate(w),w.tasks[0].id).filter(e=>e.source==='time&i').map(e=>[(e.start-T0)/MIN,(e.end-T0)/MIN]);
 assert.deepEqual(pieces,[[5,20],[20,25]],'the focused time gives way, and no minute counts twice');
 assert.equal(validate(w).entries.length,4,'the entries are kept as sent');
});
test('a Time&I entry is an agent entry, declares time-and-i-v1, and a source other agents may not use is refused',()=>{
 const w=fixture();timeAndI(w,'invented-tai',0,5);declareFeatures(w);assert.ok(validate(w).requiredFeatures.includes('time-and-i-v1'));
 const owner=structuredClone(w);delete owner.entries[0].actor;declareFeatures(owner);assert.throws(()=>validate(owner),/Invalid time entry/);
 const other=structuredClone(w);other.entries[0].source='focus';declareFeatures(other);assert.throws(()=>validate(other),/Invalid time entry/);
});
test('record_time with source "time&i" is journalled and applied with it; any other source is refused',()=>{
 const w=fixture();w.personal={version:1,humanId:'human',fixtureId:'fixture'};declareFeatures(w);
 const x={journal:h.emptyJournal(),workspace:validate(w),version:1,now:()=>T0+60*MIN,order:(n=>()=>n++)(0)},c={account:'invented-account',workspace:'ws',id:'grant',root:w.tasks[0].id,personas:['claude']};
 const call=r=>{try{return h.applyAgentCall(x,c,{agent:'claude',action:'record_time',task:w.tasks[0].id,seconds:600,started_at:T0,...r});}catch(e){return{error:e.code??e.message};}};
 assert.equal(call({source:'focus'}).error,'invalid_request');
 const plain=call({request_id:'00000000-0000-4000-8000-000000000001'});assert.equal(plain.source,undefined);
 const sent=call({source:'time&i',request_id:'00000000-0000-4000-8000-000000000002'});assert.equal(sent.source,'time&i');
 const view=h.ownerCall(x,c,{action:'exchange'}).time;
 assert.deepEqual(view.map(r=>r.source),[undefined,'time&i']);
 const applied=validate(w);for(const r of view)assert.ok(materialiseAgentTime(applied,r));declareFeatures(applied);
 assert.deepEqual(applied.entries.map(e=>[e.actor,e.source]),[['agent',undefined],['agent','time&i']]);
 assert.equal(elapsed(validate(applied),w.tasks[0].id,core,T0+600*MIN)/MIN,10,'only Time&I’s ten minutes count');
});
test('time Time&I sends for a task merged into another meanwhile is that one’s, and counts once',()=>{
 const w=fixture(),[from,to]=w.tasks.map(t=>t.id),merged=mergeTasks(w,from,to,T0).workspace,x={journal:h.emptyJournal(),workspace:merged,version:1,now:()=>T0+60*MIN,order:(n=>()=>n++)(0)},c={account:'invented-account',workspace:'ws',id:'grant',root:null,personas:['claude']};
 const send=()=>h.applyAgentCall(x,c,{agent:'claude',action:'record_time',source:'time&i',task:from,seconds:600,started_at:T0,request_id:'00000000-0000-4000-8000-000000000003'});
 assert.equal(send().task,to);assert.deepEqual(send(),send());
 const rows=h.ownerCall(x,c,{action:'exchange'}).time;assert.equal(rows.length,1);assert.ok(materialiseAgentTime(merged,rows[0]));declareFeatures(merged);
 assert.equal(elapsed(validate(merged),to,core,T0+600*MIN)/MIN,10);
});
