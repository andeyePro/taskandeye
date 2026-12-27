import test from 'node:test';
import assert from 'node:assert/strict';
import {LEAST_NAME,capFor,fitNames} from '../src/crumb-fit.ts';
test('the longest names give way first, all to one width, and short ones stay whole',()=>{
 assert.equal(capFor([40,60],200),Infinity);
 assert.equal(capFor([40,300],200),160);
 assert.equal(capFor([40,300,400],240),100);
});
test('levels in the middle go only when the least of each has no room, never the first or the last',()=>{
 const none=[0,0,0,0,0];
 assert.deepEqual(fitNames([200,200,200,200,200],none,500,40),{cap:100,hidden:0});
 const r=fitNames([200,200,200,200,200],none,190,40);assert.equal(r.hidden,2);assert.ok(r.cap>=LEAST_NAME);
 assert.equal(fitNames([200,200,200,200,200],none,60,40).hidden,3,'the first and the last stay');
 assert.equal(fitNames([200],[0],20,40).hidden,0);assert.equal(fitNames([],[],20,40).hidden,0);
});
