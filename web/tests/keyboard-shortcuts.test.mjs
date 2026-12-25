import{test}from'node:test';
import assert from'node:assert/strict';
import{isPrimaryShortcut,isPlainEnter,sendNextShortcut,workspaceShortcut}from'../.test-output/keyboard-shortcuts.mjs';

const event=(overrides={})=>({key:'s',defaultPrevented:false,repeat:false,isComposing:false,keyCode:83,altKey:false,shiftKey:false,metaKey:true,ctrlKey:false,getModifierState:()=>false,...overrides});

test('MOCK shortcut events accept one primary modifier and reject unsafe variants',()=>{
 assert.equal(isPrimaryShortcut(event(),'s'),true);
 assert.equal(isPrimaryShortcut(event({metaKey:false,ctrlKey:true}),'s'),true);
 for(const change of[
  {defaultPrevented:true},{repeat:true},{isComposing:true},{keyCode:229},
  {altKey:true},{shiftKey:true},{metaKey:true,ctrlKey:true},
  {metaKey:false,ctrlKey:false},{getModifierState:()=>true},{key:'Enter'}
 ])assert.equal(isPrimaryShortcut(event(change),'s'),false,JSON.stringify(change));
});

test('MOCK shortcut key matching is case insensitive and caller scoped',()=>{
 assert.equal(isPrimaryShortcut(event({key:'S'}),'s'),true);
 assert.equal(isPrimaryShortcut(event({key:'n'}),'n'),true);
 assert.equal(isPrimaryShortcut(event({key:'s'}),'Enter'),false);
});

test('MOCK plain Enter is Enter alone: no modifier, composition, repeat or AltGraph',()=>{
 const enter=(overrides={})=>event({key:'Enter',keyCode:13,metaKey:false,...overrides});
 assert.equal(isPlainEnter(enter()),true);
 for(const change of[
  {shiftKey:true},{metaKey:true},{ctrlKey:true},{altKey:true},{defaultPrevented:true},{repeat:true},
  {isComposing:true},{keyCode:229},{getModifierState:()=>true},{key:'s'}
 ])assert.equal(isPlainEnter(enter(change)),false,JSON.stringify(change));
});

test('MOCK Send and next is Cmd+Enter on Apple platforms and Ctrl+Enter elsewhere; a Mac\'s Ctrl+Enter is not',()=>{
 const enter=(overrides={})=>event({key:'Enter',keyCode:13,...overrides});
 assert.equal(sendNextShortcut(enter(),true),true);assert.equal(sendNextShortcut(enter({metaKey:false,ctrlKey:true}),false),true);
 assert.equal(sendNextShortcut(enter({metaKey:false,ctrlKey:true}),true),false,'a Mac\'s Ctrl+Enter');
 assert.equal(sendNextShortcut(enter(),false),false,'the Windows key elsewhere');
 for(const change of[{shiftKey:true},{altKey:true},{isComposing:true},{keyCode:229},{repeat:true},{key:':'}])assert.equal(sendNextShortcut(enter(change),true),false,JSON.stringify(change));
});

test('MOCK Cmd+D on Apple platforms, Ctrl+D elsewhere, is the completion shortcut; a Mac\'s Ctrl+D, Shift, Alt or a composition is not',()=>{
 assert.equal(workspaceShortcut(event({key:'d'}),true),'done');assert.equal(workspaceShortcut(event({key:'D',metaKey:false,ctrlKey:true}),false),'done');
 assert.equal(workspaceShortcut(event({key:'d',metaKey:false,ctrlKey:true}),true),null,'a Mac\'s Ctrl+D deletes forward');
 assert.equal(workspaceShortcut(event({key:'d'}),false),null,'the Windows key elsewhere');
 for(const change of[{shiftKey:true},{altKey:true},{isComposing:true},{keyCode:229},{metaKey:false}])assert.equal(workspaceShortcut(event({key:'d',...change}),true),null,JSON.stringify(change));
});

test('MOCK beta: ⌘[ and ⌘] are Back and Forward, ⌘\' is Next in list; outside the beta the brackets keep their old owners',()=>{
 const key=(k,overrides={})=>event({key:k,keyCode:0,...overrides});
 for(const modifier of[{metaKey:true,ctrlKey:false},{metaKey:false,ctrlKey:true}])for(const apple of[true,false]){
  assert.equal(workspaceShortcut(key('[',modifier),apple,true),'back');
  assert.equal(workspaceShortcut(key(']',modifier),apple,true),'forward');
  assert.equal(workspaceShortcut(key("'",modifier),apple,true),'outline-next');
  for(const change of[{shiftKey:true},{altKey:true},{repeat:true},{isComposing:true},{keyCode:229},{defaultPrevented:true},{metaKey:true,ctrlKey:true}])
   for(const k of['[',']',"'"])assert.equal(workspaceShortcut(key(k,{...modifier,...change}),apple,true),null,JSON.stringify({k,change}));
  assert.equal(workspaceShortcut(key('[',modifier),apple,false),null);
  assert.equal(workspaceShortcut(key(']',modifier),apple,false),'outline-next');
  assert.equal(workspaceShortcut(key("'",modifier),apple,false),null);
 }
 assert.equal(workspaceShortcut(key('ArrowLeft',{metaKey:false,altKey:true}),false,true),null,'Alt+Left stays the browser\'s');
});

test('MOCK beta: ⌥⇧← (Alt+Shift+←) is Collapse all on every platform; the browsers\' tab and Back chords and the private build are left alone',()=>{
 const left=(overrides={})=>event({key:'ArrowLeft',keyCode:37,metaKey:false,altKey:true,shiftKey:true,...overrides});
 for(const apple of[true,false]){
  assert.equal(workspaceShortcut(left(),apple,true),'collapse-all');
  assert.equal(workspaceShortcut(left(),apple,false),null,'beta only');
  for(const change of[{shiftKey:false},{altKey:false},{metaKey:true},{ctrlKey:true},{repeat:true},{isComposing:true},{defaultPrevented:true},{getModifierState:()=>true},{key:'ArrowRight'}])
   assert.equal(workspaceShortcut(left(change),apple,true),null,JSON.stringify(change));
 }
 assert.equal(workspaceShortcut(left({shiftKey:false,metaKey:true}),true,true),null,'⌥⌘← is the previous tab');
 assert.equal(workspaceShortcut(left({altKey:false,shiftKey:false,metaKey:true}),true,true),null,'⌘← is Back');
});
