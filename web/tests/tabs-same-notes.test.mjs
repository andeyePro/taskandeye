import {after,test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {readFile} from 'node:fs/promises';
const kernel=JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'));
const stubs={core:'export const loadCore=async()=>({});',dom:'export const noticeVersion=0,message=t=>__page.said.push(String(t)),error=e=>__page.said.push(String(e?.message??e));',outline:'export const refreshBreadcrumb=()=>{},refreshSearch=()=>{},listSoon=()=>{};',
 'native-owner':"export const inNativeMode=()=>false,nativeNodeHead=()=>'',submitNativeCommand=()=>{};",'native-control':'export const submitNativeControl=()=>{};','agent-connections':'export const connectedPersonas=()=>[];'};
const result=await build({stdin:{contents:`export * from './src/app/state';export {local as held,selected as open,setRender,setSelected} from './src/app/state';export {bindTaskEditor,catchUpTaskEdits,flushTaskEditor,taskEditorValue,taskEditorDraftsReady,taskEditStorageFailed,taskEditExport,recordEditorSaves,captureRecord,prepareCaptureRecord,changeCaptureRecord,discardCaptureRecord,wordsBack} from './src/app/task-editor';export {recordStep,applyStep,History} from './src/undo-history';export {noteTyped,startTypedLog,typedTiming} from './src/app/typed-log';export {workspace,newTask} from './src/model';export {read,write,onOtherTabSave,storageTiming} from './src/storage';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},
 define:{TASKANDEYE_LINK_KERNEL_BASE64:kernel,'globalThis.TASKANDEYE_BETA':'true',document:'__page',setTimeout:'__later',sessionStorage:'__session',indexedDB:'__idb',BroadcastChannel:'__Channel'},banner:{js:'const __page=globalThis.newPage(),__later=(f,ms,...a)=>setTimeout(()=>{if(!__page.closed)f(...a);},(ms??0)/40+globalThis.late()),__session=__page.session,__idb={open:()=>indexedDB.open(__page)},__Channel=class extends BroadcastChannel{constructor(n){super(n);__page.channel=this;}postMessage(m){if(!__page.closed)super.postMessage(m);}};'},bundle:true,write:false,format:'esm',platform:'node',logLevel:'error',
 plugins:[{name:'page',setup(b){
  // TRACE: nobody here takes a word out, so a join that drops one was given the wrong copy to begin from.
  if(process.env.TRACE){b.onResolve({filter:/\/text-merge$/},a=>a.namespace==='joins'?undefined:({path:'joins',namespace:'joins'}));b.onLoad({filter:/.*/,namespace:'joins'},()=>({contents:`import*as real from ${JSON.stringify(new URL('../src/text-merge.ts',import.meta.url).pathname)};const words=s=>s.match(/[ABC]\\d+-\\d+z/g)??[],seen=f=>(...a)=>{const r=f(...a),out=words(r.text);for(const w of new Set([...words(a.at(-2)),...words(a.at(-1))]))if(!out.includes(w))globalThis.dropped?.(__page,w,a.map(s=>s.slice(-260)),new Error().stack);return r;};export const joinText=seen(real.joinText),joinAll=seen(real.joinAll);`,resolveDir:'/'}));}
  b.onResolve({filter:/\/(core|dom|outline|native-owner|native-control|agent-connections)$/},a=>/node_modules/.test(a.importer)?undefined:({path:a.path.split('/').at(-1),namespace:'stub'}));b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:stubs[a.path],loader:'js'}));}}]});
const code=Buffer.from(result.outputFiles[0].text).toString('base64');let copies=0;
// How long this one waits: mostly not at all, now and then for longer than a pause in typing lasts.
const SLOW=Number(process.env.SLOW??.5);
globalThis.late=()=>Math.random()<SLOW*.4?Math.random()**3*SLOW*160:0;
const taken=[],wordsIn=w=>new Set(w?.workspace.tasks.flatMap(t=>`${t.title}\n${t.context}`.match(/[ABC]\d+-\d+z/g)??[])),watch=next=>{const now=wordsIn(next);for(const w of wordsIn(data.get('active')))if(!now.has(w))taken.push(w);};
const data=globalThis.__data=new Map();let last=Promise.resolve();
globalThis.IDBKeyRange={bound(){return null;}};
globalThis.indexedDB={open(page){const r={};setTimeout(()=>{if(page.closed)return;r.result={close(){},transaction(){
 let end;const before=last,tx={pending:0,done:false},puts=[];last=new Promise(resolve=>{end=resolve;});
 const finish=how=>{if(tx.done)return;tx.done=true;end();setTimeout(()=>how==='abort'?tx.onabort?.():tx.oncomplete?.());};
 let turn=before;
 // Its requests are answered in the order they were made.
 const ask=run=>{const q={};tx.pending++;turn=turn.then(()=>new Promise(answered=>setTimeout(()=>{answered();if(tx.done)return;if(page.closed){tx.done=true;end();return;}q.result=run();if(tx.done)return;q.onsuccess?.();if(--tx.pending===0)setImmediate(()=>{if(tx.done||tx.pending)return;if(page.closed){tx.done=true;end();return;}for(const put of puts)put();finish('complete');});},late())));return q;};
 tx.abort=()=>finish('abort');
 tx.objectStore=()=>({get:key=>ask(()=>structuredClone(data.get(key))),getAllKeys:()=>ask(()=>[]),getAll:()=>ask(()=>[]),delete:key=>ask(()=>{puts.push(()=>data.delete(key));}),put(value,key){const copy=structuredClone(value);return ask(()=>{puts.push(()=>{if(key==='active')watch(copy);data.set(key,copy);});});}});
 return tx;}};r.onsuccess?.();},late());return r;}};
// A page: the open task's title and notes, new elements at each redraw except the one typed in.
globalThis.newPage=()=>{
 const page={said:[],nodes:new Map(),session:(s=>({getItem:k=>s.get(k)??null,setItem:(k,v)=>{s.set(k,v);}}))(globalThis.session??new Map()),body:{},activeElement:null,visibilityState:'visible',addEventListener(){},querySelectorAll:()=>[],getElementById:id=>page.nodes.get(id)??null,
  querySelector:s=>s==='.task-editor-actions'?{set outerHTML(_){},querySelector:()=>null}:s==='.task-title'?{classList:{toggle(){}}}:null};
 page.activeElement=page.body;globalThis.pages.push(page);return page;
};
globalThis.pages=[];
// Its caret goes to the end when its value is set, as a text box's does, and typing goes in at the caret.
// What a crash leaves: every page's own record of what was typed (src/typed-log.ts), written as the key is pressed.
const kept=new Map();globalThis.localStorage={getItem:k=>kept.get(k)??null,setItem:(k,v)=>{kept.set(k,v);},removeItem:k=>{kept.delete(k);},key:i=>[...kept.keys()][i]??null,get length(){return kept.size;}};
globalThis.HTMLTextAreaElement=class{};globalThis.session=undefined;
const field=(page,id,text)=>({id,text,caret:text.length,isConnected:true,classList:{toggle(){}},get value(){return this.text;},set value(v){this.text=v;this.caret=v.length;},get selectionStart(){return this.caret;},get selectionEnd(){return this.caret;},
 setSelectionRange(a){this.caret=a;},type(c){this.text=this.text.slice(0,this.caret)+c+this.text.slice(this.caret);this.caret+=c.length;this.oninput();},focus(){page.activeElement=this;},matches:()=>false,closest:()=>null});
// Its timers and its hearing of other tabs end with it.
const close=tab=>{tab.closed=tab.page.closed=true;clearTimeout(tab.held);tab.page.channel.close();};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// `session`: the tab's own storage, which a reload keeps.
async function openTab(session=new Map()){
 globalThis.session=session;
 const t=await import('data:text/javascript;base64,'+Buffer.from(Buffer.from(code,'base64')+'\n//'+(++copies)).toString('base64')),page=globalThis.pages.at(-1);
 const tab={t,page,session,asleep:false,closed:false,typedAt:0,drawn:null,held:null};
 tab.render=()=>{
  if(tab.closed)return;const w=t.held.workspace,task=w.tasks.find(x=>x.id===t.open);if(!task)return;
  const same=tab.drawn===task.id,value=t.taskEditorValue(w,task);
  for(const [id,text] of [['edit-title',value.title],['edit-context',value.context]]){const was=page.nodes.get(id);if(same&&was&&page.activeElement===was)continue;if(was){was.isConnected=false;if(page.activeElement===was)page.activeElement=page.body;}page.nodes.set(id,field(page,id,text));}
  tab.drawn=task.id;t.bindTaskEditor();
 };
 tab.background=()=>{clearTimeout(tab.held);if(page.activeElement?.id&&Date.now()-tab.typedAt<30){tab.held=setTimeout(tab.background,10);return;}tab.render();};
 t.setRender(tab.render,tab.background);t.setWorkspaceReady(t.taskEditorDraftsReady);
 tab.catchUp=()=>{if(tab.closed||!t.held||!t.core)return;void Promise.all([t.adoptNewerSave(),t.catchUpTaskEdits()]).then(([a,b])=>{if(a||b)setTimeout(tab.background,late());});};
 t.onOtherTabSave(()=>{if(!tab.asleep)setTimeout(tab.catchUp,late());});
 t.storageTiming.attempt=1e7;t.storageTiming.total=1e9;await t.loadState();t.typedTiming.settled=150;t.typedTiming.others=600;await t.taskEditorDraftsReady();t.startTypedLog();return tab;
}
const drops=[];globalThis.dropped=(page,word,given,stack)=>drops.push({page,word,given,by:stack.split('\n').slice(2,7).map(l=>/at (\S+)/.exec(l)?.[1]).join(' < ')});
const SEEDS=Number(process.env.SEEDS??6),FROM=Number(process.env.FROM??1);
test('words typed in the same notes and titles from three tabs at once are all kept',async()=>{
 const lost=[];
 for(let seed=FROM;seed<FROM+SEEDS;seed++){
  let x=seed*48271%2147483647;const random=n=>{x=x*48271%2147483647;return x%n;};
  data.clear();kept.clear();globalThis.pages.length=0;
  const first=await openTab(),w=first.t.held.workspace;close(first);const ids=w.tasks.slice(0,2).map(t=>t.id);
  const tabs=[await openTab(),await openTab(),await openTab()],typed=[],log=[];drops.length=0;taken.length=0;
  const work=async at=>{
   for(let i=0;i<30;i++){
    const tab=tabs[at],{t,page}=tab,what=random(20),note=s=>log.push(`${'ABC'[at]}${i} ${s}`);
    if(!t.open||what<4){const id=ids[random(ids.length)];page.activeElement=page.body;t.setSelected(id);tab.render();note('open '+ids.indexOf(id));}
    if(what===4){tab.asleep=true;await wait(random(30));tab.asleep=false;tab.catchUp();note('slept');}
    else if(what===5){void t.commit(c=>{c.workspace.tasks[2].context='Other '+at+i;return{...c,dirty:true};},true).then(tab.background);note('other save');}
    else if(what===6&&i>3){
     // Reloaded, or ended by the phone, with whatever was on its way to storage lost.
     close(tab);tabs[at]=await openTab(tab.session);tabs[at].t.setSelected(ids[random(ids.length)]);tabs[at].render();note('reload');
    }else if(what>6){
     const id=what<11?'edit-title':'edit-context',text=`${'ABC'[at]}${seed}-${i}z`,el=page.nodes.get(id);page.activeElement=el;el.caret=el.value.length;
     const before=el.value;
     const added=(id==='edit-title'?' ':'\n')+text;for(const c of random(3)?added:[added]){const f=page.nodes.get(id);tab.typedAt=Date.now();const was=f.value;f.type(c);t.noteTyped(id==='edit-title'?'title':'notes',t.open,was,f.value);if(random(4)===0)await wait(random(4));}
     const f=page.nodes.get(id);if(!f.value.includes(text))note('SLIP '+text);
     typed.push({at,text,id,task:ids.indexOf(t.open)});note(`${id} ${text} task ${ids.indexOf(t.open)} on "${before.slice(-30)}"`);
     if(random(3)){page.activeElement=page.body;if(random(5))f.onchange?.();f.onblur?.();}
    }
    await wait(random(25));
   }
   tabs[at].page.activeElement=tabs[at].page.body;for(const id of['edit-title','edit-context'])tabs[at].page.nodes.get(id)?.onblur?.();
  };
  await Promise.all([0,1,2].map(work));
  let missing;for(let n=0;n<400;n++){await wait(20);const all=JSON.stringify(data.get('active').workspace.tasks);missing=typed.filter(m=>!all.includes(m.text));if(!missing.length)break;}
  for(const word of taken)lost.push(`seed ${seed}: a save took ${word} out`);
  for(const m of missing)lost.push(`seed ${seed}: ${m.text} in ${m.id} of task ${m.task}`);
  if(process.env.TRACE)console.log(`seed ${seed}: ${typed.length} words, ${missing.length} lost, ${log.filter(l=>l.includes("SLIP")).length} slips, ${taken.length} taken out, ${/put back: \d/.test(kept.get('taskandeye-sync-problems-v1')??'')?(kept.get('taskandeye-sync-problems-v1').match(/this page|a page closed/g)??[]).join('+'):'none'} put back, longest ${Math.max(...data.get("active").workspace.tasks.map(t=>t.context.length))}\n${missing.length?missing.map(m=>JSON.stringify({...m,log:[...kept].some(([k,v])=>k.includes('typed-v1')&&v.includes(m.text)),drafts:JSON.stringify([...data]).includes(m.text)})).join('\n')+'\n'+tabs.map((tab,i)=>`${'ABC'[i]} ${tab.t.open===ids[0]?0:1} fields ${JSON.stringify(['edit-title','edit-context'].map(f=>tab.page.nodes.get(f)?.value.slice(-160)))} failure ${tab.t.saveFailure} pending ${tab.t.pendingWrites} ${JSON.stringify(tab.t.taskEditExport()).slice(0,900)} said ${JSON.stringify(tab.page.said.slice(-6))}`).join('\n')+'\n'+drops.filter(d=>missing.some(m=>m.text===d.word)).map(d=>JSON.stringify({word:d.word,by:d.by,given:d.given})).join('\n')+'\n'+log.join('\n'):''}`);
  for(const tab of tabs){assert.equal(tab.t.saveFailure,null);close(tab);}
 }
 assert.deepEqual(lost,[]);
});
test('notes another tab stored, not drawn here yet, are kept when a title and then the notes are typed here',async()=>{
 data.clear();const first=await openTab(),id=first.t.held.workspace.tasks[0].id;close(first);
 const a=await openTab(),b=await openTab(),type=(tab,field,text)=>{const f=tab.page.nodes.get(field);tab.page.activeElement=f;f.caret=f.value.length;f.type(text);};
 for(const tab of[a,b]){tab.asleep=true;tab.t.setSelected(id);tab.render();}
 // A typed-in field holds the redraw back (app.ts), here for as long as this takes.
 a.background=()=>{};a.t.setRender(()=>{},()=>{});
 type(b,'edit-context','\nInvented notes of B');type(b,'edit-title',' title of B');
 for(let n=0;n<4000&&!['title of B','notes of B'].every(x=>JSON.stringify([...data]).includes(x));n++)await wait(1);
 // Closed before its draft became the task's, which A now holds alone.
 close(b);
 await a.t.catchUpTaskEdits();type(a,'edit-title',' title of A');type(a,'edit-context','\nInvented notes of A');
 const words=['notes of A','notes of B','title of A','title of B'];
 let all;for(let n=0;n<400;n++){await wait(10);all=JSON.stringify([...data]);if(words.every(x=>all.includes(x)))break;}
 await wait(400);all=JSON.stringify([...data]);assert.deepEqual(words.filter(x=>!all.includes(x)),[]);
 close(a);
});
test('a draft another tab wrote on newer notes than this tab has seen is not put back onto the older ones',async()=>{
 data.clear();const first=await openTab(),id=first.t.held.workspace.tasks[0].id;close(first);
 const c=await openTab(),b=await openTab(),type=(tab,text)=>{const f=tab.page.nodes.get('edit-context');tab.page.activeElement=f;f.caret=f.value.length;f.type(text);},has=(text,where='')=>JSON.stringify([...data].filter(([k])=>k.startsWith(where))).includes(text),until=async f=>{for(let n=0;n<400&&!f();n++)await wait(3);assert.ok(f());};
 for(const tab of[b,c]){tab.asleep=true;tab.t.setSelected(id);tab.render();}
 // C's first line is saved, and its second is a draft on top of it. B has heard of neither save.
 type(c,'\nFirst line');c.page.activeElement=c.page.body;await until(()=>has('First line','active'));type(c,'\nSecond line');await until(()=>has('Second line','task-edits'));
 await b.t.catchUpTaskEdits();b.render();await wait(30);
 // C types on before it hears of what B made of its draft.
 type(c,'\nThird line');for(const tab of[b,c]){tab.asleep=false;tab.catchUp();}
 await until(()=>has('Third line','active'));c.page.activeElement=c.page.body;await wait(300);
 const notes=data.get('active').workspace.tasks.find(t=>t.id===id).context;for(const line of['First line','Second line','Third line'])assert.ok(notes.includes(line),line+' in '+notes);
 for(const tab of[b,c])close(tab);
});
test('Undo after another tab’s notes were joined takes out what was typed here alone, and Redo brings it back',async()=>{
 data.clear();const first=await openTab(),id=first.t.held.workspace.tasks[0].id;close(first);
 const a=await openTab(),b=await openTab(),{t}=a,type=(tab,text)=>{const f=tab.page.nodes.get('edit-context');tab.page.activeElement=f;f.caret=f.value.length;f.type(text);},notes=()=>t.held.workspace.tasks.find(x=>x.id===id).context,began=notes();
 // As app/undo.ts records a save.
 const history=new t.History();
 t.recordEditorSaves((label,target,transform,o)=>{let before;return t.commit(c=>{const prior=structuredClone(c.workspace),next=transform(c);before=next?prior:undefined;return next;},o.publish,o.commit).then(saved=>{if(before){o.without?.(before);const step=t.recordStep(before,saved.workspace,label,target,o.visit);if(step)history.record(step);}return saved;});});
 for(const tab of[a,b]){tab.asleep=true;t.setSelected(id);tab.t.setSelected(id);tab.render();}
 type(b,'\nInvented line of B');for(let n=0;n<4000&&!JSON.stringify([...data]).includes('line of B');n++)await wait(1);close(b);
 type(a,'\nInvented line of A');for(let n=0;n<400&&!(notes().includes('line of A')&&history.next('undo'));n++)await wait(5);
 // What another device or tab saves after it stays too.
 await t.commit(c=>{const x=c.workspace.tasks.find(x=>x.id===id);x.context='Saved since\n'+x.context;return{...c,dirty:true};},true);
 const all=notes();for(const line of['line of A','line of B','Saved since'])assert.ok(all.includes(line),line+' in '+all);
 const step=history.next('undo'),undone=t.applyStep(t.held.workspace,step,'undo');
 assert.equal(undone.workspace.tasks.find(x=>x.id===id).context,`Saved since\n${began}\nInvented line of B`);
 assert.deepEqual(t.applyStep(undone.workspace,step,'redo').workspace.tasks.find(x=>x.id===id).context.split('\n').sort(),all.split('\n').sort());
 close(a);
});
test('a new task discarded comes back in its tab, not over one another tab has begun since, and is stored',async()=>{
 data.clear();const a=await openTab(),b=await openTab(),write=async(tab,title)=>{await tab.t.prepareCaptureRecord(null);await tab.t.changeCaptureRecord(tab.t.captureRecord().scope,{title,context:title+' notes'});};
 await write(a,'Invented thought');const draft=a.t.captureRecord().draft,step={kind:'capture',draft};
 await a.t.discardCaptureRecord(a.t.captureRecord().scope,draft.revision);assert.equal(JSON.stringify([...data]).includes('Invented thought'),false);
 await b.t.catchUpTaskEdits();await write(b,'Invented other');await a.t.catchUpTaskEdits();
 assert.equal(await a.t.wordsBack(step,'undo'),false,'the step waits');assert.equal(a.t.captureRecord().draft.title,'Invented other');
 await a.t.discardCaptureRecord(a.t.captureRecord().scope,a.t.captureRecord().draft.revision);
 assert.equal(await a.t.wordsBack(step,'undo'),true);assert.deepEqual([a.t.captureRecord().draft.title,a.t.captureRecord().draft.context],['Invented thought','Invented thought notes']);
 assert.equal(JSON.stringify([...data]).includes('Invented thought notes'),true);
 assert.equal(await a.t.wordsBack(step,'redo'),true);assert.equal(a.t.captureRecord().draft,undefined);
 close(a);close(b);
});
// The last pages' timers would keep the process a while.
after(()=>setTimeout(()=>process.exit(),50));
