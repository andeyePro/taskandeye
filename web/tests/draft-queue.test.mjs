import{test}from'node:test';import assert from'node:assert/strict';import{DraftCoalescer,DraftDelay}from'../.test-output/draft-queue.mjs';
// Mirrors app.ts commit(): one serialized queue whose writes each take 10 ms, like an IndexedDB put.
function store(){const s={queue:Promise.resolve(),writes:[],commit(transform){const job=s.queue.then(async()=>{const value=transform();await new Promise(r=>setTimeout(r,10));s.writes.push(value);return value});s.queue=job.then(()=>{},()=>{});return job}};return s}
const keystrokes=async(n,type)=>{const pending=[];let text='';for(let i=0;i<n;i++){text+='x';pending.push(type(text));await new Promise(r=>setTimeout(r,0))}return{text,results:await Promise.allSettled(pending)}};
test('100 keystrokes during slow writes coalesce into a few writes that end with the last keystroke',async()=>{
 const before=store();const raw=await keystrokes(100,text=>before.commit(()=>text));assert.equal(before.writes.length,100);
 const after=store(),drafts=new DraftCoalescer(()=>after.queue);const{text,results}=await keystrokes(100,t=>drafts.save('k',t,latest=>after.commit(latest)));
 assert.ok(after.writes.length<=50,`${after.writes.length} writes`);assert.equal(after.writes.at(-1),text);assert.equal(raw.text,text);assert.ok(results.every(r=>r.status==='fulfilled'));
 console.log(`draft writes for 100 keystrokes: ${before.writes.length} before, ${after.writes.length} after`);
});
test('a draft never jumps ahead of a later queued commit and keys stay independent',async()=>{
 const s=store(),drafts=new DraftCoalescer(()=>s.queue),order=[];
 const a=drafts.save('a','a1',latest=>s.commit(()=>{order.push('a:'+latest());return 'a'}));const submit=s.commit(()=>{order.push('submit');return 'submit'});
 const b=drafts.save('a','a2',latest=>s.commit(()=>{order.push('a:'+latest());return 'a'}));const c=drafts.save('b','b1',latest=>s.commit(()=>{order.push('b:'+latest());return 'b'}));const d=drafts.save('b','b2',()=>assert.fail('coalesced save must not enqueue'));
 assert.notEqual(a,b);assert.equal(c,d);await Promise.all([a,submit,b,c]);assert.deepEqual(order,['a:a1','submit','a:a2','b:b2']);
});
test('a started or failed save is never reused',async()=>{
 const s=store(),drafts=new DraftCoalescer(()=>s.queue);let release;const gate=new Promise(r=>release=r),seen=[];
 const first=drafts.save('k','one',latest=>{const job=s.queue.then(async()=>{seen.push(latest());await gate});s.queue=job;return job});await new Promise(r=>setTimeout(r,0));
 const second=drafts.save('k','two',latest=>s.commit(()=>{seen.push(latest());return 'two'}));assert.notEqual(first,second);release();await second;assert.deepEqual(seen,['one','two']);
 const failed=drafts.save('k','bad',()=>{const job=Promise.reject(new Error('quota'));s.queue=job.catch(()=>{});return job});await assert.rejects(failed,/quota/);
 assert.equal(await drafts.save('k','good',latest=>s.commit(latest)),'good');
});
test('a burst of typing saves once after the pause, with its last text',async()=>{
 const delay=new DraftDelay(20),saved=[];for(const text of['h','he','hel','hell','hello']){delay.schedule('k',async()=>{saved.push(text);});await new Promise(r=>setTimeout(r,2));}
 assert.deepEqual(saved,[]);await new Promise(r=>setTimeout(r,40));assert.deepEqual(saved,['hello']);
});
test('flush saves every waiting draft at once and take hands one back unsaved',async()=>{
 const delay=new DraftDelay(1000),saved=[];delay.schedule('a',async()=>{saved.push('a');});delay.schedule('b',async()=>{saved.push('b');});
 const b=delay.take('b');await delay.flush();assert.deepEqual(saved,['a']);
 await new Promise(r=>setTimeout(r,0));assert.deepEqual(saved,['a'],'a sent draft is not saved later');
 assert.equal(delay.take('a'),undefined);await b();assert.deepEqual(saved,['a','b']);
});
test('a failed send puts its taken save back only when no newer text is waiting',async()=>{
 const delay=new DraftDelay(10),saved=[];delay.schedule('k',async()=>{saved.push('Pack the');});const taken=delay.take('k');
 delay.schedule('k',async()=>{saved.push('Pack the charger');});if(!delay.has('k'))delay.schedule('k',taken);
 await new Promise(r=>setTimeout(r,30));assert.deepEqual(saved,['Pack the charger']);
});
