import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const bundled=await build({entryPoints:[fileURLToPath(new URL('../src/app/date-hold.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'browser'});
const {holdDateChanges}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
// A capture listener on the scope runs first and can stop the event before the field's own save handler sees it.
class Input{constructor(type){this.type=type;this.saved=[];this.value='';this.isConnected=true;}dispatchEvent(e){fire(e.type,this,{isTrusted:false});}blur(){if(document.activeElement===this){document.activeElement=null;fire('focusout',this);}}}
globalThis.HTMLInputElement=Input;globalThis.document={activeElement:null,visibilityState:'visible',addEventListener(type,f){(this.listeners[type]??=[]).push(f);},listeners:{}};globalThis.addEventListener=(type,f)=>{(document.listeners[type]??=[]).push(f);};
const hide=(type)=>{if(type==='visibilitychange')document.visibilityState='hidden';for(const f of document.listeners[type]??[])f({type});};
let scope;
function fire(type,target,{isTrusted=true,key,ctrlKey,detail=1}={}){
 let stopped=false;const e={type,target,isTrusted,key,ctrlKey,detail,stopImmediatePropagation:()=>{stopped=true;}};
 for(const f of scope.listeners[type]??[])f(e);
 if(!stopped&&type==='change')target.saved.push(target.value);
}
function setup(coarse){
 document.listeners={};document.visibilityState='visible';let released=0;scope={listeners:{},contains:()=>true,addEventListener(type,f,capture){assert.equal(capture,true);(this.listeners[type]??=[]).push(f);}};
 const holding=holdDateChanges(scope,()=>coarse,()=>{released++;});
 return {holding,released:()=>released};
}
const wheel=(input,values)=>{for(const v of values){input.value=v;fire('change',input);}};

test('a coarse pointer saves a turned date wheel once, when the field loses focus, and holds redraws until then',()=>{
 const {holding,released}=setup(true),input=new Input('datetime-local');
 assert.equal(holding(),false);document.activeElement=input;assert.equal(holding(),true);
 wheel(input,['2031-03-04T09:30','2031-04-04T09:30','2031-04-05T09:30']);
 assert.deepEqual(input.saved,[],'no save mid-turn');
 input.blur();
 assert.deepEqual(input.saved,['2031-04-05T09:30'],'one save, of the final value');assert.equal(released(),1);assert.equal(holding(),false);
 input.blur();assert.deepEqual(input.saved,['2031-04-05T09:30'],'a second blur saves nothing more');
});
test('Enter commits a held date; date, time and Start fields are all held; a field changed from script saves at once',()=>{
 setup(true);
 for(const type of['date','time','datetime-local']){const input=new Input(type);document.activeElement=input;wheel(input,['1','2']);fire('keydown',input,{key:'Enter'});assert.deepEqual(input.saved,['2'],type);}
 const quick=new Input('datetime-local');document.activeElement=quick;quick.value='2031-01-01T09:00';quick.dispatchEvent({type:'change'});
 assert.deepEqual(quick.saved,['2031-01-01T09:00'],'a quick date is not held');
 const other=new Input('datetime-local');document.activeElement=new Input('text');wheel(other,['x']);assert.deepEqual(other.saved,['x'],'an unfocused field saves');
 const text=new Input('text');document.activeElement=text;wheel(text,['y']);assert.deepEqual(text.saved,['y'],'not a date field');
 const idle=new Input('date');document.activeElement=idle;fire('keydown',idle,{key:'Enter'});assert.equal(document.activeElement,idle,'Enter with nothing held keeps focus');
});
test('a fine pointer saves each pick at once and never holds a redraw',()=>{
 const {holding}=setup(false),input=new Input('datetime-local');document.activeElement=input;
 wheel(input,['2031-03-04T09:30','2031-03-05T09:30']);
 assert.deepEqual(input.saved,['2031-03-04T09:30','2031-03-05T09:30']);assert.equal(holding(),false);
 input.blur();assert.equal(input.saved.length,2,'blur adds nothing');
});
test('on a coarse pointer a press elsewhere ends the hold, saving the held date; a press on the field or its label keeps it',()=>{
 const {holding,released}=setup(true),input=new Input('datetime-local');document.activeElement=input;
 wheel(input,['2031-03-04T09:30']);
 fire('click',input);fire('click',{closest:()=>({contains:x=>x===input})});
 assert.equal(holding(),true,'the field and its label keep the hold');assert.deepEqual(input.saved,[]);
 fire('click',{closest:()=>null},{isTrusted:false});assert.equal(holding(),true,'a click from script keeps it');
 fire('click',{closest:()=>null});
 assert.equal(holding(),false,'a button pressed beside it ends the hold');assert.deepEqual(input.saved,['2031-03-04T09:30']);assert.equal(released(),1);
 const opened=new Input('date');document.activeElement=opened;fire('click',{closest:()=>null},{detail:0});assert.equal(document.activeElement,opened,'a menu item pressed from the keyboard keeps focus in the field it opened');opened.blur();
 const fine=setup(false),other=new Input('date');document.activeElement=other;fire('click',{});assert.equal(document.activeElement,other,'a fine pointer keeps focus where the browser put it');assert.equal(fine.released(),0);
});
test('a held date is saved when the page is hidden, while its field keeps focus and the picker open',()=>{
 for(const type of['visibilitychange','pagehide']){
  const {holding,released}=setup(true),input=new Input('datetime-local');document.activeElement=input;
  wheel(input,['2031-03-04T09:30','2031-04-05T09:30']);
  if(type==='visibilitychange'){for(const f of document.listeners.visibilitychange??[])f({type});assert.deepEqual(input.saved,[],'visible again or still visible saves nothing');}
  hide(type);
  assert.deepEqual(input.saved,['2031-04-05T09:30'],type);assert.equal(document.activeElement,input,'focus stays, so the picker is not redrawn');assert.equal(holding(),true);assert.equal(released(),0);
  input.blur();assert.deepEqual(input.saved,['2031-04-05T09:30'],'closing the picker later saves nothing more');
  wheel(input,['2031-04-06T09:30']);hide(type);assert.deepEqual(input.saved,['2031-04-05T09:30','2031-04-06T09:30'],'a later turn is held and saved again');
 }
});
test('hiding the page saves nothing for a field that has left the page or was not changed',()=>{
 setup(true);const gone=new Input('date'),idle=new Input('date');document.activeElement=gone;wheel(gone,['2031-01-01']);gone.isConnected=false;document.activeElement=idle;hide('pagehide');
 assert.deepEqual([gone.saved,idle.saved],[[],[]]);
});
test('a fine pointer holds a date typed from the keyboard until Enter or blur, so the next digit lands in the same part; a mouse pick still saves at once',()=>{
 const {holding,released}=setup(false),input=new Input('datetime-local');document.activeElement=input;
 fire('keydown',input,{key:'1'});wheel(input,['2031-03-04T01:30']);fire('keydown',input,{key:'0'});wheel(input,['2031-03-04T10:30']);
 assert.deepEqual(input.saved,[],'no save after the first digit');assert.equal(holding(),true,'a redraw waits');
 fire('keydown',input,{key:'Enter'});assert.deepEqual(input.saved,['2031-03-04T10:30'],'one save, of the final value');assert.equal(released(),1);assert.equal(holding(),false);
 wheel(input,['2031-03-05T10:30']);assert.deepEqual(input.saved,['2031-03-04T10:30','2031-03-05T10:30'],'a pick with no key typed saves at once');
 document.activeElement=input;fire('keydown',input,{key:'Tab'});fire('keydown',input,{key:'c',ctrlKey:true});wheel(input,['x']);assert.equal(input.saved.at(-1),'x','Tab and a shortcut are not typing');
});

test('an empty date field opens at the next five minutes and goes back to empty unless changed',()=>{
 setup(false);
 const empty=new Input('datetime-local'),day=new Input('date'),full=new Input('datetime-local');full.value='2031-01-01T09:00';
 fire('focus',empty);fire('focus',day);fire('focus',full);
 assert.match(empty.value,/^\d{4}-\d\d-\d\dT\d\d:\d[05]$/);assert.match(day.value,/^\d{4}-\d\d-\d\d$/);assert.equal(full.value,'2031-01-01T09:00');
 for(const input of[empty,day,full])fire('focusout',input);
 assert.equal(empty.value,'');assert.equal(day.value,'');assert.equal(full.value,'2031-01-01T09:00');
 fire('focus',empty);fire('focus',empty,{isTrusted:false});const seeded=empty.value;
 empty.value=seeded.slice(0,11)+'23'+seeded.slice(13);fire('change',empty);fire('focusout',empty);
 assert.equal(empty.value,seeded.slice(0,11)+'23'+seeded.slice(13),'a changed field keeps its value');assert.equal(empty.saved.length,1);
 const script=new Input('date');fire('focus',script,{isTrusted:false});assert.equal(script.value,'','a script focus seeds nothing');
 const redraw=new Input('date');redraw.id='edit-due';fire('change',redraw);fire('focus',redraw);assert.equal(redraw.value,'','a redraw putting focus back on a field just changed seeds nothing');
});
test('a field focused and not yet changed holds the redraw, so the part clicked stays the part edited; a pick or blur frees it',()=>{
 const {holding,released}=setup(false),input=new Input('datetime-local');input.value='2031-03-05T09:00';
 const scripted=new Input('datetime-local');fire('focus',scripted);document.activeElement=scripted;assert.equal(holding(),false,'a field focused by script, as a redraw does, does not start a wait');
 fire('pointerdown',input);fire('focus',input);document.activeElement=input;
 assert.equal(holding(),true,'a focused field nobody has changed waits');
 fire('change',input);assert.equal(holding(),false,'a pick saves and redraws as before');
 const other=new Input('datetime-local');other.value='2031-03-05T09:00';fire('pointerdown',other);fire('focus',other);document.activeElement=other;assert.equal(holding(),true);
 other.blur();assert.equal(holding(),false);assert.equal(released(),1,'the redraw that waited is let go');
});
test('a press on an empty field fills it before the browser places the caret; one just changed is left alone',()=>{
 setup(false);
 const empty=new Input('datetime-local');fire('pointerdown',empty);assert.match(empty.value,/^\d{4}-\d\d-\d\dT\d\d:\d[05]$/);
 const seeded=empty.value;fire('focus',empty);assert.equal(empty.value,seeded,'the focus that follows does not refill it');
 fire('focusout',empty);assert.equal(empty.value,'','left unchanged, it is empty again');
 const redraw=new Input('date');redraw.id='edit-due';fire('change',redraw);fire('pointerdown',redraw);assert.equal(redraw.value,'');
 const script=new Input('date');fire('pointerdown',script,{isTrusted:false});assert.equal(script.value,'');
});
