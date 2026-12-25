import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask,validate,editTitle}from'../.test-output/model.mjs';
test('backspacing a title to blank keeps the title from before the edit, never a one-character stub (M12)',()=>{
 const w=workspace('empty'),t=newTask('Write grant report'),before=t.title;w.tasks=[t];for(let n=before.length-1;n>=0;n--)assert.equal(editTitle(t,before.slice(0,n),before),n>0);assert.equal(t.title,before);assert.deepEqual(validate(w),w);assert.equal(editTitle(t,'  ',before),false);assert.equal(t.title,before);assert.equal(editTitle(t,' Retyped ',before),true);assert.equal(t.title,' Retyped ');
});
