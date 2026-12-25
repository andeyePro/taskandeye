import test from 'node:test';
import assert from 'node:assert/strict';
import {repliesByMessage} from '../.test-output/message-replies.mjs';
import {loadApp,page,stubPage} from './helpers/app-module.mjs';
const said=(id,at,replyTo=null,more={})=>({id,taskId:'A',author:'local',model:null,text:'Invented '+id,createdAt:at,replyTo,...more});
const ids=list=>Object.fromEntries([...repliesByMessage(list)].map(([id,replies])=>[id,replies.map(r=>r.id)]));

test('a reply counts for the message it names and for those an agent says it answers, once each, the earliest first',()=>{
 assert.deepEqual(ids([said('q',1),said('late',9,'q'),said('early',3,'q')]),{q:['early','late']});
 assert.deepEqual(ids([said('q',1),said('p',2),said('a',3,'q',{answers:['q','p']})]),{q:['a'],p:['a']});
 assert.deepEqual(ids([said('q',1),said('a',3,null,{answers:[]})]),{},'a post that answers nothing');
 assert.deepEqual(ids([said('q',1),said('a',3,'q',{answers:[]})]),{q:['a']},'an early word that names the message is a reply');
 assert.deepEqual(ids([said('q',1,'q')]),{},'never its own');
});
test('one withdrawn or deleted does not count; one on another task does',()=>{
 assert.deepEqual(ids([said('q',1),said('gone',2,'q',{withdrawnAt:3}),said('moved',4,'q',{taskId:'B'})]),{q:['moved']});
});
test('5,000 messages are worked out in one pass',()=>{
 const list=Array.from({length:5000},(_,i)=>said('m'+i,i,i%2?'m'+(i-1):null)),began=performance.now(),found=repliesByMessage(list);
 assert.equal(found.size,2500);assert.ok(performance.now()-began<200);
});

stubPage();
const M=await loadApp(`export * from './src/app/conversation';export {workspace,newTask} from './src/model';`,['conversation']);
const AT=new Date();AT.setHours(12,0,0,0);
const claude={id:'grant:g',name:'Claude',colour:'orange'},owner={id:'owner',name:'Invented Owner',colour:'purple',unpicked:true};
function open(messages,{posts=[],answered={},waiting=[]}={}){
 const w=M.workspace('empty');w.tasks.push({...M.newTask('Task A',null,w),id:'A'},{...M.newTask('Task <B>',null,w),id:'B'});w.messages=messages;
 const state={local:{workspace:w,dirty:false,syncBound:true,base:{workspace:w}},selected:'A',workspaceView:'v',render:()=>{},draftBuffers:new Map(),messageKey:(a,b)=>a+b,editKey:(a,b)=>a+b,saveQueue:Promise.resolve(),activeEdit:null,activeHistory:null,conversationTask:'',conversationPage:-1,historyPage:-1,showArchived:false,core:{},setConversationPage:v=>{state.conversationPage=v;}};
 page.mocks={state,'browser-agent-connection':{connectionReplies:task=>posts.filter(p=>p.taskId===task),allConnectionReplies:()=>posts,ownReply:r=>r.author==='me',liveOn:()=>false,connectionThreadMarks:()=>[]},
  'agent-exchange':{heldBy:()=>null,AGENT_GLYPH:{},participantAvatar:()=>'',drawnIn:s=>s.unpicked?'own':s.colour},
  'agent-connections':{connectedGrants:()=>[],contactFor:()=>undefined,agentName:()=>'Claude',grantName:p=>p,agentShown:gid=>gid==='g'?claude:undefined,personaShown:()=>claude,ownerShown:()=>owner},'task-properties':{PI:{person:''},assignable:()=>[]},'batch-reply':{conversationComposerMode:()=>'task',batchComposerSelected:()=>false},
  awaiting:{awaitingIds:()=>new Set(waiting),answeredIn:id=>answered[id],noReplyReceipt:()=>undefined},'long-message':{longBody:(_w,_i,t)=>t},'hosted-chip':{hostedFailing:()=>false},'sync-account':{conflictWaiting:()=>false,accountInfo:null},focus:{focusOn:()=>false,breaksIn:()=>false}};
 const body=M.conversationPanel('A',false).body;
 const card=id=>body.split('<article ').find(a=>a.includes(`data-message="${id}"`)||a.includes(`data-connection-reply="${id}"`));
 return{body,card,arrow:id=>{const m=/<button type="button" class="replied"[^>]*>.*?<\/button>/.exec(card(id));if(!m)return null;const get=k=>new RegExp(`${k}="([^"]*)"`).exec(m[0])?.[1];return{says:get('aria-label'),title:get('title'),colour:get('data-colour'),to:JSON.parse(get('data-replied').replaceAll('&quot;','"')),count:/replied-count" data-colour="([^"]*)">(\d+)/.exec(m[0])?.slice(1)??null,where:/replied-where">([^<]*)/.exec(m[0])?.[1]??null};}};
}
const at=(id,minutes,replyTo=null,more={})=>said(id,AT.getTime()+minutes*60000,replyTo,more);
const clock=minutes=>new Date(AT.getTime()+minutes*60000).toLocaleTimeString(undefined,{timeStyle:'short'});
const post=(id,minutes,replyTo,more={})=>({...at(id,minutes,replyTo),author:'Claude',gid:'g',...more});

test('his reply shows under an agent’s message, and the agent’s under his, each in words and the colour of who replied',()=>{
 const s=open([at('q',0),at('mine',3,'said')],{posts:[post('said',1,'q'),post('alone',5,null)]});
 assert.deepEqual(s.arrow('said'),{says:`Reply from Myself, ${clock(3)}`,title:`Reply from Myself, ${clock(3)}`,colour:'own',to:[['A','mine']],count:null,where:null});
 assert.deepEqual(s.arrow('q'),{says:`Claude replied ${clock(1)}`,title:`Claude replied ${clock(1)}`,colour:'orange',to:[['A','said']],count:null,where:null});
 assert.equal(s.arrow('alone'),null);assert.equal(s.arrow('mine'),null);
 assert.match(s.card('said').split('>')[0],/ data-answered/);assert.doesNotMatch(s.card('alone').split('>')[0],/data-answered/);
});
test('a post held by the connection and its copy in the workspace are one reply',()=>{
 const s=open([at('q',0),at('said',1,'q',{author:'agent:claude'})],{posts:[post('said',1,'q')]});
 assert.deepEqual(s.arrow('q').to,[['A','said']]);
});
test('several replies: one arrow with the number, the first’s colour, and his own colour on the number where he replied later',()=>{
 const s=open([at('q',0),at('r1',2,'said'),at('r2',4,'said')],{posts:[post('said',1,'q'),post('more',1.5,'said')]});
 const a=s.arrow('said');
 assert.equal(a.says,`Claude replied ${clock(1.5)}, Reply from Myself, ${clock(2)}, Reply from Myself, ${clock(4)}`);
 assert.deepEqual([a.colour,a.count,a.to.map(x=>x[1])],['orange',['own','3'],['more','r1','r2']]);
});
test('an answer elsewhere has the same arrow with where it is; the agent’s note stays in the message',()=>{
 const s=open([at('q',0),at('p',1),at('moved',2,'p',{taskId:'B'}),at('here',3)],{answered:{q:{message:'q',agent:'claude',where:'B',at:AT.getTime()+60000,note:'Invented: see the notes'},here:{message:'here',agent:'claude',where:'gone',at:AT.getTime()}}});
 assert.deepEqual(s.arrow('q'),{says:`Claude replied ${clock(1)} in “Task &lt;B&gt;”`,title:`Claude replied ${clock(1)} in “Task &lt;B&gt;”`,colour:'orange',to:[['B',null]],count:null,where:'Task &lt;B&gt;'});
 assert.match(s.card('q'),/<p class="answered-in">Invented: see the notes<\/p>/);
 assert.deepEqual(s.arrow('p').to,[['B','moved']]);
 assert.equal(s.arrow('here'),null,'where it was answered is no longer here');
});
test('the arrow stands for the ✓ once someone else has replied; ○ stays while the message still waits',()=>{
 const task=(options)=>open([at('q',0,null,{to:'agent:claude'}),at('own',5,null,{to:'agent:claude'})],{posts:[post('said',1,'q')],...options});
 assert.doesNotMatch(task({}).card('q'),/message-mark/);
 assert.match(task({waiting:['q']}).card('q'),/data-mark="delivered"/);
 assert.match(task({}).card('own'),/data-mark="delivered"/);
 const self=open([at('q',0,null,{to:'agent:claude'}),at('follow',1,'q')],{posts:[post('later',2,null)]});
 assert.match(self.card('q'),/data-mark="read"/,'his own reply says nothing of the agent having read it');
});
