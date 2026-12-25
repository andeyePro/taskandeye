process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const{workspace,newTask,validate,declareFeatures}=await import('../.test-output/model.mjs');
const{defaultStrategy,validateStrategy,loadStrategy}=await import('../.test-output/strategy.mjs');
const{workingTime,priorityOf,slacks,orderOffers}=await import('../.test-output/urgency.mjs');
const{setMessageDraft,submitMessageDraft}=await import('../.test-output/conversation.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
// A fresh copy of Next reading the given Strategy (each module copy reads it once).
// These tests judge slack as it is, so they start with no start-early margin; the margin's own rush is in next-choice.test.mjs.
const base={...defaultStrategy(),deadlineMargin:0},navigation=async(name,strategy=base)=>{store.set('taskandeye-strategy-v1',JSON.stringify(strategy));return import(`../.test-output/priority-navigation.mjs?${name}`);};
const task=(title,priority,parent=null,extra={})=>Object.assign(newTask(title,parent?.id??null),{priority},extra);
// Every top-level task is a context, ranked before Priority, so tasks compared by Priority share one.
const project=()=>task('Project','1');
const decimal=tasks=>{const w=workspace('empty');w.priorityPolicy='decimal-v1';w.tasks=tasks;declareFeatures(w);validate(w);return w;};
const H=3600000,M=60000,day=(d,h,m=0)=>new Date(2026,10,d,h,m).getTime();
const wed=day(18,10),weekdays=[{weekdays:[1,2,3,4,5],from:9,to:17}];
// Next keeps what it judged for the last workspace object it saw, as the app replaces the workspace on every change; these tests
// change tasks in place, so each call gets a copy.
const offer=(m,w,now=wed,quick=2,conversation,unkept=new Set())=>m.nextCandidates(core,structuredClone(w),[],now,0,quick,unkept,undefined,conversation,null);
const over=(m,w,conversation,unkept=new Set())=>m.nextOverload(structuredClone(w),wed,unkept,conversation);
const titles=(m,w,now,quick,conversation)=>offer(m,w,now,quick,conversation).map(c=>c.task.title);
const reasons=(m,w,now=wed,quick=2)=>Object.fromEntries(offer(m,w,now,quick).map(c=>[c.task.title,m.nextReasonText(c,now,'en-GB')]));
// Every task left out has a wait and no offered task has one.
const consistent=(m,w,now=wed,conversation)=>{const ids=new Set(offer(m,w,now,0,conversation).map(c=>c.task.id));assert.deepEqual(w.tasks.filter(t=>!ids.has(t.id)).map(t=>t.id).sort(),[...m.nextWaits(core,w,[],now,0,new Set(),undefined,conversation,null).keys()].sort());};

test('working time counts only working hours, across a weekend, past midnight and a clock change',()=>{
 const fri=day(20,16);assert.equal(workingTime(weekdays,fri)(day(23,10)),120,'Friday 16 to 17, then Monday 9 to 10');
 assert.equal(workingTime(weekdays,fri)(fri),0);assert.equal(workingTime(weekdays,day(21,12))(day(22,23)),0,'nothing at the weekend');
 const late=[{weekdays:[0,1,2,3,4,5,6],from:22,to:2}];assert.equal(workingTime(late,day(17,23))(day(18,1,30)),150,'22:00 to 02:00 runs past midnight');
 assert.equal(workingTime([{weekdays:[5],from:22,to:2}],day(21,0,30))(day(21,3)),90,'Friday night’s hours run into Saturday morning');
 const all=[{weekdays:[0,1,2,3,4,5,6],from:0,to:24}];
 assert.equal(workingTime(all,new Date(2026,9,24,12).getTime())(new Date(2026,9,26).getTime()),37*60,'the day the clocks go back has 25 hours');
 assert.equal(workingTime(all,new Date(2026,2,29).getTime())(new Date(2026,2,30).getTime()),23*60,'the day they go forward has 23');
 assert.equal(workingTime([{weekdays:[0],from:1,to:3}],new Date(2026,9,25).getTime())(new Date(2026,9,26).getTime()),180,'01:00 to 03:00 lasts three hours when 01:00 comes twice');
 assert.equal(workingTime(all,wed)(wed+3*366*24*H),366*24*60,'capped at 366 days');
 const two=[{weekdays:[0,1,2,3,4,5,6],from:11,to:17},{weekdays:[0,1,2,3,4,5,6],from:21,to:23}];
 assert.equal(workingTime(two,wed)(day(19,12)),(6+2+1)*60,'Wednesday 11-17 and 21-23, Thursday 11-12');
 assert.equal(workingTime([...two,{weekdays:[3],from:12,to:22}],wed)(day(19,0)),(12-11+22-12+1)*60,'Wednesday 11:00 to 23:00 once');
 assert.equal(workingTime([two[0],two[0]],wed)(day(18,17)),6*60,'the same range twice counts once');
});
test('Priority compares exactly at Urgency 1 and 1000, whatever the size of the Importance',()=>{
 const over={urgency:1000};
 assert.equal(priorityOf(1n,over),priorityOf(1000n,null),'1 out of time is exactly 1000 with no deadline');
 assert.ok(priorityOf(10n**22n+1n,null)>priorityOf(10n**22n,null),'beyond floating point');
 assert.ok(priorityOf(2n,{urgency:39.2})<priorityOf(79n,null)&&priorityOf(2n,{urgency:39.2})>priorityOf(78n,null));
});
const eight=[{weekdays:[1,2,3,4,5],from:9,to:17}],nine=day(18,9);
const urgency=(due,estimate,hours=eight,extra={})=>slacks(decimal([task('Dated','1',null,{due,estimate,...extra})]),nine,hours,new Map(),new Set(),t=>t.estimateDuration==='PT0S'?0:t.estimate,0)(0).urgency;
test('Urgency climbs from 1 to 1000 as the working time left runs out, and never above',()=>{
 const near=(value,expected,digits,what)=>assert.equal(value.toFixed(digits),expected.toFixed(digits),what);
 assert.equal(urgency(nine,30),1000,'none left');near(urgency(day(18,11),30),355,0,'2 h');near(urgency(day(18,13),30),133,0,'4 h');
 near(urgency(day(18,17),30),39,0,'one day');near(urgency(day(19,17),30),11.5,1,'two days');near(urgency(day(24,17),30),3.4,1,'a week');
 near(urgency(new Date(2026,11,1,17).getTime(),30),1.9,1,'two weeks');near(urgency(new Date(2026,11,17,11).getTime(),30),1.4,1,'170 h');
 near(urgency(day(24,17),1200),56,0,'20 h of work, a week');near(urgency(new Date(2026,11,1,17).getTime(),1200),9,0,'20 h of work, two weeks');
 assert.deepEqual([urgency(day(18,9,30),30),urgency(day(18,9,20),30),urgency(nine-H,30),urgency(nine-90*24*H,6000)],[1000,1000,1000,1000],'just fits, no longer fits, overdue, long overdue');
 let last=1001;for(let m=0;m<=12*60;m++){const u=urgency(nine+m*M,30);assert.ok(u<=last&&u>=1&&u<=1000);last=u;}
 // No hours chosen: no working time, so a deadline is out of time and nothing divides by zero.
 assert.equal(urgency(day(24,17),30,[]),1000);
 near(urgency(day(18,17),60,eight,{estimateDuration:'PT0S'}),31.6,1,'no estimate');
});
test('the start-early margin brings the most Urgency forward by the margin; of several deadlines the largest counts, the earliest on a tie',()=>{
 const of=(tasks,i,margin)=>slacks(decimal(tasks),nine,eight,new Map(),new Set(),t=>t.estimate,margin)(i);
 const one=[task('Dated','1',null,{due:day(18,10),estimate:30})];
 assert.deepEqual([of(one,0,0).urgency<1000,of(one,0,30).urgency,of(one,0,'auto').urgency],[true,1000,1000]);
 const top=task('Top','1',null,{due:day(18,12),estimate:15}),step=task('Step','1',top,{due:day(18,17),estimate:30});
 assert.equal(of([top,step],1,0).from?.title,'Top');
 top.due=nine-2*H;step.due=nine-H;assert.equal(of([top,step],1,0).at,nine-2*H,'both 1000: the earlier');
 top.due=nine-H;step.due=nine-2*H;assert.equal(of([top,step],1,0).at,nine-2*H);
});
test('a hundred overdue tasks go by Importance, not by who is latest',async()=>{
 const m=await navigation('hundred',{...base,workingHours:eight}),importances=Array.from({length:100},(_,i)=>i?String(i*10+10):'0.1');
 // Listed out of order, and the less important the longer overdue.
 const tasks=importances.map((v,i)=>task('Overdue '+v,v,null,{due:nine-(200-i)*H,estimate:30})).sort((a,b)=>a.title.slice(-2)<b.title.slice(-2)?-1:1);
 const list=offer(m,decimal(tasks),nine);assert.equal(list.length,100);
 assert.deepEqual(list.map(c=>c.task.priority),[...importances].reverse());assert.ok(list.every(c=>c.urgency===1000));
});
test('Priority alone decides: 0.1 overdue comes after 1000 with no deadline, and 100 overdue before it',async()=>{
 const m=await navigation('no-jump',{...base,workingHours:eight}),late={due:nine-H,estimate:30};
 assert.deepEqual(titles(m,decimal([task('Tiny late','0.1',null,late),task('Big','1000'),task('Late','100',null,late)]),nine),['Late','Big','Tiny late']);
 // Equal Priority, 1 x 1000 and 1000 x 1: the one with a time to finish by, then the earlier.
 assert.deepEqual(titles(m,decimal([task('Free','1000'),task('Later','1',null,late),task('Earlier','1',null,{...late,due:nine-2*H})]),nine),['Earlier','Later','Free']);
});
test('800, 900 and 1000 with no deadline: Importance 100 overtakes them about two working days before a half-hour task is due',async()=>{
 const m=await navigation('overtakes',{...base,workingHours:eight}),dated=task('Dated','100',null,{estimate:30}),w=decimal([task('A','800'),task('B','900'),task('C','1000'),dated]);
 const place=due=>{dated.due=due;return titles(m,w,nine).indexOf('Dated');};
 assert.equal(place(day(24,17)),3,'a week: last');assert.equal(place(day(20,17)),3,'three days: 627');
 assert.equal(place(day(20,11)),1,'two days and two hours: 956, after 1000 only');assert.equal(place(day(19,17)),0,'two days to spare: 1149, first');assert.equal(place(day(18,11)),0);
});
test('quick wins and a live answer go early, but never ahead of the out-of-time work at the top; the order holds however the list starts',()=>{
 const o=(title,importance,extra={})=>[title,{importance:BigInt(importance),own:BigInt(importance),urgency:1,finish:Infinity,quick:false,off:false,blocking:false,answered:false,live:false,delegated:false,outline:0,...extra}];
 const late={urgency:1000,finish:1},rows=[o('late 9',9,late),o('late 5',5,late),o('plain 4000',4000),o('late 1',1,late),o('quick',2,{quick:true}),o('quick late',1,{...late,finish:2,quick:true}),o('live',3,{live:true}),o('plain 7',7),o('off',50,{off:true}),o('off late',2,{...late,off:true}),o('zero late',0,late),o('delegated late',99,{...late,delegated:true})].map(([t,x],i)=>[t,{...x,outline:i,priority:priorityOf(x.importance,x)}]);
 const expected=[['late 9','lead'],['late 5','lead'],['quick late','quick'],['quick','quick'],['live','live'],['plain 4000','rest'],['off late','rest'],['late 1','rest'],['plain 7','rest'],['off','rest'],['zero late','rest'],['delegated late','last']];
 let seed=3;for(let k=0;k<200;k++){const mixed=rows.map(r=>[(seed=(seed*1103515245+12345)%2147483648),r]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);assert.deepEqual(orderOffers(mixed),expected);}
});
test('the ⓘ, the trail, its tooltip and the flag show one Priority, and no figure is infinite',async()=>{
 const m=await navigation('figures',{...base,workingHours:eight}),dated=task('Dated','2',null,{due:day(18,17),estimate:30}),w=decimal([dated]);
 const all=()=>{const f=m.priorityFactors(structuredClone(w),dated.id,nine);return[m.priorityWhy(offer(m,w,nine)[0]),m.urgencyFigures(f),m.priorityFigures(f),m.flagFigure(f),m.urgencyTip(f),m.priorityTip(f)];};
 assert.deepEqual(all(),['Importance 2 × Urgency 39 = Priority 78','39','78','78','Urgency ×39: about a working day left. It rises to ×1000 as time runs out.','Priority 78: schedule 1 × importance 2 × urgency 39']);
 dated.due=nine-H;assert.deepEqual(all(),['Importance 2 × Urgency 1000 = Priority 2000','1000','2000','2k','Urgency ×1000, the most it can be: its deadline has passed.','Priority 2000: schedule 1 × importance 2 × urgency 1000']);
 const tip=due=>{dated.due=due;return all()[4];};
 assert.equal(tip(day(18,9,20)),'Urgency ×1000, the most it can be: no time to spare before its deadline.');assert.equal(tip(day(18,9,45)),'Urgency ×821: 45 min left. It rises to ×1000 as time runs out.');
 assert.equal(tip(day(18,11)),'Urgency ×355: about 2 h left. It rises to ×1000 as time runs out.');assert.equal(tip(day(24,17)),'Urgency ×3.4: about 5 working days left. It rises to ×1000 as time runs out.');
 dated.due=day(18,9,31);assert.deepEqual(all().slice(1,3),['986.6','1973']);
});
test('a Priority reads as one sum: the schedule where it is not 1, the importance, the urgency; Off says so',async()=>{
 const{sumText,sumTerms}=await navigation('sum text'),f={importance:'3',status:1,urgency:1.2,priority:3.6};
 assert.equal(sumText(f),'3 × 1.2 = 3.6');assert.equal(sumText({...f,status:1.5,priority:5.4}),'1.5 × 3 × 1.2 = 5.4');
 assert.deepEqual(sumTerms({...f,status:1.5,priority:5.4}).map(t=>t.name),['Schedule','Importance','Urgency']);
 assert.equal(sumText({...f,urgency:1,priority:3,rule:{context:{title:'Invented'},rule:{effect:'off'}}}),'3 × 1 = 3 · Off');
});
test('the sum on screen comes out right: importance × status × urgency, as shown, is the Priority shown, over a range of each',async()=>{
 const m=await navigation('sums',{...base,workingHours:eight}),said=(n,u)=>u===1?String(Number(n.toPrecision(4))):n<9.95?String(Number(n.toPrecision(2))):String(Number(Math.round(n).toPrecision(4)));
 assert.deepEqual(m.shownSum('30',1,11.9666),{importance:'30',urgency:'11.97',priority:'359'},'as in the picture that said 30 × 12');
 assert.deepEqual(m.shownSum('2',1,39.1),{importance:'2',urgency:'39',priority:'78'},'a whole number that already works stays whole');
 assert.deepEqual(m.shownSum('2',1,999.97),{importance:'2',urgency:'999.97',priority:'2000'},'never 1000 before it is all of it');
 assert.deepEqual(m.shownSum('1'+'0'.repeat(26),1,1),{importance:'1'+'0'.repeat(26),urgency:'1',priority:'1'+'0'.repeat(26)},'a huge one in full');
 assert.doesNotThrow(()=>m.priorityWhy({task:{},reason:'priority',importance:{m:10n**26n,s:0},urgency:1}));
 let seed=7;const next=()=>(seed=seed*16807%2147483647)/2147483647,importances=['0','0.0166667','0.3','0.85','1','2','3','7.5','9.99','30','31.4159265','123.456789','696.15','4000','12345.678'];
 for(const importance of importances)for(const status of [1,1.5,.5])for(let k=0;k<400;k++){
  const urgency=k===0?1:k===1?1000:k<40?1+next()/5:Math.exp(next()*Math.log(1000)),sum=m.shownSum(importance,status,urgency),why=JSON.stringify({importance,status,urgency,sum}),u=Number(sum.urgency);
  if(status===1&&urgency===1){assert.equal(sum.priority,sum.importance,why);continue;}
  assert.equal(sum.priority,said(Number(importance)*status*urgency,urgency),'the Priority is the real one: '+why);
  assert.equal(said(Number(sum.importance)*status*u,urgency),sum.priority,'in the flag, by the Importance shown: '+why);assert.equal(said(Number(importance)*status*u,urgency),sum.priority,'in the trail, by each level: '+why);
  assert.ok(Math.abs(u-urgency)<=1&&(u<1000||urgency===1000),why);
  if(urgency>=9.95&&urgency<999.5&&sum.urgency.includes('.')){const whole=Math.round(urgency);assert.ok([sum.importance,importance].some(i=>said(Number(i)*status*whole,urgency)!==sum.priority)||sum.importance!==String(Number(Number(importance).toPrecision(4))),'decimals only where a whole number does not do: '+why);}
 }
});
test('a deadline with no estimate is never guessed: its own work counts as nothing, its Urgency still rises, and Next asks for an estimate',async()=>{
 const m=await navigation('unknown'),p=project(),call=task('Call','1',p,{due:day(18,10,30),estimate:60,estimateDuration:'PT0S'}),high=task('High','2',p),tiny=task('Tiny','1',p,{estimate:1}),w=decimal([p,high,tiny,call]);
 // Due in half an hour with its work unknown: Urgency 787, before 2, with the core's words; not out of time, so after the quick win.
 assert.deepEqual(titles(m,w),['Tiny','Call','High']);assert.equal(reasons(m,w).Call,'Due today 10:30');
 call.due=day(20,17);assert.deepEqual(titles(m,w),['Tiny','Call','High'],'days ahead: Urgency 7.2');assert.equal(reasons(m,w).Call,'Importance 1');
 // Under a deadline above, unknown work counts as nothing: 15 min (Launch) + 60 min (Known step).
 const launch=task('Launch','1',null,{due:day(20,17)}),known=task('Known step','1',launch,{estimate:60}),guess=task('Unknown step','1',launch,{estimate:60,estimateDuration:'PT0S'}),v=decimal([launch,known,guess]);
 assert.equal(reasons(m,v)['Known step'],'Due Fri 17:00, from Launch · 1 h 15 min of work, 35 h of working time left');assert.equal(reasons(m,v)['Unknown step'],'Importance 1');
 // The quiet notice: open, kept, not delegated, a deadline (its own or above it) still ahead; earliest first.
 const past=task('Past','1',null,{due:wed-H,estimate:60,estimateDuration:'PT0S'}),done=task('Done','1',null,{due:day(19,9),estimate:60,estimateDuration:'PT0S',state:'done'}),added=task('Added','1',null,{due:day(19,9),estimate:60,estimateDuration:'PT0S'});
 const u=decimal([launch,known,guess,past,done,added,p,high,tiny,call]);
 assert.deepEqual(m.nextUnestimated(structuredClone(u),wed,new Set([added.id])).map(t=>t.title),['Unknown step','Call']);
 assert.deepEqual(m.nextUnestimated(structuredClone(u),wed).map(t=>t.title),['Added','Unknown step','Call']);
 assert.deepEqual(m.unestimatedText(3),['3 tasks','with deadlines have no estimate. Estimate them so Next can protect the deadlines.']);
 assert.deepEqual(m.unestimatedText(1),['1 task','with a deadline has no estimate. Estimate it so Next can protect the deadline.']);
 const legacy=workspace('empty');legacy.tasks=[Object.assign(newTask('Legacy'),{due:day(19,9),estimate:60,estimateDuration:'PT0S'})];assert.deepEqual(m.nextUnestimated(legacy,wed),[],'only decimal workspaces');
});test('a task takes the largest Urgency of its own deadline, those above it and a hard deadline that needs it',async()=>{
 const m=await navigation('largest'),launch=task('Launch','1',null,{due:day(20,17)}),s1=task('Step one','1',launch,{estimate:600,due:day(21,22)}),s2=task('Step two','1',launch,{estimate:600});
 const submit=task('Submit','1',null,{hardDeadline:day(19,12),estimate:240}),gather=task('Gather data','1',null,{estimate:60,due:day(21,22)});submit.dependencies=[gather.id];
 const w=decimal([launch,s1,s2,submit,gather]),r=reasons(m,w);
 // Launch's deadline leaves 35 h for 20 h 15 min under it, more urgent than Step one's own Saturday 54 h for 10 h.
 assert.equal(r['Step one'],'Due Fri 17:00, from Launch · 20 h 15 min of work, 35 h of working time left');
 assert.equal(r['Step two'],r['Step one']);
 // Submit needs Gather data first: 16 h of working time to its hard deadline for 5 h on the path, more urgent than Saturday.
 assert.equal(r['Gather data'],'Due tomorrow 12:00 for Submit · 5 h of work, 16 h of working time left');
 assert.deepEqual(titles(m,w),['Gather data','Step one','Step two'],'with what Submit counts for on top');consistent(m,w);
});
test('Importance is hierarchical; there is no context precedence, a schedule multiplies, and Off comes last unless out of time',async()=>{
 const project=task('Project','1'),a=task('Area A','2',project),a1=task('Step a','1.5',a),b=task('Area B','4',project),b1=task('Step b','0.5',b),c=task('Step c','2.5',project),z=task('Area Z','0',project),z1=task('Step z','9',z);
 const w=decimal([project,a,a1,b,b1,c,z,z1]);
 assert.deepEqual(titles(await navigation('multiplied'),w),['Step a','Step c','Step b','Step z']);
 assert.deepEqual(titles(await navigation('own',{...base,priorityRanking:'absolute'}),w),['Step z','Step c','Step a','Step b']);
 const home=task('Home','2'),chore=task('Home step','1',home),work=task('Work','1'),dated=task('Work step','5',work,{due:day(18,12),estimate:60}),late=task('Late','1',work,{due:day(18,10,30),estimate:60});
 const v=decimal([work,dated,late,home,chore]),m=await navigation('contexts');
 assert.deepEqual(titles(m,v),['Work step','Late','Home step']);
 const every=(id,effect)=>({...base,schedule:[{taskId:id,weekdays:[0,1,2,3,4,5,6],from:0,to:24,effect}]});
 assert.deepEqual(titles(await navigation('home-off',every(home.id,'off')),v),['Work step','Late','Home step']);
 const workOff=await navigation('work-off',every(work.id,'off'));assert.deepEqual(titles(workOff,v),['Late','Home step','Work step']);consistent(workOff,v);
 // With Work step at 3 and no deadline and Home step at 2 x 1.2 = 2.4, Home Now (x1.5) makes Home step 3.6, and its line says so.
 dated.priority='3';dated.due=null;chore.priority='1.2';assert.deepEqual(titles(m,v),['Late','Work step','Home step']);
 const homeNow=await navigation('home-now',every(home.id,1));assert.deepEqual(titles(homeNow,v),['Late','Home step','Work step']);
 assert.equal(reasons(homeNow,v)['Home step'],'Home ×1.5 every day');
 assert.deepEqual(titles(await navigation('work-later',every(work.id,3)),v),['Late','Home step','Work step'],'Work Later halves Work step to 1.5');
});test('a fresh answer goes ahead of tasks of the same or lower Priority, never ahead of the out-of-time work at the top or quick wins',async()=>{
 const m=await navigation('fresh'),project=task('Project','1'),high=task('High','3',project),dated=task('Dated','0.001',project,{due:day(18,12),estimate:60}),plain=task('Plain','2',project),asked=task('Answered','2',project),tiny=task('Tiny','0.1',project,{estimate:1}),late=task('Late','2',project,{due:day(18,10,30),estimate:60});
 const w=decimal([project,high,dated,plain,asked,tiny,late]);
 setMessageDraft(w,asked.id,'Invented question',null);const q=submitMessageDraft(w,asked.id,wed-3000,'agent:claude');
 const reply={id:'r1',taskId:asked.id,replyTo:q.id,createdAt:wed-2000,own:false,author:'Claude',text:'Invented answer'},talk=(extra={})=>({replies:[reply],marks:[],seen:{base:-Infinity,tasks:new Map()},...extra});
 const seen=talk({seen:{base:-Infinity,tasks:new Map([[asked.id,wed]])}});
 // Late is out of time, Priority 2000. Dated: 2 h left for 1 h of work, Urgency 650, Priority 0.65.
 assert.deepEqual(titles(m,w,wed,2,seen),['Late','Tiny','High','Plain','Dated','Answered'],'read, a plain answer comes after everything else');
 const needs=talk({...seen,replies:[{...reply,needsYou:true}]});
 assert.deepEqual(titles(m,w,wed,2,needs),['Late','Tiny','High','Answered','Plain','Dated'],'it needs him: still ahead once read, until he answers');
 assert.equal(m.nextReasonText(offer(m,w,wed,2,needs)[3],wed,'en-GB'),'Claude needs an answer: Invented answer · Importance 2');
 assert.deepEqual(titles(m,w,wed,2,talk()),['Late','Tiny','High','Answered','Plain','Dated']);
 assert.equal(m.nextReasonText(offer(m,w,wed,2,talk())[3],wed,'en-GB'),'Claude answered · Importance 2');
 assert.deepEqual(titles(m,w,wed,2,talk({live:new Map([[asked.id,wed]])})),['Late','Tiny','Answered','High','Plain','Dated'],'live: first after the quick wins');
 for(const conversation of [seen,needs,talk(),talk({live:new Map([[asked.id,wed]])})])consistent(m,w,wed,conversation);
});
test('the won’t-fit warning takes out the least important work, the most work first on a tie, and changes no order',async()=>{
 const m=await navigation('fit'),at=day(18,20),thu=day(19,12);
 const tidy=task('Tidy slides','0.5',null,{due:at,estimate:300}),book=task('Book the room','1',null,{due:at,estimate:240}),write=task('Write the talk','3',null,{due:at,estimate:360});
 const w=decimal([write,book,tidy]),before=titles(m,w);
 const first=over(m,w);assert.deepEqual([first.at,first.work,first.left,first.miss.map(t=>t.title)],[at,900,600,['Tidy slides']]);
 assert.equal(m.overloadText(first,wed,'en-GB'),'Won’t all fit by today 20:00 (15 h of work, 10 h left). Will miss: Tidy slides');
 assert.deepEqual(titles(m,w),before);
 // Thursday 12:00 has 16 h of working time; after Tidy slides is out, 20 h are due by then.
 const rehearse=task('Rehearse','2',null,{due:thu,estimate:600}),print=task('Print handouts','0.5',null,{due:thu,estimate:120}),food=task('Order food','0.5',null,{due:thu,estimate:30});
 const v=decimal([write,book,tidy,rehearse,food,print,task('Done','0',null,{due:thu,estimate:600,state:'done'}),task('Past','0',null,{due:wed-H,estimate:600}),task('Unknown','0',null,{due:thu,estimate:60,estimateDuration:'PT0S'})]);
 assert.deepEqual(over(m,v).miss.map(t=>t.title),['Tidy slides'],'only what misses the first deadline, not Thursday’s');
 const sort=task('Sort files','0.2',null,{due:at,estimate:100}),stack=task('Stack chairs','0.2',null,{due:at,estimate:40}),u=decimal([write,book,tidy,stack,sort,rehearse,food,print]);
 assert.deepEqual(over(m,u).miss.map(t=>t.title),['Sort files','Stack chairs','Tidy slides'],'least important first, the most work first on a tie');
 assert.equal(m.overloadText(over(m,u),wed,'en-GB'),'Won’t all fit by today 20:00 (17 h 20 min of work, 10 h left). Will miss: Sort files, then Stack chairs and 1 more');
 write.estimate=300;tidy.estimate=60;assert.equal(over(m,w),null,'600 min of work in 600 min fits');
 const legacy=workspace('empty');legacy.tasks=[Object.assign(newTask('Legacy'),{due:at,estimate:6000})];assert.equal(over(m,legacy),null,'only decimal workspaces');
});
test('working hours are a Strategy setting: every day 08:00 to 22:00 unless chosen',()=>{
 assert.deepEqual(defaultStrategy().workingHours,[{weekdays:[0,1,2,3,4,5,6],from:8,to:22}]);
 const{workingHours,...older}=defaultStrategy();assert.deepEqual(validateStrategy(older).workingHours,workingHours,'a strategy saved before the setting takes the default');
 const two=[{weekdays:[5],from:22,to:2},{weekdays:[1,2,3,4,5],from:11,to:17}];assert.deepEqual(validateStrategy({...base,workingHours:two}).workingHours,two);
 // Unreadable working hours take the default list and keep the rest of the stored strategy.
 for(const bad of [[{weekdays:[],from:8,to:22}],[{weekdays:[1],from:8,to:8}],[{weekdays:[7],from:8,to:22}],[two[0],{weekdays:[1],from:24,to:2}],[],{weekdays:[5],from:22,to:2},7,null]){
  const kept=validateStrategy({...base,quickWinMinutes:5,workingHours:bad});assert.deepEqual([kept.workingHours,kept.quickWinMinutes],[workingHours,5],JSON.stringify(bad));
  const raw=JSON.stringify({...base,quickWinMinutes:10,workingHours:bad}),loaded=loadStrategy(()=>({getItem:()=>raw,setItem(){}}));assert.deepEqual([loaded.workingHours,loaded.quickWinMinutes],[workingHours,10]);
 }
});
test('work an agent added that the owner has not kept, or a question put off with Later, makes nothing urgent',async()=>{
 const m=await navigation('agent-work'),home=task('Home','20'),chore=task('Home task','1',home),p=task('Project','1',null,{due:day(20,17)}),kept=task('Kept step','1',p,{estimate:60}),added=task('Agent step','1',p,{estimate:6000});
 const later=task('Later question','1',p,{estimate:6000,kind:'agent-ask',holdUntil:day(25,9),agentAsk:{id:'ask-later',default:'Invented default',order:1,estimateMinutes:6000,remainingMinutes:6000,reversible:true,blocking:false}});
 const w=decimal([home,chore,p,kept,added,later]),unkept=new Set([added.id]);
 // Counted, the 200 h under Project would make Kept step's Urgency 1000; without it, it is 8.6, below 20.
 assert.deepEqual(offer(m,w,wed,2,undefined,unkept).map(c=>c.task.title),['Home task','Kept step','Agent step']);
 assert.equal(m.nextReasonText(offer(m,w,wed,2,undefined,unkept)[1],wed,'en-GB'),'Due Fri 17:00, from Project · 1 h 15 min of work, 35 h of working time left');
 assert.equal(over(m,w,undefined,unkept),null);
});
test('a task this device cannot do is warned about when it has no slack by working hours',async()=>{
 const m=await navigation('elsewhere',{...base,workingHours:weekdays}),fri=day(20,16),p=project(),pack=task('Board pack','1',p,{due:day(23,9,30),estimate:120,tags:['on:mac']}),w=decimal([p,pack]);
 // Monday 09:30 is after today and the core does not call it urgent, but only 90 working minutes are left for 2 h of work.
 const urgent=m.urgentElsewhere(core,structuredClone(w),[],fri,new Set(),undefined,undefined,['iphone']);
 assert.deepEqual(urgent.map(c=>c.task.title),['Board pack']);assert.equal(m.elsewhereText(w,urgent,fri,'en-GB'),'Needs a Mac, due Mon 09:30: Board pack');
 pack.due=day(23,12);assert.deepEqual(m.urgentElsewhere(core,structuredClone(w),[],fri,new Set(),undefined,undefined,['iphone']),[],'with slack, no warning');
 pack.due=day(23,9,30);pack.priority='0';assert.deepEqual(m.urgentElsewhere(core,structuredClone(w),[],fri,new Set(),undefined,undefined,['iphone']),[],'Importance 0 never counts as no slack, as in Next');
});
test('an Off context’s quick win counts only when the core calls it urgent; a held task is never one; a delegated task stays last',async()=>{
 const home=task('Home','2'),chore=task('Home task','1',home),work=task('Work','1'),soon=task('Off soon','1',work,{due:day(18,10,10),estimate:1}),plain=task('Off quick','1',work,{estimate:1});
 const off=await navigation('off-quick',{...defaultStrategy(),schedule:[{taskId:work.id,weekdays:[0,1,2,3,4,5,6],from:0,to:24,effect:'off'}]}),w=decimal([home,chore,work,soon,plain]);
 assert.deepEqual(offer(off,w).map(c=>[c.task.title,c.reason]),[['Off soon','start-soon'],['Home task','priority'],['Off quick','priority']]);
 const m=await navigation('held-delegated',defaultStrategy()),p=project(),tiny=task('Tiny','1',p,{estimate:1}),held=task('Held','1',p,{hardDeadline:day(18,10,10),estimate:1,holdUntil:day(18,11)});
 const asked=task('Delegated','5',p,{due:day(18,10,30),estimate:60,originSource:'agent:claude'}),v=decimal([p,tiny,held,asked]);setMessageDraft(v,asked.id,'Invented note',null);submitMessageDraft(v,asked.id,wed-M);
 const offered=offer(m,v);
 // Held is offered only because its hard deadline breaks the hold, so it is no quick win, and inside its margin it leads; Delegated has no slack but stays last.
 assert.deepEqual(offered.map(c=>[c.task.title,c.reason]),[['Held','start-soon'],['Tiny','quick'],['Delegated','within-estimate']]);
 assert.equal(m.nextReasonText(offered[0],wed,'en-GB'),'Put off until 11:00, but due today 10:10 · 1 min of work, 10 min of working time left · start now to finish with time to spare');
 assert.equal(offered[2].slack.left<=offered[2].slack.work,true,'no slack');consistent(m,v);
});
test('work left to someone else is not in the won’t-fit sum, though it keeps its slack',async()=>{
 const m=await navigation('fit-others'),at=day(18,20),p=project(),write=task('Write the talk','3',p,{due:at,estimate:360}),book=task('Book the room','1',p,{due:at,estimate:240});
 const asked=task('Delegated','5',p,{due:at,estimate:300,originSource:'agent:claude'}),busy=task('Agent at work','5',p,{due:at,estimate:300}),w=decimal([p,write,book,asked,busy]);
 setMessageDraft(w,asked.id,'Invented note',null);submitMessageDraft(w,asked.id,wed-M);
 const working={replies:[],marks:[],working:new Set([busy.id])};
 assert.equal(over(m,w,working),null,'600 min of the owner’s own work in 600 min');
 assert.deepEqual(over(m,w).miss.map(t=>t.title),['Book the room','Write the talk'],'counted when no agent holds it');
 assert.equal(offer(m,w,wed,2,working).find(c=>c.task.title==='Delegated').slack.work,300);
});
test('25,000 tasks: a render and a Next press stay quick, reusing what was judged that minute',async()=>{
 const m=await navigation('timing'),tasks=[];let parent=null;
 for(let i=0;i<20000;i++){const t=task('Step '+i,'1');t.parent=parent;if(i%1000===0)t.due=day(20+i/1000,12);tasks.push(t);parent=t.id;}
 for(let i=0;i<5000;i++)tasks.push(task('Flat '+i,String(1+i%7)+'.5',null,{due:day(20,12),estimate:30}));
 const w=workspace('empty');w.priorityPolicy='decimal-v1';w.tasks=tasks;declareFeatures(w);
 const started=performance.now(),render=()=>m.nextCandidates(core,w,[],wed,0,2,new Set(),undefined,undefined,null);
 const first=render();render();render();m.urgentElsewhere(core,w,[],wed,new Set(),undefined,undefined,['iphone']);m.nextOverload(w,wed);const last=render();
 const ms=performance.now()-started;assert.ok(ms<6000,`${Math.round(ms)} ms`);
 // A deadline is judged once that minute: every call is given the same object, until the workspace object changes.
 const id=first.find(c=>c.slack).task.id,slack=c=>c.find(x=>x.task.id===id).slack;assert.equal(slack(last),slack(first));
 assert.notEqual(slack(m.nextCandidates(core,structuredClone(w),[],wed,0,2,new Set(),undefined,undefined,null)),slack(first));
});
test('the won’t-fit warning leaves out work with no estimate and says how much of it is due by then',async()=>{
 const m=await navigation('fit-unknown'),at=day(18,20),p=project(),write=task('Write the talk','3',p,{due:at,estimate:360}),book=task('Book the room','1',p,{due:at,estimate:300});
 const unknown=(title,due)=>task(title,'5',p,{due,estimate:60,estimateDuration:'PT0S'}),w=decimal([p,write,book,unknown('Call the venue',day(18,19)),unknown('Print badges',at),unknown('Thank speakers',day(19,12))]);
 const first=over(m,w);assert.deepEqual([first.work,first.unknown,first.miss.map(t=>t.title)],[660,2,['Book the room']]);
 assert.equal(m.overloadText(first,wed,'en-GB'),'Won’t all fit by today 20:00 (11 h of work, 10 h left). Will miss: Book the room (2 more have no estimate)');
 assert.equal(m.overloadText({...first,unknown:1},wed,'en-GB'),'Won’t all fit by today 20:00 (11 h of work, 10 h left). Will miss: Book the room (1 more has no estimate)');
});
test('the no-estimate notice and the won’t-fit count leave out work left to others and a task whose steps carry the work',async()=>{
 const m=await navigation('unknown-others'),at=day(18,20),p=project(),write=task('Write the talk','3',p,{due:at,estimate:360}),book=task('Book the room','1',p,{due:at,estimate:300});
 const unknown=(title,extra={})=>task(title,'1',p,{due:day(18,19),estimate:60,estimateDuration:'PT0S',...extra});
 const mine=unknown('Mine'),assigned=unknown('Assigned away'),busy=unknown('Agent at work'),asked=unknown('Delegated',{originSource:'agent:claude'});
 const parent=unknown('Parent'),step=task('Its step','1',parent,{estimate:30});
 const w=decimal([p,write,book,mine,assigned,busy,asked,parent,step]);assigned.assignedActorId='invented-other-person';setMessageDraft(w,asked.id,'Invented note',null);submitMessageDraft(w,asked.id,wed-M);
 const conversation={replies:[],marks:[],working:new Set([busy.id])};
 assert.deepEqual(m.nextUnestimated(structuredClone(w),wed,new Set(),conversation).map(t=>t.title),['Mine']);
 assert.equal(over(m,w,conversation).unknown,1,'the won’t-fit count agrees with the notice');
 step.state='done';assert.deepEqual(m.nextUnestimated(structuredClone(w),wed,new Set(),conversation).map(t=>t.title),['Mine','Parent'],'its steps done, the parent counts');
});

test('an agent answer never brings a task waiting for an open need into Next, overdue or not, until the need is done',async()=>{
 const m=await navigation('blocked-answer'),need=task('DSP','2'),blocked=task('Send options','2',null,{due:day(18,9),holdUntil:day(18,8),dependencies:[need.id]}),other=task('Other','3');
 const w=decimal([need,blocked,other]);
 setMessageDraft(w,blocked.id,'Invented question',null);const q=submitMessageDraft(w,blocked.id,wed-3000,'agent:claude');
 const reply={id:'r1',taskId:blocked.id,replyTo:q.id,createdAt:wed-2000,own:false,author:'Claude',text:'Invented answer'},talk={replies:[reply],marks:[],seen:{base:-Infinity,tasks:new Map()}};
 assert.ok(!titles(m,w,wed,2,talk).includes('Send options'),'waiting for DSP, so not offered');
 consistent(m,w,wed,talk);
 need.state='done';
 const back=offer(m,w,wed,2,talk).find(c=>c.task.title==='Send options');
 assert.equal(back?.answered?.agent,'Claude','once DSP is done the answer reaches him');
});
