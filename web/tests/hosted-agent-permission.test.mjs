// The `permission` hook command (scripts/hosted-agent/permission.mjs) over a fake agent: what it asks, whom, and what it prints.
// Every task, command and path here is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, realpath, chmod} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import {runHostedAgentCLI} from '../scripts/hosted-agent-cli.mjs';
import {guide} from '../scripts/hosted-agent/guide.mjs';
import {pickTask, runPermission, wants} from '../scripts/hosted-agent/permission.mjs';

const T0 = 1_000_000_000_000, MIN = 60_000;
const hook = (extra = {}) => JSON.stringify({hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: {command: 'npm test'}, ...extra});
const decision = out => out.hookSpecificOutput.decision;

function setup({answer = () => null, awaiting = [], root = 'root', rings = {held: {at: 1, until: T0 + 600 * MIN}}, messages = [], replies = [], queued = 0, fail = {}, refused = null} = {}) {
  const calls = [], clock = {at: T0}, asked = {}, warned = [];
  const agent = {async call(request) {
    calls.push(request);
    if (fail[request.action]) throw fail[request.action];
    if (request.action === 'snapshot') return {root, tasks: ['first', 'root', 'held', 'msg', 'posted', 'older'].map(id => ({id, parent: null})), awaiting, messages, replies};
    if (request.action === 'ask') { asked.at = clock.at; return {queued: true, request_id: request.request_id}; }
    if (request.action === 'result') return refused ?? (queued-- > 0 ? {queued: true} : {ask_id: 'a1', placed: 'thread'});
    if (request.action === 'list_asks') { const a = answer(clock.at - asked.at); return {asks: a === null ? [] : [{ask_id: 'a1', answer: a, answered_at: clock.at}]}; }
    if (request.action === 'comment') return {queued: true};
    throw Error(request.action);
  }};
  return {calls, clock, warned, deps: {agent, rings: () => rings, now: () => clock.at, sleep: async ms => { clock.at += ms; }, every: MIN, minutes: 55, notified: null, persona: 'claude', warn: line => warned.push(line)}};
}

test('the question is a short headline in plain words, with the raw command under it', async () => {
  assert.equal(wants({tool_name: 'Bash', tool_input: {command: 'screencapture -x shot.png', description: 'Take screenshots'}}), 'Let Claude take screenshots\n`screencapture -x shot.png`');
  assert.equal(wants({tool_name: 'Bash', tool_input: {command: 'rm -rf build'}}), 'Let Claude run a command\n`rm -rf build`');
  assert.equal(wants({tool_name: 'WebFetch', tool_input: {url: 'https://example.com/a/b?c=1', prompt: 'Summarise'}}), 'Let Claude open example.com\n`https://example.com/a/b?c=1`');
  assert.equal(wants({tool_name: 'Edit', tool_input: {file_path: '/p/src/a.ts'}}), 'Let Claude change a.ts\n`/p/src/a.ts`');
  assert.equal(wants({tool_name: 'Write', tool_input: {file_path: '/p/notes.md', content: 'x'}}), 'Let Claude change notes.md\n`/p/notes.md`');
  assert.equal(wants({tool_name: 'mcp__computer-use__screenshot', tool_input: {}}), 'Let Claude use screenshot from computer-use');
  assert.equal(wants({tool_name: 'mcp__computer-use__screenshot', tool_input: {description: 'Take screenshots'}}), 'Let Claude take screenshots', 'any tool\'s description is the headline');
  assert.equal(wants({tool_name: 'mcp__github__create_issue', tool_input: {title: 'Invented'}}), 'Let Claude use create issue from github\n`{"title":"Invented"}`');
  const long = wants({tool_name: 'Bash', tool_input: {description: 'Remove every temporary file the invented build left in its output folder', command: 'echo ' + 'x'.repeat(2000) + '`id`'}});
  const [headline, detail] = long.split('\n');
  assert.ok(headline.length <= 60 && headline.endsWith('…'), 'the headline is at most 60 characters');
  assert.ok(detail.length <= 122 && detail.endsWith('…`'), 'the command is cut short');
  assert.ok(!wants({tool_name: 'Bash', tool_input: {command: 'echo `id`'}}).includes('`id`'), 'a backtick cannot break out of the code span');
  assert.ok(!long.includes('Claude Code is stopped') && !long.includes('Permission needed'), 'no preamble');
  const {calls, deps} = setup({answer: () => 'Allow'});
  await runPermission(hook({tool_input: {command: 'npm test', description: 'Run the tests'}}), deps);
  const ask = calls.find(c => c.action === 'ask');
  assert.equal(ask.question, 'Let Claude run the tests\n`npm test`');
  assert.deepEqual([ask.default, ask.options, ask.reversible], ['Deny', ['Allow', 'Deny'], false]);
});

test('a permission request is a message on the task, never a task of its own', async () => {
  const {calls, deps} = setup({answer: () => 'Allow'});
  await runPermission(hook(), deps);
  assert.equal(calls.filter(c => c.action === 'ask').length, 1);
  assert.equal(calls.find(c => c.action === 'ask').thread, true, 'thread:true: the owner device posts it as a message, never a subtask');
  assert.ok(!calls.some(c => c.action === 'create_task'), 'no task is created');
});

test('Allow prints the allow decision, and Deny, free text or a negated yes print a deny', async () => {
  assert.deepEqual(await runPermission(hook(), setup({answer: () => 'Allow'}).deps), {hookSpecificOutput: {hookEventName: 'PermissionRequest', decision: {behavior: 'allow'}}});
  assert.equal(decision(await runPermission(hook(), setup({answer: () => 'yes'}).deps)).behavior, 'allow');
  for (const said of ['Deny', 'no', 'Allow, but not rm', 'use a different folder']) {
    const out = decision(await runPermission(hook(), setup({answer: () => said}).deps));
    assert.equal(out.behavior, 'deny');
    assert.ok(out.message.includes(`"${said}"`) && out.message.includes('keep listening'), 'the owner\'s words reach the agent');
  }
});

test('it waits through a queued ask and later answers, and no answer by the deadline denies', async () => {
  const slow = setup({queued: 2, answer: waited => waited >= 5 * MIN ? 'Allow' : null});
  assert.equal(decision(await runPermission(hook(), slow.deps)).behavior, 'allow');
  assert.ok(slow.clock.at - T0 >= 5 * MIN && slow.clock.at - T0 < 55 * MIN);
  const silent = setup();
  const out = decision(await runPermission(hook(), silent.deps));
  assert.equal(out.behavior, 'deny');
  assert.match(out.message, /^No answer in Task&I within 55 minutes/);
  assert.match(out.message, /carry on with other work and keep listening/);
  assert.ok(silent.clock.at - T0 >= 55 * MIN);
});

test('an error asking, an unreadable hook and a refused ask all print a deny, and a poll that fails once is retried', async () => {
  const broken = decision(await runPermission(hook(), setup({fail: {ask: Object.assign(Error('x'), {code: 'rate_limited'})}}).deps));
  assert.equal(broken.behavior, 'deny');
  assert.match(broken.message, /rate_limited/);
  assert.equal(decision(await runPermission('not json', setup().deps)).behavior, 'deny');
  assert.equal(decision(await runPermission(hook(), setup({root: null, fail: {snapshot: Object.assign(Error('x'), {code: 'projection_unavailable'})}}).deps)).behavior, 'deny');
  let first = true;
  const flaky = setup({answer: () => 'Allow'}), call = flaky.deps.agent.call;
  flaky.deps.agent.call = async r => { if (r.action === 'list_asks' && first) { first = false; throw Object.assign(Error('x'), {code: 'rate_limited'}); } return call(r); };
  assert.equal(decision(await runPermission(hook(), flaky.deps)).behavior, 'allow');
  const revoked = decision(await runPermission(hook(), setup({answer: () => 'Allow', fail: {list_asks: Object.assign(Error('x'), {code: 'grant_revoked'})}}).deps));
  assert.match(revoked.message, /grant_revoked/);
  const refused = setup({refused: {error: 'invalid_request', reason: 'thread'}});
  assert.match(decision(await runPermission(hook(), refused.deps)).message, /^Task&I refused the question \(thread\)/);
  assert.equal(refused.clock.at, T0, 'a refused question is not polled until the deadline');
});

test('the task is the one held with a working lease, else the newest open message\'s, else the one the agent last posted on; never the root', () => {
  const tasks = ['first', 'root', 'old', 'new', 'posted', 'older', 'theirs'].map(id => ({id, parent: null})), awaiting = [{task: 'old', at: 1}, {task: 'new', at: 2}];
  const rings = {a: {at: 1, until: T0 + MIN}, b: {at: 5, until: T0 + MIN}, c: {at: 9, until: T0 + MIN, claim: true}, d: {at: 9, until: T0 - 1}};
  const messages = [{taskId: 'older', author: 'agent:claude', createdAt: 1}, {taskId: 'theirs', author: 'agent:codex', createdAt: 9}, {taskId: 'root', author: 'local', createdAt: 9}];
  const replies = [{taskId: 'posted', author: 'Claude', createdAt: 5}, {taskId: 'first', author: 'Claude', createdAt: 8, withdrawnAt: 8}, {taskId: 'root', author: 'acct', createdAt: 9}];
  assert.equal(pickTask({rings, awaiting, tasks, messages, replies, persona: 'claude'}, T0), 'b', 'a live ring, the newest, never a claim or a lapsed one');
  assert.equal(pickTask({rings: {}, awaiting, tasks, messages, replies, persona: 'claude'}, T0), 'new');
  assert.equal(pickTask({rings: {}, awaiting: [], tasks, messages, replies, persona: 'claude'}, T0), 'posted', 'its own newest post, not another agent\'s, the owner\'s or a withdrawn one');
  assert.equal(pickTask({rings: {}, awaiting: [], tasks, messages: messages.slice(1), replies: [], persona: 'claude'}, T0), undefined, 'nothing to go on: no task, not the root');
  assert.equal(pickTask({rings: {}, awaiting: [], tasks: tasks.filter(t => t.id !== 'posted'), messages, replies, persona: 'claude'}, T0), 'older', 'a task no longer in sight is skipped');
});

test('the ask goes on the chosen task, and with none it prints no decision, so Claude Code asks in its terminal', async () => {
  const held = setup({rings: {held: {at: 1, until: T0 + MIN}}, awaiting: [{task: 'msg', at: 3}], answer: () => 'Allow'});
  await runPermission(hook(), held.deps);
  assert.equal(held.calls.find(c => c.action === 'ask').task, 'held');
  const waiting = setup({rings: {}, awaiting: [{task: 'msg', at: 3}], answer: () => 'Allow'});
  await runPermission(hook(), waiting.deps);
  assert.equal(waiting.calls.find(c => c.action === 'ask').task, 'msg');
  const posted = setup({rings: {}, replies: [{taskId: 'older', author: 'Claude', createdAt: 1}, {taskId: 'posted', author: 'Claude', createdAt: 2}], answer: () => 'Allow'});
  await runPermission(hook(), posted.deps);
  assert.equal(posted.calls.find(c => c.action === 'ask').task, 'posted');
  const none = setup({rings: {}, root: 'root'});
  assert.deepEqual(await runPermission(hook(), none.deps), {}, 'no decision: the terminal asks');
  assert.ok(!none.calls.some(c => c.action === 'ask' || c.action === 'create_task'), 'nothing is posted, on the root or anywhere');
  assert.match(none.warned.join('\n'), /no task this agent is working on/);
});

test('a permission notification is commented once per message in 10 minutes, on the chosen task, and others are ignored', async t => {
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'permission-'));
  await chmod(dir, 0o700);
  t.after(() => rm(dir, {recursive: true, force: true}));
  const {calls, clock, deps} = setup({rings: {}, awaiting: [{task: 'msg', at: 3}]});
  deps.notified = join(dir, 'claude.notified.json');
  const note = (message, notification_type = 'permission_prompt') => runPermission(JSON.stringify({hook_event_name: 'Notification', notification_type, message}), deps);
  const comments = () => calls.filter(c => c.action === 'comment');
  assert.deepEqual(await note('Claude needs your permission to use Bash'), {});
  assert.equal(comments().length, 1);
  assert.equal(comments()[0].task, 'msg');
  assert.ok(comments()[0].text.includes('own terminal') && comments()[0].text.includes('Claude needs your permission to use Bash'));
  clock.at += 9 * MIN;
  await note('Claude needs your permission to use Bash');
  assert.equal(comments().length, 1, 'the same message within 10 minutes is not said again');
  await note('Claude needs your permission to use Edit');
  assert.equal(comments().length, 2, 'another message is');
  clock.at += 2 * MIN;
  await note('Claude needs your permission to use Bash');
  assert.equal(comments().length, 3, 'the same one after 10 minutes is');
  await note('Claude is waiting for your input', 'idle_prompt');
  assert.equal(comments().length, 3, 'other notifications are not');
  await note('Sign in to the server', 'elicitation_url_dialog');
  assert.equal(comments().length, 4);
});

test('the CLI answers a deny, never an error, where it has no connection or a bad option, and help gives the hooks block', async t => {
  const home = await mkdtemp(join(await realpath(tmpdir()), 'permission-'));
  t.after(() => rm(home, {recursive: true, force: true}));
  for (const [args, code] of [[['permission'], 'not_connected'], [['permission', '--minutes', '99'], 'usage'], [['permission', 'extra'], 'usage']]) {
    const out = await runHostedAgentCLI(args, {home, cwd: home, stdin: Readable.from([hook()])});
    assert.equal(decision(out).behavior, 'deny');
    assert.equal(decision(out).message, `Task&I could not be reached (${code}); carry on with other work and keep listening.`);
  }
  const text = guide('node ~/.taskandeye/agent.mjs'), block = text.slice(text.indexOf('  {"hooks"'), text.indexOf('Connection: the nearest'));
  const hooks = JSON.parse(block.replace(/\n\s+/g, '')).hooks;
  assert.deepEqual(hooks.PermissionRequest[0].matcher, '*');
  assert.deepEqual(hooks.PermissionRequest[0].hooks[0], {type: 'command', command: 'node ~/.taskandeye/agent.mjs permission', timeout: 3600});
  assert.equal(hooks.Notification[0].matcher, 'permission_prompt|elicitation_url_dialog');
});
