import test from 'node:test';
import assert from 'node:assert/strict';
import * as h from '../.test-output/hosted.mjs';
import * as e from '../.test-output/e2ee.mjs';

const HOUR = 3_600_000, DAY = 24 * HOUR;
// An invented folder: files by name, and a permission the test sets.
function folder(permission = 'granted') {
  const files = new Map(), notFound = () => Object.assign(new Error('missing'), { name: 'NotFoundError' });
  return { files, name: 'Invented backups', permission,
    async queryPermission() { return this.permission; }, async requestPermission() { return this.permission; },
    async getFileHandle(name, o = {}) {
      if (!files.has(name) && !o.create) throw notFound();
      return { async createWritable() { let data; return { async write(d) { data = d; }, async close() { files.set(name, data); }, async abort() {} }; } };
    } };
}

test('a backup is due when none was made, a day (or a week) after the last, with an hour of slack', () => {
  const plan = { every: 'day', encrypt: null, folder: null, last: null }, now = Date.UTC(2026, 10, 3, 9);
  assert.equal(h.backupDue(plan, now), true);
  assert.equal(h.backupDue({ ...plan, last: now - DAY + 2 * HOUR }, now), false);
  assert.equal(h.backupDue({ ...plan, last: now - DAY + HOUR / 2 }, now), true);
  assert.equal(h.backupDue({ ...plan, every: 'week', last: now - 3 * DAY }, now), false);
  assert.equal(h.backupDue({ ...plan, every: 'week', last: now - 7 * DAY }, now), true);
});

test('a plain backup keeps the archive bytes and type; an encrypted one opens with the password to the same bytes', async () => {
  const archive = new Blob([new Uint8Array([0x1f, 0x8b, 1, 2, 3])], { type: 'application/gzip' }), now = new Date(2026, 10, 3, 9, 5).getTime();
  const plain = await h.backupFile({ every: 'day', encrypt: null, folder: null, last: null }, archive, now);
  assert.equal(plain.name, 'taskandeye-backup-2026-11-03-0905.json.gz');
  assert.equal(plain.file, archive);
  assert.equal((await h.backupFile({ every: 'day', encrypt: null, folder: null, last: null }, archive, now, '-images-001')).name, 'taskandeye-backup-2026-11-03-0905-images-001.json.gz');
  const key = await e.newBackupKey('invented password 2');
  const sealed = await h.backupFile({ every: 'day', encrypt: key, folder: null, last: null }, archive, now);
  assert.equal(sealed.name, 'taskandeye-backup-2026-11-03-0905.encrypted.json');
  assert.equal(await e.isEncryptedBackup(sealed.file), true);
  const opened = await e.decryptBackup(sealed.file, 'invented password 2');
  assert.deepEqual(new Uint8Array(await opened.arrayBuffer()), new Uint8Array(await archive.arrayBuffer()));
  assert.equal(opened.type, 'application/gzip');
});

test('a folder is written only with permission, and an existing file is never overwritten', async () => {
  const f = folder(), file = new Blob(['{}'], { type: 'application/json' });
  assert.equal(await h.writeToFolder(f, 'taskandeye-backup-a.json', file), 'written');
  assert.equal(f.files.get('taskandeye-backup-a.json'), file);
  await assert.rejects(h.writeToFolder(f, 'taskandeye-backup-a.json', new Blob(['other'])), /Nothing was overwritten/);
  assert.equal(f.files.get('taskandeye-backup-a.json'), file);
  f.permission = 'prompt';
  assert.equal(await h.writeToFolder(f, 'taskandeye-backup-b.json', file), 'permission');
  assert.equal(f.files.has('taskandeye-backup-b.json'), false);
});

test('a backup file asking for more than 10 million PBKDF2 iterations is refused before any key is derived', async () => {
  const key = await e.newBackupKey('invented password 3'), sealed = JSON.parse(await (await e.encryptBackup(new Blob(['{}']), key)).text());
  const started = Date.now();
  await assert.rejects(e.decryptBackup(new Blob([JSON.stringify({ ...sealed, kdf: { ...sealed.kdf, iterations: 9e15 } })]), 'invented password 3'), err => err.name === 'BackupPasswordError');
  assert.ok(Date.now() - started < 2000);
});
