process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';
const m=await import('../.test-output/email-task.mjs');
const model=await import('../.test-output/model.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const e=await import('../.test-output/e2ee.mjs');
const h=await import('../.test-output/hosted.mjs');
const bytes=s=>new TextEncoder().encode(s.replace(/\n/g,'\r\n'));
const desk=(...tasks)=>({format:'taskandeye-web-validation',version:1,id:'ws',name:'Invented',priorityPolicy:'decimal-v1',tasks,entries:[],timer:null});
const plain=`From: "Ada Example" <ada@example.invalid>
To: inbox@in.task.andeye.com
Subject: =?UTF-8?Q?Caf=C3=A9_plans?= for Friday
Message-ID: <abc123@mail.gmail.com>
X-Gm-Message-State: invented
Content-Type: text/plain; charset=utf-8

Hello,

Could we move the meeting to 3pm?
> quoted earlier text
Thanks
Ada
--
Signature line
`;
const multipart=`From: Bob Sample <BOB@Example.invalid>
Subject: Invoice 42
Message-ID: <x9@mailer.example.invalid>
Content-Type: multipart/alternative; boundary="b1"

--b1
Content-Type: text/plain; charset=iso-8859-1
Content-Transfer-Encoding: quoted-printable

Please pay by Monday =E2=80=94 no, by Tuesday.=0A
Na=EFve line
--b1
Content-Type: text/html; charset=utf-8

<p>HTML version</p>
--b1--
`;
const forwarded=`From: Owner <owner@example.invalid>
Subject: Fwd: Lunch?
Message-ID: <fwd1@mail.gmail.com>
Content-Type: text/plain; charset=utf-8
Content-Transfer-Encoding: base64

${Buffer.from('FYI\n\n---------- Forwarded message ---------\nFrom: Cara Invented <cara@example.invalid>\nDate: Mon, 21 Dec 2026\nSubject: Lunch?\nTo: Owner <owner@example.invalid>\n\nAre you free on Thursday?\n').toString('base64')}
`;

test('a plain email: the subject decoded, the sender, the Message-ID, Gmail, and the first lines without quotes or signature',()=>{
 const p=m.parseEmail(bytes(plain));
 assert.equal(p.subject,'Café plans for Friday');assert.equal(p.from,'ada@example.invalid');assert.equal(p.fromName,'Ada Example');
 assert.equal(p.messageId,'abc123@mail.gmail.com');assert.equal(p.gmail,true);
 assert.equal(p.lines,'Hello,\nCould we move the meeting to 3pm?\nThanks\nAda');
});
test('multipart: the text part over the HTML one, quoted-printable in its charset; not Gmail',()=>{
 const p=m.parseEmail(bytes(multipart));
 assert.equal(p.from,'bob@example.invalid');assert.equal(p.subject,'Invoice 42');assert.equal(p.gmail,false);
 assert.match(p.lines,/^Please pay by Monday/);assert.match(p.lines,/Naïve line/);assert.doesNotMatch(p.lines,/HTML/);
});
test('a subject in raw UTF-8 reads as written',()=>{
 assert.equal(m.parseEmail(new TextEncoder().encode('From: a@example.invalid\r\nSubject: Réunion à 15h\r\n\r\nHi\r\n')).subject,'Réunion à 15h');
});
test('no email can hold up or break the reading: long runs in headers, tags and lines, and a cut through an emoji',()=>{
 const n=120_000,started=Date.now(),read=(head,body)=>m.parseEmail(bytes(`${head}\n\n${body}`));
 read(`From: ${'a'.repeat(n)}\nSubject: ${'=?'.repeat(n/2)}\nMessage-ID: ${'b'.repeat(n)}`,'*'.repeat(n)+'x');
 for(const run of ['<script','<','<style>'])read('From: a@example.invalid\nContent-Type: text/html',run.repeat(n/run.length));
 assert.ok(Date.now()-started<3000,`took ${Date.now()-started} ms`);
 assert.equal(read('From: a@example.invalid\nContent-Type: text/html','<style>p{}</style><p>Kept</p>').lines,'Kept');
 const long=m.parseEmail(new TextEncoder().encode(`From: ${'a'.repeat(1500)}@example.invalid\r\nSubject: ${'x'.repeat(299)}😀😀\r\n\r\n${'y'.repeat(598)}😀😀`));
 const w=desk(),t=m.emailTask(w,{id:'a',received:1},long);
 m.validateTaskEmail(t.email);assert.ok(t.title.isWellFormed()&&t.context.isWellFormed());
});
test('a forward is read for the sender and subject it forwards; its own Message-ID stays',()=>{
 const p=m.parseEmail(bytes(forwarded));
 assert.equal(p.from,'cara@example.invalid');assert.equal(p.fromName,'Cara Invented');assert.equal(p.subject,'Lunch?');
 assert.equal(p.messageId,'fwd1@mail.gmail.com');assert.equal(p.lines,'Are you free on Thursday?');
});
test('Reply needed aims two working days on, skipping the weekend',()=>{
 const fri=Date.UTC(2026,11,18,15,0),wed=Date.UTC(2026,11,16,9,0);
 assert.equal(new Date(m.replyTarget(fri)).toISOString(),'2026-12-22T15:00:00.000Z');
 assert.equal(new Date(m.replyTarget(wed)).toISOString(),'2026-12-18T09:00:00.000Z');
});
test('the task: subject as title, sender and first lines in notes, Reply needed on, its id the email’s, the feature declared',()=>{
 const w=desk(),received=Date.UTC(2026,11,21,10,0),t=m.emailTask(w,{id:'11111111-1111-4111-8111-111111111111',received},m.parseEmail(bytes(plain)));
 assert.equal(t.id,'11111111-1111-4111-8111-111111111111');assert.equal(t.title,'Café plans for Friday');
 assert.equal(t.context,'From: Ada Example <ada@example.invalid>\n\nHello,\nCould we move the meeting to 3pm?\nThanks\nAda');
 assert.deepEqual(t.email,{from:'ada@example.invalid',fromName:'Ada Example',subject:'Café plans for Friday',messageId:'abc123@mail.gmail.com',gmail:true,receivedAt:received,choice:'reply'});
 assert.equal(t.softTarget,m.replyTarget(received));
 assert.equal(m.addEmailTask(w,t),true);assert.equal(m.addEmailTask(w,structuredClone(t)),false);assert.equal(w.tasks.length,1);
 assert.ok(w.requiredFeatures.includes('email-task-v1'));assert.ok(model.WORKSPACE_FEATURES.includes('email-task-v1'));
 assert.ok(!model.workspaceFeatures(desk()).includes('email-task-v1'));
});
test('the choices: Read and Waiting take away the target Reply needed set, but not one the owner set',()=>{
 const w=desk(),t=m.emailTask(w,{id:'a',received:Date.UTC(2026,11,21,10,0)},m.parseEmail(bytes(plain)));
 assert.equal(m.setEmailChoice(t,'reply'),false);
 assert.equal(m.setEmailChoice(t,'read'),true);assert.equal(t.softTarget,undefined);assert.equal(t.email.choice,'read');
 assert.equal(m.setEmailChoice(t,'waiting'),true);assert.equal(t.email.choice,'waiting');
 assert.equal(m.setEmailChoice(t,'reply'),true);assert.equal(t.softTarget,m.replyTarget(t.email.receivedAt));
 t.softTarget=1;m.setEmailChoice(t,'read');assert.equal(t.softTarget,1);
});
test('Open email: Gmail by Message-ID, otherwise a mailto reply to the sender with Re:',()=>{
 assert.equal(m.openEmailUrl({from:'ada@example.invalid',subject:'Hi',messageId:'abc+1@mail.gmail.com',gmail:true,receivedAt:0,choice:'reply'}),'https://mail.google.com/mail/u/0/#search/rfc822msgid:abc%2B1%40mail.gmail.com');
 assert.equal(m.openEmailUrl({from:'bob@example.invalid',subject:'Invoice & more',messageId:'x9@mailer',receivedAt:0,choice:'reply'}),'mailto:bob@example.invalid?subject=Re%3A%20Invoice%20%26%20more');
 assert.equal(m.openEmailUrl({from:'bob@example.invalid',subject:'Re: Invoice',receivedAt:0,choice:'read'}),'mailto:bob@example.invalid?subject=Re%3A%20Invoice');
});
test('the stored field is checked: known keys, one-line strings, a choice of three',()=>{
 const ok={from:'a@b.invalid',subject:'S',receivedAt:1,choice:'read'};
 m.validateTaskEmail(undefined);m.validateTaskEmail(ok);
 for(const bad of [{...ok,extra:1},{...ok,choice:'later'},{...ok,subject:'a\nb'},{...ok,gmail:false},{...ok,receivedAt:-1},{...ok,fromName:''},null,[]])
  assert.throws(()=>m.validateTaskEmail(bad),/Invalid email on a task/);
});
test('two devices that make the same email’s task at once merge to one task',()=>{
 const base=desk(),email=m.parseEmail(bytes(plain)),item={id:'22222222-2222-4222-8222-222222222222',received:Date.UTC(2026,11,21,10,0)};
 const a=structuredClone(base),b=structuredClone(base);m.addEmailTask(a,m.emailTask(a,item,email));m.addEmailTask(b,m.emailTask(b,item,email));
 const merged=mergeWorkspaces(base,a,b,w=>w);
 assert.ok('workspace' in merged,merged.cannot);assert.equal(merged.workspace.tasks.length,1);
});

const sealAsService=(ik,acct,arkVersion,id,raw)=>e.seal(ik,'inbox',{acct,ark_version:arkVersion,id},raw);
class FakeInbox{
 constructor(){this.key=null;this.address=null;this.items=[];this.calls=[];}
 async inbox(){this.calls.push('inbox');return{address:this.address,key:this.key&&{ark_version:this.key.ark_version},items:this.items.slice(0,20),more:this.items.length>20};}
 async putInboxKey(b){this.calls.push('putInboxKey');this.key=b;return{ark_version:b.ark_version};}
 async newInboxAddress(){this.calls.push('newInboxAddress');if(!this.key)throw Error('inbox_key_missing');this.address='0123456789abcdefghjk@in.task.andeye.com';return{address:this.address};}
 async inboxOff(){this.address=null;return{address:null};}
 async deleteInboxItem(id){this.calls.push('delete:'+id);const n=this.items.length;this.items=this.items.filter(i=>i.id!==id);return{deleted:n!==this.items.length};}
}
const unlocked=()=>h.unlocked('33333333-3333-4333-8333-333333333333',2,crypto.getRandomValues(new Uint8Array(32)));

test('the inbox key: derived from ARK, certified under ASK over {acct, ark_version, ik}, published once per ARK version',async()=>{
 const u=await unlocked(),t=new FakeInbox();
 await h.publishInboxKey(t,u,await t.inbox());
 const ik=(await e.inboxKeyPair(u.ark)).publicRaw;
 assert.equal(t.key.ik,e.b64url(ik));assert.equal(t.key.ark_version,2);
 const signed=e.canonical({acct:u.acct,ark_version:2,ik:e.b64url(ik)}),label=new TextEncoder().encode('taskandeye-e2ee-v1/inbox\0');
 assert.ok(await crypto.subtle.verify('Ed25519',u.ask.publicKey,e.fromB64url(t.key.cert),new Uint8Array([...label,...signed])));
 const calls=t.calls.length;await h.publishInboxKey(t,u,await t.inbox());assert.deepEqual(t.calls.slice(calls),['inbox']);
 assert.equal(await h.newAddress(t,u),'0123456789abcdefghjk@in.task.andeye.com');
});
test('draining: each sealed email opens, becomes a task through add, and only then is deleted; one that will not open stays',async()=>{
 const u=await unlocked(),t=new FakeInbox();await h.publishInboxKey(t,u,await t.inbox());
 const ik=(await e.inboxKeyPair(u.ark)).publicRaw,ids=['44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555','66666666-6666-4666-8666-666666666666'];
 t.items.push({id:ids[0],received:'2026-12-21T10:00:00.000Z',ark_version:2,sealed:await sealAsService(ik,u.acct,2,ids[0],bytes(plain))});
 // Sealed under another id's AD: the tag fails, so it is not opened, not added and not deleted.
 t.items.push({id:ids[1],received:'2026-12-21T10:01:00.000Z',ark_version:2,sealed:await sealAsService(ik,u.acct,2,ids[2],bytes(plain))});
 t.items.push({id:ids[2],received:'2026-12-21T10:02:00.000Z',ark_version:1,sealed:await sealAsService(ik,u.acct,1,ids[2],bytes(multipart))});
 const w=desk(),added=[];
 const r=await h.drainInbox(t,u,async(item,email)=>{added.push(item.id);m.addEmailTask(w,m.emailTask(w,item,email));});
 assert.deepEqual([r.added,r.unreadable],[1,2]);assert.deepEqual(added,[ids[0]]);
 assert.equal(w.tasks[0].title,'Café plans for Friday');assert.equal(w.tasks[0].email.receivedAt,Date.UTC(2026,11,21,10,0));
 assert.deepEqual(t.items.map(i=>i.id),ids.slice(1));
 t.items.unshift({id:ids[0],received:'2026-12-21T10:00:00.000Z',ark_version:2,sealed:await sealAsService(ik,u.acct,2,ids[0],bytes(plain))});
 await assert.rejects(h.drainInbox(t,u,async()=>{throw Error('not saved');}),/not saved/);
 assert.equal(t.items[0].id,ids[0]);
});
test('a body and headers sent as 8-bit UTF-8 read as written, also where the browser reads latin1 as windows-1252',()=>{
 const Native=globalThis.TextDecoder,windows='€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
 globalThis.TextDecoder=class extends Native{constructor(label,options){super(label,options);this.label=label;}decode(b){return this.label==='latin1'?[...b].map(c=>c>=0x80&&c<0xa0?windows[c-0x80]:String.fromCharCode(c)).join(''):super.decode(b);}};
 try{
  const p=m.parseEmail(bytes('From: “Zoë” <zoe@example.invalid>\nSubject: The café – 5 €\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: 8bit\n\nIt’s ready – É and 5 €\n'));
  assert.deepEqual([p.subject,p.lines],['The café – 5 €','It’s ready – É and 5 €']);
 }finally{globalThis.TextDecoder=Native;}
});
test('a character split between two encoded words is read whole; words in different charsets are read apart',()=>{
 assert.equal(m.decodeWords('=?UTF-8?Q?Caf=C3?= =?utf-8?Q?=A9_menu?='),'Café menu');
 assert.equal(m.decodeWords('=?UTF-8?B?Q2Fmw6k=?= =?ISO-8859-1?Q?_na=EFve?= today'),'Café naïve today');
});
