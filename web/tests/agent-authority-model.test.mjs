import{test}from'node:test';import assert from'node:assert/strict';
const{workspace,newTask,validate,declareFeatures,decimalPriorities,upgradeWorkspaceEdit,workspaceFeatures}=await import('../.test-output/model.mjs');
const{authorised,authorisedTake,grantLine,grantWords,holds,ownTask,personaGrants,AUTHORITY_KINDS}=await import('../.test-output/agent-authority.mjs');
const{differences}=await import('../.test-output/conflicts.mjs');
const{deleteTasks}=await import('../.test-output/task-delete.mjs');
const{addCopies}=await import('../.test-output/add-copies.mjs');

const NOW=1762400000000;
const grant=(extra={})=>({id:crypto.randomUUID(),persona:'claude',kinds:['close','return'],root:null,of:'own',until:null,at:NOW-1000,...extra});
function outline(){
 const w=workspace('empty'),project=newTask('Invented project'),own=newTask('Invented own',project.id),held=newTask('Invented held',project.id),mine=newTask('Invented mine',project.id),outside=newTask('Invented outside');
 own.originSource='agent:claude';own.tags=['agent:claude'];held.tags=['agent:claude'];
 w.tasks=[project,own,held,mine,outside];decimalPriorities(w);declareFeatures(w);
 return {w:validate(w),project,own,held,mine,outside};
}
const granted=(w,...grants)=>{const x=structuredClone(w);x.agentAuthority={grants};declareFeatures(x);return validate(x);};

test('the empty permissions declare agent-authority-v1 on first use, and schema 1 refuses them',()=>{
 const {w}=outline(),before=structuredClone(w);
 assert.equal(workspaceFeatures(w).includes('agent-authority-v1'),false);
 w.agentAuthority={grants:[]};
 assert.throws(()=>validate(w),/feature declaration is missing/);
 const saved=upgradeWorkspaceEdit(before,w);
 assert.ok(saved.requiredFeatures.includes('agent-authority-v1'));
 assert.deepEqual(saved.agentAuthority,{grants:[]});
 const legacy=workspace('empty');legacy.tasks=[newTask('Invented old')];legacy.agentAuthority={grants:[]};
 assert.throws(()=>validate(legacy),/Agent permissions require workspace schema version 2/);
});

test('a grant names a persona, a sorted set of reversible kinds, a task or the whole workspace, whose tasks and until when',()=>{
 const {w,project}=outline();
 granted(w,grant(),grant({kinds:[...AUTHORITY_KINDS],root:project.id,of:'any',until:NOW+60000,persona:'codex'}),grant({of:'held'}));
 const bad=[{kinds:[]},{kinds:['return','close']},{kinds:['close','close']},{kinds:['erase']},{kinds:['delete','close']},{kinds:['archive']},{kinds:'close'},{persona:'nobody'},{persona:'agent:claude'},
  {of:'mine'},{of:null},{until:-1},{until:'later'},{at:null},{root:'missing'},{id:'not-a-uuid'},{note:'x'}];
 for(const extra of bad)assert.throws(()=>granted(w,grant(extra)),/Invalid agent permissions/,JSON.stringify(extra));
 assert.ok(granted(w,grant({kinds:['close','delegate','delete']})).requiredFeatures.includes('agent-authority-v2'));
 const {id:_,...noId}=grant();assert.throws(()=>granted(w,noId),/Invalid agent permissions/,'every field is required');
 const twice=grant();assert.throws(()=>granted(w,twice,{...twice}),/Invalid agent permissions/,'an id is used once');
 for(const a of[[],{grants:{}},{grants:[],more:1},null]){const x=structuredClone(w);x.agentAuthority=a;declareFeatures(x);assert.throws(()=>validate(x),/Invalid agent permissions/,JSON.stringify(a));}
});

test('a grant allows one persona one kind, under its root and inside the connection scope, on the tasks it names, until it ends',()=>{
 const {w,project,own,held,mine,outside}=outline();
 const g=grant({root:project.id}),x=granted(w,g);
 assert.equal(authorised(x,'claude','close',own.id,null,NOW),g.id);
 assert.equal(authorised(x,'claude','close',own.id,project.id,NOW),g.id,'inside the connection scope');
 assert.equal(authorised(x,'claude','close',own.id,outside.id,NOW),null,'outside the connection scope');
 assert.equal(authorised(x,'claude','edit',own.id,null,NOW),null,'a kind the grant does not name');
 assert.equal(authorised(x,'codex','close',own.id,null,NOW),null,'another persona');
 assert.equal(authorised(x,'claude','close',held.id,null,NOW),null,'of own: a held task the owner added');
 assert.equal(authorised(granted(w,grant({root:project.id,of:'held'})),'claude','close',held.id,null,NOW)!==null,true);
 assert.equal(authorised(granted(w,grant({root:project.id,of:'held'})),'claude','close',mine.id,null,NOW),null,'of held: the owner’s own task');
 assert.equal(authorised(granted(w,grant({root:project.id,of:'any'})),'claude','close',mine.id,null,NOW)!==null,true);
 assert.equal(authorised(granted(w,grant({root:project.id,of:'any'})),'claude','close',project.id,null,NOW)!==null,true,'the root itself is covered');
 assert.equal(authorised(granted(w,grant({root:project.id,of:'any'})),'claude','close',outside.id,null,NOW),null,'outside the root');
 assert.equal(authorised(granted(w,grant({of:'any'})),'claude','close',outside.id,null,NOW)!==null,true,'a null root is the whole workspace');
 const ends=granted(w,grant({until:NOW}));
 assert.equal(authorised(ends,'claude','close',own.id,null,NOW-1)!==null,true);
 assert.equal(authorised(ends,'claude','close',own.id,null,NOW),null,'an ended grant');
 assert.equal(authorised(w,'claude','close',own.id,null,NOW),null,'no permissions at all');
 assert.equal(authorised(x,'claude','close','missing',null,NOW),null);
 assert.deepEqual([holds(held,'claude'),ownTask(held,'claude'),ownTask(own,'claude'),ownTask(own,'codex')],[true,false,true,false]);
});

test('deleting a grant’s root deletes the grant; copies from another workspace leave its grants behind',()=>{
 const {w,project,own,outside}=outline(),kept=grant(),scoped=grant({root:project.id}),inner=grant({root:own.id}),x=granted(w,kept,scoped,inner);
 assert.deepEqual(deleteTasks(x,own.id).agentAuthority.grants.map(g=>g.id),[kept.id,scoped.id]);
 assert.deepEqual(deleteTasks(x,project.id).agentAuthority.grants.map(g=>g.id),[kept.id],'a grant under a deleted subtree goes too');
 assert.deepEqual(deleteTasks(x,outside.id).agentAuthority.grants.length,3);
 const into=outline().w,copied=addCopies(into,x);
 assert.equal(copied.agentAuthority,undefined);
 assert.equal(copied.requiredFeatures.includes('agent-authority-v1'),false);
 const own2=granted(into,kept);assert.deepEqual(addCopies(own2,x).agentAuthority,{grants:[kept]},'the receiving workspace keeps its own');
});

test('two devices that changed the permissions show it as a conflict labelled Agent permissions',()=>{
 const {w}=outline(),a=granted(w,grant()),b=granted(w,grant({kinds:['close']}));
 const found=differences({device:{workspace:a},remote:{workspace:b}}).filter(d=>d.label==='Agent permissions');
 assert.equal(found.length,1);
});

test('a move needs its new parent inside the same grant; taking a task back needs one of its own tasks or any, and a task it added',()=>{
 const {w,project,held,mine,outside}=outline(),x=granted(w,grant({kinds:['move'],root:project.id,of:'any'}),grant({kinds:['move'],root:outside.id,of:'any'}));
 assert.notEqual(authorised(x,'claude','move',held.id,null,NOW,project.id),null);
 assert.equal(authorised(x,'claude','move',held.id,null,NOW,outside.id),null,'two grants do not add up to a move between them');
 assert.equal(authorised(x,'claude','move',held.id,project.id,NOW,outside.id),null,'nor out of the connection scope');
 const added=structuredClone(w);added.tasks.find(t=>t.id===mine.id).originSource='agent:claude';
 for(const [of,allowed] of[['own',true],['any',true],['held',false]])assert.equal(authorisedTake(granted(added,grant({kinds:['assign'],of})),'claude',mine.id,null,NOW)!==null,allowed,of);
 assert.equal(authorisedTake(granted(w,grant({kinds:['assign'],of:'any'})),'claude',mine.id,null,NOW),null,'a task the owner added');
 assert.equal(authorisedTake(granted(added,grant({kinds:['close'],of:'any'})),'claude',mine.id,null,NOW),null,'an assign grant only');
 assert.equal(authorisedTake(granted(added,grant({kinds:['assign'],of:'any'})),'codex',mine.id,null,NOW),null);
 assert.equal(authorisedTake(granted(added,grant({kinds:['assign'],of:'own',root:outside.id})),'claude',mine.id,null,NOW),null,'outside its root');
});

test('a grant in words, and the grants an agent reads',()=>{
 const {w,project}=outline();
 assert.equal(grantWords(grant(),'Invented project'),'May close and give back its own tasks anywhere, until removed');
 assert.deepEqual(grantLine(grant(),'Invented project'),{where:'Whole workspace',what:'May close and give back its own tasks'});
 assert.deepEqual(grantLine(grant({kinds:[...AUTHORITY_KINDS],root:project.id,of:'any'}),'Invented project'),{where:'Invented project',what:'May do anything to any task'});
 assert.match(grantLine(grant({kinds:['schedule'],of:'held',until:Date.UTC(2027,1,15)}),'x').what,/^May reschedule tasks it holds, until .*14.*2027$/);
 assert.equal(grantWords(grant({kinds:[...AUTHORITY_KINDS],root:project.id,of:'any'}),'Invented project'),'May close, give back, reassign, edit, move and reschedule any task under Invented project, until removed');
 assert.match(grantWords(grant({kinds:['schedule'],of:'held',until:Date.UTC(2027,1,15)}),'x'),/^May reschedule tasks it holds anywhere, until .*14.*2027$/);
 const x=granted(w,grant({kinds:['edit']}),grant({persona:'codex'}),grant({until:NOW}));
 assert.deepEqual(personaGrants(x,['claude'],NOW),[{kinds:['edit'],root:null,of:'own',until:null}]);
 assert.equal(personaGrants(x,['claude','codex'],NOW).length,2);
});

test('a move does not bring a task under the root of another grant that does more than move',()=>{
 const {w,project,held,outside}=outline(),x=granted(w,grant({kinds:['move'],root:null,of:'any'}),grant({kinds:['close'],root:outside.id,of:'any'}));
 assert.equal(authorised(x,'claude','move',held.id,null,NOW,outside.id),null,'Cleanup-style root: the close grant would now cover the task');
 assert.notEqual(authorised(x,'claude','move',held.id,null,NOW,project.id),null,'a move that stays out of other grants goes on');
 const moveOnly=granted(w,grant({kinds:['move'],root:null,of:'any'}),grant({kinds:['move'],root:outside.id,of:'any'}));
 assert.notEqual(authorised(moveOnly,'claude','move',held.id,null,NOW,outside.id),null,'a second grant that only moves lends nothing');
});
