// A save copies, checks and compares far less than it did (src/copy-record.ts, src/app/state.ts commit), and nothing else changes: what is
// stored is what was made, nothing that fails a check can be stored, and what a save did not touch stays the very same record. The real
// commit queue and device store over a fake IndexedDB; invented workspaces. SAVES and EDITS set how many of each.
import{test}from'node:test';import assert from'node:assert/strict';import{build}from'esbuild';import{readFile}from'node:fs/promises';
import{largeWorkspace,randomly,variedWorkspace}from'./helpers/large-workspace.mjs';
const result=await build({stdin:{contents:`export * from './src/app/state';export {local as held} from './src/app/state';export {workspace,validate,upgradeWorkspaceEdit,upgradeWorkspace,newTask} from './src/model';export {read,write,equalRecord} from './src/storage';export {copyRecord,keepUnchanged} from './src/copy-record';export {CompletionRevisions} from './src/completion';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},
 define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64')),'globalThis.TASKANDEYE_BETA':'true'},bundle:true,write:false,format:'esm',platform:'node',loader:{'.css':'empty'},
 plugins:[{name:'no-core',setup(b){b.onResolve({filter:/\/core$/},()=>({path:'core',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const loadCore=async()=>({});',loader:'js'}));}}]});
const m=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
const SAVES=Number(process.env.SAVES??300),EDITS=Number(process.env.EDITS??80),data=new Map();let opening=0;globalThis.IDBKeyRange={bound(){return null;}};
globalThis.indexedDB={open(){const r={};setTimeout(()=>{r.result={close(){},transaction(){const tx={},puts=[];let pending=0,over=false;
 const ask=run=>{const q={};pending++;setTimeout(()=>{if(over)return;q.result=run();q.onsuccess?.();if(!--pending)setTimeout(()=>{if(over||pending)return;over=true;for(const put of puts)put();tx.oncomplete?.();});});return q;};
 tx.abort=()=>{over=true;setTimeout(()=>tx.onabort?.());};tx.objectStore=()=>({get:k=>ask(()=>structuredClone(data.get(k))),getAllKeys:()=>ask(()=>[]),getAll:()=>ask(()=>[]),delete:k=>ask(()=>{puts.push(()=>data.delete(k));}),put(v,k){const copy=structuredClone(v);return ask(()=>{puts.push(()=>data.set(k,copy));});}});return tx;}};r.onsuccess?.();},opening);return r;}};
const frozen=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x);Object.values(x).forEach(frozen);}return x;},NOW=Date.UTC(2026,11,24,20);
const stored=w=>m.upgradeWorkspace(w),objects=x=>{const all=new Set(),walk=v=>{if(v&&typeof v==='object'&&!all.has(v)){all.add(v);Object.values(v).forEach(walk);}};walk(x);return all;};
// One change by chance, as a gesture makes it, sound or not.
const CHANGES=[(w,r)=>{w.tasks[r(w.tasks.length)].title='Renamed '+r(99);},(w,r)=>{w.tasks[r(w.tasks.length)].state='done';},(w,r)=>{w.tasks.push(m.newTask('Added '+r(99),null,w));},w=>{w.tasks.reverse();},(w,r)=>{w.messages=[...w.messages??[],{id:'new'+r(9999),taskId:w.tasks[0].id,author:'local',model:null,createdAt:NOW,text:'Said',replyTo:null}];},
 (w,r)=>{w.messages?.splice(r(5),1);},(w,r)=>{w.drafts=[{id:'d'+r(99),taskId:w.tasks[0].id,text:'Half a thought',replyTo:null}];},(w,r)=>{w.tasks[r(w.tasks.length)].bodyEnergy=1+r(9);},w=>{w.energy={at:NOW,session:NOW};},()=>{},(w,r)=>{delete w.tasks[r(w.tasks.length)].tags;},
 (w,r)=>{w.tasks[r(w.tasks.length)].title='';},(w,r)=>{w.tasks[r(w.tasks.length)].parent=7;},w=>{w.tasks[1].id=w.tasks[0].id;},w=>{w.tasks[0].priority='01';},w=>{w.requiredFeatures=['no-such-thing'];},(w,r)=>{w.tasks[r(w.tasks.length)].due=-1;},w=>{w.priorityPolicy='other';}];
test('a copy is equal and wholly separate, whatever it holds',()=>{
 for(const x of [stored(largeWorkspace(m.workspace('empty'),{tasks:80,messages:200,now:NOW})),{a:undefined,b:[null,NaN,-0,''],c:{d:{}}},[1,,3],new Date(NOW),{at:new Map([[1,{b:2}]])},JSON.parse('{"__proto__":{"x":1},"y":2}'),null,'text',7]){
  const copy=m.copyRecord(frozen(x));assert.deepStrictEqual(copy,structuredClone(x));const was=objects(x);for(const o of objects(copy))assert.ok(!was.has(o));
 }
 assert.throws(()=>m.copyRecord({f(){}}),{name:'DataCloneError'});assert.equal(({}).x,undefined);
});
test('an edit is taken, upgraded or refused exactly as by the long way, and what it left alone is the same record',()=>{
 let taken=0,refused=0;const random=randomly(41);
 for(let seed=1;seed<=EDITS;seed++){
  const before=frozen(stored(variedWorkspace(m.workspace('empty'),seed%40+1,NOW).w)),edit=m.copyRecord(before);for(let i=0;i<=random(2);i++)CHANGES[random(CHANGES.length)](edit,random);
  const run=f=>{try{return{w:f()};}catch(e){return{no:e.message};}},long=run(()=>m.upgradeWorkspaceEdit(before,structuredClone(edit))),own=structuredClone(edit),quick=run(()=>m.upgradeWorkspaceEdit(before,own,false,true));
  assert.deepStrictEqual(quick,long,`seed ${seed}`);if(long.no){refused++;continue;}taken++;
  const kept=m.keepUnchanged(before,frozen(quick.w),m.equalRecord);assert.deepStrictEqual(kept,long.w);
  for(const t of kept.tasks){const old=before.tasks.find(o=>o.id===t.id);if(old&&m.equalRecord(old,t))assert.equal(t,old);}
  const a=new m.CompletionRevisions(),b=new m.CompletionRevisions();a.publish(before,long.w);b.publish(before,kept);for(const t of long.w.tasks.slice(0,5)){assert.equal(b.editToken(long.w,t.id),a.editToken(long.w,t.id));assert.equal(b.token(long.w,t.id),a.token(long.w,t.id));}
 }
 assert.ok(taken>EDITS/4&&refused>EDITS/4,`${taken} taken, ${refused} refused`);
});
test('hundreds of saves: what is stored is what is held, nothing unsound is stored, and nothing held is changed in place',async()=>{
 data.clear();await m.write({workspace:stored(largeWorkspace(m.workspace('empty'),{tasks:20,messages:30,now:NOW})),dirty:false,syncVersion:0,syncBound:false,generation:0});await m.loadState();
 const random=randomly(97);let made=0,refused=0;
 for(let i=0;i<SAVES;i++){
  // Any change made in place to what is held, or to what a save shares with it, throws.
  const held=frozen(m.held),before=JSON.stringify(held.workspace),edits=Array.from({length:1+random(2)},()=>CHANGES[random(CHANGES.length)]);let want;
  const saved=await m.commit(c=>{for(const edit of edits)edit(c.workspace,random);want=structuredClone(c.workspace);return{...c,dirty:true};},!random(3)).then(s=>s,()=>null);
  assert.equal(JSON.stringify(held.workspace),before);
  if(!saved){refused++;assert.equal(m.held.workspace,held.workspace,'a refused change is not held either');continue;}
  made++;const on=data.get('active').workspace;assert.deepStrictEqual(on,structuredClone(m.held.workspace));assert.deepStrictEqual(m.validate(on),on);
  // The change itself is there, but for the times the save puts on what was edited and the features it declares.
  const bare=w=>({...w,requiredFeatures:0,tasks:w.tasks.map(({edited:_,...t})=>t)});assert.deepStrictEqual(bare(on),bare(want));
  if(!random(20)){saved.workspace.tasks[0].title='Changed by who asked';assert.notEqual(m.held.workspace.tasks[0].title,'Changed by who asked');}
 }
 assert.ok(made>SAVES/5&&refused>SAVES/5,`${made} made, ${refused} refused`);
});
test('a record someone still holds and spoils while the storage opens is checked as it is written, and refused',async()=>{
 const was=structuredClone(data.get('active'));let mine;opening=30;
 const saving=m.commit(c=>{mine=c.workspace.tasks[0];mine.title='Sound';return{...c,dirty:true};});await new Promise(r=>setTimeout(r,10));mine.parent=7;await assert.rejects(saving);opening=0;
 assert.deepStrictEqual(data.get('active'),was);
});
