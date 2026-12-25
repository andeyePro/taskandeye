// The task bar's fold (src/heading-fit.ts): a title on one line is read whole; otherwise its icons take at most a third of the width
// it would have beside ⋯ alone, and are never why it runs past two lines. The least used icon goes first.
import{test}from'node:test';import assert from'node:assert/strict';
const{FOLD_ORDER,TITLE_SIZES,titleReadable,titleSize}=await import('../.test-output/heading-fit.mjs'),{chipsShown}=await import('../.test-output/chips-fit.mjs');
test('a title that shows whole on one line keeps every icon, however narrow it is',()=>{
 assert.equal(titleReadable({whole:true,width:90,lines:1},{width:300,lines:1}),true);
});
test('a longer title may lose a third of its width, and no more',()=>{
 assert.equal(titleReadable({whole:false,width:200,lines:2},{width:300,lines:2}),true,'exactly a third');
 assert.equal(titleReadable({whole:false,width:199,lines:2},{width:300,lines:2}),false);
 assert.equal(titleReadable({whole:false,width:199,lines:1},{width:300,lines:1}),false,'cut short on its one line');
});
test('icons are never why a title runs past two lines, though one that long anyway keeps them',()=>{
 assert.equal(titleReadable({whole:false,width:250,lines:3},{width:300,lines:2}),false);
 assert.equal(titleReadable({whole:false,width:250,lines:2},{width:300,lines:1}),true);
 assert.equal(titleReadable({whole:false,width:250,lines:3},{width:300,lines:3}),true);
});
test('Share goes first, and the flag never folds',()=>{
 const icons=FOLD_ORDER.filter(s=>s.startsWith('#')||s==='.task-avatars');
 assert.deepEqual(icons,['#share-task-link','.task-avatars','#jump-notes','#jump-messages']);
});
test('a title over two lines steps down through the two smaller sizes, and stays at the last however long it is',()=>{
 const at=lines=>titleSize(TITLE_SIZES,s=>lines[s]);
 assert.equal(at({'':2,24:2,21:1}),'');assert.equal(at({'':3,24:2,21:2}),'24');assert.equal(at({'':5,24:4,21:4}),'21');
});
test('what a task is set to keeps to two rows, the count included, and never hides the first',()=>{
 const rowsOf=perRow=>(n,counted)=>Math.ceil((n+(counted?1:0))/perRow);
 assert.equal(chipsShown(rowsOf(3),6),6);assert.equal(chipsShown(rowsOf(3),7),5);assert.equal(chipsShown(()=>9,4),1);
});
