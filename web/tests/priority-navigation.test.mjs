import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,newTask}from'../.test-output/model.mjs';
import{underWay}from'../.test-output/message-runs.mjs';
import{markRead}from'../.test-output/read-marks.mjs';
import{agentItems,mergeSeen,pruneSeen,mergeLive,startSeen,unreadAnswers,OnScreen,nativePriorityTasks,nextCandidates,nextReasonText,nextPlace,nextWaits,PriorityActivation,finishedParents,doneSteps,emptyNextMessage,dueLabel,shortWhen,flagFigure}from'../.test-output/priority-navigation.mjs';
import{enablePersonalFixture,appendFixtureQuestion}from'../.test-output/personal.mjs';
import{readinessDetails}from'../.test-output/readiness.mjs';
import{doneThreads}from'../.test-output/thread-done.mjs';
import{setMessageDraft,submitMessageDraft,setMessageArchived,deleteMessage}from'../.test-output/conversation.mjs';
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
test('native priority uses numeric priority and full outline order, independently of readiness',()=>{
 const w=workspace('empty'),parent=newTask('Parent'),other=newTask('Other root'),child=newTask('Child',parent.id),done=newTask('Done');w.tasks=[parent,other,child,done];for(const t of w.tasks)t.priority=2;child.state='dropped';other.state='blocked';other.holdUntil=999999;other.dependencies=[child.id];done.state='done';done.priority=1;const before=structuredClone(w);assert.deepEqual(nativePriorityTasks(core,w).map(t=>t.id),[child.id,other.id]);assert.deepEqual(nativePriorityTasks(core,w,[parent.id]).map(t=>t.id),[parent.id,child.id,other.id]);assert.deepEqual(w,before);other.priority=0;assert.equal(nativePriorityTasks(core,w)[0].id,other.id);
});
test('native personal navigation follows visible agent work, waiting conversations, assignment and effective drafts',()=>{
 const w=workspace('empty'),waiting=newTask('Waiting'),agent=newTask('Agent'),leaf=newTask('Ordinary');w.tasks=[waiting,agent,leaf];enablePersonalFixture(w);for(const t of w.tasks)t.priority=2;agent.assignedActorId=w.personal.fixtureId;
 const m=appendFixtureQuestion(w,waiting.id,'Question',1000);assert.deepEqual(nativePriorityTasks(core,w).map(t=>t.id),[waiting.id,leaf.id]);setMessageArchived(w,waiting.id,m.id,true);assert.deepEqual(nativePriorityTasks(core,w).map(t=>t.id),[leaf.id]);assert.deepEqual(nativePriorityTasks(core,w,[agent.id]).map(t=>t.id),[agent.id,leaf.id]);setMessageArchived(w,waiting.id,m.id,false);setMessageDraft(w,waiting.id,'Answer',m.id);submitMessageDraft(w,waiting.id,2000);assert.deepEqual(nativePriorityTasks(core,w).map(t=>t.id),[leaf.id]);setMessageDraft(w,waiting.id,'Unsent changed answer',null);assert.deepEqual(nativePriorityTasks(core,w).map(t=>t.id),[waiting.id,leaf.id]);
});
test('legacy local conversation is waiting even without personal protocol and draft restores work',()=>{
 const w=workspace('empty'),t=newTask('Legacy');w.tasks=[t];w.messages=[{id:'old',taskId:t.id,author:'local',model:null,createdAt:1000,text:'Sent',replyTo:null}];assert.deepEqual(nativePriorityTasks(core,w),[]);assert.equal(nativePriorityTasks(core,w,[t.id])[0].id,t.id);t.state='done';assert.deepEqual(nativePriorityTasks(core,w,[t.id]),[]);
});
test('activation cycles for three seconds only with the last selected candidate and same view',()=>{
 const a=newTask('First'),b=newTask('Second'),c=newTask('Third'),activation=new PriorityActivation(),tasks=[a,b,c];assert.equal(activation.choose(tasks,c.id,'v',1000).id,a.id);assert.equal(activation.choose(tasks,a.id,'v',4000).id,b.id);assert.equal(activation.choose(tasks,b.id,'v',4001).id,c.id);assert.equal(activation.choose(tasks,c.id,'v',4002).id,a.id);assert.equal(activation.choose(tasks,b.id,'v',4003).id,a.id);assert.equal(activation.choose(tasks,a.id,'other',4004).id,a.id);assert.equal(activation.choose(tasks,a.id,'other',4003).id,a.id);assert.equal(activation.choose(tasks,a.id,'other',9000).id,a.id);assert.equal(activation.choose([],a.id,'other',9001),null);
});
test('an open parent whose steps are all closed is offered when Next is empty, without changing Next',()=>{
 const w=workspace('empty'),report=newTask('Write the report'),draft=newTask('Draft it',report.id),check=newTask('Check it',report.id),trip=newTask('Plan a trip'),dates=newTask('Pick dates',trip.id),folder=newTask('Reference'),note=newTask('Old note',folder.id);
 w.tasks=[trip,dates,report,draft,check,folder,note];report.priority=1;trip.priority=2;folder.completable=false;draft.state='done';check.state='dropped';note.state='done';
 assert.deepEqual(finishedParents(w).map(t=>t.id),[report.id]);
 dates.state='done';assert.deepEqual(finishedParents(w).map(t=>t.id),[report.id,trip.id]);
 const grandchild=newTask('Open grandchild',draft.id);w.tasks.push(grandchild);assert.deepEqual(finishedParents(w).map(t=>t.id),[trip.id]);
 report.archivedAt=1;grandchild.state='done';assert.deepEqual(finishedParents(w).map(t=>t.id),[trip.id]);trip.state='done';assert.deepEqual(finishedParents(w),[]);
});
test('your own notes and messages never remove a task from My next task; the native order is unchanged',()=>{
 const w=workspace('empty'),noted=newTask('Noted'),asked=newTask('Asked'),answered=newTask('Answered'),agent=newTask('Agent working'),parent=newTask('Parent'),step=newTask('Step',parent.id),done=newTask('Done'),dropped=newTask('Dropped');
 w.tasks=[noted,asked,answered,agent,parent,step,done,dropped];for(const t of w.tasks)t.priority=2;done.state='done';dropped.state='dropped';
 setMessageDraft(w,noted.id,'A note to myself',null);submitMessageDraft(w,noted.id,1000);
 assert.deepEqual(nextCandidates(core,w).map(c=>c.task.title),['Noted','Asked','Answered','Agent working','Step']);assert.ok(!nativePriorityTasks(core,w).some(t=>t.id===noted.id),'native parity still treats a sent conversation as waiting');
 enablePersonalFixture(w);agent.assignedActorId=w.personal.fixtureId;
 setMessageDraft(w,asked.id,'Can you check this?',null);submitMessageDraft(w,asked.id,1500);assert.equal(w.messages.at(-1).recipientId,w.personal.fixtureId,'a routed message to the agent');
 const q=appendFixtureQuestion(w,answered.id,'Which date?',2000);assert.equal(nextCandidates(core,w).find(c=>c.task.id===answered.id)?.reason,'priority','an unanswered message to you keeps the task');
 setMessageDraft(w,answered.id,'Friday',q.id);submitMessageDraft(w,answered.id,3000);
 const before=structuredClone(w);assert.deepEqual(nextCandidates(core,w).map(c=>c.task.title),['Noted','Asked','Step']);
 assert.deepEqual(Object.fromEntries([...nextWaits(core,w)].map(([id,wait])=>[w.tasks.find(t=>t.id===id).title,wait])),{Answered:'reply','Agent working':'agent',Parent:'steps',Done:'done',Dropped:'abandoned'});
 assert.deepEqual(w,before);assert.deepEqual(nextWaits(core,workspace('empty')),new Map());
 assert.ok(nextCandidates(core,w,[answered.id]).some(c=>c.task.id===answered.id),'a changed draft brings a waiting task back');
});
test('a task whose latest message is yours to someone else is delegated: My next task offers it last',()=>{
 const w=workspace('empty'),toClaude=newTask('Asked Claude'),added=newTask('Claude added this'),hosted=newTask('Hosted thread'),toMe=newTask('Sent to me'),closed=newTask('Marked done'),note=newTask('Note to self');
 w.tasks=[toClaude,added,hosted,toMe,closed,note];for(const t of w.tasks)t.priority=2;added.originSource='agent:claude';toClaude.priority=0;toClaude.estimate=1;
 const send=(t,text,at,to)=>{setMessageDraft(w,t.id,text,null);return submitMessageDraft(w,t.id,at,to);};
 send(note,'Remember the milk',1000);send(note,'And bread',1100);
 send(toClaude,'Can you look at this?',1000,'agent:claude');send(toClaude,'Any news?',1100);
 send(added,'Please start',1000);send(added,'Still there?',1100);
 const asked=send(hosted,'First question',1000);send(toMe,'For later',1000,'owner');
 const root=send(closed,'Please check',1000,'agent:claude');w.threadsDone=[{taskId:closed.id,rootId:root.id,at:1200,author:'local'}];
 const titles=conversation=>nextCandidates(core,w,[],Date.now(),0,2,new Set(),undefined,conversation).map(c=>`${c.task.title}:${c.reason}`);
 assert.deepEqual(titles(),['Hosted thread:priority','Sent to me:priority','Marked done:priority','Note to self:priority','Claude added this:priority']);
 assert.equal(nextWaits(core,w).get(toClaude.id),'reply');assert.equal(nextWaits(core,w).has(note.id),false,'a note to self is offered, not waited on');
 const answered={replies:[{id:'c1',taskId:toClaude.id,replyTo:null,createdAt:2000,own:false,author:'Claude',text:'Invented answer'}],marks:[]};
 assert.equal(titles(answered)[0],'Asked Claude:quick','Claude replied, so it is yours again, and a quick win');
 // An agent's connection reply is someone else's: your answer to it makes the task delegated until it replies again.
 const conversation={replies:[{id:'r1',taskId:hosted.id,replyTo:asked.id,createdAt:2000,own:false,author:'Claude',text:'Invented answer'},{id:'r2',taskId:hosted.id,replyTo:'r1',createdAt:3000,own:true}],marks:[]};
 assert.ok(!titles(conversation).includes('Hosted thread:priority'));
 conversation.replies.push({id:'r3',taskId:hosted.id,replyTo:'r2',createdAt:4000,own:false,author:'Claude',text:'Invented answer'});assert.equal(titles(conversation)[0],'Hosted thread:priority');
 // A later message in a conversation marked done reopens it, so the task is delegated again.
 setMessageDraft(w,closed.id,'One more thing',root.id);submitMessageDraft(w,closed.id,1300);assert.ok(!titles(conversation).includes('Marked done:priority'));
 assert.ok(nativePriorityTasks(core,w).every(t=>t.id!==toClaude.id),'native parity is unchanged');
});
test('a question task an agent added and you answered is not offered until the agent replies',()=>{
 const w=workspace('empty'),q=newTask('Which date suits you?'),other=newTask('Ordinary'),mine=newTask('Added, never discussed');
 w.tasks=[q,other,mine];for(const t of w.tasks)t.priority=2;q.originSource=mine.originSource='agent:claude';
 const send=(t,text,at,to)=>{setMessageDraft(w,t.id,text,null);return submitMessageDraft(w,t.id,at,to);};
 const ids=conversation=>nextCandidates(core,w,[],Date.now(),0,2,new Set(),undefined,conversation).map(c=>c.task.title);
 const asked=send(q,'Friday',1000,'agent:claude');send(q,'Or Monday at a push',1100);send(mine,'Noted',1000);
 assert.deepEqual(ids(),['Ordinary','Added, never discussed']);assert.equal(nextWaits(core,w).get(q.id),'reply');
 const claude={replies:[{id:'r1',taskId:q.id,replyTo:asked.id,createdAt:2000,own:false,author:'Claude',text:'Invented answer'}],marks:[]};
 assert.deepEqual(ids(claude).slice(0,2),['Which date suits you?','Ordinary'],'the agent replied, so it is yours again');
 claude.replies.push({id:'r2',taskId:q.id,replyTo:'r1',createdAt:3000,own:true});assert.ok(!ids(claude).includes('Which date suits you?'),'and waits again once you answer');
 setMessageDraft(w,q.id,'Unsent edit',null);assert.ok(ids(claude).includes('Which date suits you?'),'an unsent draft brings it back');
});
test('repeated presses say where you are: Your next task, then 2nd of N tasks ready',()=>{
 assert.equal(nextPlace(0,4),'Your next task');assert.equal(nextPlace(1,4),'2nd of 4 tasks ready');assert.equal(nextPlace(2,4),'3rd of 4 tasks ready');assert.equal(nextPlace(3,4),'4th of 4 tasks ready');
 assert.equal(nextPlace(10,30),'11th of 30 tasks ready');assert.equal(nextPlace(11,30),'12th of 30 tasks ready');assert.equal(nextPlace(20,30),'21st of 30 tasks ready');assert.equal(nextPlace(22,30),'23rd of 30 tasks ready');
});
test('My next task puts overdue and due-soon work before priority and never offers abandoned tasks',()=>{
 const at=(d,h,m=0)=>new Date(2026,9,30+d,h,m).getTime(),now=at(0,9),w=workspace('empty'),[now1,report,call,later,dropped,blocked,soft]=['Now task','Report due 11:00 (2 h)','Overdue call','Later, due tomorrow','Abandoned Now','Blocked','Soft target 17:00, unknown estimate'].map(title=>newTask(title));
 w.tasks=[now1,report,call,later,dropped,blocked,soft];now1.priority=1;report.priority=3;report.estimate=120;report.due=at(0,11);call.priority=3;call.hardDeadline=at(0,8);later.priority=3;later.due=at(1,10);dropped.priority=1;dropped.state='dropped';dropped.due=at(0,8);blocked.priority=2;blocked.state='blocked';soft.priority=3;soft.softTarget=at(0,17);soft.estimate=60;soft.estimateDuration='PT0S';
 const before=structuredClone(w),next=nextCandidates(core,w,[],now);
 assert.deepEqual(next.map(c=>[c.task.title,c.reason]),[['Overdue call','overdue'],['Report due 11:00 (2 h)','within-estimate'],['Soft target 17:00, unknown estimate','due-today'],['Now task','priority'],['Later, due tomorrow','priority']]);
 assert.deepEqual(w,before);assert.ok(nativePriorityTasks(core,w).some(t=>t.id===dropped.id),'native parity order is unchanged');
 assert.deepEqual(next.map(c=>nextReasonText(c,now,'en-GB')),['Overdue since 08:00','Due today 11:00 · about 2 h of work, start now to finish in time','Target today 17:00','Importance Now','Importance Later']);
 for(const text of next.map(c=>nextReasonText(c,now,'en-GB'))){const words=text.toLowerCase().match(/[a-z]+/g);assert.equal(new Set(words).size,words.length,`no repeated word in "${text}"`);}
 // The overdue line says when the task was due.
 call.hardDeadline=at(-1,14);assert.equal(nextReasonText({task:call,reason:'overdue'},now,'en-GB'),'Overdue since yesterday 14:00');
 call.hardDeadline=at(-4,14);assert.equal(nextReasonText({task:call,reason:'overdue'},now,'en-GB'),`Overdue since ${new Intl.DateTimeFormat('en-GB',{weekday:'short'}).format(new Date(at(-4,14)))} 14:00`);
 call.hardDeadline=at(-20,14);assert.equal(nextReasonText({task:call,reason:'overdue'},now,'en-GB'),'Overdue since 10 Oct 14:00');
 soft.softTarget=at(0,8);assert.equal(nextReasonText({task:soft,reason:'overdue'},now,'en-GB'),'Past target since 08:00');soft.softTarget=at(0,17);
 report.due=at(1,10);assert.equal(nextReasonText({task:report,reason:'within-estimate'},now,'en-GB'),'Due tomorrow 10:00 · about 2 h of work, start now to finish in time');report.due=at(0,11);call.hardDeadline=at(0,8);
 report.estimate=90;assert.equal(nextCandidates(core,w,[],now)[1].reason,'start-soon');assert.equal(nextCandidates(core,w,[],now,0,2,new Set(),0)[1].task.id,soft.id,'with no margin it is not urgent yet');
 assert.equal(nextCandidates(core,w,[],at(0,23)).find(c=>c.task.id===later.id).reason,'priority');
 assert.equal(nextReasonText({task:Object.assign(newTask('Unranked'),{priority:1000000}),reason:'priority'}),'No importance set; first in your outline');assert.equal(nextReasonText({task:Object.assign(newTask('Numeric'),{priority:0}),reason:'priority'}),'Importance 0');
 w.messages=[{id:'m',taskId:dropped.id,author:'local',model:null,createdAt:1,text:'Sent',replyTo:null}];assert.ok(!nextCandidates(core,w,[dropped.id],now).some(c=>c.task.id===dropped.id),'an abandoned task with a changed draft is still not offered');
});
test('My next task ranks by inherited priority: a step takes its parent\'s priority and ranks no higher than it',()=>{
 const w=workspace('empty'),nextRoot=newTask('Next root'),nowParent=newTask('Now parent'),inherits=newTask('Step with no priority',nowParent.id),laterParent=newTask('Later parent'),capped=newTask('Now step under Later',laterParent.id),laterStep=newTask('Later step',laterParent.id),folder=newTask('Folder'),nowInFolder=newTask('Now task in an unprioritised folder',folder.id);
 w.tasks=[nextRoot,nowParent,inherits,laterParent,capped,laterStep,folder,nowInFolder];nextRoot.priority=2;nowParent.priority=1;inherits.priority=1000000;laterParent.priority=3;capped.priority=1;laterStep.priority=3;folder.priority=1000000;folder.completable=false;nowInFolder.priority=1;
 const before=structuredClone(w),next=nextCandidates(core,w,[],Date.now(),0,0);
 assert.deepEqual(next.map(c=>c.task.title),['Step with no priority','Next root','Now step under Later','Later step','Now task in an unprioritised folder']);
 assert.deepEqual(next.map(c=>nextReasonText(c)),['Importance Now, from Now parent','Importance Next','Importance Now','Importance Later','Importance Now']);
 assert.equal(nextReasonText(nextCandidates(core,w,[folder.id]).find(c=>c.task.id===folder.id)),'Your draft is here · No importance set; first in your outline','no ancestor has a priority; a draft brought it over its step, and it says so');
 assert.deepEqual(w,before);
 assert.deepEqual(nativePriorityTasks(core,w).map(t=>t.title),['Now step under Later','Now task in an unprioritised folder','Next root','Later step','Step with no priority'],'native parity order is unchanged');
 // The parents themselves, when a changed draft brings them in, rank by their own priority.
 assert.deepEqual(nextCandidates(core,w,[nowParent.id,laterParent.id],Date.now(),0,0).map(c=>c.task.title).slice(0,2),['Now parent','Step with no priority']);
 // A deep chain under a Now root inherits all the way down and comes before a Next root; a Now step halfway is capped and leads.
 const deep=workspace('empty'),chain=[newTask('Root')];chain[0].priority=1;for(let i=1;i<5000;i++){const t=newTask(`Step ${i}`,chain[i-1].id);t.priority=1000000;chain.push(t);}
 const tail=newTask('Next root');tail.priority=2;deep.tasks=[...chain,tail];
 assert.deepEqual(nextCandidates(core,deep,[],Date.now(),0,0).map(c=>c.task.title),['Step 4999','Next root']);
 chain[0].priority=2;chain[2500].priority=1;
 assert.deepEqual(nextCandidates(core,deep,chain.map(t=>t.id),Date.now(),0,0).map(c=>c.task.title).slice(0,4),['Step 2500','Root','Next root','Step 1'],'own priority orders within an equal effective priority');
});
test('My next task offers quick wins first, says so, and still never offers a parent or a waiting quick win',()=>{
 const at=(d,h,m=0)=>new Date(2026,9,30+d,h,m).getTime(),now=at(0,9),w=workspace('empty'),[late,minute,next,unknown,two,parent,step]=['Overdue hour','One-minute Later task','Next task','One minute, unknown estimate','Two-minute Now task','One-minute parent','Step'].map(title=>newTask(title));
 step.parent=parent.id;w.tasks=[late,minute,next,unknown,two,parent,step];late.priority=3;late.estimate=60;late.due=at(0,8);minute.priority=3;minute.estimate=1;next.priority=2;unknown.priority=1;unknown.estimate=1;unknown.estimateDuration='PT0S';two.priority=1;two.estimate=2;parent.priority=1;parent.estimate=1;step.priority=3;
 const before=structuredClone(w),offered=nextCandidates(core,w,[],now,0,2);
 assert.deepEqual(offered.map(c=>[c.task.title,c.reason]),[['One-minute Later task','quick'],['Overdue hour','overdue'],['One minute, unknown estimate','priority'],['Two-minute Now task','priority'],['Step','priority'],['Next task','priority']],'the Later step is in the Now parent\'s context, so it comes before the Next task');
 assert.equal(nextReasonText(offered[0],now,'en-GB'),'Quick win, about 1 min of work');
 assert.deepEqual(w,before);
 // The parent is a quick win by estimate but offers its step instead; More details says so.
 assert.equal(nextWaits(core,w,[],now).get(parent.id),'steps');
 // Under 5 minutes the two-minute Now task is a quick win too, ahead of the Later one; 0 turns quick wins off.
 assert.deepEqual(nextCandidates(core,w,[],now,0,5).map(c=>c.task.title).slice(0,3),['Two-minute Now task','One-minute Later task','Overdue hour']);
 assert.deepEqual(nextCandidates(core,w,[],now,0,0).map(c=>[c.task.title,c.reason]).slice(0,2),[['Overdue hour','overdue'],['One minute, unknown estimate','priority']]);
 // Time available still applies to the rest: with 15 min the overdue hour is offered as longer, after the quick win.
 assert.deepEqual(nextCandidates(core,w,[],now,15,2).map(c=>[c.task.title,c.reason]).slice(0,2),[['One-minute Later task','quick'],['Overdue hour','overdue-longer']]);
 // A quick win waits like any task: done, abandoned, an agent at work or someone else's awaited reply.
 enablePersonalFixture(w);minute.assignedActorId=w.personal.fixtureId;assert.ok(!nextCandidates(core,w,[],now).some(c=>c.task.id===minute.id));assert.equal(nextWaits(core,w,[],now).get(minute.id),'agent');
 delete minute.assignedActorId;minute.state='dropped';assert.equal(nextWaits(core,w,[],now).get(minute.id),'abandoned');minute.state='done';assert.equal(nextWaits(core,w,[],now).get(minute.id),'done');
 minute.state='open';const q=appendFixtureQuestion(w,minute.id,'Which one?',1000);setMessageDraft(w,minute.id,'That one',q.id);submitMessageDraft(w,minute.id,2000);assert.equal(nextWaits(core,w,[],now).get(minute.id),'reply');
 assert.ok(!nextCandidates(core,w,[],now).some(c=>c.task.id===minute.id));
});
test('a task a hard deadline needs first is offered by that derived date with a needed-by reason',()=>{
 const at=(d,h,m=0)=>new Date(2026,9,30+d,h,m).getTime(),now=at(0,9),w=workspace('empty'),report=newTask('Send the report'),write=newTask('Write the summary',report.id),numbers=newTask('Get the numbers'),ask=newTask('Ask finance'),ownLater=newTask('Book the room'),nowTask=newTask('Tidy the inbox');
 w.tasks=[report,write,numbers,ask,ownLater,nowTask];for(const t of w.tasks)t.priority=3;nowTask.priority=1;
 report.hardDeadline=at(0,12);report.estimate=60;write.estimate=30;write.dependencies=[numbers.id];numbers.estimate=15;numbers.dependencies=[ask.id];ask.estimate=10;ownLater.due=at(0,10,15);ownLater.estimate=30;ownLater.dependencies=[ask.id];
 let next=nextCandidates(core,w,[],at(0,8,9));
 assert.deepEqual(next.map(c=>[c.task.title,c.reason]),[['Tidy the inbox','priority'],['Ask finance','priority']],'nothing is urgent yet; blocked tasks wait');
 assert.deepEqual(nextCandidates(core,w,[],at(0,8,10)).map(c=>[c.task.title,c.reason]),[['Ask finance','needed-by'],['Tidy the inbox','priority']]);
 assert.deepEqual(nextCandidates(core,w,[],now,0,2,new Set(),0).map(c=>c.reason),['priority','priority'],'with no margin, not at 09:00');
 // At 10:10 Ask finance is within its 10 minutes of 10:15; the booking's due date never starts a path.
 next=nextCandidates(core,w,[],at(0,10,10));assert.deepEqual(next.map(c=>[c.task.title,c.reason]),[['Ask finance','needed-by'],['Tidy the inbox','priority']]);
 assert.equal(nextReasonText(next[0],at(0,10,10),'en-GB'),'Needed by today 10:15 for Send the report');assert.equal(next[0].needed.for.id,report.id);
 ask.state='done';next=nextCandidates(core,w,[],at(0,10,20));
 assert.deepEqual(next.map(c=>[c.task.title,c.reason]),[['Book the room','overdue'],['Get the numbers','needed-by'],['Tidy the inbox','priority']]);
 assert.equal(nextReasonText(next[1],at(0,10,20),'en-GB'),'Needed by today 10:30 for Send the report');assert.equal(nextReasonText(next[0],at(0,10,20),'en-GB'),'Overdue since 10:15');
 // A derived date far away leaves the ordinary priority reason; a soft target never starts a path.
 report.hardDeadline=at(3,12);next=nextCandidates(core,w,[],at(0,10,20));assert.equal(next.find(c=>c.task.id===numbers.id).reason,'priority');
 delete report.hardDeadline;report.softTarget=at(0,12);next=nextCandidates(core,w,[],at(0,11,50));assert.equal(next.find(c=>c.task.id===numbers.id).reason,'priority');
 // Time available still applies to a derived date that is not yet overdue; a passed derived date is offered as overdue for the deadline task.
 report.hardDeadline=at(0,12);delete report.softTarget;numbers.estimate=60;assert.equal(nextWaits(core,w,[],at(0,10,20),15).get(numbers.id),'time');assert.equal(nextCandidates(core,w,[],at(0,11,30),15).find(c=>c.task.id===numbers.id).reason,'needed-overdue');
});
test('an unkept task an agent added is neither a quick win nor urgent until kept; it still ranks by its priority',()=>{
 const now=new Date(2026,9,30,9).getTime(),w=workspace('empty'),[mine,added,later]=['Owner task','Added by an agent','Later task'].map(title=>newTask(title));
 w.tasks=[mine,added,later];mine.priority=1;added.priority=2;added.estimate=1;added.due=now-3600000;later.priority=3;later.estimate=1;
 assert.deepEqual(nextCandidates(core,w,[],now,0,5).map(c=>[c.task.title,c.reason]),[['Added by an agent','quick'],['Later task','quick'],['Owner task','priority']],'kept, a 1-minute overdue task comes first');
 const unkept=new Set([added.id]),offered=nextCandidates(core,w,[],now,0,5,unkept);
 assert.deepEqual(offered.map(c=>[c.task.title,c.reason]),[['Later task','quick'],['Owner task','priority'],['Added by an agent','priority']]);
 assert.doesNotMatch(nextReasonText(offered[2],now,'en-GB'),/Quick win|Overdue/);
 assert.deepEqual(nextCandidates(core,w,[],now,0,0,unkept).map(c=>[c.task.title,c.reason]),[['Owner task','priority'],['Added by an agent','priority'],['Later task','priority']],'without quick wins its past due date does not make it urgent');
 assert.deepEqual(nextWaits(core,w,[],now,0,unkept),new Map(),'waits agree with the offer');
});
// An agent holding a lease on a task it was not given (agent-working.ts): Next leaves the task to it, then offers it again.
test('My next task leaves a task an agent is working on, and offers it again at its normal rank when that lapses',()=>{
 const w=workspace('empty'),a=newTask('Answer the owner'),b=newTask('Other');a.priority=1;b.priority=2;w.tasks=[a,b];
 const at=Date.parse('2026-11-09T10:42:00Z'),base={replies:[],marks:[]},working={...base,working:new Set([a.id])};
 const titles=conversation=>nextCandidates(core,w,[],at,0,2,new Set(),undefined,conversation).map(c=>c.task.title);
 assert.deepEqual(titles(base),['Answer the owner','Other']);
 assert.deepEqual(titles(working),['Other'],'working: out of Next');
 assert.equal(nextWaits(core,w,[],at,0,new Set(),undefined,working).get(a.id),'agent');
 assert.deepEqual(titles({...base,working:new Set()}),['Answer the owner','Other'],'lapsed: back at its rank');
});
test('archiving the latest item leaves the task as the tick does; archived messages keep their conversations for done marks',()=>{
 const now=86400000,none={base:-Infinity,tasks:new Map()};
 const setup=()=>{
  const w=workspace('empty'),t=newTask('Invented archived answer'),other=newTask('Invented other');w.tasks=[t,other];for(const x of w.tasks)x.priority=2;
  const replies=[],marks=[];
  const ask=(text,at)=>{setMessageDraft(w,t.id,text,null);return submitMessageDraft(w,t.id,at,'agent:claude').id;};
  const post=(id,at,replyTo,own=false)=>{w.messages.push({id,taskId:t.id,author:own?'local':'agent:claude',model:null,createdAt:at,text:`Invented ${id}`,replyTo});replies.push({id,taskId:t.id,replyTo,createdAt:at,own,author:own?'owner':'Claude',text:`Invented ${id}`});return id;};
  const talk=()=>({replies,marks,seen:none});
  // answered (with the time of the answer), neutral (offered at its own rank), or waiting (left out until someone writes).
  const standing=()=>{const c=nextCandidates(core,w,[],now,0,2,new Set(),undefined,talk(),null).find(c=>c.task.id===t.id),wait=nextWaits(core,w,[],now,0,new Set(),undefined,talk(),null).get(t.id);
   return c?.answered?`answered ${c.answered.at}`:c&&!wait?'neutral':`waiting ${wait}`;};
  const archive=id=>setMessageArchived(w,t.id,id,true),tick=(root,at)=>marks.push({taskId:t.id,rootId:root,at});
  return {w,t,ask,post,standing,archive,tick,marks};
 };
 {const x=setup(),q=x.ask('Invented ask',1000);x.post('a1',2000,q);
  assert.equal(x.standing(),'answered 2000');
  x.tick(q,2500);const ticked=x.standing();x.marks.length=0;
  x.archive('a1');assert.equal(x.standing(),ticked,'(a) the newest answer archived: as the tick');assert.equal(ticked,'neutral');}
 {const x=setup(),q=x.ask('Invented ask',1000);x.post('a1',2000,q);x.post('a2',3000,'a1');
  x.archive('a2');assert.equal(x.standing(),'neutral','(b) an older answer is not brought back as fresh');}
 {const x=setup(),q=x.ask('Invented ask',1000);x.post('a1',2000,q);x.post('r1',3000,'a1',true);
  assert.match(x.standing(),/^waiting /,'his reply leaves the task to Claude');
  x.archive('r1');assert.equal(x.standing(),'neutral','(c) his own reply archived: Claude’s earlier answer does not rise again');}
 {const x=setup(),q=x.ask('Invented ask',1000);x.post('a1',2000,q);x.post('a2',3000,'a1');
  x.archive('a1');assert.equal(x.standing(),'neutral','(d) the newer post answers no message of his, so it takes him nowhere');}
 {const x=setup(),q=x.ask('Invented ask',1000);x.post('a1',2000,q);x.archive(q);
  assert.equal(x.standing(),'answered 2000','his first message archived, the answer still waits');
  x.tick(q,2500);assert.equal(x.standing(),'neutral','the done mark on the archived first message applies');}
 {const x=setup(),q=x.ask('Invented ask',1000);x.post('a1',2000,q);x.tick(q,2500);x.post('r1',3000,'a1',true);x.archive('r1');
  assert.equal(doneThreads(x.w.messages,x.marks).length,0,'an archived reply newer than the mark reopens the conversation, as the view shows');
  assert.equal(x.standing(),'neutral','and, archived, leaves the task neutral');}
 {const x=setup(),q=x.ask('Invented ask',1000);x.post('a1',2000,q);x.tick(q,2500);const q2=x.ask('Invented second ask',3000);
  assert.match(x.standing(),/^waiting /,'one conversation done, another open and unanswered by Claude: waiting');
  x.post('a2',4000,q2);assert.equal(x.standing(),'answered 4000','and answered in the open one: answered');}
});
test('Next takes him to an agent\'s post only when it needs him: one that says so until he answers, a plain answer only while unread and never on an agent\'s task',()=>{
 const w=workspace('empty'),other=newTask('Invented other'),plan=newTask('Invented plan'),step=newTask('Invented step',plan.id),assigned=newTask('Invented assigned'),tagged=newTask('Invented tagged'),his=newTask('Invented step of his',tagged.id);
 w.tasks=[other,plan,step,assigned,tagged,his];for(const t of w.tasks)t.priority=2;other.priority=1;assigned.assignedActorId='invented-agent';tagged.tags=['agent:claude'];tagged.originSource='agent:claude';
 const now=86400000,send=(t,text,at,to='agent:claude')=>{setMessageDraft(w,t.id,text,null);return submitMessageDraft(w,t.id,at,to);};
 const asks=new Map([plan,assigned,tagged].map(t=>[t.id,send(t,'Invented question on '+t.title,1000)]));
 const post=(t,extra={})=>({id:'r-'+t.id,taskId:t.id,replyTo:asks.get(t.id)?.id??null,createdAt:3000,own:false,author:'Claude',text:'Invented answer',...extra});
 const none={base:-Infinity,tasks:new Map()},all=extra=>[plan,assigned,tagged].map(t=>post(t,extra)),talk=(replies,extra={})=>({replies,marks:[],seen:none,...extra}),read=at=>({seen:{base:-Infinity,tasks:new Map([plan,assigned,tagged].map(t=>[t.id,at]))}});
 const offered=c=>nextCandidates(core,w,[],now,0,2,new Set(),undefined,c,null),answers=c=>offered(c).filter(x=>x.answered).map(x=>x.task.title),titles=c=>offered(c).map(x=>x.task.title);
 const consistent=c=>{const shown=new Set(titles(c)),left=nextWaits(core,w,[],now,0,new Set(),undefined,c,null);assert.deepEqual(w.tasks.filter(t=>!shown.has(t.id)&&!shown.has(t.title)).map(t=>t.id).sort(),[...left.keys()].sort());};
 // Plain: the unassigned one, once.
 for(const extra of[{},{needsYou:false}]){const c=talk(all(extra));assert.deepEqual(answers(c),['Invented plan'],'never an agent\'s own task, assigned or tagged');consistent(c);}
 assert.deepEqual(answers(talk(all(),read(3000))),[],'read: gone');assert.deepEqual(answers(talk(all(),read(2999))),['Invented plan'],'only something older was on screen');
 const marked=structuredClone(w);markRead(marked,'owner',plan.id,3000);assert.deepEqual(nextCandidates(core,marked,[],now,0,2,new Set(),undefined,talk(all()),null).filter(x=>x.answered),[],'read on another device: gone here');
 assert.deepEqual(answers(talk(all(),{working:new Set([plan.id])})),[],'the agent is still at work on it');
 assert.deepEqual(answers(talk([post(plan,{answers:[],replyTo:null})])),[],'an interim post answers nothing of his');
 assert.deepEqual(answers(talk([post(plan,{replyTo:null,answers:[asks.get(plan.id).id]})])),['Invented plan']);
 assert.deepEqual(answers(talk([post(plan,{replyTo:null})])),['Invented plan'],'an agent that names nothing: its first post after his message');
 assert.deepEqual(answers(talk([post(plan,{replyTo:null}),post(plan,{id:'more',replyTo:null,createdAt:3500})])),[],'and what it adds after that answers nothing');
 assert.equal(nextReasonText(offered(talk(all())).find(x=>x.answered),now,'en-GB'),'Claude answered · Importance Next');
 const needs=all({needsYou:true});
 for(const c of[talk(needs),talk(needs,read(3000)),talk(needs,{seen:{base:5000,tasks:new Map()}})]){assert.deepEqual(answers(c).sort(),['Invented assigned','Invented plan','Invented tagged']);consistent(c);}
 assert.equal(nextReasonText(offered(talk(needs,read(3000))).find(x=>x.answered),now,'en-GB'),'Claude needs an answer: Invented answer · Importance Next');
 assert.ok(answers(talk([...needs,post(assigned,{id:'later',createdAt:4000,answers:[],replyTo:null})],read(4000))).includes('Invented assigned'),'a later note of the agent\'s does not take it back');
 assert.ok(!answers(talk(needs,{marks:[{taskId:assigned.id,rootId:asks.get(assigned.id).id,at:3500}]})).includes('Invented assigned'),'marked done');
 assert.deepEqual(answers(talk([{...post(assigned,{needsYou:true}),to:'agent:codex'}])),[],'to another agent');
 assert.deepEqual(answers(talk([post(other,{needsYou:true,replyTo:null})])),['Invented other'],'where he never wrote too');
 assert.ok(answers(talk([post(assigned,{replyTo:null,text:'Question: Invented question?\nDefault: Yes'})],read(3000))).includes('Invented assigned'));
 const passed=offered(talk(needs,{passed:new Map([[assigned.id,3000]])})).find(x=>x.task.id===assigned.id);assert.equal(passed.answered.passed,true,'moved on from in this page: still offered, in its plain place');
 send(assigned,'Invented decision',4000);assert.ok(!answers(talk(needs)).includes('Invented assigned'),'he answered');consistent(talk(needs));
 for(const c of[talk([]),talk(all()),talk(all(),read(3000)),talk(needs)])assert.ok(titles(c).includes('Invented step of his'));
 assert.ok(!titles(talk(all({text:'Closed by Claude: invented reason'}))).some(x=>['Invented assigned','Invented tagged'].includes(x)),'a status post is not an answer');
});
const betaNavigation=async()=>{const{build}=await import('esbuild');const r=await build({entryPoints:[new URL('../src/priority-navigation.ts',import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'neutral',define:{'globalThis.TASKANDEYE_BETA':'true',TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))},loader:{'.css':'empty'}});return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));};
test('a realistic list: › visits only what needs him, in priority order, and none of the agents’ “I’m on it” tasks',async()=>{
 const{nextCandidates,unreadAnswers}=await betaNavigation();
 const w=workspace('empty');w.priorityPolicy='decimal-v1';
 const now=Date.UTC(2026,11,23,4,41),T=now-3*3600000,replies=[],read=new Map(),add=(title,priority,{agent=false,parent=null,said,...post}={},...rest)=>{
  const t=newTask('Invented '+title,parent,w);t.priority=priority;t.estimate=30;if(agent){t.tags=['agent:claude'];t.originSource='agent:claude';}w.tasks.push(t);
  if(said!==undefined){setMessageDraft(w,t.id,'Invented request',null);const m=submitMessageDraft(w,t.id,T,'agent:claude');replies.push({id:'r-'+t.id,taskId:t.id,replyTo:m.id,createdAt:T+60000,own:false,author:'Claude',text:said,answers:[m.id],...post});}
  return t;
 };
 for(let i=0;i<12;i++)add(`on it ${i}`,String(20+i),{agent:i%2===0,said:'I’m on it: being built now.',...(i%3?{answers:[],replyTo:null}:{needsYou:false})});
 add('asks one','9',{agent:true,said:'Which colour?',needsYou:true});add('asks two','3',{said:'Blue or green?',needsYou:true});add('asks three','6',{agent:true,said:'Question: Ship it?\nDefault: No'});
 const held=add('big job','15',{agent:true,said:'I’m on it.',answers:[],replyTo:null});add('step of his','1',{parent:held.id});
 add('plain unread','4',{said:'It’s 42.'});add('plain unread for the agent','30',{agent:true,said:'It’s 43.'});
 const seen=add('plain read','0.5',{said:'It’s 44.'});read.set(seen.id,T+60000);
 const back=add('handed back','8',{said:'Released by Claude: needs your key',answers:undefined});
 add('his own','2');
  const c={replies,marks:[],seen:{base:-Infinity,tasks:read}},visits=(x=c)=>nextCandidates(core,w,[],now,0,0,new Set(),undefined,x,null).map(x=>x.task.title.replace('Invented ',''));
 // big job is worth 15, so its step, worth 15 x 1, leads.
 assert.deepEqual(visits(),['step of his','asks one','handed back','asks three','plain unread','asks two','his own','plain read'],'the read answer last of all');
 assert.equal(unreadAnswers(w,c,now).size,18,'and every unread post is in the one list');
 const later=now+2*86400000,after=nextCandidates(core,w,[],later,0,0,new Set(),undefined,c,null).map(x=>x.task.title);assert.ok(after.includes('Invented on it 3'),'an agent that said it was on it and never came back');
});
test('an agent’s word that it is on it is told from an answer',()=>{
 for(const t of['On it.','I’m on it: being built now.','**Working on this now.** Live tonight.','Ok, building it.','Understood. Started.','Being built','Still working on the export.','I am looking into it.'])assert.equal(underWay(t),true,t);
 for(const t of['It’s 42.','On it, but which colour?','Done: the kettle is fixed.','It’s built.','Working on Tuesdays costs £40, so book Monday.'.replace('Working on','We work on'),'I need the key to go on.','Building regulations: see the note.'.replace('Building','The building'),'Started. '+'x'.repeat(500)])assert.equal(underWay(t),false,t);
});
test('every unread answer is listed, those Next leaves out too, with the ones that need him said so',()=>{
 const w=workspace('empty'),a=newTask('Invented tagged'),b=newTask('Invented told');w.tasks=[a,b];a.tags=['agent:claude'];
 setMessageDraft(w,a.id,'Invented question',null);const q=submitMessageDraft(w,a.id,1000,'agent:claude');
 const c={replies:[{id:'r1',taskId:a.id,replyTo:q.id,createdAt:2000,own:false,author:'Claude',text:'Invented answer'},{id:'r2',taskId:b.id,replyTo:null,createdAt:3000,own:false,author:'Codex',text:'Invented decision?',needsYou:true}],marks:[],seen:{base:-Infinity,tasks:new Map()}};
 assert.deepEqual([...unreadAnswers(w,c,4000)],[[a.id,{agent:'Claude',id:'r1',at:2000,text:'Invented answer'}],[b.id,{agent:'Codex',id:'r2',at:3000,text:'Invented decision?',needs:true}]]);
 assert.deepEqual([...unreadAnswers(w,{...c,seen:{base:-Infinity,tasks:new Map([[a.id,2000]])}},4000).keys()],[b.id]);
});
// Two tabs keep one record of what this device has shown and which tasks are live: the newer time per task wins.
test('seen and live records from two tabs merge, start with a base, and keep a time while an answer it covers could come back',()=>{
 const a={base:100,replies:false,tasks:{x:150,y:300}},b={base:120,replies:true,tasks:{x:200,z:130}};
 assert.deepEqual(mergeSeen(a,b),{base:120,replies:true,tasks:{x:200,y:300,z:130}},'the newer time per task, the base begun with the replies');
 assert.equal(mergeSeen({...a,replies:true},b).base,100,'else the earlier base');
 assert.deepEqual(mergeLive({x:[100,true],y:[300,false]},{x:[200,false],z:[50,true]}),{x:[200,false],y:[300,false],z:[50,true]});
 assert.equal(startSeen(undefined,[{at:5}],null,true,true),undefined,'connection awaited: no record yet');
 assert.deepEqual(startSeen(undefined,[{at:5}],[{at:3},{at:20}],true,true),{base:20,replies:true,tasks:{}},'begun with the snapshot');
 // No connection, or the wait stopped: it starts from the workspace.
 assert.equal(startSeen(undefined,[],null,false,true),undefined);
 const started=startSeen(undefined,[{at:5}],null,false,true);assert.deepEqual(started,{base:5,replies:false,tasks:{}});
 assert.equal(startSeen(started,[{at:5}],null,false,true),started,'unchanged while replies are not all loaded');
 const raised=startSeen(started,[{at:5}],[{at:3},{at:20}],false,true);assert.deepEqual(raised,{base:20,replies:true,tasks:{}});
 assert.equal(startSeen(raised,[{at:5}],[{at:30}],false,true),raised,'once: a later reply stays fresh');
 assert.deepEqual(startSeen(started,[{at:5}],[{at:3},{at:20}],false,false),{base:5,replies:true,tasks:{}},'hosted: the base stays');
 // Pruning: x keeps its time while an agent item over the base and not after it exists; y's are under the base, z has none, gone is gone.
 const agents=new Map([['x',[180]],['y',[90]],['z',[]]]),record={base:100,replies:true,tasks:{x:200,y:300,z:150,gone:400}};
 assert.deepEqual(pruneSeen(record,agents,true).tasks,{x:200});
 assert.equal(pruneSeen(record,agents,false),record,'nothing is dropped while the replies this device has had are not all loaded');
 assert.deepEqual(pruneSeen({...record,replies:false},agents,false).tasks,{x:200});
});
test('a seen time stays while an earlier answer could come back: the owner\'s later message deleted; archived, it does not come back',()=>{
 const w=workspace('empty'),a=newTask('Invented deleted'),b=newTask('Invented archived'),now=86400000;w.tasks=[a,b];
 const send=(t,text,at)=>{setMessageDraft(w,t.id,text,null);return submitMessageDraft(w,t.id,at);};
 for(const t of [a,b]){send(t,'Invented question',500);w.messages.push({id:'post-'+t.id,taskId:t.id,author:'agent:claude',model:'invented-model',createdAt:1000,text:'Invented answer',replyTo:null});}
 const ma=send(a,'Invented reply',2000),mb=send(b,'Invented reply',2000);deleteMessage(w,a.id,ma.id,2100);setMessageArchived(w,b.id,mb.id,true);
 const agents=agentItems(w,[{taskId:a.id,createdAt:1500,own:true},{taskId:b.id,createdAt:1600,own:false}]);
 assert.deepEqual(Object.fromEntries(agents),{[a.id]:[1000],[b.id]:[1600,1000]},'agent posts, and replies not the owner\'s');
 const kept=pruneSeen({base:0,replies:true,tasks:{[a.id]:2000,[b.id]:2000}},agents,true).tasks;assert.deepEqual(kept,{[a.id]:2000,[b.id]:2000});
 const fresh=tasks=>nextCandidates(core,w,[],now,0,2,new Set(),undefined,{replies:[],marks:[],seen:{base:0,tasks}},null).filter(c=>c.answered).map(c=>[c.task.title,c.answered.seen]);
 assert.deepEqual(fresh(new Map(Object.entries(kept))),[],'the owner\'s reply deleted, the answer he has read stays read');
 assert.deepEqual(fresh(new Map()),[['Invented deleted',false]],'without the kept times the read answer would read as fresh');
 assert.deepEqual(nextCandidates(core,w,[],now,0,2).filter(c=>c.answered),[],'with no seen record, nothing is fresh');
});
test('the conversation in view marks what it showed when the owner moves on, hides the page, or switches pane, and nothing while out of view',()=>{
 const marks=[],screen=new OnScreen((w,t,at)=>marks.push([w,t,at]),undefined,0);
 screen.see('w','a',100);screen.see('w','a',150);screen.leave();assert.deepEqual(marks,[['w','a',150]],'Next: the newest item it showed');
 screen.hide();screen.see('w',null,-Infinity);assert.deepEqual(marks.slice(1),[['w','a',150]],'hidden: marked once, then out of view');
 screen.see('w','a',100);screen.see('w',null,-Infinity);screen.see('w',null,-Infinity);assert.deepEqual(marks.slice(2),[['w','a',100]],'a redraw while out of view raises nothing');
 screen.see('w','a',300);screen.see('w','b',50);screen.see('v','b',50);assert.deepEqual(marks.slice(3),[['w','a',300],['w','b',50]],'another task or workspace leaves the one before');
 screen.see('w','c',-Infinity);screen.hide();assert.equal(marks.length,6,'a task with nothing shown marks nothing');
});
test('an answer counts as read once it has been on screen for two seconds, and never one that came after',t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});
 const marks=[],read=[],screen=new OnScreen((w,task,at)=>marks.push([task,at]),(w,task,at)=>read.push([task,at]));
 screen.see('w','a',100);t.mock.timers.tick(1900);screen.see('w','b',50);assert.deepEqual([marks,read],[[],[]],'passed on the way to another task');
 t.mock.timers.tick(1000);screen.see('w','b',70);t.mock.timers.tick(1100);assert.deepEqual(read,[['b',50]],'heard while still in view');
 screen.hide();assert.deepEqual(marks,[['b',50]],'the one that had just arrived is not read');
 t.mock.timers.tick(9000);assert.deepEqual(read,[['b',50]]);
 screen.see('w','b',70);screen.see('w','b',70);t.mock.timers.tick(2000);assert.deepEqual(read.at(-1),['b',70],'back for long enough');
});
test('the done steps under a finished parent list most recent first, capped with a count, direct steps only',()=>{
 const w=workspace('empty'),p=newTask('Parent'),a=newTask('Alpha',p.id),b=newTask('Beta',p.id),c=newTask('Gamma',p.id),d=newTask('Dropped',p.id),open=newTask('Open',p.id),deep=newTask('Deep',a.id);
 w.tasks=[p,a,b,c,d,open,deep];for(const t of [a,b,c,deep])t.state='done';d.state='dropped';
 assert.deepEqual(doneSteps(w,p.id).steps.map(t=>t.title),['Gamma','Beta','Alpha'],'no history: last added first');
 w.taskOperations=[{id:'1',taskId:b.id,at:5000,author:'local',model:null,kind:'complete',scope:'task',changes:[{taskId:b.id,title:'Beta',before:'open',after:'done'}]},{id:'2',taskId:a.id,at:3000,author:'local',model:null,kind:'complete',scope:'task',changes:[{taskId:a.id,title:'Alpha',before:'open',after:'done'}]}];
 assert.deepEqual(doneSteps(w,p.id).steps.map(t=>t.title),['Beta','Alpha','Gamma'],'completed steps by time, undated after');
 const many=Array.from({length:11},(_,i)=>newTask(`Step ${i}`,p.id));for(const t of many)t.state='done';w.tasks.push(...many);
 const r=doneSteps(w,p.id);assert.equal(r.steps.length,8);assert.equal(r.more,6);assert.deepEqual(doneSteps(w,open.id),{steps:[],more:0});
});
test('a done conversation stays done when its first message is deleted',()=>{
 const w=workspace('empty'),t=newTask('Invented done ask');w.tasks=[t];t.priority=2;
 const send=(text,at,replyTo)=>{setMessageDraft(w,t.id,text,replyTo);return submitMessageDraft(w,t.id,at,'agent:claude');};
 const root=send('Invented question',1000,null);send('Invented follow-up',1100,root.id);w.threadsDone=[{taskId:t.id,rootId:root.id,at:1200,author:'local'}];
 const titles=()=>nextCandidates(core,w).map(c=>c.task.title);
 assert.deepEqual(titles(),['Invented done ask']);deleteMessage(w,t.id,root.id,1300);assert.deepEqual(titles(),['Invented done ask']);
});
// Three characters at most, so it is read inside the task bar's flag; the tooltip says the figure in full.
test('the flag\'s figure is the Priority in at most three characters',()=>{
 const flag=n=>flagFigure({importance:'1',status:2,urgency:1,priority:n});
 for(const[n,text]of[[0,'0'],[.0166667,'.02'],[.04,'.04'],[.6962,'.7'],[.997,'1'],[1,'1'],[1.04,'1'],[3.6,'3.6'],[9.96,'10'],[20.8,'21'],[208,'208'],[999.6,'1k'],[1000,'1k'],[12345,'12k'],[99600,'.1M'],[500000,'.5M'],[970000,'1M'],[3e9,'3B'],[1e26,'e26'],[1e120,'e99']]){assert.equal(flag(n),text,String(n));assert.ok(flag(n).length<=3);}
 assert.equal(flagFigure({importance:'21',status:1,urgency:1,priority:0}),'21','nothing else multiplying it, the importance itself');
});
