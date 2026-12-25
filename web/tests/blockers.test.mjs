import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask}from'../.test-output/model.mjs';
import{readFile}from'node:fs/promises';
import{neededBy,openBlockers,openStepsRefusal,outlineRelated,titleList}from'../.test-output/blockers.mjs';
import{blockedBy}from'../.test-output/blockers.mjs';
import{setPrerequisite}from'../.test-output/prerequisites.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const H=3600000,M=60000,T=Date.UTC(2026,9,30,17,0);
// Deadline task D (60 min) with steps A (30 min) and B (unknown estimate); A needs X (15 min) first; X needs Y (10 min) first.
function chain(){
 const w=workspace('empty'),d=newTask('Deliver the report'),a=newTask('Write the summary',d.id),b=newTask('Check the figures',d.id),x=newTask('Get the numbers'),y=newTask('Ask finance');
 d.estimate=60;d.hardDeadline=T;a.estimate=30;b.estimate=60;b.estimateDuration='PT0S';x.estimate=15;y.estimate=10;a.dependencies=[x.id];x.dependencies=[y.id];w.tasks=[d,a,b,x,y];w.version=2;w.requiredFeatures=['basic-date-continuity-v1','estimate-duration-v1'];return{w,d,a,b,x,y};
}
test('a blocker is any listed task that is not yet done or abandoned',()=>{
 const{w,d,a,b,x,y}=chain();assert.deepEqual(openBlockers(w,a).map(t=>t.id),[x.id]);assert.deepEqual(openBlockers(w,x).map(t=>t.id),[y.id]);assert.deepEqual(openBlockers(w,d),[]);
 x.state='done';assert.deepEqual(openBlockers(w,a),[]);x.state='dropped';assert.deepEqual(openBlockers(w,a),[]);x.state='blocked';assert.deepEqual(openBlockers(w,a).map(t=>t.id),[x.id]);
 a.dependencies=[x.id,x.id,'missing'];assert.deepEqual(openBlockers(w,a).map(t=>t.id),[x.id],'duplicates and a missing id are ignored');
});
test('a task may not need a task above or below it in the outline first; blockers elsewhere are fine',()=>{
 const{w,d,a,b,x,y}=chain();const deep=newTask('Deep step',a.id);w.tasks.push(deep);
 assert.equal(outlineRelated(w,d.id,deep.id),true);assert.equal(outlineRelated(w,deep.id,d.id),true);assert.equal(outlineRelated(w,a.id,b.id),false);assert.equal(outlineRelated(w,x.id,y.id),false);
 const before=structuredClone(w);
 assert.throws(()=>setPrerequisite(w,d.id,deep.id,true),/own steps can’t block it/);assert.throws(()=>setPrerequisite(w,deep.id,d.id,true),/sits under/);assert.throws(()=>setPrerequisite(w,a.id,d.id,true),/sits under/);
 assert.deepEqual(w,before,'a refused change leaves the input unchanged');
 assert.deepEqual(setPrerequisite(w,b.id,a.id,true).tasks[2].dependencies,[a.id],'siblings may wait for each other');
 assert.throws(()=>setPrerequisite(setPrerequisite(w,b.id,a.id,true),a.id,b.id,true),/neither could ever be finished/,'a cycle through blockers is still refused');
 assert.deepEqual(setPrerequisite(w,a.id,x.id,false).tasks[1].dependencies,[],'removing never needs the outline rule');
});
test('latest start runs backwards through steps and blockers: parent after steps, blocker before blocked, unknown estimate 0',()=>{
 const{w,d,a,b,x,y}=chain(),needed=neededBy(w);
 assert.equal(needed.has(d.id),false,'the deadline task keeps its own deadline');
 // D starts at T-60 min, so both steps must finish then; A starts 30 min earlier, so X must finish by T-90; X takes 15 min, so Y must finish by T-105.
 assert.deepEqual(needed.get(a.id),{at:T-60*M,for:d});assert.deepEqual(needed.get(b.id),{at:T-60*M,for:d});
 assert.deepEqual(needed.get(x.id),{at:T-90*M,for:d});assert.deepEqual(needed.get(y.id),{at:T-105*M,for:d});
 // B's estimate is unknown (PT0S), so a step under B must finish when B does.
 const underB=newTask('Recount',b.id);underB.estimate=5;w.tasks.push(underB);assert.deepEqual(neededBy(w).get(underB.id),{at:T-60*M,for:d});
});
test('a task on several paths keeps the earliest date; only hard deadlines start a path; closed tasks neither pass on nor take a date',()=>{
 const{w,d,a,x,y}=chain(),other=newTask('Board pack'),early=newTask('Earlier deadline');other.hardDeadline=T+10*H;other.estimate=30;other.dependencies=[x.id];early.hardDeadline=T-5*H;early.estimate=15;early.dependencies=[y.id];w.tasks.push(other,early);
 let needed=neededBy(w);assert.deepEqual(needed.get(x.id),{at:T-90*M,for:d},'the report path is earlier than the board pack path');assert.deepEqual(needed.get(y.id),{at:T-5*H-15*M,for:early},'the earlier deadline wins for Y');
 // A due date or a soft target never starts a path.
 const soft=newTask('Soft target'),due=newTask('Due date');soft.softTarget=T-20*H;soft.dependencies=[y.id];due.due=T-20*H;due.dependencies=[y.id];w.tasks.push(soft,due);
 needed=neededBy(w);assert.deepEqual(needed.get(y.id),{at:T-5*H-15*M,for:early});assert.equal(needed.has(soft.id),false);assert.equal(needed.has(due.id),false);
 // A done deadline task passes nothing on; a done blocker takes nothing.
 early.state='done';needed=neededBy(w);assert.deepEqual(needed.get(y.id),{at:T-105*M,for:d});y.state='dropped';assert.equal(neededBy(w).has(y.id),false);
 // A task with its own hard deadline earlier than the derived one keeps its own.
 x.state='open';x.hardDeadline=T-20*H;needed=neededBy(w);assert.equal(needed.has(x.id),false);assert.deepEqual(needed.get(a.id),{at:T-60*M,for:d});
 // A legacy dependency cycle is left without a derived date rather than hanging.
 const p=newTask('P'),q=newTask('Q');p.dependencies=[q.id];q.dependencies=[p.id];p.hardDeadline=T;w.tasks.push(p,q);needed=neededBy(w);assert.equal(needed.has(q.id),false);assert.deepEqual(needed.get(a.id),{at:T-60*M,for:d});
});
test('a 20,000-deep outline and a long blocker chain are settled iteratively',()=>{
 const w=workspace('empty'),root=newTask('Root');root.hardDeadline=T;root.estimate=1;w.tasks=[root];
 let parent=root;for(let i=0;i<20000;i++){const t=newTask('Step '+i,parent.id);t.estimate=1;w.tasks.push(t);parent=t;}
 const needed=neededBy(w);assert.deepEqual(needed.get(parent.id),{at:T-20000*M,for:root});
 let blocked=parent;for(let i=0;i<2000;i++){const t=newTask('Before '+i);t.estimate=1;blocked.dependencies=[t.id];w.tasks.push(t);blocked=t;}
 assert.deepEqual(neededBy(w).get(blocked.id),{at:T-22000*M,for:root});
 assert.equal(outlineRelated(w,root.id,parent.id),true);
});
test('Done is refused while a step is open, naming how many; a step under a done step still counts; closed steps allow it',()=>{
 const{w,d,a,b}=chain();assert.equal(openStepsRefusal(core,w,d.id),'“Deliver the report” still has 2 open steps. Finish or abandon them first.');
 a.state='done';b.state='dropped';assert.equal(openStepsRefusal(core,w,d.id),'');assert.equal(openStepsRefusal(core,w,a.id),'','a task without steps can always be done');
 const under=newTask('Under a done step',a.id);w.tasks.push(under);assert.equal(openStepsRefusal(core,w,d.id),'“Deliver the report” still has 1 open step. Finish or abandon it first.');
 under.countsInRollups=false;assert.equal(openStepsRefusal(core,w,d.id),'','a node that does not count toward progress does not hold its parent open');
});
test('titles read as a plain list',()=>{
 const t=n=>({title:n});assert.equal(titleList([]),'');assert.equal(titleList([t('A')]),'A');assert.equal(titleList([t('A'),t('B')]),'A and B');assert.equal(titleList([t('A'),t('B'),t('C')]),'A, B and C');
});
test('a task says which open tasks it blocks, and a closed one blocks none',()=>{
 const buy=newTask('Buy paint'),shed=newTask('Paint shed'),fence=newTask('Paint fence');shed.dependencies=[buy.id];fence.dependencies=[buy.id];const w={tasks:[buy,shed,fence]};
 assert.deepEqual(blockedBy(w,buy).map(t=>t.title),['Paint shed','Paint fence']);assert.deepEqual(blockedBy(w,shed),[]);
 fence.state='done';assert.deepEqual(blockedBy(w,buy).map(t=>t.title),['Paint shed']);buy.state='dropped';assert.deepEqual(blockedBy(w,buy),[]);
});
