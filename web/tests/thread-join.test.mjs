import test from 'node:test';
import assert from 'node:assert/strict';
import {joinThreads,laterJoins,setJoins,splitThread,threadOf,validJoins} from '../.test-output/thread-join.mjs';
import {newTask,validate,workspace,workspaceFeatures} from '../.test-output/model.mjs';
import {mergeWorkspaces} from '../.test-output/merge.mjs';
import {addCopies} from '../.test-output/add-copies.mjs';
const IDS=['a','b','c','d','e'];
function seed(){
 const w=workspace('empty');w.tasks.push({...newTask('Task A',null,w),id:'A'});
 w.messages=IDS.map((id,i)=>({id,taskId:'A',author:'local',model:null,createdAt:1000+i,text:'Invented '+id,replyTo:null}));
 return validate(w);
}
const copy=w=>structuredClone(w),joins=w=>w.tasks[0].joinedThreads;
const threads=w=>{const of=threadOf(joins(w)),by=new Map();for(const id of IDS)by.set(of(id),(by.get(of(id))??'')+id);return [...by.values()].sort();};
const merged=(base,l,r)=>{const out=['l','r'].map(side=>mergeWorkspaces(base,...side==='l'?[l,r]:[r,l],undefined,undefined,[],[]));for(const o of out)assert.ok(o.workspace,o.cannot);assert.deepEqual(threads(out[0].workspace),threads(out[1].workspace),'the same on either device');return out[0].workspace;};
test('joining and splitting keeps only the grouping: no message changes and no feature is declared',()=>{
 const w=seed(),before=JSON.stringify(w.messages),declared=JSON.stringify([w.version,w.requiredFeatures]);
 joinThreads(w,'A',['c','a','b'],10);assert.deepEqual(threads(w),['abc','d','e']);
 joinThreads(w,'A',['d','e'],11);joinThreads(w,'A',['e','b'],12);assert.deepEqual(threads(w),['abcde']);
 assert.deepEqual(joinThreads(w,'A',['a','d'],13),[],'one thread already');
 validate(w);const parted=splitThread(w,'A','b',14);assert.deepEqual(threads(w),IDS);
 setJoins(w,'A',parted,true,14);assert.deepEqual(threads(w),['abcde'],'Undo of a split joins them as they were');
 assert.equal(JSON.stringify(w.messages),before);assert.equal(JSON.stringify([w.version,w.requiredFeatures]),declared);assert.deepEqual(workspaceFeatures(w),[]);
});
test('what two devices joined apart from each other is one thread where it meets',()=>{
 const base=seed(),l=copy(base),r=copy(base);joinThreads(l,'A',['a','b'],10);joinThreads(r,'A',['b','c'],11);joinThreads(r,'A',['d','e'],12);
 assert.deepEqual(threads(merged(base,l,r)),['abc','de']);
});
test('of a join and a split of the same conversations the later stands, on either device',()=>{
 const base=seed();joinThreads(base,'A',['a','b'],5);
 const l=copy(base),r=copy(base);splitThread(l,'A','a',10);joinThreads(r,'A',['a','c'],20);
 assert.deepEqual(threads(merged(base,l,r)),['ac','b','d','e'],'the split parts a and b, the join on the other device stays');
 const again=copy(l);joinThreads(again,'A',['a','b'],30);assert.deepEqual(threads(merged(base,again,l)),['ab','c','d','e']);
 assert.deepEqual(laterJoins({'a\nb':{on:false,at:9}},{'a\nb':{on:true,at:9}}),laterJoins({'a\nb':{on:true,at:9}},{'a\nb':{on:false,at:9}}));
});
test('a split on a device whose clock is behind still stands after the join it answers',()=>{
 const w=seed();joinThreads(w,'A',['a','b'],1000);splitThread(w,'A','a',10);assert.deepEqual(threads(w),IDS);assert.ok(joins(w)['a\nb'].at>1000);
});
test('a join merges with a message written and a title changed on the other device',()=>{
 const base=seed(),l=copy(base),r=copy(base);joinThreads(l,'A',['a','b'],10);r.tasks[0].title='Task A, renamed';r.messages.push({...r.messages[0],id:'z',createdAt:2000});
 const w=merged(base,l,r);assert.deepEqual([w.tasks[0].title,w.messages.length,threads(w)[0]],['Task A, renamed',6,'ab']);
});
test('a field that is not a grouping is refused, and one made of copies is left behind',()=>{
 for(const bad of [[],{'a':{on:true,at:1}},{'b\na':{on:true,at:1}},{'a\nb':{on:1,at:1}},{'a\nb':{on:true,at:-1}},{'a\nb':{on:true,at:1,x:1}},{'a\nb\nc':{on:true,at:1}}])assert.equal(validJoins(bad),false,JSON.stringify(bad));
 const w=seed();joinThreads(w,'A',['a','b'],10);assert.equal(addCopies(workspace('empty'),w).tasks[0].joinedThreads,undefined);
 w.tasks[0].joinedThreads=[];assert.throws(()=>validate(w),/Invalid joined conversations/);
});
