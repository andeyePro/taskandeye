import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeBatchClient,parseNativeBatchState} from '../.test-output/app-native-batch.mjs';
function fixture(){
 const events=[],state={workspace:'invented-workspace',recoveryRequired:false};let fail=false;
 const binding={workspaceId:state.workspace,check(){},current:()=>({version:1,sourceSHA256:'a'.repeat(64)}),
  async retain(intent){events.push(['retain',intent]);},async execute(intent){events.push(['execute',intent]);if(fail)throw Error('Invented lost reply');return{operationId:intent.operationId,stage:'observed-unchanged',outcomeKind:'actual-returned',returnedDTO:state};},
  async apply(){events.push(['apply']);},async acknowledge(){events.push(['acknowledge']);}};
 return{events,binding,state,set fail(v){fail=v;}};
}
test('Native Batch client retains exact input before dispatch and applies before acknowledgement',async()=>{
 const f=fixture(),client=createNativeBatchClient(f.binding),body='Invented e\u0301\r\n🧭';
 assert.deepEqual(await client.perform('batch-update',{body,selection:{location:3,length:0}}),f.state);
 assert.deepEqual(f.events.map(e=>e[0]),['retain','execute','apply','acknowledge']);
 assert.equal(f.events[0][1].fields.body,body);assert.deepEqual(f.events[0][1],f.events[1][1]);
});
test('Native Batch client keeps lost-reply intent without applying or acknowledging',async()=>{
 const f=fixture();f.fail=true;await assert.rejects(createNativeBatchClient(f.binding).perform('batch-send'),/lost reply/);
 assert.deepEqual(f.events.map(e=>e[0]),['retain','execute']);
});
test('reviewed observation is never presented as an actual returned Native DTO',async()=>{
 const f=fixture();f.binding.execute=async intent=>({operationId:intent.operationId,stage:'observed-unchanged',outcomeKind:'user-reviewed-observation',returnedDTO:f.state});
 await assert.rejects(createNativeBatchClient(f.binding).perform('batch-state'),/recovery/);assert.deepEqual(f.events.map(e=>e[0]),['retain']);
});
test('Native Batch DTO rejects wrong workspace and invalid counters',()=>{
 assert.throws(()=>parseNativeBatchState({workspace:'other',recoveryRequired:false},'invented'));
 assert.throws(()=>parseNativeBatchState({workspace:'invented',recoveryRequired:false,delivered:-1},'invented'));
});
