// The window title a time tracker such as Time&I reads to tell which task the time went to. Invented tasks only.
import{test}from'node:test';import assert from'node:assert/strict';
const{workspace,newTask}=await import('../.test-output/model.mjs');
const{windowTitle}=await import('../.test-output/window-title.mjs');
const id8=t=>t.id.slice(0,8);
function tree(){
 const w=workspace('empty'),project=newTask('Invented  launch\nplan'),stage=newTask('Second stage',project.id),step=newTask('Draft the  notice',stage.id),other=newTask('Unrelated chore');
 w.tasks.push(project,stage,step,other);return{w,project,step,other};
}
test('the task on screen names itself, then its project path from the top, then the app',()=>{
 const{w,project,step,other}=tree();
 assert.equal(windowTitle(w,step.id,'this-device'),`Draft the notice · Invented launch plan › Second stage — Task&I · ${id8(step)}`);
 assert.equal(windowTitle(w,project.id,'this-device'),`Invented launch plan — Task&I · ${id8(project)}`);
 assert.equal(windowTitle(w,other.id,'this-device'),`Unrelated chore — Task&I · ${id8(other)}`);
});
test('no task in focus, or one that is gone, leaves the plain app title',()=>{
 const{w}=tree();
 assert.equal(windowTitle(w,null,'this-device'),'Task&I');
 assert.equal(windowTitle(w,'missing','this-device'),'Task&I');
});
test('a blank title still gives a stable name',()=>{
 const{w,step}=tree();step.title='  ';
 assert.equal(windowTitle(w,step.id,'this-device'),`Untitled task · Invented launch plan › Second stage — Task&I · ${id8(step)}`);
});
test('the timer running in this browser wins over the task on screen; one reported by another browser does not',()=>{
 const{w,step,other}=tree();
 w.timer={taskId:step.id,startedAt:1000};
 assert.equal(windowTitle(w,other.id,'this-device'),`Draft the notice · Invented launch plan › Second stage — Task&I · ${id8(other)}`);
 w.timer={taskId:step.id,startedAt:1000,run:{id:'run',ownerDeviceId:'this-device'}};
 assert.equal(windowTitle(w,null,'this-device'),'Draft the notice · Invented launch plan › Second stage — Task&I');
 w.timer.run.ownerDeviceId='other-device';
 assert.equal(windowTitle(w,other.id,'this-device'),`Unrelated chore — Task&I · ${id8(other)}`);
 assert.equal(windowTitle(w,null,'this-device'),'Task&I');
});
test('a timer on a task that is gone falls back to the task on screen',()=>{
 const{w,other}=tree();
 w.timer={taskId:'deleted',startedAt:1000};
 assert.equal(windowTitle(w,other.id,'this-device'),`Unrelated chore — Task&I · ${id8(other)}`);
 assert.equal(windowTitle(w,null,'this-device'),'Task&I');
});
test('a deep outline lists every ancestor from the top; a parent cycle throws rather than hanging',()=>{
 const{w,step}=tree(),leaf=newTask('Check the wording',step.id);w.tasks.push(leaf);
 assert.equal(windowTitle(w,leaf.id,'this-device'),`Check the wording · Invented launch plan › Second stage › Draft the notice — Task&I · ${id8(leaf)}`);
 w.tasks[0].parent=leaf.id;
 assert.throws(()=>windowTitle(w,leaf.id,'this-device'),/cycle/);
});
test('the id is the task on screen’s, straight after "Task&I · ", even where the name is the running timer’s task',()=>{
 const{w,step,other}=tree();
 assert.equal(windowTitle(w,step.id,'this-device',false),`Task&I · ${id8(step)}`,'names off: the id alone');
 w.timer={taskId:step.id,startedAt:1000};
 assert.equal(windowTitle(w,other.id,'this-device'),`Draft the notice · Invented launch plan › Second stage — Task&I · ${id8(other)}`);
 assert.equal(windowTitle(w,other.id,'this-device',false),`Task&I · ${id8(other)}`);
 for(const none of[null,'missing'])assert.equal(windowTitle(w,none,'this-device',false),'Task&I','no task on screen, no id');
 assert.match(windowTitle(w,other.id,'this-device'),/Task&I · [0-9a-f]{8}$/);
 other.id='not-a-uuid';assert.equal(windowTitle(w,other.id,'this-device',false),'Task&I','an id that is no UUID is not one a reader could use');
});
