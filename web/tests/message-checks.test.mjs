import{test}from'node:test';import assert from'node:assert/strict';
const{workspace,newTask,validate,WORKSPACE_FEATURES}=await import('../.test-output/model.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const mc=await import('../.test-output/message-checks.mjs');
const{recordStep,applyStep}=await import('../.test-output/undo-history.mjs');
const TEXT='Invented shopping\n[] first\n- [ ] second\n* [x] third done\n1. [X] fourth https://example.com/x\n  [] fifth indented\nplain [ ] line\n[x](https://example.com)\n[]glued\n[ ]';
function desk(text=TEXT){
 const w=workspace('empty'),t=newTask('Invented list task');w.tasks=[t];
 w.messages=[{id:'m1',taskId:t.id,author:'local',model:null,createdAt:1000,text,replyTo:null}];
 return{w:validate(w),t};
}

test('a line is an item when it starts with [], [ ], [x] or [X], after -, * or a number and a dot, indented or not',()=>{
 const items=mc.checkLines(TEXT);
 assert.deepEqual(items.map(i=>[i.line,i.initial,i.text]),[[1,false,'first'],[2,false,'second'],[3,true,'third done'],[4,true,'fourth https://example.com/x'],[5,false,'fifth indented'],[9,false,'']]);
 const rows=TEXT.split('\n');
 for(const i of items)assert.equal(i.prefix+i.text,rows[i.line].trimEnd(),'the prefix and the words give the line as written');
 for(const none of ['text [ ] x','[x](u)','[link] words','[]glued','[xx] a','[ x] a','- [-] a','-[ ] a','1) [ ] a','>  [ ] a'])assert.deepEqual(mc.checkLines(none),[],none);
 assert.deepEqual(mc.checkLines('\t- [ ] tabbed').map(i=>i.text),['tabbed']);
});

test('the text says the first state; a record says it after; a record can say not ticked over [x]',()=>{
 const{w}=desk(),[first,,third]=mc.checkLines(TEXT).slice(0,3),at=(l)=>mc.checkRecord(w,'m1',l);
 assert.equal(mc.isTicked(first,at(first)),false);assert.equal(mc.isTicked(third,at(third)),true);
 mc.writeCheck(w,'m1',first,{on:true},5000);mc.writeCheck(w,'m1',third,{on:false},5001);validate(w);
 assert.equal(mc.isTicked(first,at(first)),true);assert.equal(mc.isTicked(third,at(third)),false);
 assert.equal(w.version,2);assert.ok(w.requiredFeatures.includes('message-checks-v1'));assert.ok(WORKSPACE_FEATURES.includes('message-checks-v1'));
 assert.deepEqual(w.messages[0].text,TEXT,'the message is not edited');
 const again=mc.checkRecord(w,'m1',first);mc.writeCheck(w,'m1',first,{on:false},1);
 assert.ok(mc.checkRecord(w,'m1',first).at>again.at,'a record always moves on');
});

test('after an edit, ticks stay on lines whose words are unchanged, even moved, and go from lines that changed',()=>{
 const{w}=desk('[] one\n[] two\n[] two\n[] three');
 const lines=text=>mc.checkLines(text),L=lines('[] one\n[] two\n[] two\n[] three');
 mc.writeCheck(w,'m1',L[0],{on:true},10);mc.writeCheck(w,'m1',L[1],{on:true},11);mc.writeCheck(w,'m1',L[3],{on:true},12);
 const states=text=>{const l=lines(text),r=mc.checkRecords(w,'m1',l);return l.map((x,i)=>mc.isTicked(x,r[i]));};
 assert.deepEqual(states('[] one\n[] two\n[] two\n[] three'),[true,true,false,true]);
 assert.deepEqual(states('Added line\n[] one\n[] two\n[] two\n[] three'),[true,true,false,true],'lines moved down keep their ticks');
 assert.deepEqual(states('[] one\n[] two edited\n[] two\n[] three'),[true,false,true,true],'the changed line loses its tick; the line with the old words takes it');
 assert.deepEqual(states('[] three\n[] one'),[true,true],'reordered lines keep theirs');
 assert.deepEqual(states('[] one\n[] 3'),[true,false]);
});

test('two devices that tick different items both keep theirs; one item ticked on both is settled by the later tick, whichever merges',()=>{
 const{w:base}=desk('[] one\n[] two\n[] three'),L=mc.checkLines(base.messages[0].text);
 const left=structuredClone(base),right=structuredClone(base);
 mc.writeCheck(left,'m1',L[0],{on:true},3000);mc.writeCheck(right,'m1',L[1],{on:true},3500);
 for(const[a,b]of[[left,right],[right,left]]){
  const m=mergeWorkspaces(base,validate(a),validate(b),validate);assert.ok('workspace' in m,m.cannot);
  assert.deepEqual(mc.checkLines(base.messages[0].text).map((l,i)=>mc.isTicked(l,mc.checkRecords(m.workspace,'m1',mc.checkLines(base.messages[0].text))[i])),[true,true,false]);
 }
 const a=structuredClone(base),b=structuredClone(base);
 mc.writeCheck(a,'m1',L[2],{on:true},4000);mc.writeCheck(b,'m1',L[2],{on:false},4001);
 for(const[x,y]of[[a,b],[b,a]]){const m=mergeWorkspaces(base,validate(x),validate(y),validate);assert.ok('workspace' in m,m.cannot);assert.equal(mc.checkRecord(m.workspace,'m1',L[2]).on,false,'the later one stands');}
 const m=mergeWorkspaces(base,validate(left),base,validate);assert.ok('workspace' in m);assert.ok(m.workspace.requiredFeatures.includes('message-checks-v1'));
});

test('a record that does not fit is refused, and nothing is replaced',()=>{
 const{w}=desk(),good={message:'m1',line:1,text:'first',who:'owner',at:5000};
 for(const bad of [{...good,at:-1},{...good,line:-1},{...good,line:1.5},{...good,text:'a\nb'},{...good,who:'x'},{...good,on:'yes'},{...good,task:''},{...good,extra:1},{message:'m1',line:1,text:'first',at:5000}]){
  assert.throws(()=>validate({...structuredClone(w),version:2,requiredFeatures:['message-checks-v1'],messageChecks:[bad]}),/Invalid message tick/,JSON.stringify(bad));
 }
 assert.throws(()=>validate({...structuredClone(w),version:2,requiredFeatures:['message-checks-v1'],messageChecks:[good,good]}),/Invalid message tick/);
 assert.throws(()=>validate({...structuredClone(w),messageChecks:[good]}),/require workspace schema version 2|feature declaration/);
 assert.doesNotThrow(()=>validate({...structuredClone(w),version:2,requiredFeatures:['message-checks-v1'],messageChecks:[good,{...good,line:2,on:true,task:'t'}]}));
});

test('Undo of making tasks removes the tasks and the links, Redo puts them back, and a tick since is kept',()=>{
 const{w,t}=desk('[] one\n[x] two'),L=mc.checkLines(w.messages[0].text);
 let n=0;const id=()=>'00000000-0000-4000-8000-00000000000'+n++;
 const before=structuredClone(w),after=structuredClone(w),made=L.map(l=>{const c=newTask(l.text,t.id,after);c.id='00000000-0000-4000-8000-0000000000a'+l.line;after.tasks.push(c);mc.writeCheck(after,'m1',l,{task:c.id},7000);return c;});
 validate(after);
 const step=recordStep(before,after,'made 2 tasks from a checklist',t.id);
 assert.equal(step.blocked,undefined);assert.equal(step.checks.length,2);assert.equal(step.tasks.length,2);
 mc.writeCheck(after,'m1',L[0],{on:true},8000);
 const undone=applyStep(after,step,'undo',9000,id);
 assert.equal(undone.applied,4,undone.skipped.join());assert.deepEqual(undone.skipped,[]);
 assert.deepEqual(undone.workspace.tasks.map(x=>x.id),[t.id]);
 const rec=mc.checkRecords(undone.workspace,'m1',L);assert.ok(rec.every(r=>r&&r.task===undefined),'the links are gone');assert.equal(rec[0].on,true,'a tick made since stays');
 assert.ok(rec[0].at>8000,'the change is newer than any copy of the link, so a merge keeps it');
 const redone=applyStep(undone.workspace,step,'redo',9500,id);
 assert.deepEqual(redone.workspace.tasks.map(x=>x.id).sort(),[t.id,...made.map(x=>x.id)].sort());
 assert.deepEqual(mc.checkRecords(redone.workspace,'m1',L).map(r=>r.task),made.map(x=>x.id));
});
