import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const bundled=await build({entryPoints:[fileURLToPath(new URL('../src/app/outline-menu.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'browser'});
const menu=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
let currentFixture;
const listeners={};
const document={body:{},activeElement:null,querySelector(selector){
 if(selector==='dialog[open]')return currentFixture?.dialogOpen?{}:null;
 return selector==='.outline-menu'?currentFixture?.root:selector==='.outline-menu-trigger'?currentFixture?.trigger:selector==='.outline-menu-popup'?currentFixture?.popup:null;
},addEventListener:(name,fn)=>{listeners[name]=fn;}};
globalThis.document=document;globalThis.innerHeight=900;
class Control{
 constructor(){this.disabled=false;this.isConnected=true;this.attrs={};this.dataset={};}
 setAttribute(k,v){this.attrs[k]=v;}getAttribute(k){return this.attrs[k]??null;}
 focus(){document.activeElement=this;listeners.focusin?.({target:this});}
 scrollIntoView(){this.scrolled=true;}
}
function fixture({available=false,current=()=>true,run=()=>{}}={}){
 if(currentFixture)currentFixture.root.isConnected=false;
 const trigger=new Control(),items=['expand','collapse','development'].map(command=>Object.assign(new Control(),{dataset:{outlineAll:command}}));
 const classes=new Set(),popup={hidden:true,classList:{remove:name=>classes.delete(name),toggle:(name,on)=>{if(on)classes.add(name);else classes.delete(name);},contains:name=>classes.has(name)},contains:target=>items.includes(target),getBoundingClientRect:()=>({height:96}),querySelector:()=>items[2],querySelectorAll:selector=>selector.includes(':not(:disabled)')?items.filter(item=>!item.disabled):items};
 const root={isConnected:true,bounds:{top:200,bottom:217},limit:{top:48,bottom:800},getBoundingClientRect(){return this.bounds;},closest(){return{getBoundingClientRect:()=>this.limit};},contains:target=>target===trigger||target===popup||items.includes(target),querySelector:selector=>selector==='.outline-menu-trigger'?trigger:selector==='.outline-menu-popup'?popup:null};
 let enabled=available;
 currentFixture={trigger,items,popup,root,dialogOpen:false};document.activeElement=document.body;
 menu.bindOutlineMenu({isCurrent:current,developmentAvailable:()=>enabled,run});
 return{...currentFixture,setAvailable:value=>{enabled=value;},listeners};
}
const key=(key,extra={})=>({key,prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},...extra});

test('the beta menu has no development item, which it could never enable, and no Expand all or Collapse all of its own: Expand all is on a task\'s menu, and the sidebar head adds Collapse all for the whole tree',async()=>{
 const beta=await build({entryPoints:[fileURLToPath(new URL('../src/app/outline-menu.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'browser',define:{'globalThis.TASKANDEYE_BETA':'true'}});
 const html=(await import('data:text/javascript;base64,'+Buffer.from(beta.outputFiles[0].text).toString('base64'))).outlineMenu();
 assert.doesNotMatch(html,/Expand all|Collapse all|development/);
});

test('keyboard opening, arrows, Home/End, Escape and repeat/composition guards',()=>{
 const f=fixture({available:true});f.trigger.onkeydown(key('Enter'));assert.equal(document.activeElement,f.items[0]);
 f.popup.onkeydown(key('ArrowUp'));assert.equal(document.activeElement,f.items[2]);
 f.popup.onkeydown(key('Home'));assert.equal(document.activeElement,f.items[0]);
 f.popup.onkeydown(key('ArrowDown'));assert.equal(document.activeElement,f.items[1]);
 f.popup.onkeydown(key('End'));assert.equal(document.activeElement,f.items[2]);
 f.popup.onkeydown(key('Escape'));assert.equal(f.popup.hidden,true);assert.equal(document.activeElement,f.trigger);
 f.trigger.onkeydown(key('Enter',{repeat:true}));assert.equal(f.popup.hidden,true);
 f.trigger.onkeydown(key('ArrowDown',{isComposing:true}));assert.equal(f.popup.hidden,true);
 f.trigger.onkeydown(key(' '));assert.equal(document.activeElement,f.items[0]);assert.equal(f.popup.hidden,false);
});

test('outside click/focus and Tab dismiss without trapping focus or affecting a dialog',()=>{
 const f=fixture();f.trigger.onclick();const outside=new Control();listeners.pointerdown({target:outside});assert.equal(f.popup.hidden,true);
 outside.focus();assert.equal(document.activeElement,outside);f.trigger.onclick();outside.focus();assert.equal(f.popup.hidden,true);assert.equal(document.activeElement,outside);
 f.trigger.onclick();const tab=key('Tab');f.popup.onkeydown(tab);assert.equal(f.popup.hidden,true);assert.equal(tab.prevented,false);
 currentFixture.dialogOpen=true;f.trigger.onclick();assert.equal(f.popup.hidden,true);
});

test('obsolete workspace and detached controls cannot execute a command',()=>{
 let valid=true;const ran=[],old=fixture({available:true,current:()=>valid,run:command=>ran.push(command)});
 old.trigger.onclick();valid=false;old.items[0].onclick();assert.deepEqual(ran,[]);menu.refreshOutlineMenu();assert.equal(old.popup.hidden,true);
 const fresh=fixture({available:true,run:command=>ran.push(command)});old.trigger.onclick();old.items[2].onclick();assert.deepEqual(ran,[]);
 fresh.trigger.onclick();fresh.items[0].onclick();assert.deepEqual(ran,['expand']);
});

test('development action closes before navigating and keeps focus on the revealed row',()=>{
 const destination=new Control();let closed;
 const f=fixture({available:true,run:command=>{assert.equal(command,'development');closed=f.popup.hidden;destination.focus();}});
 f.trigger.onclick();f.items[2].onclick();assert.equal(closed,true);assert.equal(document.activeElement,destination);assert.equal(f.trigger.getAttribute('aria-expanded'),'false');
});

test('popup opens upward when the scrolling sidebar leaves more room above',()=>{
 const f=fixture();globalThis.innerHeight=260;f.trigger.onclick();assert.equal(f.popup.classList.contains('opens-above'),true);
 f.popup.onkeydown(key('Escape'));globalThis.innerHeight=900;f.trigger.onclick();assert.equal(f.popup.classList.contains('opens-above'),false);
});

test('refresh restores focused menu navigation but leaves an outside editor focused',()=>{
 const f=fixture();f.trigger.onclick();menu.refreshOutlineMenu();assert.equal(document.activeElement,f.trigger);
 const outside=new Control();outside.focus();menu.refreshOutlineMenu();assert.equal(document.activeElement,outside);
});
test('a redraw of the same view puts the open menu back open, focus on the same item drawn again',()=>{
 const old=fixture();old.trigger.onclick();old.popup.onkeydown(key('ArrowDown'));assert.equal(document.activeElement,old.items[1]);
 const replacement=fixture();assert.equal(replacement.popup.hidden,false);assert.equal(replacement.trigger.getAttribute('aria-expanded'),'true');
 assert.equal(document.activeElement,replacement.items[1]);
 replacement.popup.onkeydown(key('Escape'));assert.equal(replacement.popup.hidden,true);assert.equal(document.activeElement,replacement.trigger);
});
test('a closed menu stays closed through a redraw, and one from another view does not come back',()=>{
 const old=fixture();old.trigger.onclick();old.popup.onkeydown(key('Escape'));
 const replacement=fixture();assert.equal(replacement.popup.hidden,true);
 let view=1;const other=fixture({current:()=>view===1});other.trigger.onclick();view=2;
 const again=fixture({current:()=>view===2});assert.equal(again.popup.hidden,true);
});
