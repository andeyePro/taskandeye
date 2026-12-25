// How done conversations joined into one thread show (src/app/conversation.ts conversationPanel): one line that counts them all, with
// Split once it is open; one a reply reopened shows by itself, and comes back to the line when it is done again.
import test from 'node:test';
import assert from 'node:assert/strict';
import {el,loadApp,page,stubPage} from './helpers/app-module.mjs';
stubPage();
const M=await loadApp(`export * from './src/app/conversation';export {workspace,newTask,validate} from './src/model';export {setThreadDone} from './src/conversation';export {joinThreads,splitThread} from './src/thread-join';`,['conversation']);
function open(){
 const w=M.workspace('empty');w.tasks.push({...M.newTask('Task A',null,w),id:'A'});
 const say=(id,at,replyTo=null)=>({id,taskId:'A',author:'local',model:null,createdAt:at,text:'Invented '+id,replyTo});
 w.messages=[say('a',1000),say('b',2000),say('c',3000),say('b2',4000,'b'),say('d',5000)];
 for(const id of ['a','b','c'])M.setThreadDone(w,'A',id,true,9000);
 const s={kept:{workspace:w,dirty:false}},state={get local(){return s.kept;},selected:'A',workspaceView:'v',render:()=>{},draftBuffers:new Map(),messageKey:(a,b)=>a+b,editKey:(a,b)=>a+b,saveQueue:Promise.resolve(),activeEdit:null,activeHistory:null,conversationTask:'',conversationPage:-1,historyPage:-1,showArchived:false,core:{},setConversationPage:v=>{state.conversationPage=v;}};
 page.mocks={state,'browser-agent-connection':{connectionReplies:()=>[],allConnectionReplies:()=>[],ownReply:()=>false,liveOn:()=>false,connectionThreadMarks:()=>[]},'agent-exchange':{heldBy:()=>null,AGENT_GLYPH:{},participantAvatar:()=>''},
  'agent-connections':{connectedGrants:()=>[],contactFor:()=>undefined,agentName:p=>p,grantName:p=>p,agentShown:()=>undefined,personaShown:()=>undefined,ownerShown:()=>({name:'You',colour:'c1'})},'task-properties':{PI:{person:''},assignable:()=>[]},'batch-reply':{conversationComposerMode:()=>'task',batchComposerSelected:()=>false},
  awaiting:{awaitingIds:()=>new Set(),answeredIn:()=>undefined,noReplyReceipt:()=>undefined},'long-message':{longBody:(_w,_i,t)=>t},'hosted-chip':{hostedFailing:()=>false},'sync-account':{conflictWaiting:()=>false,accountInfo:null},focus:{focusOn:()=>false,breaksIn:()=>false}};
 const body=()=>M.conversationPanel('A',false).body;
 return {w,body,rows:()=>[...body().matchAll(/<article class="[^"]*"[^>]*?data-(thread-line|message)="([^"]*)"/g)].map(m=>(m[1]==='message'?'':'line:')+m[2]),
  press:id=>{const line=el({dataset:{pick:'[]'},hasAttribute:()=>false}),button=el({dataset:{threadToggle:id},closest:()=>line});page.lists={'[data-thread-toggle]':[button]};M.bindConversation();page.lists={};button.onclick({target:button});}};
}
test('joined, done conversations are one line that counts them all; not joined, each is its own',()=>{
 const s=open();assert.deepEqual(s.rows(),['line:a','line:b','line:c','d']);
 M.joinThreads(s.w,'A',['b','c'],9500);assert.deepEqual(s.rows(),['line:a','line:b','d']);assert.match(s.body(),/Invented b<\/span><span class="thread-line-count">· 3 messages/);
 M.splitThread(s.w,'A','c',9600);assert.deepEqual(s.rows(),['line:a','line:b','line:c','d']);
});
test('Split is offered on a joined line once it is open, and nowhere else',()=>{
 const s=open();M.joinThreads(s.w,'A',['b','c'],9500);assert.doesNotMatch(s.body(),/data-thread-split/);
 s.press('a');assert.doesNotMatch(s.body(),/data-thread-split/);
 s.press('b');assert.match(s.body(),/data-thread-split="b" title="Back into 2 conversations">Split</);assert.deepEqual(s.rows(),['line:a','a','line:b','b','c','b2','d']);
});
test('a conversation a reply reopened leaves the line, and done again is back in it',()=>{
 const s=open();M.joinThreads(s.w,'A',['a','b','c'],9500);assert.deepEqual(s.rows(),['line:a','d']);
 s.w.messages.push({...s.w.messages[0],id:'a2',createdAt:9700,replyTo:'a'});assert.deepEqual(s.rows(),['a','line:b','d','a2']);
 M.setThreadDone(s.w,'A','a',true,9800);assert.deepEqual(s.rows(),['line:a','d']);
});
