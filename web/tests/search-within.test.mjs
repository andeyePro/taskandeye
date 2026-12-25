import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask}from'../.test-output/model.mjs';import{hiddenMatches,searchTasks,searchWithin}from'../.test-output/navigation.mjs';
function fixture(){
 const w=workspace('empty'),top=newTask('Garden plan'),a=newTask('Beds needle',top.id),b=newTask('Paths',top.id),deep=newTask('Gravel',b.id),deeper=newTask('Rake needle',deep.id),sibling=newTask('Sibling needle'),above=newTask('Needle ancestor');
 const root=newTask('Home');top.parent=root.id;above.parent=null;
 const note=newTask('Quiet',a.id);note.context='notes with needle';
 w.tasks=[root,top,a,b,deep,deeper,note,sibling,above];
 w.messages=[{id:'m1',taskId:b.id,author:'local',model:null,text:'message needle',createdAt:1000,replyTo:null}];
 return{w,root,top,a,b,deep,deeper,note,sibling,above};
}
test('search within a task matches only that task and its descendants, at any depth',()=>{
 const{w,top,a,b,deep,deeper,note,sibling,above,root}=fixture(),all=searchTasks(w,'needle');
 for(const t of[a,deeper,note,sibling,above])assert.ok(all.matches.has(t.id));
 const found=searchWithin(w,all,top.id);
 assert.deepEqual([...found.matches].sort(),[a.id,b.id,deeper.id,note.id].sort());
 assert.ok(!found.matches.has(sibling.id)&&!found.matches.has(above.id)&&!found.matches.has(root.id));
 assert.ok(!found.visible.has(sibling.id)&&!found.visible.has(above.id));
});
test('a message in the subtree counts, ancestors outside the subtree are context only, and the deepest match keeps its path',()=>{
 const{w,top,b,deep,deeper,root}=fixture(),found=searchWithin(w,searchTasks(w,'needle'),b.id);
 assert.deepEqual([...found.matches].sort(),[b.id,deeper.id].sort());
 assert.equal(found.messageHits.get(b.id).excerpt.includes('needle'),true);
 for(const id of[deep.id,top.id,root.id])assert.ok(found.visible.has(id)&&!found.matches.has(id));
});
test('a deeply nested chain stays inside and the scope never mutates the workspace',()=>{
 const w=workspace('empty');let parent=null;const ids=[];for(let i=0;i<5000;i++){const t=newTask(i===4999?'Deep needle':'Level '+i,parent);w.tasks.push(t);ids.push(t.id);parent=t.id;}
 const outside=newTask('Outside needle');w.tasks.push(outside);const before=JSON.stringify(w),found=searchWithin(w,searchTasks(w,'needle'),ids[100]);
 assert.deepEqual([...found.matches],[ids[4999]]);assert.equal(found.visible.size,5000);assert.ok(!found.visible.has(outside.id));assert.equal(JSON.stringify(w),before);
});
test('a narrowed search that finds something here still counts the unfinished matches it leaves out',()=>{
 const w=workspace('empty'),lecture=newTask('Lecture'),prep=newTask('Prep',lecture.id),help=newTask('Help'),cert=newTask('Make a signing certificate',help.id),old=newTask('Old key');
 prep.context='Print the signing certificate steps.';old.context='See the signing certificate task.';old.state='done';w.tasks=[lecture,prep,help,cert,old];
 const all=searchTasks(w,'signing cert'),here=searchWithin(w,all,lecture.id);
 assert.deepEqual([...all.matches].sort(),[prep.id,cert.id,old.id].sort());assert.deepEqual([...here.matches],[prep.id]);
 assert.equal(hiddenMatches(w,here.matches,all.matches),1,'the certificate, not the finished task');
 assert.equal(hiddenMatches(w,new Set(),all.matches),3,'with nothing here, every match elsewhere counts');
 assert.equal(hiddenMatches(w,all.matches,all.matches),0);
});
