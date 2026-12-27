import test from 'node:test';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

// Run the actual editor callbacks with disposable storage and a small DOM surface.
// Browser undo/selection semantics are covered by editor-revert-parity-browser.cjs.
const mocks={
 './guide':`export const guideHtml=()=>null;`,
 './state':`const h=globalThis.editorHarness;export const local=h.state,selected='11111111-1111-4111-8111-111111111111',workspaceView='editor-test',searchQuery='',taskEditDisplay=new Map(),completionIntent=null,saveFailure=null,saveQueue=Promise.resolve();export let taskEditorSaving=false;export const setTaskEditorSaving=v=>taskEditorSaving=v,render=()=>h.renders++,backgroundRender=()=>h.renders++,requireWorkspaceView=()=>{},taskEditToken=()=>'',commit=(...args)=>h.commit(...args);`,
 '../storage':`export class SaveConflict extends Error{};export const readTaskEditRecord=async()=>null,writeTaskEditRecord=async(scope,value,generation)=>{const h=globalThis.editorHarness;await h.hold;h.record=structuredClone(value);return generation+1;};`,
 './dom':`export const noticeVersion=0,message=()=>{},error=e=>globalThis.editorHarness.errors.push(e.message);`,
 './outline':`export const refreshBreadcrumb=()=>{},refreshSearch=()=>{},listSoon=()=>{};`,
 './native-owner':`export const inNativeMode=()=>false,nativeNodeHead=()=>'',submitNativeCommand=()=>{throw Error('Unexpected Native command')};`,
 './native-control':`export const submitNativeControl=()=>{throw Error('Unexpected Native control')};`
};
const bundle=await build({stdin:{contents:`export * from './src/app/task-editor';export {workspace,newTask} from './src/model';`,resolveDir:new URL('..',import.meta.url).pathname},bundle:true,write:false,format:'esm',platform:'node',define:{TASKANDEYE_LINK_KERNEL_BASE64:'""'},plugins:[{name:'editor-parity-boundaries',setup(b){b.onResolve({filter:/.*/},args=>args.importer.endsWith('/app/task-editor.ts')&&mocks[args.path]?{path:args.path,namespace:'editor-mock'}:undefined);b.onLoad({filter:/.*/,namespace:'editor-mock'},args=>({contents:mocks[args.path],loader:'js'}));}}]});

function dom(){
 const nodes=new Map(),summary={focus(){this.focused=true;}},actions={insertAdjacentHTML(_position,html){assert.match(html,/Revert to last save/);for(const id of ['task-revert-dialog','task-revert-cancel','task-revert-confirm'])add(id);nodes.get('task-revert-dialog').showModal=function(){this.open=true;};}};
 function add(id){const n={id,value:'',disabled:false,hidden:false,selectionStart:2,selectionEnd:4,selectionDirection:'backward',classList:{toggle(){}},closest:selector=>selector==='details'?null:actions,remove:()=>{nodes.delete(id);if(id==='task-revert-dialog')for(const key of ['task-revert-cancel','task-revert-confirm'])nodes.delete(key);}};nodes.set(id,n);return n;}
 for(const id of ['edit-title','edit-context','save-task','task-edit-revert','task-edit-status','task-edit-retry'])add(id);
 const heading={textContent:'',classList:{toggle(){}}};
 return {nodes,summary,document:{getElementById:id=>nodes.get(id)??null,querySelector:s=>s==='.task-title'?heading:s==='.task-edit-menu summary'?summary:s==='#task-revert-dialog'?nodes.get('task-revert-dialog')??null:null,querySelectorAll:s=>s==='#task-revert-cancel,#task-revert-confirm'?['task-revert-cancel','task-revert-confirm'].flatMap(id=>nodes.has(id)?[nodes.get(id)]:[]):[],addEventListener(){}}};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(){
 const d=dom();globalThis.document=d.document;
 const h={state:{workspace:{id:'temporary'}},renders:0,errors:[],record:null};globalThis.editorHarness=h;
 const dir=await mkdtemp(join(tmpdir(),'taskandeye-editor-parity-'));
 const file=join(dir,'editor.mjs');await writeFile(file,bundle.outputFiles[0].text);
 let editor;try{editor=await import(pathToFileURL(file).href);}finally{await rm(dir,{recursive:true,force:true});}
 const w=editor.workspace('empty');w.tasks=[editor.newTask('Saved title')];w.tasks[0].id='11111111-1111-4111-8111-111111111111';w.tasks[0].context='Saved notes';h.state.workspace=w;
 editor.taskEditorValue(w,w.tasks[0]);await tick();editor.bindTaskEditor();h.renders=0;
 const notes=d.nodes.get('edit-context');notes.value='cafe\u0301\r\n👩‍👩‍👧‍👦\rnotes';notes.oninput();await editor.flushTaskEditScope(editor.taskEditScope());
 h.commit=async()=>{};
 return {d,h,editor,notes};
}
test('Revert review and Cancel/Escape retain the existing text controls, selection and exact draft',async()=>{
 const {d,h,editor,notes}=await setup(),before=structuredClone(editor.taskEditExport());
 for(const escape of [false,true]){
  d.nodes.get('task-edit-revert').onclick();assert.equal(h.renders,0,'review must not rebuild the editor');assert.equal(d.nodes.get('task-revert-dialog').open,true);
  if(escape){let prevented=false;d.nodes.get('task-revert-dialog').oncancel({preventDefault(){prevented=true;}});assert.equal(prevented,true);}else d.nodes.get('task-revert-cancel').onclick();
  assert.equal(d.nodes.has('task-revert-dialog'),false);assert.equal(d.nodes.get('edit-context'),notes);assert.deepEqual([notes.selectionStart,notes.selectionEnd,notes.selectionDirection],[2,4,'backward']);assert.equal(h.renders,0);assert.deepEqual(editor.taskEditExport(),before);assert.equal(d.summary.focused,true);
 }
});
test('failed Revert retains its review and text, blocks duplicate confirmation and permits retry',async()=>{
 const {d,h,editor,notes}=await setup(),before=structuredClone(editor.taskEditExport());let reject,attempts=0;
 h.commit=()=>{attempts++;return new Promise((_resolve,r)=>reject=r);};
 d.nodes.get('task-edit-revert').onclick();d.nodes.get('task-revert-confirm').onclick();await tick();
 assert.equal(d.nodes.get('task-revert-confirm').disabled,true);assert.equal(d.nodes.get('task-revert-cancel').disabled,true);
 d.nodes.get('task-revert-dialog').oncancel({preventDefault(){}});d.nodes.get('task-revert-confirm').onclick();assert.equal(attempts,1);
 reject(Error('Invented discard storage fault'));await tick();
 assert.deepEqual(h.errors,['Invented discard storage fault']);assert.equal(d.nodes.get('task-revert-dialog').open,true);assert.equal(d.nodes.get('task-revert-confirm').disabled,false);assert.equal(d.nodes.get('edit-context'),notes);assert.equal(h.renders,0);assert.deepEqual(editor.taskEditExport(),before);
 h.commit=async()=>{};d.nodes.get('task-revert-confirm').onclick();await tick();
 assert.equal(h.renders,1,JSON.stringify(h.errors));assert.equal(editor.taskEditExport().working.drafts.length,0);
});
// A slow device store (WebKit under load): a click away drops the empty new row, and Enter starts the next one before that drop is stored.
test('an empty new row dropped while the next one starts leaves the next one in place and stored',async()=>{
 const {h,editor}=await setup(),scope=editor.taskEditScope(),id=h.state.workspace.tasks[0].id;
 await editor.prepareOutlineCaptureRecord(id);const left=editor.captureRecord().draft;let release;h.hold=new Promise(r=>release=r);
 const dropping=editor.discardCaptureRecord(scope,left.revision);await tick();
 const starting=editor.prepareOutlineCaptureRecord(id),next=editor.captureRecord().draft;release();await dropping;await starting;
 assert.deepEqual(editor.captureRecord().draft,next);assert.deepEqual(h.record.capture,next);
});
