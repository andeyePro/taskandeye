import{test}from'node:test';import assert from'node:assert/strict';
const{namedDay}=await import('../.test-output/named-day.mjs');
const TODAY='2026-12-23',of=(title,extra={},today=TODAY)=>namedDay({title,...extra},today)?.day??null;
test('a title or next action that names a later day gives that day',()=>{
 for(const[title,day]of[['Press the invented reset, on Christmas Eve','2026-12-24'],['Call the shop on Monday','2026-12-28'],['Send it on 5 January','2027-01-05'],['Send it on January 5th','2027-01-05'],['Send it on Tue 5 Jan 2027','2027-01-05'],['Post on the 1st of February','2027-02-01'],['Pay on 2026-12-30','2026-12-30'],['Tidy up on New Year\'s Day','2027-01-01'],['Not before Boxing Day: open the box','2026-12-26'],['Ring back tomorrow','2026-12-24']])assert.equal(of(title),day,title);
 assert.equal(of('Invented',{action:'Press it on Christmas Eve'}),'2026-12-24');
 assert.equal(namedDay({title:'Press it, on Christmas Eve'},TODAY).words,'on Christmas Eve');
});
test('today, a day gone by, a deadline and words that only look like a day give none',()=>{
 for(const title of['Do it on Wednesday','Send it on 23 December','What happened on 2026-12-01','Pay by Monday','Finish before Christmas Eve','Ring by tomorrow','Work on 3 marketing tasks','Focus on 40 December','Read up on sunflowers'])assert.equal(of(title),null,title);
 assert.equal(of('Press it, on Christmas Eve',{},'2026-12-24'),null,'on the day it can be done');
});
test('notes tell of other days, so only words that hold the task back count there',()=>{
 assert.equal(of('Invented',{notes:'He asked on Monday. The page changed on 4 January.'}),null);
 assert.equal(of('Invented',{notes:'Do this on Christmas Eve, not before.'}),'2026-12-24');
 assert.equal(of('Invented',{notes:'Wait until 4 January.'}),'2027-01-04');
});
