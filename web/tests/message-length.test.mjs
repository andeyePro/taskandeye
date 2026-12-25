import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspace,validate} from '../.test-output/model.mjs';
import {setMessageDraft,submitMessageDraft,beginMessageEdit,updateMessageEdit,submitMessageEdit} from '../.test-output/conversation.mjs';
import {MAX_SEND_BYTES,COLLAPSE_LINES,COLLAPSE_CHARS,PREVIEW_LINES,tooLongToSend,tooLongMessage,sizeLabel,measure,preview} from '../.test-output/message-length.mjs';

const beta=run=>{globalThis.TASKANDEYE_SEND_LIMIT=true;try{return run();}finally{delete globalThis.TASKANDEYE_SEND_LIMIT;}};

test('the send limit is 200 KB of UTF-8, counted in bytes',()=>{
 assert.equal(MAX_SEND_BYTES,200*1024);
 assert.equal(tooLongToSend('a'.repeat(MAX_SEND_BYTES)),false);
 assert.equal(tooLongToSend('a'.repeat(MAX_SEND_BYTES+1)),true);
 // 3 bytes each: 68266 characters are 204798 bytes, 68267 are 204801.
 assert.equal(tooLongToSend('€'.repeat(68266)),false);
 assert.equal(tooLongToSend('€'.repeat(68267)),true);
});
test('the refusal names the size and says what to do instead',()=>{
 assert.equal(tooLongMessage('a'.repeat(2*1024*1024)),'Too long to send (2.0 MB). Attach it as a file or paste the part that matters.');
 assert.equal(tooLongMessage('a'.repeat(300*1024)),'Too long to send (300 KB). Attach it as a file or paste the part that matters.');
 assert.equal(sizeLabel(10),'1 KB');
});
test('a message is long over 40 lines or 4,000 characters, and its control says how much there is',()=>{
 assert.equal(measure('a\n'.repeat(COLLAPSE_LINES-1)+'a').long,false);
 assert.equal(measure('a\n'.repeat(COLLAPSE_LINES)+'a').label,'41 lines');
 assert.equal(measure('a'.repeat(COLLAPSE_CHARS)).long,false);
 assert.equal(measure('a'.repeat(COLLAPSE_CHARS+1)).label,'4 KB');
 assert.equal(measure('line\n'.repeat(100000)).label,'100,001 lines');
});
test('the preview is the first 12 lines, cut by length for one enormous line, and never splits a character',()=>{
 const lines=Array.from({length:50},(_,i)=>'line '+i);
 assert.equal(preview(lines.join('\n')),lines.slice(0,PREVIEW_LINES).join('\n'));
 assert.ok(preview('z'.repeat(1e6)).length<=1200);
 const cut=preview('a'.repeat(1199)+'😀'.repeat(10));assert.doesNotMatch(cut,/[\ud800-\udbff]$/);
});
