import{test}from'node:test';import assert from'node:assert/strict';
const model=await import('../.test-output/model.mjs');
const{timeOff,everyTimeOff,setTracking,branches}=await import('../.test-output/time-off.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{deleteTasks}=await import('../.test-output/task-delete.mjs');
const{workspace,newTask,validate}=model;
const T0=Date.UTC(2027,1,10,9);
function tree(){
 const w=workspace('empty'),parent=newTask('Invented garden'),child=newTask('Invented beds',parent.id),grand=newTask('Invented roses',child.id),great=newTask('Invented pruning',grand.id),other=newTask('Invented invoices');
 w.tasks.push(parent,child,grand,great,other);return{w,parent,child,grand,great,other};
}
const set=(w,t,on,at=T0)=>{const c=structuredClone(w);setTracking(c,t.id,on,at);return validate(c);};
const own=(w,t)=>w.tasks.find(x=>x.id===t.id).trackTime;
const tracked=(w,...ts)=>ts.map(t=>timeOff(w,t.id)===null);

test('a parent off, a grandchild on: the child is off, the great-grandchild on',()=>{
 const{w,parent,child,grand,great,other}=tree();
 assert.deepEqual(tracked(w,parent,child,grand,great,other),[true,true,true,true,true],'nothing chosen: all tracked');
 assert.equal(model.workspaceFeatures(w).includes('time-off-v1'),false,'a workspace that never uses it never gains the requirement');
 const off=set(w,parent,false,T0),both=set(off,grand,true,T0+5);
 assert.deepEqual(tracked(off,parent,child,grand,great,other),[false,false,false,false,true]);
 assert.deepEqual(timeOff(off,great.id),{by:parent.id,since:T0});
 assert.deepEqual(tracked(both,parent,child,grand,great,other),[false,false,true,true,true]);
 assert.deepEqual([own(both,parent),own(both,child),own(both,grand),own(both,great)],[{on:false,at:T0},undefined,{on:true,at:T0+5},undefined]);
 const deeper=set(both,great,false,T0+9);assert.deepEqual(tracked(deeper,parent,child,grand,great),[false,false,true,false],'to any depth');
 assert.deepEqual(timeOff(deeper,great.id),{by:great.id,since:T0+9},'the nearest names itself');
 assert.ok(both.requiredFeatures.includes('time-off-v1'));assert.equal(timeOff(both,'gone'),null);
});
test('back to what it takes from above: its own choice goes, those further down stay, and nothing else is written',()=>{
 const{w,parent,child,grand,great}=tree(),both=set(set(w,parent,false),grand,true,T0+5);
 assert.equal(own(set(both,grand,false,T0+7),grand),undefined,'as its parent is');
 const on=set(both,parent,true,T0+8);assert.equal(own(on,parent),undefined);assert.deepEqual(own(on,grand),{on:true,at:T0+5},'left alone');
 assert.deepEqual(own(set(both,parent,false,T0+9),parent),{on:false,at:T0},'already off: since when it was');
 assert.equal(own(set(both,great,true,T0+9),great),undefined,'already on from above');
 assert.equal(own(set(both,child,true,T0+9),child).on,true,'on inside an off parent');
});
test('a task moved takes the choice of where it goes, unless it has its own',()=>{
 const{w,parent,child,grand,great,other}=tree(),both=set(set(w,parent,false),grand,true);
 const move=(t,to)=>{const c=structuredClone(both);c.tasks.find(x=>x.id===t.id).parent=to?.id??null;return validate(c);};
 assert.deepEqual(tracked(move(other,child),other),[false]);assert.deepEqual(tracked(move(child,null),child,grand),[true,true]);
 assert.deepEqual(tracked(move(great,parent),great),[false]);assert.deepEqual(tracked(move(grand,other),grand,great),[true,true]);
});
test('deleting the branch that holds a choice takes the choice with it; its time goes to its parent',()=>{
 const{w,parent,child,grand,great,other}=tree(),x=set(set(w,child,false),grand,true);x.entries.push({id:'inv',taskId:great.id,start:T0,end:T0+60000});
 const left=deleteTasks(x,child.id);assert.deepEqual(left.tasks.map(t=>t.id),[parent.id,other.id]);assert.deepEqual(branches(left,'',new Set()).chosen,[]);
 assert.deepEqual(tracked(left,parent,other),[true,true]);assert.equal(left.entries[0].taskId,parent.id);
 const inner=deleteTasks(x,grand.id);assert.deepEqual(tracked(inner,child),[false],'the choice above it stays');
});
test('a choice that is not one is refused, and so is one without its declaration',()=>{
 const{w,parent}=tree();
 for(const bad of[true,null,{on:false},{on:'no',at:T0},{on:false,at:-1},{on:false,at:T0,by:'me'}]){const c=set(w,parent,false);c.tasks[0].trackTime=bad;assert.throws(()=>validate(c),/time tracking/i,JSON.stringify(bad));}
 const c=set(w,parent,false);c.requiredFeatures=c.requiredFeatures.filter(f=>f!=='time-off-v1');assert.throws(()=>validate(c));
});
test('merge: a choice joins the other device’s edits; the later of two stands, off where they tie; never a question',()=>{
 const{w,parent,child,grand}=tree(),base=validate(w);
 const both=(b,l,r,look)=>{for(const[x,y]of[[l,r],[r,l]])for(const settled of[undefined,[]]){const m=mergeWorkspaces(b,x,y,validate,undefined,[],settled);assert.ok(m.workspace,m.cannot);assert.deepEqual(settled??[],[],'nothing left to settle');look(m.workspace);}};
 const edited=structuredClone(base);edited.tasks[0].title='Invented allotment';
 both(base,set(base,parent,false),validate(edited),m=>{assert.deepEqual(own(m,parent),{on:false,at:T0});assert.equal(m.tasks[0].title,'Invented allotment');assert.ok(m.requiredFeatures.includes('time-off-v1'));});
 both(base,set(base,parent,false),set(set(base,child,false,T0+1),grand,true,T0+2),m=>assert.deepEqual(tracked(m,parent,child,grand),[false,false,true],'choices on different tasks both stand'));
 const off=set(base,parent,false),onLater=set(off,child,true,T0+10),onThenOff=validate(Object.assign(structuredClone(off),{tasks:off.tasks.map(t=>t.id===child.id?{...t,trackTime:{on:false,at:T0+20}}:structuredClone(t))}));
 both(off,onLater,onThenOff,m=>assert.deepEqual(own(m,child),{on:false,at:T0+20},'the later'));
 const at=(on,when)=>validate(Object.assign(structuredClone(off),{tasks:off.tasks.map(t=>t.id===child.id?{...t,trackTime:{on,at:when}}:structuredClone(t))}));
 both(off,at(true,T0+30),at(false,T0+20),m=>assert.equal(own(m,child).on,true));both(off,at(true,T0+30),at(false,T0+30),m=>assert.equal(own(m,child).on,false,'a tie is off'));
 both(off,set(off,parent,true),structuredClone(off),m=>assert.equal(own(m,parent),undefined,'taken off on one device'));
 both(off,set(off,parent,true),set(set(off,parent,true),parent,false,T0+90),m=>assert.deepEqual(own(m,parent),{on:false,at:T0+90},'made again on the other'));
});
test('a repeating task’s next occurrence keeps the choice',async()=>{
 const{applyRepeat,previewRepeat,advanceRepeats,normalizeRepeat}=await import('../.test-output/repeats.mjs');
 const{w,other}=tree(),rule=normalizeRepeat({unit:'day',time:'09:00',timeZone:'Europe/London',starts:'2027-02-10'},T0),off=set(w,other,false);
 const x=applyRepeat(off,previewRepeat(off,other.id,rule,T0),T0),t=x.tasks.find(t=>t.id===other.id);
 t.state='done';advanceRepeats(x,[other.id],T0+3600000);
 const next=x.tasks.find(y=>y.id!==other.id&&y.repeat?.series===t.repeat.series);assert.ok(next,'the next occurrence');assert.deepEqual(next.trackTime,{on:false,at:T0});
});
test('the list: what was chosen, set in by the choices around it; the tree as far as it is open; a search by name, with its path',()=>{
 const{w,parent,child,grand,great,other}=tree(),x=set(set(w,parent,false),grand,true);
 const line=b=>[b.task.title,b.depth,b.on,b.own,b.from?.title??null];
 const{chosen,found}=branches(x,'',new Set());
 assert.deepEqual(chosen.map(line),[['Invented garden',0,false,true,null],['Invented roses',1,true,true,null]]);assert.equal(chosen[1].path(),'Invented garden › Invented beds');
 assert.deepEqual(found.map(b=>[b.task.id,b.steps,b.open]),[[parent.id,true,false],[other.id,false,false]]);
 assert.deepEqual(branches(x,'',new Set([parent.id,child.id])).found.map(line),[['Invented garden',0,false,true,null],['Invented beds',1,false,false,'Invented garden'],['Invented roses',2,true,true,null],['Invented invoices',0,true,false,null]]);
 assert.deepEqual(branches(x,'  PRUNING ',new Set()).found.map(b=>[b.task.id,b.path(),b.on]),[[great.id,'Invented garden › Invented beds › Invented roses',true]]);
 assert.deepEqual(branches(x,'zzz',new Set()).found,[]);
});
test('every task’s answer at once is each task’s own',()=>{
 const w=workspace('empty');for(let i=0;i<300;i++){const t=newTask(`Invented ${i}`,i%7?w.tasks[(i*5)%i].id:null);if(i%11===3)t.trackTime={on:i%2===0,at:T0+i};w.tasks.push(t);}
 const all=everyTimeOff(w);for(const t of w.tasks)assert.deepEqual(all.get(t.id)??null,timeOff(w,t.id));assert.ok(all.size>10&&all.size<300);
});
test('ten thousand tasks, ten deep, are listed and searched in well under a second',()=>{
 const w=workspace('empty');for(let i=0;i<10000;i++)w.tasks.push(newTask(`Invented ${i}`,i%10?w.tasks[i-1].id:null));
 setTracking(w,w.tasks[0].id,false,T0);const start=performance.now();
 const all=branches(w,'invented',new Set());all.found.slice(0,100).map(b=>b.path());branches(w,'',new Set(w.tasks.map(t=>t.id)));for(let i=0;i<20;i++)timeOff(w,w.tasks[9999].id);
 assert.equal(all.found.length,10000);assert.ok(performance.now()-start<1000,`${performance.now()-start} ms`);
});
