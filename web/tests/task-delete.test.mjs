import test from 'node:test';
import assert from 'node:assert/strict';
import {declareFeatures,newTask,workspace} from '../.test-output/model.mjs';
import {asksBeforeDelete,deleteTasks} from '../.test-output/task-delete.mjs';

const tree = () => {
  const w = workspace('empty'), a = newTask('Parent'), b = newTask('Child', a.id), c = newTask('Other');
  c.dependencies = [b.id];
  w.tasks.push(a, b, c);
  w.entries.push({id: 'e1', taskId: b.id, start: 1, end: 2}, {id: 'e2', taskId: c.id, start: 1, end: 2});
  w.timer = {taskId: b.id, startedAt: 3};
  w.messages = [{id: 'm1', taskId: a.id, author: 'local', model: null, createdAt: 1, text: 'hello', replyTo: null}];
  return {w, a, b, c};
};

test('deleting a task removes it, everything under it and every record naming them; a top task takes its time with it', () => {
  const {w, a, c} = tree(), after = deleteTasks(w, a.id);
  assert.deepEqual(after.tasks.map(t => t.title), ['Other']);
  assert.deepEqual(after.tasks[0].dependencies, []);
  assert.deepEqual(after.entries.map(e => e.taskId), [c.id]);
  assert.equal(after.timer, null);
  assert.deepEqual(after.messages, []);
  assert.equal(w.tasks.length, 3, 'the input is not changed');
});

test('deleting a task adds its time, and the time of everything under it, to its parent, with a running timer', () => {
  const {w, a, b} = tree(), d = newTask('Grandchild', b.id);w.tasks.push(d);
  w.entries.push({id: 'e3', taskId: d.id, start: 5, end: 9});
  const after = deleteTasks(w, b.id);
  assert.deepEqual(after.tasks.map(t => t.title), ['Parent', 'Other']);
  assert.deepEqual(after.entries.map(e => [e.id, e.taskId === a.id]), [['e1', true], ['e2', false], ['e3', true]]);
  assert.deepEqual(after.timer, {taskId: a.id, startedAt: 3});
});

// Each of these was refused as "linked to records Task&I has to keep", so the task could never be deleted.
test('deleting a task whose timer was corrected, whose message is being edited, or that alone was closed with its parent', () => {
  const {w, a, b} = tree(), run = {id: 'run', ownerDeviceId: 'phone'};
  w.timer = null;
  w.entries.push({id: 'timer:run', taskId: a.id, start: 10, end: 15, timerRun: run});
  w.timerTerminals = [{...run, taskId: a.id, start: 10, end: 20, entryId: 'timer:run', kind: 'stopped'}];
  w.timerCorrections = [{id: 'fix', runId: 'run', fromEnd: 20, end: 15, at: 30, recoveryId: 'r'}];
  w.editDrafts = [{messageId: 'm1', expectedRevision: 'm1', expectedText: 'hello', text: 'hello there'}];
  declareFeatures(w);
  const top = deleteTasks(w, a.id);
  assert.deepEqual([top.timerTerminals, top.timerCorrections, top.editDrafts], [[], [], []]);
  const kept = deleteTasks(w, b.id);
  assert.deepEqual([kept.timerCorrections.length, kept.editDrafts.length], [1, 1], 'what belongs to other tasks stays');
  const late = tree(), closed = late.w.tasks.find(t => t.title === 'Child');
  late.w.timer = null; closed.state = 'done'; late.w.tasks.find(t => t.title === 'Parent').state = 'done';
  late.w.taskOperations = [{id: 'op', taskId: late.a.id, at: 5, author: 'local', model: null, kind: 'complete', scope: 'subtree', changes: [{taskId: closed.id, title: 'Child', before: 'open', after: 'done'}]}];
  assert.deepEqual(deleteTasks(late.w, closed.id).taskOperations, []);
});
test('several branches go at once, each one’s time to its own parent', () => {
  const {w, a, b, c} = tree(), d = newTask('Other child', c.id); w.tasks.push(d); w.entries.push({id: 'e3', taskId: d.id, start: 5, end: 9});
  const after = deleteTasks(w, [b.id, d.id]);
  assert.deepEqual(after.tasks.map(t => t.title), ['Parent', 'Other']);
  assert.deepEqual(after.entries.map(e => [e.id, e.taskId]), [['e1', a.id], ['e2', c.id], ['e3', c.id]]);
});
test('only a task with steps, messages, diary entries or time, or several at once, is asked about', () => {
  const w = workspace('empty'), [bare, up, step, said, timed, running] = ['Bare', 'Up', 'Step', 'Said', 'Timed', 'Running'].map(t => newTask(t));
  step.parent = up.id; Object.assign(bare, {context: 'Invented notes', due: 5}); w.tasks.push(bare, up, step, said, timed, running);
  w.messages = [{id: 'm', taskId: said.id, author: 'local', model: null, createdAt: 1, text: 'hello', replyTo: null, to: 'diary'}];
  w.entries.push({id: 'e', taskId: timed.id, start: 1, end: 2}); w.timer = {taskId: running.id, startedAt: 3};
  assert.deepEqual([bare, up, step, said, timed, running].map(t => asksBeforeDelete(w, [t.id])), [false, true, false, true, true, true]);
  assert.equal(asksBeforeDelete(w, [bare.id, step.id]), true);
});
