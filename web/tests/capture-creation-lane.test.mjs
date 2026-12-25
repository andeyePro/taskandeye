import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const sources={
 './outline-create':`export function resumeOutlineDraft(){globalThis.creation.resumed++;}export function returnAddsNext(){return globalThis.creation.addsNext;}export const returnToggle=id=>globalThis.TASKANDEYE_BETA?'<button id="'+id+'"></button>':'';export function bindReturn(){}`,
 './state':`export const local={workspace:{tasks:[{id:'parent',title:'Invented parent'}]}},workspaceView='view',selected=null,searchQuery='',searchFilters={},outlineStatus='all';export let taskEditorSaving=false;export function requireWorkspaceView(v){if(v!==workspaceView)throw Error('Changed workspace');}export function render(){}export function resetSearchView(){}export function selectTask(){}`,
 './undo':`export const onDraftBack=()=>{},undoNotice=()=>{},recordDiscard=(label,d)=>globalThis.discardedDraft=d.draft;`,
 './dom':`export function downloadJson(){}export function error(e){throw e;}export function message(){}export function plainError(e){return{message:e instanceof Error?e.message:String(e)};}`,
 '../navigation':`export function searchTasks(){return{visible:new Set()};}`,
 '../device-capture':`export function captureHasChanges(d){return d.title!==''||d.context!==''||!!d.outlineBirth;}export function captureWasCommitted(){return false;}export function captureParentChoices(){return[];}`,
 './task-editor':`export function captureRecord(){return globalThis.creation.record;}export async function prepareCaptureRecord(parent){const c=globalThis.creation;c.parents.push(parent);await c.ready;c.record.draft??={requestId:'invented-request',taskId:'invented-task',parent,title:'',context:'',revision:1};if(c.prepareFailure)throw Error('Draft storage failed');return c.record.draft;}export async function discardCaptureRecord(scope,revision){const c=globalThis.creation;c.discards.push({scope,revision});if(c.discardFailure)throw Error('Discard storage failed');delete c.record.draft;}export async function retryCaptureRecord(){}export async function changeCaptureRecord(scope,fields){Object.assign(globalThis.creation.record.draft,fields);globalThis.creation.record.draft.revision++;}export function taskEditExport(){}export async function saveCaptureRecord(){const c=globalThis.creation;if(!c.save)throw Error('Unexpected creation during recovery');return c.save();}`,
};
const compiled=await build({entryPoints:[new URL('../src/app/capture.ts',import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'creation-services',setup(b){b.onResolve({filter:/.*/},a=>a.importer.endsWith('/app/capture.ts')&&Object.hasOwn(sources,a.path)?{path:a.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:sources[a.path]}));}}]});
const {openCapture}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));

class Element {
 isConnected=false;disabled=false;hidden=false;value='';listeners=new Map();nodes=new Map();html='';
 set innerHTML(html){this.html=html;this.nodes=new Map();for(const m of html.matchAll(/id="([^"]+)"/g)){const node=new Element();node.id=m[1];node.isConnected=true;this.nodes.set('#'+node.id,node);}}
 get innerHTML(){return this.html;}
 setAttribute(){}showModal(){this.open=true;}remove(){this.isConnected=false;this.open=false;}
 querySelector(selector){if(selector===':focus'){const a=globalThis.document.activeElement;return a&&[...this.nodes.values()].includes(a)?a:null;}const node=this.nodes.get(selector.replace(':not(:disabled)',''))??null;return node?.disabled&&selector.endsWith(':not(:disabled)')?null:node;}
 addEventListener(name,handler){this.listeners.set(name,handler);}
 click(){if(!this.disabled)this.listeners.get('click')?.();}
 focusedReadOnly=[];focus(){this.focusedReadOnly.push(this.readOnly);document.activeElement=this;}
 blurs=0;blur(){if(document.activeElement===this){this.blurs++;document.activeElement=null;}}
}
function fixture(t,draft){
 const prior=globalThis.document,focus=new Element();focus.isConnected=true;
 const c=globalThis.creation={record:{draft,loaded:true,problem:'',scope:'invented-scope'},parents:[],discards:[],resumed:0,ready:Promise.resolve()};
 globalThis.document={activeElement:focus,body:{append(d){c.dialog=d;d.isConnected=true;}},createElement:()=>new Element(),querySelector:()=>c.otherDialog?{}:null,getElementById:()=>focus};
 t.after(()=>{c.dialog?.remove();globalThis.document=prior;delete globalThis.creation;});return c;
}
const retained=()=>({requestId:'invented-request',taskId:'invented-task',parent:'parent',title:'  e\u0301 日本語  ',context:'Raw\r\nNotes',revision:4});
const tick=()=>new Promise(r=>setImmediate(r));

for(const prepareFailure of [false,true])test(`cold inline recovery retains position and ordinary fields (storage failure: ${prepareFailure})`,async t=>{
 const c=fixture(t),draft={...retained(),outlineBirth:{taskId:'invented-task',graph:'[]',to:{kind:'after',sibling:'parent'},fields:{action:'Invented next action',priority:2,estimate:37,metadataInputs:{tags:'日本語',promisedTo:'Invented partner'}}}};let release;c.ready=new Promise(r=>release=r);c.prepareFailure=prepareFailure;
 const opening=openCapture(null);assert.match(c.dialog.innerHTML,/Opening draft/);c.record.draft=structuredClone(draft);release();await opening;
 assert.equal(c.resumed,1);assert.equal(c.dialog.isConnected,false);assert.deepEqual(c.record.draft,draft);assert.deepEqual(c.discards,[]);assert.doesNotMatch(c.dialog.innerHTML,/capture-title/);
});

test('loaded inline recovery waits until another modal is dismissed',async t=>{
 const c=fixture(t,{...retained(),outlineBirth:{taskId:'invented-task'}});c.otherDialog=true;await openCapture(null);assert.equal(c.resumed,0);assert.deepEqual(c.parents,[]);c.otherDialog=false;await openCapture(null);assert.equal(c.resumed,1);assert.deepEqual(c.parents,[]);
});

// The beta sheet's Return toggle: on, Return saves through the one save path and keeps the same title field, emptied and
// focused, for the next task in the same place; off, Return saves and closes as before.
const betaSheet=async(t,addsNext,save)=>{
 const c=fixture(t);c.addsNext=addsNext;c.saved=[];c.save=save??(async()=>{c.saved.push(structuredClone(c.record.draft));delete c.record.draft;return{taskId:'invented-task',closed:true,view:'view'};});
 globalThis.TASKANDEYE_BETA=true;t.after(()=>{delete globalThis.TASKANDEYE_BETA;});await openCapture('parent');
 const d=c.dialog,title=d.querySelector('#capture-title'),notes=d.querySelector('#capture-notes');
 const type=async(text,context='')=>{title.value=text;notes.value=context;title.oninput();await tick();d.onkeydown({key:'Enter',target:title,preventDefault(){},stopPropagation(){},getModifierState:()=>false});await tick();await tick();await new Promise(r=>setTimeout(r,5));};
 return{c,d,title,notes,type};
};
test('beta Return with the toggle off saves and closes the sheet',async t=>{
 const{c,d,type}=await betaSheet(t,false);assert.ok(d.querySelector('#capture-return'));await type('Invented boots');
 assert.deepEqual(c.saved.map(s=>s.title),['Invented boots']);assert.equal(d.isConnected,false);
});
test('beta Return with the toggle on saves each title and keeps the same title field, empty and focused, in the same place',async t=>{
 const{c,d,title,notes,type}=await betaSheet(t,true);
 await type('Invented boots','Invented laces');
 assert.deepEqual(c.saved.map(s=>[s.title,s.context,s.parent]),[['Invented boots','Invented laces','parent']]);
 assert.equal(d.isConnected,true);assert.equal(d.querySelector('#capture-title'),title,'the same element');assert.equal(document.activeElement,title);
 assert.equal(title.blurs,1,'blurred once to be capitalised again');
 assert.deepEqual([title.value,notes.value,title.readOnly],['','',false]);assert.deepEqual([c.record.draft.title,c.record.draft.context,c.record.draft.parent],['','','parent']);
 assert.equal(d.querySelector('#capture-save').disabled,true,'an empty title has nothing to save');
 await type('Invented compass');await type('Invented rope');
 assert.deepEqual(c.saved.map(s=>[s.title,s.parent]),[['Invented boots','parent'],['Invented compass','parent'],['Invented rope','parent']]);assert.deepEqual(c.parents,['parent','parent','parent','parent']);
 assert.equal(d.querySelector('#capture-title'),title);assert.equal(d.isConnected,true);
});
test('beta Return with the toggle on refocuses the title only once the next draft is ready and the field is editable',async t=>{
 const{c,title,notes,type}=await betaSheet(t,true);let release;c.ready=new Promise(r=>release=r);
 await type('Invented boots');
 assert.deepEqual([title.readOnly,title.blurs],[true,0],'typing waits for the next draft, and iOS keeps the keyboard for the read-only field');
 // Until it is focused, not for a set time: on a busy computer a timer of the test's own can come due before the sheet's.
 title.focusedReadOnly.length=0;release();for(let i=0;i<200&&!title.focusedReadOnly.length;i++)await new Promise(r=>setTimeout(r,5));
 assert.deepEqual([title.readOnly,title.blurs,title.focusedReadOnly,document.activeElement===title],[false,1,[false],true],'focused again while editable');
});
test('beta Return with the toggle on does not take focus back from a field the person moved to',async t=>{
 const{title,notes,type}=await betaSheet(t,true);
 title.blur=()=>{notes.focus();};title.focusedReadOnly.length=0;
 await type('Invented boots');await new Promise(r=>setTimeout(r,5));
 assert.equal(document.activeElement,notes);assert.deepEqual(title.focusedReadOnly,[]);
});
test('beta Return with the toggle on keeps the typed title when the save fails',async t=>{
 const{d,title,type}=await betaSheet(t,true,async()=>{throw Error('Task storage failed');});
 await type('Invented rope');
 assert.equal(d.isConnected,true);assert.deepEqual([title.value,title.readOnly],['Invented rope',false]);assert.equal(d.querySelector('#capture-problem').textContent,'Task storage failed');
});
