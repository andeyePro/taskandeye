// Another device's change to a large workspace comes straight in unless changes come often (src/gather.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import {docWait} from '../.test-output/gather.mjs';

test('a change or two after a quiet spell do not wait; the third within a minute does, never past 30 s after the last sync',()=>{
 assert.equal(docWait([100_000],100_000,99_000),0);
 assert.equal(docWait([70_000,80_000,95_000,100_000],100_000,99_000),0,'as many as one person makes');
 assert.equal(docWait([60_000,70_000,80_000,95_000,100_000],100_000,95_000),25_000);
 assert.equal(docWait([60_000,70_000,80_000,95_000,100_000],100_000,60_000),0,'nothing synced here for 30 s');
 assert.equal(docWait([10_000,20_000,30_000,35_000,100_000],100_000,99_000),0,'those over a minute ago no longer count');
});
