process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const{isDecimalPriority,parsePriority,parseImportance,importanceNote,shownImportance,legacyPriority,compareDecimal,rankingTexts,crumbNotes,priorityRanks,valueRanks,rankOrder,rankDrop}=await import('../.test-output/decimal-priority.mjs');
const{setMessageDraft,submitMessageDraft}=await import('../.test-output/conversation.mjs');
const{workspace,newTask,validate,declareFeatures,upgradeWorkspace,workspaceFeatures,decimalPriorities}=await import('../.test-output/model.mjs');
const{defaultStrategy,validateStrategy,tierFor,allowanceFor}=await import('../.test-output/strategy.mjs');
const{materialiseCreated,materialiseAsk}=await import('../.test-output/agent-exchange.mjs');
const{addCopies}=await import('../.test-output/add-copies.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
// A fresh copy of My next task reading the given Strategy: each module copy reads the stored Strategy once, on first use,
// so each copy is used before the next Strategy is stored.
const navigation=async(name,strategy)=>{store.set('taskandeye-strategy-v1',JSON.stringify(strategy));return import(`../.test-output/priority-navigation.mjs?${name}`);};
const task=(title,priority,parent=null)=>Object.assign(newTask(title,parent?.id??null),{priority});
const decimal=tasks=>{const w=workspace('empty');w.priorityPolicy='decimal-v1';w.tasks=tasks;declareFeatures(w);validate(w);return w;};

test('a priority is one canonical decimal string, from 0 to under 10^24 with up to 24 places',()=>{
 for(const v of['0','1','2.5','0.001','10000000000000','9'.repeat(24),'0.'+'0'.repeat(23)+'1'])assert.equal(isDecimalPriority(v),true,v);
 for(const v of['01','1.0','1.','.5','+1','-1','1e3',' 1','',1,null,'1'.repeat(25),'0.'+'0'.repeat(24)+'1'])assert.equal(isDecimalPriority(v),false,String(v));
 assert.deepEqual(['2.50','007','.5',' 3 ','0.0','100','2,5',',75','3,'].map(parsePriority),['2.5','7','0.5','3','0','100','2.5','0.75','3'],'a lone decimal comma reads as a point');
 for(const v of['1e3','-1','abc','','.',',','1,000.5','1.000,5','1,2,3','1.2.3'])assert.equal(parsePriority(v),null,v);
 assert.ok(compareDecimal('10','9.99')>0);assert.ok(compareDecimal('0.5','1')<0);assert.equal(compareDecimal('2.5','2.5'),0);
});
test('importance takes a plain calculation: precedence, brackets, × and ÷, spaces',()=>{
 const v=t=>parseImportance(t)?.value;
 for(const [text,want] of [['2*3','6'],['2+3*4','14'],['(2+3)*4','20'],['10-4-3','3'],['100/10/5','2'],['2×3','6'],['12÷4','3'],['1/60','0.0166667'],['1/3','0.333333'],['2/3','0.666667'],[' 1 / 4 ','0.25'],['0.1+0.2','0.3'],['1.5*2','3'],['-(1)+2','1'],['+3','3'],['3--1','4'],['((2))','2'],['1/8000000','0.000000125'],['5-5','0'],['1234567.5/1','1234567.5'],['0.5/3','0.166667']])assert.equal(v(text),want,text);
 assert.equal(parseImportance('2.50').calculation,false,'a plain number is no calculation');assert.equal(parseImportance('2,5').value,'2.5');assert.equal(parseImportance('1/60').calculation,true);assert.equal(parseImportance('(2)').calculation,true);
 for(const text of ['1/0','1/(2-2)','0/0','3-5','-1','-(2*3)','1e3','abc','','  ','(',')','(1','1)','2**3','2*','*2','1++','1 2','1/','()','.','1..2','2x3','1,5+1','1/60 apples','99999999999999999999999999*10','1/100000000000000000000000000'])assert.equal(parseImportance(text),null,JSON.stringify(text));
 for(const text of ['1/60','2*3','1/3','7','0.1+0.2','1234567.5/1'])assert.ok(isDecimalPriority(parseImportance(text).value),text);
 assert.equal(parseImportance('-0').value,'0');
 assert.equal(importanceNote('1/60','0.0166667'),'Importance 1/60 = 0.0167 saved.');assert.equal(importanceNote('2*3','6'),'Importance 2*3 = 6 saved.');assert.equal(importanceNote('1/8','0.125'),'Importance 1/8 = 0.125 saved.');
});
test('a total importance is shown to four significant figures, trailing zeros trimmed, whole digits never cut',()=>{
 for(const [v,want] of [['1.000002','1'],['0.02000004','0.02'],['0.9999996','1'],['1.2345','1.235'],['0.0166667','0.01667'],['12.3456','12.35'],['1234.5','1235'],['12345.6','12346'],['100','100'],['10000000000000','10000000000000'],['0','0'],['2.5','2.5'],['0.000123456','0.0001235'],['9.9996','10']])assert.equal(shownImportance(v),want,v);
 const t=[task('Invented sixty','60')];t.push(task('Invented child','0.0166667',t[0]));
 assert.equal(crumbNotes(t,'multiplicative',t).total,' = 1','60 × 0.0166667 reads as 1');
 assert.equal(rankingTexts(t,'multiplicative')[1],'1.000002');
});
test('an agent task with a decimal priority waits on a device whose workspace has no decimal priorities yet',()=>{
 const w=workspace('empty'),parent=task('Invented project',2);w.tasks=[parent];const before=structuredClone(w),record={task_id:crypto.randomUUID(),parent:parent.id,title:'Invented decimal task',next_action:'',notes:'',estimate_minutes:5,priority:'2.5',assign:'owner',agent:'codex',created_at:1};
 assert.equal(materialiseCreated(w,record),false,'not added, so not refused and removed');assert.deepEqual(w,before);
 const converted=decimalPriorities(w);assert.equal(materialiseCreated(converted,record),true);assert.equal(converted.tasks.at(-1).priority,'2.5');
 declareFeatures(converted);validate(converted);
});
test('converting to decimal priorities refuses a stray value instead of renumbering it',()=>{
 for(const stray of['2.5','2',2.5,0,4]){const w=workspace('empty');w.tasks=[task('Now',1),task('Stray',stray)];const before=structuredClone(w);
  assert.throws(()=>decimalPriorities(w),/Invalid or duplicate task data/,String(stray));assert.deepEqual(w,before,'nothing converted');}
 const native=workspace('empty');native.priorityPolicy='native-numeric-v1';native.tasks=[task('Unset',1000000),task('Stray',1000001)];assert.throws(()=>decimalPriorities(native),/Invalid or duplicate task data/);
});
test('a decimal workspace requires its feature and holds only canonical strings',()=>{
 const w=decimal([task('Write the report','2.5')]);
 assert.equal(w.version,2);assert.ok(w.requiredFeatures.includes('decimal-priority-v1'));assert.deepEqual(workspaceFeatures(w),['decimal-priority-v1']);
 for(const bad of[2,'2.50','-1'])assert.throws(()=>validate({...w,tasks:[{...w.tasks[0],priority:bad}]}),/Invalid or duplicate task data/,String(bad));
 const legacy=workspace('empty');legacy.tasks=[task('Old','2')];assert.throws(()=>validate(legacy),/Invalid or duplicate task data/);
 const{requiredFeatures,...undeclared}=w;assert.throws(()=>validate({...undeclared,version:1}),/Decimal importances require workspace schema version 2/);
});
test('ranking values multiply exactly down the outline, or are each task’s own; ranks put the highest first',()=>{
 const family=task('Family','3'),step=task('Step','2',family),sub=task('Sub','0.5',step),work=task('Work','2'),wstep=task('Work step','3',work),loose=task('Loose','1'),zero=task('Zero','0'),under=task('Under zero','5',zero);
 const tasks=[family,step,sub,work,wstep,loose,zero,under];
 assert.deepEqual(rankingTexts(tasks,'multiplicative'),['3','6','3','2','6','1','0','0']);
 assert.deepEqual(rankingTexts(tasks,'absolute'),['3','2','0.5','2','3','1','0','5']);
 // Equal values rank by their own number, higher first: Work step (own 3) before Step (own 2); Family before Sub.
 assert.deepEqual(priorityRanks(tasks,'multiplicative'),[3,2,4,5,1,6,8,7]);
 // Equal own numbers share a rank.
 assert.deepEqual(priorityRanks([task('A','2'),task('B','2'),task('C','1')],'absolute'),[1,1,3]);
 // Exact, never floating point, and unbounded once multiplied.
 const tenth=task('Tenth','0.1'),three=task('Three','3',tenth);assert.equal(rankingTexts([tenth,three],'multiplicative')[1],'0.3');
 const big=task('Big','10000000000000'),bigger=task('Bigger','10000000000000',big);assert.equal(rankingTexts([big,bigger],'multiplicative')[1],'1'+'0'.repeat(26));
 // A 20,000-deep chain of 1s is iterative and stays 1.
 const chain=[task('Root','1')];for(let i=1;i<20000;i++)chain.push(task('Step '+i,'1',chain[i-1]));assert.equal(rankingTexts(chain,'multiplicative')[19999],'1');
});
test('Strategy keeps the ranking mode, multiplicative unless chosen, and budget tiers follow the value',()=>{
 assert.equal(defaultStrategy().priorityRanking,'multiplicative');
 const{priorityRanking,...older}=defaultStrategy();assert.equal(validateStrategy(older).priorityRanking,'multiplicative');
 assert.equal(validateStrategy({...defaultStrategy(),priorityRanking:'absolute'}).priorityRanking,'absolute');
 assert.throws(()=>validateStrategy({...defaultStrategy(),priorityRanking:'own'}),/Rank importances/);
 assert.deepEqual(['1000','3','2.5','2','1','0.9','0'].map(tierFor),['p1','p1','p2','p2','p3','none','none']);
 assert.deepEqual([1,2,3,1000000].map(tierFor),['p1','p2','p3','none'],'Now, Next and Later keep their tiers');
 assert.equal(allowanceFor('6',defaultStrategy()),10);
});
test('My next task ranks decimal priorities by the chosen mode, a schedule multiplying a context',async()=>{
 const project=task('Project','1'),x=task('Area X','4',project),x1=task('X step','1',x),y=task('Area Y','1',project),y1=task('Y step','3',y),z=task('Area Z','0',project),z1=task('Z step','5',z),home=task('Home','2'),h1=task('Home step','1',home);
 const w=decimal([project,x,x1,y,y1,z,z1,home,h1]),titles=(m,at=Date.UTC(2026,10,5,10))=>m.nextCandidates(core,w,[],at,0,0).map(c=>c.task.title);
 const multiplied=await navigation('multiplicative',defaultStrategy());assert.deepEqual(titles(multiplied),['X step','Y step','Home step','Z step']);
 const own=await navigation('absolute',{...defaultStrategy(),priorityRanking:'absolute'});assert.deepEqual(titles(own),['Z step','Y step','X step','Home step']);
 assert.equal(own.nextReasonText(own.nextCandidates(core,w,[],Date.UTC(2026,10,5,10),0,0)[0],Date.UTC(2026,10,5,10),'en-GB'),'Importance 5');
 // A schedule rule's Now multiplies Project's tasks by 1.5 (X step 6, Y step 4.5); Later halves them, so X step (2) ties Home step (2) and goes first in the outline, and Y step (1.5) follows.
 const scheduled=await navigation('scheduled',{...defaultStrategy(),schedule:[{taskId:project.id,weekdays:[0,1,2,3,4,5,6],from:0,to:24,effect:1}]});
 assert.deepEqual(titles(scheduled),['X step','Y step','Home step','Z step']);
 const later=await navigation('scheduled-later',{...defaultStrategy(),schedule:[{taskId:project.id,weekdays:[0,1,2,3,4,5,6],from:0,to:24,effect:3}]});
 assert.deepEqual(titles(later),['X step','Home step','Y step','Z step']);
 // Readiness reads the same workspace through the numeric selection ABI.
 const{analyze}=await import('../.test-output/core.mjs');assert.equal(analyze(core,w,0,Date.UTC(2026,10,5,10)).blockers.size,w.tasks.length);
 // A finished parent with the higher number is asked about first.
 x1.state='done';y1.state='done';assert.deepEqual(multiplied.finishedParents(w).map(t=>t.title),['Area X','Area Y']);
});
test('an answer he has not read, or one that needs him, comes before every task of its ranking value and after every higher one; urgent work and quick wins stay ahead',async()=>{
 const project=task('Invented project','1'),quick=task('Quick','0.1',project),due=task('Due','0.5',project),high=task('High','4',project),low=task('Low','1',project),area=task('Area','2',project),step=task('Answered step','1',area),even=task('Even','2',project),home=task('Home','3'),errand=task('Home step','1',home);
 const now=Date.UTC(2026,10,17,10);quick.estimate=1;due.hardDeadline=now-3600000;
 const w=decimal([project,quick,due,high,low,area,step,even,home,errand]);
 assert.deepEqual(valueRanks(w.tasks,'multiplicative'),[7,10,9,1,7,4,4,4,2,2],'the first rank at each ranking value');assert.deepEqual(valueRanks(w.tasks,'absolute'),[5,10,9,1,5,3,5,3,2,5]);
 setMessageDraft(w,step.id,'Invented question',null);const asked=submitMessageDraft(w,step.id,now-3000,'agent:claude');
 const reply={id:'r1',taskId:step.id,replyTo:asked.id,createdAt:now-2000,own:false,author:'Claude',text:'Invented answer'},talk=(extra={})=>({replies:[reply],marks:[],seen:{base:-Infinity,tasks:new Map()},...extra});
 const offered=(m,conversation,here=null)=>m.nextCandidates(core,w,[],now,0,2,new Set(),undefined,conversation,here);
 const titles=(m,conversation)=>offered(m,conversation).map(c=>c.task.title);
 // Multiplied, the answered step is worth 2 (its area's 2 times its own 1): before Even, also 2 but with the higher own number.
 const multiplied=await navigation('fresh-multiplicative',defaultStrategy());
 assert.deepEqual(titles(multiplied,talk({seen:{base:-Infinity,tasks:new Map([[step.id,now-1000]])}})),['Due','Quick','High','Home step','Even','Low','Answered step'],'read, a plain answer comes after everything else');
 assert.deepEqual(titles(multiplied,talk()),['Due','Quick','High','Home step','Answered step','Even','Low'],'unread: first at its Priority, never above High, Due or Quick');
 const needs={replies:[{...reply,needsYou:true}]},read={seen:{base:-Infinity,tasks:new Map([[step.id,now-1000]])}};
 assert.deepEqual(titles(multiplied,talk({...needs,...read})),['Due','Quick','High','Home step','Answered step','Even','Low'],'it needs him: still first at its Priority once read, until he answers');
 assert.deepEqual(titles(multiplied,talk({...needs,...read,passed:new Map([[step.id,now-2000]])})),['Due','Quick','High','Home step','Even','Answered step','Low'],'Next moved on from it in this page: its plain place');
 const own=await navigation('fresh-absolute',{...defaultStrategy(),priorityRanking:'absolute'});
 // By own number it is worth 1, but a question counts for the most it holds up, here its area's 2: before Even, also 2.
 assert.deepEqual(titles(own,talk({seen:{base:-Infinity,tasks:new Map([[step.id,now-1000]])},replies:[{...reply,needsYou:true}]})),['Due','Quick','High','Answered step','Even','Low','Home step']);
 // A plain answer has its own number only: before Low and Home step (1) and after Even (2).
 assert.deepEqual(titles(own,talk()),['Due','Quick','High','Even','Answered step','Low','Home step']);
 const fresh=offered(multiplied,talk()).find(c=>c.task.id===step.id);assert.deepEqual(fresh.answered,{agent:'Claude',live:false,seen:false,at:now-2000});
 assert.equal(multiplied.nextReasonText(fresh,now,'en-GB'),'Claude answered · Importance 1');
 assert.equal(multiplied.nextReasonText(offered(multiplied,talk({...needs,...read})).find(c=>c.task.id===step.id),now,'en-GB'),'Claude needs an answer: Invented answer · Importance 1');
 // Live: first among the non-urgent tasks, across contexts and whatever its value, until 30 minutes after it was set.
 const live=at=>talk({live:new Map([[step.id,at]])});
 assert.deepEqual(titles(multiplied,live(now-60000)),['Due','Quick','Answered step','High','Home step','Even','Low']);
 assert.equal(multiplied.nextReasonText(offered(multiplied,live(now-60000))[2],now,'en-GB'),'Claude answered · live');
 assert.deepEqual(titles(own,live(now-multiplied.LIVE_MS+1)),['Due','Quick','Answered step','High','Even','Low','Home step']);
 assert.deepEqual(titles(own,live(now-multiplied.LIVE_MS)),titles(own,talk()),'expired: back to a plain fresh answer');
 assert.deepEqual(titles(multiplied,talk({seen:{base:-Infinity,tasks:new Map([[step.id,now-1000]])},live:new Map([[step.id,now]])})),titles(multiplied,talk({seen:{base:-Infinity,tasks:new Map([[step.id,now-1000]])}})),'live brings nothing forward once the answer is seen');
 step.tags=['on:mac'];low.tags=['on:mac'];
 assert.deepEqual(offered(multiplied,talk(),['iphone']).map(c=>c.task.title),['Due','Quick','High','Home step','Even']);
 assert.deepEqual(offered(multiplied,live(now),['iphone']).map(c=>c.task.title),['Due','Quick','Answered step','High','Home step','Even']);
 for(const m of [multiplied,own])for(const conversation of [talk(),live(now),talk({seen:{base:-Infinity,tasks:new Map([[step.id,now]])}})]){
  const ids=new Set(offered(m,conversation,['iphone']).map(c=>c.task.id)),waits=m.nextWaits(core,w,[],now,0,new Set(),undefined,conversation,['iphone']);
  assert.deepEqual(w.tasks.filter(t=>!ids.has(t.id)).map(t=>t.id).sort(),[...waits.keys()].sort(),'every task left out has a wait, and no offered task has one');
 }
 assert.equal(multiplied.nextWaits(core,w,[],now,0,new Set(),undefined,talk({seen:{base:-Infinity,tasks:new Map([[step.id,now]])}}),['iphone']).get(step.id),'device','seen, not live: it waits for a Mac');
});
test('agent tasks and copies arrive with decimal priorities',()=>{
 const parent=task('Invented project','2'),w=decimal([parent]);
 for(const[priority,expected]of[[1,'3'],[2,'2'],[3,'1']]){const id=crypto.randomUUID();materialiseCreated(w,{task_id:id,parent:parent.id,title:'Invented '+priority,next_action:'',notes:'',estimate_minutes:5,priority,assign:'owner',agent:'codex',created_at:1});assert.equal(w.tasks.find(t=>t.id===id).priority,expected);}
 declareFeatures(w);validate(w);
 const old=workspace('empty');old.tasks=[task('Old Now',1),task('Old Later',3)];
 assert.deepEqual(addCopies(w,old).tasks.slice(-2).map(t=>t.priority),['3','1']);
 const legacy=workspace('empty');assert.deepEqual(addCopies(legacy,w).tasks.map(t=>t.priority).slice(0,1),[2],'out of decimal priorities a copy is Next');
});
test('an agent question under a priority 3 task ranks with it: 1 when multiplied, its parent\'s 3 by own number',()=>{
 for(const[mode,expected]of[['multiplicative','1'],['absolute','3']]){
  const parent=task('Invented agent task','3'),w=decimal([parent]),id=crypto.randomUUID();
  assert.equal(materialiseAsk(w,{ask_id:'ask-'+mode,task:parent.id,subtask_id:id,placed:'subtask',question:'Invented question?',default:'Yes',options:[],order:1,estimate_minutes:2,remaining_minutes:30,reversible:true,blocking:true,in_reply_to:null,agent:'codex',created_at:1,seen_at:null,answer:null,answered_by:null,answered_at:null,owner_answer:false},mode),true);
  const step=w.tasks.find(t=>t.id===id);assert.equal(step.priority,expected,mode);
  assert.equal(rankingTexts(w.tasks,mode)[w.tasks.indexOf(step)],'3',mode);
  declareFeatures(w);validate(w);
 }
});
test('the rank view orders open work by ranking value, then own number, then outline order',()=>{
 const p=task('Parent','3'),step=task('Step','1',p),later=task('Later','1'),earlier=task('Earlier','1'),zero=task('Zero','0');
 const tasks=[p,later,step,zero,earlier];later.parent=null;
 assert.deepEqual(rankOrder(tasks,'multiplicative').map(id=>tasks.find(t=>t.id===id).title),['Parent','Step','Later','Earlier','Zero']);
 assert.deepEqual(rankOrder(tasks,'absolute').map(id=>tasks.find(t=>t.id===id).title),['Parent','Step','Later','Earlier','Zero'],'own 1s fall back to outline order');
});
test('a rank view drop renumbers only the moved task, to the simplest number between its new neighbours',()=>{
 const named=list=>new Map(list.map(t=>[t.title,t])),drop=(list,mode,title,at)=>{const n=named(list),order=rankOrder(list,mode).filter(id=>id!==n.get(title).id);return Object.fromEntries([...rankDrop(list,mode,order,n.get(title).id,at)].map(([id,v])=>[list.find(t=>t.id===id).title,v]));};
 const flat=()=>[task('A','3'),task('B','2'),task('C','1'),task('M','1')];
 assert.deepEqual([0,1,2,3].map(at=>drop(flat(),'absolute','M',at)),[{M:'4'},{M:'2.5'},{M:'1.5'},{M:'0.5'}],'top: next whole number; bottom: between 0 and the last');
 assert.deepEqual(drop([task('A','10'),task('B','1'),task('M','0.5')],'absolute','M',1),{M:'5'},'fewest places, fewest digits, then nearest the middle (the lower of two)');
 assert.deepEqual(drop([task('A','1.25'),task('B','1.2'),task('M','1')],'absolute','M',1),{M:'1.22'});
 assert.deepEqual(drop([task('A','2'),task('B','0'),task('M','1')],'absolute','M',1),{},'already between them: nothing changes');
 assert.deepEqual(drop([task('A','2'),task('B','0'),task('C','0'),task('M','1')],'absolute','M',2),{M:'0'},'among tasks valued 0 it becomes 0');
 // Multiplicative: the moved task's number times its ancestors' lands between the neighbours.
 const p=task('P','3'),m=task('M','1',p);assert.deepEqual(drop([p,m,task('A','2'),task('B','1')],'multiplicative','M',2),{M:'0.5'},'0.5 x 3 = 1.5, between 2 and 1');
 // A tie (or no 24-place room) raises the tied tasks above the drop point to below the next higher one.
 assert.deepEqual(drop([task('A','1'),task('B','1'),task('C','1'),task('M','0.5')],'absolute','M',2),{A:'2',B:'2',M:'1.5'});
 assert.deepEqual(drop([task('H','3'),task('A','1'),task('B','1'),task('M','0.5')],'absolute','M',2),{A:'2',M:'1.5'},'raised to the simplest value below the next higher, 3');
 assert.deepEqual(drop([task('A','2.000000000000000000000001'),task('B','2'),task('M','1')],'absolute','M',1),{A:'3',M:'2.5'});
 assert.throws(()=>drop([task('A','999999999999999999999999'),task('M','1')],'absolute','M',0),/no room/);
 // A tied parent and child raise together: the child's number is worked out against its parent's raised one, so it
 // stays tied with its parent and below the next higher task (X), whatever order the tie lists them in.
 {const q=task('Q','4'),x=task('X','2.8'),p=task('P','2'),c=task('C','1',p),e=task('E','0.5',q),m=task('M','1');
  const list=[q,x,p,c,e,m],changes=drop(list,'multiplicative','M',4),after=list.map(t=>({...t,priority:changes[t.title]??t.priority}));
  assert.deepEqual(rankOrder(after,'multiplicative').map(id=>after.find(t=>t.id===id).title),['Q','X','P','C','M','E']);}
 {const g=task('G','4'),x=task('X','2.8'),p=task('P','0.5',g),c=task('C','1',p),e=task('E','0.5',g),m=task('M','1');
  const list=[g,x,p,c,e,m],changes=drop(list,'multiplicative','M',4),after=list.map(t=>({...t,priority:changes[t.title]??t.priority}));
  assert.deepEqual(rankOrder(after,'multiplicative').map(id=>after.find(t=>t.id===id).title),['G','X','C','P','M','E'],'a child that ties above its parent');}
 // A raised parent whose other step would pass the task above the tie is refused; a task the view leaves out does not count.
 {const x=task('X','2.8'),p=task('P','2'),k=task('K','1.3',p),e=task('E','2'),l=task('L','2'),m=task('M','1'),list=[x,p,k,e,l,m];
  const order=rankOrder(list,'multiplicative').filter(id=>id!==m.id);assert.deepEqual(order.map(id=>list.find(t=>t.id===id).title),['X','K','P','E','L']);
  assert.throws(()=>rankDrop(list,'multiplicative',order,m.id,4),/no room/,'raising P to 2.3 would put K (1.3) at 2.99, above X');
  assert.deepEqual(Object.fromEntries([...rankDrop(list,'multiplicative',order.filter(id=>id!==k.id),m.id,3)].map(([id,v])=>[list.find(t=>t.id===id).title,v])),{P:'2.4',E:'2.4',M:'2.2'});}
 const z=task('Z','0');assert.throws(()=>drop([z,task('M','1',z),task('A','1')],'multiplicative','M',0),/under an importance 0 task/);
});
test('when ranks multiply, a dragged parent lands where it is dropped, its steps are not its neighbours, and a refusal says why',()=>{
 // Home > Garden > Weed beds 2.5, Home > Kitchen > Fix tap 3.75, Work > Report 10: ranked Report, Fix tap, Weed beds, Home, Garden, Kitchen, Work.
 const tree=()=>{const home=task('Home','1'),garden=task('Garden','1',home),kitchen=task('Kitchen','1',home),work=task('Work','1');
  return [home,garden,task('Weed beds','2.5',garden),kitchen,task('Fix tap','3.75',kitchen),work,task('Report','10',work)];};
 const titled=(list,ids)=>ids.map(id=>list.find(t=>t.id===id).title);
 const drop=(list,title,at)=>{const m=list.find(t=>t.title===title),order=rankOrder(list,'multiplicative').filter(id=>id!==m.id),changes=rankDrop(list,'multiplicative',order,m.id,at);
  const after=list.map(t=>({...t,priority:changes.get(t.id)??t.priority}));return{changes:Object.fromEntries([...changes].map(([id,v])=>[list.find(t=>t.id===id).title,v])),order:titled(after,rankOrder(after,'multiplicative'))};};
 {const list=tree();assert.deepEqual(titled(list,rankOrder(list,'multiplicative')),['Report','Fix tap','Weed beds','Home','Garden','Kitchen','Work']);}
 assert.deepEqual(drop(tree(),'Home',3),{changes:{Home:'2'},order:['Report','Fix tap','Weed beds','Home','Garden','Kitchen','Work']},'between Weed beds and Garden, its own steps; 2 keeps Fix tap (7.5) and Weed beds (5) under Report');
 assert.deepEqual(drop(tree(),'Kitchen',3),{changes:{Kitchen:'2'},order:['Report','Fix tap','Weed beds','Kitchen','Home','Garden','Work']},'between Weed beds and Home, below its own step');
 assert.deepEqual(drop(tree(),'Home',6).changes,{Home:'0.5'},'to the bottom, below Work');
 assert.throws(()=>drop(tree(),'Home',1),{message:'“Fix tap” is inside “Home” and importances multiply, so it always ranks above “Home”. Drop “Home” below “Weed beds”.'},'between Report and Fix tap');
 assert.throws(()=>drop(tree(),'Kitchen',0),{message:'“Fix tap” is inside “Kitchen” and importances multiply, so it always ranks above “Kitchen”. Drop “Kitchen” below “Fix tap”.'},'to the top: Fix tap would jump above it');
 const p=task('P','3'),half=task('Half','0.5',p),list=[p,half,task('A','2'),task('B','1')];
 assert.throws(()=>drop(list,'P',3),{message:'“Half” is inside “P” and importances multiply, so it always ranks below “P”. Drop “P” above “Half”.'});
 const alpha=task('Alpha','3'),step=task('Step','1',alpha),flat=[alpha,step,task('Beta','2'),task('Gamma','1')];
 assert.throws(()=>drop(flat,'Alpha',1),{message:'“Alpha” can only go below “Step”, which is inside it, with an importance under 1. Drop “Alpha” below “Gamma”.'},'a step at 1 times ties, and only its own number puts it above');
 assert.deepEqual(drop(flat,'Alpha',3),{changes:{Alpha:'0.5'},order:['Beta','Gamma','Step','Alpha']},'below Gamma, under 1, its step goes first');
});
test('a rank view drop is one priority edit that validates in a decimal workspace',async()=>{
 const{applyRankDrop}=await import('../.test-output/outline-moves.mjs');
 const a=task('A','2'),b=task('B','1'),w=decimal([a,b]);
 const next=applyRankDrop(w,new Map([[b.id,'3']]));assert.deepEqual(next.tasks.map(t=>t.priority),['2','3']);validate(next);
 assert.equal(applyRankDrop(w,new Map()),null);assert.deepEqual(w.tasks.map(t=>t.priority),['2','1'],'the input is untouched');
});
test('Rescale Subtasks spreads each group of siblings around its average, which becomes 1, between 0.5 and 1.5',async()=>{
 const{rescaleSubtasks}=await import('../.test-output/decimal-priority.mjs');
 const t=(id,parent,priority,state='open')=>({id,parent,priority,state}),open=x=>x.state==='open'||x.state==='blocked';
 const got=(list,root,counts)=>Object.fromEntries(rescaleSubtasks(list,root,counts));
 // 3, 2, 1.5, 1: average 1.875, the furthest (3) lands on 1.5 and the rest keep their order and spacing.
 assert.deepEqual(got([t('p',null,'5'),t('a','p','3'),t('b','p','2'),t('c','p','1.5'),t('d','p','1')],'p'),{a:'1.5',b:'1.06',c:'0.83',d:'0.61'},'the task itself keeps its number');
 // The lowest is furthest from the average: it lands on 0.5.
 assert.deepEqual(got([t('p',null,'1'),t('a','p','4'),t('b','p','4'),t('c','p','1')],'p'),{a:'1.25',b:'1.25',c:'0.5'});
 assert.deepEqual(got([t('p',null,'1'),t('a','p','3'),t('b','p','3')],'p'),{a:'1',b:'1'},'a group all alike becomes 1');
 assert.deepEqual(got([t('p',null,'1'),t('a','p','7')],'p'),{a:'1'},'a group of one becomes 1');
 assert.deepEqual(got([t('p',null,'1'),t('a','p','1.5'),t('b','p','0.5')],'p'),{},'already average 1 from 0.5 to 1.5: nothing changes');
 // Every level under the task is its own group; tasks elsewhere are untouched.
 assert.deepEqual(got([t('p',null,'2'),t('a','p','2'),t('b','p','1'),t('a1','a','10'),t('a2','a','20'),t('q',null,'9'),t('q1','q','9')],'p'),{a:'1.5',b:'0.5',a1:'0.5',a2:'1.5'});
 // Done tasks and tasks at 0 neither count nor change.
 assert.deepEqual(got([t('p',null,'1'),t('a','p','3'),t('b','p','1'),t('z','p','0'),t('x','p','50','done')],'p',open),{a:'1.5',b:'0.5'});
 // Numbers too close for two places keep apart with more.
 const close=got([t('p',null,'1'),t('a','p','100'),t('b','p','1.001'),t('c','p','1')],'p');
 assert.equal(close.a,'1.5');assert.notEqual(close.b,close.c);assert.ok(Number(close.b)>Number(close.c));
 assert.deepEqual(got([t('p',null,'1')],'p'),{},'no subtasks');
 assert.throws(()=>got([t('p',null,'1'),t('a','p','1000'),t('b','p','1'),t('c','p','1.0000000000001')],'p'),/too close together/,'never makes two different importances equal');
});
test('breadcrumb notes mark each level not at 1, total what Next ranks by, and only own importance when ranking by own number',()=>{
 const t=(id,parent,priority)=>({id,parent,priority}),a=t('a',null,'2'),b=t('b','a','1'),c=t('c','b','2.5'),d=t('d','c','4'),other=t('o',null,'7'),tasks=[other,a,b,c,d];
 assert.deepEqual(crumbNotes(tasks,'multiplicative',[a,b,c,d]),{marks:[' ×2','',' ×2.5',' ×4'],total:' = 20'});
 assert.equal(crumbNotes(tasks,'multiplicative',[a,b,c,d]).total,` = ${rankingTexts(tasks,'multiplicative')[4]}`,'the ranking value Next uses');
 assert.deepEqual(crumbNotes(tasks,'multiplicative',[a,b]),{marks:[' ×2',''],total:' = 2'});
 assert.deepEqual(crumbNotes([t('x',null,'1'),t('y','x','1')],'multiplicative',[t('x',null,'1'),t('y','x','1')]),{marks:['',''],total:''},'all at 1 shows nothing');
 const big=t('big',null,'10000000000000'),bigger=t('bigger','big','10000000000000');
 assert.deepEqual(crumbNotes([big,bigger],'multiplicative',[big,bigger]),{marks:[' ×10000000000000',' ×10000000000000'],total:' = 1'+'0'.repeat(26)});
 assert.deepEqual(crumbNotes(tasks,'absolute',[a,b,c,d]),{marks:['','','',''],total:' · 4'});
 assert.deepEqual(crumbNotes(tasks,'absolute',[a,b,c]),{marks:['','',''],total:' · 2.5'});
 assert.deepEqual(crumbNotes(tasks,'absolute',[a,b]),{marks:['',''],total:''},'own importance at 1 shows nothing');
 assert.deepEqual(crumbNotes(tasks,'multiplicative',[]),{marks:[],total:''});
 const root=t('r',null,'1'),only=t('l','r','2.5');
 assert.deepEqual(crumbNotes([root,only],'multiplicative',[root,only]),{marks:['',' ×2.5'],total:' = 2.5'},'only the task differs: still its × and the =');
 assert.deepEqual(crumbNotes([root,only],'absolute',[root,only]),{marks:['',''],total:' · 2.5'},'own number: never × or =');
});
