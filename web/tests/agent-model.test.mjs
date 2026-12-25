import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {MODEL_LATE_MS, better, modelName, modelShown, topOf} from '../.test-output/agent-model.mjs';
import * as e from '../.test-output/e2ee.mjs';
import {modelNews} from '../scripts/hosted-agent/model.mjs';

const T = Date.parse('2026-12-23T13:16:00'), MIN = 60_000;
const read = (model, extra = {}) => ({model, since: T, top: model, allowed: false, ...extra});

test('a name is read whatever its harness writes, and one with no version is never judged', () => {
  assert.equal(modelName('claude-opus-5-6'), 'Opus 5.6');
  assert.equal(modelName('claude-haiku-4-5-20251001'), 'Haiku 4.5');
  assert.equal(modelName('claude-opus-5-6[1m]'), 'Opus 5.6');
  assert.equal(modelName('gpt-5.6'), 'GPT 5.6');
  assert.equal(modelName('mystery'), 'mystery');
  assert.ok(better('claude-opus-5-10', 'claude-opus-5-9'));
  assert.ok(!better('claude-opus-5', 'claude-opus-5-0'));
  assert.ok(better('claude-opus-5', 'claude-sonnet-5-6'), 'a lesser family is lesser whatever its number');
  for (const [a, b] of [['claude-fable-5-2', 'claude-opus-5-6'], ['gpt-6', 'claude-opus-5-6'], ['mystery', 'claude-opus-5-6']]) assert.ok(!better(a, b) && !better(b, a), `${a} and ${b}`);
});

test('nothing is said while every lead is on the latest; a lead moved down is said, and needs him after 15 minutes', () => {
  const all = new Map([['amybo', read('claude-opus-5-6')], ['web', read('claude-opus-5-6')]]);
  assert.deepEqual([...all.keys()].map(g => modelShown(all, g, T + 60 * MIN)).map(m => [m.text, m.behind, m.late]), [['Opus 5.6', false, false], ['Opus 5.6', false, false]]);
  all.set('amybo', read('claude-opus-5-5', {top: 'claude-opus-5-6'}));
  const at = ms => modelShown(all, 'amybo', T + ms);
  assert.match(at(MIN).text, /^Opus 5\.5, not 5\.6, since (13:16|01:16 PM)$/);
  assert.deepEqual([at(MODEL_LATE_MS - 1).late, at(MODEL_LATE_MS).late], [false, true]);
  assert.equal(modelShown(all, 'web', T + 60 * MIN).behind, false);
  assert.equal(modelShown(all, 'unknown', T), undefined);
});

test('an only agent moved down is seen by what it was on; a new model counts from the first agent on it; one allowed is quiet', () => {
  assert.ok(modelShown(new Map([['one', read('claude-opus-5', {top: 'claude-opus-5-6'})]]), 'one', T).behind);
  const all = new Map([['a', read('claude-opus-5-6')], ['b', read('claude-opus-5-7')], ['c', read('claude-sonnet-5-6', {allowed: true})]]);
  assert.match(modelShown(all, 'a', T).text, /^Opus 5\.6, not 5\.7/);
  assert.deepEqual((({text, behind, late, allowed}) => ({text, behind, late, allowed}))(modelShown(all, 'c', T + 60 * MIN)), {text: 'Sonnet 5.6', behind: false, late: false, allowed: true});
  assert.match(modelShown(new Map([...all, ['c', read('claude-sonnet-5-6')]]), 'c', T).text, /^Sonnet 5\.6, not Opus 5\.7/);
});

test('an agent back on Opus after Fable is not behind, and one Fable was flagged down to an older Opus is', () => {
  assert.equal(topOf(topOf('claude-opus-5-6', 'claude-fable-5-2'), 'claude-opus-5-6'), 'claude-opus-5-6');
  const top = topOf(topOf('claude-opus-5-6', 'claude-fable-5-2'), 'claude-opus-5');
  assert.ok(modelShown(new Map([['one', read('claude-opus-5', {top})]]), 'one', T).behind);
});

test('sealed, every model is one size and opens only for its own connection and purpose', async () => {
  const gk = crypto.getRandomValues(new Uint8Array(32)), long = {model: 'x'.repeat(60), since: T, top: 'x'.repeat(60)};
  const a = await e.sealAgentModel(gk, 'one', 'model', {model: 'o', since: 1, top: 'o'}), b = await e.sealAgentModel(gk, 'one', 'model', long);
  assert.equal(a.length, b.length);
  assert.deepEqual(await e.openAgentModel(gk, 'one', 'model', b), long);
  await assert.rejects(e.openAgentModel(gk, 'two', 'model', b));
  await assert.rejects(e.openAgentModel(gk, 'one', 'allowed', b));
});

// A project's transcripts, as Claude Code keeps them.
function project(t) {
  const home = mkdtempSync(join(tmpdir(), 'agent-model-')), folder = join(home, 'projects', '-invented-place');
  t.after(() => rmSync(home, {recursive: true, force: true}));
  mkdirSync(folder, {recursive: true});
  const env = {CLAUDECODE: '1', CLAUDE_CONFIG_DIR: home}, line = (model, min, extra = {}) => JSON.stringify({type: 'assistant', timestamp: new Date(T + min * MIN).toISOString(), message: {model, content: [{type: 'text', text: 'invented words'}]}, ...extra});
  return {env, line, write: (id, lines) => writeFileSync(join(folder, `${id}.jsonl`), lines.join('\n') + '\n'), news: (kept = null, more = {}, extra = {}) => modelNews({kept, env: {...env, ...more}, cwd: '/invented/place', now: T, ...extra})};
}

test('the lead’s model is read from its own lines, with when it began and the best it was on, and nothing else', t => {
  const p = project(t);
  p.write('s1', [p.line('claude-opus-5-6', 0), p.line('claude-opus-5-5', 5), 'not json "assistant"', p.line('claude-opus-5-5', 6), p.line('<synthetic>', 7), p.line('claude-haiku-4-5', 8, {isSidechain: true}), JSON.stringify({type: 'user', message: {content: 'secret "assistant" words'}})]);
  const said = {model: 'claude-opus-5-5', since: T + 5 * MIN, top: 'claude-opus-5-6'};
  assert.deepEqual(p.news(), said, 'the newest transcript of the project');
  assert.deepEqual(p.news(null, {CLAUDE_CODE_SESSION_ID: 's1'}), said, 'the session’s own, wherever the call was made');
  assert.equal(p.news(said), null, 'told once');
  p.write('s1', [p.line('claude-opus-5-5', 5), p.line('claude-opus-5-6', 9)]);
  assert.deepEqual(p.news(said), {model: 'claude-opus-5-6', since: T + 9 * MIN, top: 'claude-opus-5-6'});
});

test('answers longer than the usual read are still found', t => {
  const p = project(t);
  p.write('s1', [p.line('claude-opus-5-6', 0), JSON.stringify({type: 'user', message: {content: 'x'.repeat(400_000)}})]);
  assert.equal(p.news().model, 'claude-opus-5-6');
});

test('a listener from a session since left does not bring its model back', t => {
  const p = project(t);
  p.write('old', [p.line('claude-opus-5-5', 0)]);
  p.write('new', [p.line('claude-opus-5-6', 30)]);
  const kept = p.news(null, {CLAUDE_CODE_SESSION_ID: 'new'});
  assert.equal(p.news(kept, {CLAUDE_CODE_SESSION_ID: 'old'}), null);
});

test('with no transcript nothing is said, and nothing fails; an agent that names its model is taken at its word', t => {
  const p = project(t);
  p.write('s1', [p.line('claude-opus-5-6', 0)]);
  assert.equal(p.news(null, {CLAUDECODE: undefined}), null, 'not Claude Code');
  assert.equal(p.news(null, {CLAUDE_CODE_SESSION_ID: 'none'}), null);
  assert.equal(p.news(null, {CLAUDE_CONFIG_DIR: '/invented/nowhere'}), null);
  assert.deepEqual(p.news(null, {}, {given: 'gpt-5.6'}), {model: 'gpt-5.6', since: T, top: 'gpt-5.6'});
  assert.equal(p.news(null, {}, {given: 'words\nand more'}), null);
});
