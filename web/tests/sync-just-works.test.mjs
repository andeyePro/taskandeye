import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { declareFeatures, newTask, startTimer, stopTimer, validate, workspace } from '../.test-output/model.mjs';
import { prepareSync } from '../.test-output/sync.mjs';
import { mergeStale } from '../.test-output/conflicts.mjs';
import { setMessageDraft, submitMessageDraft } from '../.test-output/conversation.mjs';

// Every case where a stale send used to stop on "Changed on another device" (mergeStale gave null, or the merge gave
// `cannot`) now merges by itself, with invented tasks and devices: nothing either device holds is lost, both whole copies
// are saved as a saved conflict copy, and merging on either device gives one timer.
const core = (await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm', import.meta.url)), {})).instance.exports;
const titled = (w, title) => w.tasks.find(t => t.title === title);
function devices() {
  const base = workspace('demo');
  base.tasks.push(newTask('Invented A', null), newTask('Invented B', null));
  return { base, mac: structuredClone(base), phone: structuredClone(base) };
}
const stale = (base, mine, at = 1) => prepareSync({ workspace: mine, dirty: true, syncVersion: at, syncBound: true, generation: 3, base: { version: at, workspace: structuredClone(base) } });
const timerOf = w => [w.timer?.taskId ?? null, w.timer?.run?.ownerDeviceId ?? null];
const spans = w => w.entries.filter(e => e.timerRun).map(e => [e.timerRun.ownerDeviceId, e.start, e.end]).sort((a, b) => a[1] - b[1]);
const merge = (base, mine, theirs, fell = []) => mergeStale(stale(base, mine), { version: 2, workspace: theirs }, new Set(), [], [], 1000, new Set(), fell);

test('a timer started on both devices: the one started later runs on, the other\'s time is an entry, alike on either device', () => {
  const { base, mac, phone } = devices();
  startTimer(mac, core, titled(mac, 'Invented A').id, 'invented-mac', 10_000); declareFeatures(mac);
  startTimer(phone, core, titled(phone, 'Invented B').id, 'invented-phone', 20_000); declareFeatures(phone);
  const onMac = merge(base, mac, phone), onPhone = merge(base, phone, mac);
  for (const m of [onMac, onPhone]) {
    assert.deepEqual(timerOf(m.workspace), [titled(base, 'Invented B').id, 'invented-phone']);
    assert.deepEqual(spans(m.workspace), [['invented-mac', 10_000, 20_000]], 'the Mac\'s run up to the phone\'s start, once');
    assert.equal(m.recoveries.length, 1, 'both whole copies saved');
    validate(m.workspace);
  }
  assert.deepEqual(onMac.workspace.timer, onPhone.workspace.timer);
});

test('one run stopped on both devices: one entry, at the later end, so no time is lost and none counted twice', () => {
  const { base } = devices();
  startTimer(base, core, titled(base, 'Invented A').id, 'invented-phone', 10_000); declareFeatures(base);
  const mine = structuredClone(base), theirs = structuredClone(base);
  stopTimer(mine, core, 50_000); stopTimer(theirs, core, 30_000);
  for (const m of [merge(base, mine, theirs), merge(base, theirs, mine)]) {
    assert.deepEqual([m.workspace.timer, spans(m.workspace), m.workspace.timerTerminals.length], [null, [['invented-phone', 10_000, 50_000]], 1]);
    validate(m.workspace);
  }
});

test('a run one device switched away from and the other stopped later: each run once, no overlap, and the later stop stands', () => {
  const { base } = devices();
  startTimer(base, core, titled(base, 'Invented A').id, 'invented-phone', 10_000); declareFeatures(base);
  const mac = structuredClone(base), phone = structuredClone(base);
  stopTimer(mac, core, 50_000);
  startTimer(phone, core, titled(phone, 'Invented B').id, 'invented-phone', 30_000);
  for (const m of [merge(base, mac, phone), merge(base, phone, mac)]) {
    assert.deepEqual(m.workspace.timer, null, 'the Mac stopped the timer after the phone switched');
    assert.deepEqual(spans(m.workspace), [['invented-phone', 10_000, 30_000], ['invented-phone', 30_000, 50_000]]);
    validate(m.workspace);
  }
});

test('a timer one device started while the other started and stopped another: the running one ends where the other began', () => {
  const { base, mac, phone } = devices();
  startTimer(mac, core, titled(mac, 'Invented A').id, 'invented-mac', 10_000); declareFeatures(mac);
  startTimer(phone, core, titled(phone, 'Invented B').id, 'invented-phone', 20_000); stopTimer(phone, core, 25_000); declareFeatures(phone);
  const m = merge(base, mac, phone);
  assert.deepEqual([m.workspace.timer, spans(m.workspace)], [null, [['invented-mac', 10_000, 20_000], ['invented-phone', 20_000, 25_000]]]);
  validate(m.workspace);
});

test('a timer started on the phone and stopped on the Mac is stopped once, under the phone\'s run', () => {
  const { base } = devices();
  startTimer(base, core, titled(base, 'Invented A').id, 'invented-phone', 10_000); declareFeatures(base);
  const mac = structuredClone(base), phone = structuredClone(base);
  stopTimer(mac, core, 40_000);
  titled(phone, 'Invented B').context = 'Invented phone note';
  const m = merge(base, phone, mac);
  assert.deepEqual([m.workspace.timer, spans(m.workspace), titled(m.workspace, 'Invented B').context], [null, [['invented-phone', 10_000, 40_000]], 'Invented phone note']);
});

test('a task deleted on one device that the other wrote a message on comes back with the message', () => {
  const { base, mac, phone } = devices(), id = titled(base, 'Invented A').id;
  mac.tasks = mac.tasks.filter(t => t.id !== id);
  setMessageDraft(phone, id, 'Invented question', null); submitMessageDraft(phone, id, 5000);
  const m = merge(base, mac, phone);
  assert.ok(titled(m.workspace, 'Invented A'));
  assert.deepEqual(m.workspace.messages.map(x => x.text), ['Invented question']);
});

test('the Mac app\'s archive marks changed on both devices merge mark by mark', async () => {
  const { applyNativeMigration, previewNativeMigration } = await import('../.test-output/native-migration.mjs');
  const { setMessageArchived, isMessageArchived } = await import('../.test-output/conversation.mjs');
  const raw = await readFile(new URL('fixtures/native-semantic-workspace-data.json', import.meta.url), 'utf8'), at = Date.UTC(2026, 10, 20, 9), empty = workspace('empty');
  const base = applyNativeMigration(empty, previewNativeMigration(empty, raw), at), node = base.messages.find(m => m.author === 'imported').taskId;
  const note = text => { setMessageDraft(base, node, text, null); return submitMessageDraft(base, node, at + 1000).id; }, one = note('Invented note one'), two = note('Invented note two');
  const mac = structuredClone(validate(base)), phone = structuredClone(mac);
  assert.equal(setMessageArchived(mac, node, one, true), true);
  assert.equal(setMessageArchived(phone, node, two, true), true);
  const m = mergeStale(stale(validate(base), validate(mac)), { version: 2, workspace: validate(phone) }, new Set(), [], [], 1000, new Set());
  assert.deepEqual([one, two].map(id => isMessageArchived(m.workspace.messages.find(x => x.id === id), m.workspace)), [true, true]);
});

test('nothing merges onto another workspace, an older version or none', () => {
  const { base, mac, phone } = devices(), mine = stale(base, mac);
  assert.equal(mergeStale(mine, { version: 2, workspace: { ...phone, id: 'invented-other' } }), null);
  assert.equal(mergeStale(mine, { version: 1, workspace: phone }), null);
  assert.equal(mergeStale(mine, { version: 2, workspace: null }), null);
});

test('one task timed on both devices with nothing between: the earlier start runs on, alike on either device', () => {
  const { base, mac, phone } = devices(), a = titled(base, 'Invented A').id, at = (h, m) => Date.UTC(2026, 11, 21, h, m);
  startTimer(phone, core, a, 'invented-phone', at(9, 10)); declareFeatures(phone);
  startTimer(mac, core, a, 'invented-mac', at(9, 20)); declareFeatures(mac);
  const onMac = merge(base, mac, phone), onPhone = merge(base, phone, mac);
  for (const m of [onMac, onPhone]) {
    assert.deepEqual([m.workspace.timer.taskId, m.workspace.timer.startedAt, m.workspace.timer.run.ownerDeviceId], [a, at(9, 10), 'invented-phone']);
    assert.deepEqual(spans(m.workspace), [], 'no entry: the time is all in the running timer, counted once');
    assert.deepEqual(m.workspace.timerTerminals.map(t => [t.ownerDeviceId, t.kind]), [['invented-mac', 'discarded']]);
    validate(m.workspace);
  }
  assert.deepEqual(onMac.workspace.timer, onPhone.workspace.timer);
  // Merging the result again with either device's copy changes nothing: the Mac's run stays set aside.
  const again = mergeStale(stale(base, onMac.workspace), { version: 3, workspace: phone }, new Set(), [], [], 1000, new Set());
  assert.deepEqual([again.workspace.timer.startedAt, spans(again.workspace)], [at(9, 10), []]);
});

test('one task timed on both devices, with time tracked on another task between: each stretch stays where it was spent', () => {
  const { base, mac, phone } = devices(), a = titled(base, 'Invented A').id, b = titled(base, 'Invented B').id, at = (h, m) => Date.UTC(2026, 11, 21, h, m);
  startTimer(phone, core, a, 'invented-phone', at(9, 10)); declareFeatures(phone);
  startTimer(mac, core, b, 'invented-mac', at(9, 15)); startTimer(mac, core, a, 'invented-mac', at(9, 20)); declareFeatures(mac);
  for (const m of [merge(base, mac, phone), merge(base, phone, mac)]) {
    assert.deepEqual([m.workspace.timer.taskId, m.workspace.timer.startedAt, m.workspace.timer.run.ownerDeviceId], [a, at(9, 20), 'invented-mac']);
    assert.deepEqual(m.workspace.entries.filter(e => e.timerRun).map(e => [e.taskId, e.start, e.end]).sort((x, y) => x[1] - y[1]), [[a, at(9, 10), at(9, 15)], [b, at(9, 15), at(9, 20)]]);
    validate(m.workspace);
  }
});

test('a timer the phone started at 9:10 shows the 9:10 start on the Mac that adopts it', () => {
  const { base, mac, phone } = devices(), a = titled(base, 'Invented A').id, at = Date.UTC(2026, 11, 21, 9, 10);
  startTimer(phone, core, a, 'invented-phone', at); declareFeatures(phone);
  titled(mac, 'Invented B').context = 'Invented Mac note';
  const m = merge(base, mac, phone);
  assert.deepEqual([m.workspace.timer.taskId, m.workspace.timer.startedAt, titled(m.workspace, 'Invented B').context], [a, at, 'Invented Mac note']);
});
