// The beta's delayed save of a task's title and notes belongs to the task they were typed in: a press on Next, another
// task or the app going to the background must not leave that text as a draft on this device only. Invented tasks only.
import test from 'node:test';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const mocks={
 './state':`const h=globalThis.editorHarness;export let selected='${A}';h.select=id=>{selected=id;};export const local=h.state,workspaceView='editor-test',searchQuery='',taskEditDisplay=new Map(),completionIntent=null,saveFailure=null,saveQueue=Promise.resolve();export let taskEditorSaving=false;export const setTaskEditorSaving=v=>{taskEditorSaving=v;h.saving.push(v);},render=()=>h.renders++,backgroundRender=()=>h.backgroundRenders++,requireWorkspaceView=()=>{},taskEditToken=()=>h.token??'',commit=async(transform,_publish,options)=>{if(h.gate){const g=h.gate;h.gate=null;await g;}const next=transform(structuredClone(h.state));h.state.workspace=next.workspace;h.commits.push(options.taskEdit.value.drafts.map(d=>d.taskId));return next;};`,
 '../storage':`export class SaveConflict extends Error{};export const readTaskEditRecord=async()=>null,writeTaskEditRecord=async(scope,value,generation)=>generation+1;`,
 './dom':`export const noticeVersion=0,message=()=>{},error=e=>globalThis.editorHarness.errors.push(e.message);`,
 './outline':`export const refreshBreadcrumb=()=>{},refreshSearch=()=>{},listSoon=()=>{};`,
 './native-owner':`export const inNativeMode=()=>false,nativeNodeHead=()=>'',submitNativeCommand=()=>{throw Error('Unexpected Native command')};`,
 './native-control':`export const submitNativeControl=()=>{throw Error('Unexpected Native control')};`
};
const bundle=await build({stdin:{contents:`export * from './src/app/task-editor';export {workspace,newTask,declareFeatures} from './src/model';`,resolveDir:new URL('..',import.meta.url).pathname},bundle:true,write:false,format:'esm',platform:'node',define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))},plugins:[{name:'editor-autosave-boundaries',setup(b){b.onResolve({filter:/.*/},args=>args.importer.endsWith('/app/task-editor.ts')&&mocks[args.path]?{path:args.path,namespace:'editor-mock'}:undefined);b.onLoad({filter:/.*/,namespace:'editor-mock'},args=>({contents:mocks[args.path],loader:'js'}));}}]});

// The card's fields are new elements for each task, as a render makes them.
function card(nodes){for(const id of ['edit-title','edit-context','save-task','task-edit-status','task-edit-retry'])nodes.set(id,{id,value:'',disabled:false,hidden:false,classList:{toggle(){}}});}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(){
 const nodes=new Map(),heading={textContent:'',classList:{toggle(){}}};card(nodes);
 globalThis.document={getElementById:id=>nodes.get(id)??null,querySelector:s=>s==='.task-title'?heading:null,querySelectorAll:()=>[],addEventListener(){}};
 globalThis.TASKANDEYE_BETA=true;
 const h={state:{workspace:{id:'temporary'}},renders:0,backgroundRenders:0,errors:[],commits:[],saving:[]};globalThis.editorHarness=h;
 const dir=await mkdtemp(join(tmpdir(),'taskandeye-editor-autosave-'));
 const file=join(dir,'editor.mjs');await writeFile(file,bundle.outputFiles[0].text);
 let editor;try{editor=await import(pathToFileURL(file).href);}finally{await rm(dir,{recursive:true,force:true});}
 const w=editor.workspace('empty');w.tasks=[editor.newTask('Invented socks'),editor.newTask('Invented scarf')];w.tasks[0].id=A;w.tasks[1].id=B;h.state.workspace=w;
 editor.taskEditorValue(w,w.tasks[0]);await tick();editor.bindTaskEditor();
 const type=async text=>{const notes=nodes.get('edit-context');notes.value=text;notes.oninput();await tick();};
 const retitle=async text=>{const title=nodes.get('edit-title');title.value=text;title.oninput();await tick();};
 const open=id=>{h.select(id);card(nodes);editor.taskEditorValue(h.state.workspace,h.state.workspace.tasks.find(t=>t.id===id));editor.bindTaskEditor();};
 const context=id=>h.state.workspace.tasks.find(t=>t.id===id).context;
 return {h,editor,type,retitle,open,context,nodes};
}
test('notes typed in one task and then another task opened are saved to the first when the delayed save is flushed',async()=>{
 const {h,editor,type,context}=await setup();
 await type('in the blue bag');h.select(B);
 await editor.flushTaskEditor();
 assert.deepEqual(h.errors,[]);assert.equal(context(A),'in the blue bag');assert.equal(context(B),'');
 assert.equal(editor.taskEditorHasDraft(A),false,'no draft is left on this device');assert.equal(h.backgroundRenders,1,'a save for a task no longer shown redraws politely');
});
test('typing in the next task saves the one before at once, and each task keeps its own text',async()=>{
 const {h,editor,type,open,context}=await setup();
 await type('in the blue bag');open(B);await type('the wool one');
 await tick();assert.equal(context(A),'in the blue bag','the first task saved when the second took the delayed save');
 await editor.flushTaskEditor();
 assert.deepEqual(h.errors,[]);assert.equal(context(B),'the wool one');assert.equal(context(A),'in the blue bag');
 assert.equal(editor.taskEditorHasDraft(A)||editor.taskEditorHasDraft(B),false);
});
test('an agent reply arriving while notes are typed does not hold them for review',async()=>{
 const {h,editor,type,context}=await setup();
 await type('in the blue bag');
 const w=structuredClone(h.state.workspace);w.messages=[{id:'invented-reply',taskId:A,author:'agent:claude',model:'invented-model',createdAt:2,text:'Invented reply',replyTo:null}];editor.declareFeatures(w);
 h.state.workspace=w;h.token='moved with the reply';
 await editor.flushTaskEditor();
 assert.deepEqual(h.errors,[]);assert.equal(context(A),'in the blue bag');assert.equal(h.state.workspace.messages.length,1,'the reply stays');
});
test('a task deleted with an unsaved draft does not stop the next task saving what is typed in it',async()=>{
 const {h,editor,type,retitle,open,context}=await setup();
 await type('in the blue bag');await retitle('');
 const w=structuredClone(h.state.workspace);w.tasks=w.tasks.filter(t=>t.id!==A);h.state.workspace=w;
 open(B);await type('the wool one');
 await editor.flushTaskEditor();
 assert.deepEqual(h.errors,[]);assert.equal(context(B),'the wool one');assert.equal(editor.taskEditorHasDraft(B),false);
});
test('the undo history hears one visit key for the saves of one visit, and none for a later save that typed nothing',async()=>{
 const {h,editor,type,nodes}=await setup(),visits=[];
 editor.recordEditorSaves((_label,_target,transform,options)=>{visits.push(options.visit);const next=transform(structuredClone(h.state));h.state.workspace=next.workspace;return Promise.resolve(next);});
 await type('in the blue bag');await editor.flushTaskEditor();
 await type('in the blue bag, folded');await editor.flushTaskEditor();
 nodes.get('edit-context').onchange();await editor.flushTaskEditor();await tick();
 nodes.get('save-task').onclick();await tick();await editor.flushTaskEditor();await tick();
 assert.deepEqual(h.errors,[]);assert.equal(visits.length,3,JSON.stringify(visits));
 assert.ok(visits[0]&&visits[0]===visits[1],'the two pauses of one visit share a key');
 assert.equal(visits[2],undefined,'a save after the visit ended is a step of its own');
});
test('text typed in a task while its save runs is still saved to it after another task opens',async()=>{
 const {h,editor,type,open,context}=await setup();
 let release;h.gate=new Promise(resolve=>{release=resolve;});
 await type('in the blue bag');
 const first=editor.flushTaskEditor();await tick();
 await type('in the blue bag, folded');
 open(B);await type('the wool one');
 release();await first;
 await editor.flushTaskEditor();await new Promise(resolve=>setTimeout(resolve,1700));await editor.flushTaskEditor();
 assert.deepEqual(h.errors,[]);assert.equal(context(A),'in the blue bag, folded');assert.equal(context(B),'the wool one');
 assert.equal(editor.taskEditorHasDraft(A)||editor.taskEditorHasDraft(B),false);
});
