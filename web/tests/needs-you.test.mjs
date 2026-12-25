process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{withAgentPosts}=await import('../.test-output/conversation.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{problem,checkReply}=await import('../scripts/hosted-agent/projection.mjs');
const{guide}=await import('../scripts/hosted-agent/guide.mjs');
const NOW=Date.UTC(2027,1,10,9),FP='a'.repeat(64);
function exchange(){
 const w=model.workspace('empty');w.tasks=[model.newTask('Invented held')];w.tasks[0].id='held';w.tasks[0].tags=['agent:claude'];
 w.messages=[{id:'ask',taskId:'held',author:'local',model:null,createdAt:NOW,text:'Invented question?',replyTo:null,to:'agent:claude'}];model.declareFeatures(w);
 let n=0,clock=NOW+1000;const x={journal:h.emptyJournal(),workspace:model.validate(w),version:1,now:()=>clock++,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:null,personas:['claude']};
 return{x,call:r=>h.applyAgentCall(x,c,{agent:'claude',...r}),posts:()=>Object.values(x.journal.replies).map(r=>r.receipt)};
}
const reply=(id,extra={})=>({action:'reply',id,taskId:'held',replyTo:null,expected:FP,text:'Invented answer',model:'claude',answers:['ask'],...extra});

test('a reply and a comment carry it to the post, true or false; left out, nothing is said; anything else is refused',()=>{
 const s=exchange();
 s.call(reply('yes',{needs_you:true}));s.call(reply('no',{needs_you:false}));s.call(reply('unsaid'));s.call({action:'comment',task:'held',text:'Invented comment',answers:[],needs_you:true});
 assert.deepEqual(s.posts().map(p=>p.needsYou),[true,false,undefined,true]);
 for(const bad of['yes',1,null])assert.throws(()=>s.call(reply('bad',{needs_you:bad})),e=>e.code==='invalid_request');
 assert.throws(()=>checkReply(reply('bad',{needs_you:'yes'})));checkReply(reply('ok',{needs_you:false}));
 assert.equal(problem({action:'comment',task:'held',text:'Invented',needs_you:true},()=>0),null);assert.equal(problem({action:'comment',task:'held',text:'Invented',needs_you:'yes'},()=>0).field,'needs_you');
});
test('the workspace’s copy keeps it, needs no newer build to read, and wins over the copy an older build made of the same post',()=>{
 const s=exchange();s.call(reply('yes',{needs_you:true}));
 const post={...s.posts()[0]},base=s.x.workspace,now=withAgentPosts(base,[post],'owner-account'),{needsYou:_,...bare}=post,older=withAgentPosts(base,[bare],'owner-account');
 assert.equal(model.validate(now).messages.at(-1).needsYou,true);assert.deepEqual(now.requiredFeatures,older.requiredFeatures);
 for(const[l,r]of[[now,older],[older,now]]){const settled=[],m=mergeWorkspaces(base,l,r,model.validate,undefined,[],settled);assert.equal(m.workspace.messages.at(-1).needsYou,true);assert.deepEqual(settled,[],'nothing to settle, so no conflict copy');}
 const odd=structuredClone(now);odd.messages.at(-1).needsYou='yes';assert.throws(()=>model.validate(odd));
});
test('the guide says when it is true, and never to post that work is under way',()=>{
 const g=guide('agent');assert.match(g,/true ONLY when he must decide, do or check something/);assert.match(g,/Never post "On it", "being built", "working on it"/);
});
