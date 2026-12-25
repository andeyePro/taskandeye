import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export*from'./src/blocked.ts';export*from'./src/strategy.ts';export{orderedBy}from'./src/priority-orders.ts';export*from'./src/model.ts';export{setMessageBlocking,setMessageDraft,submitMessageDraft,withAgentPosts}from'./src/conversation.ts';export{mergeWorkspaces}from'./src/merge.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const NOW=new Date(2026,10,18,10).getTime(),MIN=60000;m.updateStrategy({...m.defaultStrategy(),deadlineMargin:0});
const task=(id,priority='1',extra={})=>({...m.newTask('Invented '+id),id,priority,...extra});
const space=(...tasks)=>{const w=m.workspace('empty');w.tasks=tasks;w.priorityPolicy='decimal-v1';m.declareFeatures(w);return w;};
const none={replies:[],marks:[]},offered=(w,talk=none,unkept=new Set())=>m.nextCandidates(core,structuredClone(w),[],NOW,0,0,unkept,0,talk,null,false,null).map(c=>c.task.id);
const waits=(w,talk=none)=>m.nextWaits(core,w,[],NOW,0,new Set(),0,talk,null,null),blocked=(w,talk=none,here=null,place=null)=>{const{holds,free}=m.delegatedTasks(w,talk,NOW);return m.blockedTasks(w,m.nextWaits(core,w,[],NOW,0,new Set(),0,talk,here,place),{holds,free,working:talk.working,here,place},NOW);};
const figure=(w,id,unkept=new Set())=>m.priorityFactors(w,id,NOW,unkept);

const say=(w,id,to,blocking,text='Invented words',at=NOW-10*MIN)=>{m.setMessageDraft(w,id,text,null);const s=m.submitMessageDraft(w,id,at,to,false,to==='owner',blocking);m.declareFeatures(w);m.validate(w);return s;};
test('a message to an agent blocks its task and a note to himself does not, unless he says otherwise',()=>{
 for(const[to,blocking,out]of[['agent:claude',undefined,true],['agent:claude',false,false],['owner',undefined,false],['owner',true,true]]){
  const w=space(task('a')),sent=say(w,'a',to,blocking);assert.equal('blocking' in sent,blocking!==undefined,'only what he says is saved');
  assert.deepEqual(offered(w),out?[]:['a'],`${to} ${blocking}`);assert.equal(blocked(w).has('a'),out);
  if(out){const why=blocked(w).get('a')[0].hold;assert.equal(why.agent,to==='owner'?undefined:'Claude');assert.equal(!!why.note,to==='owner');assert.equal(m.messageHold(w,none,w.tasks[0],NOW).id,sent.id);
   assert.equal(m.setMessageBlocking(w,sent.id,false),true);assert.deepEqual(offered(w),['a'],'unblocked');assert.equal(blocked(w).size,0);}
 }
});
test('one that does not block stays his while the agent works on the answer',()=>{
 const working={...none,working:new Set(['a'])},w=space(task('a'));say(w,'a','agent:claude',false);assert.deepEqual(offered(w,working),['a']);
 const v=space(task('a'));say(v,'a','agent:claude');assert.deepEqual(offered(v,working),[]);
});
test('a reply kept by the connection reads what its copy in the workspace says, and that copy wins a merge',()=>{
 const base=space(task('a')),post={id:'p1',taskId:'a',replyTo:null,text:'Invented question?',author:'me',model:null,createdAt:NOW-5*MIN,to:'agent:claude'};
 const here=m.withAgentPosts(base,[post],'me'),there=m.withAgentPosts(base,[post],'me');assert.equal(m.setMessageBlocking(here,'p1',false),true);
 const talk={replies:[{...post,own:true}],marks:[]};assert.deepEqual(offered(there,talk),[]);assert.deepEqual(offered(here,talk),['a']);
 for(const[l,r]of[[here,there],[there,here]])assert.equal(m.mergeWorkspaces(base,l,r,m.validate,undefined,[],[]).workspace.messages.at(-1).blocking,false);
 const odd=structuredClone(here);odd.messages[0].blocking='no';assert.throws(()=>m.validate(odd));
});
test('the Blocked view holds all that Next leaves out for a reason, by Priority; done, and only not due yet, are not blocked',()=>{
 const w=space(task('free'),task('needs','2',{dependencies:['free']}),task('marked','9',{state:'blocked'}),task('asked','5'),task('agents','50',{tags:['agent:claude'],originSource:'agent:claude'}),task('his','45',{tags:['agent:claude']}),task('later','40',{holdUntil:NOW+9*MIN}),task('done','60',{state:'done',dependencies:['free']}),task('due','70',{due:NOW+90*86400000}));
 say(w,'asked','agent:claude');const why=blocked(w);assert.deepEqual(m.orderedBy(w,'blocked',t=>why.has(t.id),NOW).ids,['later','marked','asked','needs']);assert.equal(waits(w).get('agents'),'theirs','an agent’s own work is not his, and not blocked');assert.ok(offered(w).includes('his')&&!offered(w).includes('agents'),'an agent’s name on a task of his holds nothing up');
 assert.deepEqual([...why].map(([id,list])=>[id,list.map(b=>b.kind).join()]).sort(),[['asked','message'],['later','held'],['marked','marked'],['needs','needs']]);
 assert.deepEqual(why.get('needs')[0].tasks.map(t=>t.id),['free']);assert.equal(why.get('later')[0].until,NOW+9*MIN);assert.ok(!offered(w).includes('marked'),'Next skips it, as the panel says');
});
const STUDIO='00000000-0000-4000-8000-0000000000b1';
// "Blocked" is what Next means by it: for tasks with no open steps, exactly those it leaves out but for being finished.
test('a task is blocked exactly when Next leaves it out, over 400 invented tasks with every reason mixed',()=>{
 let seed=7;const rand=n=>(seed=seed*48271%2147483647)%n,talk={...none,working:new Set()},tasks=[];
 for(let i=0;i<400;i++){const t=task('t'+i,String(1+rand(9)),{parent:i>20&&rand(3)===0?'t'+rand(20):null,state:['open','open','open','open','blocked','done','dropped'][rand(7)]});
  if(rand(4)===0)t.holdUntil=NOW+(rand(2)?1:-1)*3600000;if(rand(4)===0&&i>30)t.dependencies=['t'+(21+rand(9))].filter(d=>d!==t.id&&d!==t.parent);if(rand(5)===0)t.tags=[['on:mac'],['agent:claude'],['at:place:'+STUDIO]][rand(3)];if(rand(6)===0)t.hardDeadline=NOW+(rand(3)-1)*3600000;if(rand(9)===0)talk.working.add(t.id);tasks.push(t);}
 const w=space(...tasks);w.places=[{id:STUDIO,name:'Studio',at:NOW}];const waits=m.nextWaits(core,w,[],NOW,0,new Set(),0,talk,['iphone'],null),why=blocked(w,talk,['iphone'],null),kinds=new Set();
 for(const t of w.tasks){const wait=waits.get(t.id),list=why.get(t.id);
  if(wait===undefined||wait==='done'||wait==='abandoned')assert.equal(list,undefined,`${t.id} ${wait}`);else if(wait!=='steps'){assert.ok(list?.length,`${t.id} ${wait}`);const kind={blocked:t.state==='blocked'?'marked':'needs',reply:'message'}[wait]??wait;assert.ok(list.some(b=>b.kind===kind),`${t.id}: ${wait} among ${list.map(b=>b.kind)}`);}
  for(const b of list??[])kinds.add(b.kind);}
 assert.deepEqual([...kinds].sort(),['agent','device','held','marked','needs','place']);
});
test('of several reasons the first is one he can do something about; a start above it names whose it is',()=>{
 const w=space(task('ready'),task('stuck','1',{state:'blocked'}),task('trip','1',{holdUntil:NOW+3600000}),task('pack','1',{parent:'trip'}),task('both','1',{state:'blocked',holdUntil:NOW+3600000,dependencies:['ready'],tags:['on:mac']}),task('wait','1',{holdUntil:NOW+3600000,dependencies:['stuck']})),why=blocked(w,none,['iphone']),kinds=id=>why.get(id).map(b=>b.kind);
 assert.deepEqual(kinds('both'),['needs','marked','device','held']);assert.deepEqual(kinds('wait'),['held','needs'],'what it needs is itself blocked');assert.equal(why.get('pack')[0].from.id,'trip');
 assert.deepEqual(kinds('trip'),['held'],'a task with open steps is blocked where it would be without them');
});
test('5,000 tasks: working out what blocks each adds little to a drawing',()=>{
 const w=space(...Array.from({length:5000},(_,i)=>task('t'+i,'1',{parent:i>50&&i%3?'t'+(i%50):null,...(i%4===0?{holdUntil:NOW+3600000}:{}),...(i%7===0&&i>60?{dependencies:['t'+(51+i%9)].filter(d=>d!=='t'+i)}:{})})));
 blocked(w);const start=performance.now();for(let i=0;i<5;i++)blocked(w);const ms=(performance.now()-start)/5;console.log(`# blocked over 5,000 tasks: ${ms.toFixed(1)} ms`);assert.ok(ms<400,`${ms} ms`);
});
test('What won’t fit adds up: its rows make the total, and taking out the missed ones leaves what fits',()=>{
 const at=new Date(2026,10,18,20).getTime(),w=space(task('talk','3',{due:at,estimate:360}),task('room','1',{due:at,estimate:240}),task('trip','1',{due:at}),task('slides','0.5',{parent:'trip',estimate:300}),task('before','2',{estimate:30}),task('fixed','4',{hardDeadline:at,estimate:60,dependencies:['before']}),task('blank','1',{due:at,estimate:60,estimateDuration:'PT0S'}));
 w.tasks[2].estimate=60;w.tasks[2].estimateDuration='PT0S';m.declareFeatures(w);const over=m.nextOverload(w,NOW);
 // The first deadline that does not hold its work: "before" is needed by 19:00 for "fixed", and fits on its own.
 assert.equal(over.rows.reduce((n,r)=>n+r.work,0),over.work);assert.equal(over.left,600);
 const missed=over.miss.reduce((n,t)=>n+over.rows.find(r=>r.task===t).work,0);assert.ok(over.work-missed<=over.left);
 const row=id=>over.rows.find(r=>r.task.id===id);assert.equal(row('slides').from.id,'trip');assert.equal(row('before').needed.id,'fixed');assert.equal(row('talk').from,undefined);
 assert.deepEqual(over.unsized.map(t=>t.id),['blank']);assert.equal(over.unknown,1);
});
