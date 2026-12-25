// A save refused because another tab saved first runs the gesture's change again on that tab's record (state.ts commit).
// When the last run changes nothing, the gesture made no step: the other tab's change must not be recorded as this
// gesture's, or Undo would revert it. Invented tasks only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';

const h=globalThis.undoRetryHarness={state:null,other:null,recorded:[]};
const history=fileURLToPath(new URL('../src/undo-history.ts',import.meta.url));
const mocks={
 './state':`const h=globalThis.undoRetryHarness;export const local=new Proxy({},{get:(_,k)=>h.state[k]}),workspaceView='undo-retry',completionIntent=null,taskLifecycleIntent=null,render=()=>{},selected=null,setActiveEdit=()=>{},selectTask=()=>{},commit=async transform=>{transform(structuredClone(h.state));h.state=h.other;const next=transform(structuredClone(h.state));if(next)h.state=next;return structuredClone(h.state);};`,
 './dom':`export const error=()=>{},message=()=>{};`,
 './task-editor':`export const flushTaskEditor=async()=>{},recordEditorSaves=()=>{},recordDiscards=()=>{},wordsBack=async()=>true;`,
 './outline':`export const revealInOutline=()=>{};`,
 './shake':`export const bindShake=()=>{},offerShake=()=>false,shakeToUndo={enable:async()=>'allowed'},undecidedShake=()=>false;`,
 '../undo-history':`import{History as Kept}from${JSON.stringify(history)};export*from${JSON.stringify(history)};export class History extends Kept{record(step){globalThis.undoRetryHarness.recorded.push(step);return super.record(step);}}`,
};
const bundle=await build({stdin:{contents:`export {undoable} from './src/app/undo';export {workspace,newTask,validate} from './src/model';`,resolveDir:fileURLToPath(new URL('..',import.meta.url)),loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',logLevel:'error',define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))},plugins:[{name:'undo-retry-boundaries',setup(b){b.onResolve({filter:/.*/},args=>args.importer.endsWith('/app/undo.ts')&&mocks[args.path]?{path:args.path,namespace:'undo-retry-mock'}:undefined);b.onLoad({filter:/.*/,namespace:'undo-retry-mock'},args=>({contents:mocks[args.path],loader:'js',resolveDir:fileURLToPath(new URL('..',import.meta.url))}));}}]});
const dir=await mkdtemp(join(tmpdir(),'taskandeye-undo-retry-'));
const file=join(dir,'undo.mjs');await writeFile(file,bundle.outputFiles[0].text);
let m;try{m=await import(pathToFileURL(file).href);}finally{await rm(dir,{recursive:true,force:true});}

function local(w){return{workspace:w,dirty:false,outgoing:null,syncBound:false,syncVersion:0,generation:1};}
test('a retried gesture whose last run changes nothing records no step of the other tab’s change',async()=>{
 const w=m.workspace('empty');w.tasks.push(m.newTask('Invented open task',null,w));m.validate(w);
 const theirs=structuredClone(w);theirs.tasks[0].title='Invented title from the other tab';
 h.state=local(w);h.other=local(theirs);h.recorded=[];
 // Completes the task only while it still has its old title, as a gesture refused on the other tab's record would.
 await m.undoable('completed “Invented open task”',w.tasks[0].id,current=>{const t=current.workspace.tasks[0];if(t.title!=='Invented open task')return null;t.state='done';return{...current,dirty:true};});
 assert.equal(h.state.workspace.tasks[0].title,'Invented title from the other tab');
 assert.deepEqual(h.recorded,[],'no step recorded');
});
test('a retried gesture records the step of its last run, against the other tab’s record',async()=>{
 const w=m.workspace('empty');w.tasks.push(m.newTask('Invented open task',null,w));m.validate(w);
 const theirs=structuredClone(w);theirs.tasks[0].context='Invented notes from the other tab';
 h.state=local(w);h.other=local(theirs);h.recorded=[];
 await m.undoable('completed “Invented open task”',w.tasks[0].id,current=>{current.workspace.tasks[0].state='done';return{...current,dirty:true};});
 assert.equal(h.recorded.length,1);
 assert.deepEqual(Object.keys(h.recorded[0].tasks[0].fields),['state'],'only this gesture’s change');
});
