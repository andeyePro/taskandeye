import{test}from'node:test';import assert from'node:assert/strict';import{workspace,validate}from'../.test-output/model.mjs';import{occurrenceSources,sameSources,occurrenceMatches,occurrenceExcerpts,occurrenceWindow,occurrenceExcerpt,searchNeedle,searchFold}from'../.test-output/search-occurrences.mjs';import{searchTasks}from'../.test-output/navigation.mjs';
const source=text=>[{kind:'context',id:'task',text}];
test('literal non-overlapping matches, field/message order, count, boundaries and cursor reset',()=>{
 const w=workspace('demo'),t=w.tasks[1];t.title='aba aba';t.action='ABA';t.context='aba.*';w.messages=[{id:'m',taskId:t.id,author:'local',model:null,createdAt:0,text:'aba aba',replyTo:null}];const sources=occurrenceSources(w,t.id),before=JSON.stringify(w);assert.equal(occurrenceWindow(sources,' aba ').count,6);assert.equal(occurrenceWindow(sources,'aba',5).active.source.id,'m');assert.equal(occurrenceWindow(sources,'aba',6).index,0);assert.equal(occurrenceWindow(sources,'aba',Infinity).index,0);assert.equal(occurrenceWindow(source('ababa'),'aba').count,1);assert.equal(occurrenceWindow(sources,'.*').count,1);assert.equal(occurrenceWindow(sources,' ').active,null);assert.equal(JSON.stringify(w),before);
});
test('Mac Foundation en_GB oracle: expansions, sigma, canonical equivalence and exact original ranges',()=>{
 const cases=[
  ["Stra\u00dfe","STRASSE",[[0,6]]],
  ["\u00df\u00df","s",[]],
  ["\u00df\u00df","ss",[[0,1],[1,2]]],
  ["\ufb00\ufb00","f",[]],
  ["\ufb00\ufb00","ff",[[0,1],[1,2]]],
  ["\u1e9e","ss",[[0,1]]],
  ["\u1e9e","\u00df",[[0,1]]],
  ["\u039f\u03a3 \u03bf\u03c2","\u03bf\u03c3",[[0,2],[3,5]]],
  ["\u0131","I",[]],
  ["\u0130","i",[]],
  ["\u0130","i\u0307",[[0,1]]],
  ["\u0130","\u0307",[]],
  ["caf\u00e9","cafe",[]],
  ["caf\u00e9","cafe\u0301",[[0,4]]],
  ["a\u0301\u0301\u0301","\u0301",[[3,4]]],
  ["e\u0301","e",[]],
  ["e\u0301","\u0301",[[1,2]]],
  ["\ud83d\udc69\u200d\ud83d\udc69\u200d\ud83d\udc67\u200d\ud83d\udc66","\ud83d\udc69",[[0,2],[3,5]]],
  ["\ud83d\udc69\u200d\ud83d\udc69\u200d\ud83d\udc67\u200d\ud83d\udc66","\u200d",[]],
  ["\ud83d\udc4d\ud83c\udffd","\ud83d\udc4d",[]],
  ["\ud83d\udc4d\ud83c\udffd","\ud83c\udffd",[[2,4]]],
  ["a\u0301\u0327","a\u0327\u0301",[[0,3]]],
  ["\u00e9","\u0301",[]],
  ["\ufb03","fi",[]],
  ["\ufb03","ffi",[[0,1]]],
  ["a\u0301\u0301","\u00e1",[]],
  ["\u0130","I",[]],
  ["\u212a\u017f\u01f0\u0390\u0587","ksj\u030c\u03b9\u0308\u0301\u0565\u0582",[[0,5]]],
  ["a\u0301\u0301\u0301","\u0301\u0301",[[2,4]]],
  ["a\u0301\u0327","\u0301",[]],
  ["a\u0301\u0327","\u0327",[[2,3]]],
  ["a\u0301\u0327","\u0301\u0327",[[1,3]]],
  ["\ud83d\udc69\u200d\ud83d\udc69\u200d\ud83d\udc67\u200d\ud83d\udc66","\ud83d\udc67",[[6,8]]],
  ["\ud83d\udc69\u200d\ud83d\udc69\u200d\ud83d\udc67\u200d\ud83d\udc66","\ud83d\udc69\u200d\ud83d\udc69",[[0,5]]],
  ["x\u200dy","\u200d",[]],
  ["x\u200dy","xy",[]],
  ["\u2764\ufe0f","\u2764",[]],
  ["\u2764\ufe0f","\ufe0f",[[1,2]]],
  ["\u0301\u0301","\u0301",[[1,2]]],
  ["a\u0301b","a",[]],
  ["e\u0301","\u00e9",[[0,2]]],
  ["\u00e9","e\u0301",[[0,1]]],
  ["\ufb03","ff",[]],
  ["\u00dfs","s",[[1,2]]],
  ["abc","\u200b",[]],
  ["a\u0301\u0327","a\u0327\u0301",[[0,3]]],
  ["a\u0301\u0327","\u0327\u0301",[]]
 ];
 for(const[text,query,expected]of cases){const sources=source(text),result=occurrenceMatches(sources,query);assert.deepEqual(result.map(m=>[m.start,m.end]),expected,JSON.stringify([text,query]));for(const match of result){assert.equal(match.source,sources[0]);assert.equal(match.highlight,true);assert.equal(occurrenceExcerpt(match).match,text.slice(match.start,match.end));}assert.equal(occurrenceWindow(sources,query).count,expected.length);}
 assert.equal(searchNeedle(' Cafe\u0301 '),'café');assert.equal(searchFold('ΟΣ'),'οσ');assert.equal(searchFold('Straße ﬀ ẞ'),'strasse ff ss');
});
test('all-match API preserves source order, nonoverlap, trimming and window compatibility',()=>{
 const sources=[...source('ßß s'),{kind:'message',id:'m',text:'SS ss'}],all=occurrenceMatches(sources,' ss ');
 assert.equal(all.length,4);for(let i=0;i<all.length;i++)assert.deepEqual(occurrenceWindow(sources,'ss',i).active,all[i]);
 assert.deepEqual(occurrenceMatches(sources,' \r\n '),[]);assert.equal(occurrenceMatches(source('ababa'),'aba').length,1);
});
test('excerpts use native grapheme limits for message and nonmessage sources',()=>{
 const g='👩‍👩‍👧‍👦',text=g.repeat(100)+'needle'+g.repeat(100);
 for(const[kind,before,after]of[['title',48,72],['context',48,72],['message',40,64]]){
  const active=occurrenceMatches([{kind,id:'t',text}],'needle')[0];
  assert.deepEqual(occurrenceExcerpt(active),{before:'…'+g.repeat(before),match:'needle',after:g.repeat(after)+'…'});
 }
 const partial='x'.repeat(60)+'👩‍👩‍👧‍👦'+'y'.repeat(90);assert.deepEqual(occurrenceExcerpt(occurrenceMatches(source(partial),'👩')[0]),{before:'…'+'x'.repeat(48),match:'👩',after:'‍👩‍👧‍👦'+'y'.repeat(71)+'…'});
 const lines='a\r\nb\rc\nMATCH\r\nEND\r\nz\ry\nx';
 assert.deepEqual(occurrenceExcerpt(occurrenceMatches(source(lines),'MATCH\r\nEND')[0]),{before:'a b c ',match:'MATCH\r\nEND',after:' z y x'});
 const late='İ'.repeat(300)+'🙂'.repeat(200)+' needle '+'🙂'.repeat(200),e=occurrenceExcerpt(occurrenceMatches(source(late),'needle')[0]);assert.equal(e.match,'needle');assert.ok((e.before+e.match+e.after).isWellFormed());
});
test('only current canonical saved messages qualify: withdrawn/drafts/old revisions excluded, archived current text retained',()=>{
 const w=workspace('demo'),t=w.tasks[1];t.title='none';t.action='none';t.context='none';w.messages=[{id:'m',taskId:t.id,author:'local',model:null,createdAt:0,text:'old needle',replyTo:null,revisions:[{id:'r',author:'local',model:null,createdAt:1,text:'current match match'}],archivedRevision:'r'},{id:'withdrawn',taskId:t.id,author:'local',model:null,createdAt:0,text:'match',replyTo:null,withdrawnAt:1},{id:'other',taskId:w.tasks[2].id,author:'local',model:null,createdAt:0,text:'match',replyTo:null}];w.drafts=[{id:'draft',taskId:t.id,text:'match',replyTo:null}];validate(w);const s=occurrenceSources(w,t.id);assert.equal(occurrenceWindow(s,'needle').count,0);assert.equal(occurrenceWindow(s,'match').count,2);assert.equal(occurrenceWindow(s,'match',1).active.source.id,'m');assert.equal(searchTasks(w,'match').messageHits.get(t.id).id,'m');assert.equal(sameSources(s,occurrenceSources(w,t.id)),true);w.messages[0].withdrawnAt=2;assert.equal(sameSources(s,occurrenceSources(w,t.id)),false);
});
test('source comparison notices every displayed text/order/identity change and title propagation adds no false direct occurrence',()=>{
 const w=workspace('demo');w.tasks[0].title='parent needle';const child=w.tasks[1];child.title=child.action=child.context='unrelated';const s=occurrenceSources(w,child.id);assert.equal(searchTasks(w,'needle').matches.has(child.id),true);assert.equal(occurrenceWindow(s,'needle').count,0);child.action='needle';assert.equal(sameSources(s,occurrenceSources(w,child.id)),false);assert.equal(sameSources(s,[...s].reverse()),false);assert.deepEqual(occurrenceSources(w,'missing'),[]);
});
test('large repeated sources retain a late exact range and window cursor',()=>{
 const r=occurrenceWindow(source('a '.repeat(100000)),'a',99999);assert.equal(r.count,100000);assert.equal(r.active.start,199998);assert.equal(r.index,99999);
});
test('browsers without grapheme segmentation still count/navigate and preserve plain source with no unsafe highlight',()=>{
 const saved=Intl.Segmenter;try{Intl.Segmenter=undefined;const r=occurrenceWindow(source('Cafe\u0301 café'),'café',1);assert.equal(r.count,2);assert.equal(r.active.highlight,false);assert.equal(occurrenceMatches(source('ß ﬀ'),'ss')[0].highlight,false);assert.deepEqual(occurrenceExcerpt(r.active),{before:'',match:'',after:'Cafe\u0301 café'});}finally{Intl.Segmenter=saved;}
});

test('bulk excerpts segment each source once and retain exact individual results',()=>{
 const matches=occurrenceMatches(source('🙂 needle '.repeat(1000)),'needle'),original=Intl.Segmenter;let calls=0;
 try{Intl.Segmenter=class extends original{segment(text){calls++;return super.segment(text)}};const excerpts=occurrenceExcerpts(matches);assert.equal(calls,1);Intl.Segmenter=original;for(const i of [0,499,999])assert.deepEqual(excerpts[i],occurrenceExcerpt(matches[i]));}finally{Intl.Segmenter=original}
});

test('ASCII fast path retains general Unicode matcher offsets, expansion and nonoverlap',()=>{
 for(const text of ['SS s ASSIST ffi ff i I','ababa ABA.* [x]','line\r\nline',''])for(const query of ['ss','ß','ẞ','s','ffi','ﬃ','f','I','İ','ı','aba','.*','\r\n','[X]']){
  const ranges=value=>occurrenceMatches(source(value),query).map(m=>[m.start,m.end]);assert.deepEqual(ranges(text),ranges(text+'☃'),JSON.stringify([text,query]));
 }
});
