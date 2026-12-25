import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as h from '../.test-output/hosted.mjs';

// This link's modules were read back by an independent decoder (jsQR 1.4.0) and match the qrcode 1.5.4 encoder, in
// byte mode at level M with the same mask, before they were pinned here.
const link = `https://taskandeye.invalid/#pair=00000000-0000-4000-8000-000000000000.${'A'.repeat(43)}.${'B'.repeat(43)}&name=Invented%20phone`;
const digest = m => createHash('sha256').update(m.map(r => r.map(v => (v ? 1 : 0)).join('')).join('\n')).digest('hex');

test('the pairing QR code is the smallest version that fits, with its three finder patterns', () => {
  const m = h.qrModules(link);
  assert.equal(m.length, 53);
  assert.equal(digest(m), 'd717eca50eb34ff1f4bd1592cfeb1f0cac49a021471578ed46fb6a89b75ace90');
  const finder = (x, y) => [0, 1, 2, 3, 4, 5, 6].map(dy => [0, 1, 2, 3, 4, 5, 6].map(dx => m[y + dy][x + dx] ? 1 : 0).join('')).join(',');
  for (const [x, y] of [[0, 0], [46, 0], [0, 46]]) assert.equal(finder(x, y), '1111111,1000001,1011101,1011101,1011101,1000001,1111111');
  assert.equal(h.qrModules('x').length, 21);
});

test('the pairing link carries the QR payload and the device name, and reads back to it', () => {
  const pid = '00000000-0000-4000-8000-000000000000', qr = JSON.stringify({ ds: 'B'.repeat(43), dx: 'A'.repeat(43), pid });
  const url = h.pairingLink('https://taskandeye.invalid/', { pid, code: 'ABCDEFGH', check: '123456', expires: '', qr }, 'Chrome on Mac');
  assert.equal(url, `https://taskandeye.invalid/#pair=${pid}.${'A'.repeat(43)}.${'B'.repeat(43)}&name=Chrome%20on%20Mac`);
  assert.deepEqual(h.readPairingLink(new URL(url).hash), { qr, name: 'Chrome on Mac' });
  for (const hash of ['', '#task=1', '#pair=a.b', '#pair=a.b.c.d']) assert.equal(h.readPairingLink(hash), null);
});
