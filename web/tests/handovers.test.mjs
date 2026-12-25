import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export*from'./src/handovers.ts';export{blockedTasks}from'./src/blocked.ts';export{assignTask}from'./src/agent-exchange.ts';export{bulkAssign}from'./src/bulk-edit.ts';export{stampEdits}from'./src/edit-times.ts';export{recordStep,applyStep}from'./src/undo-history.ts';export{mergeTasks}from'./src/task-merge.ts';export{mergeWorkspaces}from'./src/merge.ts';export{agentSnapshot,emptyJournal}from'./src/hosted/agent-journal.ts';export*from'./src/model.ts';export{defaultStrategy,updateStrategy}from'./src/strategy.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,NOW=new Date(2026,11,25,10).getTime(),MIN=60000;m.updateStrategy({...m.defaultStrategy(),deadlineMargin:0});
const task=(id,extra={})=>({...m.newTask('Invented '+id),id,priority:'1',...extra}),CLAUDE={tags:['agent:claude']};
const space=(tasks,messages=[])=>{const w=Object.assign(m.workspace('empty'),{tasks,messages,priorityPolicy:'decimal-v1'});m.declareFeatures(w);return m.validate(w);};
// An edit as a save makes it (app/state.ts commit).
const save=(w,change,at=NOW)=>{let next=structuredClone(w);next=change(next)?.workspace??next;m.stampHandovers(w,next,at);m.stampEdits(w,next,at);m.declareFeatures(next);return m.validate(next);};
const by=(w,id)=>w.tasks.find(t=>t.id===id),give=(...ids)=>w=>{for(const id of ids)m.assignTask(by(w,id),'agent:claude');};
const post=(taskId,at,text='Invented answer.',author='agent:claude')=>({id:'p'+at,taskId,author,model:'invented',createdAt:at,text,replyTo:null});
const open=w=>m.openHandovers(w.tasks,w.messages??[]).map(({task,tasks,agent,at})=>[task,tasks.join(),agent,at-NOW]);
const tree=()=>space([task('report',{context:'Invented notes'}),task('draft',{parent:'report'}),task('check',{parent:'draft'}),task('errand')]);

test('given with its steps, one handover, whichever way it was assigned; given twice over, nothing new',()=>{
 const w=save(tree(),give('report','draft','check'));assert.deepEqual(open(w),[['report','report,draft,check','claude',0]]);
 assert.deepEqual(open(save(w,give('report'),NOW+MIN)),open(w),'the same again');
 assert.deepEqual(open(save(tree(),w=>m.bulkAssign(w,['draft','errand'],'agent:claude'))),[['draft','draft','claude',0],['errand','errand','claude',0]],'the bulk edit');
 assert.deepEqual(open(save(w,w=>m.assignTask(by(w,'draft'),'agent:codex'),NOW+MIN)),[['report','report','claude',0],['check','check','claude',0],['draft','draft','codex',MIN]],'a step to another agent');
});
test('a task assigned before this build, one added under it, a copy and an agent’s own taking wake nobody',()=>{
 const w=space([task('old',CLAUDE),task('other')]);assert.deepEqual(open(save(w,w=>{by(w,'old').title='Invented, renamed';by(w,'old').context='Invented';})),[]);
 assert.deepEqual(open(save(w,w=>w.tasks.push(task('new',{...CLAUDE,parent:'old'})))),[]);
 const taken=structuredClone(w);m.assignTask(by(taken,'other'),'agent:claude');assert.deepEqual(open(taken),[],'applied by an agent: no save of his');
 const merged=save(w,w=>m.mergeTasks(w,'old','other',NOW));assert.deepEqual([by(merged,'other').tags,open(merged)],[['agent:claude'],[]],'merged into one of his');
 assert.deepEqual(open(save(save(w,give('other')),w=>(w.tasks.push(task('third')),m.mergeTasks(w,'other','third',NOW+MIN)),NOW+MIN)),[['third','third','claude',0]],'what it was given with goes along');
});
test('taken back, closed or answered, it is over; words that only say it is on it answer nothing',()=>{
 const w=save(tree(),give('report','draft','check'));
 const back=save(w,w=>{for(const t of w.tasks)m.assignTask(t,null);},NOW+MIN);assert.deepEqual(open(back),[]);assert.equal(back.tasks.some(t=>t.handed),false);
 assert.deepEqual(open(save(back,give('report'),NOW+2*MIN)),[['report','report','claude',2*MIN]],'given again: a handover again');
 assert.deepEqual(open(save(w,w=>{by(w,'report').state='done';},NOW+MIN)).map(h=>h[0]),['draft']);
 const noted=save(w,w=>{by(w,'draft').context='Invented: more';},NOW+3*MIN);assert.deepEqual(open(noted),open(w),'his own later edits are told only when he says so');
 assert.equal(open({...noted,messages:[post('report',NOW+MIN,'On it.')]}).length,1);
 assert.equal(open({...noted,messages:[post('report',NOW-MIN)]}).length,1,'from before');assert.equal(open({...noted,messages:[post('report',NOW+MIN,'Invented answer.','agent:codex')]}).length,1,'another agent’s');
 for(const id of['report','check'])assert.deepEqual(open({...noted,messages:[post(id,NOW+4*MIN)]}),[],'answered on '+id);
});
test('Undo of the assignment withdraws it, Redo gives it again, and Undo of taking it back brings back nothing old',()=>{
 const w=tree(),given=save(w,give('report','draft')),step=m.recordStep(w,given,'assigned',null),undone=m.applyStep(given,step,'undo').workspace;
 assert.deepEqual(open(undone),[]);assert.deepEqual([by(undone,'report').tags,by(undone,'report').handed],[undefined,undefined]);
 assert.deepEqual(open(m.applyStep(undone,step,'redo').workspace),open(given));
 const old=space([task('old',CLAUDE)]),back=save(old,w=>m.assignTask(w.tasks[0],null)),again=m.applyStep(back,m.recordStep(old,back,'took back',null),'undo').workspace;
 assert.deepEqual([again.tasks[0].tags,open(again)],[['agent:claude'],[]]);
});
test('two devices agree: given on one and noted on the other, both stand; taken back later on the other, it is over',()=>{
 const base=tree(),a=save(base,give('report')),b=save(base,w=>{by(w,'report').context='Invented: from the phone';},NOW+MIN),both=m.mergeWorkspaces(base,a,b).workspace;
 assert.deepEqual(open(both),[['report','report','claude',0]]);assert.equal(by(both,'report').context,'Invented: from the phone');
 const back=save(both,w=>m.assignTask(by(w,'report'),null),NOW+2*MIN);assert.deepEqual(open(m.mergeWorkspaces(both,back,save(both,w=>{by(w,'errand').title='Invented, renamed';},NOW+3*MIN)).workspace),[]);
});

const grant=(id,root=null)=>({account:'acct',workspace:'ws',id,root,personas:['claude'],others:undefined});
const read=(w,c)=>m.agentSnapshot({journal:m.emptyJournal(),workspace:w,version:1,now:()=>NOW,order:()=>0},c);
test('the agent’s copy lists what it was given, outside the fingerprint, only in its scope and only on the connection nearest the task',()=>{
 const w=save(tree(),give('report','draft','check')),bare=structuredClone(w);for(const t of bare.tasks)delete t.handed;
 const s=read(w,grant('g'));assert.deepEqual(s.handovers,[{task:'report',agent:'claude',at:NOW}]);
 assert.equal(s.fingerprint,read(bare,grant('g')).fingerprint);assert.equal(JSON.stringify(s.tasks).includes('handed'),false);assert.equal(read(bare,grant('g')).handovers,undefined);
 assert.deepEqual(read(w,grant('d','draft')).handovers,[{task:'draft',agent:'claude',at:NOW}],'what it may see of it');assert.equal(read(w,grant('e','errand')).handovers,undefined);
 assert.equal(read(w,{...grant('x'),personas:['codex']}).handovers,undefined);
 const whole=grant('g'),near=grant('n','report');assert.equal(read(w,{...whole,others:[near]}).handovers,undefined);assert.equal(read(w,{...near,others:[whole]}).handovers.length,1);
});
test('given and not answered, it waits for the agent and › leaves it out, its steps too; answered, or only carrying the name, it is his',()=>{
 const talk={replies:[],marks:[],seen:{base:-Infinity,tasks:new Map()}};
 const waits=(w,id)=>{const c=talk,all=m.nextWaits(core,w,[],NOW,0,new Set(),0,c,null,null),d=m.delegatedTasks(w,c,NOW),why=m.blockedTasks(w,all,{holds:d.holds,free:d.free,here:null,place:null},NOW).get(id);return[all.get(id),why?.[0].kind,m.messageHold(w,c,by(w,id),NOW)?.agent];};
 const w=save(tree(),give('report','draft','check'));
 for(const id of['draft','check'])assert.deepEqual(waits(w,id).slice(1),['message','Claude'],id);assert.equal(waits(w,'check')[0],'reply');
 const early={...w,messages:[post('report',NOW-1,'Invented')]};m.declareFeatures(early);const answered=m.validate(early);assert.equal(waits(answered,'check')[0],'reply');
 const late=save(tree(),give('report','draft','check'),NOW-5*MIN);late.messages=[post('report',NOW-MIN)];m.declareFeatures(late);assert.deepEqual(waits(late,'check'),[undefined,undefined,undefined]);
 assert.deepEqual(waits(space([task('check',CLAUDE)]),'check'),[undefined,undefined,undefined],'the name alone');
});
