// Shake to undo (src/shake-detector.ts) from synthetic motion samples: a real shake is four strong reversals within a
// second; a knock, weak jiggling, slow swaying or reversals split across axes are not; one shake is one undo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ShakeDetector} from '../.test-output/shake-detector.mjs';

const run=(d,samples)=>samples.map(s=>d.sample(s)).filter(Boolean).length;
const along=(axis,values,start=0,step=60)=>values.map((v,i)=>({x:0,y:0,z:0,[axis]:v,at:start+i*step}));

test('four strong reversals within a second are a shake, once',()=>{
 const d=new ShakeDetector();
 assert.equal(run(d,along('x',[20,-20,20,-20,20])),1);
 assert.equal(run(d,along('x',[20,-20,20,-20,20],400)),0,'the cool-down keeps one shake one undo');
 assert.equal(run(d,along('x',[20,-20,20,-20,20],4000)),1,'after it, the next shake counts');
});
test('a knock, weak jiggling, slow swaying and a change of axis are no shake',()=>{
 assert.equal(run(new ShakeDetector(),along('y',[25,-25,0,0,0])),0,'a knock and its rebound');
 assert.equal(run(new ShakeDetector(),along('x',[8,-8,8,-8,8,-8,8,-8])),0,'below the threshold');
 assert.equal(run(new ShakeDetector(),along('z',[20,-20,20,-20,20],0,400)),0,'reversals spread over more than a second');
 assert.equal(run(new ShakeDetector(),[...along('x',[20,-20,20]),...along('y',[20,-20,20],180)]),0,'two reversals on each of two axes');
});
