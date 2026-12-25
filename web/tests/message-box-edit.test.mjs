// Editing a message in the box it was written in (src/app/conversation.ts): the draft gives way to the message, with To, Cancel and
// Save, and comes back when the edit ends. The box is read from the HTML the app draws; its elements are stubs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {el,loadApp,page,stubPage} from './helpers/app-module.mjs';
stubPage();
const M=await loadApp(`export * from './src/app/conversation';export {workspace,newTask,validate} from './src/model';export {draftFor,editDraftFor,setMessageDraft,submitMessageDraft,submitMessageEdit,messageText} from './src/conversation';`,['typed-over','conversation']);
const plain=s=>s.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&#39;',"'").replaceAll('&amp;','&');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function open(){
 const w=M.workspace('empty');w.tasks.push({...M.newTask('Task A',null,w),id:'A'});
 M.setMessageDraft(w,'A','Paint the fence',null);const id=M.submitMessageDraft(w,'A',1000,'agent:claude').id;
 M.setMessageDraft(w,'A','Not sent yet',null);
 const s={kept:{workspace:w,dirty:false,syncScope:'s',syncBound:true},notes:[],id,html:'',refuse:false};
 let queue=Promise.resolve(),field=null;
 const commit=transform=>{const job=queue.then(async()=>{const next=transform(structuredClone(s.kept));if(!next)return s.kept;if(s.refuse)throw new Error('The disk is full.');s.kept=next;return next;});queue=job.catch(()=>{});return job;};
 const state={get local(){return s.kept;},selected:'A',workspaceView:'v',commit,viewCommit:commit,render:()=>draw(),draftBuffers:new Map(),messageKey:(a,b)=>JSON.stringify(['message',a,b]),editKey:(a,b)=>JSON.stringify(['edit',a,b]),saveQueue:queue,activeEdit:null,setActiveEdit:v=>{state.activeEdit=v;},activeHistory:null,conversationTask:'',conversationPage:-1,historyPage:-1,showArchived:false,core:{},setConversationPage:v=>{state.conversationPage=v;}};
 // A gesture with an Undo saves as any other, and its step is kept to be read.
 const undoable=async(_label,_target,transform,options)=>{const before=structuredClone(s.kept.workspace),saved=await commit(transform);s.step=options.step?.(before,saved.workspace);return saved;};
 page.mocks={undo:{undoable,undoNotice:t=>s.notes.push(t)},state,dom:{message:t=>s.notes.push(t),error:e=>s.notes.push(e.message),reenable:b=>()=>{b.disabled=false;},on:(name,event,f)=>{page.handlers[name+':'+event]=f;},listen:()=>{}},
  'browser-agent-connection':{connectionReplies:()=>[],allConnectionReplies:()=>[],ownReply:()=>false,liveOn:()=>false,connectionThreadMarks:()=>[]},
  'agent-exchange':{heldBy:()=>null,AGENT_GLYPH:{},participantAvatar:()=>''},
  'agent-connections':{connectedGrants:()=>[{gid:'g1',personas:['claude'],root:null},{gid:'g2',personas:['codex'],root:null}],contactFor:()=>undefined,agentName:p=>p,grantName:(_g,p)=>p,agentShown:()=>undefined,personaShown:()=>undefined,ownerShown:()=>({name:'You',colour:'c1'})},
  'task-properties':{PI:{person:''},assignable:()=>['claude','codex']},'batch-reply':{conversationComposerMode:()=>'task',batchComposerSelected:()=>false},'conversation-images':{holdForAttach:()=>false,attachStamp:()=>0},
  awaiting:{awaitingIds:()=>new Set(),answeredIn:()=>undefined,noReplyReceipt:()=>undefined},'long-message':{longBody:(_w,_i,t)=>t},'hosted-chip':{hostedFailing:()=>false},'sync-account':{conflictWaiting:()=>false,accountInfo:null},focus:{focusOn:()=>false,breaksIn:()=>false}};
 function draw(){
  s.html=M.conversationPanel('A',false).composer('');
  const box=/<textarea id="message-draft"([^>]*)>([\s\S]*?)<\/textarea>/.exec(s.html),editId=/data-edit-id="([^"]*)"/.exec(box[1])?.[1],data={conversationTask:'A',conversationWorkspace:w.id,...editId?{editId,editWorkspace:w.id,editTask:'A'}:{}};
  // As a redraw does: the same box while it holds the same thing.
  if(!field||field.dataset.editId!==editId)field=el({dataset:data,value:plain(box[2]),selectionStart:0});
  const form=el({dataset:data,querySelector:q=>q==='#message-draft'?field:q==='.edit-conflict'?(s.html.includes('edit-conflict')?el():null):el()});
  field.closest=()=>form;s.form=form;page.handlers={};
  const rebase=/id="rebase-edit" data-current-amendment="([^"]*)" data-current-revision="([^"]*)" data-current-text="([^"]*)"/.exec(s.html);
  s.rebase=rebase&&el({closest:()=>form,dataset:{currentAmendment:plain(rebase[1]),currentRevision:plain(rebase[2]),currentText:plain(rebase[3])}});
  s.pencil=el({dataset:{editMessage:id}});page.lists={'[data-edit-message]':[s.pencil]};
  page.els={'message-draft':field,'message-form':form};document.activeElement=null;M.bindConversation();
 }
 draw();
 const fire=(name,event,target)=>page.handlers[name+':'+event]({target});
 return Object.assign(s,{draw,box:()=>field.value,edit:async()=>{s.pencil.onclick();await sleep(5);},type:t=>{field.value=t;return fire('message-draft','input',field);},to:v=>fire('message-to','change',el({value:v})),
  save:()=>fire('message-form','submit',s.form),cancel:()=>fire('discard-edit','click',el({closest:()=>s.form})),keepMine:()=>fire('rebase-edit','click',s.rebase),key:k=>field.onkeydown({key:k,preventDefault(){}}),
  elsewhere:change=>commit(c=>{change(c.workspace);return c;}),message:()=>s.kept.workspace.messages.find(m=>m.id===id),draft:()=>M.draftFor(s.kept.workspace,'A')?.text,editing:()=>state.activeEdit!==null});
}
test('Edit puts the message in the box with To, Cancel and Save, and no form of its own',async()=>{
 const s=open();assert.equal(s.box(),'Not sent yet');await s.edit();
 assert.equal(s.box(),'Paint the fence');
 assert.match(s.html,/Editing message/);assert.match(s.html,/id="message-to"/);assert.match(s.html,/<option value="agent:claude" selected>/);assert.match(s.html,/>Cancel<\/button>/);assert.match(s.html,/>Save<\/button>/);
 for(const other of ['edit-message-form','id="post-next"','message-image-input','choice-open'])assert.ok(!s.html.includes(other),other);
});
test('Save keeps the edit as a revision and the draft not sent comes back',async()=>{
 const s=open();await s.edit();await s.type('Paint the gate');await s.save();
 assert.deepEqual([M.messageText(s.message()),s.message().text,s.box(),s.draft(),s.editing()],['Paint the gate','Paint the fence','Not sent yet','Not sent yet',false]);
 await sleep(700);assert.equal(M.editDraftFor(s.kept.workspace,s.id),undefined,'no save of the typing puts the edit back');M.validate(s.kept.workspace);
});
test('Cancel leaves the message as it was, its To too, and the draft comes back',async()=>{
 const s=open();await s.edit();await s.type('Never mind');s.to('agent:codex');assert.match(s.html,/<option value="agent:codex" selected>/);
 await s.cancel();await sleep(700);
 assert.deepEqual([M.messageText(s.message()),s.message().to,s.box(),M.editDraftFor(s.kept.workspace,s.id)],['Paint the fence','agent:claude','Not sent yet',undefined]);
 assert.deepEqual([s.step.label,s.step.edit,s.step.kept[0].was.text],['discarded an edit',s.id,'Never mind'],'with an Undo that has his words');
 await s.edit();assert.match(s.html,/<option value="agent:claude" selected>/,'the To not saved is forgotten');
});
test('a To chosen while editing goes with Save, with the words unchanged, and leaves the draft’s own To alone',async()=>{
 const s=open();const before=/<option value="([^"]*)" selected>/.exec(s.html)[1];await s.edit();s.to('agent:codex');assert.equal(s.message().to,'agent:claude');await s.save();
 assert.deepEqual([s.message().to,s.message().revisions,/<option value="([^"]*)" selected>/.exec(s.html)[1]],['agent:codex',undefined,before]);
});
test('Escape puts the edit aside with its words, and Edit brings them back',async()=>{
 const s=open();await s.edit();await s.type('Half a thought');s.key('Escape');await sleep(5);
 assert.deepEqual([s.box(),s.editing()],['Not sent yet',false]);await s.edit();assert.equal(s.box(),'Half a thought');
});
test('a message changed elsewhere shows what it says now, and saves only once his version is kept',async()=>{
 const s=open();await s.edit();await s.type('Mine');await sleep(700);
 await s.elsewhere(w=>{w.messages[0].revisions=[{id:'other',author:'local',model:null,createdAt:2000,text:'Theirs'}];});s.draw();
 assert.match(s.html,/This message changed elsewhere/);assert.match(s.html,/Theirs/);assert.match(s.html,/class="primary" disabled/);assert.equal(s.box(),'Mine');
 await assert.rejects(s.save(),/changed/);
 await s.keepMine();assert.ok(!s.html.includes('changed elsewhere'));await s.save();
 assert.deepEqual([M.messageText(s.message()),s.message().revisions.map(r=>r.text)],['Mine',['Theirs','Mine']]);
});
test('a save that fails keeps the words in the box',async()=>{
 const s=open();await s.edit();await s.type('Kept words');s.refuse=true;await assert.rejects(s.save(),/disk is full/);
 assert.deepEqual([s.box(),s.editing(),M.messageText(s.message())],['Kept words',true,'Paint the fence']);
});
