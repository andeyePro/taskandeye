// Send, as the box and what is stored see it while a send is still under way (src/app/conversation.ts post).
import test from 'node:test';
import assert from 'node:assert/strict';
import {el,loadApp,page,stubPage} from './helpers/app-module.mjs';
stubPage();
const M=await loadApp(`export * from './src/app/conversation';export {workspace,newTask,validate} from './src/model';export {draftFor,setMessageDraft,submitBesideDraft} from './src/conversation';export {delegatedTasks} from './src/priority-navigation';`,['typed-over','conversation']);
const IMAGE={sha256:'a'.repeat(64),type:'image/png',bytes:10,width:1,height:1},sleep=ms=>new Promise(r=>setTimeout(r,ms));
const agentPost={id:'p1',taskId:'A',replyTo:null,text:'Which one?',author:'Claude',model:'m',createdAt:5,gid:'g1'};
function open(){
 const w=M.workspace('empty'),s={kept:{workspace:w,dirty:false,syncScope:'s',syncBound:true},selected:'A',refuse:0,posts:[],post:async()=>({}),notes:[]};
 for(const id of ['A','B'])w.tasks.push({...M.newTask('Task '+id,null,w),id});
 let queue=Promise.resolve(),field,form,bind=()=>{};
 const commit=transform=>{const job=queue.then(async()=>{const next=transform(structuredClone(s.kept));if(!next)return s.kept;if(s.refuse&&s.refuse--)throw new Error('The disk is full.');s.kept=next;return next;});queue=job.catch(()=>{});return job;};
 const state={get local(){return s.kept;},get selected(){return s.selected;},workspaceView:'v',commit,viewCommit:commit,render:()=>bind(),backgroundRender:()=>{},selectTask:()=>bind(),draftBuffers:new Map(),messageKey:(a,b)=>JSON.stringify(['message',a,b,'v']),editKey:(a,b)=>a+b,saveQueue:queue,activeEdit:null,activeHistory:null,conversationTask:'',conversationPage:-1,historyPage:-1,showArchived:false,core:{},setConversationPage:v=>{state.conversationPage=v;}};
 page.mocks={state,dom:{message:t=>s.notes.push(t),error:e=>s.notes.push(e.message),reenable:b=>()=>{b.disabled=false;},on:(id,event,f)=>{page.handlers[id+':'+event]=f;}},
  'browser-agent-connection':{connectionReplies:t=>t==='A'?[agentPost]:[],allConnectionReplies:()=>[agentPost],ownReply:()=>false,replyOwner:()=>'acct',liveOn:()=>false,postTask:t=>t,connectionThreadMarks:()=>[]},
  'agent-exchange':{ownerPost:(_,input)=>{s.posts.push(input);return s.post(input);},heldBy:()=>null,AGENT_GLYPH:{}},
  'agent-connections':{connectedGrants:()=>[{gid:'g1',personas:['claude'],root:null},{gid:'g2',personas:['codex'],root:null}],contactFor:()=>undefined,agentName:p=>p,grantName:p=>p,agentShown:()=>undefined,personaShown:()=>undefined,ownerShown:()=>({name:'You',colour:'c1'})},
  'task-properties':{PI:{person:''},assignable:()=>['claude','codex']},'batch-reply':{conversationComposerMode:()=>'task',batchComposerSelected:()=>false},'conversation-images':{holdForAttach:()=>false,attachStamp:()=>0},
  awaiting:{awaitingIds:()=>new Set(),answeredIn:()=>undefined,noReplyReceipt:()=>undefined},'long-message':{longBody:(_w,_i,t)=>t},'hosted-chip':{hostedFailing:()=>false},'sync-account':{conflictWaiting:()=>false,accountInfo:null},focus:{focusOn:()=>false,breaksIn:()=>false}};
 const reply=el({dataset:{replyConnection:'p1'}});page.lists={'[data-reply-connection]':[reply]};
 s.stored=t=>M.draftFor(s.kept.workspace,t);
 s.show=(task,kept=false)=>{
  if(!kept)field=el({dataset:{conversationTask:task,conversationWorkspace:w.id},value:s.stored(task)?.text??''});
  form=el({dataset:field.dataset,querySelector:q=>q==='#message-draft'?field:q.startsWith('button')?el():null});
  page.els={'message-draft':field,'message-form':form,'draft-status':el()};document.activeElement=field;s.selected=task;M.conversationPanel(task,false);M.bindConversation();
 };
 bind=()=>s.show(s.selected,true);
 return Object.assign(s,{commit,elsewhere:change=>commit(c=>{change(c.workspace);return c;}),type:t=>{field.value=t;page.handlers['message-draft:input']({target:field});},send:()=>page.handlers['message-form:submit']({target:form}),to:v=>page.handlers['message-to:change']({target:el({value:v})}),box:()=>field.value,
  answering:async()=>{s.show('A');reply.onclick();await sleep(5);}});
}
const held=s=>{let go;s.post=()=>new Promise(r=>{go=r;});return()=>go({});};
test('words typed and photos added while a reply to an agent is sending stay as the draft',async()=>{
 const s=open();await s.answering();s.type('The blue one');const go=held(s),sending=s.send();await sleep(5);
 s.type('The blue one, and hurry');await sleep(700);assert.equal(s.stored('A').text,'The blue one, and hurry');
 go();await sending;
 assert.equal(s.stored('A').text,'The blue one, and hurry');assert.equal(s.box(),'The blue one, and hurry');
 const t=open();await t.answering();t.type('The red one');const done=held(t),second=t.send();await sleep(5);
 await t.elsewhere(w=>M.setMessageDraft(w,'A',t.stored('A')?.text??'',null,undefined,[IMAGE]));done();await second;
 assert.deepEqual([t.stored('A').text,t.stored('A').images,t.box()],['',[IMAGE],''],'the photo stays, the words sent go');
});
test('a draft another tab wrote on the task stays when a reply to an agent is sent, as it does for any message',async()=>{
 const s=open();await s.answering();s.type('Mine');await s.elsewhere(w=>M.setMessageDraft(w,'A','Written in another tab',null));await s.send();
 assert.deepEqual([s.posts.length,s.stored('A').text,s.box()],[1,'Written in another tab','Written in another tab']);
});
test('a reply posted whose draft then fails to save goes again under its own id, never as a second message',async()=>{
 const s=open();await s.answering();s.type('Once only');await s.elsewhere(w=>M.setMessageDraft(w,'A','Once',null));s.post=async()=>{s.refuse=1;return{};};
 await assert.rejects(s.send(),/disk is full/);
 s.post=async()=>{throw Object.assign(new Error('Already saved'),{code:'receipt_collision'});};await s.send();
 assert.deepEqual([new Set(s.posts.map(p=>p.id)).size,s.kept.workspace.messages??[],s.box()],[1,[],'']);
});
test('a reply to an agent with pictures goes to that agent as a message with them, answering its post, and counts as his answer there',async()=>{
 const s=open();const seen={base:0,tasks:new Map()},needs=()=>M.delegatedTasks(s.kept.workspace,{replies:[{...agentPost,agent:'claude',own:false,needsYou:true}],marks:[],seen},Date.now()).answered.has('A');
 assert.equal(needs(),true,'it needs him');
 await s.answering();await s.elsewhere(w=>M.setMessageDraft(w,'A','',null,undefined,[IMAGE]));s.type('This one');
 s.refuse=1;await assert.rejects(s.send(),/disk is full/);assert.deepEqual([s.stored('A').images,s.box(),s.kept.workspace.messages??[]],[[IMAGE],'This one',[]],'a send that fails loses nothing');
 await s.send();
 const sent=s.kept.workspace.messages.find(m=>m.author==='local');
 assert.deepEqual([s.posts.length,sent.text,sent.images,sent.replyTo,sent.to,s.stored('A'),s.box()],[0,'This one',[IMAGE],'p1','agent:claude',undefined,'']);
 assert.equal(s.kept.workspace.messages.find(m=>m.id==='p1').text,agentPost.text,'its post is kept as every round keeps it');M.validate(s.kept.workspace);
 assert.equal(needs(),false,'answered');
});
test('the same with pictures alone, or where the post cannot be kept: the words it answers are quoted',async()=>{
 const s=open();await s.answering();await s.elsewhere(w=>M.setMessageDraft(w,'A','',null,undefined,[IMAGE]));await s.send();
 assert.deepEqual(s.kept.workspace.messages.filter(m=>m.author==='local').map(m=>[m.text,m.replyTo]),[['','p1']]);
 const t=open(),model=agentPost.model;agentPost.model='';try{await t.answering();await t.elsewhere(w=>M.setMessageDraft(w,'A','',null,undefined,[IMAGE]));t.type('That one');await t.send();}finally{agentPost.model=model;}
 assert.deepEqual(t.kept.workspace.messages.map(m=>[m.text,m.replyTo,m.to]),[['> Which one?\n\nThat one',null,'agent:claude']]);
});
test('who a message on the next task is for stays as chosen when the send before it finishes',async()=>{
 const s=open();await s.answering();s.type('For Claude');const go=held(s),sending=s.send();await sleep(5);
 s.show('B');s.to('agent:codex');s.type('For Codex only');go();await sending;await s.send();
 assert.equal(s.kept.workspace.messages.find(m=>m.taskId==='B').to,'agent:codex');
});
test('a reply too long for an agent says so and is not posted; the text stays',async()=>{
 const s=open();await s.answering();s.type('x'.repeat(8001));await assert.rejects(s.send(),/8,000 characters/);
 assert.deepEqual([s.posts.length,s.box().length],[0,8001]);
});
test('an answer to an agent’s question leaves the draft on that task alone, photos and all',()=>{
 const w=M.workspace('empty');w.tasks.push(M.newTask('Kitchen'));const id=w.tasks[0].id;M.setMessageDraft(w,id,'Half written',null,undefined,[IMAGE]);
 M.submitBesideDraft(w,id,'Accept');
 assert.deepEqual([w.messages.map(m=>[m.text,m.images]),w.drafts.map(d=>[d.text,d.images])],[[['Accept',undefined]],[['Half written',[IMAGE]]]]);
});
