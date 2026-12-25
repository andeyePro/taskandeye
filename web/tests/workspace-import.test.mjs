import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decimalPriorities, declareFeatures, newTask, startTimer, stopTimer, upgradeWorkspace, validate, workspace } from '../.test-output/model.mjs';
import { setCommandPinned } from '../.test-output/commands.mjs';
import { shareStrategy } from '../.test-output/strategy.mjs';
import { completionPreview, applyCompletion } from '../.test-output/completion.mjs';
import { withAdditions } from '../.test-output/merge.mjs';
import { normalizeRepeat, previewRepeat, applyRepeat } from '../.test-output/repeats.mjs';
import { deleteTasks } from '../.test-output/task-delete.mjs';
import { emptied, mergeImport } from '../.test-output/workspace-import.mjs';

// Import adds the backup's records this workspace lacks, by id (workspace-import.ts). Invented data only.
const core = (await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm', import.meta.url)), {})).instance.exports;
const T0 = Date.UTC(2026, 11, 1, 9), MIN = 60_000;
const task = (w, title, parent = null) => { const t = newTask(title, parent && w.tasks.find(x => x.title === parent).id, w); w.tasks.push(t); return t; };
const entry = (w, title, from, minutes, id = crypto.randomUUID()) => { w.entries.push({ id, taskId: w.tasks.find(t => t.title === title).id, start: T0 + from * MIN, end: T0 + (from + minutes) * MIN }); return id; };
const message = (w, title, text, replyTo = null) => { const m = { id: crypto.randomUUID(), taskId: w.tasks.find(t => t.title === title).id, author: 'local', model: null, createdAt: T0, text, replyTo }; (w.messages ??= []).push(m); return m.id; };
const minutes = (w, title) => { const id = w.tasks.find(t => t.title === title).id; return w.entries.filter(e => e.taskId === id).reduce((n, e) => n + (e.end - e.start) / MIN, 0); };
const titles = w => w.tasks.map(t => t.title).sort();

// A workspace, then a backup of it that went its own way: the backup is the same workspace, copied and edited.
function pair() {
  const here = workspace('empty');
  task(here, 'Invented garden'); task(here, 'Invented shed', 'Invented garden'); task(here, 'Invented fence');
  entry(here, 'Invented shed', 0, 30); message(here, 'Invented garden', 'Invented note');
  const backup = structuredClone(here);
  return { here: upgradeWorkspace(here), backup };
}

test('new tasks, their subtasks, time and messages come in; a task both hold keeps this workspace\'s fields', () => {
  const { here, backup } = pair();
  task(backup, 'Invented pond', 'Invented garden'); task(backup, 'Invented lilies', 'Invented pond');
  entry(backup, 'Invented pond', 60, 45);
  const root = message(backup, 'Invented pond', 'Invented question'); message(backup, 'Invented pond', 'Invented answer', root);
  message(backup, 'Invented shed', 'Invented shed note');
  backup.tasks.find(t => t.title === 'Invented fence').title = 'Invented fence, renamed in the backup';
  backup.tasks.find(t => t.title === 'Invented shed').action = 'Invented action from the backup';
  const { workspace: w, counts } = mergeImport(here, backup);
  assert.deepEqual(counts, { tasks: 2, messages: 3, timed: 0, left: 0 });
  assert.deepEqual(titles(w), ['Invented fence', 'Invented garden', 'Invented lilies', 'Invented pond', 'Invented shed']);
  assert.equal(w.tasks.find(t => t.title === 'Invented shed').action, '');
  assert.equal(w.tasks.find(t => t.title === 'Invented lilies').parent, w.tasks.find(t => t.title === 'Invented pond').id);
  assert.equal(minutes(w, 'Invented pond'), 45);
  assert.equal(w.messages.length, 4);
  assert.equal(w.id, here.id);
  assert.equal(w.name, here.name);
  validate(w);
});

test('records already here, by id, are skipped: a message edited in the backup keeps this workspace\'s text', () => {
  const { here, backup } = pair();
  backup.messages[0].text = 'Invented note, changed in the backup';
  const result = mergeImport(here, backup);
  assert.deepEqual(result.counts, { tasks: 0, messages: 0, timed: 0, left: 0 });
  assert.deepEqual(result.workspace, here);
});

test('a task both hold takes the larger tracked time, adding the backup\'s missing entries by id and never double-counting', () => {
  const { here, backup } = pair();
  // The backup has more on the shed: one more session, and a copy of this workspace's session under another id.
  entry(backup, 'Invented shed', 100, 20);
  entry(backup, 'Invented shed', 0, 30);
  // This workspace has more on the fence than the backup: nothing of the backup's comes in for it.
  entry(here, 'Invented fence', 200, 50); entry(backup, 'Invented fence', 300, 10);
  const { workspace: w, counts } = mergeImport(here, backup);
  assert.equal(minutes(w, 'Invented shed'), 50);
  assert.equal(minutes(w, 'Invented fence'), 50);
  assert.equal(counts.timed, 1);
  assert.equal(w.entries.length, here.entries.length + 1);
});

test('a backup that recorded less time on a task changes nothing for it', () => {
  const { here, backup } = pair();
  entry(here, 'Invented shed', 40, 15);
  assert.equal(minutes(mergeImport(here, backup).workspace, 'Invented shed'), 45);
});

test('importing the same backup twice adds nothing the second time', () => {
  const { here, backup } = pair();
  task(backup, 'Invented pond', 'Invented garden'); entry(backup, 'Invented pond', 60, 45); entry(backup, 'Invented shed', 100, 20);
  message(backup, 'Invented pond', 'Invented question');
  const once = mergeImport(here, backup).workspace, twice = mergeImport(once, backup);
  assert.deepEqual(twice.counts, { tasks: 0, messages: 0, timed: 0, left: 0 });
  assert.deepEqual(twice.workspace, once);
});

test('a backup of another workspace adds everything, under this workspace\'s name', () => {
  const { here } = pair(), other = workspace('empty');
  other.name = 'Invented other';
  task(other, 'Invented kitchen'); entry(other, 'Invented kitchen', 0, 10); message(other, 'Invented kitchen', 'Invented tiles');
  const { workspace: w, counts } = mergeImport(here, other);
  assert.deepEqual(counts, { tasks: 1, messages: 1, timed: 0, left: 0 });
  assert.equal(w.name, here.name);
  assert.equal(minutes(w, 'Invented kitchen'), 10);
});

test('Delete on all devices keeps the workspace\'s id and name with nothing in it; an import then fills it, under the backup\'s name', () => {
  const { here, backup } = pair();
  backup.name = 'Invented backup name';
  const cleared = emptied(here);
  assert.deepEqual([cleared.id, cleared.name, cleared.tasks, cleared.entries, cleared.messages, cleared.timer], [here.id, here.name, [], [], undefined, null]);
  const { workspace: w, counts } = mergeImport(cleared, backup);
  assert.deepEqual(counts, { tasks: 3, messages: 1, timed: 0, left: 0 });
  assert.deepEqual([w.id, w.name, titles(w), minutes(w, 'Invented shed')], [here.id, 'Invented backup name', titles(here), 30]);
});

test('an older backup\'s Now, Next and Later become decimal importances in a decimal workspace', () => {
  const here = workspace('empty');
  task(here, 'Invented decimal'); decimalPriorities(here); declareFeatures(here);
  const old = workspace('empty'); task(old, 'Invented legacy'); old.tasks[0].priority = 1;
  const { workspace: w } = mergeImport(upgradeWorkspace(here), old);
  assert.equal(typeof w.tasks.find(t => t.title === 'Invented legacy').priority, 'string');
});
test('Delete on all devices keeps the working hours, the ranking and the keys, as it keeps the other settings', () => {
  const { here } = pair();
  shareStrategy(here, { workingHours: [{ weekdays: [1, 2], from: 9, to: 17 }] }, T0); setCommandPinned(here, 'timer', 'app', true, T0);
  const left = emptied(here);
  assert.deepEqual([left.tasks.length, left.strategyShared, left.commandPrefs], [0, here.strategyShared, here.commandPrefs]);
});

const id = (w, title) => w.tasks.find(t => t.title === title).id;
const open = (w, title) => w.tasks.filter(t => t.title === title && t.state === 'open');
function repeating() {
  const w = workspace('empty'); task(w, 'Invented bins'); w.tasks[0].due = Date.UTC(2026, 11, 7, 9);
  const rule = normalizeRepeat({ unit: 'week', time: '09:00', timeZone: 'UTC', starts: '2026-12-07' }, T0);
  return applyRepeat(w, previewRepeat(w, w.tasks[0].id, rule, T0), T0);
}
const tick = (w, title) => applyCompletion(core, w, completionPreview(w, open(w, title)[0].id), 'task', T0 + MIN);

test('the next occurrence of a repeat, deleted after the last was ticked, comes back; a sync still takes no occurrence this way', () => {
  const backup = tick(repeating(), 'Invented bins'), next = open(backup, 'Invented bins')[0], here = deleteTasks(backup, next.id);
  const { workspace: w, counts, missed } = mergeImport(here, backup);
  assert.deepEqual([counts.tasks, counts.left, missed], [1, 0, []]);
  assert.deepEqual(w.tasks.find(t => t.id === next.id), next);
  const base = structuredClone(here);
  assert.equal(withAdditions(base, undefined, here, backup)?.tasks.length ?? 1, 1, 'the rule a sync relies on is as it was');
  // The series goes on from it.
  assert.equal(tick(w, 'Invented bins').tasks.length, 3);
});

test('an occurrence that cannot come back beside the one open here is named, with the reason, and its steps with it', () => {
  const start = repeating(), backup = tick(start, 'Invented bins'), next = open(backup, 'Invented bins')[0];
  backup.tasks.push(newTask('Invented recycling', next.id, backup));
  // Here the tick was undone, so the first occurrence is open again and the next one gone.
  const { workspace: w, counts, missed } = mergeImport(start, backup);
  assert.equal(open(w, 'Invented bins').length, 1);
  assert.deepEqual([counts.tasks, counts.left], [0, 2]);
  assert.deepEqual(missed, ['“Invented bins” can’t be added: that repeat already has its task here.', '“Invented recycling” can’t be added: it is a step of “Invented bins”.']);
});

test('time whose task cannot come back stays where it is, counted once', () => {
  const start = repeating(); task(start, 'Invented house'); start.tasks[0].parent = id(start, 'Invented house');
  const backup = tick(start, 'Invented bins'), next = open(backup, 'Invented bins')[0], e = { id: crypto.randomUUID(), start: T0, end: T0 + 9 * MIN };
  backup.entries.push({ ...e, taskId: next.id }); start.entries.push({ ...e, taskId: id(start, 'Invented house') });
  const { workspace: w, counts } = mergeImport(start, backup);
  assert.deepEqual([w.entries, counts], [start.entries, { tasks: 0, messages: 0, timed: 0, left: 1 }]);
});

test('tasks both hold that differ are listed, field by field, and keep this workspace\'s version', () => {
  const { here, backup } = pair();
  backup.tasks.find(t => t.title === 'Invented fence').context = 'Notes on the fence'; here.tasks.find(t => t.title === 'Invented fence').context = 'Overwritten';
  backup.messages[0].text = 'Invented note, as it was';
  // A shorter time in the backup, some of it nowhere here, is said too; what both lack is not.
  entry(here, 'Invented shed', 100, 60); entry(backup, 'Invented shed', 300, 10);
  const { workspace: w, different } = mergeImport(here, backup);
  assert.deepEqual(w, here);
  assert.deepEqual(different.map(d => [d.title, d.fields]), [
    ['Invented garden', [{ field: 'messages', here: null, backup: 1 }]],
    ['Invented shed', [{ field: 'time', here: 90 * MIN, backup: 40 * MIN }]],
    ['Invented fence', [{ field: 'context', here: 'Overwritten', backup: 'Notes on the fence' }]],
  ]);
  assert.deepEqual(mergeImport(here, structuredClone(here)).different, []);
  const timed = structuredClone(here); timed.tasks[0].edited = { title: T0 };
  assert.deepEqual(mergeImport(here, timed).different, [], 'when a field was last edited is no difference of its own');
});

test('restored tasks go back between the neighbours they had, whatever was added or moved since', () => {
  const start = workspace('empty'); for (const t of ['a', 'b', 'c', 'd', 'e']) task(start, 'Invented ' + t);
  for (const t of ['1', '2', '3']) task(start, 'Invented c' + t, 'Invented c');
  const backup = structuredClone(start), order = w => w.tasks.map(t => t.title.slice(9)).join(' ');
  const without = (...gone) => deleteTasks(upgradeWorkspace(structuredClone(start)), gone.map(t => id(start, 'Invented ' + t)));
  assert.equal(order(mergeImport(without('b', 'c'), backup).workspace), 'a b c d e c1 c2 c3');
  assert.equal(order(mergeImport(without('a'), backup).workspace), 'a b c d e c1 c2 c3', 'the first goes before the one after it');
  assert.equal(order(mergeImport(without('c2', 'e'), backup).workspace), 'a b c d e c1 c2 c3');
  const moved = without('b'); task(moved, 'Invented new'); moved.tasks.unshift(moved.tasks.splice(moved.tasks.findIndex(t => t.title === 'Invented d'), 1)[0]);
  assert.equal(order(mergeImport(moved, backup).workspace), 'd a b c e c1 c2 c3 new', 'after the task it followed, in the order of today');
});

test('a task that waited for a deleted one waits for it again, except where that would now go round', () => {
  const start = workspace('empty'); for (const t of ['plan', 'dig', 'plant']) task(start, 'Invented ' + t);
  const by = (w, t) => w.tasks.find(x => x.title === 'Invented ' + t);
  by(start, 'dig').dependencies = [by(start, 'plan').id]; by(start, 'plant').dependencies = [by(start, 'plan').id, by(start, 'dig').id];
  const backup = structuredClone(start), here = deleteTasks(upgradeWorkspace(start), by(start, 'plan').id);
  assert.deepEqual(by(here, 'dig').dependencies, []);
  const { workspace: w, different, missed } = mergeImport(here, backup);
  assert.deepEqual([by(w, 'dig').dependencies, new Set(by(w, 'plant').dependencies), different, missed], [by(backup, 'dig').dependencies, new Set(by(backup, 'plant').dependencies), [], []]);
  // In the backup the plan needed nothing; now it would have to wait for its own waiter.
  const round = structuredClone(backup); by(round, 'plan').dependencies = []; const loop = structuredClone(here); by(round, 'plan').parent = by(round, 'dig').id;
  const refused = mergeImport(loop, round);
  assert.deepEqual(by(refused.workspace, 'dig').dependencies, []);
  assert.deepEqual(refused.missed, ['“Invented dig” does not wait for “Invented plan” again: that would now go round in a circle.']);
});
