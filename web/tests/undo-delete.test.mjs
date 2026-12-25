import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';

// One bundle: the sync notes what two devices both deleted where Undo reads it.
const names=['conversation','awaiting','record-undo','model','task-undelete','undo-history','conflicts','sync','task-merge','bulk-edit','lifecycle','merge','diary','focus','prerequisites'];
const bundle=await build({stdin:{contents:names.map(n=>`export*from'./src/${n}';`).join(''),resolveDir:fileURLToPath(new URL('..',import.meta.url)),loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',logLevel:'error',define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))}});
const dir=await mkdtemp(join(tmpdir(),'taskandeye-undo-delete-')),file=join(dir,'m.mjs');
await writeFile(file,bundle.outputFiles[0].text);
// Each tab of each device runs its own copy of the app.
let m,apps;try{m=await import(pathToFileURL(file).href);apps=await Promise.all([0,1,2,3,4,5].map(i=>import(pathToFileURL(file).href+'?tab='+i)));}finally{await rm(dir,{recursive:true,force:true});}
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const MIN=60000,at=n=>Date.UTC(2026,11,24,9)+n*MIN,uid=n=>`${String(n).padStart(8,'0')}-0000-4000-8000-000000000000`;
const [TOP,HOME,X,STEP,DEEP,NEXT,WAITS,OTHER,LAST]=[1,2,3,4,5,6,7,8,9].map(uid),MAC='invented-mac';
const image={sha256:'a'.repeat(64),type:'image/png',bytes:10,width:2,height:2};
const say=(id,taskId,n,extra={})=>({id,taskId,author:'local',model:null,createdAt:at(n),text:'Invented '+id,replyTo:null,...extra});
// TOP > HOME > X > STEP > DEEP, with NEXT after X. X and its steps hold one of everything a task can.
function everything(parent=HOME){
 const w=m.workspace('empty'),task=(id,title,p=null,extra={})=>w.tasks.push({...m.newTask(title,p,w),id,...extra});
 task(TOP,'Invented company');task(WAITS,'Invented waiter',null,{dependencies:[OTHER,X,LAST]});task(HOME,'Invented home',TOP);
 task(X,'Invented loss',parent,{context:'Invented notes',action:'Invented next',due:at(900),tags:['agent:claude','paper'],dependencies:[OTHER],trackTime:{on:true,at:at(1)},edited:{title:at(1)},joinedThreads:undefined,repeat:undefined});
 for(const t of w.tasks)for(const k of ['joinedThreads','repeat'])if(t[k]===undefined)delete t[k];
 task(STEP,'Invented step',X,{state:'done'});task(OTHER,'Invented other',TOP);task(DEEP,'Invented deep',STEP,{state:'done'});task(NEXT,'Invented next one',parent);task(LAST,'Invented last');
 // "told" was moved here after "answer" was written under it on another task, so "answer" quotes it.
 w.messages=[say('ask',X,1,{to:'agent:claude'}),say('told',OTHER,2),say('reply',X,3,{replyTo:'ask',images:[image],author:'agent:claude',model:'invented-model'}),
  say('away',X,4,{movedFrom:{taskId:OTHER,at:at(5),by:'local'}}),say('answer',OTHER,5,{replyTo:'away',text:'> Invented away\n\nInvented answer'}),say('own',STEP,5),
  {...say('entry',X,6),to:'diary'},{...say('entry2',DEEP,7),to:'diary'}];
 w.threadsDone=[{taskId:X,rootId:'ask',at:at(9),author:'local'},{taskId:OTHER,rootId:'told',at:at(9),author:'local'}];
 w.drafts=[{id:'draft-x',taskId:X,text:'Invented unsent',replyTo:'ask'},{id:'draft-o',taskId:OTHER,text:'Invented unsent too',replyTo:'told'}];
 w.editDrafts=[{messageId:'own',expectedRevision:'own',expectedText:'Invented own',text:'Invented own, edited'}];
 w.readMarks=[{who:'owner',taskId:X,at:at(5)},{who:'owner',taskId:OTHER,at:at(5)}];
 w.folds=[{taskId:X,at:at(2),open:true},{taskId:TOP,at:at(2),open:true},{taskId:STEP,at:at(3),open:false}];
 w.statusAsks=[{message:'ask',taskId:X,agent:'claude',at:at(8),asked:2}];
 w.denyChecks=[{message:'ask',agent:'claude',at:at(8),reason:'Invented'}];
 w.messageChecks=[{message:'told',line:0,text:'Invented item',who:'owner',at:at(8),task:STEP}];
 const run={id:'run-1',ownerDeviceId:MAC};
 w.entries=[{id:'hand',taskId:X,start:at(10),end:at(20),source:'manual'},{id:'theirs',taskId:OTHER,start:at(21),end:at(22),source:'manual'},{id:'timer:run-1',taskId:STEP,start:at(40),end:at(45),timerRun:run},{id:'home',taskId:HOME,start:at(50),end:at(53),source:'manual'},{id:'focused',taskId:DEEP,start:at(60),end:at(61),source:'focus',device:MAC}];
 w.timerTerminals=[{...run,taskId:STEP,start:at(40),end:at(47),entryId:'timer:run-1',kind:'stopped'}];
 w.timerCorrections=[{id:'fix',runId:'run-1',fromEnd:at(47),end:at(45),at:at(48),recoveryId:'recovery'}];
 w.timer={taskId:X,startedAt:at(100),run:{id:'run-2',ownerDeviceId:MAC}};
 const op=(id,taskId,changes,n)=>({id,taskId,at:at(n),author:'local',model:null,kind:'complete',scope:changes.length>1?'subtree':'task',changes:changes.map(taskId=>({taskId,title:'Invented',before:'open',after:'done'}))});
 w.taskOperations=[op('op-1',STEP,[STEP,DEEP],30),op('op-2',HOME,[HOME,DEEP],31),op('op-3',OTHER,[OTHER],32)];
 w.archiveOperations=[{id:'arc-1',taskId:DEEP,at:at(33),author:'local',model:null,kind:'archive',before:null,after:at(33)},{id:'arc-2',taskId:DEEP,at:at(34),author:'local',model:null,kind:'restore',before:at(33),after:null}];
 w.parentReviews=[{taskId:X,fingerprint:'b'.repeat(64),at:at(35),author:'local',model:null}];w.parentReviewQueue=[OTHER,X];
 w.focus={taskId:X,startedAt:at(90),also:[OTHER,STEP],breakIn:[X]};
 const grant=(id,root)=>({id:uid(id),persona:'claude',kinds:['edit'],root,of:'any',until:null,at:at(1)});
 w.agentAuthority={grants:[grant(21,X),grant(20,null),grant(22,STEP)]};
 m.declareFeatures(w);return m.validate(w);
}
const bare=w=>{const{requiredFeatures:_,version:__,...rest}=w;return{...rest,tasks:rest.tasks.map(({edited,...t})=>t)};};
// A list made and emptied again is no difference.
const filled=w=>Object.fromEntries(Object.entries(bare(w)).filter(([,v])=>!Array.isArray(v)||v.length));
const gone=(w,roots)=>m.deleteWithUndo(w,roots,at(110)),undo=(w,d)=>m.undelete(w,d);
const change=(w,f)=>{const x=structuredClone(w);f(x);if(m.workspaceFeatures(x).length)m.declareFeatures(x);return m.validate(x);};
const find=(w,id)=>w.tasks.find(t=>t.id===id);

for(const [title,parent,roots]of [['a step',HOME,X],['a task at the top',null,X],['its whole branch',HOME,TOP],['several at once',HOME,[STEP,NEXT,OTHER]],['nearly all',HOME,[WAITS,TOP]]])
 test(`${title} comes back exactly as it was, with all it held, and Redo and Undo go on working`,()=>{
  const w=everything(parent),before=structuredClone(w),{workspace,deleted}=gone(w,roots);
  assert.deepEqual(w,before,'the input is not changed');
  const all=[roots].flat();for(const id of all)assert.equal(find(workspace,id),undefined);
  const back=undo(workspace,deleted);
  assert.deepEqual(bare(back.workspace),bare(w));assert.deepEqual(back.notes,[]);
  const again=m.deleteAgain(back.workspace,deleted);assert.deepEqual(bare(again.workspace),bare(workspace));
  assert.deepEqual(bare(undo(again.workspace,again.deleted).workspace),bare(w));
 });

test('a stopped timer, a new entry and a diary entry written since are kept; time deleted by hand since is not brought back',()=>{
 const w=everything(),{workspace,deleted}=gone(w,X);
 const since=change(workspace,x=>{m.stopTimer(x,core,at(120));x.entries=x.entries.filter(e=>e.id!=='hand');x.entries.push({id:'since',taskId:HOME,start:at(130),end:at(131),source:'manual'});});
 const back=undo(since,deleted).workspace;
 assert.deepEqual(back.entries.find(e=>e.id==='timer:run-2').taskId,X,'the time of the timer that ran on goes home');
 assert.equal(back.timer,null);assert.equal(back.entries.some(e=>e.id==='hand'),false);assert.equal(back.entries.find(e=>e.id==='since').taskId,HOME);
});
test('a timer on a task at the top runs on; with another begun since, its time to the delete is recorded',()=>{
 const w=everything(null),{workspace,deleted}=gone(w,X);
 assert.deepEqual(undo(workspace,deleted).workspace.timer,w.timer);
 const since=change(workspace,x=>m.startTimer(x,core,OTHER,MAC,at(115))),back=undo(since,deleted).workspace;
 assert.equal(back.timer.taskId,OTHER);
 assert.deepEqual(back.entries.filter(e=>e.id==='timer:run-2').map(e=>[e.taskId,e.start,e.end]),[[X,at(100),at(110)]]);
});
test('time that went with a task and was recorded again since is not counted twice when the task comes back',()=>{
 const w=everything(null),{workspace,deleted}=gone(w,X),since=change(workspace,x=>x.entries.push({id:'again',taskId:OTHER,start:at(12),end:at(15),source:'manual'})),back=undo(since,deleted);
 assert.deepEqual(back.workspace.entries.filter(e=>e.taskId===X&&!e.timerRun).map(e=>[(e.start-at(0))/MIN,(e.end-at(0))/MIN]),[[10,12],[15,20]]);assert.match(back.notes.join(),/recorded again since/);
});
test('a timer that stopped before the task above it was deleted stays stopped, whichever of two tabs undoes first',()=>{
 const w=everything(),one=gone(w,X),stopped=change(one.workspace,x=>m.stopTimer(x,core,at(120))),two=gone(stopped,TOP);
 const first=undo(two.workspace,one.deleted).workspace,both=undo(first,two.deleted).workspace;
 assert.equal(both.timer,null);assert.equal(both.entries.filter(e=>e.id==='timer:run-2').length,1);
 const other=undo(undo(two.workspace,two.deleted).workspace,one.deleted).workspace;assert.equal(other.timer,null);assert.equal(other.entries.find(e=>e.id==='timer:run-2').taskId,X);
});
test('the task above deleted since: it goes under the nearest one left, and says so',()=>{
 const w=everything(),{workspace,deleted}=gone(w,X);
 const one=undo(gone(workspace,HOME).workspace,deleted);
 assert.equal(find(one.workspace,X).parent,TOP);assert.deepEqual(one.notes,['“Invented loss” is in “Invented company”: the task above it is gone.']);
 assert.deepEqual(['hand','timer:run-1','focused'].map(id=>one.workspace.entries.find(e=>e.id===id).taskId),[X,STEP,DEEP],'with its time');
 const top=undo(gone(workspace,TOP).workspace,deleted);
 assert.equal(find(top.workspace,X).parent,null);assert.match(top.notes[0],/at the top level/);
 assert.deepEqual(['hand','timer:run-1','focused'].map(id=>top.workspace.entries.find(e=>e.id===id).taskId),[X,STEP,DEEP],'time that went with the task above comes back too');
});
test('siblings moved, added and deleted since: it stands after the one it followed',()=>{
 const w=m.workspace('empty');for(let i=1;i<=5;i++)w.tasks.push({...m.newTask('Invented '+i,null,w),id:uid(i)});
 const {workspace,deleted}=gone(m.validate(w),[uid(2),uid(4)]);
 const order=x=>x.tasks.map(t=>Number(t.id.slice(0,8)));
 assert.deepEqual(order(undo(workspace,deleted).workspace),[1,2,3,4,5]);
 const added=change(workspace,x=>{x.tasks.push({...m.newTask('Invented 6',null,x),id:uid(6)});});
 assert.deepEqual(order(undo(added,deleted).workspace),[1,2,3,4,5,6]);
 const turned=change(workspace,x=>{x.tasks.reverse();});
 assert.deepEqual(order(undo(turned,deleted).workspace),[5,3,4,1,2]);
 assert.deepEqual(order(undo(gone(workspace,[uid(1),uid(3)]).workspace,deleted).workspace),[2,4,5]);
});
test('a need that would now go round in a circle stays off, by name',()=>{
 const w=everything(),{workspace,deleted}=gone(w,X);
 const since=change(workspace,x=>{find(x,OTHER).dependencies=[WAITS];}),back=undo(since,deleted);
 assert.deepEqual(find(back.workspace,WAITS).dependencies.includes(X)&&find(back.workspace,X).dependencies.includes(OTHER),false);
 assert.match(back.notes.join(),/round in a circle/);
});
test('Redo deletes nothing that was added since',()=>{
 const w=everything(),{workspace,deleted}=gone(w,X),back=undo(workspace,deleted).workspace;
 const more=change(back,x=>{x.messages.push(say('new',STEP,200));});
 assert.equal(m.deleteAgain(more,deleted),null);
 const step={label:'deleted',target:X,tasks:[],deleted},out=m.applyStep(more,step,'redo');
 assert.deepEqual([out.workspace,out.skipped],[null,['Invented loss']]);
});
test('deleted tasks are in the undo history, in one step, with the steps before them still there',()=>{
 const w=everything(),h=new m.History(),edited=change(w,x=>{find(x,X).title='Invented loss, renamed';});
 h.record(m.recordStep(w,edited,'renamed',X));
 const {workspace,deleted}=gone(edited,[X,NEXT]);h.record({label:'deleted 2 tasks',target:X,tasks:[],deleted});
 const take=(cur,way)=>{const s=h.next(way),o=m.applyStep(cur,s,way,at(300));h.settle(s,way,o.applied>0);return o.workspace;};
 let cur=take(workspace,'undo');assert.deepEqual(bare(cur),bare(edited));cur=take(cur,'undo');assert.equal(find(cur,X).title,'Invented loss');
 cur=take(cur,'redo');cur=take(cur,'redo');assert.deepEqual(bare(cur),bare(workspace));assert.deepEqual(bare(take(cur,'undo')),bare(edited));
});
test('a finished branch archived goes back, and Redo archives it only while it is still finished',()=>{
 const w=m.workspace('empty');w.tasks.push({...m.newTask('Invented done',null,w),id:uid(1),state:'done'},{...m.newTask('Invented step',uid(1),w),id:uid(2),state:'done'});m.validate(w);
 const archived=m.applyArchive(core,w,m.archivePreview(w,uid(1),true),at(1)),step=m.recordStep(w,archived,'archived',uid(1));assert.equal(step.blocked,undefined);
 const back=m.applyStep(archived,step,'undo',at(2));assert.equal(find(back.workspace,uid(1)).archivedAt,undefined);assert.deepEqual(back.workspace.archiveOperations.map(o=>o.kind),['archive','restore']);
 const again=m.applyStep(back.workspace,step,'redo',at(3));assert.equal(find(again.workspace,uid(1)).archivedAt,at(3));
 assert.equal(find(m.applyStep(again.workspace,step,'undo',at(4)).workspace,uid(1)).archivedAt,undefined);
 const open=change(back.workspace,x=>{find(x,uid(2)).state='open';});assert.deepEqual(m.applyStep(open,step,'redo',at(5)).skipped,['Invented done']);
});
test('an agent sees nothing of the task between the delete and Undo, and its waiting message as it was after',()=>{
 const w=everything(),seen=x=>JSON.stringify(m.agentWorkspace(x)),{workspace,deleted}=gone(w,X);
 for(const word of [X,STEP,DEEP,'Invented ask','Invented loss'])assert.equal(JSON.stringify([m.agentWorkspace(workspace).tasks,m.agentWorkspace(workspace).messages]).includes(word),false,word);
 const post={id:'reply',taskId:X,author:'Claude',model:'invented-model',createdAt:at(3),text:'Invented reply',replyTo:'ask'};
 assert.equal(m.withAgentPosts(workspace,[post],'owner'),null);
 assert.deepEqual(JSON.parse(seen(undo(workspace,deleted).workspace)).messages,JSON.parse(seen(w)).messages);
});

// ---- Devices ------------------------------------------------------------------------------------------------------------
class Service{version=1;constructor(w){this.workspace=structuredClone(w);}}
// A device keeps one record, which each of its tabs works on and has an undo history of its own for. A tab hears of another's save
// when it next acts (app/state.ts); `held`: the workspace it last drew.
class Device{
 constructor(service,i){this.s=service;this.name='d'+i;this.tabs=[0,1].map(n=>new Tab(this,`d${i}${'ab'[n]}`,apps[i*2+n]));
  this.l={workspace:structuredClone(service.workspace),dirty:false,syncVersion:service.version,syncBound:true,generation:0,outgoing:null,base:{version:service.version,workspace:structuredClone(service.workspace)}};for(const t of this.tabs)t.held=this.w;}
 get w(){return this.l.workspace;}
 sync(){this.tabs[0].sync();}
}
for(const f of ['edit','delete','undo'])Device.prototype[f]=function(...a){return this.tabs[0][f](...a);};
Object.defineProperty(Device.prototype,'h',{get(){return this.tabs[0].h;}});
class Tab{
 constructor(d,name,app){this.d=d;this.name=name;this.m=app;this.h=new app.History();}
 get w(){return this.d.w;}get l(){return this.d.l;}set l(v){this.d.l=v;}
 catchUp(){this.h.saw(this.w);this.held=this.w;}
 put(workspace){this.l={...this.l,workspace:m.upgradeWorkspaceEdit(this.w,workspace),dirty:true};this.held=this.w;}
 made(f,on){const next=structuredClone(on);f(next);if(m.workspaceFeatures(next).length)m.declareFeatures(next);return m.validate(next);}
 edit(f){this.catchUp();this.put(this.made(f,this.w));}
 typed(f,still){const on=this.held;if(still(this.w)){this.edit(f);return;}if(!still(on))return;this.l={...this.m.mergeOntoStored(on,this.made(f,on),this.l,at(650)),dirty:true};this.catchUp();}
 // A gesture that is a step, as app/undo.ts records it.
 step(f,step){this.catchUp();const before=this.w,after=this.made(f,before),s=step(before,after);this.put(after);if(s){s.was=before;s.now=this.w;this.h.record(s);}return s;}
 delete(roots,now=at(500)){let deleted;this.catchUp();const before=this.w,done=this.m.deleteWithUndo(this.w,roots,now);deleted=done.deleted;this.put(done.workspace);const step={label:'deleted',target:null,tasks:[],deleted,was:before,now:this.w};this.h.record(step);return step;}
 undo(now=at(600)){
  this.catchUp();const step=this.h.next('undo'),on=this.w;if(!step)return null;let o;
  try{o=this.m.applyStep(this.w,step,'undo',now);}catch(e){if(!step.merge)throw e;/* The task it was merged into has gone since. */this.h.settle(step,'undo',false);return null;}
  if(o.workspace)this.l=this.m.keepUndeleted({...this.l,workspace:o.workspace,dirty:true},o.tasks);this.h.settle(step,'undo',o.applied>0);
  if(step.was&&!o.notes.length&&JSON.stringify(on)===JSON.stringify(step.now))assert.deepEqual(filled(this.w),filled(step.was),'exactly as it was');
  // Time left out for being recorded again: every minute of it is counted by something else here.
  if(step.deleted&&o.workspace&&o.notes.some(t=>t.includes('recorded again'))){const live=this.w.timer,counted=[...this.w.entries.map(e=>[e.start,e.end]),...live?[[live.startedAt,Infinity]]:[]];
   for(const e of (step.deleted.lists.entries??[]).flatMap(r=>r.rows))for(let at=e.start;at<e.end;at+=5000)assert.ok(counted.some(([a,b])=>a<=at&&at<b),`${e.id} is not counted at all`);}
  this.held=this.w;return{...o,step};
 }
 sync(){
  for(let n=0;n<4;n++){
   if(!this.l.dirty&&!this.l.outgoing){if(this.d.s.version!==this.l.syncVersion)this.l=this.m.settleSync(this.l,this.l,{version:this.d.s.version,workspace:structuredClone(this.d.s.workspace)},true);if(!this.l.dirty)break;}
   this.l=JSON.parse(JSON.stringify(this.m.prepareSync(this.l)));const sent=this.l,s=this.d.s;
   if(sent.outgoing.baseVersion===s.version){s.version++;s.workspace=structuredClone(sent.outgoing.workspace);this.l=this.m.settleSync(this.l,sent,{version:s.version,workspace:structuredClone(s.workspace)},true);}
   else{const refused=[];this.fell=[];this.l=this.m.mergeStale(this.l,{version:s.version,workspace:structuredClone(s.workspace)},new Set([sent.outgoing.operationId]),[],[],at(700),new Set(),this.fell,refused);assert.deepEqual(refused,[],'the copies merge');}
  }
  this.catchUp();
 }
}
const devices=(w,n=2)=>{const s=new Service(w);return[s,...Array.from({length:n},(_,i)=>new Device(s,i))];};
const settle=(...ds)=>{for(let n=0;n<3;n++)for(const d of ds)d.sync();};
test('a step another device deleted itself stays deleted, and Undo says so',()=>{
 const [,a,b]=devices(everything());
 b.delete(STEP);b.sync();a.delete(X);a.sync();
 const o=a.undo();settle(a,b);
 assert.ok(find(b.w,X));assert.equal(find(b.w,STEP),undefined);assert.equal(find(b.w,DEEP),undefined);
 assert.deepEqual(o.notes,['2 tasks were deleted on another device too, so they stay deleted.']);
});
test('a deleted task brought back by another device and deleted there again stays deleted',()=>{
 const [,a,b]=devices(everything());
 a.delete(X);a.sync();b.edit(x=>{find(x,X).title='Invented edit';});b.sync();a.sync();assert.ok(find(a.w,X));
 b.delete(X);b.sync();a.sync();
 const o=a.undo();assert.equal(o.applied===0||!find(a.w,X),true);assert.match(o.notes.join(),/deleted on another device too/);
});

// ---- Random runs --------------------------------------------------------------------------------------------------------
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const dice=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
function randomRun(seed,count,steps){
 const roll=dice(seed),pick=list=>list[Math.floor(roll()*list.length)];let n=100,now=1000;
 const start=m.workspace('empty');for(let i=0;i<8;i++)start.tasks.push({...m.newTask(`Invented ${i}`,i&&roll()<.6?pick(start.tasks).id:null,start),id:uid(++n)});
 start.messages=[];
 const [service,...ds]=devices(m.upgradeWorkspace(start),count),deletes=[],emptied=[],again=new Set(),words=[],left=new Set(),merged=new Set(),made=new Set(start.tasks.map(t=>t.id)),log=[];
 const act=(d,dev)=>{
  now++;const t=d.w.tasks.length?pick(d.w.tasks):null,r=roll(),stamp=(x,f)=>{x.edited={...x.edited,[f]:at(now)};};
  if(!t||r<.1)return d.edit(w=>{const id=uid(++n);made.add(id);w.tasks.push({...m.newTask('Invented new',t&&roll()<.7?t.id:null,w),id});}),'add';
  if(r<.12){const word=`word${++n}.`;d.typed(w=>{const x=find(w,t.id);if(!x)return;x.context+=(x.context?' ':'')+word;stamp(x,'context');},w=>!!find(w,t.id));if(find(d.w,t.id))words.push([t.id,word]);return'typed '+ +t.id.slice(0,8);}
  if(r<.22)return d.edit(w=>{const x=find(w,t.id),word=`word${++n}.`;words.push([t.id,word]);x.context+=(x.context?' ':'')+word;stamp(x,'context');}),'note '+ +t.id.slice(0,8);
  if(r<.32)return d.edit(w=>{const id='said'+ ++n;made.add(id);const on=w.messages.filter(x=>x.taskId===t.id&&x.to!=='diary');w.messages.push({...say(id,t.id,now),replyTo:on.length&&roll()<.5?pick(on).id:null});}),'say';
  if(r<.34)return d.edit(w=>{const id='diary'+ ++n;made.add(id);w.messages.push({...say(id,t.id,now),to:'diary'});}),'diary';
  if(r<.35)return d.edit(w=>{w.focus={taskId:t.id,startedAt:at(now)};}),'focus';
  // One device only: a task finished on two takes one device's copy whole (merge.ts yieldTo), and keeps both as a saved copy.
  if(r<.37)return dev!==ds[0]?'':d.edit(w=>{const x=find(w,t.id);x.state=x.state==='done'?'open':'done';stamp(x,'state');if(w.timer?.taskId===x.id)w.timer=null;w.taskOperations=[...w.taskOperations??[],{id:'op'+ ++n,taskId:x.id,at:at(now),author:'local',model:null,kind:x.state==='done'?'complete':'reopen',scope:'task',changes:[{taskId:x.id,title:x.title,before:x.state==='done'?'open':'done',after:x.state}]}];}),'done';
  if(r<.42)return d.edit(w=>{const id='time'+ ++n;made.add(id);w.entries.push({id,taskId:t.id,start:at(now),end:at(now)+30000,source:'manual'});}),'time';
  if(r<.47)return d.edit(w=>{const ok=[null,...m.bulkMoveParents(w,[t.id])],next=m.bulkMove(w,[t.id],pick(ok)).workspace;w.tasks=next.tasks;for(const x of w.tasks)if(x.id===t.id)stamp(x,'parent');}),'move';
  if(r<.52)return d.edit(w=>{if(w.timer)m.stopTimer(w,core,at(now));else m.startTimer(w,core,t.id,d.name,at(now));}),'timer';
  if(r<.56)return d.edit(w=>{const other=pick(w.tasks),x=find(w,t.id);if(other.id!==t.id&&!x.dependencies.includes(other.id)&&!m.prerequisiteProblem(w,t.id,other.id)){x.dependencies.push(other.id);stamp(x,'dependencies');}}),'need';
  if(r<.6&&roll()<.75){
   const pickOf=(rows,ok=()=>true)=>{const l=rows.filter(ok);return l.length?pick(l):null;},kept=(name,target,list)=>list.length?{label:name,target,tasks:[],kept:list}:null,q=roll();
   if(q<.35){const x=pickOf(d.w.messages,x=>x.withdrawnAt===undefined);if(!x)return'';const s=d.step(w=>d.m.deleteMessage(w,x.taskId,x.id,at(now)),(a,b)=>kept('message',x.taskId,d.m.messageKept(a,b,x.id)));emptied.push({step:s,id:x.id,undone:false});return'unsay '+x.id;}
   if(q<.6){const x=pickOf(d.w.entries,m.deletableTimeEntry);if(!x)return'';const s=d.step(w=>{w.entries=w.entries.filter(e=>e.id!==x.id);},(a,b)=>kept('time',x.taskId,d.m.timeKept(a,b)));deletes.push({step:s,took:new Set([x.id]),undone:false});if(roll()<.3)d.edit(w=>{const id='time'+ ++n;made.add(id);w.entries.push({...x,id,taskId:t.id,start:x.start+10000,end:x.start+20000});again.add(x.id);});return'untime '+x.id;}
   if(q<.8){const word=`draft${++n}.`;d.edit(w=>d.m.setMessageDraft(w,t.id,word,null));const s=d.step(w=>d.m.setMessageDraft(w,t.id,'',null),(a,b)=>kept('draft',t.id,d.m.draftKept(a,b,t.id,word)));assert.ok(s);const o=d.undo(at(now));assert.ok(d.w.drafts.some(x=>x.text.includes(word)),word+' is lost');return'draft '+(o?.notes??[]).join();}
   if(q<.9){if(!d.w.focus)return'';d.step(w=>{delete w.focus;},a=>kept('focus',null,d.m.focusKept(a)));return'unfocus';}
   d.step(w=>{d.m.dismissAwaiting(w,'invented-'+(n%5),at(now));},(a,b)=>same(a.awaitingDismissals,b.awaitingDismissals)?null:kept('awaiting',null,d.m.awaitingKept('invented-'+(n%5))));return'dismiss';
  }
  if(r<.58){const ok=m.mergeTargets(d.w,t.id);if(!ok.length||t.kind)return'no merge';const to=pick(ok).id,done=d.m.mergeTasks(d.w,t.id,to,at(now));d.l={...d.l,workspace:done.workspace,dirty:true};d.h.record({label:'merged',target:t.id,tasks:[],merge:done.undo});merged.add(t.id);return'merge '+ +t.id.slice(0,8)+' '+ +to.slice(0,8);}
  if(r<.72){const roots=m.bulkRoots(d.w,roll()<.3?[t.id,pick(d.w.tasks).id].filter((x,i,l)=>l.indexOf(x)===i):[t.id]);if(m.branchIds(d.w.tasks,t.id).has(m.diaryTask(d.w)?.id)||roots.some(x=>m.branchIds(d.w.tasks,x).has(m.diaryTask(d.w)?.id)))return'not the diary';const had=[...d.w.tasks,...d.w.messages,...d.w.entries].map(x=>x.id),step=d.delete(roots,at(now)),left=new Set([...d.w.tasks,...d.w.messages,...d.w.entries].map(x=>x.id));deletes.push({step,took:new Set(had.filter(id=>!left.has(id))),undone:false});return 'delete '+roots.map(x=>+x.slice(0,8));}
  if(r<.86){const o=d.undo(at(now));if(o?.step.kept&&o.applied)for(const x of emptied)if(x.step===o.step)x.undone=true;const x=deletes.find(x=>x.step===o?.step);if(x){const back=new Set([...d.w.tasks,...d.w.messages,...d.w.entries].map(r=>r.id));x.undone=true;if(o.notes.some(t=>/another device|recorded again/.test(t))||o.step.kept)for(const id of x.took)if(!back.has(id))left.add(id);}return 'undo '+(o?.notes??[]).join();}
  d.sync();return 'sync';
 };
 try{
  for(let i=0;i<steps;i++){const dev=pick(ds),d=roll()<.7?dev.tabs[0]:dev.tabs[1];log.push(d.name+' '+act(d,dev)+' n'+n+' v'+d.l.syncVersion);}
  settle(...ds);settle(...ds);
  const w=service.workspace,here=new Set([...w.tasks,...w.messages,...w.entries].map(x=>x.id)),said=JSON.stringify(w);
  for(const d of ds)assert.deepEqual(d.w,w,'every device ends with the same copy');
  // Gone only by a delete that was never undone.
  const taken=new Set(deletes.filter(x=>!x.undone).flatMap(x=>[...x.took]));
  for(const id of made)if(!here.has(id))assert.ok(taken.has(id)||left.has(id)||merged.has(id),`${id} is lost`);
  // A message is without its words only by a deletion never undone.
  for(const x of w.messages)if(m.messageDeleted(x))assert.ok(emptied.some(e=>e.id===x.id&&!e.undone),`the words of ${x.id} are lost`);else assert.ok(x.text.includes('Invented '+x.id),x.id);
  // No minute twice: time recorded again over some deleted time, on one device, is not under it as well.
  if(count===1)for(const a of w.entries)for(const b of w.entries)if(a.id<b.id&&a.source==='manual'&&b.source==='manual')assert.ok(a.end<=b.start||b.end<=a.start,`${a.id} and ${b.id} count the same minutes`);
  // Words deleted with a task go with that delete, though another device's older work brought the task back without them.
  for(const [task,word]of words)if(here.has(task)&&!merged.has(task)&&!left.has(task)&&!taken.has(task))assert.ok(said.includes(word),`${word} is lost`);
 }catch(e){throw new Error(`seed ${seed}, ${count} devices: ${e.message}\n${log.join('\n')}`,{cause:e});}
}
const RUNS=Number(process.env.TASKANDEYE_RUNS??60),FROM=Number(process.env.TASKANDEYE_FROM??1);
for(const count of [1,2,3])test(`${count===1?'one device':count+' devices'}, two tabs each, at random: whatever was deleted and undone, edited and synced, nothing is lost`,()=>{for(let seed=FROM;seed<FROM+RUNS;seed++)randomRun(seed*7919+count,count,40);});
