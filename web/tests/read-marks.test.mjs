import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask,validate,upgradeWorkspace,assertWorkspaceUpgrade}from'../.test-output/model.mjs';
import{READ_MARK_MS,dropReadMarks,markRead,ReadQueue,nextReadWrite,readBy,readUpTo,validateReadMarks}from'../.test-output/read-marks.mjs';
import{removeCreated}from'../.test-output/agent-exchange.mjs';
import{nextStepToSubtask,undoNextStepSubtask}from'../.test-output/next-step.mjs';
import{mergeWorkspaces}from'../.test-output/merge.mjs';
import{deleteTasks}from'../.test-output/task-delete.mjs';
const ALEX='person:alex';
const two=()=>{const w=workspace('empty'),a=newTask('Invented one'),b=newTask('Invented two');w.tasks.push(a,b);return{w,a:a.id,b:b.id};};
const marked=(w,who,task,at)=>{const x=structuredClone(w);assert.equal(markRead(x,who,task,at),true);return validate(x);};

test('a mark is a reader, a task held here and a time; anything else refuses',()=>{
 const{w,a}=two(),saved=marked(w,'owner',a,1000);
 assert.deepEqual(saved.readMarks,[{who:'owner',taskId:a,at:1000}]);
 for(const bad of[{who:'agent:claude',taskId:a,at:1},{who:'person:',taskId:a,at:1},{who:'person:has space',taskId:a,at:1},{who:'owner',taskId:'missing',at:1},{who:'owner',taskId:a,at:-1},{who:'owner',taskId:a,at:1.5},{who:'owner',taskId:a,at:1,extra:1},{who:'owner',taskId:a},null]){
  const x=structuredClone(saved);x.readMarks=[bad];assert.throws(()=>validate(x),/read mark/i,JSON.stringify(bad));
 }
 const twice=structuredClone(saved);twice.readMarks.push({who:'owner',taskId:a,at:2});assert.throws(()=>validate(twice),/read mark/i);
 const both=marked(saved,ALEX,a,500);assert.equal(both.readMarks.length,2,'each reader has its own mark');
 assert.throws(()=>validateReadMarks({tasks:[],readMarks:{}}),/read marks/i);
});

test('the sender’s ✓ on a message to a person shows once that person’s mark is at or past it, and only for a person other than the sender',()=>{
 const{w,a,b}=two(),sent=1000;
 assert.equal(readBy(w,a,'owner',ALEX,sent),false,'no mark yet');
 const early=marked(w,ALEX,a,sent-1);assert.equal(readBy(early,a,'owner',ALEX,sent),false,'read up to before it');
 const at=marked(early,ALEX,a,sent);assert.equal(readBy(at,a,'owner',ALEX,sent),true,'read up to it');
 assert.equal(readBy(marked(at,ALEX,a,sent+5),a,'owner',ALEX,sent),true,'read past it');
 assert.equal(readBy(at,b,'owner',ALEX,sent),false,'another task’s mark says nothing');
 assert.equal(readBy(at,a,ALEX,'owner',sent),false,'the owner has not read Alex’s message');
 assert.equal(readBy(marked(at,'owner',a,sent),a,ALEX,'owner',sent),true,'until his mark reaches it');
 assert.equal(readBy(marked(w,'owner',a,sent),a,'owner','owner',sent),false,'a note to yourself has no reader');
 assert.equal(readBy(at,a,'owner',undefined,sent),false,'a message to an agent or no one');
});

test('a device writes a task’s mark at most once a minute',()=>{
 assert.equal(nextReadWrite(-Infinity,5000),5000,'the first at once');
 assert.equal(nextReadWrite(5000,5000+10_000),5000+READ_MARK_MS,'the next a minute after the last');
 assert.equal(nextReadWrite(5000,5000+READ_MARK_MS+1),5000+READ_MARK_MS+1);
 assert.equal(READ_MARK_MS,60_000);
});

test('merge: per reader and task the later time wins on every device, never back; marks on different tasks or readers combine; a deleted task’s go',()=>{
 const{w,a,b}=two(),base=marked(w,'owner',a,100),check=validate;
 const phone=marked(base,'owner',a,300),mac=marked(base,'owner',a,200);
 for(const[l,r]of[[phone,mac],[mac,phone]]){const m=mergeWorkspaces(base,l,r,check);assert.ok('workspace' in m,m.cannot);assert.deepEqual(m.workspace.readMarks,[{who:'owner',taskId:a,at:300}],'the later read wins, whichever device merges');}
 const other=mergeWorkspaces(base,marked(base,'owner',b,50),marked(base,ALEX,a,70),check);assert.ok('workspace' in other,other.cannot);
 assert.deepEqual(other.workspace.readMarks.map(m=>[m.who,m.taskId===a?'a':'b',m.at]).sort(),[[ALEX,'a',70],['owner','a',100],['owner','b',50]].sort());
 const edited=structuredClone(base);edited.tasks[1].title='Invented two, renamed';
 const quiet=mergeWorkspaces(base,phone,edited,check);assert.ok('workspace' in quiet,quiet.cannot);assert.equal(quiet.workspace.readMarks[0].at,300);assert.equal(quiet.workspace.tasks[1].title,'Invented two, renamed');
 // The device that deleted a task left the marks as they were: the other's mark on it still goes, with or without prefer.
 const onX=marked(base,'owner',b,40),deleted=deleteTasks(base,b);
 for(const prefer of[undefined,'l','r'])for(const[l,r]of[[onX,deleted],[deleted,onX]]){const m=mergeWorkspaces(base,l,r,check,prefer);assert.ok('workspace' in m,`${prefer}: ${m.cannot}`);assert.deepEqual(m.workspace.readMarks.map(x=>x.taskId),[a]);}
 const both=marked(base,'owner',b,10),gone=deleteTasks(both,b),read=marked(both,'owner',b,99);
 const dropped=mergeWorkspaces(both,gone,read,check);assert.ok('workspace' in dropped,dropped.cannot);
 assert.deepEqual(dropped.workspace.readMarks.map(m=>m.taskId),[a],'a mark on a task deleted on the other device goes with it');
 assert.deepEqual(dropped.workspace.requiredFeatures,['read-marks-v1']);
});

test('older data: a workspace with no marks loads unchanged; an older build refuses the new requirement; every backup path keeps the marks',async()=>{
 const{w,a}=two();assert.deepEqual(validate(structuredClone(w)),w);assert.equal(validate(w).readMarks,undefined);
 const{validateWorkspaceFeatures}=await import('./fixtures/workspace-v2-guard-47cf60c.mjs'),{backup,restore,validateLocal}=await import('../.test-output/storage.mjs'),{incrementalBackup,restoreBackupChain}=await import('../.test-output/incremental.mjs');
 const saved=marked(w,'owner',a,1234);
 assert.throws(()=>validateWorkspaceFeatures(saved),/Unsupported workspace requirements/);
 const base=await backup(w),inc=await incrementalBackup([base],saved);
 assert.deepEqual(await restore(await backup(saved)),saved);assert.deepEqual(await restoreBackupChain([inc,base]),saved);
 assert.deepEqual(validateLocal({workspace:saved,generation:1,dirty:true,syncVersion:0,syncBound:false}).workspace,saved);
});

test('answers read are kept together: the first at once, then one save a minute, sooner beside another change, at once on leaving',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1_000_000});
 const saves=[];let sending=false;const q=new ReadQueue(async m=>{saves.push([...m]);},()=>sending);
 q.add('a',10);assert.deepEqual(saves,[[['a',10]]]);
 q.add('a',20);q.add('b',5);q.add('a',15);t.mock.timers.tick(READ_MARK_MS-1);assert.equal(saves.length,1);
 t.mock.timers.tick(1);assert.deepEqual(saves[1],[['a',20],['b',5]],'one save for them all, each at the newest it showed');
 q.add('c',1);sending=true;q.due();assert.deepEqual(saves[2],[['c',1]],'with a change about to go');sending=false;
 q.add('d',1);assert.equal(await q.flush(),true);assert.deepEqual(saves[3],[['d',1]],'as he leaves');assert.equal(await q.flush(),false,'nothing left to keep');
 for(let i=0;i<120;i++){q.add('e',100+i);t.mock.timers.tick(5000);}assert.ok(saves.length<=4+11,`${saves.length} saves in ten more minutes of reading`);
});

test('every path that removes a task takes its marks with it',()=>{
 const{w,a,b}=two(),x=marked(marked(w,'owner',a,10),ALEX,b,20);
 const y=structuredClone(x);dropReadMarks(y,new Set([b]));assert.deepEqual(y.readMarks.map(m=>m.taskId),[a]);
 const z=structuredClone(x);assert.equal(removeCreated(z,b),null);assert.deepEqual(validate(z).readMarks.map(m=>m.taskId),[a],'removing an agent’s added task');
 const s=structuredClone(x);s.tasks[0].action='Invented step';const made=nextStepToSubtask(s,a);const read=marked(s,'owner',made.step.id,30);
 undoNextStepSubtask(read,made);assert.deepEqual(validate(read).readMarks.map(m=>m.taskId).sort(),[a,b].sort(),'undoing a next step');
});
