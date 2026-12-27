import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export{defaultStrategy,updateStrategy}from'./src/strategy.ts';export{newTask,workspace,declareFeatures,validate}from'./src/model.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,NOW=new Date(2026,11,24,22).getTime(),MIN=60000,H=3600000,DAY=24*H,STUDIO='00000000-0000-4000-8000-0000000000b1';
m.updateStrategy({...m.defaultStrategy(),deadlineMargin:0,priorityRanking:'absolute'});
const task=(id,priority='1',extra={})=>({...m.newTask('Invented '+id),id,priority,...extra});
const space=(tasks,messages=[])=>{const w=m.workspace('empty');w.tasks=tasks;w.messages=messages;w.places=[{id:STUDIO,name:'Invented studio',at:1}];w.priorityPolicy='decimal-v1';m.declareFeatures(w);return m.validate(w);};
const seen=(...tasks)=>({replies:[],marks:[],seen:{base:-Infinity,tasks:new Map(tasks.map(t=>[t,NOW]))}});
const ask=(taskId,extra={})=>({id:'q-'+taskId,taskId,author:'agent:claude',model:'invented',createdAt:NOW-2*H,text:'Which invented name shall we use?',replyTo:null,needsYou:true,...extra});
const his=(taskId,at,extra={})=>({id:'h-'+taskId+'-'+at,taskId,author:'local',model:null,createdAt:at,text:'Invented words.',replyTo:null,...extra});
const next=(w,talk=seen(),options={})=>m.nextCandidates(core,w,[],NOW,options.available??0,0,new Set(),0,talk,options.here===undefined?['windows']:options.here,null,options.focus??null),ids=(...a)=>next(...a).map(c=>c.task.id);
const waits=(w,talk=seen(),here=['windows'])=>m.nextWaits(core,w,[],NOW,0,new Set(),0,talk,here,null);

function big(){
 let seed=11;const rand=n=>(seed=seed*48271%2147483647)%n,tasks=[task('launch','30000',{dependencies:['website','api','flat','tests','source']}),task('website','2000'),task('page','5',{parent:'website',tags:['agent:claude'],originSource:'agent:claude'}),
  task('tests','900',{state:'blocked',tags:['on:mac','agent:claude'],originSource:'agent:claude'}),task('source','800',{holdUntil:NOW+9*DAY,edited:{holdUntil:NOW-DAY},tags:['on:mac']}),task('approve','3',{tags:['agent:claude'],originSource:'agent:claude'}),task('api','20000',{dependencies:['approve'],tags:['agent:claude'],originSource:'agent:claude'}),task('flat','2')];
 for(let i=0;i<640;i++){const t=task('t'+i,String(1+rand(400)));const kind=rand(5);if(kind===0){t.tags=['agent:claude'];t.originSource='agent:claude';}else if(kind===1)t.holdUntil=NOW+DAY;else if(kind===2)t.state='blocked';else if(kind===3)t.tags=['on:mac'];tasks.push(t);}
 return tasks;
}
const FIVE=['website','tests','source','api','flat'];
test('the five questions come first, by what each holds up, and without the question each is as it was',()=>{
 const plain=space(big()),w=space(big(),FIVE.map(id=>ask(id))),mac={here:['mac']};
 for(const id of FIVE.filter(id=>id!=='flat'))assert.ok(!ids(plain,seen(),mac).includes(id),id+' is not offered for its own sake');
 const list=next(w,seen(),mac);assert.deepEqual(new Set(list.slice(0,5).map(c=>c.task.id)),new Set(FIVE));for(const id of FIVE)assert.equal(waits(w,seen(),['mac']).get(id),undefined,id);
 for(const c of list.slice(0,5)){assert.match(m.nextReasonText(c,NOW,'en-GB'),/^Claude needs an answer: Which invented name shall we use\?/);assert.equal(c.answered.id,'q-'+c.task.id);assert.match(m.priorityWhy(c),/, \+ (30000|50000) from “Invented (launch|api)”, which this blocks = Priority \d+$/);}
 assert.deepEqual(ids(w,seen(),mac).slice(5),ids(plain,seen(),mac).filter(id=>!FIVE.includes(id)),'nothing else moves');
});
for(const[why,extra,more]of[['its steps',{},[task('step','1',{parent:'it',tags:['agent:claude'],originSource:'agent:claude'})]],['a task it needs first',{dependencies:['first']},[task('first','1',{tags:['agent:claude'],originSource:'agent:claude'})]],['Blocked',{state:'blocked'},[]],['an agent',{tags:['agent:claude'],originSource:'agent:claude'},[]],['a start set before the question',{holdUntil:NOW+DAY,edited:{holdUntil:NOW-DAY}},[]],['the time he has',{estimate:500},[]]])
 test(`${why} does not hold back a question, and holds the task again once it is answered`,()=>{
  const tasks=()=>[task('it','50',extra),...more,task('other','9',{estimate:5})],options={available:15};
  assert.deepEqual(ids(space(tasks()),seen(),options),['other']);assert.deepEqual(ids(space(tasks(),[ask('it')]),seen('it'),options),['it','other'],'read or not');
  assert.ok(!ids(space(tasks(),[ask('it'),his('it',NOW-H,{replyTo:'q-it',to:'agent:claude'})]),seen('it'),options).includes('it'));
 });
test('a message to the Assistant, or a diary entry, written after a question is no answer to the agent that asked it',()=>{
 for(const to of['agent:claude#assistant','diary'])assert.deepEqual(ids(space([task('it','50',{state:'blocked'}),task('other','9')],[ask('it'),his('it',NOW-H,{to})]),seen('it')),['it','other'],to);
});
test('a question on a task for a Mac is offered on the Mac, and named on his iPhone, which leaves it out unless he is live there; a place keeps none away',()=>{
 const w=space([task('it','50',{tags:['on:mac']}),task('other','9')],[ask('it')]),phone=['phone','iphone'],mac=['computer','mac'],on=(here,talk=seen())=>ids(w,talk,{here}),named=(x,here,place=null)=>m.urgentElsewhere(core,x,[],NOW,new Set(),0,seen(),here,place);
 assert.deepEqual(on(phone),['other']);assert.deepEqual(on(mac),['it','other']);assert.equal(waits(w,seen(),phone).get('it'),'device');assert.equal(waits(w,seen(),mac).get('it'),undefined);
 assert.deepEqual(named(w,phone).map(c=>c.task.id),['it']);assert.deepEqual(named(w,mac),[]);assert.equal(m.elsewhereText(w,named(w,phone),NOW,'en-GB'),'Needs a Mac and Claude needs an answer: Invented it');
 const live={...seen(),live:new Map([['it',NOW-MIN]])};assert.deepEqual(on(phone,live),['it','other']);assert.equal(waits(w,live,phone).get('it'),undefined);
 // Blocked and with an agent as well: neither holds it on the Mac, and the Mac alone holds it here.
 const more=space([task('it','50',{tags:['on:mac','agent:claude'],state:'blocked'})],[ask('it')]);assert.deepEqual([ids(more,seen(),{here:mac}),ids(more,seen(),{here:phone}),waits(more,seen(),phone).get('it')],[['it'],[],'device']);
 const studio=space([task('it','50',{tags:['at:place:'+STUDIO]}),task('other','9')],[ask('it')]);assert.deepEqual(ids(studio),['it','other']);assert.equal(waits(studio).get('it'),undefined);assert.deepEqual(named(studio,mac),[]);
 assert.deepEqual(named(space([task('it','50',{tags:['on:mac']})]),phone),[],'with no question it is not urgent');
});
test('a start he sets once the question is there puts it off, on the task or above it; closed and archived tasks ask nothing',()=>{
 const set={holdUntil:NOW+DAY,edited:{holdUntil:NOW-H}};
 assert.deepEqual(ids(space([task('it','50',set)],[ask('it')])),[]);assert.equal(waits(space([task('it','50',set)],[ask('it')])).get('it'),'held');
 assert.deepEqual(ids(space([task('over','9',set),task('it','50',{parent:'over'})],[ask('it')])),[]);
 for(const extra of[{state:'done'},{state:'dropped'},{state:'done',archivedAt:NOW-H}])assert.deepEqual(ids(space([task('it','50',extra)],[ask('it')])),[]);
});
test('it takes its place by Priority: its own, that of what needs it, straight or through others, or of what is above it, never ahead of more',()=>{
 const over=(tasks,at='it')=>ids(space([task('top','100'),task('mid','20'),...tasks],[ask(at)])).indexOf(at);
 assert.equal(over([task('it','2')]),2);assert.equal(over([task('it','2'),task('needs','50',{dependencies:['it']})]),1);
 assert.equal(over([task('it','2'),task('link','3',{dependencies:['it'],tags:['agent:claude'],originSource:'agent:claude'}),task('goal','200',{dependencies:['link']})]),0);
 assert.equal(over([task('goal','50'),task('it','2',{parent:'goal'})]),1,'above it');assert.equal(over([task('goal','2'),task('it','2',{parent:'goal'}),task('far','200',{dependencies:['goal']})]),0,'what needs the one above it');
 assert.equal(over([task('done','200',{state:'done',dependencies:['it']}),task('it','2')]),2,'nothing finished lifts it');
 assert.equal(over([task('it','2'),task('due','15',{dependencies:['it'],hardDeadline:NOW+H,estimate:600})]),0,'nor is a deadline forgotten');
 const loop=space([task('a','5',{dependencies:['it']}),task('it','2',{dependencies:['a']})],[ask('it')]);assert.deepEqual(ids(loop),['it'],'a loop in old data ends');
});
test('an answer that needs nothing brings nothing back, and Question with a Default asks as well',()=>{
 for(const extra of[{needsYou:false},{needsYou:undefined}]){const post=ask('it',extra);if(post.needsYou===undefined)delete post.needsYou;assert.deepEqual(ids(space([task('it','50',{state:'blocked'})],[post])),[]);}
 assert.deepEqual(ids(space([task('it','50',{state:'blocked'})],[ask('it',{needsYou:undefined,text:'Question: Blue or green?\nDefault: blue'})].map(p=>{delete p.needsYou;return p;}))),['it']);
});
test('only an answer ends it: a note to himself or words to another agent do not; a message to that agent, or one to nobody by name, does',()=>{
 const after=(...messages)=>ids(space([task('it','50',{tags:['agent:claude'],originSource:'agent:claude'})],[ask('it'),...messages]),seen('it')).includes('it');
 assert.equal(after(his('it',NOW-H,{to:'owner'})),true);assert.equal(after(his('it',NOW-H,{to:'agent:codex'})),true);
 assert.equal(after(his('it',NOW-H,{to:'agent:claude'})),false);assert.equal(after(his('it',NOW-H)),false);assert.equal(after(his('it',NOW-H,{to:'agent:codex',replyTo:'q-it'})),false,'in its own conversation');
 assert.equal(after(his('it',NOW-3*H,{to:'agent:claude'})),true,'words from before it are no answer');
 const w=space([task('it','50',{tags:['agent:claude'],originSource:'agent:claude'})],[ask('it')]);w.threadsDone=[{taskId:'it',rootId:'q-it',at:NOW-H}];assert.deepEqual(ids(w,{...seen('it'),marks:w.threadsDone}),[],'nor is one ticked');
});
test('a focus still leaves out what is outside it',()=>{const w=space([task('it','50'),task('in','1')],[ask('it')]);assert.deepEqual(ids(w,seen(),{focus:new Set(['in'])}),['in']);});
test('its cost is small on 2,000 tasks',()=>{
 const tasks=big();for(let i=0;i<1400;i++)tasks.push(task('u'+i,'1',{dependencies:i?['u'+(i-1)]:[]}));const plain=space(tasks),w=space(tasks,FIVE.map(id=>ask(id))),time=x=>{next(x);const s=performance.now();for(let i=0;i<5;i++)next(x);return(performance.now()-s)/5;};
 const a=time(plain),b=time(w);console.log(`# 2,000 tasks: ${a.toFixed(0)} ms, with five questions ${b.toFixed(0)} ms`);assert.ok(b<a*2+100,`${a} to ${b}`);
});
