import test from 'node:test';
import assert from 'node:assert/strict';
import {IDLE,JOIN,LATER,SOON_GAP,SPREAD,needOf,orIdle,sendAt} from '../.test-output/send-pace.mjs';
import {workspace,newTask} from '../.test-output/model.mjs';
const base=()=>{const w=workspace('empty');w.tasks.push(newTask('Invented one'),newTask('Invented two'),newTask('Invented three'));w.messages=[message('m1','local')];return w;};
const message=(id,author,x={})=>({id,taskId:'t',author,model:null,createdAt:1,text:'Invented words',replyTo:null,...x});
const after=(change,typing)=>{const was=base(),now=structuredClone(was);change(now);return needOf(was,now,typing);};

test('nothing changed is nothing to send, however it came about',()=>{
 assert.equal(after(()=>{}),null);
 assert.equal(after(w=>{w.tasks[0].title+=' x';w.tasks[0].title=w.tasks[0].title.slice(0,-2);}),null);
});
test('typing, reading, folding and focused time can wait',()=>{
 assert.equal(after(w=>{w.drafts=[{taskId:'t',text:'half a mess',replyTo:null}];}),'later');
 assert.equal(after(w=>{w.readMarks=[{who:'owner',taskId:'t',at:5}];w.requiredFeatures=['read-marks-v1'];w.version=2;}),'later');
 assert.equal(after(w=>{w.folds=[];w.deviceKinds=[];w.entries.push({id:'e',taskId:'t',start:1,end:2,source:'focus'});}),'later');
 assert.equal(after(w=>{w.tasks[0].context='Invented note';w.tasks[0].edited={context:5};},true),'later');
 assert.equal(after(w=>{w.messages.push(message('a','agent:claude'));}),'later','every open device copies an agent’s post in for itself');
});
test('a change to look at goes soon',()=>{
 for(const change of [w=>{w.tasks[0].title='Invented, renamed';w.tasks[0].edited={title:5};},w=>{w.tasks[0].context='Invented notes, left';},w=>{w.tasks.reverse();},w=>{w.tasks[1].parent=w.tasks[0].id;},w=>{w.tasks.push(newTask('Invented new'));},w=>{w.tasks.pop();},w=>{w.tasks[0].due=5;},
  w=>{w.entries.push({id:'e',taskId:'t',start:1,end:2});},w=>{w.timer={taskId:'t',startedAt:1};},w=>{w.threadsDone=[];},w=>{w.statusAsks=[];},w=>{w.messages.push(message('a','agent:claude',{assistant:{model:'x',micros:1}}));}])assert.equal(after(change),'soon',String(change));
});
test('what an agent or a person waits for goes now, whatever else waits',()=>{
 for(const change of [w=>{w.messages.push(message('m2','local'));},w=>{w.messages[0].text='Changed';},w=>{w.messages[0].withdrawnAt=5;},w=>{w.tasks[0].state='done';},w=>{w.tasks[0].tags=['agent:claude'];},
  w=>{w.tasks.push({...newTask('Invented job'),tags:['agent:claude']});},w=>{w.agentAuthority={grants:[]};},w=>{w.briefs=[];}])assert.equal(after(w=>{w.drafts=[];w.tasks[1].due=5;change(w);}),'now',String(change));
});
test('one move goes in seconds; those after it share a send; the rest go within half a minute',()=>{
 const t=1e6;
 assert.equal(sendAt('now',t,t-1),t+JOIN);
 assert.equal(sendAt('soon',t,-Infinity),t+JOIN);
 assert.equal(sendAt('soon',t,t-3000),t-3000+SOON_GAP);
 assert.deepEqual([sendAt('later',t,-Infinity,0),sendAt('later',t,-Infinity,1)],[t+LATER,t+LATER+SPREAD]);
 assert.ok(JOIN<=3000&&SOON_GAP<=30_000&&LATER+SPREAD<=30_000);
});
test('what waits goes soon after he stops touching this device, as he may be picking up another',()=>{
 const t=1e6;
 assert.equal(orIdle(t+25_000,t,t),t+IDLE);
 assert.equal(orIdle(t+3000,t,t),t+3000,'never later than it was due');
 assert.equal(orIdle(t+25_000,t-60_000,t),t+25_000,'one nobody is at keeps to its time');
});
