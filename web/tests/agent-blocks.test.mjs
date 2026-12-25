import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export{blockedTasks}from'./src/blocked.ts';export{applyDeviceCapture,prepareDeviceCapture,updateDeviceCapture}from'./src/device-capture.ts';export{applyOutlineBirth}from'./src/app/outline-keyboard.ts';export{assignTask}from'./src/agent-exchange.ts';export{unavailableAllow}from'./src/outline-filters.ts';export{focusLeft,focusLeftText}from'./src/focus-left.ts';export{defaultStrategy,updateStrategy}from'./src/strategy.ts';export*from'./src/model.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,NOW=new Date(2026,11,25,10).getTime(),H=3600000;m.updateStrategy({...m.defaultStrategy(),deadlineMargin:0});
const task=(id,extra={})=>({...m.newTask('Invented '+id),id,priority:'1',...extra}),CLAUDE={tags:['agent:claude']},OWN={...CLAUDE,originSource:'agent:claude'};
const space=(tasks,messages=[])=>{const w=Object.assign(m.workspace('empty'),{tasks,messages,priorityPolicy:'decimal-v1'});m.declareFeatures(w);return m.validate(w);};
const his=(at,extra={})=>({id:'h'+at,taskId:'it',author:'local',model:null,createdAt:NOW-at*H,text:'Invented question?',replyTo:null,to:'agent:claude',...extra});
const post=(at,extra={})=>({id:'p'+at,taskId:'it',author:'agent:claude',model:'invented',createdAt:NOW-at*H,text:'Invented answer.',replyTo:null,...extra});
const talk=(extra={})=>({replies:[],marks:[],seen:{base:-Infinity,tasks:new Map()},...extra});
// The three that must agree: whether › offers it, why it waits, and what its row says blocks it.
function read(w,c=talk()){
 const waits=m.nextWaits(core,w,[],NOW,0,new Set(),0,c,null,null),{holds,free}=m.delegatedTasks(w,c,NOW),why=m.blockedTasks(w,waits,{holds,free,...c.working?{working:c.working}:{},here:null,place:null},NOW).get('it');
 const offered=m.nextCandidates(core,w,[],NOW,0,0,new Set(),0,c,null,false,null).some(x=>x.task.id==='it');assert.equal(offered,!waits.has('it'));
 return[offered,waits.get('it'),why?.map(b=>b.kind).join(),m.messageHold(w,c,w.tasks.find(t=>t.id==='it'),NOW)?.agent];
}
const FREE=[true,undefined,undefined,undefined];

test('an agent’s name on a task of his blocks nothing; an unanswered message does, until the agent writes, whoever it is assigned to',()=>{
 for(const extra of[{},CLAUDE]){
  assert.deepEqual(read(space([task('it',extra)])),FREE,'nothing asked');
  assert.deepEqual(read(space([task('it',extra)],[his(2)])),[false,'reply','message','Claude']);
  for(const words of[{answers:['h2']},{replyTo:'h2'},{answers:[]},{needsYou:true},{answers:[],text:'**The device you were on hadn’t caught up yet.** I ran it as it was.'}])assert.deepEqual(read(space([task('it',extra)],[his(2),post(1,words)])),FREE,JSON.stringify(words));
  assert.deepEqual(read(space([task('it',extra)],[his(2),post(1,{answers:[],text:'On it.'})])),[false,'reply','message','Claude'],'only on it');
  assert.deepEqual(read(space([task('it',extra)],[his(3),post(2,{answers:['h3']}),his(1)])),[false,'reply','message','Claude'],'asked again');
  assert.deepEqual(read(space([task('it',extra)],[his(1,{to:'owner'})])),FREE,'a note to himself');
 }
});
test('one an agent is at work on waits for it, and is his again when it stops',()=>{for(const extra of[{},CLAUDE]){assert.deepEqual(read(space([task('it',extra)]),talk({working:new Set(['it'])})),[false,'agent','agent',undefined]);assert.deepEqual(read(space([task('it',extra)])),FREE);}});
test('an agent’s own work stays out of ›, not blocked, said to be the agent’s; asked about, it waits, and what needs him still comes',()=>{
 assert.deepEqual(read(space([task('it',OWN)])),[false,'theirs',undefined,undefined]);assert.deepEqual(read(space([task('it',OWN)],[his(2)])),[false,'reply','message','Claude']);
 assert.deepEqual(read(space([task('it',OWN)],[his(2),post(1,{answers:['h2']})])),[false,'theirs',undefined,undefined]);assert.equal(read(space([task('it',OWN)],[post(1,{needsYou:true})]))[0],true);
 assert.deepEqual(read(space([task('it',OWN)]),talk({working:new Set(['it'])})),[false,'agent','agent',undefined]);assert.deepEqual(read(space([task('it',{originSource:'agent:claude'})])),FREE,'one it added for him is his');
 const w=space([task('it',OWN)]),waits=m.nextWaits(core,w,[],NOW,0,new Set(),0,talk(),null,null);assert.equal(m.unavailableAllow({setBy:[],assignedTo:[],unavailable:['with-agent']},'theirs'),false,'the list can still hide them');
 assert.equal(m.focusLeftText(m.focusLeft(w,{ids:new Set(['it']),waits,tired:new Set(),conversation:talk(),now:NOW}),NOW),'Nothing for you right now. 1 left, with Claude.');assert.equal(m.emptyNextMessage(w,waits),'Nothing needs you right now. What is left is an agent’s own work.');
});
test('a task he adds is his, under an agent’s task too, by every way of typing one; Assign still hands over what is there',()=>{
 const w=space([task('over',CLAUDE)]),draft=m.updateDeviceCapture(m.prepareDeviceCapture(undefined,'over'),{title:'Invented step',context:''});
 const t=m.applyDeviceCapture(structuredClone(w),draft).tasks.find(t=>t.id===draft.taskId);assert.deepEqual([t.parent,t.tags,t.assignedActorId??null],['over',undefined,null]);
 const at=space([{...t,id:'it'},task('over',CLAUDE)]);assert.deepEqual(read(at),FREE);m.assignTask(at.tasks[0],'agent:claude');assert.deepEqual(at.tasks[0].tags,['agent:claude']);
});
