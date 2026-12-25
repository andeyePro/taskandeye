// The record of what is typed and not yet proved to be kept (src/typed-log.ts). Invented tasks only.
import test from 'node:test';import assert from 'node:assert/strict';import{build}from'esbuild';import{readFile}from'node:fs/promises';
const built=await build({stdin:{contents:`export * from './src/typed-log';export{workspace,newTask,validate}from'./src/model';export{setMessageDraft,submitMessageDraft}from'./src/conversation';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))},bundle:true,write:false,format:'esm',platform:'node',logLevel:'error'});
const m=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const fresh=()=>{const w=m.workspace('empty'),t=m.newTask('Invented task');t.context='Notes there already';w.tasks=[t];return{w,t};},entry=(w,t,field,lines=[])=>({workspace:w.id,task:t.id,field,lines,at:1});
test('it holds the lines typed as they are now, and none the person took out again',()=>{
 const{w,t}=fresh();let e=entry(w,t,'notes'),was=t.context;
 for(const now of ['Notes there already\nm','Notes there already\nmi','Notes there already\nmilk','Notes there already\nmilk\neggs']){e=m.typing(e,was,now,2);was=now;}
 assert.deepEqual(e.lines,['milk','eggs']);
 e=m.typing(e,was,'Notes there already\neggs',3);assert.deepEqual(e.lines,['eggs']);
 e=m.typing(e,'Notes there already\neggs','Notes there already, and more\neggs',4);assert.deepEqual(e.lines,['eggs','Notes there already, and more']);
});
test('a line is proved by the stored workspace alone, and one that is missing goes back where it was typed',()=>{
 const{w,t}=fresh(),e=entry(w,t,'notes',['milk','Notes there already']);
 assert.deepEqual(m.unproved(w,e),['milk']);m.putBack(w,e,['milk']);assert.equal(t.context,'Notes there already\nmilk');assert.deepEqual(m.unproved(m.validate(w),e),[]);
 const title=entry(w,t,'title',['Invented name']);m.putBack(w,title,m.unproved(w,title));assert.equal(t.title,'Invented task');assert.match(t.context,/Title kept from another tab or device: Invented name$/);assert.deepEqual(m.unproved(w,title),[]);
 w.tasks=[];assert.equal(m.unproved(w,e),null,'a task deleted since takes its words with it');
});
test('a message counts as kept as a draft or once sent, and goes back as the draft beside what is there',()=>{
 const{w,t}=fresh(),e=entry(w,t,'message',['Invented words','and more']);
 m.setMessageDraft(w,t.id,'Another draft',null);m.putBack(w,e,m.unproved(w,e));assert.equal(w.drafts[0].text,'Another draft\nInvented words\nand more');
 m.submitMessageDraft(w,t.id,5,'owner');assert.equal(w.drafts?.length??0,0);assert.deepEqual(m.unproved(w,e),[]);
});
test('each page writes its own record; storage that is blocked, or a record that is damaged, stops nothing',()=>{
 const kept=new Map(),store={getItem:k=>kept.get(k)??null,setItem:(k,v)=>kept.set(k,v),removeItem:k=>kept.delete(k),key:i=>[...kept.keys()][i]??null,get length(){return kept.size;}},{w,t}=fresh();
 m.writeTyped('one',[entry(w,t,'notes',['a'])],store);m.writeTyped('two',[entry(w,t,'title',['b'])],store);kept.set('taskandeye-typed-v1:bad','{');
 assert.deepEqual([...m.readTyped(store)].map(([k,v])=>[k,v.length]),[['one',1],['two',1],['bad',0]]);m.writeTyped('one',[],store);assert.equal(m.readTyped(store).has('one'),false);
 const no=()=>{throw Error('blocked');};m.writeTyped('one',[entry(w,t,'notes',['a'])],{setItem:no});assert.equal(m.readTyped({get length(){return no();}}).size,0);
});
