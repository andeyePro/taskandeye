import{test}from'node:test';import assert from'node:assert/strict';
const{workspace,newTask,validate,workspaceFeatures}=await import('../.test-output/model.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{mergeStale}=await import('../.test-output/conflicts.mjs');
const{prepareSync}=await import('../.test-output/sync.mjs');
const{stampEdits}=await import('../.test-output/edit-times.mjs');
const{recordStep,applyStep}=await import('../.test-output/undo-history.mjs');
const YEARS=16*365.25*86400000,NOW=Date.UTC(2026,11,23,9),THEN=NOW-YEARS;
function fixture(){const w=workspace('empty');for(const t of['Invented kettle','Invented ledger'])w.tasks.push(newTask(t,null,w));return validate(w);}
const edit=(w,i,fields,at)=>{const next=structuredClone(w);Object.assign(next.tasks[i],fields);stampEdits(w,next,at);return next;};
const local=(base,mine)=>prepareSync({workspace:validate(mine),dirty:true,syncVersion:1,syncBound:true,generation:3,...base?{base:{version:1,workspace:structuredClone(base)}}:{}});
const merged=(base,mine,theirs)=>mergeStale(local(base,mine),{version:900,workspace:validate(theirs)},new Set(),[],[],NOW,new Set(),[]).workspace;
const either=(base,a,b,check)=>{for(const w of[merged(base,a,b),merged(base,b,a)])check(validate(w).tasks[0]);};

test('only what changed is given a time, and it needs no newer build to read',()=>{
 const base=fixture(),w=edit(base,0,{estimate:47},NOW);
 assert.deepEqual(w.tasks.map(t=>t.edited),[{estimate:NOW},undefined]);assert.deepEqual(workspaceFeatures(w),workspaceFeatures(base));
});
test('sixteen years apart, each edit stands or gives way by its own time, field by field, on either device',()=>{
 const base=fixture();let old=edit(base,0,{estimate:99,action:'Invented step from then'},THEN),recent=edit(base,0,{estimate:12,due:NOW},NOW-1000);
 old=edit(old,0,{due:THEN},THEN);
 either(base,old,recent,t=>assert.deepEqual([t.estimate,t.action,t.due],[12,'Invented step from then',NOW]));
 // Edited on the old device after the others: there its copy stands over the online one.
 old=edit(old,0,{estimate:5},NOW);either(base,old,recent,t=>assert.deepEqual([t.estimate,t.due],[5,NOW]));
});
test('the text typed later stands, and the earlier is kept once in the notes',()=>{
 const base=fixture(),old=edit(base,0,{title:'Invented kettle, 2010'},THEN),recent=edit(base,0,{title:'Invented kettle, 2026'},NOW);
 either(base,old,recent,t=>{assert.equal(t.title,'Invented kettle, 2026');assert.match(t.context,/Title kept from another tab or device: Invented kettle, 2010/);});
 base.tasks[0].action='Invented step';const cleared=edit(base,0,{action:''},NOW),typed=edit(base,0,{action:'Invented other step'},THEN);
 either(base,cleared,typed,t=>{assert.equal(t.action,'');assert.match(t.context,/Invented other step/);});
});
test('a change by a build that keeps no times has none, so the rule from before settles it',()=>{
 const base=edit(fixture(),0,{estimate:20},THEN),stamped=edit(base,0,{estimate:12},NOW),older=structuredClone(base);older.tasks[0].estimate=31;
 either(base,older,stamped,t=>assert.equal(t.estimate,31,'as two changes with no known times always settled'));
});
test('a completion keeps its state and its time together',()=>{
 const base=fixture();base.dependencyPolicy='native-events-v1';base.version=2;base.requiredFeatures=['native-dependencies-v1'];
 const done=edit(base,0,{state:'done',completedAt:new Date(THEN).toISOString()},THEN),blocked=edit(base,0,{state:'blocked'},NOW);
 const settled=[],m=mergeWorkspaces(base,done,blocked,validate,undefined,[],settled);
 assert.deepEqual([m.workspace.tasks[0].state,m.workspace.tasks[0].completedAt],['blocked',undefined]);
});
test('undo puts back values and leaves the times alone',()=>{
 const base=fixture(),after=edit(base,0,{estimate:47},NOW),step=recordStep(base,after,'Invented edit',base.tasks[0].id);
 assert.deepEqual(Object.keys(step.tasks[0].fields),['estimate']);
 const back=applyStep(after,step,'undo').workspace;assert.equal(back.tasks[0].estimate,15);
});
