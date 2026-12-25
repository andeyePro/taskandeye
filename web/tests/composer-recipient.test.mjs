import{test}from'node:test';import assert from'node:assert/strict';
const{savedRecipient}=await import('../.test-output/agent-exchange.mjs');

test('the composer saves the agent it shows, however many choices it offers and whether or not Claude has worked here',()=>{
 for(const shown of['agent:claude','agent:codex','agent:claude#g1'])for(const options of[1,2,5])for(const worked of[false,true])assert.equal(savedRecipient(shown,options,worked),shown,`${shown} ${options} ${worked}`);
});

test('a note to himself is saved only where the To is a choice, as before, so a workspace with no agent gains nothing',()=>{
 assert.equal(savedRecipient('owner',1,false),undefined);
 assert.equal(savedRecipient('owner',1,true),'owner');
 assert.equal(savedRecipient('owner',2,false),'owner');
});

test('with nothing shown nothing is saved',()=>{
 for(const options of[0,1,3])for(const worked of[false,true])assert.equal(savedRecipient(undefined,options,worked),undefined);
});
