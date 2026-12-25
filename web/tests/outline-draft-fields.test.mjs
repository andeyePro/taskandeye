import{test}from'node:test';
import assert from'node:assert/strict';
import{build}from'esbuild';
import{readFile}from'node:fs/promises';
const define={TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))};
const compiled=await build({entryPoints:[new URL('../src/app/outline-keyboard.ts',import.meta.url).pathname],define,bundle:true,write:false,format:'esm',platform:'node',target:'node22'});
const{keyboardDestination,outlineGraph,applyOutlineBirth,draftDestination,outlineKeyboardKey}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const model=await build({entryPoints:[new URL('../src/model.ts',import.meta.url).pathname],define,bundle:true,write:false,format:'esm',platform:'node'});
const{workspace,newTask}=await import('data:text/javascript;base64,'+Buffer.from(model.outputFiles[0].text).toString('base64'));
const tree=()=>{const w=workspace('Invented');w.tasks=[['a',null],['aa','a'],['aaa','aa'],['b',null],['bb','b'],['c',null]].map(([id,parent])=>({...newTask(id,parent),id}));return w;};

const fields=()=>({action:'  exact action  ',priority:1,estimate:37,assignedActorId:null,kind:'folder',completable:false,countsInRollups:false,dueInput:'2030-05-06T12:30',dateInputs:{hardDeadline:'2030-05-07T12:30:00.000Z',softTarget:'2030-05-05T12:30:00.000Z',nextReviewAt:'2030-05-04T12:30:00.000Z',scheduledStart:'2030-05-03T12:30:00.000Z'},dayAllocation:['mon','fri'],dependencies:['b']});
const setup=()=>{const w=tree(),d={requestId:'invented-fields',taskId:'new',title:'  日本語 e\u0301  ',context:'\r\n exact e\u0301  \n',parent:null,revision:1},b={taskId:d.taskId,graph:outlineGraph(w),to:{kind:'after',sibling:'a'},fields:fields()};return{w,d,b}};
test('invalid fields and missing or self dependencies reject without publishing any partial task',()=>{
 for(const patch of [{kind:'true'},{estimate:0},{priority:9},{assignedActorId:'absent'},{dependencies:['absent']},{dependencies:['new']},{dayAllocation:['mon','mon']},{dateInputs:{hardDeadline:'2030-01-01'}},{dueInput:'invalid'}]){
  const{w,d,b}=setup(),before=structuredClone(w);assert.throws(()=>applyOutlineBirth(w,d,{...b,fields:{...b.fields,...patch}}));assert.deepEqual(w,before);
 }
});
test('a removed parent rejects retained fields; an unrelated reorder saves them; failed publication can retry exact retained payload',()=>{
 const{w,d,b}=setup(),retained=JSON.parse(JSON.stringify(b)),child={...d,parent:'a'},under={...retained,to:{kind:'parent',parent:'a'}},gone=structuredClone(w);gone.tasks=gone.tasks.filter(t=>!['a','aa','aaa'].includes(t.id));const before=structuredClone(gone);
 assert.throws(()=>applyOutlineBirth(gone,child,under),/no longer in the outline/);assert.deepEqual(gone,before);
 w.tasks.reverse();const reordered=applyOutlineBirth(w,d,retained);assert.equal(reordered.tasks.find(t=>t.id==='new').action,'  exact action  ');w.tasks.reverse();
 const first=applyOutlineBirth(w,d,b),retry=applyOutlineBirth(w,structuredClone(d),retained);assert.deepEqual(first.tasks,retry.tasks);assert.equal(w.tasks.some(t=>t.id==='new'),false);
});

test('metadata and exact duration use ordinary validators without leaking draft controls into the task',()=>{
 const{w,d,b}=setup();b.fields.metadataInputs={tags:'mañana\n日本語',promisedTo:'Invented project partner'};b.fields.durationMode='duration';b.fields.durationInput='PT1H30M';
 const saved=applyOutlineBirth(w,d,b),task=saved.tasks.find(t=>t.id===d.taskId);assert.deepEqual(task.tags,['mañana','日本語']);assert.equal(task.promisedTo,'Invented project partner');assert.equal(task.estimateDuration,'PT1H30M');assert.equal(task.estimate,90);assert.equal(task.durationMode,undefined);assert.equal(task.metadataInputs,undefined);
 b.fields.durationMode='minutes';const minutes=applyOutlineBirth(w,d,b).tasks.find(t=>t.id===d.taskId);assert.equal(minutes.estimate,37);assert.equal(minutes.estimateDuration,undefined);
 for(const patch of[{metadataInputs:{tags:'e\u0301',promisedTo:''}},{durationMode:'duration',durationInput:'invalid'}]){const before=structuredClone(w);assert.throws(()=>applyOutlineBirth(w,d,{...b,fields:{...b.fields,...patch}}));assert.deepEqual(w,before);}
});
