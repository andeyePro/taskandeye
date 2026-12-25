import{test}from'node:test';import assert from'node:assert/strict';import{build}from'esbuild';import{readFile}from'node:fs/promises';
const define={TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))};
const built=await build({stdin:{contents:`export * from './src/fresh-next';export {touches} from './src/app/next-press';export {nextCandidates} from './src/priority-navigation';export {workspace,newTask} from './src/model';`,resolveDir:new URL('..',import.meta.url).pathname},define,bundle:true,write:false,format:'esm',platform:'node',loader:{'.css':'empty'}});
const m=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const START=Date.UTC(2026,11,24,20),JANUARY=Date.UTC(2027,0,4,9);
function page(t,{takes=100,fails=false,online=true,signedIn=true}={}){
 t.mock.timers.enable({apis:['setTimeout','Date'],now:START});
 const here=m.workspace('empty');here.tasks=['one','two','three'].map(x=>({...m.newTask('Invented '+x),id:x}));
 const there=structuredClone(here);there.tasks[0].holdUntil=JANUARY;
 const p={here,there,freshness:new m.Freshness(),pulls:0,chosen:[],opened:null,moved:0,touched:false};
 const offered=()=>m.nextCandidates(core,p.here,[],Date.now())[0].task.id;
 const source={fresh:()=>p.freshness.fresh(),landed:ms=>p.freshness.landed(ms),reach:()=>online&&!p.freshness.failing(),check:async()=>{
  p.pulls++;const asked=Date.now();await new Promise(r=>setTimeout(r,takes));if(fails){p.freshness.failed();return false;}p.here=structuredClone(p.there);p.freshness.pulled(asked);return true;}};
 p.presses=new m.NextPress(()=>signedIn?source:null);
 p.press=()=>p.presses.press({choose:()=>{p.opened=offered();p.chosen.push(p.opened);},correct:()=>{const was=p.opened;return()=>{p.moved++;if(!p.touched&&offered()!==was){p.opened=offered();}};}});
 p.after=async ms=>{for(let i=0;i<ms;i+=50){t.mock.timers.tick(50);for(let k=0;k<8;k++)await Promise.resolve();}};
 return p;
}
test('a page asleep while another device set the task aside chooses at once, and moves on a moment later',async t=>{
 const p=page(t);p.freshness.pulled(Date.now());await p.after(5000);p.freshness.shown();
 void p.press();assert.deepEqual([p.chosen,p.opened],[['one'],'one'],'in the press itself');await p.after(150);
 assert.deepEqual([p.moved,p.opened],[1,'two']);
});
test('a page up to date within the last 30 seconds asks nothing',async t=>{
 const p=page(t);p.freshness.pulled(Date.now());await p.after(29_000);void p.press();
 assert.deepEqual([p.chosen,p.pulls],[['one'],0]);await p.after(6000);void p.press();assert.equal(p.pulls,1,'after that it asks');await p.after(200);void p.press();assert.equal(p.pulls,1);
});
test('every press chooses, presses close together ask once, and only the newest is put right',async t=>{
 const p=page(t,{takes:900});void p.press();await p.after(250);void p.press();void p.press();assert.deepEqual([p.chosen.length,p.pulls],[3,1]);
 await p.after(700);assert.deepEqual([p.moved,p.opened],[1,'two']);
});
test('a slow answer still moves on, unless the task was touched or it came too late',async t=>{
 const p=page(t,{takes:4000});void p.press();await p.after(3950);assert.equal(p.opened,'one');await p.after(100);assert.deepEqual([p.moved,p.opened],[1,'two']);t.mock.timers.reset();
 const touched=page(t,{takes:4000});touched.touched=true;void touched.press();await touched.after(4200);assert.deepEqual([touched.moved,touched.opened],[1,'one']);t.mock.timers.reset();
 const late=page(t,{takes:5500});void late.press();await late.after(6000);assert.deepEqual([late.moved,late.opened],[0,'one']);
});
test('offline and signed out ask nothing; a service that has just failed is not asked again, but its answer still counts',async t=>{
 for(const how of[{online:false},{signedIn:false}]){const p=page(t,how);void p.press();assert.deepEqual([p.chosen,p.pulls],[['one'],0]);t.mock.timers.reset();}
 const p=page(t,{fails:true});void p.press();await p.after(150);void p.press();assert.deepEqual([p.chosen.length,p.pulls],[2,1]);
 p.here=structuredClone(p.there);p.freshness.pulled(Date.now());await p.after(50);assert.equal(p.opened,'two');
});
test('a pull asked for before the page was shown does not count',t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:START});const f=new m.Freshness(),asked=Date.now();t.mock.timers.tick(1000);f.shown();f.pulled(asked);assert.equal(f.fresh(),false);f.pulled(Date.now());assert.equal(f.fresh(),true);
});
test('a press, a key or typing counts as touching the task',()=>{
 for(const kind of['pointerdown','keydown','input',null]){const document=globalThis.document=new EventTarget();const touched=m.touches();if(kind)document.dispatchEvent(new Event(kind));assert.equal(touched(),kind!==null);}
 delete globalThis.document;
});
