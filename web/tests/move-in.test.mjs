import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {MOVE_MAX_ROWS,moveIn,moveRow,notesOf,readMove,total,withoutFinished} from '../.test-output/move-in.mjs';
import {csvRows,todoistDate} from '../.test-output/move-todoist.mjs';
import {ANSWER_MAX_TASKS,interviewPrompt,readAnswer} from '../.test-output/move-answer.mjs';
import {columnsOf} from '../.test-output/sqlite-file.mjs';
import {validate,workspace} from '../.test-output/model.mjs';
import {activateDependencies} from '../.test-output/dependency-policy.mjs';
import {applyStep,recordStep} from '../.test-output/undo-history.mjs';

const MADE=Date.parse('2026-12-20T12:00:00Z'),file=(name,data)=>({name,bytes:typeof data==='string'?new TextEncoder().encode(data):new Uint8Array(data),modified:MADE});
const decimal=()=>({...workspace('empty'),priorityPolicy:'decimal-v1',version:2,requiredFeatures:['decimal-priority-v1']});
const add=(move,into=decimal())=>{const r=moveIn(into,move);return{...r,by:title=>r.workspace.tasks.find(t=>t.title===title)};};
const local=(...a)=>new Date(...a).getTime();
const refused=(fn,say)=>assert.throws(fn,e=>{assert.equal(e.constructor.name,'MoveProblem',String(e.stack));assert.match(e.message,say);assert.match(e.message,/Nothing has changed\.$/);return true;});

const HEAD='TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE,DURATION,DURATION_UNIT,DEADLINE,DEADLINE_LANG';
const TODOIST=`﻿${HEAD}\r
meta,view_style=board,,,,,,,,,,,,\r
task,Book the hall @phone @on:mac,"Ask for the ""big"" room,\r
not the small one",1,1,Ana (11),,2027-02-03 10:30,en,Europe/London,45,minute,,\r
note,"Rang once [[file {""file_name"":""plan.pdf"",""file_url"":""https://example.com/plan.pdf""}]]",,,,Ben (22),,2026-11-01T16:08:26.405000Z,,,,,,\r
,,,,,,,,,,,,,\r
task,Compare prices,,4,2,Ana (11),Ben (22),4 Jan,en,Europe/London,,None,2027-01-09,en\r
section,Every week,,,,,,,,,,,,\r
task,Water the plants,,3,1,Ana (11),,every monday,en,Europe/London,,None,,\r
task,Post the forms,,2,4,Ana (11),,mañana,es,Europe/London,2,day,,\r
`;
test('Todoist: projects, sections, levels, labels, dates, comments; what has no field here is in the notes',()=>{
 const move=readMove([file('Summer fair [2203306141].csv',TODOIST)]),{by,workspace:w}=add(move);
 assert.equal(by('From Todoist').parent,null);assert.equal(by('Summer fair').parent,by('From Todoist').id);
 assert.match(by('Summer fair').context,/view_style=board/);
 const hall=by('Book the hall');
 assert.equal(hall.parent,by('Summer fair').id);assert.equal(hall.priority,'3');assert.equal(hall.estimate,45);
 assert.equal(hall.due,Date.parse('2027-02-03T10:30:00Z'),'in the row’s own time zone');
 assert.deepEqual(hall.tags,['phone'],'a label that would tie the task to a device here is only words');
 assert.equal(hall.context,'Ask for the "big" room,\nnot the small one\n\nFrom Todoist:\n- Labels: on:mac\n- Comment by Ben, 2026-11-01: Rang once plan.pdf: https://example.com/plan.pdf');
 const prices=by('Compare prices');
 assert.equal(prices.parent,hall.id);assert.equal(prices.priority,'1');assert.equal(prices.estimate,15);
 assert.equal(prices.due,local(2027,0,9,17),'the deadline is the deadline');assert.equal(prices.softTarget,Date.parse('2027-01-04T17:00:00Z'));
 assert.match(prices.context,/- Date: 4 Jan\n- Assigned to: Ben$/);
 const plants=by('Water the plants');
 assert.equal(plants.parent,by('Every week').id);assert.equal(plants.due,null);assert.equal(plants.repeat,undefined);assert.equal(plants.priority,'1.5');assert.match(plants.context,/- Repeats: every monday/);
 const forms=by('Post the forms');
 assert.equal(forms.parent,plants.id,'a level with none above it goes one deeper at most');assert.match(forms.context,/- Date: mañana\n- Duration: 2 day/);
 assert.deepEqual(move.left,['Todoist’s export has no finished tasks.','1 task repeats in Todoist. How often is in its notes: set Repeat here.','1 date couldn’t be read and is in the notes.','1 comment goes in the notes.']);
 assert.deepEqual(validate(w),w);
});
test('Todoist: an older export without DESCRIPTION, several files at once, and a column added later',()=>{
 const old='TYPE,CONTENT,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE\ntask,Old one,4,1,Ana (1),,,en,Europe/London\n',newer='TYPE,CONTENT,PRIORITY,INDENT,REMINDER_OFFSET\ntask,New one,4,1,30\n';
 const {by}=add(readMove([file('Home.csv',old),file('Work.csv',newer)]));
 assert.equal(by('Old one').parent,by('Home').id);assert.equal(by('Old one').context,'');assert.equal(by('New one').parent,by('Work').id);assert.match(by('New one').context,/REMINDER_OFFSET: 30/);
});
test('Todoist dates: plain ones only, the nearest year when none is written',()=>{
 const at=words=>todoistDate(words,'UTC',MADE);
 for(const [words,iso] of [['2027-03-04','2027-03-04T17:00'],['2027-03-04T08:05:00','2027-03-04T08:05'],['4 Jan','2027-01-04T17:00'],['19 Dec','2026-12-19T17:00'],['Dec 31 @ 9:15','2026-12-31T09:15'],['December 31, 2028','2028-12-31T17:00'],['1 Feb 2027 at 3pm','2027-02-01T15:00'],['Feb 29 2028','2028-02-29T17:00']])assert.equal(at(words),Date.parse(iso+'Z'),words);
 for(const words of ['every 4 Jan','tomorrow','31 Feb 2027','2027-02-30','4 Janvier','Marble 4','3','4 Jan 25:00',''])assert.equal(at(words),undefined,words);
});
test('CSV: quotes, commas and line breaks inside a field; one never closed is refused',()=>{
 assert.deepEqual(csvRows('a,"b,""c""\nd",\r\n"",e','x.csv'),[['a','b,"c"\nd',''],['','e']]);
 refused(()=>csvRows('a,"b','x.csv'),/cut short/);
});

const day=(y,m,d)=>y<<16|m<<12|d<<7;
// A database with Things' own table shapes, enough rows for a table to need more than one page, and one long note.
function things(change=()=>{},{wal=false}={}){
 const dir=mkdtempSync(join(tmpdir(),'taskandeye-move-')),path=join(dir,'main.sqlite'),db=new DatabaseSync(path);
 try{
  db.exec(`PRAGMA journal_mode=${wal?'WAL':'DELETE'};
CREATE TABLE TMTask ("uuid" TEXT PRIMARY KEY, "creationDate" REAL, "type" INTEGER, "status" INTEGER, "stopDate" REAL, "trashed" INTEGER, "title" TEXT, "notes" TEXT, "start" INTEGER,
 "startDate" INTEGER, -- REAL -> INTEGER, (and a comma
 "startBucket" INTEGER, "reminderTime" INTEGER, "deadline" INTEGER, "index" INTEGER, "area" TEXT, "project" TEXT, "heading" TEXT, "rt1_repeatingTemplate" TEXT, "rt1_recurrenceRule" BLOB);
CREATE TABLE 'TMArea' ('uuid' TEXT PRIMARY KEY, 'title' TEXT, 'index' INTEGER);CREATE TABLE 'TMTag' ('uuid' TEXT PRIMARY KEY, 'title' TEXT, 'parent' TEXT);
CREATE TABLE 'TMTaskTag' ('tasks' TEXT NOT NULL, 'tags' TEXT NOT NULL);CREATE TABLE 'TMAreaTag' ('areas' TEXT NOT NULL, 'tags' TEXT NOT NULL);
CREATE TABLE 'TMChecklistItem' ('uuid' TEXT PRIMARY KEY, 'title' TEXT, 'status' INTEGER, 'stopDate' REAL, 'index' INTEGER, 'task' TEXT);`);
  db.exec('BEGIN');
  const put=(table,row)=>db.prepare(`INSERT INTO ${table} (${Object.keys(row).map(k=>`"${k}"`).join(',')}) VALUES (${Object.keys(row).map(()=>'?').join(',')})`).run(...Object.values(row));
  const task=(uuid,title,more={})=>put('TMTask',{uuid,title,type:0,status:0,trashed:0,start:1,index:0,creationDate:1790000000.5,...more});
  put('TMArea',{uuid:'A',title:'Family',index:0});put('TMTag',{uuid:'T1',title:'Errand',parent:null});put('TMTag',{uuid:'T2',title:'Shops',parent:'T1'});
  task('P','Paint the shed',{type:1,area:'A',deadline:day(2027,5,1)});task('H','Colours',{type:2,project:'P',index:1});
  task('1','Buy brushes',{heading:'H',notes:'Long note. '.repeat(2000)});put('TMTaskTag',{tasks:'1',tags:'T2'});
  put('TMChecklistItem',{uuid:'c2',title:'Small brush',status:0,index:5,task:'1'});put('TMChecklistItem',{uuid:'c1',title:'Big brush',status:3,stopDate:1790000500,index:-5,task:'1'});
  task('2','Clear the bench',{project:'P',index:9,start:2,startDate:day(2027,4,2),reminderTime:12<<26|34<<20});
  task('3','Sort the loft',{start:2});task('4','Ring Sam',{start:0});task('5','Old idea',{status:2,stopDate:1790000600});task('6','Thrown away',{trashed:1});
  task('7','Bins out',{start:2,'rt1_recurrenceRule':Buffer.from('<plist><dict><key>fu</key><integer>256</integer><key>fa</key><integer>1</integer></dict></plist>')});
  task('8','Bins out',{'rt1_repeatingTemplate':'7',deadline:day(2027,1,4)});
  task('Q','Binned project',{type:1,trashed:1});task('9','Inside the bin',{project:'Q'});
  for(let i=0;i<300;i++)task(`f${i}`,`Finished job ${i}`,{status:3,stopDate:1790000000+i,area:'A',index:100+i});
  db.exec('COMMIT');change(db,{put,task});
  const files=[file('main.sqlite',readFileSync(path))];if(wal)files.push(file('main.sqlite-wal',readFileSync(path+'-wal')));return files;
 }finally{db.close();rmSync(dir,{recursive:true});}
}
test('Things: areas, projects, headings, checklists, tags, dates and finished to-dos, from its own database',()=>{
 const move=readMove(things()),{by,workspace:w}=add(move);
 const shed=by('Paint the shed');
 assert.equal(shed.parent,by('Family').id);assert.equal(shed.due,local(2027,4,1,17));assert.equal(by('Colours').parent,shed.id);
 const brushes=by('Buy brushes');
 assert.equal(brushes.parent,by('Colours').id);assert.deepEqual(brushes.tags,['Errand/Shops']);assert.ok(brushes.context.startsWith('Long note. '.repeat(2000).trimEnd()+'\n\nFrom Things:'),'a note over several pages is whole');
 assert.deepEqual(w.tasks.filter(t=>t.parent===brushes.id).map(t=>[t.title,t.state]),[['Big brush','done'],['Small brush','open']]);
 const bench=by('Clear the bench');
 assert.equal(bench.holdUntil,local(2027,3,2));assert.match(bench.context,/- Reminder: 12:34/);assert.ok(w.tasks.indexOf(bench)<w.tasks.indexOf(by('Colours')),'a project’s own to-dos come before its headings');
 assert.deepEqual(by('Sort the loft').tags,['someday']);assert.equal(by('Ring Sam').parent,by('Inbox').id);
 assert.equal(by('Old idea').state,'dropped');assert.match(by('Old idea').context,/- Cancelled: 2026-/);
 assert.equal(w.tasks.filter(t=>t.title==='Bins out').length,1,'the pattern behind a repeat is not a second task');assert.match(by('Bins out').context,/Repeats, by Things’ own rule: fu 256, fa 1/);
 assert.equal(w.tasks.filter(t=>t.state==='done').length,301);assert.equal(by('Thrown away'),undefined);assert.equal(by('Inside the bin'),undefined);
 assert.deepEqual(move.left,['3 items in the Trash stay in Things.','1 task repeats in Things. Set Repeat on it here.']);
});
test('Things: what is saved only in main.sqlite-wal is read with it',()=>{
 const files=things((db,{task})=>{db.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA wal_autocheckpoint=0');task('new','Added a moment ago');},{wal:true});
 assert.ok(add(readMove(files)).by('Added a moment ago'));
 assert.equal(add(readMove(files.slice(0,1))).by('Added a moment ago'),undefined,'without it, the database as last folded in');
 refused(()=>readMove(files.slice(1)),/main\.sqlite as well/);
});
test('Things: another app’s database, an older Things and damaged files are refused, never a hang or a half-read',()=>{
 refused(()=>readMove(things(db=>db.exec('ALTER TABLE TMTask RENAME TO Other'))),/isn’t from Things/);
 refused(()=>readMove(things(db=>db.exec('ALTER TABLE TMTask RENAME COLUMN deadline TO dueDate'))),/older or newer Things/);
 const [{bytes}]=things();
 for(const length of [100,4096,9000,bytes.length-4096])refused(()=>readMove([file('main.sqlite',bytes.slice(0,length))]),/damaged|isn’t from Things/);
 let seed=7;const random=n=>(seed=(seed*1103515245+12345)%2147483648)%n;
 for(let i=0;i<300;i++){const broken=bytes.slice();for(let k=0;k<8;k++)broken[100+random(random(2)?4000:broken.length-100)]=random(256);try{readMove([file('main.sqlite',broken)]);}catch(e){assert.equal(e.constructor.name,'MoveProblem',String(e.stack));}}
});
test('SQLite: a table’s columns are read past quotes, comments and constraints',()=>{
 assert.deepEqual(columnsOf(`CREATE TABLE x ('a b' TEXT DEFAULT ',', "c""d" INT, -- no, (\n [e] NUMERIC(3,4), f, PRIMARY KEY(f, 'a b'))`),['a b','c"d','e','f']);
});

const ICS=body=>`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Apple Inc.//Mac OS X 10.9.3//EN\r\nBEGIN:VTIMEZONE\r\nTZID:America/Denver\r\nEND:VTIMEZONE\r\n${body.trim().replace(/\n/g,'\r\n')}\r\nEND:VCALENDAR\r\n`;
const REMINDERS=ICS(`BEGIN:VTODO
UID:one
CREATED:20260526T161339Z
SUMMARY:Collect the parcel\\, before noon
DESCRIPTION:Take the card\\nand some
  ID
DTSTART;TZID=America/Denver:20270131T150000
DUE;TZID=America/Denver:20270131T150000
PRIORITY:1
URL:https://example.com/parcel
BEGIN:VALARM
TRIGGER;VALUE=DATE-TIME:20270131T220000Z
ACTION:DISPLAY
END:VALARM
BEGIN:VALARM
TRIGGER;VALUE=DATE-TIME:19760401T005545Z
X-APPLE-PROXIMITY:DEPART
X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-APPLE-RADIUS=100;X-TITLE="Invented Street: 1":geo:1.5,2.5
END:VALARM
END:VTODO
BEGIN:VTODO
UID:three
SUMMARY:Find the card
RELATED-TO:one
STATUS:COMPLETED
COMPLETED:20260527T080000Z
END:VTODO
BEGIN:VTODO
UID:two
SUMMARY:Pay the rent
DUE;VALUE=DATE:20270201
PRIORITY:9
RRULE:FREQ=MONTHLY
CATEGORIES:Home,Money
END:VTODO
BEGIN:VEVENT
UID:e
SUMMARY:A birthday
END:VEVENT`);
test('Reminders: dates in their zone, steps, priorities, finished ones, alarms and places, from an .ics file',()=>{
 const move=readMove([file('Errands.ics',REMINDERS)]),{by}=add(move);
 const parcel=by('Collect the parcel, before noon');
 assert.equal(parcel.parent,by('Errands').id);assert.equal(parcel.due,Date.parse('2027-01-31T22:00:00Z'));assert.equal(parcel.priority,'3');
 assert.equal(parcel.context,'Take the card\nand some ID\n\nFrom Reminders:\n- Reminder on leaving Invented Street: 1 (geo:1.5,2.5)\n- URL: https://example.com/parcel\n- Created: 2026-05-26');
 assert.equal(by('Find the card').parent,parcel.id);assert.equal(by('Find the card').state,'done');
 const rent=by('Pay the rent');
 assert.equal(rent.due,local(2027,1,1,17));assert.equal(rent.priority,'1.5');assert.deepEqual(rent.tags,['Home','Money']);assert.match(rent.context,/- Repeats: FREQ=MONTHLY/);
 assert.deepEqual(move.left,['1 task repeats in Reminders. How often is in its notes: set Repeat here.','1 calendar event is left out: only reminders come in.']);
});
test('Reminders: a circle of steps stays flat, and a file cut short is refused',()=>{
 const todo=(uid,parent)=>`BEGIN:VTODO\nUID:${uid}\nSUMMARY:${uid}\nRELATED-TO:${parent}\nEND:VTODO`;
 assert.equal(total(readMove([file('a.ics',ICS([todo('a','b'),todo('b','a'),todo('c','c')].join('\n')))]).rows),4);
 refused(()=>readMove([file('a.ics',REMINDERS.slice(0,400))]),/cut short|isn’t calendar text/);
});

test('files Task&I does not know, a ZIP, and two apps at once are refused by name',()=>{
 refused(()=>readMove([file('list.csv','title,done\nx,1\n')]),/“list\.csv” isn’t an export Task&I knows/);
 refused(()=>readMove([file('backup.zip','PK\u0003\u0004')]),/is a ZIP\. Open it first/);
 refused(()=>readMove([file('photo.png',[0x89,0x50,0xff,0xfe])]),/isn’t a text file/);
 refused(()=>readMove([file('a.csv',TODOIST),file('b.ics',REMINDERS)]),/different apps/);
 refused(()=>readMove([file('a.csv',HEAD+'\n')]),/no tasks/);
});
test('a long title keeps its start, whole in the notes; an empty one is Untitled; finished ones can be left out',()=>{
 const long='word '.repeat(150).trim(),row=moveRow(long),{workspace:w}=add({app:'Things',rows:[row,moveRow(' ')],left:[]});
 assert.equal([...w.tasks[1].title].length,500);assert.ok(w.tasks[1].context.includes(long));assert.equal(w.tasks[2].title,'Untitled');
 const rows=[moveRow('a',{state:'done'}),moveRow('b',{state:'done',children:[moveRow('c'),moveRow('d',{state:'dropped'})]})];
 assert.deepEqual(withoutFinished(rows).map(r=>[r.title,r.children.map(c=>c.title)]),[['b',['c']]]);
 refused(()=>add({app:'Things',rows:Array.from({length:MOVE_MAX_ROWS+1},()=>moveRow('x')),left:[]}),/10,001 tasks, more than the 10,000/);
});
test('a workspace that records when a task was finished keeps it there; one that does not has it in the notes',()=>{
 const row=moveRow('Done long ago',{state:'done',finishedAt:Date.parse('2026-03-04T05:06:07Z')});
 const kept=moveIn(activateDependencies(decimal()),{app:'Things',rows:[row],left:[]}).workspace.tasks[1];
 assert.equal(kept.completedAt,'2026-03-04T05:06:07.000Z');assert.equal(kept.context,'');
 assert.match(notesOf(row,'Things',false),/- Finished: 2026-03-04/);
});
test('one Undo takes everything back, quickly, and leaves alone what was there and what was changed since',()=>{
 const before=add({app:null,rows:[moveRow('Mine')],left:[]}).workspace;
 const rows=Array.from({length:90},(_,i)=>moveRow(`List ${i}`,{children:Array.from({length:99},(_,k)=>moveRow(`Item ${i}.${k}`,{notes:'Some notes. '.repeat(20)}))}));
 const after=moveIn(before,{app:'Things',rows,left:[]}).workspace,step=recordStep(before,after,'added from Things',null);
 assert.equal(step.blocked,undefined);assert.equal(after.tasks.length,9002);
 const start=performance.now(),undone=applyStep(after,step,'undo');
 assert.ok(performance.now()-start<10000,'not a look through everything for each task');
 assert.deepEqual(undone.workspace.tasks,before.tasks);assert.deepEqual(undone.skipped,[]);
 const small=moveIn(before,{app:'Things',rows:[moveRow('A'),moveRow('B')],left:[]}).workspace,few=recordStep(before,small,'added',null);
 small.tasks[2].title='A, edited';
 const partly=applyStep(small,few,'undo');
 assert.deepEqual(partly.workspace.tasks.map(t=>t.title),['Mine','From Things','A, edited']);assert.ok(partly.skipped.includes('A, edited'));
});

const answer=tasks=>JSON.stringify({format:'move-in-1',tasks});
test('Clean slate: the prompt’s own example is a good answer, with or without words round it',()=>{
 const prompt=interviewPrompt(Date.parse('2026-12-23T12:00:00Z')),move=readAnswer(prompt);
 assert.match(prompt,/Today is 2026-12-23/);assert.match(prompt,/one short question at a time/);
 const {workspace:w,by,top}=add(move);
 assert.equal(by('Plan the summer fair').parent,null,'at the top of the list, under nothing');assert.equal(top,by('Plan the summer fair').id);
 assert.equal(by('Plan the summer fair').priority,'3');assert.equal(by('Plan the summer fair').due,local(2027,5,12,17));
 assert.equal(by('Ring the school about the hall').due,local(2027,0,15,12));assert.equal(by('Ask Sam to run the raffle').holdUntil,local(2027,3,1));
 assert.equal(w.tasks.length,3);assert.equal(readAnswer(answer([{title:'Bare JSON'}])).rows[0].title,'Bare JSON');
});
test('Clean slate: a bad answer is refused, saying which task and why',()=>{
 const bad=(tasks,say)=>refused(()=>readAnswer(answer(tasks)),say);
 bad([{title:'Fine'},{title:'Book venue',deadline:'next Friday'}],/^Task 2, “Book venue”: the deadline “next Friday” isn’t a date like 2027-01-31/);
 bad([{title:'x',steps:[{title:'y',deadline:'2027-02-30'}]}],/^Task 1\.1, “y”: the deadline “2027-02-30”/);
 bad([{title:'x',start:'2027-01-01T09:00'}],/the start “2027-01-01T09:00”/);
 bad([{title:''}],/Task 1: has no title/);bad([{title:7}],/has no title/);bad(['x'],/isn’t a task/);
 bad([{title:'a\nb'}],/one line of plain text/);bad([{title:'a‮b'}],/one line of plain text/);bad([{title:'x'.repeat(501)}],/over 500/);
 bad([{title:'x',tags:['agent:claude']}],/doesn’t know, “tags”/);bad([{title:'x',id:'1'}],/doesn’t know, “id”/);
 refused(()=>readAnswer('{"format":"move-in-1","tasks":[{"title":"x","__proto__":{"state":"done"}}]}'),/“__proto__”/);
 bad([{title:'x',importance:'3'}],/isn’t 1, 2 or 3/);bad([{title:'x',importance:9}],/isn’t 1, 2 or 3/);bad([{title:'x',notes:{}}],/aren’t text/);bad([{title:'x',notes:'a\u0000b'}],/hidden characters/);bad([{title:'x',steps:'y'}],/aren’t a list/);
 let deep={title:'6'};for(let i=5;i;i--)deep={title:String(i),steps:[deep]};bad([deep],/deeper than 5 levels/);
 bad(Array.from({length:ANSWER_MAX_TASKS+1},()=>({title:'x'})),/501 tasks/);bad([],/no tasks/);
 bad(Array.from({length:9},()=>({title:''})),/And 4 more problems/);
});
test('Clean slate: what is not the list at all is told apart',()=>{
 refused(()=>readAnswer('  '),/Paste your AI’s answer first/);
 refused(()=>readAnswer('Sure! Which app are you leaving?'),/isn’t the list/);
 refused(()=>readAnswer('{“format”: “move-in-1”, “tasks”: []}'),/curly/);
 refused(()=>readAnswer('```json\n{"format":"move-in-1","tasks":[{"title":"x"\n```'),/cut short/);
 refused(()=>readAnswer('{"format":"move-in-1","tasks":[,]}'),/isn’t valid JSON/);
 refused(()=>readAnswer('```json\n{}\n```\nor\n```json\n{}\n```'),/several code blocks/);
 refused(()=>readAnswer('{"format":"other","tasks":[]}'),/must start with/);
 refused(()=>readAnswer('{"format":"move-in-1","tasks":[{"title":"x"}],"run":"y"}'),/“run” isn’t a field/);
});
