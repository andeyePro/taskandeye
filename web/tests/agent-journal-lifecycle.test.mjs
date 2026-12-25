process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');

const NOW=Date.UTC(2026,11,12,9);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function exchange(){
 const w=model.workspace('empty');w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('held',{parent:'project',tags:['agent:claude']})];
 const own=(id,text,extra={})=>({id,taskId:'held',author:'local',model:null,createdAt:NOW,text,replyTo:null,...extra});
 w.messages=[own('ask','Invented question?',{to:'agent:claude'}),own('theirs','Invented other',{to:'agent:claude#another'}),own('thanks','Invented thanks',{to:'agent:claude',needsReply:false}),own('note','Invented note',{to:'owner'})];
 model.declareFeatures(w);model.validate(w);
 let n=0;const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>NOW+1000,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude'],others:undefined};
 return{x,c,w,call:r=>h.applyAgentCall(x,c,{agent:'claude',...r}),owner:r=>h.ownerCall(x,c,r)};
}
const reply=(id,extra={})=>({action:'reply',id,taskId:'held',replyTo:null,expected:'a'.repeat(64),text:'Invented post',model:'claude',...extra});

test('a reply may name the messages it answers; the receipt keeps them and when the agent sent it, and the snapshot shows both',()=>{
 const s=exchange();s.x.sent=NOW-5000;
 const {receipt}=s.call(reply('r1',{answers:['ask']}));
 assert.deepEqual([receipt.answers,receipt.sentAt,receipt.createdAt],[['ask'],NOW-5000,NOW+1000],'sent time is the agent’s, not when the owner device applied it');
 const post=h.agentSnapshot(s.x,s.c).replies.find(r=>r.id==='r1');
 assert.deepEqual([post.answers,post.sentAt],[['ask'],NOW-5000]);
 assert.equal(Object.hasOwn(s.call(reply('r2')).receipt,'answers'),false,'a post that names none is a legacy post');
 assert.deepEqual(s.call(reply('r3',{answers:[]})).receipt.answers,[],'an explicit empty list is a status post');
});

test('answers is a list of at most 100 unique ids, and only an agent’s post has one; the owner’s reply may say no reply is needed, once',()=>{
 const s=exchange();
 for(const answers of['ask',[1],[''],['a','a'],Array.from({length:101},(_,i)=>'m'+i)])assert.throws(()=>s.call(reply('bad',{answers})),e=>e.code==='invalid_request',JSON.stringify(answers).slice(0,30));
 assert.throws(()=>s.owner({action:'reply',id:'his',taskId:'held',replyTo:null,text:'Invented',answers:['ask']}),e=>e.code==='invalid_request','not his');
 assert.equal(s.owner({action:'reply',id:'ok',taskId:'held',replyTo:null,text:'Invented thanks',needsReply:false}).receipt.needsReply,false);
 assert.throws(()=>s.owner({action:'reply',id:'bad2',taskId:'held',replyTo:null,text:'Invented',needsReply:true}),e=>e.code==='invalid_request');
 assert.throws(()=>s.call(reply('bad3',{needsReply:false})),e=>e.code==='invalid_request','an agent’s post is never "no reply needed"');
});

test('no_reply is a silent receipt: it asks nothing of the owner, closes nothing but its message, and is asked once per message',()=>{
 const s=exchange(),before=h.agentSnapshot(s.x,s.c);
 const first=s.call({action:'no_reply',message:'ask',reason:'Invented: it only needed reading.'});
 assert.ok(first.action_id);
 assert.equal(s.call({action:'no_reply',message:'ask',reason:'Again.'}).action_id,first.action_id,'the same receipt again is the same action');
 const after=h.agentSnapshot(s.x,s.c);
 assert.deepEqual(after.noReplies.map(r=>[r.message,r.agent,r.reason]),[['ask','claude','Invented: it only needed reading.']]);
 assert.deepEqual(after.replies,before.replies,'it is not a post');
 assert.equal(s.owner({action:'exchange'}).actions.filter(a=>a.kind==='no_reply').length,1);
});

test('no_reply is refused for a message that is not the owner’s, not in scope, for another connection, or with a reason that is not one short line',()=>{
 const s=exchange();s.call(reply('post'));
 const refuse=(r,code)=>assert.throws(()=>s.call({action:'no_reply',reason:'Invented reason',...r}),e=>e.code===code,JSON.stringify(r));
 refuse({message:'post'},'invalid_request');
 refuse({message:'nobody'},'not_found');
 refuse({message:'theirs'},'not_authorised');
 for(const reason of['','  ','two\nlines','x'.repeat(201),7])refuse({message:'ask',reason},'invalid_request');
 assert.throws(()=>s.call({action:'no_reply',message:'ask'}),e=>e.code==='invalid_request');
 assert.ok(s.call({action:'no_reply',message:'ask',reason:'x'.repeat(200)}).action_id,'200 characters is allowed');
});

test('a receipt Review has applied to the workspace closes it as well, and is not asked again',()=>{
 const s=exchange();
 s.w.noReplyReceipts=[{message:'ask',agent:'claude',at:NOW,reason:'Invented'}];
 assert.deepEqual(s.call({action:'no_reply',message:'ask',reason:'Invented'}),{message:'ask',recorded:true});
 assert.deepEqual(h.agentSnapshot(s.x,s.c).noReplies.map(r=>r.message),['ask']);
});

test('agentClosed lists every task any agent closed, abandoned or archived, in any grant\'s journal, applied and not undone',()=>{
 const row=(id,kind,task,at,extra={})=>({id,kind,task,at,applied_at:at+1,undone_at:null,dropped_at:null,after:null,n:at,...extra});
 const one=h.emptyJournal(),two=h.emptyJournal();
 one.actions={a:row('a','close','child',NOW),b:row('b','update_task','other',NOW),c:row('c','abandon','undone',NOW,{undone_at:NOW+5}),d:row('d','archive','pending',NOW,{applied_at:null})};
 two.actions={e:row('e','close_branch','branch',NOW+10,{after:{state:'done',closed:['branch','step']}}),f:row('f','close','child',NOW+20)};
 assert.deepEqual(h.agentClosings([one,two]),[{task:'branch',at:NOW+10},{task:'child',at:NOW+20},{task:'step',at:NOW+10}]);
});
