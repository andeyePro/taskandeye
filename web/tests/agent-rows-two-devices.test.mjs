import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { declareFeatures, newTask, workspace } from '../.test-output/model.mjs';
import { agentCompletion, applyAction, applyTaskUpdate, materialiseAgentTime, materialiseAsk, materialiseCreated } from '../.test-output/agent-exchange.mjs';
import { withAgentPosts, withLegacyRecipients } from '../.test-output/conversation.mjs';
import { mergeWorkspaces } from '../.test-output/merge.mjs';
const core = (await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm', import.meta.url)), {})).instance.exports;

// What an agent's journal asks every open device to apply, with invented tasks: a daily task it closes, and its
// question, answered, whose subtask closes.
const DAILY = { every: 1, unit: 'day', time: '09:00', timeZone: 'Europe/London', starts: '2026-11-01' };
function shared() {
  const w = workspace('empty'), project = newTask('Invented project'), daily = newTask('Invented watering', project.id), asked = newTask('Invented question', project.id);
  daily.repeat = { rule: DAILY, series: crypto.randomUUID(), index: 9, at: Date.parse('2026-11-09T09:00:00Z') }; daily.due = daily.repeat.at;
  w.tasks.push(project, daily, asked); declareFeatures(w);
  return { w, close: { id: crypto.randomUUID(), task: daily.id, at: Date.parse('2026-11-10T01:00:00Z') }, ask: { ask_id: crypto.randomUUID(), subtask_id: asked.id, answered_at: Date.parse('2026-11-10T01:00:05Z') } };
}
// One device applying the records, in the given order, by a clock of its own.
function device(w, records, clock) {
  const real = Date.now; Date.now = () => clock;
  try { return records.reduce((next, r) => agentCompletion(core, next, r.task ?? r.subtask_id, r.at ?? r.answered_at, r.ask_id ? 'ask:' + r.ask_id : 'action:' + r.id), w); } finally { Date.now = real; }
}

test('two open devices applying an agent\'s close and an answered question make the same bytes, and their copies merge', () => {
  const { w, close, ask } = shared();
  const mac = device(w, [ask, close], Date.parse('2026-11-10T01:00:07Z')), phone = device(w, [ask, close], Date.parse('2026-11-10T01:00:19Z'));
  assert.equal(JSON.stringify(phone), JSON.stringify(mac));
  assert.equal(mac.tasks.filter(t => t.title === 'Invented watering').length, 2, 'the next occurrence is added once');
  for (const [l, r] of [[mac, phone], [phone, mac]]) assert.deepEqual(mergeWorkspaces(w, l, r).workspace, mac);
});

test('an agent closing a task whose timer runs stops it the same way on both devices: one time entry after the merge', () => {
  for (const run of [undefined, { id: crypto.randomUUID(), ownerDeviceId: crypto.randomUUID() }]) {
    const { w, close } = shared();
    w.timer = { taskId: close.task, startedAt: close.at - 1800000, ...(run ? { run } : {}) }; declareFeatures(w);
    const mac = device(w, [close], close.at + 7000), phone = device(w, [close], close.at + 19000);
    assert.equal(JSON.stringify(phone), JSON.stringify(mac));
    const merged = mergeWorkspaces(w, mac, phone);
    assert.ok(merged.workspace, merged.cannot);
    assert.deepEqual(merged.workspace.entries.map(e => [e.taskId, e.end - e.start]), [[close.task, 1800000]]);
  }
});

test('applied in either order on the two devices, the same records still merge without a comparison', () => {
  const { w, close, ask } = shared();
  const mac = device(w, [ask, close], 1), phone = device(w, [close, ask], 2);
  for (const [l, r] of [[mac, phone], [phone, mac]]) {
    const merged = mergeWorkspaces(w, l, r);
    assert.ok(merged.workspace, merged.cannot);
    assert.deepEqual(merged.workspace.tasks.map(t => [t.id, t.state]).sort(), mac.tasks.map(t => [t.id, t.state]).sort());
  }
});

test('a question\'s subtask placed by each device\'s own ranking differs, so the devices must share one', () => {
  const { w } = shared(), decimal = { ...structuredClone(w), priorityPolicy: 'decimal-v1' };
  decimal.tasks[0].priority = '3';
  const question = { ask_id: crypto.randomUUID(), task: decimal.tasks[0].id, subtask_id: crypto.randomUUID(), placed: 'subtask', question: 'Invented question?', default: 'Yes', options: [], order: 1, estimate_minutes: 2, remaining_minutes: 2, reversible: true, blocking: false, in_reply_to: null, agent: 'claude', created_at: 1, seen_at: null, answer: null, answered_by: null, answered_at: null, owner_answer: false, seq: null };
  const placed = ranking => { const copy = structuredClone(decimal); assert.ok(materialiseAsk(copy, question, ranking)); return copy.tasks.at(-1); };
  assert.notDeepEqual(placed('multiplicative'), placed('absolute'));
});

test('everything else a device applies from the journal on its own is the same on two devices at different times', () => {
  const { w, ask } = shared(), [project, daily] = w.tasks, at = Date.parse('2026-11-10T01:00:00Z');
  w.messages = [{ id: crypto.randomUUID(), taskId: project.id, author: 'local', model: null, createdAt: Date.UTC(2026, 10, 1), text: 'Invented note to nobody', replyTo: null }];
  const apply = clock => {
    const real = Date.now; Date.now = () => clock;
    try {
      const x = structuredClone(w);
      assert.ok(materialiseAgentTime(x, { id: 'e1', task: project.id, start: at, end: at + 600000, agent: 'claude' }));
      assert.ok(materialiseCreated(x, { task_id: '0b6f4f1e-2b8d-4c51-9a37-5a0f4e3c2d10', parent: project.id, title: 'Invented added task', next_action: '', notes: '', estimate_minutes: 10, priority: 2, assign: 'owner', repeat: DAILY, agent: 'claude', created_at: at }));
      assert.ok(applyTaskUpdate(x, { id: '7c1e9a52-3d4b-4f6a-8e2c-1b0d9f8a7e65', task: daily.id, notes: 'Invented note from the agent', repeat: { ...DAILY, every: 2 }, agent: 'claude', at }));
      assert.ok(applyAction(x, { kind: 'edit', task: project.id, agent: 'claude', fields: { title: 'Invented project, renamed' } }));
      assert.ok(materialiseAsk(x, { ...ask, ask_id: 'q1', task: project.id, subtask_id: '2e4c6a80-1f3d-4b5e-9c7a-0d2f4e6a8c1b', placed: 'subtask', question: 'Invented?', default: 'Yes', options: [], order: 1, estimate_minutes: 2, remaining_minutes: 2, reversible: true, blocking: false, in_reply_to: null, agent: 'claude', created_at: at, answered_at: null }, 'multiplicative'));
      const posted = withAgentPosts(x, [{ id: 'p1', taskId: project.id, replyTo: null, text: 'Invented post', author: 'Claude', model: 'invented-model', createdAt: at }], 'owner-account', [{ taskId: project.id, rootId: 'p1', at }]);
      const addressed = withLegacyRecipients(posted, 'agent:claude');
      declareFeatures(addressed);
      return addressed;
    } finally { Date.now = real; }
  };
  const mac = apply(at + 7000), phone = apply(at + 19000);
  assert.equal(JSON.stringify(phone), JSON.stringify(mac));
  assert.deepEqual(mergeWorkspaces(w, mac, phone).workspace, mac);
});
