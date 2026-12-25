import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';

const h=globalThis.missingTaskHarness={state:null,posts:[],exchange:null};
const mocks={
 './state':`const h=globalThis.missingTaskHarness;export const local=new Proxy({},{get:(_,k)=>h.state[k]}),workspaceView='missing-task-test',core=null,render=()=>{},backgroundRender=()=>{},ringRender=()=>{},isReplaced=()=>false,commit=async transform=>{const next=transform(structuredClone(h.state));if(next)h.state=next;return h.state;};`,
 './dom':`export const message=()=>{},listen=()=>{};`,
 './agent-connections':`export const agentName=()=>'Claude',agentShown=()=>undefined,ownerShown=()=>({id:'owner',name:'You',colour:'blue'}),personaShown=()=>undefined;export const contactFor=()=>undefined,etaAfter=()=>null,modelFor=()=>undefined;`,
 '../strategy':`export const strategyFor=()=>({defaultOnSilence:{p1:'wait',p2:'wait',p3:'wait',none:'wait'},budget:{projectCap:0,p2:0,p3:0,none:0},priorityRanking:'default'});`,
 '../e2ee':`export class FormatError extends Error{}`,
};
const bundle=await build({stdin:{contents:`export {pullAgentExchange,setCaughtUp,setOwnerCall} from './src/app/agent-exchange';export {declareFeatures,workspace} from './src/model';export {materialiseCreated} from './src/agent-exchange';export {caughtUp} from './src/sync';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',logLevel:'error',define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))},plugins:[{name:'missing-task-boundaries',setup(b){b.onResolve({filter:/.*/},args=>args.importer.endsWith('/app/agent-exchange.ts')&&mocks[args.path]?{path:args.path,namespace:'missing-task-mock'}:undefined);b.onLoad({filter:/.*/,namespace:'missing-task-mock'},args=>({contents:mocks[args.path],loader:'js'}));}}]});
const dir=await mkdtemp(join(tmpdir(),'taskandeye-missing-task-'));
const file=join(dir,'agent-exchange.mjs');await writeFile(file,bundle.outputFiles[0].text);
let m;try{m=await import(pathToFileURL(file).href);}finally{await rm(dir,{recursive:true,force:true});}

const scope='invented-scope',missing='invented-task-the-phone-added';
m.setOwnerCall(async input=>{h.posts.push(input);return input.action==='exchange'?h.exchange:{};});
function device(extra={}){
 h.state={workspace:m.workspace('demo'),dirty:false,outgoing:null,syncBound:true,syncVersion:2,syncScope:scope,generation:1,...extra};h.posts=[];
 h.exchange={updates:[{id:'invented-update',task:missing,notes:'Invented agent note',agent:'claude',at:1}],actions:[{id:'invented-action',kind:'schedule',task:missing,fields:{priority:2},before:null,after:null,agent:'claude',by:'agent',authority:'own',at:2,applied_at:null}]};
}
const round=()=>m.pullAgentExchange(scope,h.state.workspace.id);
const reported=()=>h.posts.filter(p=>p.action==='updates-dropped'||p.action==='actions-dropped');

test('while this device has unsent changes, a send waiting, or a sync running, an agent\'s change to a task it lacks is left for later',async()=>{
 for(const [extra,caught] of [[{dirty:true},true],[{outgoing:{operationId:'invented-operation',baseVersion:1,workspace:null}},true],[{},false],[{syncBound:false},true]]){
  device(extra);m.setCaughtUp(()=>caught);
  assert.equal(await round(),true,'left: the next round reads every exchange');
  assert.deepEqual(reported(),[],JSON.stringify(extra));
  assert.equal(h.posts.filter(p=>p.action==='exchange').length,1,'one read per round, and no retry of its own');
 }
});
test('in sync with the service and the task still missing, it is reported dropped',async()=>{
 device();m.setCaughtUp(()=>true);
 assert.equal(await round(),false);
 assert.deepEqual(reported(),[{action:'updates-dropped',update_ids:['invented-update'],reasons:{'invented-update':'The task was deleted before the change could be applied.'}},{action:'actions-dropped',ids:['invented-action']}]);
});
test('a change left for later is applied once a sync brings the task',async()=>{
 device({dirty:true});m.setCaughtUp(()=>true);
 await round();
 // The agent's new task as the phone added it from the journal, which this device's sync then brings.
 const w=structuredClone(h.state.workspace);
 assert.ok(m.materialiseCreated(w,{task_id:missing,parent:null,title:'Invented task from the phone',next_action:'',notes:'',estimate_minutes:5,priority:1,assign:'owner',agent:'claude',created_at:0}));
 m.declareFeatures(w);h.state={...h.state,workspace:w,dirty:false};h.posts=[];
 await round();
 assert.deepEqual(reported(),[]);
 assert.deepEqual(h.posts.find(p=>p.action==='updates-applied')?.update_ids,['invented-update']);
 assert.deepEqual(h.posts.find(p=>p.action==='actions-applied')?.items.map(x=>x.id),['invented-action']);
 const kept=h.state.workspace.tasks.find(x=>x.id===missing);
 assert.deepEqual([kept.context,kept.priority],['Invented agent note',2]);
});
test('a device is caught up only after a sync went through and nothing newer was heard since',()=>{
 assert.equal(m.caughtUp({version:0,synced:false},0),false,'before its first sync');
 assert.equal(m.caughtUp({version:4,synced:true},4),true);
 assert.equal(m.caughtUp({version:5,synced:true},4),false,'a newer version announced or read');
 assert.equal(m.caughtUp({version:4,synced:false},4),false,'its last sync failed');
});
test('hosted.ts feeds that from the live socket, the version check and each sync, and tells the agent exchange',async()=>{
 const src=await readFile(new URL('../src/app/hosted.ts',import.meta.url),'utf8');
 for(const wired of ['setCaughtUp((since=-Infinity)=>!syncing&&caughtUp(current.head,local.syncVersion)&&Date.now()-since>=SETTLE_MS)','if(typeof doc===\'number\')current.head.version=Math.max(current.head.version,doc);','if(link!==current)return;\n current.head.version=Math.max(current.head.version,version);','current.head.synced=true;','current.head.synced=false;','if(await pullAgentExchange(current.scope,local.workspace.id,live)){\n   moved=null;'])assert.ok(src.includes(wired),wired);
});

test('a change made moments ago, which this device cannot make, waits for another device\'s edits to come; then it is dropped with its reason',async()=>{
 const own=m.workspace('demo').tasks[0].id;
 // A move of a message this device does not have, on a task it has.
 device();h.exchange={updates:[],actions:[{id:'invented-move',kind:'move_messages',task:own,fields:{ids:['invented-message'],to:'invented-target'},before:null,after:null,agent:'claude',by:'agent',authority:'own',at:5,applied_at:null}]};
 let settled=false;const asked=[];m.setCaughtUp(since=>{asked.push(since);return settled;});
 assert.equal(await round(),true);
 assert.deepEqual([reported(),asked],[[],[5]]);
 settled=true;
 assert.equal(await round(),false);
 assert.deepEqual(reported().map(p=>[p.action,p.ids,Object.values(p.reasons)]),[['actions-dropped',['invented-move'],['None of these messages is on that task any more.']]]);
});
