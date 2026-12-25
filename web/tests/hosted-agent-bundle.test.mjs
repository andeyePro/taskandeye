import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {checkOrigin} from '../scripts/hosted-agent/connection.mjs';

const bundle = new URL('../dist-hosted/taskandeye-agent.mjs', import.meta.url).pathname;

test('the agent CLI accepts the local service on localhost or 127.0.0.1, and plain http nowhere else', () => {
  assert.equal(checkOrigin('http://localhost:8787'), 'http://localhost:8787');
  assert.equal(checkOrigin('http://127.0.0.1:8787'), 'http://127.0.0.1:8787');
  assert.throws(() => checkOrigin('http://example.com'), /invalid_connection/);
});

test('the agent CLI runs through a linked folder', {skip: !existsSync(bundle) && 'run npm run build:hosted first'}, async () => {
  const {mkdtemp, symlink, copyFile} = await import('node:fs/promises'), {tmpdir} = await import('node:os'), {join} = await import('node:path');
  const real = await mkdtemp(join(tmpdir(), 'agent-real-')), link = real + '-link';
  await copyFile(bundle, join(real, 'agent.mjs'));await symlink(real, link);
  const run = spawnSync(process.execPath, [join(link, 'agent.mjs')], {encoding: 'utf8'});
  assert.equal(run.stderr.trim(), '{"error":"usage"}');
});

// Run as the copied command runs it: plain `node`, so Node's experimental-feature warning must not reach stderr.
test('the hosted build serves the agent CLI as one file that runs from any folder', {skip: !existsSync(bundle) && 'run npm run build:hosted first'}, async () => {
  const {mkdtemp, mkdir, copyFile, stat} = await import('node:fs/promises'), {tmpdir} = await import('node:os'), {join} = await import('node:path');
  const run = spawnSync(process.execPath, [bundle], {cwd: '/', encoding: 'utf8'});
  assert.equal(run.status, 1);
  assert.equal(run.stderr.trim(), '{"error":"usage"}');
  const home = await mkdtemp(join(tmpdir(), 'agent-home-')), agent = join(home, '.taskandeye', 'agent.mjs');
  await mkdir(join(home, '.taskandeye'), {mode: 0o755});
  await copyFile(bundle, agent);
  const cli = (...args) => spawnSync(process.execPath, [agent, ...args], {cwd: '/', encoding: 'utf8', env: {...process.env, HOME: home}});
  const help = cli('help');
  assert.deepEqual([help.status, help.stderr], [0, '']);
  assert.match(help.stdout, /Run: node ~\/\.taskandeye\/agent\.mjs <call>/);
  assert.equal(cli('connect', 'claude', 'https://task.andeye.com', 'not-a-ticket').stderr.trim(), '{"error":"usage"}');
  assert.equal(cli('connect', 'claude', 'http://example.com', 'AZgAAAAAcACAAAAAAAAAoTjiJqlkgf1i6yqEPwMtwAM').stderr.trim(), '{"error":"invalid_connection"}');
  assert.equal(cli('snapshot').stderr.trim(), '{"error":"not_connected","detail":{"was":"usage","reason":"Task&I is not connected on this computer: in Task&I, copy the agent ticket, then run connect <claude|codex> <origin> <ticket> (help says more)."}}', 'no connection yet');
  assert.equal((await stat(join(home, '.taskandeye'))).mode & 0o777, 0o755, 'refused before touching the folder');
});

const tooOld = file => {
  const run = spawnSync(process.execPath, ['--no-experimental-sqlite', file, 'help'], {cwd: '/', encoding: 'utf8'});
  assert.deepEqual([run.status, run.stdout, run.stderr], [1, '', JSON.stringify({error: 'node_too_old', detail: `Task&I's agent needs Node 22.13 or later; this is ${process.version}`}) + '\n']);
};
test('a Node without node:sqlite gets one error line from the agent CLI, not a stack', () => tooOld(new URL('../scripts/hosted-agent-cli.mjs', import.meta.url).pathname));
test('a Node without node:sqlite gets one error line from the hosted build too', {skip: !existsSync(bundle) && 'run npm run build:hosted first'}, () => tooOld(bundle));
