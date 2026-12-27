import{test}from'node:test';import assert from'node:assert/strict';import{build}from'esbuild';import{readFile}from'node:fs/promises';
// A draft a test leaves unstored is tried again every 15 seconds, for ever: that must not keep this file running.
const later=setTimeout;globalThis.setTimeout=(f,ms,...a)=>{const t=later(f,ms,...a);if(ms>10000)t.unref();return t;};
const define={TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))};
const h=globalThis.outlineHarness={db:null,failDraft:false,failCommit:false,native:false,notices:[],commits:[],slow:0};
// Every device-store write is held h.slow ms, as on a loaded iPhone or Safari.
h.slowStore=()=>h.slow&&new Promise(r=>setTimeout(r,h.slow));
const stubs={
undo:`export const undoNotice=()=>{},recordDiscard=()=>{};`,
 state:`export let local;export let workspaceView='view';export const outlineMode=()=>'not-completed',searchQuery='';export let selected=null;export let taskEditorSaving=false;export const completionIntent=null,taskLifecycleIntent=null,saveFailure=null,retrySave=async()=>{},isReplaced=()=>false,taskEditDisplay=new Map();export let pendingWrites=0,saveQueue=Promise.resolve();export const holdWrites=until=>{pendingWrites=1;saveQueue=until.then(()=>{pendingWrites=0;});};export const taskEditToken=()=>'';export const render=()=>globalThis.outlineHarness.render(),backgroundRender=render;export const core=null,ringRender=()=>{};export const resetSearchView=()=>{};export const setTaskEditorSaving=v=>taskEditorSaving=v;export const requireWorkspaceView=v=>{if(v!==workspaceView)throw Error('stale view')};export const selectTask=id=>selected=id;export const setup=w=>{local={workspace:w,generation:0};selected=null};export async function commit(fn,publish,options){const h=globalThis.outlineHarness;h.commits.push(options);await h.slowStore();const candidate=fn(structuredClone(local));if(h.failCommit){h.failCommit=false;throw Error('injected atomic save failure')}if(options.taskEdit){if((h.db?.generation??0)!==options.taskEdit.expected)throw Error('CAS conflict');h.db={...structuredClone(options.taskEdit.value),generation:options.taskEdit.expected+1}}local=candidate;return candidate;}`,
 storage:`export class SaveConflict extends Error{};export const readTaskEditRecord=async()=>structuredClone(globalThis.outlineHarness.db);export async function writeTaskEditRecord(scope,value,expected){const h=globalThis.outlineHarness;await h.slowStore();if(h.failDraft){h.failDraft=false;throw Error('injected draft failure')}if((h.db?.generation??0)!==expected)throw Error('CAS conflict');h.db={...structuredClone(value),generation:expected+1};return expected+1}`,
 dom:`export class NeedsFirst extends Error{};export let noticeVersion=0;export const message=s=>globalThis.outlineHarness.notices.push(s);export const error=e=>message(e.message);export const downloadJson=()=>{};export const listen=(e,type,f)=>e.addEventListener?.(type,f);`,
 outline:`import{local}from'state';export const refreshBreadcrumb=()=>{};export const refreshSearch=()=>{},listSoon=()=>{};export const outlineRowsShown=()=>new Set(local.workspace.tasks.map(t=>t.id));export const treeRows=()=>document.querySelector('nav[aria-label="Task outline"]').querySelectorAll('[data-task]');`,
 'native-owner':`export const inNativeMode=()=>globalThis.outlineHarness.native;export const nativeNodeHead=()=>'';export const submitNativeCommand=()=>{throw Error('unexpected native command')};`,
 'native-control':`export const submitNativeControl=()=>{throw Error('unexpected native create')};export const moveNativeTask=async(id,to)=>globalThis.outlineHarness.moves.push([id,to]);`,
 ui:`export const revealDetails=e=>e.revealed=true;export const pinTaskHeading=()=>{},fitTaskHeading=()=>{},taskPane=()=>null,conversationPane=()=>null,taskScroller=()=>null;`,
 'row-naming':`export const treeView=()=>true,bindNaming=()=>{},nameBelow=()=>{},readyRow=()=>{};`,
 'native-sidebar':`export const showPhonePane=()=>{};`
};
const result=await build({stdin:{contents:`export * from './src/app/outline-create';export * from './src/app/task-editor';export {setup,holdWrites,local as currentState} from './src/app/state';export {workspace,newTask} from './src/model';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},define,bundle:true,write:false,loader:{'.css':'empty'},format:'esm',platform:'node',plugins:[{name:'fixture-boundaries',setup(b){b.onResolve({filter:/.*/},args=>{const name=args.path.split('/').at(-1);if(stubs[name]!==undefined)return{path:name,namespace:'fixture'};});b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:stubs[args.path],loader:'js'}));}}]});
const api=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
class Node{
 constructor(tag='div',id=''){this.tag=tag;this.id=id;this.children=[];this.dataset={};this.attrs={};this.handlers=[];this.value='';this.disabled=false;this.isConnected=true;this.classList={toggle:()=>{}};}
 setAttribute(k,v){this.attrs[k]=v;}getAttribute(k){return this.attrs[k]??null;}
 append(node){node.remove();this.children.push(node);node.parentElement=this;node.isConnected=true;}
 after(node){const p=this.parentElement;node.remove();p.children.splice(p.children.indexOf(this)+1,0,node);node.parentElement=p;node.isConnected=true;}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null;this.isConnected=false;}
 focus(){document.activeElement=this;}
 matches(s){return s==='[data-task]'?!!this.dataset.task:s==='[data-outline-task]'?!!this.dataset.outlineTask:s==='textarea'?this.tag==='textarea':s==='[role="status"]'?this.attrs.role==='status':s==='.task-title'?this.attrs.class?.split(' ').includes('task-title'):s.startsWith('#')?this.id===s.slice(1):false;}
 querySelectorAll(s){return this.children.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)]);}
 querySelector(s){return this.querySelectorAll(s)[0]??null;}
 addEventListener(name,fn,options){this.handlers.push({name,fn,options});}
 set innerHTML(html){const detach=n=>{n.isConnected=false;n.children.forEach(detach);};this.children.forEach(detach);this.children=[];const stack=[this];for(const m of html.matchAll(/<(\/?)([a-z][a-z0-9-]*)([^>]*)>/g)){if(m[1]){if(stack.at(-1).tag===m[2])stack.pop();continue;}const n=new Node(m[2]);for(const a of m[3].matchAll(/([\w-]+)="([^"]*)"/g)){n.attrs[a[1]]=a[2];if(a[1]==='id')n.id=a[2];if(a[1]==='value')n.value=a[2];if(a[1].startsWith('data-'))n.dataset[a[1].slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=a[2];}stack.at(-1).append(n);if(!['input','br','hr'].includes(n.tag))stack.push(n);}}
}
const root=new Node(),nav=new Node('nav'),main=new Node('section'),outside=new Node('textarea','edit-context');root.append(nav);root.append(main);main.append(outside);
globalThis.document={activeElement:null,createElement:tag=>new Node(tag),querySelector:s=>s==='dialog[open]'?h.dialog?{}:null:s==='nav[aria-label="Task outline"]'?nav:root.querySelector(s),querySelectorAll:s=>root.querySelectorAll(s),getElementById:id=>root.querySelector('#'+id)};
const event=(target,key,extra={})=>({target,key,defaultPrevented:false,isComposing:false,keyCode:0,getModifierState:()=>false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...extra});
const send=async(target,key,extra={})=>{const e=event(target,key,extra);if(nav.querySelectorAll('[data-task]').includes(target))for(const x of nav.handlers)if(!x.options?.signal?.aborted)x.fn(e);if(!e.stopped)target.onkeydown?.(e);await new Promise(r=>setTimeout(r,5));return e;};
const hooks={reveal:()=>{}};
h.render=()=>{const panel=api.outlineDraftPanel();main.innerHTML=panel;if(!panel)main.append(outside);};
const mount=()=>{h.render();api.bindOutlineKeyboard(nav,hooks);};
const title=()=>document.getElementById('edit-title');
const input=async text=>{title().value=text;title().oninput();await new Promise(r=>setTimeout(r,5));};
function reset(){nav.children=[];nav.handlers=[];main.innerHTML='';main.append(outside);h.db=null;h.notices=[];h.failDraft=false;h.failCommit=false;h.native=false;h.dialog=false;h.moves=[];h.slow=0;const w=api.workspace('Invented');w.tasks=[{...api.newTask('First'),id:'a'},{...api.newTask('Second'),id:'b'}];api.setup(w);for(const t of w.tasks){const row=new Node('button');row.dataset={task:t.id,outlineTask:t.id};nav.append(row);}mount();return nav.children[0];}
test('detail fields, IME, modifiers and modal dialogs do not create or reparent; Escape permits Tab escape',async()=>{
 const first=reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);
 for(const [key,extra]of[['Enter',{isComposing:true}],['Tab',{keyCode:229}],['Enter',{ctrlKey:true}],['Enter',{repeat:true}]])assert.equal((await send(first,key,extra)).defaultPrevented,false);
 h.dialog=true;assert.equal((await send(first,'Enter')).defaultPrevented,false);h.dialog=false;
 assert.equal((await send(outside,'Enter')).defaultPrevented,false);assert.equal((await send(outside,'Tab')).defaultPrevented,false);
 await send(first,'Escape');assert.equal((await send(first,'Tab')).defaultPrevented,false);assert.equal(api.currentState.workspace.tasks.length,2);
});
test('moving an existing branch retains its children through indent and outdent',async()=>{
 const first=reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);api.currentState.workspace.tasks.push({...api.newTask('Child','b'),id:'bb'});
 const second=nav.children.find(n=>n.dataset.task==='b');assert.equal((await send(second,'Tab')).defaultPrevented,false);assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='b').parent,null);await send(second,']',{code:'BracketRight',altKey:true});assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='b').parent,'a');assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='bb').parent,'b');
 assert.equal((await send(second,'Tab',{shiftKey:true})).defaultPrevented,false);assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='b').parent,'a');await send(second,'[',{code:'BracketLeft',altKey:true});assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='b').parent,null);assert.deepEqual(api.currentState.workspace.tasks.filter(t=>t.parent===null).map(t=>t.id),['a','b']);assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='bb').parent,'b');
});
test('row moves pressed while a background workspace write is in flight all happen, in order, and say nothing',async()=>{
 reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);const second=nav.children.find(n=>n.dataset.task==='b'),parent=()=>api.currentState.workspace.tasks.find(t=>t.id==='b').parent;
 let release;api.holdWrites(new Promise(r=>release=r));
 for(const code of['BracketRight','BracketLeft','BracketRight'])await send(second,'x',{code,altKey:true});
 assert.equal(parent(),null,'waits for the write');release();await new Promise(r=>setTimeout(r,80));
 assert.equal(parent(),'a','the third press counts too');assert.deepEqual(h.notices,[]);
});
