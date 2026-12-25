import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
export async function composerBundle(){
 const source=fileURLToPath(new URL('../../src/app/conversation.ts',import.meta.url));
 const text=await readFile(source,'utf8');
 const imports=new Map([...text.matchAll(/import\{([^}]+)\}from'([^']+)'/g)].map(([,names,path])=>[path,names.split(',').map(n=>n.trim().split(/\s+as\s+/)[0]).filter(n=>!n.startsWith('type '))]));
 const result=await build({entryPoints:[source],bundle:true,write:false,format:'iife',globalName:'composer',platform:'browser',plugins:[{name:'synthetic-shell',setup(b){
 b.onResolve({filter:/.*/},a=>a.importer===source&&imports.has(a.path)?{path:a.path,namespace:'shell'}:undefined);
 b.onLoad({filter:/.*/,namespace:'shell'},a=>({contents:imports.get(a.path).map(n=>`export const ${n}=globalThis.composerServices[${JSON.stringify(n)}]??(()=>undefined);`).join('\n')}));
 }}]});return result.outputFiles[0].text;
}
export function services(){
 const handlers=new Map(),calls=[];
 const s={handlers,calls,forced:false,DraftCoalescer:class{},DraftDelay:class{schedule(){}take(){}flush(){return Promise.resolve();}},local:{workspace:{id:'invented-workspace',tasks:[],messages:[],editDrafts:[]}},workspaceView:'invented-view',selected:'invented-task',draftBuffers:new Map(),accountInfo:{localPrivate:true},
 inNativeMode:()=>true,listen:(element,type,listener)=>element.addEventListener(type,listener),focusField:field=>field?.focus({preventScroll:true}),nativeBatchComposerForced:()=>s.forced,draftFor:()=>({text:'Retained e\u0301\r\n🧭'}),readTaskLink:()=>({kind:'none'}),personalMessageFlags:()=>new Map(),nativeReplyClosedIDs:()=>new Set(),connectionReplies:()=>[],connectionThreadMarks:()=>[],threadRoots:()=>new Map(),doneThreads:()=>[],nativeBatchComposer:()=>'<p id="batch-boundary">Native Batch</p>',escapeHtml:x=>x,nativeAmendmentPanel:()=>'',nativeMessagePanel:()=>'',messageKey:()=>'',on:(id,event,fn)=>handlers.set(id+':'+event,fn),performNativeBatch:async()=>calls.push('batch-state'),showTaskComposer:()=>calls.push('task'),render:()=>calls.push('render'),setActiveEdit:scope=>calls.push(['edit',scope]),viewCommit:async fn=>fn(s['local']),beginMessageEdit:()=>{s['local'].workspace.editDrafts.push({messageId:'invented-message'});return true;},error:e=>{throw e;}};
 return s;
}
