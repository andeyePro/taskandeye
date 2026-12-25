import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask,validate}from'../.test-output/model.mjs';import{prepareAssistanceScope,makeAssistanceReview,assistanceAllowed,acceptAssistance}from'../.test-output/assistance-schema.mjs';
const free=()=>{const w=workspace('empty');w.tasks=[newTask('Constructed account gate task')];w.tasks[0].action='Existing human action';return w;},review=w=>makeAssistanceReview(prepareAssistanceScope(w,w.tasks[0].id,['title']),'Constructed fixture next action',1000,1100),scope=JSON.stringify(['account','constructed-account','constructed-workspace']);
test('assistance is offered on unbound devices and fixture account scopes only',()=>{
 assert.equal(assistanceAllowed(undefined,null),null);
 assert.equal(assistanceAllowed(undefined,{fixture:true}),null);
 assert.equal(assistanceAllowed(scope,{fixture:true}),null);
 for(const[bound,account]of[[scope,{fixture:false}],[scope,null],[undefined,{fixture:false}]]){const refused=assistanceAllowed(bound,account);assert.equal(typeof refused,'string');assert.ok(refused.length>0);}
});
test('accepting on a non-fixture account scope is refused before any ledger row or compatibility requirement exists',()=>{
 const w=free(),before=structuredClone(w),r=review(w);
 for(const account of[{fixture:false},null]){assert.throws(()=>acceptAssistance({workspace:w,syncScope:scope},account,r,1200),{message:assistanceAllowed(scope,account)});}
 assert.throws(()=>acceptAssistance({workspace:w},{fixture:false},r,1200),{message:assistanceAllowed(undefined,{fixture:false})});
 assert.deepEqual(w,before);assert.equal(w.assistanceAcceptances,undefined);assert.equal(w.requiredFeatures,undefined);assert.equal(w.version,1);
 for(const[local,account]of[[{workspace:w},null],[{workspace:w,syncScope:scope},{fixture:true}]]){const after=acceptAssistance(local,account,r,1200);assert.equal(after.tasks[0].action,r.action);assert.equal(after.assistanceAcceptances.length,1);assert.deepEqual(after.requiredFeatures,['assistance-acceptance-v1']);validate(after);}
 assert.deepEqual(w,before);
});
