// What a touch on the phone's list is (src/app/pull-search.ts): the pull that opens Search, or the browser's.
import {test} from 'node:test';import assert from 'node:assert/strict';
const {pullStarts,pulled,LOCK,MARK}=await import('../.test-output/app/pull-search.mjs');
test('only a pull down from the top of the list is taken',()=>{
 assert.equal(pullStarts(0,LOCK,0,50),'pull');assert.equal(pullStarts(4,20,0,50),'pull');assert.equal(pullStarts(0,3,0,20),null,'hardly moved');
 for(const [dx,dy,top,held,what] of [[0,-3,0,50,'up scrolls the list'],[0,20,1,50,'not at its top'],[20,10,0,50,'sideways'],[12,14,0,50,'askew'],[0,20,0,700,'held first, to select']])assert.equal(pullStarts(dx,dy,top,held),'other',what);
});
test('the list follows, giving way less the further it is pulled, and never past 96 px',()=>{
 assert.equal(pulled(0),0);assert.equal(pulled(-30),0);let last=0;for(let d=5;d<400;d+=5){const now=pulled(d);assert.ok(now>=last&&now<=96);last=now;}
 assert.ok(pulled(MARK)>=44,`room for the words at the mark: ${pulled(MARK)}`);
});
