process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const model=await import('../.test-output/model.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{foldState,writeFolds,validateFolds}=await import('../.test-output/folds.mjs');
const{OutlineView}=await import('../.test-output/outline-view.mjs');
const{deleteTasks}=await import('../.test-output/task-delete.mjs');
const h=await import('../.test-output/hosted.mjs');
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
const DESK=(()=>{const w=model.workspace('empty');w.tasks=[task('a'),task('b',{parent:'a'}),task('c'),task('d')];return model.validate(w);})();
const desk=()=>structuredClone(DESK);
const folded=(w,...rows)=>{const x=structuredClone(w);x.folds=rows.map(([taskId,open,at])=>({taskId,open,at}));model.declareFeatures(x);return model.validate(x);};
const merged=(base,local,remote)=>{const settled=[],r=mergeWorkspaces(base,local,remote,model.validate,undefined,[],settled);return{...r,settled};};
const ids=w=>(w.folds??[]).map(f=>`${f.taskId}:${f.open?'open':'shut'}@${f.at}`).sort();

test('folds need their feature declared, and the records have one shape',()=>{
 const w=desk();w.folds=[{taskId:'a',at:10,open:true}];w.requiredFeatures=['retained-task-metadata-v1'];
 assert.throws(()=>model.validate(w),/declaration|requirements/i);
 model.declareFeatures(w);assert.ok(w.requiredFeatures.includes('folds-v1'));assert.ok(model.validate(w).folds.length===1);
 for(const bad of [{taskId:'a',at:10},{taskId:'a',at:10,open:'yes'},{taskId:'',at:10,open:true},{taskId:'a',at:-1,open:true},{taskId:'a',at:10,open:true,extra:1}]){
  assert.throws(()=>validateFolds({folds:[bad]}),/Invalid fold/);
 }
 assert.throws(()=>validateFolds({folds:[{taskId:'a',at:1,open:true},{taskId:'a',at:2,open:false}]}),/Invalid fold/);
 assert.throws(()=>validateFolds({folds:{}}),/Invalid folds/);
});
test('a workspace with no folds is as before, and a fold is only declared when first made',()=>{
 const w=desk();assert.equal(w.folds,undefined);assert.ok(!(w.requiredFeatures??[]).includes('folds-v1'));
 const view=new OutlineView();view.toggle('a',true);
 assert.equal(writeFolds(w,view.snapshot(),1000),true);assert.ok(w.requiredFeatures.includes('folds-v1'));
 assert.deepEqual(ids(w),['a:open@1000']);
});
test('writing the same fold again writes nothing; a changed one is later than the last, a task gone is dropped, a close is a record',()=>{
 const w=desk(),view=new OutlineView();view.toggle('a',true);view.toggle('c',true);writeFolds(w,view.snapshot(),1000);
 assert.equal(writeFolds(w,view.snapshot(),2000),false,'nothing changed');
 view.toggle('a',false);assert.equal(writeFolds(w,view.snapshot(),500),true);
 assert.deepEqual(ids(w),['a:shut@1001','c:open@1000'],'later than its last, though the clock is behind');
 const gone={...w,tasks:w.tasks.filter(t=>t.id!=='c')};assert.equal(writeFolds(gone,view.snapshot(),3000),true);
 assert.deepEqual(ids(gone),['a:shut@1001']);
 assert.deepEqual(foldState(w),{open:['c'],shut:['a']});
});
test('the folds a device holds come back as the outline view they were made from',()=>{
 const w=desk(),view=new OutlineView();view.toggle('a',true);view.toggle('d',false);writeFolds(w,view.snapshot(),1000);
 const other=new OutlineView();other.restore(foldState(w),w.tasks);
 assert.deepEqual(other.snapshot(),view.snapshot());
});
test('two devices folding different tasks keep both, with no clash and nothing listed as merged',()=>{
 const base=folded(desk(),['a',true,10]),local=folded(desk(),['a',true,10],['c',true,20]),remote=folded(desk(),['a',true,10],['d',false,30]);
 const r=merged(base,local,remote);assert.ok(r.workspace,r.cannot);
 assert.deepEqual(ids(r.workspace),['a:open@10','c:open@20','d:shut@30']);assert.deepEqual(r.settled,[]);
});
test('both folding one task: the later change wins on both devices, with no clash and nothing listed as merged',()=>{
 const base=folded(desk(),['a',true,10]),local=folded(desk(),['a',false,30]),remote=folded(desk(),['a',true,20]);
 for(const [l,r] of [[local,remote],[remote,local]]){const m=merged(base,l,r);assert.ok(m.workspace,m.cannot);assert.deepEqual(ids(m.workspace),['a:shut@30']);assert.deepEqual(m.settled,[]);}
});
test('a device with no folds takes the other device\'s; a device whose first folds meet none merges them in',()=>{
 const base=desk(),local=folded(desk(),['a',true,10]),remote=desk();
 assert.deepEqual(ids(merged(base,local,remote).workspace),['a:open@10']);
 const both=merged(base,local,folded(desk(),['c',true,12]));assert.deepEqual(ids(both.workspace),['a:open@10','c:open@12']);assert.deepEqual(both.settled,[]);
});
test('folds are not a reason for a clash beside edits to the tasks themselves',()=>{
 const base=folded(desk(),['a',true,10]),local=folded(desk(),['a',false,20]),remote=structuredClone(base);remote.tasks[2].title='Invented renamed';
 const m=merged(base,local,remote);assert.ok(m.workspace,m.cannot);assert.equal(m.workspace.tasks[2].title,'Invented renamed');assert.deepEqual(ids(m.workspace),['a:shut@20']);
});
test('the fold of a task deleted on one device goes with it, in a delete and in a merge',()=>{
 const w=folded(desk(),['a',true,10],['c',true,20]);
 assert.deepEqual(ids(deleteTasks(w,'c')),['a:open@10']);
 const m=merged(w,folded(desk(),['a',true,10],['c',true,20],['d',true,40]),deleteTasks(w,'c'));
 assert.ok(m.workspace,m.cannot);assert.ok(!m.workspace.tasks.some(t=>t.id==='c'));assert.deepEqual(ids(m.workspace),['a:open@10','d:open@40']);
});
test('an agent\'s projection never carries the owner\'s folds',()=>{
 const w=model.workspace('empty');w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[task('project'),task('step',{parent:'project'})];
 const x={journal:h.emptyJournal(),workspace:folded(w,['project',true,10],['step',false,20]),version:1,now:()=>1,order:()=>0},c={account:'owner-account',workspace:'ws',id:'grant',root:'project',personas:['claude']};
 const text=JSON.stringify(h.agentSnapshot(x,c)),without=JSON.stringify(h.agentSnapshot({...x,workspace:w},c));
 assert.ok(text.includes('Invented step'),'the scope is read');assert.ok(!text.includes('folds'),'no fold is in it');assert.equal(text,without,'a fold changes nothing an agent reads');
});
