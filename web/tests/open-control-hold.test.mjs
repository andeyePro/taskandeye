import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const bundled=await build({entryPoints:[fileURLToPath(new URL('../src/app/open-control-hold.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'browser'});
class El{closest(){return null;}}
class Select extends El{}
class Input extends El{constructor(cls){super();this.classList={contains:c=>c===cls};}}
class Popover extends El{constructor(kids=[]){super();this.kids=kids;this.isOpen=false;}matches(q){return q===':popover-open'?this.isOpen:q.includes('message-to-popover');}contains(x){return this.kids.includes(x);}}
class Button extends El{constructor(pop){super();this.pop=pop;}closest(q){return q==='button,a,summary'?this:this.pop;}}
globalThis.CSS={escape:x=>x};
globalThis.Node=El;globalThis.Element=El;globalThis.HTMLSelectElement=Select;globalThis.HTMLInputElement=Input;
globalThis.document={activeElement:null};
const {holdOpenControls,OPEN_HOLD_MS}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
let modal=null,peek=null;
function setup(popovers=[]){
 document.activeElement=null;let released=0,clock=1e6;const listeners={};
 const scope={addEventListener:(t,f)=>(listeners[t]??=[]).push(f),contains:()=>true,querySelectorAll:()=>popovers,querySelector:q=>q==='dialog[open]'?modal:q==='.swipe-peek'?peek:{},};
 const holding=holdOpenControls(scope,()=>{released++;},()=>clock);
 const fire=(t,target,extra={})=>listeners[t].forEach(f=>f({target,...extra}));
 return {holding,fire,released:()=>released,tick:ms=>{clock+=ms;}};
}
test('a focused select holds the redraw until it loses focus, then lets the redraw that waited run',()=>{
 const s=new Select(),{holding,fire,released}=setup();
 assert.equal(holding(),false);
 document.activeElement=s;fire('pointerdown',s);assert.equal(holding(),true,'a redraw while the menu is open waits');
 document.activeElement=null;fire('focusout',s);assert.equal(holding(),false);assert.equal(released(),1);
});
test('a choice releases the hold at once, so the choice can redraw the task while the select is still focused',()=>{
 const s=new Select(),{holding,fire}=setup();
 document.activeElement=s;fire('pointerdown',s);fire('change',s);assert.equal(holding(),false);
 fire('pointerdown',s);assert.equal(holding(),true,'pressing it again holds again');
});
test('a breadcrumb importance field being edited holds the redraw until Enter or blur',()=>{
 const i=new Input('crumb-importance-input'),other=new Input('x'),{holding,fire,released}=setup();
 document.activeElement=other;fire('focusin',other);assert.equal(holding(),false,'another field holds nothing');
 const plain=new Select();document.activeElement=plain;fire('focusin',plain);assert.equal(holding(),false,'a select given focus by a script or a closing dialog holds nothing');
 document.activeElement=i;fire('focusin',i);assert.equal(holding(),true,'the keyboard opening and a redraw leave it be');
 fire('keydown',i,{key:'a'});assert.equal(holding(),true);fire('keydown',i,{key:'Enter'});assert.equal(holding(),false,'Enter saves and redraws');
 const j=new Input('crumb-importance-input'),again=setup();document.activeElement=j;again.fire('focusin',j);again.fire('focusout',j);assert.equal(again.released(),1);assert.equal(released(),0);
});
test('an open popover holds the redraw until it closes; a press on a button in it, or a choice, releases',()=>{
 const s=new Select(),p=new Popover([s]),{holding,fire,released}=setup([p]);
 p.isOpen=true;fire('toggle',p);assert.equal(holding(),true);
 fire('change',s);assert.equal(holding(),false,'the choice redraws the task itself');
 const q=new Popover(),other=setup([q]);q.isOpen=true;other.fire('toggle',q);assert.equal(other.holding(),true);
 other.fire('click',new Button(q));assert.equal(other.holding(),false,'a press on a button in it does its own redraw');
 q.isOpen=false;other.fire('toggle',q);assert.equal(other.released(),1);q.isOpen=true;other.fire('toggle',q);assert.equal(other.holding(),true,'opened again, it holds again');
 assert.equal(released(),0);
});
test('a wait ends after a minute',()=>{
 const s=new Select(),{holding,fire,tick}=setup();
 document.activeElement=s;fire('pointerdown',s);assert.equal(holding(),true);
 tick(OPEN_HOLD_MS);assert.equal(holding(),false);
});

class Field extends El{constructor(box){super();this.box=box;}closest(q){return q==='.property-popover'?this.box:null;}}
class PropButton extends El{constructor(box){super();this.box=box;}closest(q){return q==='.property-popover'?this.box:q==='button,a'?this:null;}}
test('a property popover is held only once pressed or typed in, and released by a choice or a press on a button in it',()=>{
 const box=new El();box.id='property-estimate';const input=new Field(box),button=new PropButton(box);
 const {holding,fire,released}=setup();
 assert.equal(holding(),false,'put back open by a redraw, it holds nothing');
 fire('input',input);assert.equal(holding(),true,'a number typed in it');
 fire('change',input);assert.equal(holding(),false,'the choice saves and redraws');
 fire('pointerdown',input);assert.equal(holding(),true);fire('click',button);assert.equal(holding(),false,'a press on a button in it');
 fire('pointerdown',button);assert.equal(holding(),false,'a button press is an action, not a hold');
 fire('input',input);fire('focusout',input);assert.equal(released(),3,'a choice, a press on a button and leaving it each let the redraw that waited run');
});
test('a property popover wait ends after a minute',()=>{
 const box=new El();box.id='property-estimate';const {holding,fire,tick}=setup();
 fire('input',new Field(box));assert.equal(holding(),true);tick(OPEN_HOLD_MS);assert.equal(holding(),false);
});
test('a modal drawn with the task holds a redraw while it is open, for a minute at most',()=>{
 const {holding,tick}=setup();
 modal={};assert.equal(holding(),true,'Complete all? open');
 tick(OPEN_HOLD_MS-1);assert.equal(holding(),true);tick(1);assert.equal(holding(),false,'a minute on, the page shows what arrived');
 modal=null;assert.equal(holding(),false);modal={};assert.equal(holding(),true,'opened again, it holds again');
 modal=null;
});
test('the minutes of time counted while away hold the redraw as they are typed',()=>{
 const m=new Input('');m.id='away-minutes';const {holding,fire}=setup();
 document.activeElement=m;fire('focusin',m);assert.equal(holding(),true);
 document.activeElement=null;fire('focusout',m);assert.equal(holding(),false);
});
test('a task under the finger holds the redraw until it is let go',()=>{
 const {holding,fire,released}=setup();peek={};assert.equal(holding(),true);peek=null;fire('swipe-end',null);assert.equal(released(),1);assert.equal(holding(),false);
});
