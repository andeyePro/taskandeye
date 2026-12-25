import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const bundled=await build({entryPoints:[fileURLToPath(new URL('../src/app/keyboard-inset.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'browser'});
const {keyboardInset,trackKeyboardInset}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));

test('the keyboard lifts a fixed sheet by the height it covers, and nothing else does',()=>{
 assert.equal(keyboardInset(714,{height:410,offsetTop:0,scale:1}),304,'the keyboard of the Simulator iPhone');
 assert.equal(keyboardInset(714,{height:714,offsetTop:0,scale:1}),0,'no keyboard');
 assert.equal(keyboardInset(714,{height:384,offsetTop:330,scale:1}),0,'a page already scrolled clear of it');
 assert.equal(keyboardInset(714,{height:714,offsetTop:-40,scale:1}),0,'rubber-banding past the top');
 assert.equal(keyboardInset(714,{height:714,offsetTop:90,scale:1}),0,'rubber-banding past the bottom');
 assert.equal(keyboardInset(714,{height:357,offsetTop:0,scale:2}),0,'a pinch zoom is not a keyboard');
});
test('the inset, the visible height and where it starts follow the visual viewport',()=>{
 const properties={},listeners={},visible={height:714,offsetTop:0,scale:1,addEventListener:(type,f)=>{listeners[type]=f;}};
 globalThis.window={visualViewport:visible};globalThis.innerHeight=714;let writes=0;globalThis.addEventListener=(type,f)=>{listeners[type]=f;};globalThis.document={visibilityState:'visible',addEventListener:(type,f)=>{listeners[type]=f;},documentElement:{style:{setProperty:(name,value)=>{writes++;properties[name]=value;}}}};
 trackKeyboardInset();
 assert.deepEqual(properties,{'--kb-inset':'0px','--kb-vvh':'714px','--kb-top':'0px'},'set at once, before any keyboard');
 visible.height=410;listeners.resize();assert.deepEqual(properties,{'--kb-inset':'304px','--kb-vvh':'410px','--kb-top':'0px'});
 listeners.scroll();listeners.scroll();assert.equal(writes,5,'an unchanged value is not written again');
 visible.offsetTop=200;listeners.scroll();assert.deepEqual(properties,{'--kb-inset':'104px','--kb-vvh':'410px','--kb-top':'200px'},'Safari pans the view down to a field');
 visible.offsetTop=0;visible.height=714;listeners.scroll();assert.deepEqual(properties,{'--kb-inset':'0px','--kb-vvh':'714px','--kb-top':'0px'},'the sheet comes down with the keyboard');
 visible.height=300;listeners.pageshow();assert.equal(properties['--kb-inset'],'414px','pageshow recomputes');visible.height=714;listeners.visibilitychange();assert.equal(properties['--kb-inset'],'0px','coming back to the page recomputes');
 delete globalThis.window.visualViewport;assert.doesNotThrow(()=>trackKeyboardInset(),'no visual viewport, nothing to follow');
});
