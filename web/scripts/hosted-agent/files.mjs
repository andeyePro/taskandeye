import {chmodSync, closeSync, constants, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {randomUUID} from 'node:crypto';

const unsafe = () => Object.assign(new Error('unsafe_path'), {code: 'unsafe_path'});

function checkAncestors(full) {
  for (let part = dirname(full); part !== dirname(part); part = dirname(part)) if (lstatSync(part).isSymbolicLink()) throw unsafe();
}

function checkFolder(folder) {
  const info = lstatSync(folder);
  if (!info.isDirectory() || info.isSymbolicLink() || info.uid !== process.getuid() || (info.mode & 0o777) !== 0o700) throw unsafe();
}

export function privateFolder(folder) {
  checkAncestors(folder);
  try { mkdirSync(folder, {mode: 0o700}); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  const info = lstatSync(folder);
  if (!info.isDirectory() || info.uid !== process.getuid()) throw unsafe();
  chmodSync(folder, 0o700);
  checkFolder(folder);
}

export function ignoreAll(folder) {
  try { writeFileSync(join(folder, '.gitignore'), '*\n', {flag: 'wx', mode: 0o600}); } catch (error) { if (error.code !== 'EEXIST') throw error; }
}

export function readPrivateJSON(path, limit) {
  const full = resolve(path);
  const parent = lstatSync(dirname(full));
  if (!parent.isDirectory() || parent.isSymbolicLink() || parent.uid !== process.getuid() || (parent.mode & 0o077)) throw unsafe();
  checkAncestors(full);
  const fd = openSync(full, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o077) || info.size > limit) throw unsafe();
    return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(readFileSync(fd)));
  } finally { closeSync(fd); }
}

export function writePrivateJSON(path, value, {fresh = false} = {}) {
  const full = resolve(path), folder = dirname(full);
  checkAncestors(folder);
  try { mkdirSync(folder, {mode: 0o700}); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  checkFolder(folder);
  try {
    const info = lstatSync(full);
    if (fresh) throw Object.assign(new Error('connection_exists'), {code: 'connection_exists'});
    if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o777) !== 0o600 || info.nlink > 1) throw unsafe();
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const temporary = join(folder, `.${randomUUID()}.tmp`);
  let fd;
  try {
    fd = openSync(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    writeFileSync(fd, JSON.stringify(value) + '\n');
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSync(temporary, full);
    const dir = openSync(folder, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try { fsyncSync(dir); } finally { closeSync(dir); }
  } finally {
    if (fd !== undefined) closeSync(fd);
    try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}
