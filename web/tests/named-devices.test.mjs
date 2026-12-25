process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const{workspace,newTask,validate,declareFeatures,upgradeWorkspace,assertWorkspaceUpgrade,WORKSPACE_FEATURES}=await import('../.test-output/model.mjs');
const declared=w=>{declareFeatures(w);return validate(w);};
const{hiddenKinds,setKindHidden,validateDeviceKinds,dropGoneDevices,hiddenCharacters,nameKey,renameProblem,setDeviceName,validDeviceName,validateDeviceNames,addUnlinkedDevice,renameUnlinkedDevice,removeUnlinkedDevice,linkUnlinkedDevice,unlinkedDevices,unlinkedQuestion,tieTarget}=await import('../.test-output/device-names.mjs');
const{mergeWorkspaces,withAdditions}=await import('../.test-output/merge.mjs');
const{agentDeviceTag,deviceTag,labelKinds}=await import('../.test-output/platform.mjs');
const{loadNextMode}=await import('../.test-output/next-mode.mjs');
const nav=await import('../.test-output/priority-navigation.mjs');
const h=await import('../.test-output/hosted.mjs');
const{applyAction}=await import('../.test-output/agent-exchange.mjs');
const{checkProjection,problem}=await import('../scripts/hosted-agent/projection.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const PRO='00000000-0000-4000-8000-0000000000a1',AIR='00000000-0000-4000-8000-0000000000a2',PHONE='00000000-0000-4000-8000-0000000000a3',GONE='00000000-0000-4000-8000-0000000000a4';
const fri=(h,m=0)=>Date.UTC(2026,9,30,h,m),MAC=['computer','mac'],IPHONE=['phone','iphone'];
const plain=()=>{const w=workspace('empty');w.tasks.push(newTask('Invented task'));return w;};
const named=(w,id,name,at)=>{const x=structuredClone(w);assert.equal(setDeviceName(x,id,name,at),true);return validate(x);};
// The account's devices as the hosted build reads them from its directory, signed in on `here`.
const day=d=>`2026-10-${String(d).padStart(2,'0')}T09:00:00.000Z`;
const signedIn=here=>nav.setOwnDevices({here,devices:[{id:PRO,label:'Safari on Mac',created:day(1)},{id:AIR,label:'Safari on Mac',created:day(2)},{id:PHONE,label:'Safari on iPhone',created:day(3)}]});

test('a tie is on:device:<lower-case id>, a need of its own beside the kinds; agents may send it as they send on:mac',()=>{
 assert.equal(deviceTag(`on:device:${PRO}`),`device:${PRO}`);assert.equal(deviceTag(` on:device:${PRO} `),`device:${PRO}`);
 for(const bad of[`on:device:${PRO.toUpperCase()}`,'on:device:MacBookPro','on:device:',`on:device:${PRO}x`,`device:${PRO}`])assert.equal(deviceTag(bad),null,bad);
 assert.equal(agentDeviceTag(`on:device:${PRO}`),true);assert.equal(agentDeviceTag(`on:device:${PRO.toUpperCase()}`),false);assert.equal(agentDeviceTag(' on:mac'),false);
});

test('a device name is 1 to 24 characters with no space at either end; a record is one device’s id, time and name; anything else refuses',()=>{
 for(const name of['MacBookPro','x'.repeat(24),'Work Mac','Mac 🍎','Mac\u00a0Pro','👩‍💻','🏴󠁧󠁢󠁳󠁣󠁴󠁿 Mac'])assert.equal(validDeviceName(name),true,name);
 for(const name of['','x'.repeat(25),' MacBookPro','MacBookPro ','Mac\u0007','\u200b','Mac\u200bPro','Mac\u202eorP','Mac\u2066Pro','Mac\ufeff','Mac\u200ePro','Mac\u00adPro','Mac\u061cPro','Mac\u180ePro','\u3164','Mac\u115f','Mac\u1160','\uffa0Mac','Mac\u034fPro','\u2800','\u3000','\u200d',1,null])assert.equal(validDeviceName(name),false,JSON.stringify(name));
 const w=named(plain(),PRO,'MacBookPro',1000);assert.deepEqual(w.deviceNames,[{id:PRO,at:1000,name:'MacBookPro'}]);
 for(const bad of[{id:'MacBookPro',at:1,name:'MacBookPro'},{id:PRO.toUpperCase(),at:1,name:'MacBookPro'},{id:PRO,at:-1,name:'MacBookPro'},{id:PRO,at:1,name:''},{id:PRO,at:1,name:'MacBookPro',extra:1},{id:PRO,at:1},null,[]]){
  const x=structuredClone(w);x.deviceNames=[bad];assert.throws(()=>validate(x),/device name/i,JSON.stringify(bad));
 }
 assert.equal(hiddenCharacters('Mac\u200bPro'),true);assert.equal(hiddenCharacters('👩‍💻'),false,'an emoji’s joiner is not hidden text');
 assert.equal(nameKey('Mac\u200d Pro\ufe0f'),nameKey('mac pro'));assert.equal(nameKey('🏴󠁧󠁢󠁳󠁣󠁴󠁿 MAC'),nameKey('🏴 mac'),'tags, joiners and variation selectors do not make a name different');assert.notEqual(nameKey('Mac 1'),nameKey('Mac 2'));
 const twice=structuredClone(w);twice.deviceNames.push({id:PRO,at:2,name:'Other'});assert.throws(()=>validate(twice),/device name/i);
 assert.throws(()=>validateDeviceNames({deviceNames:{}}),/device names/i);
});

test('Rename, in the Devices list and the Device popover, says the same of a name it will not save: hidden characters first, then an empty or invalid name, then one another device has',()=>{
 const taken=new Set([nameKey('MacBookPro')]);
 assert.equal(renameProblem('Studio',taken),null);
 assert.equal(renameProblem('Mac​Pro',taken),'That name has hidden characters.');
 assert.equal(renameProblem('​',taken),'That name has hidden characters.');
 for(const name of['','x'.repeat(25),'Mac\u0007'])assert.equal(renameProblem(name,taken),'Type a name',JSON.stringify(name));
 for(const name of['macbookpro','MacBookPro️','MacBook‍Pro'])assert.equal(renameProblem(name,taken),'Another device has that name',JSON.stringify(name));
});

test('merge: two devices renaming different devices keep both; the same device keeps the later name; a tie merges as any tag',()=>{
 const base=plain(),check=validate,a=named(base,PRO,'MacBookPro',100),b=named(base,AIR,'MacBookAir',200);
 const both=mergeWorkspaces(base,a,b,check);assert.ok('workspace' in both,both.cannot);
 assert.deepEqual(Object.fromEntries(both.workspace.deviceNames.map(d=>[d.id,d.name])),{[PRO]:'MacBookPro',[AIR]:'MacBookAir'});assert.deepEqual(both.workspace.requiredFeatures,['device-names-v1']);
 const first=named(base,PRO,'Desk',300),second=named(base,PRO,'MacBookPro',400);
 for(const[l,r]of[[first,second],[second,first]]){const m=mergeWorkspaces(base,l,r,check);assert.ok('workspace' in m,m.cannot);assert.deepEqual(m.workspace.deviceNames,[{id:PRO,at:400,name:'MacBookPro'}]);}
 const tieA=named(base,PRO,'Alpha',500),tieB=named(base,PRO,'Beta',500);
 assert.deepEqual(mergeWorkspaces(base,tieA,tieB,check).workspace.deviceNames,mergeWorkspaces(base,tieB,tieA,check).workspace.deviceNames,'two renames at one instant settle alike everywhere');
 const tag=structuredClone(a);tag.tasks[0].tags=[`on:device:${PRO}`];const edited=structuredClone(a);edited.tasks[0].title='Invented task, renamed';
 const m=mergeWorkspaces(a,declared(tag),edited,check);assert.ok('workspace' in m,m.cannot);
 assert.deepEqual([m.workspace.tasks[0].title,m.workspace.tasks[0].tags],['Invented task, renamed',[`on:device:${PRO}`]]);
});

function desk(){
 const w=workspace('empty'),pack=newTask('Board pack'),call=newTask('Call the garage'),photo=newTask('Photograph the label');
 pack.priority=1;pack.tags=[`on:device:${PRO}`];call.priority=2;photo.priority=3;photo.tags=['on:iphone'];w.tasks=[pack,call,photo];
 w.deviceNames=[{id:PRO,at:1,name:'MacBookPro'},{id:AIR,at:1,name:'MacBookAir'}];w.version=2;w.requiredFeatures=['device-names-v1','retained-task-metadata-v1'];const valid=validate(w);return{w:valid,pack:valid.tasks[0]};
}
const titles=(w,here,now=fri(9))=>nav.nextCandidates(core,w,[],now,0,2,new Set(),'auto',undefined,here).map(c=>c.task.title);

test('Next skips a task tied to another of the owner’s devices, as it skips a Mac task on the iPhone, names that device, and still knows the kinds',()=>{
 signedIn(PRO);const{w}=desk();
 assert.deepEqual(titles(w,[...MAC,`device:${PRO}`]),['Board pack','Call the garage']);
 assert.deepEqual(titles(w,[...MAC,`device:${AIR}`]),['Call the garage'],'the other Mac skips it');
 assert.deepEqual(titles(w,[...IPHONE,`device:${PHONE}`]),['Call the garage','Photograph the label'],'the iPhone skips it, and offers its own kind');
 assert.deepEqual(titles(w,null),['Board pack','Call the garage','Photograph the label'],'a device that cannot be told leaves nothing out');
 const waits=nav.nextWaits(core,w,[],fri(9),0,new Set(),'auto',undefined,[...MAC,`device:${AIR}`]);assert.equal(waits.get(w.tasks[0].id),'device');
 w.tasks[1].state='done';
 assert.equal(nav.emptyNextMessage(w,nav.nextWaits(core,w,[],fri(9),0,new Set(),'auto',undefined,[...MAC,`device:${AIR}`]),0,undefined,[...MAC,`device:${AIR}`]),'Nothing to do on this Mac. 2 tasks need MacBookPro or an iPhone.');
 assert.equal(nav.needLabel(w,`device:${PRO}`),'MacBookPro');assert.equal(nav.needText([`device:${PRO}`],w),'MacBookPro');
 assert.equal(nav.needLabel(w,`device:${PHONE}`),'Safari on iPhone','a device never renamed is called by its label');
});

test('an urgent task tied to another device is warned by its name; a fresh answer on it stays offered anywhere',()=>{
 signedIn(PRO);const{w,pack}=desk();pack.hardDeadline=fri(17);pack.estimate=60;w.requiredFeatures=['basic-date-continuity-v1','device-names-v1','retained-task-metadata-v1'];
 const urgent=here=>nav.urgentElsewhere(core,w,[],fri(9),new Set(),'auto',undefined,here);
 assert.deepEqual(urgent([...MAC,`device:${AIR}`]).map(c=>c.task.title),['Board pack']);
 assert.equal(nav.elsewhereText(w,urgent([...MAC,`device:${AIR}`]),fri(9),'en-GB'),'Needs MacBookPro, due today 17:00: Board pack');
 assert.deepEqual(urgent([...MAC,`device:${PRO}`]),[],'MacBookPro can do it');
 const replies=[{id:'q1',taskId:pack.id,replyTo:null,createdAt:fri(7),own:true,author:'local',text:'Invented question'},{id:'r1',taskId:pack.id,replyTo:'q1',createdAt:fri(8),own:false,author:'Claude',text:'Invented answer'}];
 const answers=(here,live)=>nav.nextCandidates(core,w,[],fri(9),0,2,new Set(),'auto',{replies,marks:[],seen:{base:0,tasks:new Map()},...(live?{live:new Map([[pack.id,fri(8,50)]])}:{})},here).filter(c=>c.task.id===pack.id&&c.answered);
 assert.equal(answers([...IPHONE,`device:${PHONE}`],false).length,0,'an answer on a task the iPhone cannot do is not offered there');
 assert.equal(answers([...IPHONE,`device:${PHONE}`],true).length,1,'unless the owner is waiting live (“!”) there');
 assert.equal(answers([...MAC,`device:${PRO}`],false).length,1,'it is offered on the device that can do the task');
 pack.tags=[`on:device:${GONE}`];assert.equal(answers([...IPHONE,`device:${PHONE}`],false).length,1,'a task tied only to a removed device is offered anywhere');
});

test('a tie to a device no longer on the account, or while the account is not known, counts as doable anywhere; it reads Removed device once a read found it missing',()=>{
 signedIn(PRO);const{w,pack}=desk();pack.tags=[`on:device:${GONE}`];
 assert.deepEqual(nav.ownNeeds(pack),[]);assert.deepEqual(titles(w,[...MAC,`device:${AIR}`]),['Board pack','Call the garage']);
 assert.equal(nav.needLabel(w,`device:${GONE}`),'Another device','until a read of the account’s devices finds it missing');
 nav.setOwnDevices({...nav.ownDevices(),gone:new Set([GONE])});assert.equal(nav.needLabel(w,`device:${GONE}`),'Removed device');
 pack.tags=[`on:device:${PRO}`];nav.setOwnDevices(null);
 assert.deepEqual(nav.ownNeeds(pack),[],'signed out, or the private build: no tie leaves anything out');assert.equal(nav.deviceName(w,PRO),null);
 assert.deepEqual(titles(w,MAC),['Board pack','Call the garage']);
});

test('agents: an edit cluster may tie a task to one device by id, here and on the owner device, which replaces its device need; a bad id is refused',()=>{
 const w=workspace('empty');w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[{id:'root',parent:null,title:'Invented root',context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[]},{id:'pack',parent:'root',title:'Invented pack',context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],tags:['if:business','on:mac']}];
 const s={x:{journal:h.emptyJournal(),workspace:declared(w),version:1,now:()=>fri(9),order:(n=>()=>n++)(0)},c:{account:'owner-account',workspace:'ws',id:'grant',root:'root',personas:['claude']}};
 const edit=add_tags=>({action:'cluster',question:'Invented: on the work Mac',kind:'edit',items:[{task:'pack',fields:{add_tags}}]});
 for(const bad of[[`on:device:${PRO.toUpperCase()}`],['on:device:MacBookPro'],[`on:device:${PRO}`,'on:mac'],[`on:device:${PRO}`,`on:device:${AIR}`]]){
  assert.throws(()=>h.applyAgentCall(s.x,s.c,{agent:'claude',...edit(bad)}),e=>e.code==='invalid_request',bad.join());
  assert.equal(problem(edit(bad),()=>fri(9))?.field,'items',bad.join());
 }
 assert.equal(problem(edit([`on:device:${PRO}`]),()=>fri(9)),null);
 const{cluster_id}=h.applyAgentCall(s.x,s.c,{agent:'claude',...edit([`on:device:${PRO}`])});h.ownerCall(s.x,s.c,{action:'cluster-resolve',cluster_id,decision:'apply'});
 const a=h.ownerCall(s.x,s.c,{action:'exchange'}).actions.find(a=>a.applied_at===null);assert.ok(applyAction(s.x.workspace,a));
 assert.deepEqual(s.x.workspace.tasks.find(t=>t.id==='pack').tags,['if:business',`on:device:${PRO}`],'the tie replaces on:mac; the rule stays');
 const known={...s.x,devices:new Set([PRO,AIR])};s.c.root=null;const refused=(()=>{try{h.applyAgentCall(known,s.c,{agent:'claude',...edit([`on:device:${GONE}`])});}catch(e){return e;}})();
 assert.equal(refused?.code,'invalid_request','an id none of the owner’s devices has is refused on the owner device');assert.match(refused.detail.reason,/snapshot’s devices/);
 assert.ok(h.applyAgentCall(known,s.c,{agent:'claude',...edit([`on:device:${AIR}`])}).cluster_id,'a known one is accepted');
});

test('the projection lists the owner’s devices by id and name, outside the fingerprint, only when there are any',async()=>{
 const gid='00000000-0000-4000-8000-0000000000b1',w=workspace('empty');w.tasks=[newTask('Invented task')];
 let devices=[{id:PRO,name:'MacBookPro'},{id:AIR,name:'MacBookAir'}];
 const host=new h.AgentHost({ws:'ws',transport:{},session:()=>({u:{acct:'acct'}}),reloadSession:async()=>{throw Error('unused');},keyring:()=>({}),workspace:()=>w,version:()=>1,devices:()=>devices});
 host.setGrants([{gid,device:PRO,ds:'',personas:['claude'],root:null,gk:new Uint8Array(32),label:'Claude',created:new Date(fri(8)).toISOString()}]);
 const p=await host.projection(gid);assert.deepEqual(p.devices,devices);
 assert.equal(checkProjection({...p,at:new Date(fri(9)).toISOString()}).devices,p.devices);
 assert.throws(()=>checkProjection({...p,at:new Date(fri(9)).toISOString(),devices:{}}),/projection_unavailable/);
 devices=[{id:PRO,name:'Studio'}];const q=await host.projection(gid);assert.equal(q.fingerprint,p.fingerprint,'a rename does not make an agent’s write stale');
 devices=[];assert.equal('devices' in await host.projection(gid),false);
});

test('the chooser and agents offer this device, each one the owner named, and of three sign-ins sharing a label only the newest',()=>{
 const OLD1='00000000-0000-4000-8000-0000000000c1',OLD2='00000000-0000-4000-8000-0000000000c2';
 nav.setOwnDevices({here:PRO,devices:[{id:PRO,label:'Safari on Mac',created:day(1)},{id:OLD1,label:'Safari on iPhone',created:day(2)},{id:PHONE,label:'Safari on iPhone',created:day(9)},{id:OLD2,label:'Safari on iPhone',created:day(5)},{id:AIR,label:'Safari on Mac',created:day(3)}]});
 const w=plain();
 assert.deepEqual(nav.choosableDevices(w,'en-GB'),[{id:PRO,name:'Safari on Mac · 1 Oct'},{id:PHONE,name:'Safari on iPhone'},{id:AIR,name:'Safari on Mac · 3 Oct'}],'this Mac, the newest iPhone sign-in, and the newer Mac that shares this one’s label, each Mac with its date');
 const named=structuredClone(w);setDeviceName(named,OLD1,'Invented old phone',1);
 assert.deepEqual(nav.choosableDevices(named,'en-GB').map(d=>d.name),['Safari on Mac · 1 Oct','Invented old phone','Safari on iPhone','Safari on Mac · 3 Oct'],'a sign-in the owner named is offered on its own');
 assert.deepEqual(nav.ownNeeds({tags:[`on:device:${OLD2}`]}),[`device:${OLD2}`],'an older sign-in is still a known device');
});

test('a tie reads Another device while the account’s devices are not known or not yet read again, and Removed device once a read found it missing',()=>{
 const w=plain();nav.setOwnDevices(null);
 assert.equal(nav.needLabel(w,`device:${PRO}`),'Another device');
 signedIn(PRO);assert.equal(nav.needLabel(w,`device:${GONE}`),'Another device','not known yet: it may have been paired elsewhere since');
 w.tasks[0].tags=[`on:device:${GONE}`,`on:device:${AIR}`];assert.deepEqual(nav.unknownTies(w),[GONE],'what to read the account’s devices again for');
 nav.setOwnDevices({...nav.ownDevices(),gone:new Set([GONE])});assert.deepEqual(nav.unknownTies(w),[],'once a read found it gone, syncs read the account no more for it');assert.equal(nav.needLabel(w,`device:${GONE}`),'Removed device');assert.match(nav.needLabel(w,`device:${AIR}`),/^Safari on Mac · /,'the other Mac shares this one’s name, so it says when it signed in');
});

test('on the iPhone, unnamed and the newest of four iPhone sign-ins, the older ones are not offered; two choices never read alike',()=>{
 const D=n=>`00000000-0000-4000-8000-0000000000d${n}`;
 nav.setOwnDevices({here:PHONE,devices:[{id:PRO,label:'Safari on Mac',created:day(1)},{id:D(1),label:'Safari on iPhone',created:day(2)},{id:D(2),label:'Safari on iPhone',created:day(3)},{id:D(3),label:'Safari on iPhone',created:day(4)},{id:PHONE,label:'Safari on iPhone',created:day(9)},{id:AIR,label:'Safari on Mac',created:day(5)}]});
 const w=plain(),choices=nav.choosableDevices(w,'en-GB');
 assert.deepEqual(choices.map(d=>d.id),[PHONE,AIR],'this iPhone stands for its label, so no older iPhone sign-in; of the two Macs only the newer');
 assert.deepEqual(choices.map(d=>d.name),['Safari on iPhone','Safari on Mac']);
 const later=structuredClone(w);setDeviceName(later,PHONE,'Invented iPhone',1);
 assert.deepEqual(nav.choosableDevices(later,'en-GB').map(d=>d.id),[D(3),PHONE,AIR],'once named it no longer stands for the label');
 nav.setOwnDevices({here:PRO,devices:[{id:PRO,label:'Safari on Mac',created:day(1)},{id:AIR,label:'Safari on Mac',created:day(5)}]});
 assert.deepEqual(nav.choosableDevices(plain(),'en-GB').map(d=>d.name),['Safari on Mac · 1 Oct','Safari on Mac · 5 Oct'],'the older Mac, unnamed, beside a newer one: each says when it signed in');
 nav.setOwnDevices({here:PRO,devices:[{id:PRO,label:'Safari on Mac',created:'2026-10-01T09:00:00.000Z'},{id:AIR,label:'Safari on Mac',created:'2026-10-01T15:30:00.000Z'}]});
 assert.equal(new Set(nav.choosableDevices(plain(),'en-GB').map(d=>d.name)).size,2,'on one day, the time tells them apart');
});

test('cleanup never writes a workspace with no names; a cleanup merged against a concurrent rename keeps the rename, and the next cleanup takes the removed device’s name again',()=>{
 const w=plain(),before=JSON.stringify(w);assert.equal(dropGoneDevices(w,new Set()),false);assert.equal(JSON.stringify(w),before,'opening the app adds no field and no feature');
 const base=named(named(plain(),PRO,'MacBookPro',10),AIR,'MacBookAir',20),dropped=structuredClone(base);
 assert.equal(dropGoneDevices(dropped,new Set([PRO])),true);
 const renamed=named(base,PRO,'Invented Studio',30),m=mergeWorkspaces(base,validate(dropped),renamed,validate);assert.ok('workspace' in m,m.cannot);
 assert.equal(m.workspace.deviceNames.find(d=>d.id===PRO).name,'Invented Studio');
 const after=structuredClone(m.workspace);dropGoneDevices(after,new Set([PRO]));assert.deepEqual(validate(after).deviceNames.map(d=>d.name),['Invented Studio']);
 const onlyDrop=mergeWorkspaces(base,validate(dropped),base,validate);assert.deepEqual(onlyDrop.workspace.deviceNames.map(d=>d.id),[PRO],'with no rename beside it the cleanup stands');
});

test('the owner device reads the account’s devices again before refusing an agent’s tie to one it does not know',async()=>{
 const gid='00000000-0000-4000-8000-0000000000b2',ws='00000000-0000-4000-8000-0000000000e1',acct='00000000-0000-4000-8000-0000000000e2',w=workspace('empty'),t=newTask('Invented pack');w.tasks=[t];
 let known=new Set([PRO]),gone=new Set(),reads=0,fails=0;const posted=[];
 const keys=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
 const host=new h.AgentHost({ws,transport:{postExchange:async(_ws,_gid,body)=>{posted.push(body);return{results:[{status:'accepted'}]};}},session:()=>({u:{acct},device:{id:PRO,keys:{ds:keys}}}),reloadSession:async()=>{throw Error('unused');},keyring:()=>({}),workspace:()=>w,version:()=>1,
  knownDevices:()=>known,goneDevices:()=>gone,rereadDevices:async()=>{reads++;if(fails){fails--;throw Error('service_busy');}
   host.states.get(gid).journal.asks.owner={id:'owner',n:999,answer:'Invented answer'};known=new Set([PRO,AIR]);return true;}});
 host.setGrants([{gid,device:PRO,ds:'',personas:['claude'],root:null,gk:new Uint8Array(32),label:'Claude',created:new Date(fri(8)).toISOString()}]);
 const queue=(tie,n)=>host.states.get(gid).pending.set('e'+n,{seq:n,eid:'e'+n,request_id:crypto.randomUUID(),request:{call:'cluster',persona:'claude',request_id:crypto.randomUUID(),at:new Date(fri(9)).toISOString(),request:{question:'Invented: on that Mac',kind:'edit',items:[{task:t.id,fields:{add_tags:[`on:device:${tie}`]}}]}}});
 fails=1;queue(AIR,1);await host.apply(gid);
 assert.deepEqual([reads,posted.length,host.states.get(gid).pending.size,host.holding],[1,0,1,true],'a failed read answers nothing: the request is held, and the host says so, so another round is run');
 await host.apply(gid);
 assert.equal(reads,2);assert.equal(host.holding,false);assert.equal(Object.keys(host.journal(gid).clusters).length,1,'a device paired elsewhere since is found, and the tie accepted');
 assert.deepEqual(host.journal(gid).asks.owner,{id:'owner',n:999,answer:'Invented answer'},'an answer that arrived during the read is not undone');
 queue(GONE,2);await host.apply(gid);
 assert.equal(reads,3,'asked again; the caller limits it to once a minute');assert.equal(Object.keys(host.journal(gid).clusters).length,1,'one still unknown is refused');
 gone=new Set([GONE]);queue(GONE,3);await host.apply(gid);
 assert.equal(reads,3,'an id already found gone is not read again for');assert.equal(host.states.get(gid).pending.size,0,'and is refused at once');
});

test('on the newer of two unnamed Macs, a task tied to the older one names it with its date, never as this Mac’s own name',()=>{
 nav.setOwnDevices({here:AIR,devices:[{id:PRO,label:'Safari on Mac',created:day(1)},{id:AIR,label:'Safari on Mac',created:day(5)}]});
 const w=plain();
 assert.match(nav.needLabel(w,`device:${PRO}`),/^Safari on Mac · /);assert.match(nav.needText([`device:${PRO}`],w),/^Safari on Mac · /);
 assert.equal(nav.needLabel(w,`device:${AIR}`),'Safari on Mac','this Mac’s own tie reads its name');
 const named=structuredClone(w);setDeviceName(named,PRO,'MacBookPro',1);assert.equal(nav.needLabel(named,`device:${PRO}`),'MacBookPro');
});

test('a request held while the owner’s devices cannot be read is answered with the refusal after ten minutes',async()=>{
 const gid='00000000-0000-4000-8000-0000000000b3',ws='00000000-0000-4000-8000-0000000000e1',acct='00000000-0000-4000-8000-0000000000e2',w=workspace('empty'),t=newTask('Invented pack');w.tasks=[t];
 let clock=fri(9),reads=0;const posted=[],keys=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
 const host=new h.AgentHost({ws,now:()=>clock,transport:{postExchange:async(_ws,_gid,body)=>{posted.push(body);return{results:[{status:'accepted'}]};}},session:()=>({u:{acct},device:{id:PRO,keys:{ds:keys}}}),reloadSession:async()=>{throw Error('unused');},keyring:()=>({}),workspace:()=>w,version:()=>1,
  knownDevices:()=>new Set([PRO]),goneDevices:()=>new Set(),rereadDevices:async()=>{reads++;return false;}});
 host.setGrants([{gid,device:PRO,ds:'',personas:['claude'],root:null,gk:new Uint8Array(32),label:'Claude',created:new Date(fri(8)).toISOString()}]);
 host.states.get(gid).pending.set('e1',{seq:1,eid:'e1',request_id:crypto.randomUUID(),request:{call:'cluster',persona:'claude',request_id:crypto.randomUUID(),at:new Date(clock).toISOString(),request:{question:'Invented: on that Mac',kind:'edit',items:[{task:t.id,fields:{add_tags:[`on:device:${AIR}`]}}]}}});
 for(const minutes of[0,1,9]){clock=fri(9)+minutes*60_000;await host.apply(gid);assert.deepEqual([posted.length,host.holding],[0,true],`still held after ${minutes} min`);}
 clock=fri(9)+h.HOLD_MS;await host.apply(gid);
 assert.deepEqual([posted.length,host.holding,host.states.get(gid).pending.size],[1,false,0],'after ten minutes it is answered, with the refusal');
 assert.equal(Object.keys(host.journal(gid).clusters).length,0,'refused, so nothing was asked of the owner');assert.equal(reads,4);
});

test('a post on a task this device has not synced yet is held, then applied once the task arrives; refused only after ten minutes',async()=>{
 const gid='00000000-0000-4000-8000-0000000000b4',ws='00000000-0000-4000-8000-0000000000e1',acct='00000000-0000-4000-8000-0000000000e2',w=workspace('empty'),t=newTask('Invented strategy'),u=newTask('Invented other');w.tasks=[u];
 let clock=fri(9);const posted=[],keys=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
 const host=new h.AgentHost({ws,now:()=>clock,transport:{postExchange:async(_ws,_gid,body)=>{posted.push(body);return{results:[{status:'accepted'}]};}},session:()=>({u:{acct},device:{id:PRO,keys:{ds:keys}}}),reloadSession:async()=>{throw Error('unused');},keyring:()=>({}),workspace:()=>w,version:()=>1,
  knownDevices:()=>new Set([PRO]),goneDevices:()=>new Set(),rereadDevices:async()=>true});
 host.setGrants([{gid,device:PRO,ds:'',personas:['claude'],root:null,gk:new Uint8Array(32),label:'Claude',created:new Date(fri(8)).toISOString()}]);
 const queue=(task,n)=>host.states.get(gid).pending.set('e'+n,{seq:n,eid:'e'+n,request_id:'00000000-0000-4000-8000-00000000c00'+n,request:{call:'comment',persona:'claude',request_id:'00000000-0000-4000-8000-00000000c00'+n,at:new Date(clock).toISOString(),request:{task:task.id,text:'Invented answer'}}});
 queue(t,1);queue(u,2);await host.apply(gid);
 assert.deepEqual([posted.length,host.holding,host.states.get(gid).pending.size],[1,true,1],'the post on the task this device has is applied; the other is held, not refused');
 clock=fri(9)+5*60_000;w.tasks=[u,t];await host.apply(gid);
 assert.deepEqual([posted.length,host.holding,host.states.get(gid).pending.size],[2,false,0],'once the task has synced, the held post is applied');
 assert.equal(Object.keys(host.journal(gid).refusals).length,0,'nothing was refused');
 const gone=newTask('Invented deleted');queue(gone,3);
 for(const minutes of[0,9]){clock=fri(10)+minutes*60_000;await host.apply(gid);assert.equal(host.holding,true,`held after ${minutes} min`);}
 clock=fri(10)+h.HOLD_MS;await host.apply(gid);
 assert.deepEqual([posted.length,host.holding,Object.values(host.journal(gid).refusals).map(r=>r.code)],[3,false,['wrong_scope']],'a task no device ever has is refused after ten minutes');
});

test('reading the owner’s devices again: one read at a time for every caller, once a minute for the same ids, at once for a new one after a read that worked',async()=>{
 let clock=0,reads=[],release,fail=false;
 const read=h.deviceReader(asked=>{reads.push([...asked]);return new Promise((ok,no)=>{release=()=>fail?no(Error('service_busy')):ok();});},()=>clock);
 const a=read([AIR]),b=read([AIR]),c=read([AIR]);await Promise.resolve();
 assert.equal(reads.length,1,'a slow read is shared, not repeated by every sync');release();
 assert.deepEqual(await Promise.all([a,b,c]),[true,true,true]);assert.equal(reads.length,1);
 clock=10_000;assert.equal(await read([AIR]),true);assert.equal(reads.length,1,'the same id within the minute: no read');
 const d=read([GONE]);await Promise.resolve();assert.deepEqual(reads.at(-1),[GONE],'an id not asked about since the last read gets one at once');release();assert.equal(await d,true);
 clock=20_000;assert.equal(await read([GONE]),true);assert.equal(reads.length,2,'but only once');
 clock=90_000;fail=true;const e=read([GONE]);await Promise.resolve();release();assert.equal(await e,false,'a failed read says so');assert.equal(reads.length,3);
 clock=100_000;assert.equal(await read([PHONE]),false);assert.equal(reads.length,3,'after a failure a new id waits for the minute too');
 clock=160_000;fail=false;const f=read([PHONE]);await Promise.resolve();release();assert.equal(await f,true);assert.equal(reads.length,4);
});

test('an agent naming a new made-up device each round gets at most three extra reads a minute',async()=>{
 let clock=0,reads=0;const read=h.deviceReader(async()=>{reads++;},()=>clock),id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 assert.equal(await read([id(0)]),true);assert.equal(reads,1);
 for(let n=1;n<=6;n++){clock=n*1000;assert.equal(await read([id(n)]),true);}
 assert.equal(reads,4,'three new ids are read for at once, the rest wait');
 clock=30_000;await read([id(7)]);assert.equal(reads,4);
 clock=62_000;await read([id(8)]);assert.equal(reads,5,'a minute on, the first extra reads have aged out');
 clock=63_000;await read([id(9)]);assert.equal(reads,6,'and the extra reads are counted over the last minute only');
});

test('two names that differ only in joiners or variation selectors read as alike, in the chooser and on a tie',()=>{
 nav.setOwnDevices({here:AIR,devices:[{id:PRO,label:'Safari on Mac',created:day(1)},{id:AIR,label:'Safari on Mac',created:day(5)}]});
 const w=plain();setDeviceName(w,PRO,'Mac‍',1);setDeviceName(w,AIR,'mac',2);
 assert.match(nav.needLabel(w,`device:${PRO}`),/^Mac‍ · /);assert.ok(nav.choosableDevices(w,'en-GB').every(d=>d.name.includes(' · ')));
});

const ADDED='00000000-0000-4000-8000-0000000000b1',ADDED2='00000000-0000-4000-8000-0000000000b2';
const added=(w,id=ADDED,name='MacBookPro',at=50)=>{const x=structuredClone(w);addUnlinkedDevice(x,id,name,at);return validate(x);};

test('an added device is a record of its own under device-list-v1, declared only by Add; anything else in it refuses',async()=>{
 const w=plain(),a=added(w);
 assert.deepEqual(a.unlinkedDevices,[{id:ADDED,at:50,name:'MacBookPro'}]);assert.equal(a.version,2);assert.deepEqual(a.requiredFeatures,['device-list-v1']);
 assert.equal(validate(structuredClone(w)).unlinkedDevices,undefined,'a workspace with none loads unchanged');
 const{validateWorkspaceFeatures}=await import('./fixtures/workspace-v2-guard-47cf60c.mjs');assert.throws(()=>validateWorkspaceFeatures(a),/Unsupported workspace requirements/,'an older build refuses it and changes nothing');
 for(const ok of[{id:ADDED,at:1,name:'MacBookPro',to:PRO},{id:ADDED,at:1,name:'MacBookPro',removed:true}]){const x=structuredClone(a);x.unlinkedDevices=[ok];validate(x);}
 for(const bad of[{id:ADDED,at:1,name:'MacBookPro',to:PRO,removed:true},{id:ADDED,at:1,name:'MacBookPro',to:ADDED},{id:ADDED,at:1,name:'MacBookPro',removed:false},{id:ADDED,at:1,name:'MacBookPro',to:'MacBookPro'},{id:ADDED,at:1,name:''},{id:'MacBookPro',at:1,name:'MacBookPro'},{id:ADDED,at:1,name:'MacBookPro',extra:1},{id:ADDED,at:1},null]){
  const x=structuredClone(a);x.unlinkedDevices=[bad];assert.throws(()=>validate(x),/not linked yet/i,JSON.stringify(bad));
 }
 const twice=structuredClone(a);twice.unlinkedDevices.push({id:ADDED,at:2,name:'Other'});assert.throws(()=>validate(twice),/not linked yet/i);
 const x=structuredClone(a);delete x.requiredFeatures;x.requiredFeatures=['retained-task-metadata-v1'];assert.throws(()=>validate(x));
});

test('a task tied to an added device no device is linked to is doable on none: Next skips it everywhere and warns by its name; Rename and Add count its name',()=>{
 signedIn(PRO);let{w,pack}=desk();w=added(w,ADDED,'Studio Mac');pack=w.tasks[0];pack.tags=[`on:device:${ADDED}`];pack.hardDeadline=fri(17);pack.estimate=60;w=declared(w);
 for(const here of[[...MAC,`device:${PRO}`],[...MAC,`device:${AIR}`],[...IPHONE,`device:${PHONE}`]])assert.deepEqual(titles(w,here),['Call the garage','Photograph the label'].filter(t=>t!=='Photograph the label'||here.includes('iphone')),here.join());
 assert.deepEqual(nav.ownNeeds(w.tasks[0],w),[`device:${ADDED}`]);assert.equal(nav.needLabel(w,`device:${ADDED}`),'Studio Mac');assert.equal(nav.unlinkedTie(w,ADDED),true);
 assert.deepEqual(nav.unknownTies(w),[],'no read of the account’s devices is asked for it');
 assert.equal(nav.elsewhereText(w,nav.urgentElsewhere(core,w,[],fri(9),new Set(),'auto',undefined,[...MAC,`device:${PRO}`]),fri(9),'en-GB'),'Needs Studio Mac, due today 17:00: Board pack');
 nav.setOwnDevices(null);assert.deepEqual(titles(w,MAC),['Call the garage'],'signed out, still doable on none');
 signedIn(PRO);assert.equal(renameProblem('studio mac',nav.takenNames(w)),'Another device has that name');assert.equal(renameProblem('Studio Mac',nav.takenNames(w,ADDED)),null);
 const live=new Set([PRO,AIR,PHONE]),kept=structuredClone(w);dropGoneDevices(kept,live);assert.deepEqual(kept.unlinkedDevices,w.unlinkedDevices,'the cleanup of removed devices keeps it');
 assert.match(unlinkedQuestion(w,ADDED),/^Remove Studio Mac\? 1 task is tied to it/);
});

test('linking: this device takes the name and every tie, editing no task; a tie made elsewhere meanwhile follows it; renamed or removed first, it is gone',()=>{
 signedIn(AIR);let w=added(plain());w.tasks[0].tags=[`on:device:${ADDED}`];w=declared(w);
 const linked=structuredClone(w);assert.equal(linkUnlinkedDevice(linked,ADDED,AIR,60),true);validate(linked);
 assert.deepEqual(linked.unlinkedDevices,[{id:ADDED,name:'MacBookPro',to:AIR,at:60}]);assert.deepEqual(linked.deviceNames.map(d=>[d.id,d.name]),[[AIR,'MacBookPro']]);
 assert.deepEqual(linked.tasks,w.tasks,'no task is edited, so none can meet another device’s edit of it');assert.equal(tieTarget(linked,ADDED),AIR);assert.deepEqual(nav.ownNeeds(linked.tasks[0],linked),[`device:${AIR}`]);assert.deepEqual(unlinkedDevices(linked),[]);
 // A task edited on another device meanwhile merges with the link without asking which copy to keep.
 const edited=structuredClone(w);edited.tasks[0].title='Invented task renamed elsewhere';
 const joined=mergeWorkspaces(w,linked,declared(edited),validate);assert.ok('workspace' in joined,joined.cannot);assert.equal(joined.workspace.tasks[0].title,'Invented task renamed elsewhere');assert.equal(tieTarget(joined.workspace,ADDED),AIR);
 assert.deepEqual(titles(linked,[...MAC,`device:${AIR}`]),['Invented task']);assert.deepEqual(titles(linked,[...MAC,`device:${PRO}`]),[]);
 // Another device ties a second task to the added one before it hears of the link: the merge keeps the tie, which names AIR.
 const late=structuredClone(w);late.tasks.push({...newTask('Invented late tie'),tags:[`on:device:${ADDED}`]});
 const m=mergeWorkspaces(w,linked,declared(late),validate);assert.ok('workspace' in m,m.cannot);
 assert.equal(tieTarget(m.workspace,ADDED),AIR);assert.deepEqual(nav.ownNeeds(m.workspace.tasks[1],m.workspace),[`device:${AIR}`]);assert.equal(nav.needLabel(m.workspace,`device:${ADDED}`),'MacBookPro');
 // A rename of the added one on a device that has not heard of the link never brings it back.
 const renamed=structuredClone(w);renameUnlinkedDevice(renamed,ADDED,'Studio',500);
 for(const[l,r]of[[linked,renamed],[renamed,linked]]){const x=mergeWorkspaces(w,l,r,validate);assert.ok('workspace' in x,x.cannot);assert.deepEqual(unlinkedDevices(x.workspace),[]);assert.equal(x.workspace.unlinkedDevices[0].to,AIR);}
 // Removed instead: its ties are doable anywhere and read Removed device.
 const removed=structuredClone(w);assert.equal(removeUnlinkedDevice(removed,ADDED,70),true);validate(removed);
 assert.deepEqual(nav.ownNeeds(removed.tasks[0],removed),[]);assert.equal(nav.needLabel(removed,`device:${ADDED}`),'Removed device');
 const both=mergeWorkspaces(w,removed,renamed,validate);assert.ok(both.workspace.unlinkedDevices[0].removed,'removed stays removed');
});

test('two devices adding a device at once keep both; an agent is offered an added one, marked unlinked, and may tie a task to it',()=>{
 const base=plain(),a=added(base,ADDED,'MacBookPro',10),b=added(base,ADDED2,'MacBookPro',20);
 const m=mergeWorkspaces(base,a,b,validate);assert.ok('workspace' in m,m.cannot);assert.deepEqual(m.workspace.unlinkedDevices.map(d=>d.id).sort(),[ADDED,ADDED2]);
 const w=structuredClone(base);w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 w.tasks=[{id:'root',parent:null,title:'Invented root',context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[]},{id:'pack',parent:'root',title:'Invented pack',context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[]}];
 addUnlinkedDevice(w,ADDED,'MacBookPro',10);
 const s={x:{journal:h.emptyJournal(),workspace:declared(w),version:1,now:()=>fri(9),order:(n=>()=>n++)(0),devices:new Set([PRO,ADDED])},c:{account:'owner-account',workspace:'ws',id:'grant',root:null,personas:['claude']}};
 const{cluster_id}=h.applyAgentCall(s.x,s.c,{agent:'claude',action:'cluster',question:'Invented: on the new Mac',kind:'edit',items:[{task:'pack',fields:{add_tags:[`on:device:${ADDED}`]}}]});
 assert.ok(cluster_id,'a tie to the added device is accepted');
});

test('review fixes: a whole copy kept keeps the other copy’s added devices; a link’s target is asked about and its removal read; a `to` never names a record; a linked tie is chosen',()=>{
 const base=plain(),mine=added(base,ADDED,'MacBookPro',10),theirs=added(base,ADDED2,'Studio',20);
 mine.tasks.push({...newTask('Invented mine'),tags:[`on:device:${ADDED}`]});theirs.tasks.push({...newTask('Invented theirs'),tags:[`on:device:${ADDED2}`]});
 for(const[into,from]of[[declared(mine),declared(theirs)],[declared(theirs),declared(mine)]]){
  const kept=withAdditions(base,undefined,into,from);assert.ok(kept);
  assert.deepEqual(kept.unlinkedDevices.map(d=>d.id).sort(),[ADDED,ADDED2],'both copies’ added devices');assert.ok(kept.requiredFeatures.includes('device-list-v1'));
  assert.equal(kept.tasks.length,3);
 }
 const linked=structuredClone(mine);linkUnlinkedDevice(linked,ADDED,AIR,30);
 assert.equal(withAdditions(base,undefined,declared(mine),declared(linked)).unlinkedDevices[0].to,AIR,'a link from the other copy wins');
 // A tie to the added id before the link, on a device that has not read the account since AIR paired: it asks about AIR.
 nav.setOwnDevices({here:PRO,devices:[{id:PRO,label:'Safari on Mac',created:day(1)}]});
 const late=structuredClone(linked);late.tasks.push({...newTask('Invented late'),tags:[`on:device:${ADDED}`]});
 assert.deepEqual(nav.unknownTies(late),[AIR]);
 nav.setOwnDevices({...nav.ownDevices(),gone:new Set([AIR])});assert.equal(nav.needLabel(late,`device:${ADDED}`),'Removed device','the linked device removed since');
 assert.deepEqual(nav.unknownTies(added(base)),[],'a waiting one asks nothing');
 const chain=structuredClone(linked);chain.unlinkedDevices.push({id:ADDED2,at:1,name:'Studio'});chain.unlinkedDevices[0].to=ADDED2;chain.requiredFeatures=[...new Set([...chain.requiredFeatures,'device-list-v1'])].sort();
 assert.throws(()=>validate(chain),/not linked yet/i,'a `to` naming another record');
});

const hid=(w,kind,hidden,at)=>{const x=structuredClone(w);assert.equal(setKindHidden(x,kind,hidden,at),true);return validate(x);};

test('hiding a kind is a record per kind under device-list-v1, declared only by a deliberate Hide; showing one never hidden writes nothing; anything else refuses',async()=>{
 const w=plain();assert.equal(setKindHidden(structuredClone(w),'computer',false,10),false,'show a kind never hidden: nothing to write');
 const a=hid(w,'computer',true,10);
 assert.deepEqual(a.deviceKinds,[{kind:'computer',at:10,hidden:true}]);assert.equal(a.version,2);assert.deepEqual(a.requiredFeatures,['device-list-v1']);
 assert.deepEqual([...hiddenKinds(a)],['computer']);assert.equal(setKindHidden(structuredClone(a),'computer',true,20),false,'hidden twice writes once');
 const shown=hid(a,'computer',false,5);assert.deepEqual(shown.deviceKinds,[{kind:'computer',at:11,hidden:false}],'timed after the record it replaces');assert.deepEqual([...hiddenKinds(shown)],[]);
 const{validateWorkspaceFeatures}=await import('./fixtures/workspace-v2-guard-47cf60c.mjs');assert.throws(()=>validateWorkspaceFeatures(a),/Unsupported workspace requirements/,'an older build refuses it and changes nothing');
 assert.throws(()=>validate({...a,version:1,requiredFeatures:undefined}),/version 2/);assert.throws(()=>validate({...a,requiredFeatures:['retained-task-metadata-v1']}));
 for(const bad of[{kind:'laptop',at:1,hidden:true},{kind:'Computer',at:1,hidden:true},{kind:'toString',at:1,hidden:true},{kind:'mac',at:-1,hidden:true},{kind:'mac',at:1,hidden:'yes'},{kind:'mac',at:1},{kind:'mac',at:1,hidden:true,extra:1},null,[]]){
  const x=structuredClone(a);x.deviceKinds=[bad];assert.throws(()=>validate(x),/device kind/i,JSON.stringify(bad));
 }
 const twice=structuredClone(a);twice.deviceKinds.push({kind:'computer',at:2,hidden:false});assert.throws(()=>validate(twice),/device kind/i);
 assert.throws(()=>validateDeviceKinds({deviceKinds:{}}),/device kinds/i);
 assert.deepEqual(validate(structuredClone(w)),w,'a workspace with none loads unchanged');
});

test('device-list-v1 replaces the unreleased unlinked-devices-v1: an added device declares it too, and the old name is refused',()=>{
 assert.equal(WORKSPACE_FEATURES.includes('unlinked-devices-v1'),false);assert.ok(WORKSPACE_FEATURES.includes('device-list-v1'));
 const a=added(plain());assert.deepEqual(a.requiredFeatures,['device-list-v1']);
 assert.throws(()=>validate({...a,requiredFeatures:['device-list-v1','unlinked-devices-v1']}),/Unsupported workspace requirements/);
 assert.throws(()=>validate({...a,requiredFeatures:['unlinked-devices-v1']}));
 const both=hid(a,'phone',true,60);assert.deepEqual(both.requiredFeatures,['device-list-v1'],'one feature for both fields');
});

test('merge: two devices hiding different kinds keep both; the same kind keeps the later change; a whole copy kept keeps the other copy’s kinds',()=>{
 const base=plain(),a=hid(base,'computer',true,100),b=hid(base,'phone',true,200);
 const m=mergeWorkspaces(base,a,b,validate);assert.ok('workspace' in m,m.cannot);
 assert.deepEqual([...hiddenKinds(m.workspace)].sort(),['computer','phone']);assert.deepEqual(m.workspace.requiredFeatures,['device-list-v1']);
 const hidden=hid(base,'mac',true,300),shownLater=hid(hid(base,'mac',true,250),'mac',false,400);
 for(const[l,r]of[[hidden,shownLater],[shownLater,hidden]]){const x=mergeWorkspaces(base,l,r,validate);assert.ok('workspace' in x,x.cannot);assert.deepEqual(x.workspace.deviceKinds,[{kind:'mac',at:400,hidden:false}]);}
 const mine=structuredClone(base);mine.tasks[0].title='Invented mine';
 for(const[into,from]of[[validate(mine),b],[b,validate(mine)]]){const kept=withAdditions(base,undefined,into,from);assert.ok(kept);assert.deepEqual([...hiddenKinds(kept)],['phone'],'kept either way');assert.ok(kept.requiredFeatures.includes('device-list-v1'));}
 const both=withAdditions(base,undefined,a,b);assert.deepEqual([...hiddenKinds(both)].sort(),['computer','phone']);
 assert.equal(withAdditions(base,undefined,a,structuredClone(a)),a,'nothing new: the kept copy itself');
});

test('a hidden kind still needed by a task stays its need: Next honours it',()=>{
 signedIn(PRO);let{w}=desk();w=hid(w,'iphone',true,5);
 assert.deepEqual(titles(w,[...MAC,`device:${AIR}`]),['Call the garage']);assert.deepEqual(titles(w,[...IPHONE,`device:${PHONE}`]),['Call the garage','Photograph the label']);
});

test('a step takes its nearest ancestor’s device unless it, or a task between, says on:any; several devices mean any of them',()=>{
 signedIn(PRO);const w=workspace('empty'),top=newTask('Invented studio'),mid=newTask('Invented shelf'),step=newTask('Invented screws');
 top.tags=['on:mac'];mid.parent=top.id;step.parent=mid.id;w.tasks=[top,mid,step];w.version=2;w.requiredFeatures=['retained-task-metadata-v1'];
 let v=validate(w);const needs=t=>nav.deviceNeeds(v)(v.tasks.find(x=>x.title===t));
 assert.deepEqual(needs('Invented screws'),['mac']);assert.deepEqual(nav.inheritedNeed(v,v.tasks[2]).from.title,'Invented studio');
 v.tasks[1].tags=['on:any'];v=validate(v);
 assert.deepEqual([needs('Invented shelf'),needs('Invented screws')],[[],[]],'on:any needs nothing, and so does the step under it');
 assert.equal(nav.inheritedNeed(v,v.tasks[1]),null);assert.equal(nav.inheritedNeed(v,v.tasks[2]),null);
 v.tasks[2].tags=['on:iphone',`on:device:${PRO}`];v=validate(v);
 assert.deepEqual(needs('Invented screws'),['iphone',`device:${PRO}`]);
 assert.ok(nav.doableHere(needs('Invented screws'),[...IPHONE,`device:${PHONE}`])&&nav.doableHere(needs('Invented screws'),[...MAC,`device:${PRO}`]));
 assert.equal(nav.doableHere(needs('Invented screws'),[...MAC,`device:${AIR}`]),false,'any of them, and no other');
 assert.equal(nav.needText(needs('Invented screws'),v),'an iPhone or Safari on Mac');
});

test('an agent’s device tag replaces every device tag and any on:any; on:any clears them',()=>{
 const w=workspace('empty'),t=newTask('Invented lamp');t.tags=['on:any','if:home'];w.tasks=[t];w.version=2;w.requiredFeatures=['retained-task-metadata-v1'];
 const v=validate(w);applyAction(v,{kind:'edit',task:t.id,agent:'claude',at:1,fields:{add_tags:['on:iphone']}});
 assert.deepEqual(v.tasks[0].tags,['if:home','on:iphone']);
});

// Next's device modes (next-mode.ts, inMode): per device, never in the workspace.
test('Next modes: Only this device keeps what needs it; Before leaving with the iPhone puts first what blocks the iPhone’s work',()=>{
 signedIn(PRO);const{w}=desk(),charge=newTask('Charge the cable');charge.priority=3;charge.tags=['on:mac'];w.tasks.push(charge);
 const photo=w.tasks.find(t=>t.title==='Photograph the label');photo.dependencies=[charge.id];
 const v=validate(w),here=[...MAC,`device:${PRO}`],list=nav.nextCandidates(core,v,[],fri(9),0,2,new Set(),'auto',undefined,here);
 assert.deepEqual(list.map(c=>c.task.title),['Board pack','Call the garage','Charge the cable']);
 assert.deepEqual(nav.inMode(core,v,list,here,{kind:'only'}).map(c=>c.task.title),['Board pack','Charge the cable'],'a task any device can do is left out');
 const before=nav.inMode(core,v,list,here,{kind:'before',device:PHONE});
 assert.deepEqual(before.map(c=>[c.task.title,c.mode]),[['Charge the cable','Unblocks 1 task for Safari on iPhone'],['Board pack','Cannot be done on Safari on iPhone']]);
 assert.match(nav.nextReasonText(before[0],fri(9),'en-GB'),/^Unblocks 1 task for Safari on iPhone · /);
 assert.deepEqual(nav.inMode(core,v,list,here,{kind:'before',device:GONE}).map(c=>c.task.title),list.map(c=>c.task.title),'a device no longer on the account: everything');
 assert.deepEqual(nav.inMode(core,v,list,here,{kind:'before',device:PRO}).map(c=>c.task.title),list.map(c=>c.task.title),'not this device');
 const step=newTask('Invented cable tie');step.parent=photo.id;const x=structuredClone(v);x.tasks.push(step);const y=validate(x);
 assert.deepEqual(nav.inMode(core,y,nav.nextCandidates(core,y,[],fri(9),0,2,new Set(),'auto',undefined,here),here,{kind:'only'}).map(c=>c.task.title),['Board pack','Charge the cable'],'a step taking the iPhone from above is not this device’s');
});

test('Next modes are read back from this device’s storage; anything else is All tasks',()=>{
 const at=v=>loadNextMode(()=>({getItem:()=>v,setItem(){}}));
 assert.deepEqual(at(null),{kind:'all'});assert.deepEqual(at('{"kind":"only"}'),{kind:'only'});assert.deepEqual(at(JSON.stringify({kind:'before',device:PHONE})),{kind:'before',device:PHONE});
 for(const bad of['{','"only"','{"kind":"before"}','{"kind":"before","device":"MacBookPro"}','{"kind":"x"}'])assert.deepEqual(at(bad),{kind:'all'},bad);
 assert.deepEqual(loadNextMode(()=>{throw new Error('blocked');}),{kind:'all'});
 assert.deepEqual([labelKinds('Safari on iPhone'),labelKinds('Chrome on Mac'),labelKinds('Chrome on Android'),labelKinds('Browser on device')],[['phone','iphone'],['computer','mac'],['android'],[]]);
});
