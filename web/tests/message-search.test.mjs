import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspace,validate} from '../.test-output/model.mjs';
import {searchTasks,readTaskLink,taskLink} from '../.test-output/navigation.mjs';
import {select} from '../.test-output/core.mjs';
import {readFile} from 'node:fs/promises';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
function fixture(text){const w=workspace('demo');w.messages=[{id:'message-old',taskId:w.tasks[1].id,author:'local',model:null,createdAt:1,text,replyTo:null}];return w;}
test('saved message search retains ancestors, first stored hit and excludes unsent drafts',()=>{
 const w=fixture('Unique message needle');w.messages.push({...w.messages[0],id:'message-new',text:'Another needle'});w.drafts=[{id:'draft',taskId:w.tasks[2].id,text:'Unsent private query',replyTo:null}];validate(w);
 const found=searchTasks(w,'NEEDLE');assert.deepEqual([...found.matches],[w.tasks[1].id]);assert.equal(found.visible.has(w.tasks[0].id),true);assert.equal(found.visible.has(w.tasks[2].id),false);assert.equal(found.messageHits.get(w.tasks[1].id).id,'message-old');assert.equal(searchTasks(w,'unsent private').matches.size,0);assert.equal(searchTasks(w,' ').messageHits.size,0);
 assert.deepEqual(readTaskLink(taskLink(w.id,w.tasks[1].id,'message-old')),{kind:'task',workspaceId:w.id,taskId:w.tasks[1].id,messageId:'message-old'});
});
test('message matching uses literal Unicode NFC and preserves plaintext markup',()=>{
 const w=fixture('Café [A+B] <script>literal</script>');
 for(const query of ['cafe\u0301','[a+b]','<SCRIPT>']){const hit=searchTasks(w,query).messageHits.get(w.tasks[1].id);assert.equal(hit.id,'message-old');assert.equal(hit.excerpt,w.messages[0].text);}
 assert.equal(searchTasks(w,'.*').matches.size,0);
});
test('message excerpts reach late matches after expanding case folds without splitting surrogate pairs',()=>{
 const w=fixture('İ'.repeat(300)+'🙂'.repeat(200)+' needle '+'🙂'.repeat(200));const hit=searchTasks(w,'needle').messageHits.get(w.tasks[1].id);assert.match(hit.excerpt,/needle/);assert.equal(hit.excerpt,'…'+'🙂'.repeat(39)+' needle '+'🙂'.repeat(63)+'…');assert.equal(hit.excerpt.isWellFormed(),true);assert.ok(hit.excerpt.startsWith('…'));assert.ok(hit.excerpt.endsWith('…'));
});
test('saved-message search leaves saved content and actual WASM Next invariant',()=>{
 const w=fixture('Unique message');const before=JSON.stringify(w),next=select(core,w,0,1000)?.id;
 for(const query of ['Unique','none','',w.tasks[0].title])searchTasks(w,query);
 assert.equal(JSON.stringify(w),before);assert.equal(select(core,w,0,1000)?.id,next);
});
