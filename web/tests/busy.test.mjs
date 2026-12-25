// How busy the page has been in the last hour (src/busy.ts): what is over an hour old drops out, and a reload keeps the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
const kept=new Map();globalThis.localStorage={getItem:k=>kept.get(k)??null,setItem:(k,v)=>void kept.set(k,String(v))};
const load=async n=>import(`../.test-output/busy.mjs?${n}`);

test('it adds up the last hour, and forgets what is older',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.UTC(2027,1,10,9)});
 const b=await load(1);
 b.count('save');b.spent(5000);
 t.mock.timers.tick(50*60_000);
 b.count('save');b.count('draw');b.count('draw');b.count('sync');b.posts(3);b.count('copy');b.sent(2_500_000);b.spent(1000);
 assert.equal(b.busyText(),'Last hour: 6 seconds of work, 3 agent posts, 1 sync, 2 saves, 2 redraws, 1 copy sent for agents, 2.5 MB sent');
 b.keepBusy();
 const again=await load(2);
 assert.equal(again.busyText(),b.busyText(),'the same after a reload');
 t.mock.timers.tick(20*60_000);
 assert.equal(again.busyText(),'Last hour: 1 second of work, 3 agent posts, 1 sync, 1 save, 2 redraws, 1 copy sent for agents, 2.5 MB sent');
 t.mock.timers.tick(60*60_000);
 assert.equal(again.busyText(),'Last hour: 0 seconds of work','what there was none of is not said');
});
