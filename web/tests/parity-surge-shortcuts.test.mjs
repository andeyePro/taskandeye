import{test}from'node:test';
import assert from'node:assert/strict';
import{build}from'esbuild';

const compiled=await build({entryPoints:[new URL('../src/keyboard-shortcuts.ts',import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'node',target:'node22'});
const{workspaceShortcut}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const event=(key,overrides={})=>({key,defaultPrevented:false,repeat:false,isComposing:false,keyCode:0,altKey:false,shiftKey:false,metaKey:true,ctrlKey:false,getModifierState:()=>false,...overrides});

test('MOCK Help accepts the Shift needed to produce ? without treating / as Help',()=>{
 for(const shiftKey of[false,true])for(const modifier of[{metaKey:true,ctrlKey:false},{metaKey:false,ctrlKey:true}]){
  assert.equal(workspaceShortcut(event('?',{...modifier,shiftKey})),'help');
  assert.equal(workspaceShortcut(event('/',{...modifier,shiftKey})),null);
 }
});

test('MOCK every workspace command preserves IME, AltGraph and already handled events',()=>{
 for(const key of['.',']','?'])for(const overrides of[
  {defaultPrevented:true},{repeat:true},{isComposing:true},{keyCode:229},
  {altKey:true},{getModifierState:()=>true},{metaKey:true,ctrlKey:true},
  {metaKey:false,ctrlKey:false}
 ])assert.equal(workspaceShortcut(event(key,overrides)),null,JSON.stringify({key,...overrides}));
});

test('MOCK ordinary text, creation, search and editor keys remain with their existing owners',()=>{
 for(const key of['n','f','s','Enter','Tab','Escape','a','。','}']){
  assert.equal(workspaceShortcut(event(key)),null);
  assert.equal(workspaceShortcut(event(key,{metaKey:false})),null);
 }
});

test('MOCK beta: the brackets are Back and Forward, the apostrophe Next in list, all unshifted primary chords',()=>{
 for(const modifier of[{metaKey:true,ctrlKey:false},{metaKey:false,ctrlKey:true}]){
  for(const[key,action]of[['[','back'],[']','forward'],["'",'outline-next'],['.','next']]){
   assert.equal(workspaceShortcut(event(key,modifier),true,true),action);
   for(const overrides of[{shiftKey:true},{altKey:true},{repeat:true},{isComposing:true},{metaKey:true,ctrlKey:true}])assert.equal(workspaceShortcut(event(key,{...modifier,...overrides}),true,true),null);
  }
 }
 assert.equal(workspaceShortcut(event('['),true,false),null,'outside the beta ⌘[ stays the browser\'s');
 assert.equal(workspaceShortcut(event("'"),true,false),null);
});
