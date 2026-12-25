import{test}from'node:test';import assert from'node:assert/strict';
const{workspace,newTask,validate,declareFeatures}=await import('../.test-output/model.mjs');
const{prepareSync}=await import('../.test-output/sync.mjs');
const{resolveConflict,onlyAdded,combineAdded}=await import('../.test-output/conflicts.mjs');
const{anythingMissing,bringBack,bringBackPreview,broughtBackText,newestCopy,savedCopyText,takeBack}=await import('../.test-output/bring-back.mjs');
const{validateLocal}=await import('../.test-output/storage.mjs');
const{moveMessages,wholeConversations}=await import('../.test-output/message-moves.mjs');
const{deliveryMark}=await import('../.test-output/message-runs.mjs');

const AT=Date.UTC(2026,10,19,7,54);
const say=(id,task,minute,replyTo=null)=>({id,taskId:task,author:'local',model:null,createdAt:AT+minute*60_000,text:'Invented '+id,replyTo});
// The copy both devices last synced: a conversation on the wrong task and an empty right task.
function synced(){
 const w=workspace('empty'),wrong=newTask('Invented wrong task'),right=newTask('Invented right task');w.tasks=[wrong,right];
 w.messages=[say('q',wrong.id,-60),say('a',wrong.id,-59,'q')];
 return {w:validate(w),wrong:wrong.id,right:right.id};
}

test('today, again: messages written offline, dropped by "use the other device", all come back exactly',()=>{
 const {w,wrong,right}=synced();
 // Device A, offline from 07:54 to 09:05: 13 messages, replies in the conversation and notes of their own.
 const a=structuredClone(w),written=[];
 for(let i=0;i<13;i++){const m=say('m'+i,wrong,i*5,i%2?'a':null);a.messages.push(m);written.push(m);}
 // Device B: the conversation moves to the right task.
 const b=structuredClone(w);moveMessages(b,wholeConversations(b,['q']),right,'local',AT+30*60_000);declareFeatures(b);
 const device=prepareSync({workspace:validate(a),generation:1,dirty:true,syncBound:true,syncVersion:1,base:{version:1,workspace:structuredClone(w)}});
 const preview={device,remote:{version:2,workspace:validate(b)}};
 const chosen=resolveConflict(device,preview,preview.remote,'remote',AT+80*60_000);
 assert.equal(chosen.workspace.messages.some(m=>m.id==='m0'),false,'the old choice dropped them');
 const back=bringBack(chosen.workspace,chosen.recoveries[0].device);
 const restored=new Map(back.workspace.messages.map(m=>[m.id,m]));
 for(const m of written){const r=restored.get(m.id);assert.ok(r,m.id);assert.deepEqual([r.text,r.createdAt,r.author,r.replyTo],[m.text,m.createdAt,m.author,m.replyTo]);
  assert.equal(r.taskId,m.replyTo?right:wrong,'a reply goes beside what it answers, now on the right task; a note stays on its task');}
 assert.deepEqual([back.messages,back.tasks,back.skipped],[13,0,[]]);
 assert.equal(broughtBackText(back),'Brought back 13 messages.');
 assert.deepEqual(back.workspace.messages.filter(m=>['q','a'].includes(m.id)),chosen.workspace.messages.filter(m=>['q','a'].includes(m.id)),'nothing there changes');
 assert.equal(bringBack(back.workspace,chosen.recoveries[0].device).messages,0,'a second press adds nothing');
 const undone=takeBack(back.workspace,back);
 assert.deepEqual(undone,chosen.workspace,'Undo takes out exactly what came back');
});

test('a task comes back under its parent, or at the top when that has gone; its messages with it',()=>{
 const {w}=synced(),saved=structuredClone(w),parent=newTask('Invented parent'),child=newTask('Invented child',parent.id),orphan=newTask('Invented orphan');
 const gone=newTask('Invented gone parent');orphan.parent=gone.id;
 saved.tasks.push(parent,child,gone,orphan);saved.messages.push(say('on-child',child.id,1));validate(saved);
 const current=structuredClone(w);current.tasks.push(structuredClone(parent));current.name='Invented renamed';
 // "gone" is in the saved copy too, so it comes back and the orphan under it; a parent in neither copy puts it at the top.
 const back=bringBack(validate(current),validate(saved));
 assert.deepEqual(back.workspace.tasks.map(t=>[t.title,t.parent===null?null:back.workspace.tasks.find(x=>x.id===t.parent).title]).slice(2),[['Invented parent',null],['Invented child','Invented parent'],['Invented gone parent',null],['Invented orphan','Invented gone parent']]);
 assert.equal(back.workspace.name,'Invented renamed','nothing there changes');
 const top=structuredClone(saved);top.tasks=top.tasks.filter(t=>t.id!==gone.id);top.tasks.find(t=>t.id===orphan.id).parent='not-here';
 const atTop=bringBack(validate(current),top).workspace.tasks.find(t=>t.id===orphan.id);
 assert.deepEqual([atTop.parent,atTop.title],[null,'Invented orphan']);
 assert.equal(back.workspace.messages.find(m=>m.id==='on-child').taskId,child.id);
});

test('what cannot be added is left out and named in one sentence; the rest still comes',()=>{
 const {w,wrong}=synced(),saved=structuredClone(w);
 saved.messages.push(say('fine',wrong,1),{...say('broken',wrong,2),replyTo:'nowhere'});
 const back=bringBack(w,saved);
 assert.deepEqual([back.messages,back.skipped],[1,['the message “Invented broken”']]);
 assert.equal(broughtBackText(back),'Brought back 1 message. The message “Invented broken” could not be added, as it no longer fits your tasks.');
});

test('an owner’s message that is not on the service always says so: not sent yet, or not sent now',()=>{
 assert.equal(deliveryMark(false,false,false),'pending');
 assert.equal(deliveryMark(false,true,false),'failed');
});

test('a deletion stays deleted: what the other side of the copy holds, or the copy both last synced, is not missing',()=>{
 const {w,wrong}=synced(),device=structuredClone(w);device.messages.push(say('kept',wrong,1),say('mine',wrong,2));
 const remote=structuredClone(device);remote.messages=remote.messages.filter(m=>m.id!=='mine');
 const now=structuredClone(remote);now.messages=now.messages.filter(m=>m.id!=='kept');
 const back=bringBack(validate(now),validate(device),[validate(remote)]);
 assert.deepEqual(back.workspace.messages.map(m=>m.id).sort(),['a','mine','q']);
 assert.deepEqual(bringBackPreview(back),['On “Invented wrong task”: “Invented mine”']);
 // Saved with the copy since: the copy both last synced, so what it held and is now gone stays gone too.
 const both=bringBack(validate(now),validate(device),[validate(remote),validate(device)]);
 assert.equal(both.messages,0);
});

test('Undo puts back exactly what was there, a list the workspace had none of included',()=>{
 const {w,wrong}=synced(),saved=structuredClone(w);
 saved.threadsDone=[{taskId:wrong,rootId:'q',at:AT,author:'local'}];declareFeatures(saved);
 const current=validate(w);assert.equal('threadsDone' in current,false);
 const back=bringBack(current,validate(saved));assert.equal(back.others,1);
 // A feature once declared stays (a workspace never goes back to an older format), so only the records are compared.
 const records=({version,requiredFeatures,...rest})=>rest,undone=takeBack(back.workspace,back);
 assert.deepEqual(records(undone),records(current));assert.equal('threadsDone' in undone,false);
 const empty=validate({...structuredClone(saved),threadsDone:[]}),again=bringBack(empty,validate(saved));
 assert.deepEqual(records(takeBack(again.workspace,again)),records(empty),'an empty list stays an empty list');
});

test('a child whose parent cannot come back comes at the top and says so; an edit of a changed message stays out',()=>{
 const {w}=synced(),saved=structuredClone(w),parent=newTask('Invented parent'),child=newTask('Invented child',parent.id);
 parent.title='Invented parent';saved.tasks.push(parent,child);validate(saved);
 parent.estimate=0;// a parent that no longer fits
 const back=bringBack(validate(w),saved);
 assert.deepEqual([back.tasks,back.workspace.tasks.find(t=>t.id===child.id).parent],[1,null]);
 assert.match(broughtBackText(back),/“Invented child” is at the top, as “Invented parent” could not come back/);
 const edits=structuredClone(w);edits.editDrafts=[{messageId:'q',expectedRevision:'q',expectedText:'Invented q',text:'Invented edit'}];
 const now=structuredClone(w);now.messages[0].revisions=[{id:'q-r1',author:'local',model:null,createdAt:AT,text:'Invented q, since'}];
 assert.deepEqual(bringBack(validate(now),validate(edits)).skipped,['an edit of a message that has changed since']);
});

test('the newest saved copy is the one offered',()=>{
 assert.equal(newestCopy([{id:'old',createdAt:1},{id:'new',createdAt:3},{id:'mid',createdAt:2}]).id,'new');
 assert.equal(newestCopy([]),undefined);
});

test('the list under More names every kind that comes back',()=>{
 const {w,wrong}=synced(),saved=structuredClone(w);
 saved.threadsDone=[{taskId:wrong,rootId:'q',at:AT,author:'local'}];saved.entries=[{id:'e1',taskId:wrong,start:AT,end:AT+60_000}];declareFeatures(saved);
 const only=bringBack(validate(w),validate(saved));
 assert.deepEqual(bringBackPreview(only),['1 time entry','1 done mark'],'not "nothing is missing" when only such records are');
 assert.equal(only.tasks+only.messages+only.others,2);
 const parent=newTask('Invented gone'),child=newTask('Invented child',parent.id);parent.estimate=0;saved.tasks.push(parent,child);
 saved.messages.push({...say('late',wrong,3),text:'Invented late',revisions:[{id:'late-r1',author:'local',model:null,createdAt:AT+4*60_000,text:'Invented late, as it reads now'}]});
 const shown=bringBack(validate(w),saved),lines=bringBackPreview(shown);
 assert.deepEqual(lines.filter(l=>!/^1 /.test(l)),['Task “Invented child”','On “Invented wrong task”: “Invented late, as it reads now”','“Invented child” is at the top, as “Invented gone” could not come back']);
});
test('a saved copy says in one sentence what happened and what is missing now, in words anyone knows',()=>{
 const {w,wrong}=synced(),now=validate(w),saved=structuredClone(w),when='19 December 2026 at 14:05',happened='Your tasks were changed in two places at once, so this copy was saved on '+when;
 const none=bringBack(now,validate(structuredClone(w)));assert.equal(anythingMissing(none),false);
 assert.equal(savedCopyText(when,none,none),happened+', and nothing this device had is missing from your tasks now.');
 saved.tasks.push(newTask('Invented kettle'),newTask('Invented teapot'));saved.messages.push(say('m',wrong,1));
 const some=bringBack(now,validate(saved));
 assert.equal(savedCopyText(when,some,none),happened+', and 2 tasks and 1 message in it are missing from your tasks now.');assert.equal(broughtBackText(some),'Brought back 2 tasks and 1 message.');
 // What only the other version has may have been deleted since, or left out by a choice then: said, so the copy is never called empty.
 assert.equal(savedCopyText(when,none,some),happened+', and nothing this device had is missing from your tasks now. The other version has 2 tasks and 1 message you don’t have now, perhaps because you deleted them.');
 saved.tasks.length=2;saved.messages.pop();saved.entries=[{id:'e1',taskId:wrong,start:AT,end:AT+60_000}];saved.threadsDone=[{taskId:wrong,rootId:'q',at:AT,author:'local'}];declareFeatures(saved);
 assert.equal(savedCopyText(when,bringBack(now,validate(saved)),none),happened+', and 1 time entry and 1 other detail in it are missing from your tasks now.');
 assert.match(savedCopyText(when,null,null),/^This copy, saved on .+, is of other tasks/);
 for(const text of [savedCopyText(when,some,none),savedCopyText(when,none,some),savedCopyText(when,null,null)])assert.doesNotMatch(text,/revision|raw|archive|service|workspace|timer|validat/i);
});
test('hundreds of missing records come back in a few checks of the workspace, and only those that do not fit stay out',()=>{
 const saved=workspace('empty'),list=newTask('Invented list');saved.tasks=[list,...Array.from({length:300},(_,i)=>newTask('Invented '+i,list.id))];
 saved.messages=saved.tasks.slice(1).map((t,i)=>say('m'+i,t.id,i));
 const now=structuredClone(saved);now.tasks=now.tasks.slice(0,1);now.messages=[];
 // One saved id is another message's revision here now, so that one message cannot come.
 now.messages=[{...say('here',list.id,1),revisions:[{id:'m7',author:'local',model:null,createdAt:AT,text:'Invented'}]}];
 const start=performance.now(),b=bringBack(validate(now),validate(saved));
 assert.deepEqual([b.tasks,b.messages,b.skipped.length],[300,299,1]);assert.match(b.skipped[0],/Invented m7/);
 assert.deepEqual(b.workspace.tasks.map(t=>t.id),saved.tasks.map(t=>t.id));
 assert.ok(performance.now()-start<3000,'one check a record took far longer');
 assert.deepEqual(takeBack(b.workspace,b).tasks.length,1);
});
