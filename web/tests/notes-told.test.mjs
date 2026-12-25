import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export*from'./src/notes-told.ts';export*from'./src/handovers.ts';export{assignTask}from'./src/agent-exchange.ts';export{stampEdits}from'./src/edit-times.ts';export{recordStep,applyStep}from'./src/undo-history.ts';export{agentSnapshot,emptyJournal}from'./src/hosted/agent-journal.ts';export*from'./src/model.ts';");
const NOW=new Date(2026,11,25,10).getTime(),MIN=60000,task=(id,extra={})=>({...m.newTask('Invented '+id),id,priority:'1',...extra}),by=(w,id)=>w.tasks.find(t=>t.id===id);
const space=tasks=>{const w=Object.assign(m.workspace('empty'),{tasks,messages:[],priorityPolicy:'decimal-v1'});m.declareFeatures(w);return m.validate(w);};
const save=(w,change,at=NOW)=>{const next=structuredClone(w);change(next);m.stampHandovers(w,next,at);m.stampEdits(w,next,at);m.declareFeatures(next);return m.validate(next);};
const tell=(w,id,at)=>save(w,w=>assert.equal(m.tellNotes(w,id,w.messages,at),true),at),open=w=>m.openHandovers(w.tasks,w.messages);
const answer=(taskId,at)=>({id:'p'+at,taskId,author:'agent:claude',model:'invented',createdAt:at,text:'Invented answer.',replyTo:null});

test('a change of the notes tells nobody; Tell gives the task again, and it reads as told until he writes in them again',()=>{
 let w=save(space([task('report',{tags:['agent:claude']})]),w=>{by(w,'report').context='Invented: new words';});assert.deepEqual([open(w),m.notesTold(by(w,'report'))],[[],false]);
 w=tell(w,'report',NOW+MIN);assert.deepEqual([open(w),m.notesTold(by(w,'report'))],[[{task:'report',tasks:['report'],agent:'claude',at:NOW+MIN,notes:true}],true]);
 w.messages=[answer('report',NOW+2*MIN)];m.declareFeatures(w);assert.deepEqual(open(w),[]);assert.equal(m.notesTold(by(w,'report')),true);
 w=save(w,w=>{by(w,'report').context='Invented: newer words';},NOW+3*MIN);assert.deepEqual([open(w).length,m.notesTold(by(w,'report'))],[0,false]);
 assert.equal(open(tell(w,'report',NOW+4*MIN)).length,1,'told again after its answer');assert.equal(m.tellNotes(space([task('mine')]),'mine',[],NOW),false,'one no agent has');
});
test('before the agent has answered the assignment, one event covers both, its steps too; Undo of the assignment then withdraws it',()=>{
 const was=space([task('report'),task('draft',{parent:'report'})]),given=save(was,w=>{for(const t of w.tasks)m.assignTask(t,'agent:claude');}),told=tell(save(given,w=>{by(w,'draft').context='Invented: more';},NOW+MIN),'draft',NOW+2*MIN);
 assert.deepEqual(open(told),[{task:'report',tasks:['report','draft'],agent:'claude',at:NOW+2*MIN,notes:true}]);
 const s=m.agentSnapshot({journal:m.emptyJournal(),workspace:told,version:1,now:()=>NOW,order:()=>0},{account:'a',workspace:'w',id:'g',root:null,personas:['claude'],others:undefined});assert.deepEqual(s.handovers,[{task:'report',agent:'claude',at:NOW+2*MIN,notes:true}]);
 // Answered on the report, and then told of the report's notes again: the step it was given with is not given anew. Nor where the report goes to another agent.
 told.messages=[answer('report',NOW+3*MIN)];m.declareFeatures(told);assert.deepEqual(open(told),[]);
 assert.deepEqual(open(tell(told,'report',NOW+4*MIN)).map(h=>[h.task,h.tasks]),[['report',['report']]]);
 assert.deepEqual(open(save(told,w=>m.assignTask(by(w,'report'),'agent:codex'),NOW+4*MIN)).map(h=>[h.task,h.agent]),[['report','codex']]);
 const undone=m.applyStep(told,m.recordStep(was,given,'assigned',null),'undo').workspace;assert.deepEqual([open(undone),undone.tasks.map(t=>t.handed)],[[],[undefined,undefined]]);
});
test('what is worth asking about: words, not spaces, ticks, order or a spelling put right',()=>{
 const from='Ring the invented printer on Friday about the ledger.\n- [ ] order paper\n- [ ] book a room';
 const same=[from+'\n\n',from.replace('[ ]','[x]'),from.replace('Ring','ring').replace('ledger.','ledger!'),from.replace('printer','prniter'),from.replace('invented','invnted'),from.replace(/\n(.*)\n(.*)$/,'\n$2\n$1'),from.replace('Ring the','Ring'),from+' please'];
 for(const to of same)assert.equal(m.significantChange(from,to),false,to);
 const real=[from.replace('Friday','Tuesday'),from+' at 3',from.replace('order paper','do not order paper'),from.replace(' about the ledger',''),from+'\nAnd bring the samples.','',from+' https://invented.example/a1'];
 for(const to of real)assert.equal(m.significantChange(from,to),true,to);
 assert.equal(m.significantChange('word '.repeat(4000),'other '.repeat(4000)),true,'long notes');
});
