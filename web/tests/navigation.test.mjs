import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspace,newTask,validate} from '../.test-output/model.mjs';
import {taskLink,shortTaskLink,readTaskLink,unavailableRoute,searchTasks} from '../.test-output/navigation.mjs';
import {readFile} from 'node:fs/promises';
import {select} from '../.test-output/core.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
test('task links roundtrip losslessly including encoded punctuation and arbitrary string IDs',()=>{
 for(const id of ['task123','a/b?c&d#e="','日本語 🙂','bad\ud800unit'])assert.deepEqual(readTaskLink(taskLink('workspace&one',id)),{kind:'task',workspaceId:'workspace&one',taskId:id});
});
test('a short link is the title in words and the first 8 of the task id, and opens in the workspace on screen',()=>{
 const w=workspace('demo'),task=(id,title)=>({id,title}),message=(id,taskId)=>({id,taskId});
 w.tasks=[task('ab1c35be-1111-4222-8333-444444444444','Hierarchical importance'),task('dc1f3b66-5555-4666-8777-888888888888','Café & Time&I: “Next >” – 100% done, deadbeef-12345678 and a very long tail of words'),task('ab1c35be-0000-4000-8000-000000000001','Twin one'),task('plain-id','Old id'),task('0f0f0f0f-76bf-4df8-a360-59e5bf19edbe','🙂')];
 w.messages=[message('3f2a1b9c-76bf-4df8-a360-59e5bf19edbe','dc1f3b66-5555-4666-8777-888888888888'),message('3f2a1b9c-0000-4000-8000-000000000002','0f0f0f0f-76bf-4df8-a360-59e5bf19edbe')];
 const long=w.tasks[1].id,link=shortTaskLink(w,long);
 assert.equal(link,'#t/cafe-and-time-and-i-next-100-done-dc1f3b66','words only, whole words up to 40 characters');
 assert.deepEqual(readTaskLink(link,w),{kind:'task',workspaceId:w.id,taskId:long});assert.equal(unavailableRoute(readTaskLink(link,w),w),null);
 assert.equal(shortTaskLink(w,long,w.messages[0].id),'#t/cafe-and-time-and-i-next-100-done-dc1f3b66/3f2a1b9c');
 assert.deepEqual(readTaskLink(shortTaskLink(w,long,w.messages[0].id),w),{kind:'task',workspaceId:w.id,taskId:long,messageId:w.messages[0].id},'a message with the same first 8 on another task is not it');
 assert.equal(shortTaskLink(w,w.tasks[4].id),'#t/0f0f0f0f','a title with no words leaves the id alone');assert.equal(readTaskLink('#t/0f0f0f0f',w).taskId,w.tasks[4].id);
 assert.equal(shortTaskLink(w,long,undefined,false),'#t/dc1f3b66','the address bar form leaves the title out');assert.equal(shortTaskLink(w,long,w.messages[0].id,false),'#t/dc1f3b66/3f2a1b9c');assert.equal(readTaskLink('#t/dc1f3b66/3f2a1b9c',w).messageId,w.messages[0].id);
 // The title is for the reader: a renamed task's old link still opens it.
 assert.equal(readTaskLink('#t/an-older-title-dc1f3b66',w).taskId,long);
 // Two tasks sharing their first 8, and an id that is not a UUID, keep the long link.
 for(const id of [w.tasks[0].id,w.tasks[2].id,'plain-id'])assert.equal(shortTaskLink(w,id),taskLink(w.id,id));
 assert.equal(shortTaskLink(w,'missing'),taskLink(w.id,'missing'));
 // A short link to nothing here, or to more than one task, is unavailable; without a workspace it is still a task link.
 assert.match(unavailableRoute(readTaskLink('#t/gone-99999999',w),w),/unavailable in the current workspace/);
 assert.match(unavailableRoute(readTaskLink('#t/twin-ab1c35be',w),w),/unavailable in the current workspace/);
 assert.match(unavailableRoute(readTaskLink('#t/x-dc1f3b66/99999999',w),w),/message is unavailable/);
 assert.equal(readTaskLink('#t/anything-dc1f3b66').kind,'task');
 for(const hash of ['#t/','#t/no-id','#t/x-DC1F3B66','#t/x-dc1f3b66/','#t/a/b-dc1f3b66','#t/x-dc1f3b66/3f2a1b9c/more'])assert.equal(readTaskLink(hash,w).kind,'invalid',hash);
 assert.equal(readTaskLink('#task-list').kind,'none');
});
// Time&I knows a task's whole id: it opens the task alone or after words, with or without a message. The links written here stay short.
test('a link with the whole task id opens it, even where its first 8 are another task’s too',()=>{
 const w=workspace('demo'),a='ab1c35be-1111-4222-8333-444444444444',b='ab1c35be-0000-4000-8000-000000000001',m='3f2a1b9c-76bf-4df8-a360-59e5bf19edbe';
 w.tasks=[{id:a,title:'Invented one'},{id:b,title:'Invented two'}];w.messages=[{id:m,taskId:b}];
 for(const words of['','invented-two-','any-words-12345678-'])for(const[tail,messageId]of[['',undefined],['/3f2a1b9c',m],['/'+m,m]]){
  const route=readTaskLink(`#t/${words}${b}${tail}`,w);assert.deepEqual(route,{kind:'task',workspaceId:w.id,taskId:b,...messageId?{messageId}:{}},words+tail);assert.equal(unavailableRoute(route,w),null);
 }
 assert.match(unavailableRoute(readTaskLink('#t/ab1c35be-ffff-4fff-8fff-ffffffffffff',w),w),/unavailable in the current workspace/,'never the task that shares its first 8');
 for(const hash of[`#t/${b.slice(0,-1)}`,`#t/${b}0`,`#t/${b}/`,`#t/${b}/3f2a1b9c-76bf`])assert.equal(readTaskLink(hash,w).kind,'invalid',hash);
 w.tasks.shift();assert.equal(shortTaskLink(w,b),'#t/invented-two-ab1c35be','written short');
});
test('malformed links are unavailable without changing workspace or falling back',()=>{
 const w=workspace('demo'),before=structuredClone(w);
 for(const hash of ['#task=%ZZ','#task=[]','#task=[1,2]','#task=%22string%22','#task=["","x"]','#task=["w","t"]&task=another'])assert.equal(readTaskLink(hash).kind,'invalid');
 assert.equal(readTaskLink('#capture').kind,'none');assert.match(unavailableRoute(readTaskLink(taskLink('other','missing')),w),/another workspace/);assert.match(unavailableRoute(readTaskLink(taskLink(w.id,'missing')),w),/unavailable/);assert.deepEqual(w,before);
});
test('search finds title, action and notes literally while retaining ancestor context',()=>{
 const w=workspace('demo');w.tasks[1].title='Pilot [A+B]';w.tasks[1].action='Invite friends';w.tasks[2].context='café notes';
 for(const query of ['[a+b]','INVITE']){const found=searchTasks(w,query);assert.deepEqual([...found.matches],[w.tasks[1].id]);assert.equal(found.visible.has(w.tasks[0].id),true);assert.equal(found.visible.has(w.tasks[2].id),false);}
 assert.equal(searchTasks(w,'cafe\u0301').matches.has(w.tasks[2].id),true);assert.equal(searchTasks(w,'.*').matches.size,0);assert.equal(searchTasks(w,'none-at-all').visible.size,0);
});
test('parent-title matches include nested descendants and empty searches retain all tasks',()=>{
 const w=workspace('demo');const child=newTask('child',w.tasks[1].id);w.tasks.push(child);w.tasks[0].title='Grant trial';
 assert.equal(searchTasks(w,'GRANT').matches.size,4);assert.equal(searchTasks(w,'   ').matches.size,4);assert.equal(searchTasks(w,'child').visible.size,3);
});
test('search is iterative at ten-thousand depth and does not mutate data or Next eligibility',()=>{
 const w=workspace('empty');let parent=null;for(let i=0;i<10000;i++){const t=newTask(i===9999?'needle':'node',parent);w.tasks.push(t);parent=t.id;}
 validate(w);const before=JSON.stringify(w);const chosen=select(core,w,0,1000)?.id;const found=searchTasks(w,'needle');assert.equal(found.matches.size,1);assert.equal(found.visible.size,10000);assert.equal(JSON.stringify(w),before);assert.equal(select(core,w,0,1000)?.id,chosen);
});

test('task ancestry preserves original task identities/order/state and arbitrary IDs without mutating workspace',async()=>{
 const{taskPath}=await import('../.test-output/navigation.mjs');const w=workspace('demo');w.tasks[0].id='parent <a> & 日本語';w.tasks[1].parent=w.tasks[0].id;w.tasks[2].parent=w.tasks[0].id;w.tasks[0].state='done';w.tasks[1].state='blocked';const before=JSON.stringify(w);assert.deepEqual(taskPath(w,w.tasks[1].id).map(t=>t.id),[w.tasks[0].id,w.tasks[1].id]);assert.equal(taskPath(w,w.tasks[1].id)[0],w.tasks[0]);assert.deepEqual(taskPath(w,'missing'),[]);assert.equal(JSON.stringify(w),before);
});
test('task ancestry handles ten thousand ancestors iteratively and rejects broken or cyclic context',async()=>{
 const{taskPath}=await import('../.test-output/navigation.mjs');const w=workspace('empty');let parent=null;for(let i=0;i<10000;i++){const t=newTask('Task '+i,parent);w.tasks.push(t);parent=t.id;}assert.equal(taskPath(w,parent).length,10000);w.tasks[0].parent='missing';assert.throws(()=>taskPath(w,parent),/unavailable/);w.tasks[0].parent=parent;assert.throws(()=>taskPath(w,parent),/cycle/);
});

test('outline search and occurrence navigation agree on native Unicode matches without rewriting text',()=>{
 const w=workspace('demo');w.tasks[0].title='Root';w.tasks[1].title='Straße';w.tasks[1].context='ος café';w.tasks[1].action='';w.tasks[2].title='Other';w.tasks[2].context='';w.tasks[2].action='';
 w.messages=[{id:'unicode-message',taskId:w.tasks[2].id,author:'local',model:null,createdAt:1000,text:'The ﬀ ligature',replyTo:null}];
 const before=structuredClone(w);
 for(const query of ['STRASSE','οσ','cafe\u0301'])assert.deepEqual([...searchTasks(w,query).matches],[w.tasks[1].id]);
 const message=searchTasks(w,'ff');assert.deepEqual([...message.matches],[w.tasks[2].id]);assert.match(message.messageHits.get(w.tasks[2].id).excerpt,/ﬀ/);
 assert.equal(searchTasks(w,'cafe').matches.size,0);assert.deepEqual(w,before);
});
test('search finds the words of agent connection replies as message hits, under the messages option and author filter',async()=>{
 const {occurrenceSources,occurrenceWindow}=await import('../.test-output/search-occurrences.mjs');
 const w=workspace('demo');for(const t of w.tasks){t.title='Invented';t.action='';t.context='';}
 const [a,b]=[w.tasks[1],w.tasks[2]],before=structuredClone(w);
 const replies=[{id:'agent-reply',taskId:a.id,text:'Invented question: Read by a human?',own:false},{id:'own-reply',taskId:b.id,text:'Invented: read by a human, yes',own:true}];
 assert.equal(searchTasks(w,'read by a human').matches.size,0,'without the replies nothing is found');
 const found=searchTasks(w,'read by a HUMAN',undefined,'all',replies);
 assert.deepEqual([...found.matches].sort(),[a.id,b.id].sort());
 assert.deepEqual(found.messageHits.get(a.id),{id:'agent-reply',excerpt:'Invented question: Read by a human?',reply:true});
 assert.deepEqual([...searchTasks(w,'read by a human',{scope:'conversations',author:'agent'},'all',replies).matches],[a.id]);
 assert.deepEqual([...searchTasks(w,'read by a human',{scope:'conversations',author:'human'},'all',replies).matches],[b.id]);
 assert.equal(searchTasks(w,'read by a human',{scope:'titles',author:'any'},'all',replies).matches.size,0);
 const hit=occurrenceWindow(occurrenceSources(w,a.id,undefined,replies),'human');assert.equal(hit.count,1);assert.equal(hit.active.source.id,'agent-reply');
 assert.equal(occurrenceWindow(occurrenceSources(w,a.id,{scope:'titles',author:'any'},replies),'human').count,0);
 assert.deepEqual(w,before,'search changes nothing');
 w.messages=[{id:'agent-reply',taskId:a.id,author:'agent:claude',model:'invented-model',createdAt:1000,text:'Invented question: Read by a human?',replyTo:null}];
 assert.deepEqual(searchTasks(w,'human',undefined,'all',replies).messageHits.get(a.id),{id:'agent-reply',excerpt:'Invented question: Read by a human?'});
 assert.equal(occurrenceWindow(occurrenceSources(w,a.id,undefined,replies),'human').count,1);
});
