// The Time window's data (src/time-view-data.ts), ported from Time&I's timeline and donut. Invented tasks only.
import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask}from'../.test-output/model.mjs';
import{timeSlices,latestBlock,currentBlock,periodRange,matchingPeriod,spentNodes,angles,polarAngle,indexAt,metrics,band,resolve,hm,tickStep,clampView,taskColour,startOfDay,addDays,HOUR,DAY}from'../.test-output/time-view-data.mjs';
process.env.TZ='Europe/London';
const MIN=60000;
function fixture(){
 const w=workspace('empty'),branch=newTask('Invented branch'),leaf=newTask('Invented leaf'),other=newTask('Invented other');
 leaf.parent=branch.id;w.tasks=[branch,leaf,other];
 w.entries=[{id:'f1',taskId:leaf.id,start:10*HOUR,end:10*HOUR+30*MIN,source:'focus'},{id:'m1',taskId:leaf.id,start:11*HOUR,end:11*HOUR+20*MIN,source:'manual'},{id:'t1',taskId:other.id,start:9*HOUR,end:9*HOUR+10*MIN}];
 return{w,branch,leaf,other};
}
test('slices are every counted entry, focused or away, with the running timer and the open focus session live to now',()=>{
 const{w,leaf,other}=fixture();w.timer={taskId:other.id,startedAt:12*HOUR};
 const s=timeSlices(w,12*HOUR+5*MIN,{focus:{id:'f1',taskId:leaf.id,start:10*HOUR}});
 assert.deepEqual(s.map(x=>[x.id,x.kind,x.live??false]),[['t1','timed',false],['f1','focused',true],['m1','timed',false],['live-timer','timed',true]]);
 assert.equal(s.find(x=>x.id==='f1').end,12*HOUR+5*MIN,'the saved focus entry runs on to now while its session is open');
 assert.equal(w.entries[0].end,10*HOUR+30*MIN,'the stored entry is untouched');
 const fresh=timeSlices(w,12*HOUR+5*MIN,{focus:{id:'new',taskId:leaf.id,start:12*HOUR}});assert.equal(fresh.find(x=>x.id==='new').end-fresh.find(x=>x.id==='new').start,5*MIN);
 const agent={...fixture()};agent.w.entries.push({id:'a',taskId:leaf.id,start:1,end:2,actor:'agent'});assert.equal(timeSlices(agent.w,DAY).some(x=>x.id==='a'),false,'an agent’s own time is not the owner’s');
});
test('the latest block joins slices less than an hour apart; the current block is the slices in it',()=>{
 const sl=[{start:0,end:10},{start:3*HOUR,end:3*HOUR+MIN},{start:3*HOUR+30*MIN,end:4*HOUR}].map((x,i)=>({...x,id:String(i),taskId:'t',kind:'timed'}));
 assert.deepEqual(latestBlock(sl),{start:3*HOUR,end:4*HOUR});assert.equal(latestBlock([]),null);
 assert.deepEqual(currentBlock(sl,5*HOUR).slices.map(s=>s.id),['1','2']);
});
test('periods: today, the Monday week, the last seven days ending on today’s weekday, the month; a hand-made range matches none',()=>{
 const now=new Date(2031,2,6,15).getTime(); // a Thursday
 assert.deepEqual(periodRange('today',now,now),[new Date(2031,2,6).getTime(),new Date(2031,2,7).getTime()]);
 assert.deepEqual(periodRange('week',now,now),[new Date(2031,2,3).getTime(),new Date(2031,2,10).getTime()]);
 assert.deepEqual(periodRange('last7',now,now),[new Date(2031,1,28).getTime(),new Date(2031,2,7).getTime()]);
 assert.deepEqual(periodRange('month',now,now),[new Date(2031,2,1).getTime(),new Date(2031,3,1).getTime()]);
 const clocks=new Date(2031,2,30,12).getTime();assert.equal(periodRange('today',clocks,clocks)[1]-periodRange('today',clocks,clocks)[0],23*HOUR,'a clock-change day is 23 hours');
 assert.equal(matchingPeriod(...periodRange('week',now,now),now),'week');assert.equal(matchingPeriod(new Date(2031,2,4).getTime(),new Date(2031,2,6).getTime(),now),null);
 assert.equal(addDays(startOfDay(now),1),new Date(2031,2,7).getTime());
});
test('the donut groups by top-level branch, then task, then away and focused, clipped to the range; Hide focused drops focused time',()=>{
 const{w,branch,leaf,other}=fixture(),s=timeSlices(w,DAY);
 const nodes=spentNodes(w,s,0,DAY);
 assert.deepEqual(nodes.map(n=>[n.id,n.label,n.ms]),[[branch.id,'Invented branch',50*MIN],[other.id,'Invented other',10*MIN]]);
 assert.deepEqual(nodes[0].children[0].children.map(k=>[k.label,k.ms]),[['Focused',30*MIN],['Away',20*MIN]]);
 assert.equal(nodes[0].children[0].id,leaf.id);
 assert.equal(spentNodes(w,s,10*HOUR+15*MIN,11*HOUR+10*MIN)[0].ms,25*MIN,'clipped at both ends');
 assert.deepEqual(spentNodes(w,s,0,DAY,true).map(n=>n.ms),[20*MIN,10*MIN]);
});
test('pie geometry matches Time&I: angles from twelve o’clock, bands without dead zones, selections by id',()=>{
 assert.deepEqual(angles([1,3],4),[[-90,0],[0,270]]);assert.deepEqual(angles([1,1],0),[[-90,-90],[-90,-90]]);
 assert.equal(polarAngle(0,-1),-90);assert.equal(polarAngle(-1,-0.0001)>180,true);assert.equal(indexAt(-45,[[-90,0],[0,270]]),0);assert.equal(indexAt(300,[[-90,0]]),null);
 const m=metrics(300);assert.equal(m.r1,90);assert.equal(band(10,m),'wedge');assert.equal(band(m.r1+m.gap+1,m),'taskRing');assert.equal(band(m.outer,m),'kindRing');assert.equal(band(m.outer+4,m),'outside');
 const nodes=[{id:'p',label:'P',ms:2,children:[{id:'t',label:'T',ms:2,children:[{id:'focused',label:'Focused',ms:2,children:[]}]}]}];
 assert.deepEqual(resolve({project:'p',task:'t',kind:'focused'},nodes),{project:0,task:0,kind:0});assert.equal(resolve({project:'gone'},nodes),null);assert.equal(resolve({},nodes),null);
});
test('words, ticks, viewport and colours follow Time&I',()=>{
 assert.deepEqual([hm(7000),hm(12*MIN),hm(65*MIN),hm(3*HOUR+7*MIN+44000)],['7s','12m','1h 05m','3h 07m']);
 assert.deepEqual([tickStep(4*DAY),tickStep(2*DAY),tickStep(8*HOUR),tickStep(2*HOUR),tickStep(30*MIN)],[DAY,6*HOUR,HOUR,15*MIN,5*MIN]);
 const now=100*DAY;assert.deepEqual(clampView(now,HOUR,now),[now-HOUR,HOUR],'never past now');assert.deepEqual(clampView(0,MIN,now),[now-90*DAY,5*MIN],'five minutes at the narrowest, ninety days back at most');assert.equal(clampView(now,30*DAY,now)[1],7*DAY);
 assert.equal(taskColour('p','t'),taskColour('p','t'),'a colour never reshuffles');assert.match(taskColour('p','p'),/^hsl\(/);
});
