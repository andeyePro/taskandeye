import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask,validate}from'../.test-output/model.mjs';
import{nextStepToSubtask,undoNextStepSubtask}from'../.test-output/next-step.mjs';
function tree(){const w=workspace('empty'),parent=newTask('Invented errand'),older=newTask('Invented older step',parent.id),other=newTask('Invented other');parent.action='Ring the invented garage';w.tasks=[other,parent,older];return{w,parent,older,other};}
test('Make it a subtask puts the text first among the subtasks and clears it, in one valid edit',()=>{
 const{w,parent,older,other}=tree(),made=nextStepToSubtask(w,parent.id),step=w.tasks.find(t=>t.id===made.step.id);
 assert.equal(parent.action,'');assert.equal(step.title,'Ring the invented garage');assert.equal(step.parent,parent.id);assert.equal(step.state,'open');assert.equal(step.action,'');
 assert.deepEqual(w.tasks.map(t=>t.id),[other.id,parent.id,step.id,older.id],'before the older subtask');
 assert.deepEqual(w.tasks.filter(t=>t.parent===parent.id&&t.state==='open')[0],step,'the first open subtask');validate(w);
});
test('a leaf gains its first subtask; surrounding blanks stay out of the title; blank text refuses without a change',()=>{
 const w=workspace('empty'),t=newTask('Invented leaf');t.action='  Post the invented form\n';w.tasks=[t];
 const made=nextStepToSubtask(w,t.id);assert.equal(w.tasks[1].title,'Post the invented form');assert.equal(made.text,'  Post the invented form\n');
 const before=structuredClone(w);assert.throws(()=>nextStepToSubtask(w,t.id),/no next step/);t.action=' ';assert.throws(()=>nextStepToSubtask(w,t.id),/no next step/);t.action='';assert.deepEqual(w,before);
});
test('Undo removes the subtask and restores the text exactly, while neither has changed',()=>{
 const{w,parent}=tree(),before=structuredClone(w),made=nextStepToSubtask(w,parent.id);
 undoNextStepSubtask(w,made);assert.deepEqual(w,before);
});
test('Undo refuses, changing nothing, once the subtask or the text has moved on',()=>{
 for(const touch of [(w,m)=>{w.tasks.find(t=>t.id===m.step.id).title='Edited';},(w,m)=>{w.tasks.find(t=>t.id===m.step.id).state='done';},(w,m)=>{w.tasks.push(newTask('Invented grandchild',m.step.id));},
  (w,m)=>{w.tasks.find(t=>t.id===m.parent).action='Typed since';},(w,m)=>{w.entries.push({id:'e',taskId:m.step.id,start:1,end:2});},(w,m)=>{w.timer={taskId:m.step.id,startedAt:1};},(w,m)=>{w.tasks=w.tasks.filter(t=>t.id!==m.step.id);}]){
  const{w,parent}=tree(),made=nextStepToSubtask(w,parent.id);touch(w,made);const after=structuredClone(w);
  assert.throws(()=>undoNextStepSubtask(w,made),/changed since/);assert.deepEqual(w,after);
 }
});
