// Completion and edit tokens move with the changes they guard, and publishing serialises each task once at most unless an
// acknowledgment touches it. Invented tasks only.
import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask}from'../.test-output/model.mjs';import{CompletionRevisions}from'../.test-output/completion.mjs';
function tree(){
 const w=workspace('empty');for(const title of['Invented trip','Invented passport','Invented chargers'])w.tasks.push(newTask(title,w.tasks[0]?.id??null));
 w.messages=[{id:'m1',taskId:w.tasks[1].id,author:'local',model:null,createdAt:1,text:'Invented note',replyTo:null}];return w;
}
test('an acknowledgment moves the completion token but not the edit token; a message moves both',()=>{
 const clock=new CompletionRevisions(),w=tree(),id=w.tasks[1].id,token=clock.token(w,id),edit=clock.editToken(w,id);
 const acked=structuredClone(w);acked.personalAcks=[{messageId:'m1'}];clock.publish(w,acked);
 assert.notEqual(clock.token(acked,id),token);assert.equal(clock.editToken(acked,id),edit);
 const replied=structuredClone(acked);replied.messages[0].text='Invented note, revised';clock.publish(acked,replied);
 assert.notEqual(clock.editToken(replied,id),edit);
});
const written=(before,after)=>{const stringify=JSON.stringify;let calls=0;JSON.stringify=(...args)=>{calls++;return stringify(...args);};try{new CompletionRevisions().publish(before,after);}finally{JSON.stringify=stringify;}return calls;};
test('publishing serialises each task once per side when nothing is acknowledged, and only those a save changed where it kept the rest',()=>{
 const w=tree(),after=structuredClone(w);after.tasks[2].title='Invented chargers and cables';
 assert.equal(written(w,after),2*w.tasks.length);assert.equal(written(w,{...w,tasks:[w.tasks[0],w.tasks[1],after.tasks[2]]}),2);
});
test('the same workspace with its keys in another order moves neither token',()=>{
 const clock=new CompletionRevisions(),w=tree(),id=w.tasks[1].id,token=clock.token(w,id),edit=clock.editToken(w,id);
 const reorder=x=>Array.isArray(x)?x.map(reorder):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().reverse().map(k=>[k,reorder(x[k])])):x,sorted=reorder(w);
 assert.notDeepEqual(Object.keys(sorted.tasks[1]),Object.keys(w.tasks[1]));
 clock.publish(w,sorted);assert.equal(clock.token(sorted,id),token);assert.equal(clock.editToken(sorted,id),edit);
});
