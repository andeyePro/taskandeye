import test from 'node:test';
import assert from 'node:assert/strict';
const{workspace,newTask,validate,declareFeatures}=await import('../.test-output/model.mjs');
const{setKindHidden}=await import('../.test-output/device-names.mjs');

const needsNewerBuild=e=>e instanceof Error&&e.message.startsWith('Unsupported workspace requirements');
function declaring(change){const w=workspace('empty');w.tasks.push(newTask('Invented task',null,w));change(w);declareFeatures(w);return validate(w);}
const cases={
 'device-list-v1':declaring(w=>{assert.ok(setKindHidden(w,'iphone',true,1000));}),
 'focus-time-v1':declaring(w=>{w.entries.push({id:'invented-focus-entry',taskId:w.tasks[0].id,start:1000,end:61000,source:'focus'});}),
};
for(const [feature,w] of Object.entries(cases))test(`${feature} is declared, and a build without it asks for the newer release`,()=>{
 assert.ok(w.requiredFeatures.includes(feature),'declared on first use');
 const older=structuredClone(w);older.requiredFeatures=older.requiredFeatures.map(f=>f===feature?'invented-unknown-v1':f).sort();
 assert.throws(()=>validate(older),needsNewerBuild);
});
