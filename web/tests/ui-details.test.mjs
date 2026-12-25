import test from 'node:test';
import assert from 'node:assert/strict';
import {revealDetails} from '../.test-output/ui.mjs';

test('MOCK DOM: source navigation reveals all nested disclosures without editing the target',()=>{
 const prior=globalThis.HTMLDetailsElement;
 class Details{constructor(parentElement){this.parentElement=parentElement;this.open=false;}}
 globalThis.HTMLDetailsElement=Details;
 try{
  const outer=new Details(null),container={parentElement:outer},inner=new Details(container),target={parentElement:inner,value:'e\u0301\r\n😀',selectionStart:4,selectionEnd:6};
  revealDetails(target);assert.equal(outer.open,true);assert.equal(inner.open,true);assert.equal(target.value,'e\u0301\r\n😀');assert.deepEqual([target.selectionStart,target.selectionEnd],[4,6]);
  revealDetails(inner);assert.equal(outer.open,true);assert.equal(inner.open,true);
 }finally{globalThis.HTMLDetailsElement=prior;}
});
