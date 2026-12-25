import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';

const h=globalThis.retryHarness={state:null,posts:[],exchange:null,between:null};
const mocks={
 './state':`const h=globalThis.retryHarness;export const local=new Proxy({},{get:(_,k)=>h.state[k]}),workspaceView='retry-test',core=null,render=()=>{},backgroundRender=()=>{},ringRender=()=>{},isReplaced=()=>false,commit=async transform=>{transform(structuredClone(h.state));h.between?.();const next=transform(structuredClone(h.state));if(next)h.state=next;return h.state;};`,
 './dom':`export const message=()=>{},listen=()=>{};`,
 './agent-connections':`export const agentName=()=>'Claude',agentShown=()=>undefined,ownerShown=()=>({id:'owner',name:'You',colour:'blue'}),personaShown=()=>undefined;export const contactFor=()=>undefined,etaAfter=()=>null,modelFor=()=>undefined;`,
 '../strategy':`export const strategyFor=()=>({defaultOnSilence:{p1:'wait',p2:'wait',p3:'wait',none:'wait'},budget:{projectCap:0,p2:0,p3:0,none:0},priorityRanking:'default'});`,
 '../e2ee':`export class FormatError extends Error{}`,
};
const bundle=await build({stdin:{contents:`export {pullAgentExchange,setCaughtUp,setOwnerCall} from './src/app/agent-exchange';export {declareFeatures,workspace} from './src/model';export {materialiseCreated} from './src/agent-exchange';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',logLevel:'error',define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))},plugins:[{name:'retry-boundaries',setup(b){b.onResolve({filter:/.*/},args=>args.importer.endsWith('/app/agent-exchange.ts')&&mocks[args.path]?{path:args.path,namespace:'retry-mock'}:undefined);b.onLoad({filter:/.*/,namespace:'retry-mock'},args=>({contents:mocks[args.path],loader:'js'}));}}]});
const dir=await mkdtemp(join(tmpdir(),'taskandeye-agent-retry-'));
const file=join(dir,'agent-exchange.mjs');await writeFile(file,bundle.outputFiles[0].text);
let m;try{m=await import(pathToFileURL(file).href);}finally{await rm(dir,{recursive:true,force:true});}

const scope='invented-scope';
m.setOwnerCall(async input=>{h.posts.push(input);return input.action==='exchange'?h.exchange:{};});
m.setCaughtUp(()=>true);
function device(){
 // Tasks an agent added, which its changes and actions may touch.
 const w=m.workspace('demo');
 for(const id of ['invented-agent-task-one','invented-agent-task-two'])assert.ok(m.materialiseCreated(w,{task_id:id,parent:null,title:'Invented task '+id,next_action:'',notes:'',estimate_minutes:5,priority:1,assign:'owner',agent:'claude',created_at:0}));
 m.declareFeatures(w);
 h.state={workspace:w,dirty:false,outgoing:null,syncBound:true,syncVersion:2,syncScope:scope,generation:1};h.posts=[];h.between=null;
 const [first,second]=['invented-agent-task-one','invented-agent-task-two'].map(id=>w.tasks.find(t=>t.id===id));
 h.exchange={updates:[{id:'invented-update',task:first.id,notes:'Invented agent note',agent:'claude',at:1}],actions:[{id:'invented-action',kind:'schedule',task:second.id,fields:{priority:2},before:null,after:null,agent:'claude',by:'agent',authority:'own',at:2,applied_at:null}]};
 return {first,second};
}
const posted=action=>h.posts.filter(p=>p.action===action);

test('a change run twice reports each update and action applied once, and nothing dropped',async()=>{
 device();
 await m.pullAgentExchange(scope,h.state.workspace.id);
 assert.deepEqual(posted('updates-applied').map(p=>p.update_ids),[['invented-update']]);
 assert.deepEqual(posted('actions-applied').map(p=>p.items.map(x=>x.id)),[['invented-action']]);
 assert.deepEqual([...posted('updates-dropped'),...posted('actions-dropped')],[]);
});
test('when the other tab removed the task between the tries, only the last try counts: dropped, never also applied',async()=>{
 const {first}=device();
 h.between=()=>{h.state={...h.state,workspace:{...h.state.workspace,tasks:h.state.workspace.tasks.filter(t=>t.id!==first.id)}};};
 await m.pullAgentExchange(scope,h.state.workspace.id);
 assert.deepEqual(posted('updates-applied'),[]);
 assert.deepEqual(posted('updates-dropped').map(p=>p.update_ids),[['invented-update']]);
 assert.match(posted('updates-dropped')[0].reasons['invented-update'],/deleted/,'a dropped update says why');
});
