import test from 'node:test';import assert from 'node:assert/strict';
import {beginNativeActivation,endNativeActivation,captureNativeActivation,guardNativeActivation} from '../.test-output/native-activation.mjs';
test('activation prevents queued canonical writes while permitting raw drafts and its scoped canonical response',()=>{
 const before={id:'invented',tasks:[{title:'before'}]},changed={...before,tasks:[{title:'after'}]},permit=beginNativeActivation(before.id,'view'),captured=captureNativeActivation(before.id,'view');
 try{
  assert.throws(()=>guardNativeActivation(before,changed,'view',captured),/preparing/);
  assert.doesNotThrow(()=>guardNativeActivation(before,{...before,drafts:[{text:'Raw e\u0301\r\n'}]},'view',captured));
  assert.doesNotThrow(()=>guardNativeActivation(before,changed,'view',captured,permit));
  assert.doesNotThrow(()=>guardNativeActivation(before,changed,'different-view',null));
  assert.doesNotThrow(()=>guardNativeActivation(before,changed,'view',captured,undefined,true));
 }finally{endNativeActivation(permit);}
 assert.throws(()=>guardNativeActivation(before,changed,'view',captured),/preparing/);
 assert.equal(captureNativeActivation(before.id,'view'),null);
});
