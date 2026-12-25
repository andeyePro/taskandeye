import{test}from'node:test';
import assert from'node:assert/strict';
import{build}from'esbuild';
import{readFile}from'node:fs/promises';
const define={TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))};
const compiled=await build({entryPoints:[new URL('../src/app/outline-keyboard.ts',import.meta.url).pathname],define,bundle:true,write:false,format:'esm',platform:'node',target:'node22'});
const{keyboardDestination,enterPlace,outlineGraph,applyOutlineBirth,draftDestination,currentBirth,outlineKeyboardKey,outlineTitleKey,outlineRowMoveKey}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const model=await build({entryPoints:[new URL('../src/model.ts',import.meta.url).pathname],define,bundle:true,write:false,format:'esm',platform:'node'});
const{workspace,newTask}=await import('data:text/javascript;base64,'+Buffer.from(model.outputFiles[0].text).toString('base64'));
const tree=()=>{const w=workspace('Invented');w.tasks=[['a',null],['aa','a'],['aaa','aa'],['b',null],['bb','b'],['c',null]].map(([id,parent])=>({...newTask(id,parent),id}));return w;};
const event=(key,extra={})=>({key,defaultPrevented:false,repeat:false,isComposing:false,keyCode:0,altKey:false,ctrlKey:false,metaKey:false,shiftKey:false,getModifierState:()=>false,...extra});
test('outliner handles only plain Enter and Tab, preserving IME, repeats and modifiers',()=>{
 assert.equal(outlineKeyboardKey(event('Enter')),'create');assert.equal(outlineKeyboardKey(event('Tab')),'indent');assert.equal(outlineKeyboardKey(event('Tab',{shiftKey:true})),'outdent');
 for(const key of['Enter','Tab'])for(const extra of[{defaultPrevented:true},{repeat:true},{isComposing:true},{keyCode:229},{altKey:true},{ctrlKey:true},{metaKey:true},{getModifierState:()=>true}])assert.equal(outlineKeyboardKey(event(key,extra)),null);
 assert.equal(outlineKeyboardKey(event('Enter',{shiftKey:true})),null);assert.equal(outlineKeyboardKey(event('Escape')),null);
});
test('a new row title: Enter and Cmd/Ctrl+Enter open the task, Shift+Enter starts the next sibling, Tab moves it',()=>{
 for(const extra of[{},{metaKey:true},{ctrlKey:true}])assert.equal(outlineTitleKey(event('Enter',extra)),'open');
 assert.equal(outlineTitleKey(event('Enter',{shiftKey:true})),'next');
 assert.equal(outlineTitleKey(event('Tab')),'indent');assert.equal(outlineTitleKey(event('Tab',{shiftKey:true})),'outdent');assert.equal(outlineTitleKey(event('Tab',{ctrlKey:true})),null);
 for(const extra of[{defaultPrevented:true},{repeat:true},{isComposing:true},{keyCode:229},{altKey:true},{getModifierState:()=>true},{shiftKey:true,metaKey:true}])assert.equal(outlineTitleKey(event('Enter',extra)),null);
 assert.equal(outlineTitleKey(event('Escape')),null);
});
test('a new row title with the phone toggle on: Enter starts the next sibling; Cmd/Ctrl+Enter still opens, and off nothing changes',()=>{
 assert.equal(outlineTitleKey(event('Enter'),true),'next');assert.equal(outlineTitleKey(event('Enter'),false),'open');
 for(const extra of[{metaKey:true},{ctrlKey:true}])assert.equal(outlineTitleKey(event('Enter',extra),true),'open');
 assert.equal(outlineTitleKey(event('Enter',{shiftKey:true}),true),'next');assert.equal(outlineTitleKey(event('Tab'),true),'indent');
 for(const extra of[{isComposing:true},{keyCode:229},{repeat:true}])assert.equal(outlineTitleKey(event('Enter',extra),true),null);
});
test('on a touch screen a title\'s Return ignores the Shift iOS can report: the toggle alone decides, and a computer is unchanged',()=>{
 const shifted=event('Enter',{shiftKey:true});
 assert.equal(outlineTitleKey(shifted,false,true),'open');assert.equal(outlineTitleKey(shifted,true,true),'next');assert.equal(outlineTitleKey(event('Enter'),false,true),'open');
 assert.equal(outlineTitleKey(shifted,false,false),'next');assert.equal(outlineTitleKey(event('Enter',{shiftKey:true,metaKey:true}),false,false),null);
 assert.equal(outlineKeyboardKey(shifted,true),'create');assert.equal(outlineKeyboardKey(shifted),null);
 assert.equal(outlineTitleKey(event('Tab',{shiftKey:true}),false,true),'outdent');assert.equal(outlineKeyboardKey(event('Tab',{shiftKey:true}),true),'outdent');
 for(const extra of[{isComposing:true},{keyCode:229},{repeat:true},{altKey:true}])assert.equal(outlineTitleKey(event('Enter',{shiftKey:true,...extra}),true,true),null);
});
test('row move uses Alt+bracket only; Tab and other modifiers never move a saved row',()=>{
 assert.equal(outlineRowMoveKey(event(']',{code:'BracketRight',altKey:true})),'indent');assert.equal(outlineRowMoveKey(event('[',{code:'BracketLeft',altKey:true})),'outdent');
 for(const extra of[{shiftKey:true},{ctrlKey:true},{metaKey:true},{repeat:true},{isComposing:true},{keyCode:229},{defaultPrevented:true}])assert.equal(outlineRowMoveKey(event(']',{code:'BracketRight',altKey:true,...extra})),null);
 assert.equal(outlineRowMoveKey(event('Tab',{code:'Tab',altKey:true})),null);assert.equal(outlineRowMoveKey(event('Tab',{code:'Tab'})),null);
});
test('indent uses previous actual sibling, not preceding descendant or filtered row',()=>{
 const w=tree();assert.deepEqual(keyboardDestination(w,'b',false),{kind:'parent',parent:'a'});assert.deepEqual(keyboardDestination(w,'c',false),{kind:'parent',parent:'b'});assert.equal(keyboardDestination(w,'a',false),null);assert.equal(keyboardDestination(w,'aa',false),null);
});
test('outdent targets after the former parent; root and absent targets are graceful',()=>{
 assert.deepEqual(keyboardDestination(tree(),'aa',true),{kind:'after',sibling:'a'});assert.equal(keyboardDestination(tree(),'a',true),null);assert.throws(()=>keyboardDestination(tree(),'missing',false),/unavailable/);
});
const draft=(parent=null)=>({requestId:'invented-request',taskId:'new',title:'日本語 é',context:'Notes\n\nMore',parent,revision:1});
const birth=w=>({taskId:'new',graph:outlineGraph(w),to:{kind:'after',sibling:'a'}});
test('named creation is atomic and ordered after selected subtree, with stable identity and reload',()=>{
 const w=tree(),before=structuredClone(w),b=birth(w),d=draft(),saved=applyOutlineBirth(w,d,b);
 assert.deepEqual(w,before);assert.deepEqual(saved.tasks.filter(t=>t.parent===null).map(t=>t.id),['a','new','b','c']);
 const t=saved.tasks.find(t=>t.id==='new');assert.equal(t.title,d.title);assert.equal(t.context,d.context);assert.match(t.originSource,/web-capture:invented-request:/);
 assert.deepEqual(JSON.parse(JSON.stringify(saved)),saved);assert.equal(saved.tasks.find(t=>t.id==='aaa').parent,'aa');
});
test('draft indentation and promotion preserve text, identity and destination across record reload',()=>{
 const w=tree(),b=birth(w),to=draftDestination(w,b,null,false);assert.deepEqual(to,{kind:'before',sibling:'aa'},'a draft indents to the eldest child of the row above');
 const indented={...b,to},promoted=draftDestination(w,indented,'a',true);assert.deepEqual(promoted,{kind:'after',sibling:'a'});
 const d={...draft('a'),outlineBirth:indented},reloaded=JSON.parse(JSON.stringify(d));const saved=applyOutlineBirth(w,reloaded,reloaded.outlineBirth);
 assert.equal(saved.tasks.find(t=>t.id==='new').parent,'a');assert.deepEqual(saved.tasks.filter(t=>t.parent==='a').map(t=>t.id),['new','aa']);assert.equal(d.taskId,'new');assert.equal(d.context,'Notes\n\nMore');
 assert.equal(draftDestination(w,{...b,to:{kind:'before',sibling:'a'}},null,false),null);
});
test('invalid title, missing destination and mismatched draft refuse without altering input',()=>{
 const w=tree(),b=birth(w),before=JSON.stringify(w),d=draft();for(const invalid of[{...d,title:''},{...d,title:'two\nlines'},{...d,taskId:'different'},{...d,parent:'a'}])assert.throws(()=>applyOutlineBirth(w,invalid,b));
 assert.throws(()=>applyOutlineBirth(w,d,{...b,to:{kind:'after',sibling:'absent'}}),/has moved/);
 assert.equal(JSON.stringify(w),before);assert.deepEqual(d,draft());
});
test('failed publication can retry the same named draft without generating replacement IDs',()=>{
 const w=tree(),d=draft(),b=birth(w);const unpublished=applyOutlineBirth(w,d,b),retry=applyOutlineBirth(w,structuredClone(d),JSON.parse(JSON.stringify(b)));
 assert.deepEqual(retry.tasks.map(t=>[t.id,t.title,t.parent,t.context,t.originSource]),unpublished.tasks.map(t=>[t.id,t.title,t.parent,t.context,t.originSource]));assert.equal(w.tasks.length,6);assert.equal(retry.tasks.filter(t=>t.id==='new').length,1);
});

test('ordinary new-task editor preserves exact Title and Notes bytes and reconciles its committed identity',()=>{
 const w=tree(),title='  日本語 e\u0301  ',context='\r\n  e\u0301\r\n\r\nlast line  \n',d={requestId:crypto.randomUUID(),taskId:crypto.randomUUID(),title,context,parent:null,revision:1},b={taskId:d.taskId,graph:outlineGraph(w),to:{kind:'after',sibling:'a'}};
 const saved=applyOutlineBirth(w,d,b),task=saved.tasks.find(t=>t.id===d.taskId);assert.equal(task.title,title);assert.equal(task.context,context);assert.deepEqual(applyOutlineBirth(saved,d,b),saved);
});
const under=(w,parent)=>w.tasks.filter(t=>t.parent===parent).map(t=>t.id);
const childDraft=()=>({...draft('b'),requestId:'invented-child'}),childBirth=w=>({taskId:'new',graph:outlineGraph(w),to:{kind:'after',sibling:'bb'}});
test('a change elsewhere in the outline saves in the intended place, recomputed against the current outline',()=>{
 const w=tree(),b=childBirth(w),changed=structuredClone(w);
 changed.tasks.find(t=>t.id==='aaa').parent='a';changed.tasks.reverse();changed.tasks.push({...newTask('Agent task',null),id:'agent'},{...newTask('Agent step','b'),id:'bc'});changed.tasks.find(t=>t.id==='c').title='Retitled by sync';
 const saved=applyOutlineBirth(changed,childDraft(),b);assert.deepEqual(under(saved,'b'),['bb','new','bc'],'directly after its sibling');assert.equal(saved.tasks.find(t=>t.id==='new').parent,'b');
 assert.equal(saved.tasks.find(t=>t.id==='c').title,'Retitled by sync');assert.equal(saved.tasks.find(t=>t.id==='aaa').parent,'a');
});
test('the intended parent removed refuses for review; Use current outline position saves under the closest remaining ancestor',()=>{
 const w=tree(),b={taskId:'new',graph:outlineGraph(w),to:{kind:'after',sibling:'aaa'}},d={...draft('aa'),requestId:'invented-gone'};
 const gone=structuredClone(w);gone.tasks=gone.tasks.filter(t=>t.id!=='aa'&&t.id!=='aaa');const before=structuredClone(gone);
 assert.throws(()=>applyOutlineBirth(gone,d,b),/no longer in the outline/);assert.deepEqual(gone,before);
 const reviewed=currentBirth(gone,b,'aa');assert.equal(reviewed.parent,'a');assert.deepEqual(reviewed.birth.to,{kind:'parent',parent:'a'});assert.equal(reviewed.birth.graph,outlineGraph(gone));
 const saved=applyOutlineBirth(gone,{...d,parent:reviewed.parent},reviewed.birth);assert.equal(saved.tasks.find(t=>t.id==='new').parent,'a');
 const root=structuredClone(gone);root.tasks=root.tasks.filter(t=>t.id!=='a');assert.equal(currentBirth(root,b,'aa').parent,null);
 assert.deepEqual(currentBirth(w,b,'aa').birth.to,{kind:'after',sibling:'aaa'});
});
test('the sibling moved or removed: the draft saves beside its nearest former neighbour still under the parent',()=>{
 const w=tree();w.tasks.splice(5,0,{...newTask('bd','b'),id:'bd'});w.tasks.splice(4,0,{...newTask('ba','b'),id:'ba'});
 assert.deepEqual(under(w,'b'),['ba','bb','bd']);const b=childBirth(w),d=childDraft();
 const moved=structuredClone(w);moved.tasks.find(t=>t.id==='bb').parent='c';
 assert.deepEqual(under(applyOutlineBirth(moved,d,b),'b'),['ba','new','bd'],'before the next former sibling');
 const last=structuredClone(moved);last.tasks=last.tasks.filter(t=>t.id!=='bd');
 assert.deepEqual(under(applyOutlineBirth(last,d,b),'b'),['ba','new'],'after the previous former sibling');
 const alone=structuredClone(last);alone.tasks=alone.tasks.filter(t=>t.id!=='ba');
 assert.deepEqual(under(applyOutlineBirth(alone,d,b),'b'),['new'],'last under the parent');
 assert.equal(applyOutlineBirth(moved,d,b).tasks.find(t=>t.id==='bb').parent,'c','the moved sibling stays where it went');
 assert.throws(()=>applyOutlineBirth(moved,d,{...b,graph:'unreadable'}),/has moved/);
});
test('Enter on a row adds its next sibling; on an open row with children, its first child; Tab on a draft makes the eldest child',()=>{
 const w=tree();
 assert.deepEqual(enterPlace(w,'c',false),{parent:null,to:{kind:'after',sibling:'c'}},'a leaf');
 assert.deepEqual(enterPlace(w,'a',false),{parent:null,to:{kind:'after',sibling:'a'}},'a closed row');
 assert.deepEqual(enterPlace(w,'a',true),{parent:'a',to:{kind:'before',sibling:'aa'}},'an open row with children');
 assert.deepEqual(enterPlace(w,'c',true),{parent:null,to:{kind:'after',sibling:'c'}},'open but childless');
 assert.throws(()=>enterPlace(w,'missing',false),/unavailable/);
 const first=enterPlace(w,'a',true),d={...draft('a'),requestId:'invented-first'},saved=applyOutlineBirth(w,d,{taskId:'new',graph:outlineGraph(w),to:first.to});
 assert.deepEqual(under(saved,'a'),['new','aa']);
 const leaf={taskId:'new',graph:outlineGraph(w),to:{kind:'after',sibling:'c'}};assert.deepEqual(draftDestination(w,leaf,null,false),{kind:'parent',parent:'c'},'only child of a leaf');
 assert.deepEqual(keyboardDestination(w,'b',false),{kind:'parent',parent:'a'},'a saved row still indents to last child');
});
// A packing list with a ticked task between two open ones: in the Open view the row above is the open one.
test('indent passes over a sibling the outline hides, saved row and new row alike; outdent is unchanged',()=>{
 const w=workspace('Invented');w.tasks=[['clothes',null],['shirt','clothes'],['passport',null],['socks',null]].map(([id,parent])=>({...newTask(id,parent),id}));w.tasks[2].state='done';
 const open=new Set(['clothes','shirt','socks']);
 assert.deepEqual(keyboardDestination(w,'socks',false,false,open),{kind:'parent',parent:'clothes'});
 assert.deepEqual(keyboardDestination(w,'socks',false),{kind:'parent',parent:'passport'},'all shown: the previous sibling');
 assert.equal(keyboardDestination(w,'clothes',false,false,open),null);assert.equal(keyboardDestination(w,'socks',false,false,new Set(['socks'])),null);
 const b={taskId:'new',graph:outlineGraph(w),to:{kind:'after',sibling:'passport'}};
 assert.deepEqual(draftDestination(w,b,null,false,open),{kind:'before',sibling:'shirt'},'a new row below the hidden task goes first under the row above');
 assert.deepEqual(draftDestination(w,b,null,false),{kind:'parent',parent:'passport'});
 assert.deepEqual(keyboardDestination(w,'shirt',true,false,open),{kind:'after',sibling:'clothes'});
});
