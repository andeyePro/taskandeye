import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
const kernel=JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'));
const stubs={core:'export const loadCore=async()=>({});',dom:'export const noticeVersion=0,message=()=>{},error=()=>{},on=()=>{},download=()=>{};',outline:'export const refreshBreadcrumb=()=>{},refreshSearch=()=>{},listSoon=()=>{};','native-owner':"export const inNativeMode=()=>false,nativeNodeHead=()=>'',submitNativeCommand=()=>{};",
 'native-control':'export const submitNativeControl=()=>{};','agent-connections':'export const connectedPersonas=()=>[];','newer-build':'export class UpdateNeeded extends Error{}export const needsNewerBuild=()=>false,newerWorkspace=async()=>{};','agent-exchange':'export const agentJournal=()=>null;','draft-recovery':'export const prepareTaskDraftBinding=async()=>null;'};
const {outputFiles}=await build({stdin:{contents:`export * from './src/app/state';export {local as held} from './src/app/state';export {runSync,setHostedLink} from './src/app/sync-account';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},
 define:{TASKANDEYE_LINK_KERNEL_BASE64:kernel,'globalThis.TASKANDEYE_BETA':'true','globalThis.TASKANDEYE_HOSTED':'true'},bundle:true,write:false,format:'esm',platform:'node',logLevel:'error',
 plugins:[{name:'page',setup(b){b.onResolve({filter:/^\.\.?\/(app\/)?[a-z-]+$/},a=>{const name=a.path.split('/').at(-1);return stubs[name]&&/src\/app\/|stdin/.test(a.importer)&&(name!=='agent-exchange'||a.path==='./agent-exchange')||name==='core'?{path:name,namespace:'stub'}:undefined;});b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:stubs[a.path],loader:'js'}));}}]});
let data=new Map();
globalThis.indexedDB={open(){const r={};queueMicrotask(()=>{r.result={close(){},transaction(){const tx={},puts=[];let pending=0;const ask=run=>{const q={};pending++;setImmediate(()=>{q.result=run();q.onsuccess?.();if(--pending===0)setImmediate(()=>{if(pending)return;for(const p of puts)p();tx.oncomplete?.();});});return q;};
 tx.abort=()=>tx.onabort?.();tx.objectStore=()=>({get:k=>ask(()=>structuredClone(data.get(k))),getAll:()=>ask(()=>[]),getAllKeys:()=>ask(()=>[]),delete:k=>ask(()=>{puts.push(()=>data.delete(k));}),put(v,k){const copy=structuredClone(v);return ask(()=>{puts.push(()=>data.set(k,copy));});}});return tx;}};r.onsuccess?.();});return r;}};
globalThis.IDBKeyRange={bound:()=>null};globalThis.BroadcastChannel=undefined;
const kept=new Map();globalThis.localStorage={getItem:k=>kept.get(k)??null,setItem:(k,v)=>void kept.set(k,v),removeItem:k=>void kept.delete(k),key:()=>null,length:0};globalThis.sessionStorage=globalThis.localStorage;
globalThis.document={getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},visibilityState:'visible',activeElement:null};globalThis.location={hash:'',pathname:'/',search:'',origin:'https://example.com'};globalThis.addEventListener??=()=>{};
const code=outputFiles[0].text;let copies=0;
const page=async()=>import('data:text/javascript;base64,'+Buffer.from(code+'\n//'+(++copies)).toString('base64'));
function service(){
 const s={version:0,workspace:null,calls:[]},reply=(status,body)=>new Response(JSON.stringify(body),{status});
 s.request=async(_,init)=>{s.calls.push(init.method);if(init.method==='GET')return reply(200,{version:s.version,workspace:s.workspace,scope:'invented'});
  const put=JSON.parse(init.body);if(put.baseVersion!==s.version)return reply(409,{error:'stale_version',unapplied:true});s.version++;s.workspace=put.workspace;return reply(200,{version:s.version,workspace:s.workspace,scope:'invented'});};
 return s;
}
async function device(s,news){
 const p=await page();await p.loadState();let draws=0;p.setRender(()=>{draws++;});
 p.setHostedLink({scope:'invented',created(){},request:s.request,news:()=>news?.(p)??false});
 return{p,sync:()=>p.runSync('sync','','invented',true,false),add:title=>p.commit(c=>{c.workspace.tasks.push({...structuredClone(c.workspace.tasks[0]),id:crypto.randomUUID(),title});return{...c,dirty:true};}),draws:()=>{const n=draws;draws=0;return n;}};
}
const titles=w=>w.tasks.map(t=>t.title).filter(t=>t.startsWith('Invented')).sort();

test('a receipt changes nothing on screen, so nothing is drawn again; a message on the open task shows as sent',async()=>{
 data=new Map();const s=service(),d=await device(s);
 await d.add('Invented first');await d.sync();await d.add('Invented second');await d.sync();
 await new Promise(r=>setTimeout(r,50));await d.add('Invented third');d.draws();await d.sync();await new Promise(r=>setTimeout(r,50));
 assert.deepEqual([d.p.held.dirty,titles(s.workspace),d.draws()],[false,['Invented first','Invented second','Invented third'],0]);
 const id=d.p.held.workspace.tasks[0].id;d.p.setSelected(id);
 await d.p.commit(c=>{c.workspace.messages=[...c.workspace.messages??[],{id:'invented-message',taskId:id,author:'local',model:null,createdAt:1,text:'Invented words',replyTo:null}];return{...c,dirty:true};});
 await d.sync();assert.equal(d.draws(),1);
});
test('a device that knows another has sent takes that in first, and never sends a copy that must be refused',async()=>{
 data=new Map();const s=service();let heard=0;const d=await device(s,p=>heard>p.held.syncVersion);
 await d.add('Invented first');await d.sync();
 const other=structuredClone(s.workspace);other.tasks.push({...structuredClone(other.tasks[0]),id:crypto.randomUUID(),title:'Invented elsewhere'});s.workspace=other;s.version++;heard=s.version;
 await d.add('Invented here');s.calls.length=0;await d.sync();
 assert.deepEqual(s.calls,['GET'],'one read, and no send on the older copy');
 assert.deepEqual([d.p.held.dirty,d.p.held.outgoing,d.p.held.syncVersion],[true,null,2],'what is this device’s waits, with nothing frozen, so later changes join it');
 assert.deepEqual(titles(d.p.held.workspace),['Invented elsewhere','Invented first','Invented here']);
 await d.sync();assert.deepEqual([s.calls,titles(s.workspace),d.p.held.dirty],[['GET','PUT'],['Invented elsewhere','Invented first','Invented here'],false]);
});
test('what another tab has sent meanwhile is neither sent nor fetched again',async()=>{
 data=new Map();const s=service(),a=await device(s);await a.add('Invented first');await a.sync();
 const b=await device(s);await a.add('Invented second');await b.p.adoptNewerSave();assert.equal(b.p.held.dirty,true);
 await a.sync();s.calls.length=0;await b.sync();
 assert.deepEqual([s.calls,b.p.held.dirty,b.p.held.syncVersion],[[],false,2]);
});
test('a save shares the whole workspaces kept beside the live one, and copies the one it changes',async()=>{
 data=new Map();const s=service(),d=await device(s);await d.add('Invented first');await d.sync();
 const base=d.p.held.base,was=d.p.held.workspace;let given;
 await d.p.commit(c=>{given=c;c.workspace.tasks[0].title='Invented change';return{...c,dirty:true};});
 assert.equal(given.base,base);assert.notEqual(given.workspace,was);assert.notEqual(was.tasks[0].title,'Invented change');assert.notEqual(base.workspace.tasks[0].title,'Invented change');
});
