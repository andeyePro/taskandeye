import {test} from 'node:test';import assert from 'node:assert/strict';
const {typedDate}=await import('../.test-output/typed-date.mjs');
const now=new Date(2026,11,23,10,15).getTime(),at=(y,m,d,h=17,min=0)=>new Date(y,m-1,d,h,min).getTime(),read=(t,when=now,locale='en-GB')=>typedDate(t,when,locale);
const TAKEN=[
 ['Buy milk tomorrow 9am','Buy milk',at(2026,12,24,9)],['Buy milk tomorrow','Buy milk',at(2026,12,24)],['Ring the bank today','Ring the bank',at(2026,12,23)],
 ['Ring the bank today 4pm','Ring the bank',at(2026,12,23,16)],['Pay rent by tomorrow','Pay rent',at(2026,12,24)],['Send invoice tomorrow at 9.30am','Send invoice',at(2026,12,24,9,30)],
 ['Send invoice tomorrow 14:30','Send invoice',at(2026,12,24,14,30)],['Lunch with Ann tomorrow noon','Lunch with Ann',at(2026,12,24,12)],['Call Mum Friday','Call Mum',at(2026,12,25)],
 ['Ring the bank Friday','Ring the bank',at(2026,12,25)],['call mum friday','call mum',at(2026,12,25)],['Call Bob on Monday','Call Bob',at(2026,12,28)],['Finish the report by Thursday 5pm','Finish the report',at(2026,12,24,17)],
 ['Book the van Saturday 8am','Book the van',at(2026,12,26,8)],['Water the plants Sunday','Water the plants',at(2026,12,27)],['Call Bob Fri','Call Bob',at(2026,12,25)],
 ['Call Bob Sat 3pm','Call Bob',at(2026,12,26,15)],['Mow the lawn by Sun','Mow the lawn',at(2026,12,27)],['Order the turkey 24 Dec','Order the turkey',at(2026,12,24)],
 ['Tax return 31 January','Tax return',at(2027,1,31)],['Renew passport 3 Jan 9am','Renew passport',at(2027,1,3,9)],['Send card on 1st May','Send card',at(2027,5,1)],
 ['Board papers Thursday 24 Dec 9am','Board papers',at(2026,12,24,9)],['Renew the lease 2 Feb 2028','Renew the lease',at(2028,2,2)],['Party on the 31st Dec','Party',at(2026,12,31)],
 ['Take the bins out in 3 days','Take the bins out',at(2026,12,26)],['Chase the plumber in two weeks','Chase the plumber',at(2027,1,6)],['Check the seedlings in a week','Check the seedlings',at(2026,12,30)],
 ['Check the oven in 1 day 7pm','Check the oven',at(2026,12,24,19)],['Buy milk 9am tomorrow','Buy milk',at(2026,12,24,9)],['Meet Jo at 5pm on Friday','Meet Jo',at(2026,12,25,17)],
 ['Ask May about lunch tomorrow','Ask May about lunch',at(2026,12,24)],['Ask May Friday','Ask May',at(2026,12,25)],['Buy milk, tomorrow 9am','Buy milk',at(2026,12,24,9)],['Buy milk tomorrow.','Buy milk',at(2026,12,24)],
 ['Email the Friday list Monday','Email the Friday list',at(2026,12,28)],
];
const LEFT=['Ask May about lunch','Ask May','Where Ann sat','Lunch in the sun','Buy sun','We were wed','Read The Sun','March with the band','Learn the quick march','Buy milk','Read USA Today','Watch Tomorrow',
 'Plan for tomorrow','Agenda for Friday','Minutes of 24 Dec','Things due after 24 Dec','Shop for Black Friday','Paint eggs for Easter Monday','Buy pancakes Shrove Tuesday','Every Monday','Bins every Monday','Report on last Friday','Prepare next Friday',
 'Cover Monday to Friday','Monday, Tuesday','Clean Saturday and Sunday','The day after tomorrow','What we did today','How it went today','Free tomorrow?','Tomorrow 9am','Friday','24 Dec','Call mum Wednesday','Buy milk tomorrow 9','Buy milk tomorrow at 5',
 'Buy milk tomorrow 5:30','Buy milk 9am','Pay invoice 20 Dec','Party 31 Feb','Order 24 Dec crackers','Around the World in 80 days','Tomorrow buy milk','Tidy the mon','Read chapter 4 may','Dinner Thursday 25 Dec','Ring 24','Score 24/12','Call Ann Dec 24','Standup today 9am','Read it in 1 days','Mon-Fri rota','Buy milk\ntomorrow','Room 24 Dec','iOS 18 Sep','Windows 10 Oct','Version 2 March','Fix the bug seen today','Sort what came today'];
test(`${TAKEN.length} titles that end in a date: the words before it, and when`,()=>{for(const [text,title,when] of TAKEN){const r=read(text);assert.ok(r,`taken: ${text}`);assert.deepEqual([r.title,new Date(r.at).toString()],[title,new Date(when).toString()],text);}});
test(`${LEFT.length} titles left as they are`,()=>{for(const text of LEFT)assert.equal(read(text),null,text);});
test('the day and month follow the device: "Dec 24" only where the month comes first',()=>{assert.equal(read('Call Ann Dec 24',now,'en-US').at,at(2026,12,24));assert.equal(read('Call Ann 24 Dec',now,'en-US').at,at(2026,12,24));});
test('with no time it is the end of the working day, or the end of today once that has passed',()=>{assert.equal(read('Ring the bank today',at(2026,12,23,18)).at,at(2026,12,23,23,59));});
test('what was taken is said back, to be put in the title again',()=>{assert.equal(read('Pay rent by tomorrow').phrase,'by tomorrow');assert.equal(read('Buy milk tomorrow 9am').phrase,'tomorrow 9am');});
