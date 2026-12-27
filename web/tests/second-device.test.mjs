import test from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../.test-output/sync.mjs';
import { ownToJoin } from '../.test-output/sample.mjs';
import { mergeStale } from '../.test-output/conflicts.mjs';
import { newTask, upgradeWorkspace, validate, workspace } from '../.test-output/model.mjs';

const scope = JSON.stringify(['hosted', 'invented-account', '6a0c7a4e-9d62-4c1e-8b2f-3e5d7c9a1b40']), titles = w => w.tasks.map(t => t.title);
const made = (kind, ...own) => { const w = upgradeWorkspace(workspace(kind)); for (const t of own) w.tasks.push(newTask(t, null, w)); return w; };
const waiting = w => s.prepareSync({ workspace: w, dirty: true, syncVersion: 0, syncBound: true, generation: 1, syncScope: scope, outgoing: null });
const answer = (w, more = {}) => async () => new Response(JSON.stringify({ version: 1, scope, workspace: w, restores: [], ...more }), { status: 200 });
const read = (l, theirs) => s.sync({ ...l, outgoing: null, dirty: false, syncBound: true }, '', answer(theirs));
const join = async (l, theirs, fell = []) => mergeStale(l, await read(l, theirs), new Set(), [], [], Date.now(), new Set(), fell);

test('an untouched guide gives way to the account’s tasks, with nothing to send', async () => {
  const theirs = made('demo'), joined = await join(waiting(made('steps')), theirs);
  assert.deepEqual([joined.workspace, joined.dirty, joined.outgoing, joined.syncVersion, joined.recoveries], [validate(theirs), false, null, 1, undefined]);
});

test('what was typed joins the account’s tasks under its own id, without the guide, and goes up next; no fault is reported', async () => {
  const mine = made('steps', 'Milk'), theirs = made('demo', 'Paint the shed'), fell = [], joined = await join(waiting(mine), theirs, fell);
  assert.deepEqual(titles(joined.workspace).sort(), [...titles(theirs), 'Milk'].sort());
  assert.equal(joined.workspace.id, theirs.id);
  assert.equal(joined.workspace.tasks.find(t => t.title === 'Milk').id, mine.tasks.at(-1).id);
  assert.deepEqual([joined.dirty, joined.outgoing.baseVersion, fell], [true, 1, []]);
});

test('a timer running on what was typed goes along; one on the guide goes with it', async () => {
  const theirs = made('demo'), mine = made('steps', 'Milk'), on = id => validate({ ...mine, timer: { taskId: id, startedAt: 1_790_000_000_000 } });
  assert.equal(ownToJoin(on(mine.tasks.at(-1).id), theirs).timer.taskId, mine.tasks.at(-1).id);
  assert.equal(ownToJoin(on(mine.tasks[1].id), theirs).timer, null);
});

test('a task put inside the guide keeps the guide above it', () => {
  const mine = made('steps'); mine.tasks.push(newTask('Milk', mine.tasks[0].id, mine));
  assert.deepEqual(titles(ownToJoin(mine, made('demo'))), [mine.tasks[0].title, 'Milk']);
});

test('a device that has agreed a copy, or that syncs with anything but the hosted service, still refuses another workspace', async () => {
  const l = waiting(made('steps', 'Milk')), theirs = made('demo');
  await assert.rejects(read({ ...l, syncVersion: 1 }, theirs), /points to a different workspace/);
  await assert.rejects(s.sync({ ...l, outgoing: null, dirty: false, syncScope: undefined }, '', answer(theirs)), /points to a different workspace/);
});
