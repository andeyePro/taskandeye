import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const bundled=await build({entryPoints:[fileURLToPath(new URL('../src/app/task-history.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'browser'});
const {opens,arrival,entryOf,Places,PLACES,BROWSE_SETTLE}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const entry=(at,flags={})=>({id:'e'+at,at,...flags});

test('opening another task is a step; the same task again, or the first after none, is not',()=>{
 assert.equal(opens(entry(0),'a','b',false,10),true);
 assert.equal(opens(entry(0),'a','a',false,5000),false,'consecutive duplicates collapse');
 assert.equal(opens(entry(0),null,'a',false,5000),false,'the first task after an empty pane takes its place');
 assert.equal(opens(null,'a','b',false,5000),false,'no entry yet: the address is replaced');
});
test('browsing the outline is one step, not one per row, unless a row showed for a second',()=>{
 assert.equal(opens(entry(3),'a','b',true,50),true,'the first row browsed to from a task opened on purpose is a step');
 assert.equal(opens(entry(4,{browse:true}),'b','c',true,BROWSE_SETTLE-1),false,'the next, quickly, takes its place');
 assert.equal(opens(entry(4,{browse:true}),'b','c',true,BROWSE_SETTLE),true,'one shown a second stays in the history');
 assert.equal(opens(entry(4,{browse:true}),'b','c',false,10),true,'a deliberate open after browsing is a step');
});
test('a step back or forward: its direction, the phone list, and skipping a task no longer here',()=>{
 assert.deepEqual(arrival(entry(2),entry(1),false,2),{back:true,outline:false,skip:0});
 assert.deepEqual(arrival(entry(1),entry(2),false,2),{back:false,outline:false,skip:0});
 assert.deepEqual(arrival(entry(2,{outline:true}),entry(1),false,2),{back:true,outline:true,skip:0},'back from a task opened from the list shows the list');
 assert.deepEqual(arrival(entry(1),entry(2,{outline:true}),false,2),{back:false,outline:false,skip:0},'forward to it shows the task');
 assert.equal(arrival(entry(3),entry(2),true,3).skip,-1,'a missing task going back: on back');
 assert.equal(arrival(entry(1),entry(2),true,3).skip,1,'going forward with more ahead: on forward');
 assert.equal(arrival(entry(1),entry(0),true,3).skip,0,'nothing before the first entry: it stays');
 assert.equal(arrival(entry(2),entry(3),true,3).skip,0,'nothing after the furthest: it stays');
});
test('entries are told apart from other history state',()=>{
 assert.deepEqual(entryOf(entry(2)),entry(2));
 for(const state of [null,undefined,{next:true},{id:'x'},{at:1},'e1'])assert.equal(entryOf(state),null,JSON.stringify(state));
});
test('places are kept for the last entries only, and only for the task they were read in',()=>{
 const places=new Places(),place=n=>({top:n,end:false});
 places.set('e0','a',place(10));
 assert.deepEqual(places.get('e0','a'),place(10));
 assert.equal(places.get('e0','b'),undefined,'another task on that entry starts afresh');
 for(let i=1;i<=PLACES;i++)places.set('e'+i,'a',place(i));
 assert.equal(places.get('e0','a'),undefined,'the oldest goes');
 assert.deepEqual(places.get('e1','a'),place(1));
 places.set('e1','a',place(99));places.set('n','a',place(0));
 assert.deepEqual(places.get('e1','a'),place(99),'one kept again is newest');
 assert.equal(places.get('e2','a'),undefined);
});
