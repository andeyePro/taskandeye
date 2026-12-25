import{test}from'node:test';import assert from'node:assert/strict';
const model=await import('../.test-output/model.mjs');
const{COMMANDS,PLACES,chordCaps,chordKey,chordProblem,commandFor,commandKey,commandPins,eventChord,reserved,searchCommands,setCommandKey,setCommandPinned,validChord,validateCommandPrefs}=await import('../.test-output/commands.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const T0=Date.UTC(2027,1,10,9);

test('every command has a unique default key, valid, and none the browser or the system keeps',()=>{
 const ids=COMMANDS.map(c=>c.id);assert.equal(new Set(ids).size,ids.length,'unique ids');
 const keys=COMMANDS.map(c=>c.key);assert.deepEqual(keys.filter((k,i)=>keys.indexOf(k)!==i),[],'unique default keys');
 for(const c of COMMANDS){
  assert.ok(validChord(c.key),`${c.id}: ${c.key}`);assert.ok(PLACES.includes(c.place),c.id);
  for(const apple of[true,false])assert.equal(reserved(c.key,apple),false,`${c.id}: ${c.key} is the ${apple?'Mac':'PC'} browser's or system's`);
 }
 for(const kept of['Mod+KeyW','Mod+KeyT','Mod+KeyN','Mod+KeyQ','Mod+KeyR','Mod+KeyL','Mod+KeyF','Mod+KeyP','Mod+Shift+KeyT','Mod+Tab','Mod+Digit1','Mod+KeyC','Mod+KeyV'])assert.ok(reserved(kept,true)&&reserved(kept,false),kept);
 assert.ok(reserved('Mod+Alt+KeyI',true),'⌥⌘I is the browsers\' tools');assert.ok(reserved('Alt+F4',false));assert.ok(reserved('Ctrl+ArrowLeft',true),'⌃← is the Mac\'s Spaces');
 assert.equal(commandFor({},'Mod+KeyK').id,'palette','⌘K or Ctrl+K opens All commands');
});
test('every command has keys, and no two commands share them on any platform',()=>{
 for(const c of COMMANDS){assert.equal(typeof c.key,'string',c.id);assert.ok(c.key.length>0,`${c.id} has no keys`);assert.ok(chordCaps(c.key,true).length&&chordCaps(c.key,false).length,c.id);}
 for(const apple of[true,false]){
  const shown=COMMANDS.map(c=>chordCaps(c.key,apple).join('+'));
  assert.deepEqual(shown.filter((k,i)=>shown.indexOf(k)!==i),[],`no two commands show the same keys (${apple?'Mac':'PC'})`);
 }
 const outside=['Alt+Period','Alt+BracketLeft','Alt+BracketRight','Tab','Shift+Tab','Alt+Shift+ArrowRight'];
 assert.deepEqual(COMMANDS.filter(c=>outside.includes(c.key)).map(c=>c.id),[],'no command takes keys the app answers elsewhere');
 for(const id of['priority','start-date','deadline','aim','review','estimate','repeat','place','device','needs-first','blocked','wait-steps','copy-link','share-app','tags','promised','agent-project','expand-steps','collapse-steps','connect-subtree','notes','messages','people-filter','show-archived','show-sums','app-more'])
  assert.ok(COMMANDS.some(c=>c.id===id),`${id} is a command`);
 assert.equal(COMMANDS.some(c=>c.id==='add-detail'),false,'Importance and tags went with Importance in ⋯');
});
test('keys are read from the key, not the character, and shown as each platform prints them',()=>{
 const e=(code,o={})=>({code,metaKey:false,ctrlKey:false,altKey:false,shiftKey:false,isComposing:false,keyCode:0,getModifierState:()=>false,...o});
 assert.equal(eventChord(e('KeyK',{metaKey:true}),true),'Mod+KeyK');assert.equal(eventChord(e('KeyK',{ctrlKey:true}),false),'Mod+KeyK');
 assert.equal(eventChord(e('KeyK',{ctrlKey:true}),true),'Ctrl+KeyK','a Mac\'s Control is its own key');
 assert.equal(eventChord(e('KeyM',{altKey:true}),true),'Alt+KeyM','⌥M types µ, and is still M');
 assert.equal(eventChord(e('MetaLeft',{metaKey:true}),true),null,'a modifier alone is no keys yet');
 assert.equal(eventChord(e('KeyA',{ctrlKey:true,altKey:true,getModifierState:k=>k==='AltGraph'}),false),null,'AltGr types');
 assert.equal(eventChord(e('KeyA',{isComposing:true}),true),null);
 assert.deepEqual(chordCaps('Alt+Shift+ArrowLeft',true),['⌥','⇧','←']);assert.deepEqual(chordCaps('Mod+Shift+Slash',false),['Ctrl','?']);
 assert.deepEqual(chordCaps('Mod+Enter',true),['⌘','↩']);assert.deepEqual(chordCaps('Alt+Shift+KeyN',false),['Alt','Shift','N']);
 assert.equal(chordProblem('KeyK'),'Add ⌘, Ctrl or ⌥ (Alt), so typing never runs a command.');
 assert.match(chordProblem('Mod+KeyW'),/browser or the system/);assert.equal(chordProblem('Mod+Shift+KeyU'),null);
});
test('the owner moves keys: the command that had them is left with none, and a default comes back whole',()=>{
 const w=model.workspace('empty'),c=id=>COMMANDS.find(x=>x.id===id);
 assert.equal(model.workspaceFeatures(w).includes('command-prefs-v1'),false,'a workspace that never changes keys never gains the requirement');
 const moved=setCommandKey(w,'timer','Mod+KeyK',T0);
 assert.ok(moved.changed);assert.equal(moved.took.id,'palette');assert.equal(commandKey(w,c('timer')),'Mod+KeyK');assert.equal(commandKey(w,c('palette')),null);
 assert.ok(w.requiredFeatures.includes('command-prefs-v1'));model.validate(w);
 assert.equal(setCommandKey(w,'timer','Mod+KeyW',T0).problem,'The browser or the system keeps those keys.');
 assert.match(setCommandKey(w,'timer','Enter',T0).problem,/Add/);
 assert.equal(setCommandKey(w,'send','Mod+KeyU',T0).problem,'Those keys cannot be changed.');
 assert.ok(setCommandKey(w,'palette',undefined,T0+1).changed,'All commands gets its keys back');
 assert.equal(commandKey(w,c('palette')),'Mod+KeyK');assert.equal(commandKey(w,c('timer')),null,'and the timer gives them up');
 assert.ok(setCommandKey(w,'timer',undefined,T0+2).changed);assert.equal(commandKey(w,c('timer')),c('timer').key);
 assert.ok(setCommandPinned(w,'timer','message',true,T0+3));assert.ok(setCommandPinned(w,'timer','app',true,T0+4));
 assert.deepEqual(commandPins(w,c('timer')),['app','message'],'in the order of the places');
 assert.equal(setCommandPinned(w,'timer','app',true,T0+5),false,'already pinned');
 const keys=COMMANDS.map(x=>commandKey(w,x)).filter(Boolean);assert.equal(new Set(keys).size,keys.length,'never two commands on one key');
 model.validate(w);
});
test('a record per command, merged by the later change; a newer build\'s command or place is kept and passed over',()=>{
 const base=model.workspace('empty'),mk=(f)=>{const x=structuredClone(base);f(x);return x;};
 const a=mk(w=>{setCommandKey(w,'timer','Mod+Shift+KeyU',T0);setCommandPinned(w,'share','task',true,T0);}),b=mk(w=>setCommandKey(w,'timer','Mod+Shift+KeyP',T0+9));
 const m=mergeWorkspaces(base,a,b,model.validate,undefined,[],[]);assert.ok(m.workspace,m.cannot);
 const w=m.workspace,c=id=>COMMANDS.find(x=>x.id===id);
 assert.equal(commandKey(w,c('timer')),'Mod+Shift+KeyP','the later keys');assert.deepEqual(commandPins(w,c('share')),['task'],'and the other device\'s pin');
 const newer=structuredClone(w);newer.commandPrefs.push({command:'future-thing',at:T0,key:'Mod+Shift+KeyX',pins:['task','sidebar']});
 assert.doesNotThrow(()=>model.validate(newer));
 for(const bad of[[{command:'timer',at:T0},{command:'timer',at:T0+1}],[{command:'Timer',at:T0}],[{command:'timer'}],[{command:'timer',at:T0,key:'KeyK!'}],[{command:'timer',at:T0,pins:['task','task']}],[{command:'timer',at:T0,extra:1}],'no'])
  assert.throws(()=>validateCommandPrefs({commandPrefs:bad}),/keys and buttons|key or button/i,JSON.stringify(bad));
});
test('search finds a command by its name first, then by its other words',()=>{
 const ids=q=>searchCommands(q).map(c=>c.id);
 assert.equal(ids('new')[0],'new-task');assert.deepEqual(ids('clock'),['timer']);assert.ok(ids('').length===COMMANDS.length);assert.deepEqual(ids('zzzz'),[]);
 for(const old of['aim to finish by','aim','finish by'])assert.equal(ids(old)[0],'aim',old);assert.equal(ids('target')[0],'aim');
 for(const old of['needs first','dependency','predecessor','prerequisite','precedent','waiting for'])assert.ok(ids(old).includes('needs-first'),old);assert.equal(ids('blocked by')[0],'needs-first');assert.equal(ids('blockers')[0],'requirements');
});
test('the key a command sends for an arrow is the arrow’s own name, not the sign on its cap',()=>{assert.equal(chordKey('Alt+Shift+ArrowLeft'),'ArrowLeft');assert.equal(chordKey('Mod+KeyD'),'d');});
