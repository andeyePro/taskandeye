import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const{workspace,newTask,validate,declareFeatures,elapsed,startTimer,stopTimer}=await import('../.test-output/model.mjs');
const{mergeTasks,mergeTargets,finishMerges}=await import('../.test-output/task-merge.mjs');
const{mergedInto}=await import('../.test-output/merged-into.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const{History,applyStep,takeStep}=await import('../.test-output/undo-history.mjs');
const{readTaskLink,shortTaskLink,taskLink,unavailableRoute}=await import('../.test-output/navigation.mjs');
const{settleSync}=await import('../.test-output/sync.mjs');
const{bringBack}=await import('../.test-output/bring-back.mjs');
const{deleteTasks}=await import('../.test-output/task-delete.mjs');
const{withAgentPosts}=await import('../.test-output/conversation.mjs');
const{postHome}=await import('../.test-output/message-moves.mjs');
const{materialiseAgentTime,materialiseCreated}=await import('../.test-output/agent-exchange.mjs');
const{setAgentRepeat}=await import('../.test-output/repeats.mjs');
const{joinThreads,setJoins,splitThread,threadOf}=await import('../.test-output/thread-join.mjs');
const{addCopies}=await import('../.test-output/add-copies.mjs');
const{addEmailTask}=await import('../.test-output/email-task.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const MIN=60000,T0=Date.UTC(2026,11,23,9),at=m=>T0+m*MIN,NOW=at(600),MAC='invented-mac',PHONE='invented-phone';
const SHA='a'.repeat(64),image={sha256:SHA,type:'image/png',bytes:10,width:2,height:2};
const id=n=>`${String(n).padStart(8,'0')}-0000-4000-8000-000000000000`;
// "Invented ownership" is merged into "Invented reply". It has two steps, two conversations with a picture, time of every
// kind and needs both ways.
const FROM=id(2),TO=id(3),STEP=id(4),STEP2=id(5),FIRST=id(6),AFTER=id(7),OWN=id(8);
function setup(){
 const w=workspace('empty'),task=(i,title,parent=null,extra={})=>w.tasks.push({...newTask(title,parent,w),id:i,...extra});
 task(id(1),'Invented company');
 task(FROM,'Invented ownership',id(1),{context:'File the form.',action:'Find the code',due:at(9000),tags:['paper','agent:claude'],promisedTo:'Ada',dependencies:[FIRST]});
 task(TO,'Invented reply',null,{context:'Reply by email.',tags:['email','paper']});
 task(STEP,'Invented step one',FROM);task(STEP2,'Invented step two',FROM,{state:'done'});
 task(FIRST,'Invented first');task(AFTER,'Invented after',null,{dependencies:[FROM,FIRST]});task(OWN,'Invented own step',TO);
 const say=(i,taskId,m,replyTo=null,extra={})=>({id:i,taskId,author:'local',model:null,createdAt:at(m),text:'Invented '+i,replyTo,...extra});
 w.messages=[say('a1',FROM,1),say('r1',TO,2),say('a2',FROM,3,'a1',{images:[image]}),say('b1',FROM,4)];
 w.threadsDone=[{taskId:FROM,rootId:'b1',at:at(5),author:'local'}];
 const run={id:'run-1',ownerDeviceId:MAC};
 w.entries=[{id:'hand',taskId:FROM,start:at(10),end:at(20),source:'manual'},{id:'focus',taskId:FROM,start:at(30),end:at(35),source:'focus',device:MAC},{id:'timer:run-1',taskId:FROM,start:at(40),end:at(47),timerRun:run},{id:'theirs',taskId:TO,start:at(50),end:at(53),source:'manual'}];
 w.timerTerminals=[{...run,taskId:FROM,start:at(40),end:at(47),entryId:'timer:run-1',kind:'stopped'}];
 w.taskOperations=[{id:'op',taskId:STEP2,at:at(6),author:'local',model:null,kind:'complete',scope:'task',changes:[{taskId:STEP2,title:'Invented step two',before:'open',after:'done'}]}];
 w.focus={taskId:FROM,startedAt:at(60),also:[OWN]};
 w.folds=[{taskId:FROM,at:at(7),open:true}];
 w.readMarks=[{who:'owner',taskId:FROM,at:at(4)}];
 declareFeatures(w);return validate(w);
}
const find=(w,i)=>w.tasks.find(t=>t.id===i),minutes=(w,i,now=NOW)=>elapsed(w,i,core,now)/MIN,all=w=>w.tasks.reduce((n,t)=>n+minutes(w,t.id),0);
const change=(w,f)=>{const x=structuredClone(w);f(x);declareFeatures(x);return validate(x);};
const bare=w=>({...w,requiredFeatures:0,tasks:w.tasks.map(({mergedFrom,edited,...t})=>t)});
const merged=(w,when=at(100),from=FROM,to=TO)=>mergeTasks(w,from,to,when).workspace;

test('everything a task holds goes to the other, which keeps its own',()=>{
 const w=setup(),before=structuredClone(w),after=merged(w),t=find(after,TO);
 assert.deepEqual(w,before,'the input is not changed');
 assert.equal(find(after,FROM),undefined);
 assert.ok(after.messages.every(m=>m.taskId===TO));assert.deepEqual(after.messages.map(m=>m.id),['a1','r1','a2','b1'],'in the order they were written');
 assert.deepEqual(after.messages[2].images,[image],'with its picture');assert.equal(after.messages[2].replyTo,'a1');
 assert.deepEqual(after.messages[0].movedFrom,{taskId:FROM,at:at(100),by:'local'});
 assert.deepEqual(after.threadsDone,[{taskId:TO,rootId:'b1',at:at(5),author:'local'}]);
 assert.equal(minutes(after,TO),25,'10 by hand, 5 focused, 7 by timer and its own 3');assert.equal(all(after),all(w));
 assert.equal(after.timerTerminals[0].taskId,TO);
 assert.equal(t.context,'Reply by email.\n\nFrom “Invented ownership”\nFile the form.');
 assert.deepEqual(after.tasks.filter(x=>x.parent===TO).map(x=>x.id),[STEP,STEP2,OWN]);
 assert.deepEqual(t.tags,['email','paper','agent:claude'],'tags of both once each, and the agent it was with, as the other was with no one');
 assert.deepEqual([t.action,t.due,t.promisedTo],['Find the code',at(9000),'Ada'],'what the other had none of');
 assert.deepEqual(t.dependencies,[FIRST],'it needs what this one needed');assert.deepEqual(find(after,AFTER).dependencies,[FIRST,TO],'and what waited for this one waits for it');
 assert.deepEqual(after.focus,{taskId:TO,startedAt:at(60),also:[OWN]});assert.deepEqual(after.taskOperations,w.taskOperations);assert.deepEqual(after.folds,[]);
});
test('where both have a value the other’s stands, and this one’s is written with its notes',()=>{
 const w=change(setup(),x=>{const t=find(x,TO);Object.assign(t,{action:'Write back',due:at(8000),promisedTo:'Rosie',tags:['agent:codex','on:mac']});find(x,FROM).tags.push('on:iphone');}),t=find(merged(w),TO);
 assert.deepEqual([t.action,t.due,t.promisedTo,t.tags],['Write back',at(8000),'Rosie',['agent:codex','on:mac','paper']]);
 const lines=t.context.split('\n');
 assert.ok(lines.includes('Next step: Find the code')&&lines.includes('Promised to: Ada')&&lines.includes('Assigned to: Claude')&&lines.some(l=>l.startsWith('Deadline: 2')),t.context);
});
test('it refuses itself, its own steps, a repeating task and an agent’s question, changing nothing',()=>{
 const w=setup();
 for(const to of[FROM,STEP])assert.throws(()=>mergeTasks(w,FROM,to,NOW),/itself or one of its own steps/);
 assert.throws(()=>mergeTasks(w,FROM,id(99),NOW),/no longer here/);
 assert.deepEqual(mergeTargets(w,FROM).map(t=>t.id),[id(1),TO,FIRST,AFTER,OWN],'open tasks, but not itself nor its steps');
 const asked=change(w,x=>{find(x,FROM).agentAsk={id:id(50),default:'Yes',order:1,estimateMinutes:1,remainingMinutes:1,reversible:true,blocking:false};});
 assert.throws(()=>mergeTasks(asked,FROM,TO,NOW),/agent’s question/);
 const weekly=change(w,x=>setAgentRepeat(x,find(x,FROM),{every:1,unit:'day',time:'09:00',timeZone:'UTC',starts:'2026-12-23'},at(1),id(70)));assert.ok(find(weekly,FROM).repeat);
 assert.throws(()=>mergeTasks(weekly,FROM,TO,NOW),/Stop the repeat first/);
});
test('a step merges into the task it is under, and a task into one that waits for it',()=>{
 const up=merged(setup(),NOW,STEP,FROM);assert.equal(find(up,STEP),undefined);assert.equal(mergedInto(up,STEP),FROM);
 const w=merged(setup(),NOW,FROM,AFTER);assert.deepEqual(find(w,AFTER).dependencies,[FIRST],'no task waits for itself');
 const loop=merged(change(setup(),x=>{find(x,TO).dependencies=[AFTER];}),NOW);
 assert.deepEqual([find(loop,TO).dependencies,find(loop,AFTER).dependencies],[[AFTER,FIRST],[FIRST]],'nor two for each other');
 const own=merged(change(setup(),x=>{find(x,TO).dependencies=[STEP];}),NOW);assert.deepEqual(find(own,TO).dependencies,[FIRST],'nor one for its own steps');
});
test('drafts of both are kept as one, and the tick that made the task names the other',()=>{
 const w=change(setup(),x=>{x.drafts=[{id:'d1',taskId:FROM,text:'Invented half',replyTo:'a1',images:[image]},{id:'d2',taskId:TO,text:'Invented other half',replyTo:null}];x.messageChecks=[{message:'r1',line:0,text:'x',who:'owner',at:at(3),task:FROM}];});
 const after=merged(w);assert.deepEqual(after.drafts,[{id:'d2',taskId:TO,text:'Invented other half\n\nInvented half',replyTo:null,images:[image]}]);assert.equal(after.messageChecks[0].task,TO);
});
test('a running timer runs on, on the other task',()=>{
 const w=change(setup(),x=>startTimer(x,core,FROM,MAC,at(90))),after=merged(w);
 assert.deepEqual([after.timer.taskId,after.timer.startedAt],[TO,at(90)]);assert.equal(minutes(after,TO,at(120)),55);
});
test('an agent’s permission for the task ends rather than widen, and unread messages stay unread',()=>{
 const grant={id:id(40),persona:'claude',kinds:['edit'],root:FROM,of:'any',until:null,at:at(1)};
 const w=change(setup(),x=>{x.agentAuthority={grants:[grant]};x.readMarks=[{who:'owner',taskId:FROM,at:at(1)},{who:'owner',taskId:TO,at:at(80)}];}),done=mergeTasks(w,FROM,TO,at(100));
 assert.deepEqual([done.workspace.agentAuthority.grants,done.grants],[[],1]);assert.deepEqual(done.workspace.readMarks,[{who:'owner',taskId:TO,at:at(1)}]);
});
test('a link to the merged task, short or long, with a message or not, opens the other; through a second merge too',()=>{
 const w=setup(),short=shortTaskLink(w,FROM),long=taskLink(w.id,FROM),message=taskLink(w.id,FROM,'a2');let after=merged(w);
 const opens=(link,to)=>{const r=readTaskLink(link,after);assert.equal(r.taskId,to);assert.equal(unavailableRoute(r,after),null);};
 for(const link of[short,long,message])opens(link,TO);
 after=merged(after,at(110),TO,AFTER);for(const link of[short,long,message])opens(link,AFTER);
 assert.equal(find(after,AFTER).mergedFrom.length,2);
 assert.ok(!after.requiredFeatures.some(f=>/merg/.test(f)),'the record declares no feature, so an older build goes on syncing');
 assert.throws(()=>validate({...after,tasks:after.tasks.map(t=>t.id===AFTER?{...t,mergedFrom:[{id:FROM}]}:t)}),/merged task/);
});

const step=(w,when=at(100))=>{const done=mergeTasks(w,FROM,TO,when);return{after:done.workspace,step:{label:'merged',target:FROM,tasks:[],merge:done.undo}};};
test('one Undo restores everything exactly, and Redo merges again',async()=>{
 const w=change(setup(),x=>{startTimer(x,core,FROM,MAC,at(90));x.drafts=[{id:'d1',taskId:FROM,text:'Invented half',replyTo:null}];x.agentAuthority={grants:[{id:id(40),persona:'claude',kinds:['edit'],root:FROM,of:'any',until:null,at:at(1)}]};x.taskOperations.push({id:'op2',taskId:FROM,at:at(8),author:'local',model:null,kind:'complete',scope:'subtree',changes:[{taskId:FROM,title:'x',before:'open',after:'done'},{taskId:STEP2,title:'y',before:'open',after:'done'}]});});
 const history=new History(),made=step(w);let now=made.after;history.record(made.step);
 const take=async d=>{const r=await takeStep(history,d,async s=>{const o=applyStep(now,s,d,at(200));now=o.workspace;return o;});assert.equal(r.error,undefined,String(r.error));};
 for(let i=0;i<2;i++){
  await take('undo');assert.deepEqual(bare(now),bare(w));assert.equal(readTaskLink(taskLink(w.id,FROM),now).taskId,FROM);
  await take('redo');assert.equal(find(now,FROM),undefined);assert.equal(mergedInto(now,FROM),TO);assert.equal(find(now,TO).context.split('From “').length,2);
 }
});
test('Undo keeps what was done since: a reply goes back with its conversation, a stopped timer’s time with the task, new work stays',()=>{
 const w=change(setup(),x=>startTimer(x,core,FROM,MAC,at(90))),{after,step:s}=step(w);
 const since=change(after,x=>{
  stopTimer(x,core,at(130));const t=find(x,TO);t.context+='\n\nInvented addition';t.tags.push('later');t.dependencies.push(OWN);t.dependencies=t.dependencies.filter(d=>d!==OWN);find(x,STEP).title='Invented step renamed';
  x.tasks.push({...newTask('Invented new step',TO,x),id:id(20)});
  x.messages.push({id:'a3',taskId:TO,author:'local',model:null,createdAt:at(120),text:'Invented reply',replyTo:'a2'},{id:'r2',taskId:TO,author:'local',model:null,createdAt:at(121),text:'Invented new',replyTo:null});
  x.threadsDone.push({taskId:TO,rootId:'a1',at:at(125),author:'local'});x.entries.push({id:'new',taskId:TO,start:at(140),end:at(141),source:'manual'});
 });
 const back=applyStep(since,s,'undo',at(200)).workspace;
 assert.deepEqual([minutes(back,FROM),minutes(back,TO)],[62,4]);
 assert.deepEqual(back.messages.filter(m=>m.taskId===FROM).map(m=>m.id),['a1','a2','b1','a3']);assert.deepEqual(back.messages.filter(m=>m.taskId===TO).map(m=>m.id),['r1','r2']);
 assert.equal(back.threadsDone.find(d=>d.rootId==='a1').taskId,FROM);
 assert.equal(find(back,TO).context,'Reply by email.\n\nInvented addition');assert.deepEqual(find(back,TO).tags,['email','paper','later']);
 assert.deepEqual([find(back,STEP).parent,find(back,STEP).title,find(back,id(20)).parent],[FROM,'Invented step renamed',TO]);
});

const older=(base,a,b)=>{const w=structuredClone(a),was=new Set([...base.messages.map(m=>m.id),...base.entries.map(e=>e.id)]);w.tasks.push(structuredClone(find(b,FROM)));w.messages.push(...b.messages.filter(m=>!was.has(m.id)));w.entries.push(...b.entries.filter(e=>!was.has(e.id)));declareFeatures(w);return validate(w);};
const meet=(base,a,b)=>{const [x,y]=[[a,b],[b,a]].map(([l,r])=>{const m=mergeWorkspaces(base,l,r,validate,undefined,[],[],NOW);assert.ok(m.workspace,m.cannot);return m.workspace;});return[x,y];};
const saying=(i,taskId,m,text='Invented words',replyTo=null)=>({id:i,taskId,author:'local',model:null,createdAt:at(m),text,replyTo});
test('one device merges while the other writes to the task: a message, time, a step, notes and a done mark all follow',()=>{
 const base=setup(),mac=merged(base),phone=change(base,x=>{
  x.messages.push(saying('p1',FROM,105),saying('p2',FROM,106,'Invented reply','a2'));x.entries.push({id:'phone',taskId:FROM,start:at(110),end:at(119),source:'focus',device:PHONE});
  x.tasks.push({...newTask('Invented phone step',FROM,x),id:id(30)});find(x,FROM).context='File the form. Then post it.';find(x,TO).tags.push('phone');
 });
 for(const w of meet(base,mac,phone)){
  assert.equal(find(w,FROM),undefined);assert.ok(w.messages.length===6&&w.messages.every(m=>m.taskId===TO));
  assert.equal(minutes(w,TO),34);assert.equal(all(w),all(phone),'no time lost, none doubled');
  assert.equal(find(w,id(30)).parent,TO);assert.ok(find(w,TO).context.includes('Then post it.')&&find(w,TO).context.startsWith('Reply by email.'));
  assert.ok(['email','paper','agent:claude','phone'].every(t=>find(w,TO).tags.includes(t)));assert.equal(mergedInto(w,FROM),TO);
 }
 const[x,y]=meet(base,mac,phone);assert.deepEqual([x.entries,x.messages,find(x,TO)],[y.entries,y.messages,find(y,TO)],'the same on either device');
});
test('a timer started, or stopped, on the other device meanwhile counts once, on the task merged into',()=>{
 const idle=setup(),started=change(idle,x=>startTimer(x,core,FROM,PHONE,at(105)));
 for(const w of meet(idle,merged(idle),started))assert.deepEqual([w.timer.taskId,find(w,FROM),minutes(w,TO,at(115))],[TO,undefined,35]);
 const base=change(idle,x=>startTimer(x,core,FROM,PHONE,at(90))),stopped=change(base,x=>stopTimer(x,core,at(110)));
 for(const w of meet(base,merged(base),stopped)){assert.equal(w.timer,null);assert.equal(w.entries.filter(e=>e.timerRun?.id===base.timer.run.id).length,1);assert.deepEqual([minutes(w,TO),all(w)],[45,45]);}
});
test('the other device typed on in the task merged into: the notes hold both',()=>{
 const base=setup(),phone=change(base,x=>{find(x,TO).context='Reply by email. Soon.';});
 for(const w of meet(base,merged(base),phone))assert.equal(find(w,TO).context,'Reply by email. Soon.\n\nFrom “Invented ownership”\nFile the form.');
});
test('both devices merge at once: the same two tasks, two into one, one into two, and each into the other',()=>{
 const base=setup();
 for(const w of meet(base,merged(base),merged(base,at(101)))){assert.equal(find(w,TO).context.split('From “').length,2);assert.equal(minutes(w,TO),25);assert.equal(find(w,FROM),undefined);}
 for(const w of meet(base,merged(base),merged(base,at(101),FIRST,TO))){assert.deepEqual([mergedInto(w,FROM),mergedInto(w,FIRST)],[TO,TO]);assert.ok(find(w,TO).context.includes('ownership')&&find(w,TO).context.includes('Invented first'));assert.equal(all(w),25);}
 for(const w of meet(base,merged(base),merged(base,at(101),FROM,AFTER))){assert.equal(mergedInto(w,FROM),AFTER,'the later');assert.deepEqual([minutes(w,TO),minutes(w,AFTER)],[3,22]);assert.ok(['a1','a2','b1'].every(m=>w.messages.find(x=>x.id===m).taskId===AFTER));assert.equal(find(w,STEP).parent,AFTER);}
 for(const w of meet(base,merged(base),merged(base,at(101),TO,FROM))){assert.equal(find(w,TO),undefined);assert.equal(mergedInto(w,TO),FROM);assert.equal(minutes(w,FROM),25);assert.equal(w.messages.length,4);assert.ok(w.messages.every(m=>m.taskId===FROM));}
 for(const w of meet(base,merged(base),merged(base,at(101),TO,AFTER))){assert.equal(mergedInto(w,FROM),AFTER);assert.equal(minutes(w,AFTER),25);assert.equal(w.tasks.length,base.tasks.length-2);}
});
test('the other device moved the target under the task, or deleted either: nothing is lost and the outline stands',()=>{
 const base=setup();
 for(const w of meet(base,merged(base),change(base,x=>{find(x,TO).parent=STEP;}))){assert.equal(find(w,FROM),undefined);assert.equal(minutes(w,TO),25);assert.ok(find(w,STEP));}
 for(const w of meet(base,merged(base),deleteTasks(base,TO))){assert.ok(find(w,TO));assert.equal(minutes(w,TO),22,'what came into it; its own time went with the deletion, as in any');}
 for(const w of meet(base,merged(base),deleteTasks(base,FROM))){assert.equal(find(w,FROM),undefined);assert.equal(all(w),25);assert.equal(w.messages.length,4);}
});
test('an Undo on one device while the other writes on: the task is back, and stays back',()=>{
 const base=setup(),{after,step:s}=step(base),undone=applyStep(after,s,'undo',at(200)).workspace,phone=change(after,x=>{x.messages.push(saying('p1',TO,150));x.entries.push({id:'phone',taskId:TO,start:at(150),end:at(151),source:'manual'});});
 for(const w of meet(after,undone,phone)){assert.deepEqual([minutes(w,FROM),minutes(w,TO)],[22,4]);assert.ok(find(w,FROM));assert.equal(mergedInto(w,FROM),FROM);assert.equal(find(w,STEP).parent,FROM);assert.equal(finishMerges(w),w,'and is not merged again');}
});
test('a device on the build before this brings the task back to add to it: the next device here finishes the merge, and sends it',()=>{
 const base=setup(),mac=merged(base),phone=change(base,x=>{x.messages.push(saying('p1',FROM,105));x.entries.push({id:'phone',taskId:FROM,start:at(110),end:at(119),source:'manual'});}),sent=older(base,mac,phone);
 assert.ok(find(sent,FROM));
 const current={workspace:mac,dirty:false,syncVersion:2,syncBound:true,generation:1,outgoing:null,base:{version:2,workspace:mac}},got=settleSync(current,current,{version:3,workspace:sent},true);
 assert.equal(got.dirty,true);assert.deepEqual(got.base.workspace,sent);validate(got.workspace);
 assert.equal(find(got.workspace,FROM),undefined);assert.equal(minutes(got.workspace,TO),34);assert.equal(got.workspace.messages.length,5);
 assert.equal(find(got.workspace,TO).context,find(mac,TO).context,'its notes are not written twice');
 assert.deepEqual(finishMerges(sent),got.workspace,'the same on every device');
 const quiet=settleSync(current,current,{version:3,workspace:mac},true);assert.equal(quiet.dirty,false);assert.equal(quiet.workspace,mac);
 const refused=change(sent,x=>{Object.assign(find(x,FROM),{agentAsk:{id:id(50),default:'Yes',order:1,estimateMinutes:1,remainingMinutes:1,reversible:true,blocking:false}});});
 assert.equal(finishMerges(refused),refused,'one that cannot follow stays, whole');
});
test('what an agent, Time&I or an email still sends to the merged task goes to the other, once',()=>{
 const w=merged(setup()),post={id:id(60),taskId:FROM,replyTo:null,text:'Invented answer',author:'Claude',model:'invented-model',createdAt:at(150)};
 const with1=withAgentPosts(w,[post],'owner');assert.equal(with1.messages.at(-1).taskId,TO);assert.equal(withAgentPosts(with1,[post],'owner'),null);assert.equal(postHome(w,[post])(post),TO);
 assert.ok(materialiseAgentTime(w,{id:id(61),task:FROM,start:at(1),end:at(2),agent:'claude'}));assert.equal(w.entries.at(-1).taskId,TO);
 const created={task_id:id(62),parent:FROM,title:'Invented agent step',next_action:'',notes:'',estimate_minutes:5,priority:2,assign:'owner',agent:'claude',created_at:at(1)};
 assert.ok(materialiseCreated(w,created));assert.equal(find(w,id(62)).parent,TO);assert.equal(materialiseCreated(w,{...created,task_id:FROM,parent:null}),false);
 assert.equal(addEmailTask(w,{...newTask('Invented email'),id:FROM}),false);
});
test('brought back from a saved copy, it is a task of its own again',()=>{
 const base=setup(),b=bringBack(merged(base),base).workspace;assert.ok(find(b,FROM));assert.equal(mergedInto(b,FROM),FROM);assert.equal(finishMerges(b),b);
});

const joined=()=>change(setup(),x=>{x.messages.push(saying('r2',TO,6));x.threadsDone.push({taskId:FROM,rootId:'a1',at:at(5),author:'local'});joinThreads(x,FROM,['a1','b1'],at(7));joinThreads(x,TO,['r1','r2'],at(8));});
const threads=(w,i)=>{const of=threadOf(find(w,i).joinedThreads);return[...new Set(['a1','b1','r1','r2'].map(of))].length;};
const undo=(w,s)=>applyStep(w,s,'undo',at(200)).workspace;
test('joined threads go with their conversations, beside the other task’s own, and Undo puts both back',()=>{
 const w=joined(),{after,step:s}=step(w);
 assert.deepEqual(find(after,TO).joinedThreads,{'r1\nr2':{on:true,at:at(8)},'a1\nb1':{on:true,at:at(7)}});assert.equal(threads(after,TO),2);
 assert.deepEqual(bare(undo(after,s)),bare(w));
 const plain=change(joined(),x=>{delete find(x,TO).joinedThreads;}),one=step(plain);assert.deepEqual(bare(undo(one.after,one.step)),bare(plain),'where the other had none');
 // Moved there and back since: what the task they are on says stands, split or joined.
 const stale=change(w,x=>setJoins(x,TO,['a1\nb1'],false,at(9))),two=step(stale);
 assert.deepEqual(find(two.after,TO).joinedThreads['a1\nb1'],{on:true,at:at(9)+1});assert.deepEqual(bare(undo(two.after,two.step)),bare(stale));
});
test('Undo after a split or a join since: those among the conversations that go back go with them, the rest stays',()=>{
 const{after,step:s}=step(joined()),back=undo(change(after,x=>{splitThread(x,TO,'a1',at(120));joinThreads(x,TO,['a1','r1'],at(121));x.messages.push(saying('r3',TO,122));joinThreads(x,TO,['r2','r3'],at(123));}),s);
 assert.deepEqual(find(back,FROM).joinedThreads,{'a1\nb1':{on:false,at:at(120)}});
 const of=threadOf(find(back,TO).joinedThreads);assert.equal(of('r1'),of('r2'));assert.equal(of('r2'),of('r3'));assert.notEqual(of('b1'),of('r1'));
});
test('two devices: threads joined or split on the merged task meanwhile follow, and those on both make one set',()=>{
 const base=joined(),more=change(base,x=>{x.messages.push(saying('c1',FROM,105));joinThreads(x,FROM,['a1','c1'],at(106));joinThreads(x,TO,['r1','r2'],at(107));});
 for(const w of meet(base,merged(base),more)){const of=threadOf(find(w,TO).joinedThreads);assert.equal(find(w,FROM),undefined);assert.equal(of('a1'),of('c1'));assert.equal(of('b1'),of('c1'));assert.equal(threads(w,TO),2);}
 for(const w of meet(base,merged(base),change(base,x=>splitThread(x,FROM,'a1',at(106)))))assert.equal(threads(w,TO),3,'the later, a split');
 for(const w of meet(base,merged(base),merged(base,at(101),FROM,AFTER)))assert.deepEqual(find(w,AFTER).joinedThreads,{'a1\nb1':{on:true,at:at(7)}},'merged into two: with the later');
 for(const w of meet(base,merged(base),merged(base,at(101),TO,FROM)))assert.equal(threads(w,FROM),2);
 const{after,step:s}=step(base);for(const w of meet(after,undo(after,s),change(after,x=>x.messages.push(saying('p1',TO,150)))))assert.deepEqual([threads(w,FROM),threads(w,TO)],[3,3],'an Undo reaches the other device');
});
test('the other device merges on a build that leaves joined threads behind: the next one takes them from the copy both held',()=>{
 const base=joined(),old=change(merged(base),x=>{delete find(x,TO).joinedThreads['a1\nb1'];}),current={workspace:base,dirty:false,syncVersion:2,syncBound:true,generation:1,outgoing:null,base:{version:2,workspace:base}};
 const got=settleSync(current,current,{version:3,workspace:old},true);assert.equal(got.dirty,true);validate(got.workspace);
 assert.deepEqual(find(got.workspace,TO).joinedThreads,find(merged(base),TO).joinedThreads);
 for(const w of meet(base,old,change(base,x=>x.messages.push(saying('p1',FROM,105)))))assert.equal(threads(w,TO),2);
 const again=settleSync({...current,workspace:got.workspace},{...current,workspace:got.workspace},{version:4,workspace:got.workspace},true);assert.equal(again.dirty,false,'once');
 // A split made there since is not undone.
 const split=change(merged(base),x=>splitThread(x,TO,'a1',at(110)));assert.equal(settleSync(current,current,{version:3,workspace:split},true).workspace,split);
});
test('a copy of a task in another workspace claims nothing merged there',()=>{
 assert.ok(addCopies(workspace('empty'),merged(setup())).tasks.every(t=>t.mergedFrom===undefined));
});
