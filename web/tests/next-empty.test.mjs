// What Next says when one thing keeps back most of what is left (src/next-empty.ts), by the task that carries the setting. Invented data.
import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/next-empty.ts';export * from './src/priority-navigation.ts';export{newTask,workspace,declareFeatures,validate}from'./src/model.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,NOW=new Date(2026,11,25,13).getTime(),OFFICE='00000000-0000-4000-8000-0000000000c1',HOME='00000000-0000-4000-8000-0000000000c2',mac=['computer','mac'];
const task=(id,extra={})=>({...m.newTask('Invented '+id),id,priority:'5',...extra});
const space=(tasks,messages=[])=>{const w=m.workspace('empty');w.tasks=tasks;w.messages=messages;w.places=[{id:OFFICE,name:'Invented office',at:1},{id:HOME,name:'Invented home',at:1}];w.priorityPolicy='decimal-v1';m.declareFeatures(w);return m.validate(w);};
const talk={replies:[],marks:[],seen:{base:-Infinity,tasks:new Map()}},under=(n,parent,extra={})=>Array.from({length:n},(_,i)=>task(parent+i,{parent,...extra}));
const why=(w,{ids=null,here=mac,place=null}={})=>m.nothingWhy(w,ids,m.nextWaits(core,w,[],NOW,0,new Set(),0,talk,here,place),here),next=(w,here=mac,place=null)=>m.nextCandidates(core,w,[],NOW,0,0,new Set(),0,talk,here,place,null).map(c=>c.task.id);
const area=extra=>space([task('area',{tags:['at:place:'+OFFICE],...extra}),...under(6,'area'),task('claude',{tags:['agent:claude'],originSource:'agent:claude'}),task('stuck',{state:'blocked'})]);
test('an area set to a place is named once, with the rest of the count short, and one press past it',()=>{
 const w=area(),y=why(w);assert.equal(y.text,'Invented area is set to Invented office, and this Mac isn’t there.');assert.equal(y.rest,'6 tasks wait for this, 2 for other reasons.');
 assert.deepEqual(m.placesToBe(w,y),[{id:OFFICE,words:'I’m there now'}]);assert.deepEqual(next(w),[]);assert.equal(next(w,mac,false).length,6,'shown anyway');assert.equal(next(w,mac,OFFICE).length,6,'and there');
 assert.equal(why(w,{ids:new Set(['area','area0','area1'])}).rest,'2 tasks wait for this.','in a focus, only what is in it');
 assert.equal(why(space([task('area',{tags:['at:place:'+OFFICE]}),...under(2,'area'),...Array.from({length:2},(_,i)=>task('b'+i,{state:'blocked'}))])),null,'no more than half: the count says it');
});
test('each with a setting of its own is counted, two places can each be said, and a device is the same with no place to be',()=>{
 const own=space(Array.from({length:3},(_,i)=>task('t'+i,{tags:['at:place:'+OFFICE,'at:place:'+HOME]})));assert.equal(why(own).text,'3 tasks are set to Invented office or Invented home, and this Mac isn’t there.');assert.deepEqual(m.placesToBe(own,why(own)).map(p=>p.words),['I’m at Invented office','I’m at Invented home']);
 const phone=space([task('app',{tags:['on:iphone']}),...under(3,'app')]),y=why(phone);assert.equal(y.text,'Invented app is set to an iPhone, and this is a Mac.');assert.deepEqual(m.placesToBe(phone,y),[]);assert.equal(next(phone,null).length,3);
 assert.equal(why(space([task('one',{tags:['on:iphone']})])).rest,'1 task waits for this.');
});
