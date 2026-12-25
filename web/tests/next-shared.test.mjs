// One press of › works out what waits for whom, every deadline and every importance once, for choosing, warning and drawing
// (src/share-work.ts). Shared or not, the answers are the same: on invented workspaces of every shape, asked in the same order.
import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const {loadApp}=await import('./helpers/app-module.mjs'),{variedWorkspace}=await import('./helpers/large-workspace.mjs'),model=await import('../.test-output/model.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export * from './src/share-work.ts';export{orderedBy}from'./src/priority-orders.ts';");
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const NOW=Date.UTC(2026,11,24,20);
export function answers(m,core,{w,conversation,focus,unkept,available,quick},now){
 m.setFocusIds(focus?.ids??null,focus?.first);const ids=l=>l.map(c=>({...c,task:c.task.id,unblocks:c.unblocks?.(),...(c.rise?{rise:[c.rise.from.id,c.rise.figure()]}:{})})),none=[];
 const offered=m.nextCandidates(core,w,none,now,available,quick,unkept,'auto',conversation),waits=m.nextWaits(core,w,none,now,available,unkept,'auto',conversation);
 const escalated=w.tasks.slice(3,60).filter((_,i)=>i%9===0).map(t=>t.id),ready=m.nextReady(offered,escalated,waits,w,{now,unkept,selected:w.tasks[4]?.id}),urgent=m.urgentElsewhere(core,w,none,now,unkept,'auto',conversation);
 const holding=m.holdingUp(w,offered,waits,now);
 return{offered:ids(offered),waits:[...waits],ready:[ready.tasks.map(t=>t.id),[...ready.raised]],urgent:ids(urgent),words:urgent.length?m.elsewhereText(w,urgent,now):'',holding:holding&&[holding.task.id,holding.text],parents:m.finishedParents(w,now,core).map(t=>t.id),over:m.nextOverload(w,now,unkept,conversation),unknown:m.nextUnestimated(w,now,unkept,conversation).map(t=>t.id),
  orders:['priority','importance','urgency','blocked'].map(by=>m.orderedBy(w,by,t=>t.state==='open'||t.state==='blocked',now,unkept).ids),reasons:offered.slice(0,30).map(c=>m.nextReasonText(c,now)+'|'+m.priorityWhy(c)),unread:[...m.unreadAnswers(w,conversation,now)],again:ids(m.nextCandidates(core,w,none,now,available,quick,unkept,'auto',conversation))};
}
test('shared, › and the lists give the answers they give alone',()=>{
 const seen=new Set();
 for(let seed=1;seed<=60;seed++){
  const varied=variedWorkspace(model.workspace('empty'),seed,NOW),alone=answers(m,core,varied,NOW),shared=m.sharing(()=>answers(m,core,varied,NOW));
  assert.deepEqual(shared,alone,`seed ${seed}`);
  for(const c of alone.offered)seen.add(c.reason+(c.answered?'+answered':'')+(c.chain?'+chain':''));for(const[,why]of alone.waits)seen.add('waits '+why);if(alone.urgent.length)seen.add('urgent');if(alone.over)seen.add('over');
 }
 // The workspaces are worth asking: most of what Next can say comes up.
 for(const kind of['priority','overdue','quick','priority+answered','waits reply','waits held','waits blocked','waits steps','waits agent','waits deny','urgent','over'])assert.ok(seen.has(kind),`${kind}: ${[...seen]}`);
});
test('nothing is kept once the work is over, nor shared between two different questions',()=>{
 let made=0;const ask=k=>m.once(['x',k],()=>++made);
 assert.deepEqual([ask(1),ask(1)],[1,2]);m.sharing(()=>assert.deepEqual([ask(1),ask(1),ask(2)],[3,3,4]));assert.equal(ask(1),5);
 assert.throws(()=>m.sharing(()=>{throw Error('x');}));assert.equal(ask(1),6);
 const {w,conversation}=variedWorkspace(model.workspace('empty'),3,NOW);m.setFocusIds(null);
 m.sharing(()=>{const all=m.nextCandidates(core,w,[],NOW,0,0,new Set(),'auto',conversation),one=all[0];all.length=0;assert.equal(m.nextCandidates(core,w,[],NOW,0,0,new Set(),'auto',conversation)[0],one,'a list cut short by who asked is whole for the next');});
});
test('one run goes by one time',()=>{m.sharing(()=>{const at=m.sharedNow();for(const end=Date.now()+3;Date.now()<end;);assert.equal(m.sharedNow(),at);});});
