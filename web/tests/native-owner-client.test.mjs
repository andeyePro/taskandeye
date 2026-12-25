import test from 'node:test';
import assert from 'node:assert/strict';
import{build}from'esbuild';
const {outputFiles}=await build({entryPoints:['src/native-owner.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'private-test-store',setup(b){b.onResolve({filter:/^\.\/storage$/},()=>({path:'store',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:`export async function readNativeOwnerRecord(){return structuredClone(globalThis.ownerStore??null)};export async function writeNativeOwnerRecord(scope,value,generation,binding){binding.check();if(globalThis.failOwnerStore)throw Error('IDB failure');if((globalThis.ownerStore?.generation??0)!==generation)throw Error('CAS conflict');globalThis.ownerStore={...structuredClone(value),generation:generation+1};return generation+1;}`}));}}]});
const client=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const account={accountId:'invented-owner',workspaceId:'invented-workspace'},scope=JSON.stringify(['account',account.accountId,account.workspaceId]),epoch='a'.repeat(64),current={workspaceId:account.workspaceId,view:'runtime-one',epoch,sourceSHA256:epoch,version:1,history:[epoch]};
const request=()=>({operationId:'00000000-0000-1000-8000-000000000001',baseVersion:1,sourceSHA256:epoch,method:'append-message',fields:{text:'é\r\nraw',mutationID:'00000000-0000-1000-8000-000000000003',node:'00000000-0000-1000-8000-000000000002',expectedHead:3,replyTo:null}});
test('production pending lifecycle freezes raw input, persists before POST, recovers across reload/newer source, never resends',async()=>{
 globalThis.ownerStore=null;let posts=[];globalThis.fetch=async(url,options)=>{const body=JSON.parse(options.body);posts.push(body);assert.equal(options.credentials,'same-origin');assert.equal(options.headers['X-Taskandeye-Scope'],scope);if(body.action==='execute'){assert.equal(globalThis.ownerStore.pending.state,'dispatched');throw Error('Lost actual reply simulation');}return new Response(JSON.stringify({scope,result:{stage:'published',operationId:body.operationId}}));};
 const input=request(),p=await client.prepareNativeOwner(account,current,input,{text:input.fields.text},()=>{});input.fields.text='changed';assert.equal(p.request.fields.text,'é\r\nraw');
 await assert.rejects(client.dispatchNativeOwner(p,account,current,()=>{}),/Lost/);assert.equal(posts.length,1);assert.equal(globalThis.ownerStore.pending.request.fields.text,'é\r\nraw');
 await assert.rejects(client.dispatchNativeOwner(p,account,current,()=>{}),/no longer/);assert.equal(posts.length,1);
 const reload={...current,view:'runtime-two',sourceSHA256:'b'.repeat(64),version:3,history:[epoch,'b'.repeat(64)]};await client.reconcileNativeOwner(globalThis.ownerStore.pending,account,reload,'recover',()=>{});assert.equal(posts[1].action,'recover');assert.equal(posts[1].operationId,p.request.operationId);
 await client.reconcileNativeOwner(globalThis.ownerStore.pending,account,reload,'refresh',()=>{});assert.equal('activate' in posts[2].request,false);
 await assert.rejects(client.reconcileNativeOwner(globalThis.ownerStore.pending,{...account,accountId:'other'},reload,'recover',()=>{}),/Account/);
 await assert.rejects(client.reconcileNativeOwner(globalThis.ownerStore.pending,account,{...reload,epoch:'c'.repeat(64)},'recover',()=>{}),/Account/);
 await client.reconcileNativeOwner(globalThis.ownerStore.pending,account,reload,'cancel',()=>{});assert.equal(posts.at(-1).action,'cancel');assert.deepEqual(posts.at(-1).request,globalThis.ownerStore.pending.request);
});
test('IDB failure and deferred view changes prevent network dispatch and preserve pending',async()=>{globalThis.ownerStore=null;globalThis.failOwnerStore=true;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('unexpected POST')};await assert.rejects(client.prepareNativeOwner(account,current,request(),{},()=>{}),/IDB failure/);assert.equal(calls,0);globalThis.failOwnerStore=false;const p=await client.prepareNativeOwner(account,current,request(),{},()=>{});await assert.rejects(client.dispatchNativeOwner(p,account,current,()=>{throw Error('view switched')}),/view switched/);assert.equal(calls,0);assert.equal(globalThis.ownerStore.pending.state,'prepared');});

test('invalid native text and oversized input reject before persistent dispatch while raw originals stay untouched',async()=>{
 globalThis.ownerStore=null;let posts=0;globalThis.fetch=async()=>{posts++;throw Error('unexpected POST');};
 for(const text of ['e\u0301','\ud800','x'.repeat(65536)]){const r=request();r.fields.text=text;const before=structuredClone(r);await assert.rejects(client.prepareNativeOwner(account,current,r,{raw:text},()=>{}),/review/);assert.deepEqual(r,before);assert.equal(globalThis.ownerStore,null);}
 const raw='e\u0301\r\n',p=await client.prepareNativeOwner(account,current,request(),{raw},()=>{});assert.equal(p.original.raw,raw);assert.equal(posts,0);
});

test('three-way draft merge preserves new local and account work, and refuses simultaneous edits without changing either',()=>{
 const base=[{id:'shared',text:'base'}],local=[{id:'shared',text:'local'},{id:'local-only',text:'new local'}],remote=[{id:'shared',text:'base'},{id:'remote-only',text:'new account'}],key=x=>x.id;
 assert.deepEqual(client.mergeNativeDrafts(base,local,remote,key),[{id:'shared',text:'local'},{id:'remote-only',text:'new account'},{id:'local-only',text:'new local'}]);
 const conflicting=[{id:'shared',text:'other account edit'}],before=structuredClone(local);assert.throws(()=>client.mergeNativeDrafts(base,local,conflicting,key),/another browser/);assert.deepEqual(local,before);
 assert.equal(client.mergeNativeDrafts(undefined,undefined,undefined,key),undefined);
});
