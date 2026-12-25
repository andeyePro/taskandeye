import{test}from'node:test';import assert from'node:assert/strict';
const{workspace,newTask,validate,declareFeatures,decimalPriorities,upgradeWorkspaceEdit,workspaceFeatures,isRecipient,WORKSPACE_FEATURES}=await import('../.test-output/model.mjs');
const{setMessageDraft,submitMessageDraft,setMessageRecipient,workedWithClaude}=await import('../.test-output/conversation.mjs');
const{recipientOf,connectionsCovering,recipientChoices,usualRecipient,connectionFor,connectionName}=await import('../.test-output/agent-exchange.mjs');

function room(){
 const w=workspace('empty'),t=newTask('Invented conversation');w.tasks=[t];
 setMessageDraft(w,t.id,'Invented question',null);const root=submitMessageDraft(w,t.id,1000).id;
 decimalPriorities(w);declareFeatures(w);
 return {w:validate(w),t,root};
}

test('a recipient names a persona, and may name one connection of it by its grant id',()=>{
 assert.deepEqual(recipientOf('agent:claude'),{persona:'claude'});
 assert.deepEqual(recipientOf('agent:codex#g-1_A'),{persona:'codex',gid:'g-1_A'});
 for(const bad of['owner','agent:','agent:nobody','agent:claude#','agent:claude#a#b','agent:claude# x','agent:#g','agent:nobody#g','claude#g',null,undefined,7,'agent:claude#'+'x'.repeat(101)])assert.equal(recipientOf(bad),null,String(bad));
 assert.equal(isRecipient('agent:claude#g1'),true);assert.equal(isRecipient('agent:claude#'),false);assert.equal(isRecipient('owner'),true);
});

test('a message to one connection requires message-recipient-agent-v1 as well as message-recipient-v1, and a plain agent does not',()=>{
 assert.ok(WORKSPACE_FEATURES.includes('message-recipient-agent-v1'));
 const {w,root}=room();
 const plain=structuredClone(w);plain.messages.find(m=>m.id===root).to='agent:claude';declareFeatures(plain);
 assert.deepEqual(workspaceFeatures(plain).filter(f=>f.startsWith('message-recipient')),['message-recipient-v1']);
 validate(plain);
 const one=structuredClone(w);one.messages.find(m=>m.id===root).to='agent:claude#g1';
 assert.deepEqual(workspaceFeatures(one).filter(f=>f.startsWith('message-recipient')),['message-recipient-v1','message-recipient-agent-v1']);
 assert.throws(()=>validate(one),/feature declaration is missing/,'undeclared');
 declareFeatures(one);validate(one);
 assert.ok(one.requiredFeatures.includes('message-recipient-agent-v1')&&one.requiredFeatures.includes('message-recipient-v1'));
 const onlyOld=structuredClone(one);onlyOld.requiredFeatures=onlyOld.requiredFeatures.filter(f=>f!=='message-recipient-agent-v1');
 assert.throws(()=>validate(onlyOld),/feature declaration is missing/,'the old feature alone is not enough');
 const bad=structuredClone(w);bad.messages.find(m=>m.id===root).to='agent:claude#';declareFeatures(bad);
 assert.throws(()=>validate(bad),/message or reply context/);
});

test('an older build, which knows only message-recipient-v1, refuses such a workspace whole and leaves its data unchanged',()=>{
 const {w,root}=room();w.messages.find(m=>m.id===root).to='agent:claude#g1';declareFeatures(w);
 const before=JSON.stringify(w),older=structuredClone(w);
 older.requiredFeatures=['message-recipient-agent-v1','x-future-feature'];
 assert.throws(()=>validate(older),/Unsupported workspace requirements/);
 assert.equal(JSON.stringify(w),before);
});

test('choosing a connection after the fact saves it and declares the feature; schema 1 refuses it',()=>{
 const {w,t,root}=room(),before=structuredClone(w);
 assert.equal(setMessageRecipient(w,t.id,root,'agent:claude#g1'),true);
 assert.equal(w.messages[0].to,'agent:claude#g1');
 const saved=upgradeWorkspaceEdit(before,w);assert.ok(saved.requiredFeatures.includes('message-recipient-agent-v1'));
 assert.equal(setMessageRecipient(saved,t.id,root,'agent:claude#g1'),false);
 const legacy=workspace('empty'),n=newTask('Invented old');legacy.tasks=[n];legacy.messages=[{id:'m',taskId:n.id,author:'local',model:null,createdAt:1,text:'Invented',replyTo:null,to:'agent:claude#g1'}];
 assert.throws(()=>validate(legacy),/Message recipients require workspace schema version 2/);
 assert.equal(workedWithClaude(saved),true,'a message to one Claude connection is a message to Claude');
});

const tasks=()=>{const w=workspace('empty');w.tasks=[{...newTask('Invented project'),id:'project'},{...newTask('Invented step'),id:'step',parent:'project'},{...newTask('Invented elsewhere'),id:'elsewhere'}];return w;};
const whole={gid:'gw',root:null,personas:['claude']},branch={gid:'gb',root:'project',personas:['claude']},codex={gid:'gx',root:null,personas:['codex']},skill={gid:'gs',root:null,personas:['claude']};

test('the connections covering a task, the narrowest scope first',()=>{
 const w=tasks();
 assert.deepEqual(connectionsCovering(w,[whole,branch,codex],'step').map(c=>c.gid),['gb','gw','gx']);
 assert.deepEqual(connectionsCovering(w,[whole,branch,codex],'project').map(c=>c.gid),['gb','gw','gx'],'the task its scope is under');
 assert.deepEqual(connectionsCovering(w,[whole,branch,codex],'elsewhere').map(c=>c.gid),['gw','gx']);
 assert.deepEqual(connectionsCovering(w,[],'step'),[]);
});

test('the To choices: Me, then each connection where a persona has several covering the task, else the persona as before',()=>{
 const w=tasks(),cs=[whole,branch,codex];
 assert.deepEqual(recipientChoices(w,cs,'step',['claude','codex']),['owner','agent:claude#gb','agent:claude#gw','agent:codex']);
 assert.deepEqual(recipientChoices(w,cs,'elsewhere',['claude','codex']),['owner','agent:claude','agent:codex'],'one Claude covers it: unchanged');
 assert.deepEqual(recipientChoices(w,[],'step',['claude']),['owner','agent:claude'],'a persona assigned with no connection listed');
 assert.deepEqual(recipientChoices(w,[whole,skill],'step',['claude']),['owner','agent:claude#gw','agent:claude#gs'],'two of one scope are told apart too');
 assert.deepEqual(recipientChoices(w,cs,'step',[]),['owner'],'Me is always there');
});

test('the usual recipient of a persona is the connection with the narrowest grant covering the task',()=>{
 const w=tasks(),cs=[whole,branch,codex];
 assert.equal(usualRecipient(w,cs,'step','claude'),'agent:claude#gb');
 assert.equal(usualRecipient(w,cs,'elsewhere','claude'),'agent:claude','only one covers it: as before');
 assert.equal(usualRecipient(w,cs,'step','codex'),'agent:codex');
 assert.equal(usualRecipient(w,[whole,skill],'step','claude'),'agent:claude#gw','the first listed of equals');
 assert.equal(usualRecipient(w,[],'step','claude'),'agent:claude');
});

test('a task outside a branch connection offers the persona once, named for the whole-workspace connection, and choosing it keeps it',()=>{
 const w=tasks(),cs=[whole,branch];
 const choices=recipientChoices(w,cs,'elsewhere',['claude']),usual=usualRecipient(w,cs,'elsewhere','claude');
 assert.deepEqual(choices,['owner','agent:claude']);assert.equal(usual,'agent:claude');
 assert.equal(connectionName(w,cs,'claude','elsewhere'),'Claude · Whole workspace');
 assert.equal(connectionName(w,cs,'claude','step'),'Claude · Invented project','under the branch the name says the branch');
 assert.deepEqual(recipientOf('agent:claude'),{persona:'claude'});assert.equal(connectionFor(w,cs,'claude','elsewhere').gid,'gw');
 assert.equal(new Set(choices).size,choices.length,'no two choices share a value');
 assert.equal(new Set(recipientChoices(w,cs,'step',['claude'])).size,3,'where both cover it, each has its own value');
});
