// Where a popover stands in a browser without CSS anchors (src/app/anchored.ts): under its opener, over it where there is no room, in the window.
import {test} from 'node:test';import assert from 'node:assert/strict';
const {anchoredAt}=await import('../.test-output/app/anchored.mjs'),view={width:1000,height:800},size={width:200,height:160},box=(left,top)=>({left,top,right:left+30,bottom:top+30});
test('under its opener, or over it, and always in the window',()=>{
 assert.deepEqual(anchoredAt(box(300,100),size,view),{left:300,top:134});
 assert.deepEqual(anchoredAt(box(300,700),size,view),{left:300,top:536},'no room under it');
 assert.deepEqual(anchoredAt(box(950,100),size,view),{left:792,top:134},'at the right edge');
 assert.deepEqual(anchoredAt(box(300,100),size,view,true),{left:130,top:134},'ending where its opener ends');
 assert.deepEqual(anchoredAt(box(-40,-40),{width:200,height:900},view),{left:8,top:8},'taller than the window');
});
