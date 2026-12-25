import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{nativeReplyLinks,nativeSemanticTargets,nativeVisibleMessageIDs}from'../.test-output/native-conversation-visibility.mjs';
import{nativeLinkIdentity}from'../.test-output/native-inline.mjs';
import{nativeHash}from'../.test-output/native-schema.mjs';
const reference=JSON.parse(await readFile(new URL('fixtures/native-semantic-foundation.json',import.meta.url),'utf8'));
for(const item of reference.links)test('actual native canonical reply Markdown: '+item.id,()=>assert.deepEqual(nativeReplyLinks(item.text),item.targets));
for(const item of reference.semantics)test('actual native semantic visibility: '+item.input.id,()=>{
 const input=item.input;
 assert.deepEqual(nativeSemanticTargets(input.nodeID,input.messages,input.legacyMessageIDs),item.targets);
 const archived=new Map(input.archived.map(a=>[input.nodeID+':'+a.messageID,nativeHash(a.text)]));
 assert.deepEqual([...nativeVisibleMessageIDs(input.nodeID,input.messages,input.legacyMessageIDs,archived,false)].sort(),item.visible);
 assert.deepEqual([...nativeVisibleMessageIDs(input.nodeID,input.messages,input.legacyMessageIDs,archived,true)].sort(),item.history);
});
test('native addresses require the entire canonical ASCII URI, including its final character',()=>{
 const node='00000000-0000-7000-8000-000000000001',message='00000000-0000-7000-8000-000000000101',task='taskandeye://node/'+node,uri=task+'/message/'+message;
 assert.deepEqual(nativeLinkIdentity(task),{nodeID:node});assert.deepEqual(nativeLinkIdentity(uri),{nodeID:node,messageID:message});
 for(const suffix of['\n','\r','\r\n','\t',' ','?x=1','#x','/'])assert.equal(nativeLinkIdentity(uri+suffix),null);
 assert.deepEqual(nativeReplyLinks('[Reply to comment](<'+task+'>)\n\n'),[]);
});
