import{test}from'node:test';import assert from'node:assert/strict';
const{bookendMarks,bookendHTML,bookendDrop,rowDrop,rankStep,BOOKEND_LABEL}=await import('../.test-output/rank-bookends.mjs');
const{rankOrder,rankingTexts,compareDecimal}=await import('../.test-output/decimal-priority.mjs');
const list=(spec,parents={})=>Object.entries(spec).map(([id,priority])=>({id,parent:parents[id]??null,priority,title:id}));
const view=(tasks,mode='absolute')=>{const texts=rankingTexts(tasks,mode),by=new Map(tasks.map((t,i)=>[t.id,texts[i]]));return{ranked:rankOrder(tasks,mode),value:id=>by.get(id)};};
// The priority a drop gives the moved task, which is the only change.
const drop=(tasks,moved,to,mode='absolute')=>{const{ranked}=view(tasks,mode),changes=bookendDrop(tasks,mode,ranked.filter(id=>id!==moved),moved,to);return changes.size?(assert.deepEqual([...changes.keys()],[moved]),changes.get(moved)):null;};
const tasks=list({a:'3',b:'2',c:'1',d:'1',e:'0.5',f:'0',m:'1'});

test('the bookends sit around the run of tasks at 1, or together where the run would be',()=>{
  const marks=(spec,parents)=>{const t=list(spec,parents),{ranked,value}=view(t);return Object.fromEntries(bookendMarks(ranked,ranked.map(value)));};
  assert.deepEqual(marks({a:'3',b:'1',c:'1',d:'0.5'}),{b:{before:'top'},c:{after:'bottom'}});
  assert.deepEqual(marks({a:'1'}),{a:{before:'top',after:'bottom'}},'one task at 1 has both');
  assert.deepEqual(marks({a:'3',b:'0.5'}),{a:{after:'empty'}},'none at 1: one empty slot, below the last task above it');
  assert.deepEqual(marks({a:'0.5',b:'0'}),{a:{before:'empty'}},'none above 1: the slot is at the top');
  assert.deepEqual(marks({a:'3',b:'2'}),{b:{after:'empty'}},'none below 1: the slot is at the bottom');
  assert.equal(bookendMarks([],[]).size,0,'no rows, no bookends');
  // Priorities multiply: a step of 0.5 under a priority 2 task ranks at 1, so it is in the run.
  const t=list({p:'2',s:'0.5',q:'0.5'},{s:'p'}),{ranked,value}=view(t,'multiplicative');
  assert.deepEqual(Object.fromEntries(bookendMarks(ranked,ranked.map(value))),{s:{before:'top',after:'bottom'}});
});
test('a bookend is a labelled separator, not a task',()=>{
  for(const mark of['top','bottom']){const html=bookendHTML(mark);assert.match(html,/role="separator"/);assert.ok(html.includes(`aria-label="${BOOKEND_LABEL}"`));assert.equal(BOOKEND_LABEL,'Importance 1 (default)');assert.doesNotMatch(html,/tabindex|<button|data-task|data-outline-task/);}
  const empty=bookendHTML('empty');assert.equal(empty.match(/role="separator"/g).length,2);assert.match(empty,/data-rank-bookend="slot" aria-hidden="true"/);
});
test('above the top bookend ranks over 1, below the bottom one under 1 and over 0',()=>{
  const above=drop(tasks,'e','above'),below=drop(tasks,'a','below');
  assert.equal(above,'1.5','between the lowest above 1 (2) and 1');assert.ok(compareDecimal(above,'1')>0&&compareDecimal(above,'2')<0);
  assert.ok(compareDecimal(below,'1')<0&&compareDecimal(below,'0.5')>0,below);
  assert.equal(drop(tasks,'m','above'),'1.5','a task from inside the group goes above it');
  assert.ok(compareDecimal(drop(tasks,'m','below'),'1')<0,'and below it');
  assert.equal(drop(list({x:'1',m:'0.5'}),'m','above'),'2','nothing above the group: the next whole number');
  assert.equal(drop(list({x:'1',m:'3'}),'m','below'),'0.5','nothing below it: half way to 0');
});
test('into the group is exactly 1, whatever it was',()=>{
  assert.equal(drop(tasks,'a','inside'),'1');assert.equal(drop(tasks,'e','inside'),'1');assert.equal(drop(tasks,'f','inside'),'1');
  assert.equal(drop(tasks,'m','inside'),null,'already at 1: nothing changes');
});
test('with no task at 1 the bookends still divide more than 1 from less, and between them is exactly 1',()=>{
  const t=list({a:'2',b:'0.5',m:'0'}),{ranked}=view(t),order=ranked.filter(id=>id!=='m');
  assert.equal(drop(t,'m','above'),'1.5');
  const below=drop(t,'m','below');assert.ok(compareDecimal(below,'1')<0&&compareDecimal(below,'0.5')>0,below);
  assert.equal(drop(t,'m','inside'),'1');
  assert.equal(bookendDrop(t,'absolute',order,'m',1).get('m'),'1','the same spot, dropped as a plain number, is 1: only a bookend says which side');
});
test('a drop on a row: in the group on a task at 1; beside an empty slot, past the bookend its side faces',()=>{
  const{ranked,value}=view(tasks),order=ranked.filter(id=>id!=='b');
  assert.equal(rowDrop(order,value,'c','before'),'inside');assert.equal(rowDrop(order,value,'d','after'),'inside');
  assert.equal(rowDrop(order,value,'a','after'),order.indexOf('a')+1,'between two rows is the usual number');
  assert.equal(rowDrop(order,value,'e','before'),order.indexOf('e'));
  const gap=view(list({a:'3',b:'0.5',m:'0'})),gapOrder=gap.ranked.filter(id=>id!=='m');
  assert.equal(rowDrop(gapOrder,gap.value,'a','after'),'above');assert.equal(rowDrop(gapOrder,gap.value,'b','before'),'below');
  assert.equal(rowDrop(gapOrder,gap.value,'a','before'),0);assert.equal(rowDrop(gapOrder,gap.value,'b','after'),2);
});
test('keyboard steps cross a bookend, and then the neighbour',()=>{
  const{ranked,value}=view(tasks);// a 3, b 2, c 1, d 1, e 0.5, f 0 and m 1
  assert.deepEqual(['b','e'].map(id=>rankStep(ranked,value,id,false)),['inside',ranked.filter(x=>x!=='e').length],'b into the group; e moves past f');
  assert.equal(rankStep(ranked,value,'e',true),'inside','the first task under the group goes into it');
  assert.equal(rankStep(ranked,value,'c',true),'above');assert.equal(rankStep(ranked,value,'d',false),'below','any task at 1 goes past the nearest bookend');
  assert.equal(rankStep(ranked,value,'b',true),ranked.filter(x=>x!=='b').indexOf('a'),'above 1, past the neighbour as before');
  assert.equal(rankStep(ranked,value,'a',true),null);assert.equal(rankStep(ranked,value,'f',false),null);
  const gap=view(list({a:'3',b:'0.5'}));
  assert.equal(rankStep(gap.ranked,gap.value,'a',false),'inside','into the empty slot');assert.equal(rankStep(gap.ranked,gap.value,'b',true),'inside');
  const slot=view(list({a:'3',b:'2',c:'0.5',d:'0.2'}));
  assert.equal(rankStep(slot.ranked,slot.value,'a',false),'above','past the last task above 1 it stops just above the empty slot');
  assert.equal(rankStep(slot.ranked,slot.value,'b',false),'inside');assert.equal(rankStep(slot.ranked,slot.value,'c',true),'inside');
  assert.equal(rankStep(slot.ranked,slot.value,'d',true),'below','past the first task under 1 it stops just below the empty slot');
  const top=view(list({a:'3'}));assert.equal(rankStep(top.ranked,top.value,'a',false),'inside','even with nothing below');
  const low=view(list({a:'0.5'}));assert.equal(rankStep(low.ranked,low.value,'a',true),'inside','or nothing above');
});
test('when priorities multiply, into the group is the own number that ranks at 1',()=>{
  const t=list({p:'2',s:'3',z:'1'},{s:'p'});
  assert.equal(drop(t,'s','inside','multiplicative'),'0.5','2 x 0.5');
  assert.equal(drop(list({p:'4',s:'3'},{s:'p'}),'s','inside','multiplicative'),'0.25');
  assert.throws(()=>drop(list({p:'3',s:'3'},{s:'p'}),'s','inside','multiplicative'),/exactly 1/);
  assert.throws(()=>drop(list({p:'0',s:'3'},{s:'p'}),'s','inside','multiplicative'),/importance 0/);
  assert.throws(()=>drop(list({p:'2',s:'3',g:'1'},{s:'p',g:'s'}),'s','inside','multiplicative'),/steps rank with it/);
  assert.equal(drop(list({p:'2',s:'0.5'},{s:'p'}),'s','inside','multiplicative'),null,'already at 1');
  const above=drop(list({p:'2',s:'0.5',q:'3',m:'0.2'},{s:'p'}),'m','above','multiplicative');assert.ok(compareDecimal(above,'1')>0&&compareDecimal(above,'3')<0,above);
});
