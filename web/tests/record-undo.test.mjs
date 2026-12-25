import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';

const names=['model','record-undo','task-undelete','undo-history','conflicts','sync','conversation','awaiting','focus','web-links','repeats','timer-reconcile','time-once','prerequisites','browser-agent-view','diary','task-merge'];
const bundle=await build({stdin:{contents:names.map(n=>`export*from'./src/${n}';`).join(''),resolveDir:fileURLToPath(new URL('..',import.meta.url)),loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',logLevel:'error',define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))}});
const dir=await mkdtemp(join(tmpdir(),'taskandeye-record-undo-')),file=join(dir,'m.mjs');
await writeFile(file,bundle.outputFiles[0].text);
let m;try{m=await import(pathToFileURL(file).href);}finally{await rm(dir,{recursive:true,force:true});}
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;

const MIN=60000,at=n=>Date.UTC(2026,11,24,9)+n*MIN,uid=n=>`${String(n).padStart(8,'0')}-0000-4000-8000-000000000000`,[A,B]=[1,2].map(uid);
const image={sha256:'a'.repeat(64),type:'image/png',bytes:10,width:2,height:2};
const say=(id,taskId,n,extra={})=>({id,taskId,author:'local',model:null,createdAt:at(n),text:'Invented '+id,replyTo:null,...extra});
const change=(w,f)=>{const x=structuredClone(w);f(x);if(m.workspaceFeatures(x).length)m.declareFeatures(x);return m.validate(x);};
const base=()=>change(m.workspace('empty'),w=>{
 w.tasks=[{...m.newTask('Invented one',null,w),id:A},{...m.newTask('Invented two',null,w),id:B}];
 w.messages=[say('ask',A,1,{to:'agent:claude',images:[image],revisions:[{id:'rev',author:'local',model:null,createdAt:at(2),text:'Invented ask, edited'}],archivedRevision:'rev'}),say('answer',A,3,{author:'agent:claude',model:'invented-model',replyTo:'ask',answers:['ask']}),{...say('entry',B,4),to:'diary'}];
 w.threadsDone=[{taskId:A,rootId:'ask',at:at(5),author:'local'}];w.messageChecks=[{message:'ask',line:0,text:'Invented item',who:'owner',at:at(5),on:true}];
 w.editDrafts=[{messageId:'ask',expectedRevision:'rev',expectedText:'Invented ask, edited',text:'Invented ask, edited again'}];
});
const bare=w=>{const{requiredFeatures:_,version:__,...rest}=w;return rest;};
const step=(kept,target=A)=>({label:'invented',target,tasks:[],kept});
const undo=(w,s,n=100)=>m.applyStep(w,s,'undo',at(n)),redo=(w,s,n=110)=>m.applyStep(w,s,'redo',at(n));
const removeMessage=(w,id,n=10)=>{const task=w.messages.find(x=>x.id===id).taskId,after=change(w,x=>m.deleteMessage(x,task,id,at(n)));return{after,s:step(m.messageKept(w,after,id))};};
const said=(w,id)=>w.messages.find(x=>x.id===id);

for(const id of ['ask','entry'])test(`${id==='ask'?'a message':'a diary entry'} deleted comes back with its words, pictures, history and marks; Redo deletes it again`,()=>{
 const w=base(),{after,s}=removeMessage(w,id);
 assert.equal(said(after,id).text,'Deleted message');assert.equal(JSON.stringify(after).includes('Invented '+id+(id==='ask'?', edited':'"')),false,'no word of it is left');
 const back=undo(after,s);assert.deepEqual(bare(back.workspace),bare({...w,editDrafts:w.editDrafts}));assert.deepEqual(back.notes,[]);
 const again=redo(back.workspace,s);assert.equal(m.messageDeleted(said(again.workspace,id)),true);assert.deepEqual(bare(undo(again.workspace,s).workspace),bare(w));
});
test('an agent sees none of the words between, and what it answered or quoted meanwhile stays under the message',()=>{
 const w=base(),{after,s}=removeMessage(w,'ask'),seen=x=>JSON.stringify(m.browserAgentView(x,null));
 assert.ok(seen(w).includes('Invented ask, edited'));assert.equal(seen(after).includes('Invented ask'),false);assert.equal(seen(after).includes(image.sha256),false);
 const since=change(after,x=>x.messages.push(say('late',A,20,{author:'agent:claude',model:'invented-model',replyTo:'ask',answers:['ask'],text:'> Invented ask\n\nInvented late answer'})));
 const back=undo(since,s).workspace;assert.equal(m.currentText?.(said(back,'ask'))??said(back,'ask').revisions.at(-1).text,'Invented ask, edited');
 assert.deepEqual(back.messages.map(x=>x.id),['ask','answer','entry','late']);assert.equal(said(back,'late').replyTo,'ask');
 assert.deepEqual(JSON.parse(seen(back)).messages.find(x=>x.id==='ask'),JSON.parse(seen(w)).messages.find(x=>x.id==='ask'));
});
test('a message moved or sent to someone else while it was deleted comes back there; its task gone, it does not',()=>{
 const w=base(),{after,s}=removeMessage(w,'entry'),moved=change(after,x=>{Object.assign(said(x,'entry'),{taskId:A,movedFrom:{taskId:B,at:at(20),by:'local'}});});
 const back=undo(moved,s).workspace;assert.deepEqual([said(back,'entry').taskId,said(back,'entry').text],[A,'Invented entry']);
 const gone=change(after,x=>{x.messages=x.messages.filter(y=>y.id!=='entry');x.tasks=x.tasks.filter(t=>t.id!==B);});
 assert.deepEqual([undo(gone,s).workspace,undo(gone,s).notes],[null,['The task it was on is gone.']]);
});
const local=(w,version=1,extra={})=>({workspace:structuredClone(w),dirty:false,syncVersion:version,syncBound:true,generation:0,outgoing:null,base:{version,workspace:structuredClone(w)},...extra});
const merge=(mine,theirs,version)=>{const l=m.prepareSync(mine);return m.mergeStale(l,{version,workspace:structuredClone(theirs)},new Set([l.outgoing?.operationId]));};
test('after a sync the words are back on every device, one with older work of its own included; another device’s own deletion stands',()=>{
 const w=base(),{after,s}=removeMessage(w,'ask'),back=undo(after,s).workspace;
 // Synced as deleted, then undone; another device held the deleted copy, or the one before with an edit elsewhere.
 const other=merge({...local(after,2),workspace:change(after,x=>{x.tasks[1].title='Invented rename';}),dirty:true},back,3);assert.equal(said(other.workspace,'ask').text,'Invented ask');assert.equal(other.workspace.tasks[1].title,'Invented rename');
 const older=merge({...local(w,1),workspace:change(w,x=>{x.tasks[1].title='Invented rename';}),dirty:true},back,3);assert.equal(said(older.workspace,'ask').withdrawnAt,undefined);
 const theirs=removeMessage(w,'ask',50).after,both=merge({...local(w,1),workspace:after,dirty:true},theirs,2).workspace;
 const kept=undo(both,s);assert.deepEqual([kept.workspace,kept.notes],[null,['It was deleted on another device too, so it stays deleted.']]);
});

test('an edit discarded comes back; an edit begun since keeps its words too; one of a message changed since is compared',()=>{
 const w=base(),after=change(w,x=>m.discardMessageEdit(x,A,'ask')),s={...step(m.editKept(w,'ask','Invented ask, edited again and not saved yet')),edit:'ask'};
 const back=undo(after,s).workspace;assert.equal(back.editDrafts[0].text,'Invented ask, edited again and not saved yet');
 assert.deepEqual(redo(back,s).workspace.editDrafts,[]);
 const begun=change(after,x=>{m.beginMessageEdit(x,A,'ask');});assert.equal(undo(begun,s).workspace.editDrafts[0].text,'Invented ask, edited again and not saved yet');
 const typed=change(begun,x=>m.updateMessageEdit(x,A,'ask','Invented other words'));assert.equal(undo(typed,s).workspace.editDrafts[0].text,'Invented ask, edited again and not saved yet\n\nInvented other words');
 assert.deepEqual(m.editKept(change(after,x=>{m.beginMessageEdit(x,A,'ask');}),'ask'),[],'nothing typed is no step');
});
test('an unsent message cleared comes back with its pictures, beside words written since, and not once it was sent',()=>{
 const w=change(base(),x=>{x.drafts=[{id:'draft',taskId:A,text:'Invented unsent',replyTo:'ask',images:[image]}];}),after=change(w,x=>{x.drafts=[];});
 const s=step(m.draftKept(w,after,A,'Invented unsent, all of it')),back=undo(after,s).workspace;
 assert.deepEqual(back.drafts,[{id:'draft',taskId:A,text:'Invented unsent, all of it',replyTo:'ask',images:[image]}]);assert.deepEqual(redo(back,s).workspace.drafts.map(d=>[d.text,d.images]),[['',undefined]]);
 const since=change(after,x=>{x.drafts=[{id:'new',taskId:A,text:'Invented newer',replyTo:null}];});
 assert.deepEqual(undo(since,s).workspace.drafts,[{id:'new',taskId:A,text:'Invented unsent, all of it\n\nInvented newer',replyTo:null,images:[image]}]);
 const sent=change(w,x=>{m.setMessageDraft(x,A,'Invented unsent',null);m.submitMessageDraft(x,A,at(20));});assert.deepEqual(m.draftKept(w,sent,A),[],'sent is not cleared');
 const picture=change(w,x=>m.setDraftImages(x,A,[])),p=step(m.draftKept(w,picture,A));assert.deepEqual(undo(picture,p).workspace.drafts[0].images,[image]);
});
test('what was most in a box as it was typed is what clearing it lost; a new message starts again',()=>{
 for(const text of ['Invented words','Invented','Inv'])assert.equal(m.mostTyped('box','d1',text),'');
 assert.equal(m.mostTyped('box','d1',''),'Invented words');
 m.mostTyped('box','d2','Other');m.mostTyped('box','d2','Bye');assert.equal(m.mostTyped('box','d2',''),'Bye','rewritten, not cut down');
});

const entry=(id,a,b,extra={})=>({id,taskId:A,start:at(a),end:at(b),source:'manual',...extra});
const timed=()=>change(base(),x=>{x.entries=[entry('first',0,5),entry('mine',10,40),entry('last',50,60)];}),drop=(w,...ids)=>{const after=ids.reduce((x,id)=>m.deleteTimeEntry(x,id),w);return{after,s:step(m.timeKept(w,after))};};
const spans=w=>w.entries.map(e=>[e.id.length>9?'piece':e.id,(e.start-at(0))/MIN,(e.end-at(0))/MIN]);
test('time deleted comes back in its place; several at once too; Redo deletes them again',()=>{
 for(const ids of [['mine'],['first','mine'],['first','mine','last']]){const w=timed(),{after,s}=drop(w,...ids),back=undo(after,s);assert.deepEqual(bare(back.workspace),bare(w));const again=redo(back.workspace,s);assert.deepEqual(again.workspace.entries,after.entries);assert.deepEqual(bare(undo(again.workspace,s).workspace),bare(w));}
});
test('no minute counts twice: time recorded over the same minutes since is left out of what comes back',()=>{
 const w=timed(),{after,s}=drop(w,'mine'),since=(...more)=>change(after,x=>x.entries.push(...more));
 const all=undo(since(entry('again',5,45)),s);assert.deepEqual([all.workspace,all.notes],[null,['That time has been recorded again since, so it is not counted twice.']]);
 const middle=undo(since({...entry('again',20,30),taskId:B}),structuredClone(s));assert.deepEqual(spans(middle.workspace),[['first',0,5],['mine',10,20],['piece',30,40],['last',50,60],['again',20,30]]);assert.match(middle.notes[0],/only the rest is back/);
 const s2=structuredClone(s),part=undo(since(entry('again',30,55)),s2).workspace;assert.deepEqual(spans(part)[1],['mine',10,30]);assert.deepEqual(redo(part,s2).workspace.entries.some(e=>e.id==='mine'),false);
 const running=undo(change(after,x=>m.startTimer(x,core,B,'invented-mac',at(25))),structuredClone(s)).workspace;assert.deepEqual(spans(running)[1],['mine',10,25]);
 // An agent’s time and another device’s focused time count by their own rules.
 const agent=undo(since({...entry('robot',10,40),actor:'agent',source:undefined}),structuredClone(s)).workspace;assert.deepEqual(spans(agent)[1],['mine',10,40]);
 // What overlapped before still does.
 const twice=change(w,x=>x.entries.push(entry('over',30,45))),d=drop(twice,'mine');assert.deepEqual(bare(undo(d.after,d.s).workspace),bare(twice));
});
test('time cut short on coming back is whole again, a timer’s by a correction, less what was recorded since',()=>{
 for(const run of [false,true]){
  const w=change(base(),x=>{if(run){m.startTimer(x,core,A,'invented-mac',at(0));m.stopTimer(x,core,at(30));}else x.entries=[{...entry('away',0,30),source:'focus',device:'invented-mac'}];}),id=w.entries[0].id;
  const cut=run?m.correctTimerEnd(w,core,w.entries[0].timerRun.id,at(0),'away',at(31)):change(w,x=>{x.entries[0].end=at(0);}),s=step(m.timeKept(w,cut));
  const back=undo(cut,s).workspace;assert.deepEqual([back.entries[0].id,back.entries[0].end],[id,at(30)]);const again=redo(back,s).workspace;assert.equal(again.entries[0].end,at(0));
  assert.equal(undo(change(cut,x=>x.entries.push(entry('since',10,20,{taskId:B}))),structuredClone(s)).workspace.entries[0].end,at(10));
 }
});
test('time on a task merged into another comes back there; deleted on another device too, it stays deleted',()=>{
 const w=timed(),{after,s}=drop(w,'mine'),merged=m.mergeTasks(after,A,B,at(70)).workspace;assert.equal(undo(merged,s).workspace.entries.find(e=>e.id==='mine').taskId,B);
 const both=merge({...local(w,1),workspace:after,dirty:true},change(drop(w,'mine').after,x=>{x.tasks[0].title='Invented rename';}),2).workspace;
 assert.deepEqual(undo(both,s).notes,['It was deleted on another device too, so it stays deleted.']);
});

test('a focus ended begins again as it was; not once another has begun, its time is over or its tasks are finished',()=>{
 const w=change(base(),x=>{m.startFocus(x,[A,B],at(0),at(200));}),after=change(w,x=>{m.endFocus(x);}),s=step(m.focusKept(w));
 assert.deepEqual(undo(after,s).workspace.focus,w.focus);assert.equal(redo(w,s).workspace.focus,undefined);
 assert.equal(undo(change(after,x=>m.startFocus(x,B,at(20))),s).workspace,null);assert.deepEqual(undo(after,s,201).notes,['Its time is over.']);
 assert.equal(undo(change(after,x=>{x.tasks[0].state='done';}),s).workspace.focus.taskId,B);
});
test('an awaited reply dismissed waits again, on another device with dismissals of its own too',()=>{
 const w=change(base(),x=>{m.dismissAwaiting(x,'other',at(0));}),after=change(w,x=>{m.dismissAwaiting(x,'ask',at(6));}),s=step(m.awaitingKept('ask')),back=undo(after,s).workspace;
 assert.deepEqual(back.awaitingDismissals.map(d=>d.message),['other']);assert.deepEqual(redo(back,s).workspace.awaitingDismissals.map(d=>d.message),['other','ask']);
 const theirs=merge({...local(after,2),workspace:change(after,x=>{m.dismissAwaiting(x,'answer',at(7));}),dirty:true},back,3).workspace;assert.deepEqual(theirs.awaitingDismissals.map(d=>d.message).sort(),['answer','other']);
});
test('a relation removed is back, once, and Redo removes it again',()=>{
 const none=base(),w=m.applyLinkEdit(none,m.previewLinkEdit(none,{kind:'set',from:A,to:B,type:'fs',lag:60,blocking:true,note:'Invented note'},at(1)),at(1)),id=Object.keys(m.effectiveLinkState(w).snapshot.links)[0];
 const after=m.applyLinkEdit(w,m.previewLinkEdit(w,{kind:'remove',id},at(2)),at(2)),s=step(m.linkKept(w,id)),links=x=>Object.values(m.effectiveLinkState(x).snapshot.links).map(r=>[r.from,r.to,r.type,r.lag,r.blocking,r.note]);
 assert.deepEqual(links(after),[]);const back=undo(after,s).workspace;assert.deepEqual(links(back),[[A,B,'fs',60,true,'Invented note']]);assert.equal(undo(back,s).workspace,null);assert.deepEqual(links(redo(back,s).workspace),[]);
});
test('a need removed is back beside one added since; one that would go round in a circle stays off',()=>{
 const C=uid(3),D=uid(4),w=change(base(),x=>{x.tasks.push({...m.newTask('Invented three',null,x),id:C},{...m.newTask('Invented four',null,x),id:D});x.tasks[0].dependencies=[B,C];}),after=change(w,x=>{x.tasks[0].dependencies=[C];}),s=m.recordStep(w,after,'removed a need',A);
 const since=change(after,x=>{x.tasks[0].dependencies=[C,D];});assert.deepEqual(undo(since,s).workspace.tasks[0].dependencies,[B,C,D]);
 const round=undo(change(after,x=>{x.tasks[1].dependencies=[A];}),s);assert.deepEqual([round.workspace,round.skipped],[null,['Invented one']]);
});
test('a repeat stopped goes on; not beside the next one another device has opened. A second deadline removed is back',()=>{
 const none=base(),w=m.applyRepeat(none,m.previewRepeat(none,A,{every:1,unit:'day',time:'09:00',timeZone:'UTC',starts:'2026-12-25'},at(0)),true),after=m.applyRepeat(w,m.previewRepeat(w,A,null,at(1)),true),s=m.recordStep(w,after,'stopped',A,undefined,true);
 assert.equal(s.blocked,undefined);assert.deepEqual(undo(after,s).workspace.tasks[0].repeat,w.tasks[0].repeat);
 const open=change(after,x=>x.tasks.push({...m.newTask('Invented next',null,x),id:uid(9),repeat:{...w.tasks[0].repeat,index:2}}));assert.deepEqual(undo(open,s).skipped,['Invented one']);
 const two=change(none,x=>{x.tasks[0].due=at(500);x.tasks[0].hardDeadline=at(900);}),one=change(two,x=>{delete x.tasks[0].hardDeadline;});assert.equal(undo(one,m.recordStep(two,one,'removed',A)).workspace.tasks[0].hardDeadline,at(900));
});
