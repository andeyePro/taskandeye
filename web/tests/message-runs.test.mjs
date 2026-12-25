import{test}from'node:test';
import assert from'node:assert/strict';
import{RUN_GAP,dayLabel,dayStarts,deliveryMark,namesShown,runStarts,sendFailed,statusPost,taken}from'../.test-output/message-runs.mjs';

const at=minutes=>new Date(2026,10,16,9,0).getTime()+minutes*60_000;
const own=(minutes,to='agent:claude')=>({side:'own',sender:'You',to,at:at(minutes)});
const claude=minutes=>({side:'other',sender:'Claude',to:'owner',at:at(minutes)});

test('a run is one sender to one recipient with no gap over five minutes, and only its first message is headed',()=>{
 assert.equal(RUN_GAP,5*60_000);
 assert.deepEqual(runStarts([own(0),own(1),own(6),claude(7),claude(7),own(8)]),[true,false,false,true,false,true]);
 assert.deepEqual(runStarts([own(0),own(5.5)]),[true,true],'more than five minutes apart starts again');
 assert.deepEqual(runStarts([own(0),own(1,'owner'),own(2,'owner')]),[true,true,false],'a new recipient starts again');
 assert.deepEqual(runStarts([own(9),own(1)]),[true,true],'a threaded reply earlier than the message above it starts again');
 assert.deepEqual(runStarts([own(-542),own(-538)]),[true,true],'a run ends at midnight');
 assert.deepEqual(runStarts([]),[]);
});

test('a day line opens the first message of each day, named Today, Yesterday or by its date',()=>{
 const now=at(0);
 assert.deepEqual(dayStarts([own(-542),own(-538),own(0),claude(1)]),[true,true,false,false]);
 assert.deepEqual(dayStarts([]),[]);
 assert.equal(dayLabel(at(-540),now),'Today');
 assert.equal(dayLabel(at(-541),now),'Yesterday');
 const earlier=new Date(2026,10,9,12).getTime(),lastYear=new Date(2025,10,16,12).getTime();
 assert.equal(dayLabel(earlier,now),new Date(earlier).toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'}));
 assert.doesNotMatch(dayLabel(earlier,now),/2026/,'no year this year');
 assert.match(dayLabel(lastYear,now),/2025/,'the year when it is another year');
});

test('a status line is never headed and breaks the run around it',()=>{
 const line={side:'system',sender:'Claude',to:'owner',at:at(1)};
 assert.deepEqual(runStarts([claude(0),line,claude(2)]),[true,false,true]);
 assert.deepEqual(runStarts([line,line]),[false,false]);
});

test('names show only with more than one other sender in view',()=>{
 assert.equal(namesShown([own(0),claude(1),claude(2)]),false);
 assert.equal(namesShown([claude(0),{side:'other',sender:'Codex',at:at(1)}]),true);
 assert.equal(namesShown([claude(0),{side:'system',sender:'Codex',at:at(1)}]),false,'a status line is not a party');
 assert.equal(namesShown([own(0)]),false);
});

test('a message is delivered once synced, failed when its save or sync failed, and unmarked while merely waiting',()=>{
 assert.equal(deliveryMark(true,false,false),'delivered');
 assert.equal(deliveryMark(true,true,false),'delivered','a failure elsewhere does not unsend a synced message');
 assert.equal(deliveryMark(false,true,false),'failed');
 assert.equal(deliveryMark(false,false,false),'pending','saved here, not yet synced, no failure: not sent yet (owner 19 Nov 2026: never no mark)');
 assert.equal(deliveryMark(false,true,true),'failed','an agent cannot have taken what never left');
});

test('a message is read only when an agent it was for has written on the task since',()=>{
 const evidence=[{agent:'claude',at:at(5)},{agent:'codex',at:at(9)},{agent:undefined,at:at(20)}];
 assert.equal(taken(at(1),'claude',evidence),true);
 assert.equal(taken(at(6),'claude',evidence),false,'an earlier reply is no evidence');
 assert.equal(taken(at(5),'claude',evidence),false,'a post at the same moment is not after it');
 assert.equal(taken(at(1),'codex',[{agent:'claude',at:at(5)}]),false,'another agent’s reply is no evidence');
 assert.equal(taken(at(1),undefined,evidence),false,'no agent it was for: a person leaves no evidence');
 assert.equal(deliveryMark(true,false,true),'read');
});

test('◌, ○, ✓, working, ✕: while the agent it was for works on the task, its picture takes the place of ○ or ✓',()=>{
 assert.equal(deliveryMark(true,false,false,true),'working');assert.equal(deliveryMark(true,false,true,true),'working','working wins over an earlier read');
 assert.equal(deliveryMark(true,true,true,true),'working','a failure elsewhere does not hide it');
 assert.equal(deliveryMark(false,true,false,true),'failed','not while the message has not left');assert.equal(deliveryMark(false,false,false,true),'pending','not yet sent, so not working on it');
 assert.equal(deliveryMark(true,false,true,false),'read','once it ends, the tick is back');
});

test('seen: the agent’s connection took the task after the message was sent, before it works on it or writes',()=>{
 assert.equal(deliveryMark(true,false,false,false,true),'seen','instead of the bare ○');
 assert.equal(deliveryMark(true,false,true,false,true),'read','a tick from a post since still wins');
 assert.equal(deliveryMark(true,false,false,true,false),'working');
 assert.equal(deliveryMark(false,false,false,false,true),'pending','not while the message has not left');
 assert.equal(deliveryMark(true,false,false),'delivered','without delivery to the agent it stays ○');
});

test('an agent’s report of what it did to a task is a status line; anything else it writes is a message',()=>{
 assert.equal(statusPost('Claude','Closed by Claude: Invented: tidied and filed'),true);
 assert.equal(statusPost('Claude','Released by Claude: Invented: I can’t buy flowers'),true);
 assert.equal(statusPost('Claude','Done by Claude, waiting for the owner to confirm: Invented summary'),true);
 assert.equal(statusPost('Claude','Closed by Codex: Invented: not its own name'),false);
 assert.equal(statusPost('Claude','Question: Invented question?\nDefault: Invented default'),false);
 assert.equal(statusPost('Claude','I closed by hand: Closed by Claude: '),false);
});

test('a message in a send whose answer may yet come is not sent yet, unless a waiting comparison holds that send too',()=>{
 assert.equal(sendFailed(true,false,false),true,'cannot send, not in a send: failed');
 assert.equal(sendFailed(true,true,false),false,'in a send that may have landed: not sent yet');
 assert.equal(sendFailed(true,true,true),true,'held by a waiting comparison: failed');
 assert.equal(sendFailed(false,true,true),false,'nothing failing: never failed');
});
