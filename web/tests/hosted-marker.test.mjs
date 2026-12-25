import test from 'node:test';
import assert from 'node:assert/strict';
import { markSetUp, markerCookie } from '../.test-output/hosted.mjs';

test('the marker is taskandeye=1 for 400 days, site-wide, Lax and Secure over https', () => {
  assert.equal(markerCookie(true), 'taskandeye=1; Path=/; Max-Age=34560000; Secure; SameSite=Lax');
  assert.equal(markerCookie(false), 'taskandeye=1; Path=/; Max-Age=34560000; SameSite=Lax');
  for (const [protocol, secure] of [['https:', true], ['http:', false]]) {
    const doc = { cookie: '' };
    markSetUp(doc, protocol);
    assert.equal(doc.cookie, markerCookie(secure));
  }
});
test('the page leaves a marker the service set', () => {
  const doc = { cookie: 'a=b; taskandeye=1' };
  markSetUp(doc, 'https:');
  assert.equal(doc.cookie, 'a=b; taskandeye=1');
  const fresh = { cookie: '' };
  markSetUp(fresh, 'https:');
  assert.equal(fresh.cookie, markerCookie(true));
});
