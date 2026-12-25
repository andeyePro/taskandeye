process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const model=await import('../.test-output/model.mjs');
const d=await import('../.test-output/diary.mjs');
const c=await import('../.test-output/conversation.mjs');
const{mergeWorkspaces,withAdditions}=await import('../.test-output/merge.mjs');
const{deleteTasks}=await import('../.test-output/task-delete.mjs');
const{mergeTasks}=await import('../.test-output/task-merge.mjs');
const{moveMessages}=await import('../.test-output/message-moves.mjs');
const{browserAgentView}=await import('../.test-output/browser-agent-view.mjs');
const{delegatedTasks}=await import('../.test-output/priority-navigation.mjs');
const{expectsReply,noReplyNeeded}=await import('../.test-output/message-lifecycle.mjs');
const{applyLifecycleAction,deleteRefusal}=await import('../.test-output/agent-exchange.mjs');
const{bringBack}=await import('../.test-output/bring-back.mjs');
const{emptied,mergeImport}=await import('../.test-output/workspace-import.mjs');
const{addCopies}=await import('../.test-output/add-copies.mjs');

const AT=Date.UTC(2026,11,24,9);
function setup(){
 const w=model.workspace('empty');w.priorityPolicy='decimal-v1';
 const t=(id,parent=null,extra={})=>({...model.newTask('Invented '+id,parent,w),id,...extra});
 w.tasks=[t('house'),t('boiler','house',{tags:['home']}),t('garden')];model.declareFeatures(w);
 return model.upgradeWorkspace(w);
}
let n=0;
function write(w,taskId,text,at=AT+n*60_000,to='diary'){n++;c.setMessageDraft(w,taskId,text,null);return c.submitMessageDraft(w,taskId,at,to);}
const entry=(w,id)=>w.messages.find(m=>m.id===id);
const agree=(base,a,b)=>{const one=mergeWorkspaces(base,a,b,model.validate,undefined,[],[]),two=mergeWorkspaces(base,b,a,model.validate,undefined,[],[]);assert.ok(one.workspace,one.cannot);assert.ok(two.workspace,two.cannot);return[one.workspace,two.workspace];};

test('an entry answers nothing and expects nothing, whatever was set on the message box, and needs diary-v1',()=>{
 const w=setup();assert.equal(model.workspaceFeatures(w).includes('diary-v1'),false,'a workspace with no diary gains nothing');
 const note=write(w,'boiler','Invented question',AT,'owner');
 c.setMessageDraft(w,'boiler','Dear diary',note.id);
 const m=c.submitMessageDraft(w,'boiler',AT+1,'diary',true,true,true);
 assert.deepEqual([m.to,m.replyTo,m.live,m.needsReply,m.blocking],['diary',null,undefined,undefined,undefined]);
 assert.ok(w.requiredFeatures.includes('diary-v1'));model.validate(w);
 assert.equal(expectsReply({...m,createdAt:Date.UTC(2027,0,1)}),false);assert.equal(noReplyNeeded({to:'diary',text:'Deny: x',previous:null}),true);
 // A build that knows no diary refuses the workspace whole, as it refuses any feature it does not know: here, a name this one does not.
 assert.throws(()=>model.validate({...w,requiredFeatures:[...w.requiredFeatures,'zz-unknown-v1']}),/newer build/);
 assert.throws(()=>model.validate({...w,requiredFeatures:w.requiredFeatures.filter(f=>f!=='diary-v1')}),/declaration is missing/);
 for(const bad of[{replyTo:note.id},{author:'agent:claude',model:'x'},{wroteOn:1}])assert.throws(()=>model.validate({...w,messages:w.messages.map(x=>x===m?{...x,...bad}:x)}),/Invalid message|Workspace feature/,JSON.stringify(bad));
 for(const bad of[{readable:'yes',at:1},{readable:true},{readable:true,at:1,x:1},'x'])assert.throws(()=>model.validate({...w,diary:bad}),/diary choice/);
});

test('an entry leaves its task as Next had it: no wait, no answer, nothing brought up or put down',()=>{
 const w=setup(),talk={replies:[],marks:[],seen:{base:0,tasks:new Map()}},now=AT+99*60_000;
 w.messages=[{id:'q',taskId:'boiler',author:'local',model:null,createdAt:AT,text:'Invented: which boiler?',replyTo:null,to:'agent:claude'},{id:'a',taskId:'boiler',author:'agent:claude',model:'m',createdAt:AT+60_000,text:'Invented: the second?',replyTo:'q',answers:['q']}];
 model.declareFeatures(w);const said=x=>JSON.stringify(Object.entries(delegatedTasks(x,talk,now)).map(([k,v])=>[k,[...v]]));
 const before=said(w);write(w,'boiler','Deny: a diary can say anything?',AT+120_000);write(w,'garden','Another');
 assert.equal(said(w),before,'the agent’s answer still waits for him, and the garden is as free as it was');
});

test('an entry about no task goes to one Diary task, the same one on every device, which cannot be done, merged away or deleted with its entries',()=>{
 const base=setup(),a=structuredClone(base),b=structuredClone(base);
 for(const[w,text]of[[a,'Written on the phone'],[b,'Written on the Mac']])write(w,d.ensureDiaryTask(w).id,text);
 const[one,two]=agree(base,a,b);
 for(const w of[one,two]){assert.equal(w.tasks.filter(t=>t.title==='Diary').length,1);assert.deepEqual(d.diaryEntries(w).map(m=>m.text).sort(),['Written on the Mac','Written on the phone']);}
 const home=d.diaryTask(one);assert.deepEqual([home.id,home.completable,home.parent],[d.diaryTaskId(one),false,null]);assert.match(home.id,/^[0-9a-f]{8}-[0-9a-f]{4}-4/);
 assert.equal(d.ensureDiaryTask(one),home,'used again, not made again');
 assert.throws(()=>deleteTasks(one,home.id),/where your diary is kept/);
 assert.throws(()=>mergeTasks(one,home.id,'garden',AT),/diary is kept/);
 assert.match(deleteRefusal(d.agentWorkspace(one),home.id,[]),/Diary is in this branch/,'nor by an agent');
 one.messages.forEach(m=>c.deleteMessage(one,m.taskId,m.id,AT));assert.equal(d.diaryTask(deleteTasks(one,home.id)),undefined,'empty, it can go');
});

test('deleting a task keeps its entries: on the task above it, or in Diary, each saying where it was written',()=>{
 let w=setup();const on=write(w,'boiler','Boiler words'),top=write(w,'garden','Garden words'),note=write(w,'garden','A note to self',AT,'owner'),scrubbed=write(w,'garden','Gone');
 c.deleteMessage(w,'garden',scrubbed.id,AT);
 assert.equal(d.keptText(w,['boiler'],'delete'),'1 diary entry here is kept, in Diary.');assert.equal(d.keptText(w,['house','garden'],'archive'),'2 diary entries here stay in Diary.');assert.equal(d.keptText(setup(),['house'],'delete'),'');
 w=deleteTasks(w,'boiler');assert.deepEqual([entry(w,on.id).taskId,entry(w,on.id).wroteOn],['house','Invented boiler']);
 w=deleteTasks(w,['house','garden']);const home=d.diaryTask(w).id;
 assert.deepEqual([entry(w,on.id).taskId,entry(w,on.id).wroteOn],[home,'Invented boiler'],'where it was written, not where it was kept');
 assert.deepEqual([entry(w,top.id).taskId,entry(w,top.id).wroteOn],[home,'Invented garden']);
 assert.equal(entry(w,note.id),undefined,'other messages go with their task');assert.equal(entry(w,scrubbed.id),undefined);
 assert.deepEqual(d.diaryAbout(entry(w,top.id),d.diaryTask(w),new Map()),{id:null,title:'Invented garden'});
});

test('a task deleted on one device and written about on the other keeps the entry, alike on both',()=>{
 const base=setup();const kept=write(base,'garden','Before');const a=deleteTasks(base,'garden'),b=structuredClone(base),added=write(b,'garden','After');
 for(const w of agree(base,a,b))assert.deepEqual(d.diaryEntries(w).map(m=>m.id).sort(),[kept.id,added.id].sort());
});

test('moving an entry, merging its task, a backup and another workspace’s copy all carry it as an entry',()=>{
 const w=setup(),m=write(w,'boiler','Carried');
 const moved=structuredClone(w);moveMessages(moved,[m.id],'garden','local',AT+1);model.declareFeatures(moved);assert.equal(entry(model.validate(moved),m.id).to,'diary');
 const merged=mergeTasks(w,'boiler','garden',AT+1).workspace;assert.deepEqual([entry(merged,m.id).taskId,entry(merged,m.id).to],['garden','diary']);
 const bare=setup();bare.id=w.id;assert.equal(entry(bringBack(bare,w).workspace,m.id).to,'diary');
 assert.equal(entry(mergeImport(bare,w).workspace,m.id).to,'diary');
 assert.deepEqual(d.diaryEntries(addCopies(setup(),w)).map(x=>x.text),['Carried']);
 d.setDiaryReadable(w,true,AT);assert.equal(d.diaryReadable(emptied(w)),true,'a choice, not a record, outlives Delete on all devices');
});

test('a draft for the diary stays one on another device, and in a merge of two tasks’ drafts',()=>{
 const w=setup();c.setMessageDraft(w,'boiler','Half written',null);assert.equal(c.setDraftDiary(w,'boiler',true),true);assert.equal(c.setDraftDiary(w,'boiler',true),false);
 c.setMessageDraft(w,'boiler','Half written, and more',null);assert.equal(c.draftFor(model.validate(w),'boiler').to,'diary','typing on keeps it');assert.ok(w.requiredFeatures.includes('diary-v1'));
 c.setMessageDraft(w,'garden','Meant for an agent',null);
 assert.equal(c.draftFor(mergeTasks(w,'boiler','garden',AT).workspace,'garden').to,'diary','private words never join a message to somebody else');
 c.setDraftDiary(w,'boiler',false);assert.equal(c.draftFor(w,'boiler').to,undefined);
});

test('only a message to himself that nothing answers can become an entry; an entry can be sent on, and then says nothing of the diary',()=>{
 const w=setup(),note=write(w,'boiler','A note',AT,'owner'),sent=write(w,'boiler','To Claude',AT,'agent:claude'),asked=write(w,'garden','Asked',AT,'owner');
 c.setMessageDraft(w,'garden','Answered',asked.id);c.submitMessageDraft(w,'garden',AT+1,'owner');
 assert.equal(c.setMessageRecipient(w,'boiler',note.id,'diary'),true);assert.equal(entry(w,note.id).to,'diary');
 for(const m of[sent,asked])assert.throws(()=>c.setMessageRecipient(w,m.taskId,m.id,'diary'),/no replies can go in your diary/);
 const gone=deleteTasks(w,'boiler');c.setMessageRecipient(gone,'house',note.id,'agent:claude');assert.equal(entry(gone,note.id).wroteOn,undefined);model.validate(gone);
});

test('private until he answers; asked once; two devices that answer differently before they meet are private, whichever was later',()=>{
 const none=setup();assert.equal(d.asksDiary(none),false,'not before there is an entry');
 const base=setup();write(base,'boiler','x');assert.deepEqual([d.asksDiary(base),d.diaryReadable(base)],[true,false]);
 const open=structuredClone(base),shut=structuredClone(base);
 for(const[early,late]of[[open,shut],[shut,open]]){for(const w of[open,shut])delete w.diary;d.setDiaryReadable(early,early===open,AT);d.setDiaryReadable(late,late===open,AT+9000);assert.equal(d.asksDiary(open),false);for(const w of agree(base,open,shut)){assert.equal(d.diaryReadable(w),false);assert.equal(d.asksDiary(w),false);}}
 for(const w of agree(base,open,structuredClone(base)))assert.equal(d.diaryReadable(w),true,'one answer stands');
 const again=structuredClone(open);d.setDiaryReadable(again,false,AT+1);assert.ok(again.diary.at>open.diary.at);for(const w of agree(open,again,structuredClone(open)))assert.equal(d.diaryReadable(w),false,'and changing back stands');
});

test('no copy put in place of this one opens a private diary: a restored backup, an imported one, or sync’s last resort',()=>{
 const w=setup();write(w,'boiler','x');const open=structuredClone(w);d.setDiaryReadable(open,true,AT);d.setDiaryReadable(w,false,AT);
 assert.equal(d.diaryReadable(model.upgradeWorkspaceEdit(w,structuredClone(open),true)),false);
 const silent=structuredClone(w);delete silent.diary;assert.equal(d.diaryReadable(model.upgradeWorkspaceEdit(silent,structuredClone(open),true)),false);
 assert.equal(d.diaryReadable(mergeImport(w,open).workspace),false);assert.equal(d.diaryReadable(mergeImport(open,w).workspace),true,'a backup’s own choice is not taken either way');
 assert.equal(d.diaryReadable(withAdditions(w,undefined,open,w)),false,'the other device’s copy kept whole: private here is private');
});

test('an agent reads entries only once the diary is readable, only on tasks it can see, as those tasks and entries move; an entry is then a note to self that says it is one',()=>{
 let w=setup();const seen=write(w,'boiler','Secret boiler'),away=write(w,'garden','Secret garden'),own=write(w,d.ensureDiaryTask(w).id,'Secret of no task');
 c.setMessageDraft(w,'house','Secret draft',null);c.setDraftDiary(w,'house',true);w.messageChecks=[{message:seen.id,line:0,text:'Secret tick',on:true,at:AT,who:'owner'}];model.declareFeatures(w);model.validate(w);
 const read=(w,root)=>browserAgentView(w,root).messages.map(m=>m.id),nothing=()=>{for(const root of[null,'house','boiler']){const said=JSON.stringify(browserAgentView(w,root));assert.doesNotMatch(said,/secret/i);for(const m of[seen,away,own])assert.ok(!said.includes(m.id));}assert.doesNotMatch(JSON.stringify(d.agentWorkspace(w)),/secret/i);};
 nothing();d.setDiaryReadable(w,false,AT);nothing();
 d.setDiaryReadable(w,true,AT);
 assert.deepEqual(read(w,'house'),[seen.id],'the one on a task it can see, and not the one on a task it cannot');assert.deepEqual(read(w,'garden'),[away.id]);
 assert.deepEqual(read(w,null),[seen.id,away.id,own.id],'one that sees every task reads those about no task too');
 assert.deepEqual(browserAgentView(w,'house').messages.map(m=>[m.to,m.diary]),[['owner',true]]);assert.doesNotMatch(JSON.stringify(d.agentWorkspace(w)),/Secret draft/);
 const connections=[{gid:'one',root:'house'},{gid:'all',root:null}],before=structuredClone(w);
 w.tasks.find(t=>t.id==='garden').parent='house';assert.deepEqual(read(w,'house'),[seen.id,away.id],'a task moved in brings its entries');
 assert.deepEqual(d.newlyRead(before,w,connections).map(r=>[r.connection.gid,r.entries]),[['one',1]],'and the move can say so');
 w.tasks.find(t=>t.id==='boiler').parent=null;assert.deepEqual(read(w,'house'),[away.id],'one moved out takes them');
 const entryBefore=structuredClone(w);moveMessages(w,[own.id],'house','local',AT+1);assert.equal(d.newlyRead(entryBefore,w,connections)[0].entries,1,'so does an entry moved by itself');
 d.setDiaryReadable(w,false,AT);nothing();assert.deepEqual(d.newlyRead(entryBefore,w,connections),[]);
 const plain=setup();assert.equal(d.agentWorkspace(plain),plain,'nothing is copied where there is no diary');
});

test('an agent that deletes its own task takes no entry with it, hears of none, and its record of the delete holds none',()=>{
 const w=setup();w.tasks.push({...model.newTask('Invented agent task','house',w),id:'theirs',originSource:'agent:claude'});const m=write(w,'theirs','Secret words');model.declareFeatures(w);
 const done=applyLifecycleAction({},w,{id:'x',kind:'delete_task',task:'theirs',agent:'claude',fields:{},at:AT,authority:'own'});
 assert.equal(entry(done.workspace,m.id).taskId,'house');assert.doesNotMatch(JSON.stringify(done.values),/secret/i);assert.ok(!JSON.stringify(done.values).includes(m.id));
});

test('filters: words in any order and case, a task with all under it, a tag, and dates, in any combination, said in one line',()=>{
 const w=setup(),day=(y,m,dd,h=12)=>new Date(y,m-1,dd,h).getTime();
 const a=write(w,'boiler','Fixed the BOILER at last, café after',day(2026,12,7,0)),b=write(w,'house','Paint for the hall',day(2026,12,13,23)),e=write(w,'garden','Boiler again',day(2026,12,14,0)),x=write(w,'garden','New year',day(2027,1,1));
 const all=d.diaryEntries(w),show=f=>d.filterDiary(w,all,{...d.NO_DIARY_FILTER,...f}).map(m=>m.id),line=f=>d.diaryShown(w,{...d.NO_DIARY_FILTER,...f},d.filterDiary(w,all,{...d.NO_DIARY_FILTER,...f}).length,all.length,'en-GB');
 assert.deepEqual(all.map(m=>m.id),[x.id,e.id,b.id,a.id],'newest first');assert.deepEqual(d.diaryEntries(w,true).map(m=>m.id),[a.id,b.id,e.id,x.id]);
 assert.deepEqual(show({words:'CAFÉ boiler'}),[a.id]);assert.deepEqual(show({task:'house'}),[b.id,a.id]);assert.deepEqual(show({tag:'HOME'}),[a.id]);
 assert.deepEqual(show({when:{kind:'week',on:'2026-12-10'}}),[b.id,a.id],'Monday to Sunday');assert.deepEqual(show({when:{kind:'day',on:'2026-12-14'}}),[e.id]);
 assert.deepEqual(show({when:{kind:'month',on:'2026-12-31'}}),[e.id,b.id,a.id]);assert.deepEqual(show({when:{kind:'between',from:'2026-12-14',to:'2026-12-08'}}),[e.id,b.id],'either way round');
 assert.deepEqual(show({when:{kind:'between',from:'2026-12-14',to:''}}),[x.id,e.id]);assert.equal(show({when:{kind:'day',on:''}}).length,4,'no day yet leaves nothing out');
 assert.deepEqual(show({words:'boiler',task:'house',tag:'home',when:{kind:'month',on:'2026-12-01'}}),[a.id]);
 assert.equal(line({}),'4 entries');
 assert.equal(line({words:'boiler',task:'house',tag:'home',when:{kind:'week',on:'2026-12-10'}}),'1 of 4 entries: with “boiler”, on “Invented house” and everything under it, tagged home, the week of 7 December 2026');
 assert.equal(line({task:'garden',when:{kind:'between',from:'2026-12-01',to:'2026-12-31'}}),'1 of 4 entries: on “Invented garden”, 1 December 2026 to 31 December 2026');
 // The clocks change on 29 March 2026: that day is 23 hours, and the day after starts at its own midnight.
 const[from,to]=d.whenRange({kind:'day',on:'2026-03-29'});assert.equal(to-from,23*3600_000);
 assert.deepEqual(d.diaryPlaces(w,all),{tasks:[{id:'house',title:'Invented house',depth:0},{id:'boiler',title:'Invented boiler',depth:1},{id:'garden',title:'Invented garden',depth:0}],tags:['home']});
});

test('Markdown: a heading for each day, each entry with its time and task and its own words, pictures said not to be there',()=>{
 const w=setup();write(w,'boiler','**Fixed** it\n\n- one',new Date(2026,11,7,9,5).getTime());write(w,d.ensureDiaryTask(w).id,'Slept well',new Date(2026,11,7,22,0).getTime());
 write(w,'garden','Dug',new Date(2026,11,8,8,0).getTime()).images=[{sha256:'a'.repeat(64),type:'image/png',width:1,height:1,bytes:1}];const gone=deleteTasks({...w,messages:w.messages.map(({images,...m})=>m)},'garden');
 gone.messages.find(m=>m.text==='Dug').images=[{}];const all=d.diaryEntries(gone,true);
 assert.equal(d.diaryMarkdown(gone,all,d.NO_DIARY_FILTER,3,'en-GB').replace(/day,/g,'day'),'# Diary\n\n3 entries\n\n## Monday 7 December 2026\n\n### 09:05 · Invented boiler\n\n**Fixed** it\n\n- one\n\n### 22:00\n\nSlept well\n\n## Tuesday 8 December 2026\n\n### 08:00 · Invented garden (deleted task)\n\nDug\n\n_1 picture, not included_\n');
});

test('5,000 entries are ordered, filtered and written out in a moment',t=>{
 const w=setup();for(let i=0;i<1000;i++)w.tasks.push({...model.newTask('Invented '+i,i%10?'t'+(i-i%10):'house',w),id:'t'+i});
 w.messages=Array.from({length:5000},(_,i)=>({id:'m'+i,taskId:'t'+i%1000,author:'local',model:null,createdAt:AT-i*7_200_000,text:`Invented entry ${i} about ${i%7?'the garden':'the boiler'}. `.repeat(8),replyTo:null,to:'diary'}));
 const timed=(name,f)=>{const at=performance.now(),v=f(),ms=performance.now()-at;t.diagnostic(`${name}: ${ms.toFixed(1)} ms`);assert.ok(ms<500,`${name} took ${ms} ms`);return v;};
 const all=timed('order',()=>d.diaryEntries(w));timed('places',()=>d.diaryPlaces(w,all));
 assert.equal(timed('filter',()=>d.filterDiary(w,all,{words:'boiler entry',task:'house',tag:null,when:{kind:'between',from:'2026-01-01',to:'2026-12-31'}})).length,613);
 timed('markdown',()=>d.diaryMarkdown(w,all,d.NO_DIARY_FILTER,5000,'en-GB'));timed('for an agent',()=>d.agentWorkspace(w));
});
