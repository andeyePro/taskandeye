process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');

const NOW=Date.UTC(2027,1,10,9);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function exchange(others){
 const w=model.workspace('empty');w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('held',{parent:'project',tags:['agent:claude']})];
 const own=(id,text,extra={})=>({id,taskId:'held',author:'local',model:null,createdAt:NOW,text,replyTo:null,...extra});
 w.messages=[own('mine','Invented ask',{to:'agent:claude#grant'}),own('theirs','Invented other ask',{to:'agent:claude#another'}),own('plain','Invented plain ask',{to:'agent:claude'}),
  own('deny-mine','Deny: invented fact is fine',{to:'agent:claude#grant'}),own('deny-theirs','Deny: other',{to:'agent:claude#another'})];
 model.declareFeatures(w);model.validate(w);
 let n=0;const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>NOW+1000,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude'],...others?{others}:{}};
 return{x,c,call:r=>h.applyAgentCall(x,c,{agent:'claude',...r}),owner:r=>h.ownerCall(x,c,r)};
}

test('the snapshot carries `to` as it is, and its connection is the grant id an agent reads its own messages by',()=>{
 const s=exchange(),snap=h.agentSnapshot(s.x,s.c);
 assert.equal(snap.connection,'grant');
 assert.deepEqual(snap.messages.map(m=>[m.id,m.to]),[['mine','agent:claude#grant'],['theirs','agent:claude#another'],['plain','agent:claude'],['deny-mine','agent:claude#grant'],['deny-theirs','agent:claude#another']]);
});

test('a message to one connection is not taken for the plain persona’s: a nearer Claude still strips `to` from a plain one only',()=>{
 const s=exchange([{personas:['claude'],root:'held'}]),snap=h.agentSnapshot(s.x,s.c);
 assert.equal(snap.messages.find(m=>m.id==='plain').to,undefined,'the nearer connection has the plain one');
 assert.equal(snap.messages.find(m=>m.id==='mine').to,'agent:claude#grant');
 assert.equal(snap.messages.find(m=>m.id==='theirs').to,'agent:claude#another');
});

test('an owner reply may name one connection; a malformed one is refused as any other recipient is',()=>{
 const s=exchange(),reply=(id,to)=>s.owner({action:'reply',id,taskId:'held',replyTo:'plain',text:'Invented answer',...to===undefined?{}:{to}});
 assert.equal(reply('r1','agent:claude#grant').receipt.to,'agent:claude#grant');
 assert.equal(reply('r2','agent:claude#another').receipt.to,'agent:claude#another');
 for(const to of['agent:claude#','agent:claude#a#b','agent:nobody#g','agent:claude# x','#g',7])assert.throws(()=>reply('bad',to),e=>e.code==='invalid_request',String(to));
});

test('not_denied is for a Deny to this connection or its persona, not to another connection',()=>{
 const s=exchange();
 assert.ok(s.call({action:'not_denied',message:'deny-mine',reason:'Checked the invented figure'}).action_id);
 assert.throws(()=>s.call({action:'not_denied',message:'deny-theirs',reason:'Invented'}),e=>e.code==='not_authorised'&&/someone else/.test(e.detail?.reason));
});
