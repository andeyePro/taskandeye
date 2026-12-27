// Session undo (src/undo-history.ts): each step goes back only where nothing has changed it since, the task history only
// grows, and a change from another device or an agent between the action and the undo stays. Invented tasks only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {workspace,newTask,validate,upgradeWorkspaceEdit} from '../.test-output/model.mjs';
import {applyCompletion,completionPreview} from '../.test-output/completion.mjs';
import {applyOutlineMove,previewOutlineMove} from '../.test-output/outline-moves.mjs';
import {mergeWorkspaces} from '../.test-output/merge.mjs';
import {applyAction} from '../.test-output/agent-exchange.mjs';
import {History,applyStep,recordStep,takeStep} from '../.test-output/undo-history.mjs';
import {keptNote} from '../.test-output/task-edits.mjs';
import {undoShortcut} from '../.test-output/keyboard-shortcuts.mjs';

const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
let ids=0;const id=()=>`op-${++ids}`;
function fixture(...titles){const w=workspace('empty');for(const title of titles)w.tasks.push(newTask(title,null,w));return validate(w);}
const by=(w,title)=>w.tasks.find(t=>t.title===title);
const edit=(w,f)=>{const next=structuredClone(w);f(next);return validate(next);};
const step=(before,after,label='changed',target=null,visit)=>recordStep(before,after,label,target,visit);
const roots=w=>w.tasks.filter(t=>t.parent===null).map(t=>t.title);

test('a title and notes edit goes back, and a field another device changed since stays, by name',()=>{
 const w0=fixture('Invented board pack'),t=w0.tasks[0].id;
 const w1=edit(w0,w=>{w.tasks[0].title='Invented board pack v2';w.tasks[0].context='Invented notes';});
 const s=step(w0,w1,'edited “Invented board pack”',t);
 assert.deepEqual(Object.keys(s.tasks[0].fields).sort(),['context','title']);
 const remote=edit(w1,w=>{w.tasks[0].context='Invented notes from the phone';});
 const merged=mergeWorkspaces(w1,w1,remote).workspace;
 const out=applyStep(merged,s,'undo',5000,id);
 assert.equal(out.workspace.tasks[0].title,'Invented board pack');
 assert.equal(out.workspace.tasks[0].context,'Invented notes from the phone','the other device’s notes stay');
 assert.deepEqual([out.applied,out.skipped],[1,['Invented board pack']]);
 const back=applyStep(out.workspace,s,'redo',6000,id);
 assert.equal(back.workspace.tasks[0].title,'Invented board pack v2');assert.equal(back.workspace.tasks[0].context,'Invented notes from the phone');
});

test('an agent’s write between the action and the undo is kept',()=>{
 const w0=fixture('Invented report'),t=w0.tasks[0].id;
 const w1=edit(w0,w=>{w.tasks[0].context='Invented owner notes';w.tasks[0].title='Invented report, owner';});
 const s=step(w0,w1,'edited',t);
 const agent=structuredClone(w1);assert.ok(applyAction(agent,{kind:'edit',task:t,agent:'claude',fields:{title:'Invented report, agent'}}));
 const out=applyStep(validate(agent),s,'undo',5000,id);
 assert.equal(out.workspace.tasks[0].title,'Invented report, agent','the agent’s title stays');
 assert.equal(out.workspace.tasks[0].context,'','the owner’s own notes go back');
 assert.deepEqual(out.skipped,['Invented report, agent']);
});

test('typing in one visit to a field is one step, a visit that ends where it began is none, and another visit is its own',()=>{
 const h=new History(),w0=fixture('Invented'),t=w0.tasks[0].id;
 const w1=edit(w0,w=>{w.tasks[0].title='Invented a';}),w2=edit(w1,w=>{w.tasks[0].title='Invented ab';});
 h.record(step(w0,w1,'edited',t,'v1'));h.record(step(w1,w2,'edited',t,'v1'));
 assert.deepEqual(h.next('undo').tasks[0].fields.title,['Invented','Invented ab']);
 h.record(step(w2,w0,'edited',t,'v1'));assert.equal(h.next('undo'),undefined,'back where it began');
 h.record(step(w0,w1,'edited',t,'v1'));h.record(step(w1,w2,'edited',t,'v2'));
 const top=h.next('undo');assert.deepEqual(top.tasks[0].fields.title,['Invented a','Invented ab']);
 h.settle(top,'undo',true);assert.deepEqual(h.next('undo').tasks[0].fields.title,['Invented','Invented a']);
});

test('a new owner step clears redo; a change from elsewhere does not, and redo then skips only what it changed',()=>{
 const h=new History(),w0=fixture('Invented one','Invented two'),[a,b]=w0.tasks.map(t=>t.id);
 const w1=edit(w0,w=>{w.tasks[0].context='Invented A';}),s=step(w0,w1,'edited',a);h.record(s);
 const u=applyStep(w1,s,'undo',1,id);h.settle(s,'undo',u.applied>0);assert.equal(h.next('redo'),s);
 const remote=edit(u.workspace,w=>{w.tasks[1].context='Invented remote';});
 assert.equal(h.next('redo'),s,'a remote change leaves redo');
 assert.equal(applyStep(remote,s,'redo',2,id).workspace.tasks[0].context,'Invented A');
 const w2=edit(remote,w=>{w.tasks[1].title='Invented two, again';});h.record(step(remote,w2,'edited',b));
 assert.equal(h.next('redo'),undefined,'a new step clears redo');
});

test('undoing a subtree completion reopens each task to its own earlier state; a child done before stays done; history only grows',()=>{
 const w=fixture('Invented parent'),p=w.tasks[0];
 const done=newTask('Invented done before',p.id,w),open=newTask('Invented open child',p.id,w),blocked=newTask('Invented blocked child',p.id,w),grand=newTask('Invented grandchild',open.id,w);
 done.state='done';blocked.state='blocked';w.tasks.push(done,open,blocked,grand);validate(w);
 const w1=applyCompletion(core,w,completionPreview(w,p.id),'subtree',4000);
 const s=step(w,w1,'completed “Invented parent” and its subtasks',p.id);
 assert.equal(s.blocked,undefined);
 const out=applyStep(w1,s,'undo',5000,id).workspace;
 assert.deepEqual(out.tasks.map(t=>[t.title,t.state]),[['Invented parent','open'],['Invented done before','done'],['Invented open child','open'],['Invented blocked child','blocked'],['Invented grandchild','open']]);
 assert.equal(out.taskOperations.length,w1.taskOperations.length+4,'one reopen for each task that was open or blocked; none removed');
 assert.ok(out.taskOperations.slice(1).every(op=>op.kind==='reopen'&&op.changes.length===1&&op.changes[0].before==='done'));
 assert.deepEqual(out.taskOperations.slice(0,1),w1.taskOperations);
 const again=applyStep(out,s,'redo',6000,id).workspace;
 assert.deepEqual(again.tasks.map(t=>t.state),['done','done','done','done','done']);
 assert.equal(again.taskOperations.at(-1).kind,'complete');assert.equal(again.taskOperations.at(-1).scope,'subtree');
});

test('a completion another device reopened since is left as it is; abandon and reopen round-trip',()=>{
 const w=fixture('Invented solo','Invented other'),t=w.tasks[0].id;
 const w1=applyCompletion(core,w,completionPreview(w,t),'task',4000),s=step(w,w1,'completed',t);
 const reopened=applyCompletion(core,w1,completionPreview(w1,t),'reopen',4500);
 const out=applyStep(reopened,s,'undo',5000,id);assert.equal(out.workspace,null);assert.deepEqual(out.skipped,[],'already as the undo would leave it');
 const w2=applyCompletion(core,w,completionPreview(w,t),'abandon',4000),a=step(w,w2,'abandoned',t);
 const back=applyStep(w2,a,'undo',5000,id).workspace;assert.equal(back.tasks[0].state,'open');assert.equal(back.taskOperations.at(-1).kind,'reopen');
 const w3=applyCompletion(core,w1,completionPreview(w1,t),'reopen',4600),r=step(w1,w3,'reopened',t);
 assert.equal(applyStep(w3,r,'undo',5000,id).workspace.tasks[0].state,'done');
});

test('going back to done never leaves a timer running on the task',()=>{
 const w=fixture('Invented timed'),t=w.tasks[0].id,done=applyCompletion(core,w,completionPreview(w,t),'task',4000);
 const open=applyCompletion(core,done,completionPreview(done,t),'reopen',4500),s=step(done,open,'reopened',t);
 const timed=edit(open,x=>{x.timer={taskId:t,startedAt:4600};});
 assert.deepEqual(applyStep(timed,s,'undo',5000,id),{workspace:null,applied:0,skipped:['Invented timed']});
});

test('a move goes back after its old previous sibling, wherever rows were added since; a task moved elsewhere since stays',()=>{
 const w=fixture('Invented X','Invented A','Invented Y'),[x,a,y]=w.tasks.map(t=>t.id);
 const w1=applyOutlineMove(w,previewOutlineMove(w,a),{kind:'parent',parent:y}),s=step(w,w1,'moved',a);
 assert.deepEqual(s.tasks.map(c=>c.id),[a],'only the moved task');
 const added=edit(w1,w=>{w.tasks.unshift(newTask('Invented new first',null,w));});
 const out=applyStep(added,s,'undo',5000,id).workspace;
 assert.deepEqual(roots(out),['Invented new first','Invented X','Invented A','Invented Y']);
 const elsewhere=applyOutlineMove(w1,previewOutlineMove(w1,a),{kind:'parent',parent:x});
 const kept=applyStep(elsewhere,s,'undo',5000,id);assert.equal(kept.workspace,null);assert.deepEqual(kept.skipped,['Invented A']);
 const reorder=applyOutlineMove(w,previewOutlineMove(w,x),{kind:'after',sibling:y}),r=step(w,reorder,'moved',x);
 assert.deepEqual(r.tasks.map(c=>c.id),[x],'a reorder among siblings is the one row moved');
 assert.deepEqual(roots(applyStep(reorder,r,'undo',5000,id).workspace),['Invented X','Invented A','Invented Y']);
});

test('several rows dragged together are one step and go back in their order',()=>{
 const w=fixture('Invented one','Invented two','Invented three','Invented four'),[one,two,,four]=w.tasks.map(t=>t.id);
 let w1=applyOutlineMove(w,previewOutlineMove(w,one),{kind:'parent',parent:four});w1=applyOutlineMove(w1,previewOutlineMove(w1,two),{kind:'parent',parent:four});
 const s=step(w,w1,'moved 2 tasks',one);assert.equal(s.tasks.length,2);
 const out=applyStep(w1,s,'undo',5000,id).workspace;
 assert.deepEqual(out.tasks.map(t=>[t.title,t.parent]),w.tasks.map(t=>[t.title,t.parent]));
 assert.deepEqual(applyStep(out,s,'redo',6000,id).workspace.tasks.map(t=>[t.title,t.parent]),w1.tasks.map(t=>[t.title,t.parent]));
});

test('a task added by Enter goes on undo only while nothing refers to it, and comes back after its sibling on redo',()=>{
 const w=fixture('Invented above','Invented below'),made=newTask('Invented new row',null,w);
 const w1=edit(w,x=>{x.tasks.splice(1,0,made);}),s=step(w,w1,'added “Invented new row”',made.id);
 const out=applyStep(w1,s,'undo',5000,id).workspace;assert.deepEqual(roots(out),['Invented above','Invented below']);
 assert.deepEqual(roots(applyStep(out,s,'redo',6000,id).workspace),['Invented above','Invented new row','Invented below']);
 const child=edit(w1,x=>{x.tasks.push(newTask('Invented step',made.id,x));});
 assert.deepEqual(applyStep(child,s,'undo',5000,id).skipped,['Invented new row'],'it has a subtask now');
 const renamed=edit(w1,x=>{by(x,'Invented new row').title='Invented renamed';});
 assert.deepEqual(applyStep(renamed,s,'undo',5000,id).skipped,['Invented renamed']);
});

test('text kept from another tab or device in the notes is never taken out by undo, nor put back by redo',()=>{
 const w=edit(fixture('Invented trip'),x=>{x.tasks[0].context='Invented notes';});
 const kept=keptNote('title','Invented title from the other tab');
 const w1=edit(w,x=>{x.tasks[0].title='Invented trip to Leeds';x.tasks[0].context='Invented notes, typed on\n\n'+kept;}),s=step(w,w1,'edited “Invented trip”',w.tasks[0].id);
 const undone=applyStep(w1,s,'undo',5000,id).workspace.tasks[0];
 assert.deepEqual([undone.title,undone.context],['Invented trip','Invented notes\n\n'+kept],'the typing goes, the kept text stays');
 const later=edit(applyStep(w1,s,'undo',5000,id).workspace,x=>{x.tasks[0].context='';});
 const redone=applyStep(applyStep(w1,s,'undo',5000,id).workspace,s,'redo',6000,id).workspace.tasks[0];
 assert.deepEqual([redone.title,redone.context],['Invented trip to Leeds','Invented notes, typed on\n\n'+kept],'redo puts the typing back once');
 assert.equal(applyStep(later,s,'redo',6000,id).skipped.length,1,'notes changed since are named, not replaced');
});

test('a step this history cannot put back is kept, marked, rather than skipped past',()=>{
 const w=fixture('Invented timed','Invented gone');
 assert.match(step(w,edit(w,x=>{x.timer={taskId:x.tasks[0].id,startedAt:1000};})).blocked,/more than undo/);
 assert.match(step(w,edit(w,x=>{x.tasks.pop();})).blocked,/removed a task/);
 assert.equal(step(w,edit(w,()=>{})),null,'nothing changed is no step');
});

test('a finish is undone where energy is used too, and the energy stays as the finish left it',()=>{
 const w0=edit(fixture('Invented tax form'),w=>{w.energy={at:1000,session:1000,body:{level:4,at:1000,refused:[]}};w.version=2;w.requiredFeatures=['energy-v1'];}),t=w0.tasks[0].id;
 const w1=applyCompletion(core,w0,completionPreview(w0,t),'task',2000);assert.equal(w1.energy.body.level,5);const s=step(w0,w1,'completed “Invented tax form”',t);assert.equal(s.blocked,undefined);
 const back=applyStep(w1,s,'undo',3000,id);assert.equal(back.workspace.tasks[0].state,'open');assert.deepEqual(back.workspace.energy,w1.energy);
});
test('a long group of siblings is compared in a moment, counting only the gesture’s task as moved',()=>{
 const w=fixture();for(let i=0;i<5000;i++)w.tasks.push(newTask('Invented row '+i,null,w));validate(w);
 const first=w.tasks[0].id,moved=applyOutlineMove(w,previewOutlineMove(w,first),{kind:'after',sibling:w.tasks.at(-1).id});
 const start=Date.now(),s=step(w,moved,'moved',first);
 assert.ok(Date.now()-start<2000,`recorded in ${Date.now()-start} ms`);
 assert.deepEqual(s.tasks.map(c=>c.id),[first]);
 assert.equal(applyStep(moved,s,'undo',5000,id).workspace.tasks[0].id,first,'and it goes back');
});

test('a fault while recording marks the step, never the saved action',()=>{
 const w=fixture('Invented'),after=edit(w,x=>{x.tasks[0].title='Invented renamed';});
 const s=recordStep(w,after,()=>{throw Error('invented fault');},w.tasks[0].id);
 assert.equal(s.blocked,'its record could not be kept.');assert.deepEqual(s.tasks,[]);
});

test('a step that throws when tried leaves the history, so the older steps stay reachable',async()=>{
 const h=new History(),w0=fixture('Invented one'),w1=edit(w0,x=>{x.tasks[0].title='Invented two';}),w2=edit(w1,x=>{x.tasks[0].title='Invented three';});
 const older=step(w0,w1,'edited',null),newer=step(w1,w2,'edited',null);h.record(older);h.record(newer);
 const failed=await takeStep(h,'undo',async()=>{throw Error('invented: no longer valid');});
 assert.equal(failed.step,newer);assert.match(String(failed.error),/no longer valid/);
 assert.equal(h.next('undo'),older);assert.equal(h.next('redo'),undefined);
 const done=await takeStep(h,'undo',async s=>applyStep(w1,s,'undo',5000,id));
 assert.equal(done.step,older);assert.equal(h.next('redo'),older);
 assert.equal(await takeStep(h,'undo',async()=>{throw Error('unused');}),null,'nothing left');
});

test('the history keeps to its cap, dropping the oldest steps and saying so once',()=>{
 const h=new History(1500),w=fixture('Invented');let before=w;
 const results=[];for(let i=0;i<6;i++){const after=edit(before,x=>{x.tasks[0].context='x'.repeat(100)+i;});results.push(h.record(step(before,after,'edited',null)));before=after;}
 assert.ok(results.includes(true));
 let count=0;for(let s;(s=h.next('undo'));count++)h.settle(s,'undo',false);
 assert.ok(count>0&&count<6);
});

test('undo keys: Cmd-Z and Shift-Cmd-Z on Apple platforms; Ctrl-Z, Ctrl-Y and Ctrl-Shift-Z elsewhere',()=>{
 const key=(k,m={})=>({key:k,metaKey:false,ctrlKey:false,shiftKey:false,altKey:false,isComposing:false,keyCode:0,defaultPrevented:false,getModifierState:()=>false,...m});
 assert.equal(undoShortcut(key('z',{metaKey:true}),true),'undo');assert.equal(undoShortcut(key('Z',{metaKey:true,shiftKey:true}),true),'redo');
 assert.equal(undoShortcut(key('z',{ctrlKey:true}),true),null,'Ctrl-Z is not undo on a Mac');assert.equal(undoShortcut(key('y',{metaKey:true}),true),null);
 assert.equal(undoShortcut(key('z',{ctrlKey:true}),false),'undo');assert.equal(undoShortcut(key('y',{ctrlKey:true}),false),'redo');assert.equal(undoShortcut(key('Z',{ctrlKey:true,shiftKey:true}),false),'redo');
 assert.equal(undoShortcut(key('z',{metaKey:true}),false),null);assert.equal(undoShortcut(key('z',{ctrlKey:true,altKey:true}),false),null);assert.equal(undoShortcut(key('z',{ctrlKey:true,isComposing:true}),false),null);
});

const INVENTORY={
 'recorded':{'app/guide-end.ts archiveFinishedGuide undoable':1,'app/timer.ts manual-save undoable':1,'app/time-view.ts deleteSelected undoable':1,'app/task-panel.ts relation-confirm undoable':1,'app/task-panel.ts removeSecond undoable':1,'app/repeat.ts stopRepeat undoable':1,'app/outline.ts redraw undoable':1,'app/focus.ts label undoable':1,'app/diary.ts change undoable':1,'app/conversation.ts button undoable':1,'app/conversation.ts form undoable':1,'app/conversation.ts draftCommit undoable':1,'app/conversation-images.ts change undoable':1,'app/away.ts keep undoable':1,'app/awaiting.ts act undoable':1,'app/meeting.ts change undoable':1,'app/meeting.ts endMeeting undoable':1,'app/move-in.ts add undoable':1,'app/backup-differences.ts b undoable':1,'app/settings-time.ts track undoable':1,'app/decks.ts notDoing undoable':1,'app/decks.ts reopenDropped undoable':1,'app/repeat.ts repeat-skip undoable':1,'app/still-doing.ts confirm undoable':1,'app/decks.ts defer undoable':1,'app/message-checks.ts makeTasks undoable':1,'app/message-checks.ts taskFromMessage undoable':1,'app/bulk-select.ts label undoable':1,'app/task-panel.ts deleteTask undoable':1,'app/outline-actions.ts move undoable':1,'app/outline-create.ts handle recorded':1,'app/row-naming.ts indent recorded':1,'app/task-editor.ts (top) commit':1,'app/task-editor.ts create recorded':1,'app/task-editor.ts saveTask recorded':1,'app/task-panel.ts change undoable':3,'app/task-panel.ts changeCompletionChild undoable':1,'app/task-panel.ts finishCompletion undoable':1,'app/task-panel.ts redraw undoable':1,'app/task-panel.ts mergeInto undoable':1,'app/assistant.ts answer undoable':1},
 'not yet':{'app/repeat.ts change commit':2,'app/conversation.ts draftCommit viewCommit':1,'app/deny-recheck.ts ask viewCommit':1,'app/settings-deny.ts save commit':1,'app/diary.ts change commit':1,'app/task-properties.ts unblockMessage commit':1,'app/themes.ts change commit':1,'app/settings-time.ts track commit':1,'app/email-task.ts b commit':1,'app/awaiting.ts to viewCommit':2,'app/awaiting.ts readdressGone viewCommit':1,'app/message-checks.ts tickBox viewCommit':1,'app.ts resume changed':1,'app/timer-menu.ts b commit':1,'app/settings-devices.ts change commit':1,'app/commands.ts change commit':1,'app/settings-commands.ts change commit':1,'app/settings-places.ts change commit':1,'app/agent-connections.ts changeParticipant commit':1,'app/agent-exchange.ts changeGrants commit':1,'app/agent-exchange.ts changeReviewers commit':1,'app/agent-exchange.ts later commit':1,'app/agent-exchange.ts redoAgentAction commit':1,'app/agent-exchange.ts undoAgentActions commit':1,'app/agent-review.ts reopenClosed commit':1,'app/agent-review.ts undo commit':1,'app/assistance.ts assistance-accept commit':1,'app/batch-reply.ts addConversationBatchTarget commit':1,'app/batch-reply.ts batch-discard commit':1,'app/batch-reply.ts button commit':1,'app/batch-reply.ts persist commit':1,'app/batch-reply.ts saveBatchMutation commit':1,'app/bulk-select.ts offerUndo commit':1,'app/conversation.ts button commit':5,'app/conversation.ts button viewCommit':3,'app/conversation.ts cancel-reply viewCommit':1,'app/conversation.ts enable-personal viewCommit':1,'app/conversation.ts archiveChosen viewCommit':1,'app/conversation.ts moveTo viewCommit':1,'app/conversation.ts onchange viewCommit':1,'app/conversation.ts rebase-edit viewCommit':1,'app/conversation.ts sent viewCommit':4,'app/conversation.ts text viewCommit':1,'app/conversation.ts undo viewCommit':1,'app/conversation.ts value viewCommit':1,'app/hosted.ts changeDeviceNames commit':1,'app/manual-planning.ts manual-planning-confirm commit':1,'app/manual-planning.ts save commit':1,'app/outline-actions.ts paint commit':2,'app/outline-actions.ts rank commit':1,'app/still-doing.ts confirm commit':1,'app/task-editor.ts create commit':1,'app/task-editor.ts revertTask commit':1,'app/task-panel.ts agent-project-form commit':1,'app/task-panel.ts basic-dates-confirm commit':1,'app/task-panel.ts button commit':1,'app/task-panel.ts change commit':2,'app/wait-for-steps.ts waitForSteps commit':1,'app/task-panel.ts estimate-confirm commit':1,'app/task-panel.ts metadata-confirm commit':1,'app/task-panel.ts name commit':1,'app/task-panel.ts next-step-subtask changed':1,'app/task-panel.ts raw commit':1,'app/task-panel.ts relation-confirm commit':1,'app/task-panel.ts review-keep-parent commit':1,'app/task-panel.ts save commit':1,'app/task-panel.ts edit-action changed':1,'app/task-panel.ts value changed':2,'app/templates.ts create commit':1,'app/timer.ts manual-save commit':1,'app/timer.ts timer changed':1,'app/workspace-tools.ts add commit':1,'app/workspace-tools.ts b commit':1,'app/workspace-tools.ts yes commit':1,'app/workspace-tools.ts saveWorkspaceName commit':1,'app/conversation.ts submitEdit viewCommit':2,'app/conversation.ts tickTogether viewCommit':1,'app/conversation.ts untick viewCommit':1,'app/conversation.ts splitLine viewCommit':1,'app/conversation.ts unsplit viewCommit':1,'app/conversation.ts saveEditDraft viewCommit':1,'app/deny.ts save viewCommit':1,'app/finished.ts keepFinished viewCommit':1},
 'never':{'app/guide-end.ts settleGuide commit':1,'app/no-ai.ts keep commit':1,'app/wake.ts setWakeKey commit':1,'app/tell-notes.ts tellAgent commit':1,'app/state.ts loadState commit':1,'app/help-bot.ts keepAnswer commit':1,'app/help-bot.ts bindHelpCards commit':1,'app/conversation.ts pickTo viewCommit':1,'app/diary-readers.ts save viewCommit':1,'app/away.ts takeBack commit':1,'app/browser-agent-connection.ts readAll commit':1,'app/time-and-i.ts chooseTimeAndI commit':1,'app/welcome.ts onclick commit':1,'app/hosted-email.ts readInbox commit':1,'app/conversation.ts askAgent viewCommit':1,'app/unblock.ts write viewCommit':1,'app/strategy.ts save commit':1,'app/hosted.ts releaseOversized commit':1,'app/hosted.ts sendNow commit':1,'app/hosted.ts forgetAccount commit':1,'app/energy.ts change commit':1,'app/energy.ts energyTouch commit':1,'app/energy.ts pressEnergy commit':1,'app/outline.ts saveFolds commit':1,'app/focus.ts syncFocus commit':1,'app/focus.ts setBreakIn commit':1,'app/focus.ts begin commit':1,'app.ts restoreHeld commit':1,'app/focus-time.ts saveSpans commit':1,'app/away.ts handOff commit':1,'app/away.ts finish commit':1,'app/away.ts ours commit':1,'app/agent-connections.ts forgetGone commit':1,'app/agent-exchange.ts answer commit':1,'app/agent-exchange.ts says commit':1,'app/agent-exchange.ts resolve commit':2,'app/agent-review.ts title commit':1,'app/browser-agent-connection.ts keepRead commit':1,'app/draft-recovery.ts oncancel commit':1,'app/hosted.ts addressLegacyMessages commit':1,'app/hosted.ts attach commit':1,'app/hosted.ts keepPosts commit':1,'app/native-owner.ts applyNativeAccount commit':1,'app/native-pending.ts native-batch-stage commit':1,'app/native.ts button commit':8,'app/native.ts onsubmit commit':6,'app/state.ts changed commit':1,'app/state.ts retrySave commit':1,'app/state.ts viewCommit commit':1,'app/sync-account.ts recovery-bring-back commit':1,'app/sync-account.ts recovery-delete commit':1,'app/sync-account.ts recovery-undelete commit':1,'app/sync-account.ts button commit':1,'app/sync-account.ts combine-both commit':2,'app/sync-account.ts inspect-sync commit':1,'app/sync-account.ts commitNoting commit':1,'app/sync-account.ts replace commit':1,'app/sync-account.ts syncOnce commit':2,'app/sync-account.ts undo commit':1,'app/timer.ts bindActiveTimer commit':1,'app/timer.ts stop-active-timer commit':1,'app/undo.ts move commit':1,'app/undo.ts undoable commit':1,'app/workspace-tools.ts import-recovery commit':1,'app/support-chat.ts bringSupportChat commit':1,'app/support-chat.ts removeChat commit':2,'app/deny.ts armDenyAgain viewCommit':1,'app/typed-log.ts missing commit':1},
};
const KINDS=['commit','changed','viewCommit','undoable','recorded'];
// The code alone: comments and the text of strings and template literals become spaces, keeping every offset.
function blank(src){
 let out='',i=0;const stack=[];
 while(i<src.length){
  const c=src[i],n=src[i+1];
  if(stack.at(-1)==='\`'){
   if(c==='\\'){out+='  ';i+=2;continue;}
   if(c==='\`'){stack.pop();out+=c;i++;continue;}
   if(c==='$'&&n==='{'){stack.push('{');out+='${';i+=2;continue;}
   out+=c==='\n'?c:' ';i++;continue;
  }
  if(c==='/'&&n==='/'){let e=src.indexOf('\n',i);if(e<0)e=src.length;out+=' '.repeat(e-i);i=e;continue;}
  if(c==='/'&&n==='*'){const e=src.indexOf('*/',i+2)+2;out+=src.slice(i,e).replace(/[^\n]/g,' ');i=e;continue;}
  if(c==="'"||c==='"'){let j=i+1;while(j<src.length&&src[j]!==c&&src[j]!=='\n'){if(src[j]==='\\')j++;j++;}out+=c+' '.repeat(Math.max(0,j-i-1))+(src[j]===c?c:'');i=j+(src[j]===c?1:0);continue;}
  if(c==='\`'){stack.push('\`');out+=c;i++;continue;}
  if(c==='{')stack.push('{');else if(c==='}'&&stack.at(-1)==='{')stack.pop();
  out+=c;i++;
 }
 return out;
}
async function scan(src){
 const walk=async d=>(await Promise.all((await readdir(d)).map(async n=>{const p=join(d,n);return (await stat(p)).isDirectory()?walk(p):p.endsWith('.ts')?[p]:[];}))).flat();
 const found={};
 for(const p of await walk(src)){
  const rel=relative(src,p).split('\\').join('/'),raw=await readFile(p,'utf8'),text=blank(raw),names=new Map();
  for(const m of raw.matchAll(/import\s*\{([^}]*)\}\s*from\s*'(?:\.\/|\.\.\/)(?:app\/)?(?:state|undo|task-editor)'/g))for(const part of m[1].split(',')){const [a,b]=part.trim().replace(/^type\s+/,'').split(/\s+as\s+/);if(KINDS.includes(a))names.set(b??a,a);}
  if(rel==='app/state.ts')for(const n of ['commit','changed','viewCommit'])names.set(n,n);
  if(rel==='app/task-editor.ts')names.set('recorded','recorded');
  const body=text.replace(/import\s*\{[^}]*\}\s*from\s*'\s*';/g,m=>m.replace(/[^\n]/g,' '));
  for(const [local,kind]of names)for(const m of body.matchAll(new RegExp(`(?<![\\w.$])${local}(?=\\s*\\(|\\s*[),])`,'g'))){
   const before=body.slice(0,m.index);if(/(function|typeof)\s*$/.test(before)||!/\(\s*$/.test(before)&&/^\s*[),]/.test(body.slice(m.index+local.length))&&!/,\s*$/.test(before))continue;
   const ctx=[...raw.slice(0,m.index).matchAll(/function\s+(\w+)|\bon\('([\w-]+)'|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\(|\.(on\w+)\s*=|\b(\w+)\.onclick\s*=/g)].at(-1);
   const where=ctx?(ctx[1]??ctx[2]??ctx[3]??ctx[4]??ctx[5]):'(top)';
   const key=`${rel} ${where} ${kind}`;found[key]=(found[key]??0)+1;
  }
 }
 return found;
}
test('the inventory counts aliased imports, functions passed as values and the function each sits in, never text',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'taskandeye-undo-scan-'));
 try{
  await writeFile(join(dir,'invented.ts'),"import{commit as save,changed}from'./state';\nfunction first(){p.then(save);save(x=>x);}\nfunction second(){const s=`${changed(f)} commit(`;// changed(\n}\n");
  assert.deepEqual(await scan(dir),{'invented.ts first commit':2,'invented.ts second changed':1});
 }finally{await rm(dir,{recursive:true,force:true});}
});
