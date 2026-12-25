import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const bundled=await build({entryPoints:[fileURLToPath(new URL('../src/app/swipe-back.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'browser'});
const {swipeStarts,swipeGoes}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));

test('a touch is a swipe once it has moved 10 px, clearly sideways, within 0.8 s',()=>{
 assert.equal(swipeStarts(9,0,50),null,'not yet');
 assert.equal(swipeStarts(12,5,50),'swipe');assert.equal(swipeStarts(-12,-5,50),'swipe','either way');
 assert.equal(swipeStarts(12,9,50),'other','a slanted drag is a scroll');assert.equal(swipeStarts(2,14,50),'other');
 assert.equal(swipeStarts(12,0,801),'other','held first, it is selecting text');assert.equal(swipeStarts(0,0,801),'other');
});
test('let go past a third of the way, or flicked past 48 px, it goes; else it comes back',()=>{
 assert.equal(swipeGoes(130,0,390),true);assert.equal(swipeGoes(-130,0,390),true);assert.equal(swipeGoes(129,0,390),false);
 assert.equal(swipeGoes(48,.4,390),true);assert.equal(swipeGoes(-60,-.5,390),true);
 assert.equal(swipeGoes(47,1,390),false,'too short to mean it');assert.equal(swipeGoes(100,.3,390),false,'too slow');
 assert.equal(swipeGoes(100,-.8,390),false,'flicked back the way it came');
});
