import{test}from'node:test';import assert from'node:assert/strict';import{build}from'esbuild';import{readFile}from'node:fs/promises';
const define={TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))};
const h=globalThis.outlineHarness={db:null,failDraft:false,failCommit:false,native:false,notices:[],commits:[],slow:0};
// Every device-store write is held h.slow ms, as on a loaded iPhone or Safari.
h.slowStore=()=>h.slow&&new Promise(r=>setTimeout(r,h.slow));
const stubs={
undo:`export const undoNotice=()=>{},recordDiscard=()=>{};`,
 state:`export let local;export let workspaceView='view';export const outlineMode=()=>'not-completed',searchQuery='';export let selected=null;export let taskEditorSaving=false;export const completionIntent=null,taskLifecycleIntent=null,saveFailure=null,retrySave=async()=>{},isReplaced=()=>false,taskEditDisplay=new Map();export let pendingWrites=0,saveQueue=Promise.resolve();export const holdWrites=until=>{pendingWrites=1;saveQueue=until.then(()=>{pendingWrites=0;});};export const taskEditToken=()=>'';export const render=()=>globalThis.outlineHarness.render(),backgroundRender=render;export const core=null,ringRender=()=>{};export const resetSearchView=()=>{};export const setTaskEditorSaving=v=>taskEditorSaving=v;export const requireWorkspaceView=v=>{if(v!==workspaceView)throw Error('stale view')};export const selectTask=id=>selected=id;export const setup=w=>{local={workspace:w,generation:0};selected=null};export async function commit(fn,publish,options){const h=globalThis.outlineHarness;h.commits.push(options);await h.slowStore();const candidate=fn(structuredClone(local));if(h.failCommit){h.failCommit=false;throw Error('injected atomic save failure')}if(options.taskEdit){if((h.db?.generation??0)!==options.taskEdit.expected)throw Error('CAS conflict');h.db={...structuredClone(options.taskEdit.value),generation:options.taskEdit.expected+1}}local=candidate;return candidate;}`,
 storage:`export class SaveConflict extends Error{};export const readTaskEditRecord=async()=>structuredClone(globalThis.outlineHarness.db);export async function writeTaskEditRecord(scope,value,expected){const h=globalThis.outlineHarness;await h.slowStore();if(h.failDraft){h.failDraft=false;throw Error('injected draft failure')}if((h.db?.generation??0)!==expected)throw Error('CAS conflict');h.db={...structuredClone(value),generation:expected+1};return expected+1}`,
 dom:`export class NeedsFirst extends Error{};export let noticeVersion=0;export const message=s=>globalThis.outlineHarness.notices.push(s);export const error=e=>message(e.message);export const downloadJson=()=>{};export const listen=(e,type,f)=>e.addEventListener?.(type,f);`,
 outline:`import{local}from'state';export const refreshBreadcrumb=()=>{};export const refreshSearch=()=>{};export const outlineRowsShown=()=>new Set(local.workspace.tasks.map(t=>t.id));export const treeRows=()=>document.querySelector('nav[aria-label="Task outline"]').querySelectorAll('[data-task]');`,
 'native-owner':`export const inNativeMode=()=>globalThis.outlineHarness.native;export const nativeNodeHead=()=>'';export const submitNativeCommand=()=>{throw Error('unexpected native command')};`,
 'native-control':`export const submitNativeControl=()=>{throw Error('unexpected native create')};export const moveNativeTask=async(id,to)=>globalThis.outlineHarness.moves.push([id,to]);`,
 ui:`export const revealDetails=e=>e.revealed=true;export const pinTaskHeading=()=>{},fitTaskHeading=()=>{},taskPane=()=>null,conversationPane=()=>null,taskScroller=()=>null;`,
 'native-sidebar':`export const showPhonePane=()=>{};`
};
const result=await build({stdin:{contents:`export * from './src/app/outline-create';export * from './src/app/task-editor';export {setup,holdWrites,local as currentState} from './src/app/state';export {workspace,newTask} from './src/model';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},define,bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture-boundaries',setup(b){b.onResolve({filter:/.*/},args=>{const name=args.path.split('/').at(-1);if(stubs[name]!==undefined)return{path:name,namespace:'fixture'};});b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:stubs[args.path],loader:'js'}));}}]});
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
test('real capture pipeline: focus, exact draft text, persisted position, failure/retry, ordinary Notes and reload',async()=>{
 const first=reset();await api.prepareCaptureRecord(null);const opening=send(first,'Enter');assert.ok(title());assert.equal(document.activeElement,title());await opening;assert.equal(api.currentState.workspace.tasks.length,2);
 await input('日本語 e\u0301');const id=api.captureRecord().draft.taskId;
 await send(title(),'Tab');assert.equal(api.captureRecord().draft.parent,'a');assert.equal(document.activeElement,title());assert.equal(h.db.capture.outlineBirth.to.parent,'a');
 await send(title(),'Tab',{shiftKey:true});assert.equal(api.captureRecord().draft.parent,null);assert.equal(api.captureRecord().draft.title,'日本語 e\u0301');
 h.failCommit=true;await document.getElementById('outline-birth-edit').onclick();await new Promise(r=>setTimeout(r,5));assert.equal(api.currentState.workspace.tasks.length,2);assert.equal(h.db.capture.title,'日本語 e\u0301');assert.ok(h.notices.includes('injected atomic save failure'));
 await document.getElementById('outline-birth-edit').onclick();await new Promise(r=>setTimeout(r,5));assert.equal(api.currentState.workspace.tasks.find(t=>t.id===id).title,'日本語 e\u0301');assert.equal(api.currentState.workspace.tasks[1].id,id);assert.equal(document.activeElement,outside);assert.equal(main.querySelector('#outline-birth'),null);assert.equal(h.db.capture,undefined);assert.ok(h.commits.at(-1).taskEdit.expected>0);
 main.querySelector('#outline-birth')?.remove();const scope=api.taskEditScope();api.reloadTaskEditScope(scope);await api.prepareCaptureRecord(null);mount();assert.equal(api.captureRecord().draft.title,'');
});
test('detail fields, IME, modifiers and modal dialogs do not create or reparent; Escape permits Tab escape',async()=>{
 const first=reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);
 for(const [key,extra]of[['Enter',{isComposing:true}],['Tab',{keyCode:229}],['Enter',{ctrlKey:true}],['Enter',{repeat:true}]])assert.equal((await send(first,key,extra)).defaultPrevented,false);
 h.dialog=true;assert.equal((await send(first,'Enter')).defaultPrevented,false);h.dialog=false;
 assert.equal((await send(outside,'Enter')).defaultPrevented,false);assert.equal((await send(outside,'Tab')).defaultPrevented,false);
 await send(first,'Escape');assert.equal((await send(first,'Tab')).defaultPrevented,false);assert.equal(api.currentState.workspace.tasks.length,2);
});
test('draft storage failure preserves typed bytes and stable identity; retry and reload restore main-pane draft',async()=>{
 const first=reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);await send(first,'Enter');const id=api.captureRecord().draft.taskId;h.failDraft=true;await input('  unsaved 日本語  ');assert.equal(api.captureRecord().draft.title,'  unsaved 日本語  ');assert.match(api.captureRecord().problem,/injected draft failure/);
 document.getElementById('outline-birth-retry').onclick();await new Promise(r=>setTimeout(r,5));assert.equal(h.db.capture.title,'  unsaved 日本語  ');
 main.querySelector('#outline-birth').remove();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);mount();assert.equal(title().value,'  unsaved 日本語  ');assert.equal(api.captureRecord().draft.taskId,id);
});
test('native sibling creation refuses with no persistent placeholder; native moves use the existing gate',async()=>{
 const first=reset();api.reloadTaskEditScope(api.taskEditScope());h.native=true;await send(first,'Enter');assert.equal(h.db,null);assert.equal(api.currentState.workspace.tasks.length,2);assert.match(h.notices.at(-1),/cannot yet save its position atomically/);
 const second=nav.children.find(n=>n.dataset.task==='b');assert.equal((await send(second,'Tab')).defaultPrevented,false);assert.deepEqual(h.moves,[],'Tab on a row only moves focus (WCAG 2.1.2)');await send(second,']',{code:'BracketRight',altKey:true});assert.deepEqual(h.moves,[['b',{kind:'parent',parent:'a'}]]);
});
test('moving an existing branch retains its children through indent and outdent',async()=>{
 const first=reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);api.currentState.workspace.tasks.push({...api.newTask('Child','b'),id:'bb'});
 const second=nav.children.find(n=>n.dataset.task==='b');assert.equal((await send(second,'Tab')).defaultPrevented,false);assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='b').parent,null);await send(second,']',{code:'BracketRight',altKey:true});assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='b').parent,'a');assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='bb').parent,'b');
 assert.equal((await send(second,'Tab',{shiftKey:true})).defaultPrevented,false);assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='b').parent,'a');await send(second,'[',{code:'BracketLeft',altKey:true});assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='b').parent,null);assert.deepEqual(api.currentState.workspace.tasks.filter(t=>t.parent===null).map(t=>t.id),['a','b']);assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='bb').parent,'b');
});
test('beta new row title: Enter saves and opens the task at its message box; Shift+Enter saves and starts the next sibling',async()=>{
 globalThis.TASKANDEYE_BETA=true;const render=h.render,composer=new Node('textarea','message-draft');
 h.render=()=>{render();if(!api.outlineDraftPanel())main.append(composer);};
 try{
  for(const extra of[{},{metaKey:true},{ctrlKey:true}]){
   const first=reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);await send(first,'Enter');await input('Opened task');const id=api.captureRecord().draft.taskId;
   await send(title(),'Enter',extra);
   assert.equal(api.currentState.workspace.tasks.find(t=>t.id===id).title,'Opened task');assert.equal(document.activeElement,composer);assert.equal(main.querySelector('#outline-birth'),null);assert.equal(h.db.capture,undefined);
  }
  const first=reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);await send(first,'Enter');await input('First of two');const id=api.captureRecord().draft.taskId;
  await send(title(),'Enter',{shiftKey:true});
  assert.equal(api.currentState.workspace.tasks.find(t=>t.id===id).title,'First of two');assert.equal(document.activeElement,title());assert.equal(title().value,'');assert.deepEqual(h.db.capture.outlineBirth.to,{kind:'after',sibling:id});
 }finally{h.render=render;delete globalThis.TASKANDEYE_BETA;}
});
test('the main-pane sibling draft focuses Title without changing the outline and commits after the selected subtree',async()=>{
 const first=reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);api.currentState.workspace.tasks.splice(1,0,{...api.newTask('Child','a'),id:'aa'});const child=new Node('button');child.dataset={task:'aa',outlineTask:'aa'};first.after(child);mount();
 const rows=[...nav.children],tasks=structuredClone(api.currentState.workspace.tasks);await send(first,'Enter');assert.equal(main.querySelector('#outline-birth').parentElement,main);assert.equal(nav.querySelector('#outline-birth'),null);assert.deepEqual(nav.children,rows);assert.deepEqual(api.currentState.workspace.tasks,tasks);assert.equal(document.activeElement,title());await input('New sibling');const id=api.captureRecord().draft.taskId;await document.getElementById('outline-birth-edit').onclick();await new Promise(r=>setTimeout(r,5));assert.deepEqual(api.currentState.workspace.tasks.map(t=>t.id),['a','aa',id,'b']);assert.equal(api.currentState.workspace.tasks.find(t=>t.id===id).parent,null);assert.equal(api.currentState.workspace.tasks.find(t=>t.id==='aa').parent,'a');
});
test('typing a draft while a background workspace write is in flight stores the text without a refusal',async()=>{
 const first=reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);await send(first,'Enter');
 let release;api.holdWrites(new Promise(r=>release=r));await input('Typed during the sync');const notes=document.getElementById('edit-context');notes.value='Notes during the sync';notes.oninput();await new Promise(r=>setTimeout(r,5));
 assert.deepEqual(h.notices,[]);assert.deepEqual([h.db.capture.title,h.db.capture.context],['Typed during the sync','Notes during the sync']);release();await new Promise(r=>setTimeout(r,5));
});
test('row moves pressed while a background workspace write is in flight all happen, in order, and say nothing',async()=>{
 reset();api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);const second=nav.children.find(n=>n.dataset.task==='b'),parent=()=>api.currentState.workspace.tasks.find(t=>t.id==='b').parent;
 let release;api.holdWrites(new Promise(r=>release=r));
 for(const code of['BracketRight','BracketLeft','BracketRight'])await send(second,'x',{code,altKey:true});
 assert.equal(parent(),null,'waits for the write');release();await new Promise(r=>setTimeout(r,80));
 assert.equal(parent(),'a','the third press counts too');assert.deepEqual(h.notices,[]);
});
test('beta, slow device store: Enter on a row while the previous Enter is still saving waits, then keeps the text left in the new row and starts below the row',async()=>{
 globalThis.TASKANDEYE_BETA=true;
 try{
  const first=reset(),second=nav.children.find(n=>n.dataset.task==='b');api.reloadTaskEditScope(api.taskEditScope());await api.prepareCaptureRecord(null);h.slow=100;
  await send(first,'Enter');await input('Invented left behind');await send(second,'Enter');
  for(let i=0;i<150&&api.captureRecord().draft?.outlineBirth?.to?.sibling!=='b';i++)await new Promise(r=>setTimeout(r,20));
  assert.deepEqual(h.notices,['Draft saved as a task: Invented left behind']);assert.deepEqual(api.currentState.workspace.tasks.map(t=>t.title),['First','Invented left behind','Second']);
  assert.deepEqual(api.captureRecord().draft.outlineBirth.to,{kind:'after',sibling:'b'},'the row Enter took effect');assert.equal(document.activeElement,title());assert.equal(title().value,'');
 }finally{delete globalThis.TASKANDEYE_BETA;}
});
