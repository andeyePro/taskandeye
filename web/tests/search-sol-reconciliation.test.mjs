import{test}from'node:test';
import assert from'node:assert/strict';
import{occurrenceMatches,reconcileOccurrenceIndex}from'../.test-output/search-occurrences.mjs';

const source=(kind,id,text)=>({kind,id,text});
const matches=sources=>occurrenceMatches(sources,'needle');

test('Sol search: preserve second message occurrence when earlier fields gain matches and Unicode offsets move',()=>{
 const before=matches([source('title','task','needle'),source('message','reply','needle and needle')]);
 const after=matches([source('title','task','needle needle'),source('context','task','needle'),source('message','reply','🙂 updated needle and needle')]);
 const index=reconcileOccurrenceIndex(before,after,2);
 assert.equal(index,4);
 assert.equal(after[index].source.id,'reply');
 assert.equal(after[index].start,'🙂 updated needle and '.length);
 assert.equal(before[2].start,11);
});

test('Sol search: preserve Notes identity when title shares its task ID and earlier matches disappear',()=>{
 const before=matches([source('title','task','needle needle'),source('context','task','needle needle')]);
 const after=matches([source('title','task','no match'),source('context','task','prefix needle needle')]);
 assert.equal(reconcileOccurrenceIndex(before,after,3),1);
});

test('Sol search: follow canonical message through reordering rather than a numeric global index',()=>{
 const before=matches([source('message','first','needle'),source('message','selected','needle needle')]);
 const after=matches([source('message','selected','needle needle'),source('message','first','needle')]);
 assert.equal(reconcileOccurrenceIndex(before,after,2),1);
});

test('Sol search: missing source or match ordinal resets to first, including no remaining matches',()=>{
 const before=matches([source('title','task','needle'),source('message','reply','needle needle')]);
 for(const after of [matches([source('title','task','needle')]),matches([source('title','task','needle'),source('message','reply','needle')]),[]]){
  assert.equal(reconcileOccurrenceIndex(before,after,2),0);
 }
 assert.equal(reconcileOccurrenceIndex([],before,0),0);
 assert.equal(reconcileOccurrenceIndex(before,before,100),0);
 assert.equal(reconcileOccurrenceIndex(before,before,0),0);
});
