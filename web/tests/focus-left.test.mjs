process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const model=await import('../.test-output/model.mjs');
const nav=await import('../.test-output/priority-navigation.mjs');
const f=await import('../.test-output/focus.mjs');
const{focusLeft,focusLeftText}=await import('../.test-output/focus-left.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const NOW=Date.UTC(2026,11,22,9),MAR=Date.UTC(2027,2,4,9),STUDIO='11111111-1111-4111-8111-111111111111';
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
// Given to an agent: this build reads the assignee as away from its actor, the beta from the tag alone.
const claude={tags:['agent:claude'],assignedActorId:'agent-actor'};
const ask=(id,at=NOW-2*3600000,to='agent:claude')=>({id:'q-'+id,taskId:id,createdAt:at,own:true,author:'me',text:'Invented question?',replyTo:null,to});
const answer=(id,at=NOW-3600000)=>({id:'a-'+id,taskId:id,createdAt:at,own:false,author:'Claude',text:'Invented answer',replyTo:null});
const talk=(replies,extra={})=>({replies,marks:[],seen:{base:50,tasks:new Map()},...extra});
const space=(tasks,extra={})=>Object.assign(model.workspace('empty'),{tasks,...extra});
function run(w,{roots=['launch'],queue=[],tired=[],conversation=talk([]),here=['mac'],place=null}={}){
 f.startFocus(w,roots,1,undefined,queue);
 const{ids}=f.focusScope(w,NOW),waits=nav.nextWaits(core,w,[],NOW,0,new Set(),'auto',conversation,here,place);
 const left=focusLeft(w,{ids,waits,tired:new Set(tired),conversation,now:NOW,locale:'en-GB'});
 return{left,text:left&&focusLeftText(left,NOW,'en-GB'),offered:nav.nextCandidates(core,w,[],NOW,0,2,new Set(),'auto',conversation,here,place,ids).map(c=>c.task.id)};
}
const launch=(...steps)=>[task('launch'),...steps.map(([id,extra])=>task(id,{parent:'launch',...extra}))];
const said=(steps,options,extra)=>{const r=run(space(launch(...steps),extra),options);assert.deepEqual(r.offered.filter(id=>!options?.tired?.includes(id)),[],'Next offers nothing');return r.text;};

test('each reason on its own, for one task and for several',()=>{
 const one=(extra,options,w)=>said([['a',extra]],options,w),two=(extra,options,w)=>said([['a',extra],['b',extra]],options,w);
 assert.equal(one(claude),'Nothing for you right now. 1 left, with Claude.');
 assert.equal(two(claude),'Nothing for you right now. 2 left, all with Claude.');
 assert.equal(one({assignedActorId:'someone'}),'Nothing for you right now. 1 left, with someone else.');
 assert.equal(one({holdUntil:MAR}),'Nothing for you right now. 1 left, on hold until 4 Mar 2027.');
 assert.equal(one({holdUntil:NOW+3*3600000}),'Nothing for you right now. 1 left, on hold until 12:00.');
 assert.equal(two({holdUntil:MAR}),'Nothing for you right now. 2 left, all on hold until 4 Mar 2027.');
 assert.equal(said([['a',{holdUntil:MAR}],['b',{holdUntil:MAR+86400000}]]),'Nothing for you right now. 2 left, all on hold until 4 Mar 2027 or later.');
 assert.equal(one({tags:['on:iphone']}),'Nothing for you right now. 1 left, needs an iPhone.');
 assert.equal(two({tags:['on:iphone']}),'Nothing for you right now. 2 left, all need an iPhone.');
 const places={places:[{id:STUDIO,name:'Studio'}]};
 assert.equal(one({tags:['at:place:'+STUDIO]},{},places),'Nothing for you right now. 1 left, needs Studio.');
 assert.equal(one({},{tired:['a']}),'Nothing for you right now. 1 left, needs more energy.');
 assert.equal(two({},{tired:['a','b']}),'Nothing for you right now. 2 left, all need more energy.');
});
test('a task awaiting an agent\'s reply is with that agent, and an agent at work unassigned is named from the conversation',()=>{
 assert.equal(said([['a']],{conversation:talk([ask('a')])}),'Nothing for you right now. 1 left, with Claude.');
 assert.equal(said([['a']],{conversation:talk([ask('a',100,'agent:codex#grant')])}),'Nothing for you right now. 1 left, with Codex.');
 assert.equal(said([['a']],{conversation:talk([],{working:new Set(['a'])})}),'Nothing for you right now. 1 left, with an agent.');
});
test('a task tied to one of the owner\'s devices names it',()=>{
 const id='33333333-3333-4333-8333-333333333333';
 assert.equal(said([['a',{tags:['on:device:'+id]}]],{},{unlinkedDevices:[{id,at:1,name:'MacBookAir'}]}),'Nothing for you right now. 1 left, needs MacBookAir.');
});
test('a mixture: the count first, then the groups, largest first; rows name what each waits on',()=>{
 const w=space([task('launch',{dependencies:['a','b','c','d','held','phone']}),...['a','b','c','d'].map(id=>task(id,claude)),task('held',{holdUntil:MAR}),task('phone',{tags:['on:iphone']})]),{left,text,offered}=run(w);
 assert.deepEqual(offered,[]);
 assert.equal(text,'Nothing for you right now. 7 left: 4 with Claude, 1 blocked by the others, 1 on hold until 4 Mar 2027, 1 needs an iPhone.');
 assert.deepEqual(left.map(x=>[x.task.id,x.why]),[['a','with Claude'],['b','with Claude'],['c','with Claude'],['d','with Claude'],['launch','blocked by “Invented a” and 5 more'],['held','on hold until 4 Mar 2027'],['phone','needs an iPhone']]);
});
test('a project with open steps is not counted beside them; a hold on it holds its steps',()=>{
 assert.equal(run(space(launch(['a',claude],['done',{state:'done'}],['dropped',{state:'dropped'}]))).left.length,1);
 const w=space(launch(['a'],['b']));w.tasks[0].holdUntil=MAR;assert.equal(run(w).text,'Nothing for you right now. 2 left, all on hold until 4 Mar 2027.');
});
test('a project whose steps are all closed waits for its own reason',()=>{
 const with_=extra=>{const w=space(launch(['a',{state:'done'}]));Object.assign(w.tasks[0],extra);return run(w);};
 assert.equal(with_({holdUntil:MAR}).text,'Nothing for you right now. 1 left, on hold until 4 Mar 2027.');
 assert.equal(with_(claude).text,'Nothing for you right now. 1 left, with Claude.');
 assert.equal(with_({}).left,null,'nothing holds it: it is for the owner to complete');
});
test('a task needing something outside the focus names it, also when it is one of several needs',()=>{
 // Do first brings a task into the focus without what it needs.
 const w=(needs)=>space([...launch(['a',claude]),task('ship',{dependencies:needs}),task('contract'),task('logo')]);
 const one=run(w(['contract']),{queue:['ship']});assert.deepEqual(one.offered,[]);
 assert.equal(one.text,'Nothing for you right now. 2 left: 1 with Claude, 1 blocked by “Invented contract”.');
 const two=run(w(['contract','logo','a']),{queue:['ship']});
 assert.equal(two.text,'Nothing for you right now. 2 left: 1 with Claude, 1 blocked by 2 other tasks.');
 assert.equal(two.left[1].why,'blocked by “Invented contract” and 2 more');
 const long=w(['contract']);long.tasks.find(t=>t.id==='contract').title='Invented contract with a title far longer than one line can hold';
 assert.match(run(long,{queue:['ship']}).text,/1 blocked by “Invented contract with a title far long…”\.$/);
});
test('a post that needs him brings an agent\'s task to Next; a plain answer there does not, and is said to be answered until he reads it',()=>{
 const w=()=>space(launch(['a',claude],['b',claude]));
 assert.equal(run(w(),{conversation:talk([ask('a')])}).text,'Nothing for you right now. 2 left, all with Claude.');
 const back=run(w(),{conversation:talk([ask('a'),{...answer('a'),needsYou:true}])});assert.deepEqual(back.offered,['a']);assert.equal(back.left,null,'something is for him, so the line is not said');
 const plain=run(w(),{conversation:talk([ask('a'),answer('a')])});assert.deepEqual(plain.offered,[]);
 assert.equal(plain.text,'Nothing else for you right now. 2 left: 1 answered by Claude, 1 with Claude.');
});
test('only when every task is finished is nothing left; a task Next could offer means the line is not said',()=>{
 const w=space(launch(['a',{state:'done'}],['b',{state:'dropped'}]));w.tasks[0].completable=false;
 assert.deepEqual(run(w).left,[]);
 assert.equal(run(space(launch(['a',claude],['b']))).left,null);
});
