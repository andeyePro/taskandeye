import{test}from'node:test';
import assert from'node:assert/strict';
import{build}from'esbuild';
import{readFile}from'node:fs/promises';
// Minimal DOM: just enough for the two modules under test.
class El{constructor(t){this.tag=t;this.children=[];this.attrs={};this.listeners={};this.className='';this.textContent='';this.dataset={};}
 append(...c){this.children.push(...c);for(const x of c)if(typeof x==='object')x.parent=this;}
 replaceChildren(...c){this.children=[];this.append(...c);}
 setAttribute(k,v){this.attrs[k]=v;}removeAttribute(k){delete this.attrs[k];}focus(){El.focused=this;}
 // The first module to listen is dom.ts; storage-failure.ts bundles its own copy, which must not replace it.
 addEventListener(k,f){this.listeners[k]??=f;}
 getClientRects(){return[];}
 all(){return[this,...this.children.flatMap(c=>c.all?c.all():[])];}
 contains(n){return this.all().includes(n);}}
const notice=new El('p'),app=new El('div');
const docListeners={};
globalThis.document={querySelector:s=>s==='#notice'?notice:app,createElement:t=>new El(t)};
globalThis.addEventListener=(k,f)=>{docListeners[k]??=f;};
globalThis.DOMException=globalThis.DOMException;
let reduced=false;globalThis.matchMedia=()=>({matches:reduced});
globalThis.location={reload(){globalThis.reloaded=true;}};
const timers=[];globalThis.setTimeout=(f,ms)=>{timers.push({f,ms});return timers.length;};globalThis.clearTimeout=id=>{if(timers[id-1])timers[id-1].f=null;};
const out=async f=>{const r=await build({entryPoints:[new URL('../src/app/'+f,import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'neutral',target:'es2022'});return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));};
const dom=await out('dom.ts'),sf=await out('storage-failure.ts');
const text=n=>n.all().map(x=>x.textContent).join('|');
test('technical errors become plain sentences with the raw text behind a disclosure',()=>{
 const p=dom.plainError(new DOMException('The operation is insecure.','SecurityError'));assert.match(p.message,/blocking this site from saving/);assert.match(p.detail,/insecure/);
 assert.match(dom.plainError(new TypeError("Failed to execute 'writeText' on 'Clipboard': Write permission denied.")).message,/copy that/);
 assert.match(dom.plainError(new DOMException('full','QuotaExceededError')).message,/no room left/);
 assert.match(dom.plainError(new TypeError('x is not a function')).message,/Something went wrong/);
 assert.deepEqual(dom.plainError(new Error('This task is unavailable.')),{message:'This task is unavailable.'});
 for(const raw of ['{"error":{"code":"E_CONFLICT","details":{"reason":"stale_version"}}}','[{"id":"x"}]','Invalid record {"taskId":"a"}','Task 3f2b1c4d-1a2b-4c3d-8e9f-0a1b2c3d4e5f is missing','x'.repeat(301)]){
  const p=dom.plainError(new Error(raw));assert.match(p.message,/^Something went wrong\./,raw);assert.equal(p.detail,raw);
 }
 dom.error(new DOMException('The operation is insecure.','SecurityError'));assert.ok(notice.all().some(x=>x.tag==='details'));assert.match(text(notice),/The operation is insecure/);
});
test('a notice with an action (Undo) shows it before × and leaves after its own time, as a bar rather than a pill',()=>{
 timers.length=0;reduced=true;const beta=globalThis.TASKANDEYE_BETA;globalThis.TASKANDEYE_BETA=true;
 const actions=new El('div');dom.message('Completed 2 tasks.',{actions,ms:10000});globalThis.TASKANDEYE_BETA=beta;
 assert.deepEqual(notice.children.map(c=>c.tag),['span','div','button']);assert.equal(notice.children[1],actions);assert.equal(notice.children[0].className,'');
 const t=timers.at(-1);assert.equal(t.ms,10000);t.f();assert.equal(notice.children.length,0);
});
test('a newer notice is not removed by an older notice timer',()=>{
 timers.length=0;reduced=true;dom.message('First done.');const first=timers.at(-1);dom.message('Second done.');first.f?.();assert.match(text(notice),/Second done/);
});
test('a success timer never clears content another module wrote into the notice',()=>{
 for(const motion of [true,false]){
  timers.length=0;reduced=motion;dom.message('Task is saved.');const timer=timers.at(-1);
  const prompt=new El('span');prompt.textContent='All steps are done.';notice.replaceChildren(prompt);
  timer.f();timers.at(-1)?.f?.();assert.equal(notice.children[0],prompt);assert.equal('data-leaving' in notice.attrs,false);
 }
 timers.length=0;reduced=false;dom.message('Task is saved.');timers.at(-1).f();
 const prompt=new El('span');notice.replaceChildren(prompt);timers.at(-1).f();
 assert.equal(notice.children[0],prompt,'a write during the fade survives it');assert.equal('data-leaving' in notice.attrs,false,'and is not left invisible');
});
test('a notice waits while pointed at and starts its 4 s again on leaving (walk-through 2, M-c: a tap must not keep it for minutes)',()=>{
 timers.length=0;reduced=true;dom.message('Task completed.');notice.listeners.pointermove({pointerType:'touch'});assert.notEqual(timers.at(-1).f,null,'a touch does not hold it');notice.listeners.pointermove({pointerType:'mouse'});assert.equal(timers.at(-1).f,null,'paused while pointed at');
 notice.listeners.mouseleave();const again=timers.at(-1);assert.equal(again.ms,4000);again.f();assert.equal(notice.children.length,0,'gone 4 s after leaving');
 dom.message('Share link could not be copied.');notice.listeners.mouseleave();assert.equal(notice.children.length,2,'an error never starts a timer');
});
test('round 5, M3: the beta only announces a success the screen already shows; other notices still show',()=>{
 timers.length=0;reduced=true;globalThis.TASKANDEYE_BETA=true;
 try{
  dom.message('Task saved on this device.');assert.equal(notice.children.length,1,'no dismiss button');assert.equal(notice.children[0].className,'notice-quiet');timers.at(-1).f();assert.equal(notice.children.length,0,'leaves like any success');
  for(const done of ['Task deleted.','Task abandoned.','Branch archived.','Branch restored.']){dom.message(done);assert.equal(notice.children[0].className,'notice-quiet',`${done} (round 6, N2: the row going says it)`);}
  dom.message('Set aside for an hour.');assert.equal(notice.children[0].className,'notice-pill');
  dom.message('Task could not be saved.');assert.equal(notice.children[0].className,'notice-problem');
 }finally{delete globalThis.TASKANDEYE_BETA;dom.message('');}
});
test('a notice that carries an action is never quiet: an Undo offered for a success the screen shows must still show',()=>{
 timers.length=0;reduced=true;globalThis.TASKANDEYE_BETA=true;
 try{
  const actions=new El('div');dom.message('Task abandoned.',{actions});
  assert.ok(notice.children.includes(actions),'the Undo is in the notice');assert.notEqual(notice.children[0].className,'notice-quiet');
 }finally{delete globalThis.TASKANDEYE_BETA;dom.message('');}
});
test('a page change clears a notice, an error too, once the person has done something since it showed; prompts stay',()=>{
 timers.length=0;reduced=true;dom.message('Kept.');dom.leavePage();assert.match(text(notice),/Kept/,'the change that came with the notice keeps it');
 docListeners.pointerdown();dom.leavePage();assert.equal(notice.children.length,0,'the next page after a tap clears it');
 dom.message('Something could not be saved.');dom.leavePage();assert.equal(notice.children.length,2,'an error stays through the change that came with it');
 docListeners.keydown();dom.leavePage();assert.equal(notice.children.length,0,'audit 2026-11-07: an error goes when the person moves to another task');
 dom.message('Saved.');const prompt=new El('span');notice.replaceChildren(prompt);docListeners.pointerdown();dom.leavePage();assert.equal(notice.children[0],prompt,'a prompt another module wrote stays');
});
test('storage failure screen explains causes, offers Try again and keeps the raw error',()=>{
 sf.showStorageFailure(app,new DOMException('The operation is insecure.','SecurityError'));
 const t=text(app);for(const w of['private','blocking site data'.split(' ')[0],'disk is full','Try again','Nothing has been deleted','insecure'])assert.match(t,new RegExp(w,'i'));
 assert.equal(app.children[0].attrs.role,'alert');
 app.all().find(x=>x.tag==='button').onclick();assert.equal(globalThis.reloaded,true);
});
