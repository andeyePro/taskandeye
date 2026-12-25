import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const mocks={'../build-profile':'export const SOURCE_COMMIT="invented-old";','./dom':'export const message=()=>{};'};
const bundled=await build({entryPoints:[fileURLToPath(new URL('../src/app/newer-build.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'browser',logLevel:'error',
 plugins:[{name:'newer-build-idle',setup(b){b.onResolve({filter:/.*/},args=>mocks[args.path]?{path:args.path,namespace:'idle-mock'}:undefined);b.onLoad({filter:/.*/,namespace:'idle-mock'},args=>({contents:mocks[args.path]}));}}]});
let now=1e9,reloads=0,shownElements=[];
const session=new Map();
globalThis.sessionStorage={getItem:k=>session.get(k)??null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)};
globalThis.fetch=async()=>({ok:true,json:async()=>({commit:'invented-new'})});
globalThis.location={href:'https://invented.example/',reload:()=>{reloads++;}};
globalThis.document={activeElement:null,querySelectorAll:()=>shownElements};globalThis.HTMLTextAreaElement=class{};globalThis.HTMLInputElement=class{};
Date.now=()=>now;
const m=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const later=()=>{now+=300_000;};

test('waits while app.ts says the person is not away, while a dialog or menu shows, or while a draft would have to be held',async()=>{
 let idle=false,typed=[];m.idleWhen(()=>idle);m.beforeNewerBuild(async()=>typed);
 later();assert.equal(await m.reloadWhenIdle(),false,'an open control, recent input or a selection');
 assert.equal(m.staleBuild(),true);
 idle=true;shownElements=[{getClientRects:()=>[{}]}];later();assert.equal(await m.reloadWhenIdle(),false,'a menu shows');
 shownElements=[{getClientRects:()=>[]}];typed=[{workspaceId:'w',taskId:'t',text:'Invented unsent reply'}];later();
 assert.equal(await m.reloadWhenIdle(),false,'a message draft would wait through the reload');
 typed=null;later();assert.equal(await m.reloadWhenIdle(),false,'other unsaved text');
 assert.equal(reloads,0);assert.equal(session.size,0,'nothing held, and the release is not marked tried');
 typed=[];later();assert.equal(await m.reloadWhenIdle(),true,'away, with nothing to lose: it reloads');
 assert.equal(reloads,1);
});
