import{test}from'node:test';import assert from'node:assert/strict';import{build}from'esbuild';import{readFile}from'node:fs/promises';
const h=globalThis.actionsHarness={};
const stubs={
 state:`const h=globalThis.actionsHarness;export let local,workspaceView='view',selected=null,taskEditorSaving=false,pendingWrites=0,completionIntent=null,taskLifecycleIntent=null,saveFailure=null,saveQueue=Promise.resolve();
  export const render=()=>{},selectTask=id=>{selected=id;h.selections.push(id);},taskEditToken=()=>'',requireWorkspaceView=v=>{if(v!==workspaceView)throw Error('The workspace was replaced before this action could save.');};
  export const setup=w=>{local={workspace:w};selected=null;completionIntent=saveFailure=null;},ask=intent=>{completionIntent=intent;},fail=e=>{saveFailure=e;},retrySave=async()=>{h.retries++;if(h.storageBack)saveFailure=null;};
  export const commit=fn=>{pendingWrites++;const job=saveQueue.then(()=>h.gate).then(()=>{const next=fn(structuredClone(local));if(next)local=next;h.commits++;return local;}).finally(()=>{pendingWrites--;});saveQueue=job.then(()=>{},()=>{});return job;};`,
 dom:`const h=globalThis.actionsHarness;export class NeedsFirst extends Error{constructor(m,action){super(m);this.action=action;}};export const message=m=>{if(m)h.said.push(m);},error=e=>{h.refused.push(e.message);h.offer=e.action;};`,
 'task-editor':`import{local}from'state';const h=globalThis.actionsHarness;export const taskEditScope=()=>JSON.stringify([local.syncScope??null,local.workspace.id]),taskEditorDraftsLoading=()=>false,taskEditStorageFailed=()=>false,taskEditorHasDraft=()=>false,taskEditorDraftWaits=id=>id===h.draft,refreshTaskEditorState=()=>{},retryCaptureRecord=async()=>{},flushTaskEditor=async()=>{};`,
 undo:`import{commit}from'state';export const undoable=(label,target,fn)=>commit(fn);`,
 outline:`export const phoneOutline=()=>false,refreshPicker=()=>{};`,
 'bulk-select':`export const bulkChosen=()=>[],bulkDragging=()=>false,bulkDrop=async()=>{},bulkSelected=()=>false,icon=()=>'',menuIcon=()=>'';`,
 'row-bar':`export const bindRowBar=()=>{},dropSlide=()=>{},endSlide=()=>{},holdRow=()=>false,overSlide=()=>{},selectSeveral=()=>{},sliding=()=>false,startSlide=()=>{};`,
 'native-project':`export const nativeProjectAvailable=()=>false,openNativeProject=()=>{};`,'native-owner':`export const inNativeMode=()=>false,nativeNodeHead=()=>'';`,
 'native-control':`export const submitNativeControl=()=>{},moveNativeTask=()=>{};`,capture:`export const openCapture=()=>{};`,
 focus:`export const FOCUS_ICON='',openFocusSheet=id=>globalThis.actionsHarness.focused.push(id);`,'task-share':`export const taskUrl=id=>'link:'+id;`,'task-drag-link':`export const carryTaskLink=(data,id)=>{data.id=id;};`,
};
const result=await build({stdin:{contents:`export {bindOutlineActions} from './src/app/outline-actions';export {setup,ask,fail,commit,local as held,selected} from './src/app/state';export {workspace,newTask,declareFeatures} from './src/model';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',loader:{'.css':'empty'},define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))},plugins:[{name:'fixture-boundaries',setup(b){b.onResolve({filter:/.*/},args=>{const name=args.path.split('/').at(-1);if(stubs[name]!==undefined&&(args.namespace==='fixture'||args.importer.includes('/src/app/')&&args.path.startsWith('./')||args.importer.endsWith('<stdin>')&&name==='state'))return{path:name,namespace:'fixture'};});b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:stubs[args.path],loader:'js'}));}}]});
class El extends EventTarget{
 constructor(data={}){super();this.dataset=data;this.children=[];this.isConnected=true;this.classList={add(){},contains:()=>false};}
 append(...nodes){for(const n of nodes){this.children.push(n);if(n.textContent)this.textContent=n.textContent;}}
 replaceChildren(...nodes){this.children=nodes;}remove(){this.isConnected=false;h.menu=null;}setAttribute(k,v){if(k==='role'&&v==='menu')h.menu=this;}removeAttribute(){}hasAttribute(){return false;}
 focus(){document.activeElement=this;}matches(s){return s===':popover-open'||s==='[data-task]'&&!!this.dataset.task;}closest(s){return s==='[data-outline-task]'?this.row??this:null;}contains(){return false;}showPopover(){}
 getBoundingClientRect(){return{left:0,top:0,bottom:100,width:100,height:100};}
 all(){return this.children.flatMap(n=>n instanceof El?[n,...n.all()]:[]);}
 querySelector(s){return this.querySelectorAll(s)[0]??null;}querySelectorAll(s){return this.all().filter(n=>s==='[data-task]'?n.dataset.task:s==='[data-outline-task]'?n.dataset.outlineTask:false);}
}
let nav;
globalThis.document=Object.assign(new EventTarget(),{activeElement:null,body:new El(),createElement:()=>new El(),querySelector:s=>s.startsWith('nav')?nav:s==='dialog[open]'?h.box:null,getElementById:()=>null});
Object.assign(globalThis,{window:new EventTarget(),innerWidth:800,innerHeight:600,CSS:{escape:s=>s},Option:El,HTMLInputElement:class{},HTMLSelectElement:class{}});
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText:async text=>h.copied.push(text)}}});
const api=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
const settled=()=>new Promise(r=>setTimeout(r,20)),tasks=()=>api.held.workspace.tasks,find=id=>tasks().find(t=>t.id===id);
function reset(ranked=null){
 Object.assign(h,{said:[],refused:[],selections:[],copied:[],focused:[],commits:0,retries:0,storageBack:false,gate:undefined,offer:undefined,box:null,menu:null,draft:null});
 const w=api.workspace('empty');w.priorityPolicy='decimal-v1';w.tasks=['a','b','c'].map(id=>({...api.newTask('Invented '+id),id,priority:'1'}));api.declareFeatures(w);api.setup(w);
 nav=new El();for(const t of w.tasks){const row=new El({outlineTask:t.id}),button=new El({task:t.id});button.row=row;row.append(button);nav.append(row);}
 api.bindOutlineActions({refresh(){},branch:(id,open)=>h.focused.push([id,open]),reveal(){},ranked:()=>ranked&&[...tasks()].sort((x,y)=>y.priority-x.priority).map(t=>t.id),fixed:()=>false});
}
const row=id=>nav.children.find(r=>r.dataset.outlineTask===id);
const item=label=>{const b=h.menu.children.find(b=>b.textContent===label);assert.ok(b,label);return b;};
const open=id=>nav.oncontextmenu({target:row(id),preventDefault(){},clientX:1,clientY:1});
function press(id,...labels){open(id);for(const label of labels){const b=label.startsWith('>')?h.menu.all().find(b=>b.onclick&&b.textContent===label.slice(1)):item(label);assert.ok(!b.disabled,label+' is not greyed out');b.onclick();}}
function drag(id,onto,at=50){const dataTransfer={getData(){return this.id;}};row(id).children[0].ondragstart({dataTransfer,preventDefault(){}});row(onto).ondrop({dataTransfer,clientY:at,preventDefault(){}});}
function hold(change=()=>{}){let release;h.gate=new Promise(r=>{release=r;});void api.commit(current=>{change(current.workspace);return current;});return async()=>{h.gate=undefined;release();await settled();};}

test('Move to, Importance and a drag asked while a save is under way wait for it, then happen once and refuse nothing',async()=>{
 for(const[ask,check]of[[()=>press('a','Move to','>Invented b'),()=>find('a').parent==='b'],[()=>press('a','Importance','Importance 3'),()=>find('a').priority==='3'],[()=>drag('a','b'),()=>find('a').parent==='b']]){
  reset();const land=hold(w=>{w.tasks[0].context='typed meanwhile';w.tasks.push({...api.newTask('From an agent'),id:'agent',priority:'1'});});
  ask();await settled();assert.deepEqual([check(),h.refused],[false,[]]);
  await land();assert.equal(check(),true);assert.deepEqual([h.refused,h.commits],[[],2],'once');
  assert.deepEqual([find('a').context,!!find('agent')],['typed meanwhile',true],'nothing is written over');
 }
});
test('Copy link, Focus and folding happen at once while a save is under way, and Complete is handed on',async()=>{
 globalThis.TASKANDEYE_BETA=true;
 try{
  reset();row('a').querySelector=s=>s==='[data-branch]'?{}:row('a').children[0];const land=hold(),asked=[];document.addEventListener('complete-task',e=>asked.push(e.detail),{once:true});
  press('a','Copy link');press('a','Focus');press('a','Expand all');press('a','Collapse all');press('a','Complete task');
  assert.deepEqual([h.copied,h.focused,asked],[['link:a'],['a',['a',true],['a',false]],['a']]);await land();assert.deepEqual(h.refused,[]);
 }finally{delete globalThis.TASKANDEYE_BETA;}
});
test('actions asked one after another during a save all happen, in that order, on what the last one left',async()=>{
 reset();const land=hold();drag('a','b');drag('a','c');press('a','Importance','Importance 2');press('a','Importance','Importance 3');await land();
 assert.deepEqual([find('a').parent,find('a').priority,h.refused],['c','3',[]]);
 reset(true);const landed=hold(),up=()=>{const e=Object.assign(new Event('keydown',{cancelable:true}),{key:'ArrowUp',altKey:true});Object.defineProperty(e,'target',{value:row('c').children[0]});return e;};
 api.held.workspace.tasks[0].priority='3';api.held.workspace.tasks[1].priority='2';nav.dispatchEvent(up());nav.dispatchEvent(up());await landed();
 assert.equal(find('c').priority,'2.5','past the ones, then past 2: two steps up, not one');assert.deepEqual(h.refused,[]);
});
test('a change someone else made meanwhile is not undone, and the words say which',async()=>{
 for(const[change,ask,words]of[
  [w=>{w.tasks[0].parent='c';},()=>drag('a','b'),'This task was moved somewhere else meanwhile, so it was left there.'],
  [w=>{w.tasks[1].parent='c';},()=>drag('a','b',95),'The task you put it beside was moved meanwhile, so nothing was moved.'],
  [w=>{w.tasks.splice(1,1);},()=>drag('a','b'),'The task you chose is no longer here, so nothing was moved.'],
  [w=>{w.tasks.shift();},()=>drag('a','b'),'This task is no longer here, so nothing was done.'],
  [w=>{w.tasks[0].priority='7';},()=>press('a','Importance','Importance 3'),'The importance of “Invented a” was changed meanwhile, so it was left as it is.'],
 ]){reset();const land=hold(change);ask();await land();assert.deepEqual(h.refused,[words]);assert.equal(h.commits,1);}
});
test('what the person must do first is named and offered',async()=>{
 reset();api.ask({taskId:'c',tasks:tasks()});drag('a','b');await settled();assert.deepEqual([h.refused,h.offer.label],[['Choose how to finish “Invented c” first.'],'Show the choices']);
 reset();h.box={getAttribute:k=>k==='aria-label'?'Settings':null};drag('a','b');await settled();assert.deepEqual(h.refused,['Close “Settings” first.']);
 reset();api.fail(Error('Invented'));drag('a','b');await settled();assert.deepEqual([h.refused,h.offer.label,find('a').parent],[['Your last change is not saved yet. It is still on screen.'],'Save again',null]);
 h.storageBack=true;h.offer.run();await settled();assert.deepEqual(h.said,['Saved.']);
 reset();api.fail(Error('Invented'));h.storageBack=true;drag('a','b');await settled();assert.deepEqual([h.refused,find('a').parent],[[],'b'],'a save that works when tried again stops nothing');
 reset();h.draft='b';press('a','Importance','Importance 3');await settled();assert.deepEqual(h.refused,[],'another task’s typing stops nothing');
 h.refused=[];open('b');assert.equal(item('Importance').disabled,true);
});
test('a box opened or a field gone to after the press keeps the focus',async()=>{
 reset();const land=hold();drag('a','b');h.box={getAttribute:()=>null};await land();assert.deepEqual([find('a').parent,h.refused,h.selections],['b',[],[]]);
 reset();const landed=hold();drag('a','b');const notes=new El();notes.matches=()=>true;notes.focus();await landed();assert.deepEqual([find('a').parent,h.selections],['b',[]]);
});
