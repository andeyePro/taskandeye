import{test}from'node:test';import assert from'node:assert/strict';import{panelFocus,restorePanelFocus}from'../.test-output/ui.mjs';
const field=(id,start=null,end=null)=>{const f={id,selectionStart:start,selectionEnd:end,calls:[],focus(o){f.calls.push(['focus',o])},setSelectionRange(a,b){f.calls.push(['select',a,b])}};return f};
const panel=(open,...inside)=>({open,contains:n=>inside.includes(n)});
test('L32: an open edit panel holding focus is reopened and its field refocused with the caret kept',()=>{
 const before=field('edit-context',4,9),state=panelFocus(panel(true,before),before);
 assert.deepEqual(state,{id:'edit-context',start:4,end:9});
 const after=panel(false),next=field('edit-context');restorePanelFocus(state,after,next);
 assert.equal(after.open,true);assert.deepEqual(next.calls,[['focus',{preventScroll:true}],['select',4,9]]);
});
test('L32: a select or checkbox is refocused without a selection range',()=>{
 const before={id:'edit-priority',focus(){}},state=panelFocus(panel(true,before),before);
 assert.deepEqual(state,{id:'edit-priority',start:null,end:null});
 const after=panel(false),next=field('edit-priority');restorePanelFocus(state,after,next);
 assert.equal(after.open,true);assert.deepEqual(next.calls,[['focus',{preventScroll:true}]]);
});
test('L32: a closed panel, or focus outside it, keeps the collapse-on-render behaviour',()=>{
 const inside=field('edit-title'),outside=field('sync');
 assert.equal(panelFocus(panel(false,inside),inside),null);
 assert.equal(panelFocus(panel(true,inside),outside),null);
 assert.equal(panelFocus(null,inside),null);
 const after=panel(false);restorePanelFocus(null,after,field('edit-title'));assert.equal(after.open,false);
});
test('L32: focus on the summary keeps the panel open without moving focus',()=>{
 const summary={id:'',focus(){}},state=panelFocus(panel(true,summary),summary),after=panel(false);
 restorePanelFocus(state,after,null);assert.equal(after.open,true);
});
