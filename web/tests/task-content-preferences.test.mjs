import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const {outputFiles}=await build({entryPoints:[new URL('../src/task-content-preferences.ts',import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'node'});
const {TaskContentPreferences,bindTaskContentPreferences,taskContentState}=await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
const scope=(account=null,workspace='workspace')=>JSON.stringify([account,workspace]);
function store(){const values=new Map();return{values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}}
function panel(){const elements=new Map();for(const selector of ['#task-details','#additional-task-options','#more-details','.estimate-editor','.basic-date-editor','.metadata-editor','.manual-planning > details:not(.native-source-history)','.relation-editor','.manual-time']){const handlers=new Map(),summary={addEventListener:(type,fn)=>handlers.set(type,fn)};elements.set(selector,{open:false,querySelector:()=>summary,activate(extra={}){const event={isTrusted:true,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...extra};handlers.get('click')(event);return event}})}return{querySelector:s=>elements.get(s),elements}}
test('programmatic reveals and same-task transient state never become deliberate preferences',()=>{
 const storage=store(),p=new TaskContentPreferences(()=>storage),first=panel();p.choose(scope(),'options',false);bindTaskContentPreferences(first,scope(),p,()=>true);
 first.querySelector('#additional-task-options').open=true;
 const next=panel();bindTaskContentPreferences(next,scope(),p,()=>true,taskContentState(first));assert.equal(next.querySelector('#additional-task-options').open,true);
 assert.equal(new TaskContentPreferences(()=>storage).open(scope(),'options'),false);
 next.querySelector('#task-details').activate({isTrusted:false});assert.equal(next.querySelector('#task-details').open,false);
 next.querySelector('#task-details').activate({defaultPrevented:true});assert.equal(next.querySelector('#task-details').open,false);
});
test('workspace/account boundaries and obsolete bindings cannot change another scope',()=>{
 const storage=store(),p=new TaskContentPreferences(()=>storage);p.choose(scope(),'details',true);
 for(const s of [scope(null,'other'),scope('account-one'),scope('account-two')])assert.equal(p.open(s,'details'),false);
 const old=panel();let current=true;bindTaskContentPreferences(old,scope(),p,()=>current);current=false;old.querySelector('#task-details').activate();assert.equal(p.open(scope(),'details'),true);assert.equal(storage.values.size,1);
});
test('inaccessible storage and malformed values fall back to the section default (details closed, others open); failed writes retain this page’s exact latest choice',()=>{
 const unavailable=new TaskContentPreferences(()=>{throw Error('blocked')});assert.equal(unavailable.open(scope(),'details'),false);assert.equal(unavailable.open(scope(),'options'),true);unavailable.choose(scope(),'options',false);assert.equal(unavailable.open(scope(),'options'),false);unavailable.choose(scope(),'details',true);assert.equal(unavailable.open(scope(),'details'),true);
 const storage=store(),saved=new TaskContentPreferences(()=>storage);saved.choose(scope(),'details',false);saved.choose(scope(),'options',false);const failing=new TaskContentPreferences(()=>({...storage,setItem(){throw Error('quota')}}));assert.equal(failing.open(scope(),'details'),false);failing.choose(scope(),'details',true);assert.equal(failing.open(scope(),'details'),true);
 for(const value of ['false','null','{}','']){for(const key of storage.values.keys())storage.values.set(key,value);{const fresh=new TaskContentPreferences(()=>storage);assert.equal(fresh.open(scope(),'details'),false);assert.equal(fresh.open(scope(),'options'),true)}}
});

test('Private Task details groups start closed except Next step, and an explicit choice persists',()=>{
 const storage=store(),preferences=new TaskContentPreferences(()=>storage);
 assert.equal(preferences.open(scope(),'step'),true);
 for(const group of ['plan','status','timing','links','setup','history'])assert.equal(preferences.open(scope(),group),false);
 preferences.choose(scope(),'plan',true);assert.equal(new TaskContentPreferences(()=>storage).open(scope(),'plan'),true);
});
