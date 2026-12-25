import test from 'node:test';
import assert from 'node:assert/strict';
import {left, mergeWorkspaces, withAdditions} from '../.test-output/merge.mjs';
import {mergeStale} from '../.test-output/conflicts.mjs';
import {prepareSync} from '../.test-output/sync.mjs';
import {declareFeatures, newTask, validate, workspace} from '../.test-output/model.mjs';
import {beginMessageEdit, deleteMessage, setMessageDraft, setThreadDone, submitMessageDraft, submitMessageEdit, updateMessageEdit} from '../.test-output/conversation.mjs';
import {deleteTasks} from '../.test-output/task-delete.mjs';
import {applyAction, materialiseCreated} from '../.test-output/agent-exchange.mjs';

// validate needs the wasm link kernel from `npm run build`. Without it, the merge is checked against the structural
// invariants validate also enforces; with it, against both.
const wasm = (() => { try { const w = workspace('empty'); w.tasks.push(newTask('Probe')); validate(w); return true; } catch { return false; } })();
function structural(w) {
  const ids = new Set(), byId = new Map(w.tasks.map(t => [t.id, t]));
  for (const t of w.tasks) { if (ids.has(t.id)) throw Error('duplicate task'); ids.add(t.id); }
  for (const t of w.tasks) {
    if (t.parent !== null && !ids.has(t.parent) || t.dependencies.some(d => !ids.has(d))) throw Error('missing parent or dependency');
    for (let at = t, n = 0; at.parent !== null; at = byId.get(at.parent)) if (++n > w.tasks.length) throw Error('parent cycle');
  }
  const open = new Set();
  for (const t of w.tasks) if (t.repeat && (t.state === 'open' || t.state === 'blocked')) { if (open.has(t.repeat.series)) throw Error('two open occurrences'); open.add(t.repeat.series); }
  const messages = new Map();
  for (const m of w.messages ?? []) { if (messages.has(m.id) || !ids.has(m.taskId) || m.replyTo !== null && messages.get(m.replyTo)?.taskId !== m.taskId) throw Error('message order'); messages.set(m.id, m); }
  const drafted = new Set();
  for (const d of w.drafts ?? []) { if (drafted.has(d.taskId) || !ids.has(d.taskId) || messages.has(d.id) || d.replyTo !== null && !messages.has(d.replyTo)) throw Error('draft'); drafted.add(d.taskId); }
  for (const d of w.editDrafts ?? []) if (!messages.has(d.messageId)) throw Error('edit draft');
  for (const d of w.threadsDone ?? []) if (messages.get(d.rootId)?.replyTo !== null) throw Error('done conversation');
  const ops = new Set();
  for (const op of w.taskOperations ?? []) { if (ops.has(op.id) || !ids.has(op.taskId) || op.changes.some(c => !ids.has(c.taskId))) throw Error('task history'); ops.add(op.id); }
  for (const r of w.parentReviews ?? []) if (!ids.has(r.taskId)) throw Error('parent review');
  return wasm ? validate(w) : structuredClone(w);
}
const freeze = x => { if (x && typeof x === 'object') { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
const merge = (b, l, r) => mergeWorkspaces(freeze(b), freeze(l), freeze(r), structural);
const merged = (b, l, r) => { const result = merge(b, l, r); assert.ok(result.workspace, result.cannot); return result.workspace; };
const cannot = (b, l, r, why) => { const result = merge(b, l, r); assert.ok(result.cannot, 'expected cannot'); if (why) assert.match(result.cannot, why); };
const merged2 = (b, l, r, changes) => { const result = mergeWorkspaces(b, l, r, structural, undefined, changes); assert.ok(result.workspace, result.cannot); return result.workspace; };
const copy = structuredClone;
const titles = w => w.tasks.map(t => t.title);
const sortKeys = x => Array.isArray(x) ? x.map(sortKeys) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sortKeys(x[k])])) : x;
// Ticks a task as completion.ts does without a dependency policy: the state, then one history record.
const tick = (w, title, at) => {
  const t = w.tasks.find(t => t.title === title);
  w.tasks = w.tasks.map(x => x === t ? {...x, state: 'done'} : x);
  (w.taskOperations ??= []).push({id: crypto.randomUUID(), taskId: t.id, at, author: 'local', model: null, kind: 'complete', scope: 'task', changes: [{taskId: t.id, title, before: 'open', after: 'done'}]});
  return w;
};
// Deletes as task-delete.ts does (which validates, so needs the wasm core): the task, its subtree and every record naming them.
const remove = (input, title) => {
  const w = copy(input), gone = new Set([task(w, title).id]);
  for (let n = 0; n < w.tasks.length; n++) for (const t of w.tasks) if (gone.has(t.parent)) gone.add(t.id);
  w.tasks = w.tasks.filter(t => !gone.has(t.id)).map(t => ({...t, dependencies: t.dependencies.filter(d => !gone.has(d))}));
  for (const [k, v] of Object.entries(w)) if (Array.isArray(v) && k !== 'tasks') w[k] = v.filter(r => !gone.has(r.taskId));
  return w;
};
const task = (w, title) => w.tasks.find(t => t.title === title);
const add = (w, title, parent = null, after) => { const t = newTask(title, parent && task(w, parent).id); w.tasks.splice(after ? w.tasks.indexOf(task(w, after)) + 1 : w.tasks.length, 0, t); return t; };
const message = (w, title, text, replyTo = null, at = 1000) => {
  const m = {id: crypto.randomUUID(), taskId: task(w, title).id, author: 'local', model: null, createdAt: at, text, replyTo};
  w.messages = [...w.messages ?? [], m]; return m;
};
function packing() {
  const w = workspace('empty'), list = newTask('Packing');
  w.tasks.push(list, ...['Passport', 'Chargers', 'Adapter', 'Tickets'].map(t => newTask(t, list.id)), newTask('Water plants'));
  message(w, 'Passport', 'In the drawer?');
  return w;
}
const DAY = {every: 1, unit: 'day', time: '09:00', timeZone: 'Europe/London', starts: '2026-11-01'};
function repeating() {
  const w = packing(), t = task(w, 'Water plants');
  t.repeat = {rule: DAY, series: crypto.randomUUID(), index: 1, at: 1793520000000};
  w.version = 2; w.requiredFeatures = ['web-repeats-v1'];
  return w;
}
const complete = (w, at) => {
  const t = task(w, 'Water plants'), next = {...newTask('Water plants', null), repeat: {...t.repeat, index: 2, at: t.repeat.at + 86400000}};
  tick(w, 'Water plants', at); w.tasks.splice(w.tasks.indexOf(task(w, 'Water plants')) + 1, 0, next);
  return w;
};

test('different tasks ticked on each device both stay ticked, with both history records', () => {
  const base = packing(), local = tick(copy(base), 'Passport', 10), remote = tick(copy(base), 'Chargers', 20);
  const w = merged(base, local, remote);
  assert.deepEqual(w.tasks.filter(t => t.state === 'done').map(t => t.title), ['Passport', 'Chargers']);
  assert.deepEqual(w.taskOperations.map(op => op.at), [20, 10], 'the other device\'s record comes first');
});
test('additions on both devices are kept; two after the same neighbour put the other device\'s first', () => {
  const base = packing(), local = copy(base), remote = copy(base);
  add(local, 'Toothbrush', 'Packing', 'Chargers'); add(remote, 'Sunglasses', 'Packing', 'Chargers'); add(remote, 'Book');
  assert.deepEqual(titles(merged(base, local, remote)), ['Packing', 'Passport', 'Chargers', 'Sunglasses', 'Toothbrush', 'Adapter', 'Tickets', 'Water plants', 'Book']);
});
test('a task deleted on one device and untouched on the other is deleted', () => {
  const base = packing(), local = remove(base, 'Tickets'), remote = tick(copy(base), 'Adapter', 5);
  const w = merged(base, local, remote);
  assert.deepEqual(titles(w), ['Packing', 'Passport', 'Chargers', 'Adapter', 'Water plants']);
  assert.equal(task(w, 'Adapter').state, 'done');
});
test('a deletion against an edit, a new child, a new message, a new dependency or a reply draft cannot merge', () => {
  const base = packing(), gone = remove(base, 'Passport');
  const edited = copy(base); task(edited, 'Passport').context = 'Renewed in May';
  cannot(base, gone, edited, /deleted on one device/);
  const child = copy(base); add(child, 'Photocopy', 'Passport');
  cannot(base, gone, child); cannot(base, child, gone);
  const talked = copy(base); message(talked, 'Passport', 'Found it');
  cannot(base, gone, talked);
  const needs = copy(base); task(needs, 'Tickets').dependencies = [task(base, 'Passport').id];
  cannot(base, needs, gone, /deleted on one device is used/);
  const reply = copy(base); setMessageDraft(reply, task(base, 'Passport').id, 'yes', base.messages[0].id);
  cannot(base, gone, reply);
});
test('the same task field edited differently on both devices cannot merge, but for its text; the same edit on both merges', () => {
  const base = packing(), local = copy(base), remote = copy(base);
  task(local, 'Adapter').estimate = 11; task(remote, 'Adapter').estimate = 13;
  cannot(base, copy(local), copy(remote), /changed on both/);
  task(local, 'Adapter').estimate = 13; task(local, 'Adapter').title = 'Adapter (EU)'; task(remote, 'Adapter').title = 'Adapter (US)';
  assert.equal(task(merged(base, copy(local), copy(remote)), 'Adapter (US)').context, 'Title kept from another tab or device: Adapter (EU)');
  const same = copy(remote); task(same, 'Adapter (US)').title = 'Adapter (EU)'; task(same, 'Tickets').context = 'Printed';
  const w = merged(base, local, same);
  assert.equal(task(w, 'Adapter (EU)').parent, task(base, 'Packing').id);
  assert.equal(task(w, 'Tickets').context, 'Printed');
});
test('moves: one device\'s move merges; A under B on one and B under A on the other cannot', () => {
  const base = packing(), local = copy(base), remote = copy(base);
  task(local, 'Water plants').parent = task(base, 'Packing').id; task(remote, 'Tickets').title = 'Train tickets';
  assert.equal(task(merged(base, local, remote), 'Water plants').parent, task(base, 'Packing').id);
  const a = copy(base), b = copy(base);
  task(a, 'Passport').parent = task(base, 'Chargers').id; task(b, 'Chargers').parent = task(base, 'Passport').id;
  cannot(base, a, b);
});
test('a task added or moved under a task the other device completed cannot merge; under one it renamed, it merges', () => {
  const base = packing(), local = tick(copy(base), 'Passport', 1), remote = copy(base);
  add(remote, 'Visa', 'Passport');
  cannot(base, local, remote, /under a task the other device completed/);
  cannot(base, remote, local);
  const renamed = copy(base); task(renamed, 'Passport').title = 'Passports';
  assert.equal(task(merged(base, renamed, remote), 'Visa').parent, task(base, 'Passport').id);
});
test('a project archived on one device: open work or a message anywhere in it from the other cannot merge; work outside it merges', () => {
  const base = tick(packing(), 'Chargers', 1); add(base, 'Photocopy', 'Passport');
  const archived = copy(base), p = task(archived, 'Packing'); p.archivedAt = 30;
  archived.archiveOperations = [{id: crypto.randomUUID(), taskId: p.id, at: 30, author: 'local', model: null, kind: 'archive', before: null, after: 30}];
  const deep = copy(base); add(deep, 'Visa copy', 'Photocopy');
  const reopened = copy(base); task(reopened, 'Chargers').state = 'open';
  const talked = copy(base); message(talked, 'Adapter', 'Type G?');
  for (const other of [deep, reopened, talked]) { cannot(base, archived, other, /the other device completed, reopened, abandoned or archived/); cannot(base, other, archived); }
  const outside = copy(base); task(outside, 'Water plants').context = 'Twice a week';
  assert.equal(task(merged(base, archived, outside), 'Packing').archivedAt, 30);
});
test('a done task moved into a project archived in the same send closes it to the other device\'s new steps', () => {
  const base = tick(packing(), 'Water plants', 1), mac = copy(base), phone = copy(base), trip = task(mac, 'Packing');
  task(mac, 'Water plants').parent = trip.id; trip.archivedAt = 30;
  add(phone, 'Invented open step', 'Water plants');
  cannot(base, mac, phone, /under a task the other device completed, reopened, abandoned or archived/);
  cannot(base, phone, mac, /under a task the other device completed, reopened, abandoned or archived/);
});
test('a task moved under a task the same device just added merges with the other device\'s edit to it; under a new done task it cannot', () => {
  const base = packing(), mac = copy(base), phone = copy(base), trip = add(mac, 'Invented trip');
  task(mac, 'Water plants').parent = trip.id; task(phone, 'Water plants').context = 'Twice a week';
  const w = merged(base, mac, phone);
  assert.deepEqual([task(w, 'Water plants').parent, task(w, 'Water plants').context], [trip.id, 'Twice a week']);
  assert.equal(task(merged(base, phone, mac), 'Water plants').parent, trip.id);
  const closed = copy(mac); task(closed, 'Invented trip').state = 'done';
  cannot(base, closed, phone);
});
test('a message draft typed in a branch the other device archived cannot merge', () => {
  const base = packing(), archived = copy(base), drafted = copy(base);
  task(archived, 'Packing').archivedAt = 30;
  setMessageDraft(drafted, task(base, 'Adapter').id, 'Invented draft', null);
  cannot(base, archived, drafted, /draft was written in a branch the other device completed, reopened, abandoned or archived/);
});
test('an edit of a message in a branch the other device archived cannot merge as a draft', () => {
  const base = packing(), archived = copy(base), editing = copy(base), m = base.messages[0];
  task(archived, 'Packing').archivedAt = 30;
  editing.editDrafts = [{messageId: m.id, expectedRevision: m.id, expectedText: m.text, text: 'Invented edit'}];
  cannot(base, archived, editing, /draft was written in a branch the other device completed, reopened, abandoned or archived/);
  cannot(base, editing, archived, /draft was written in a branch/);
  const opened = copy(base); opened.editDrafts = [{messageId: m.id, expectedRevision: m.id, expectedText: m.text, text: m.text}];
  assert.equal(task(merged(base, archived, opened), 'Packing').archivedAt, 30, 'Edit opened with nothing typed is no change');
});
test('a reorder on one device is kept; reorders on both cannot merge', () => {
  const base = packing(), local = copy(base), remote = tick(copy(base), 'Tickets', 3);
  local.tasks.push(local.tasks.splice(1, 1)[0]);
  assert.deepEqual(titles(merged(base, local, remote)), ['Packing', 'Chargers', 'Adapter', 'Tickets', 'Water plants', 'Passport']);
  const other = copy(remote); other.tasks.reverse();
  cannot(base, local, other, /reordered on both/);
});
test('a repeating task: completed on one device merges, with its next occurrence after it; completed on both cannot', () => {
  const base = repeating(), local = complete(copy(base), 50), remote = tick(copy(base), 'Passport', 60);
  const w = merged(base, local, remote);
  assert.deepEqual(w.tasks.filter(t => t.title === 'Water plants').map(t => [t.state, t.repeat.index]), [['done', 1], ['open', 2]]);
  assert.equal(w.tasks.at(-1).repeat.index, 2);
  cannot(base, local, complete(copy(base), 50), /repeating task/);
  const renamed = copy(base); task(renamed, 'Water plants').context = 'The fern too';
  cannot(base, local, renamed);
});
test('a series named after its first task, as an agent\'s repeat is, is not a use of that task once it is deleted', () => {
  const base = repeating(), first = task(base, 'Water plants'); first.repeat.series = first.id; complete(base, 40);
  const gone = copy(base); gone.tasks = gone.tasks.filter(t => t.id !== first.id); gone.taskOperations = [];
  const next = copy(base); next.tasks.find(t => t.repeat?.index === 2).context = 'The fern too';
  cannot(base, gone, next, /repeating task changed on both/);
  cannot(base, next, gone, /repeating task changed on both/);
});
test('message drafts: one device\'s draft merges, drafts on different tasks merge, the same draft typed on both cannot', () => {
  const base = packing(), id = title => task(base, title).id;
  setMessageDraft(base, id('Adapter'), 'Which plug?', null);
  setMessageDraft(base, id('Tickets'), 'Print', null);
  const local = copy(base), remote = copy(base);
  setMessageDraft(local, id('Adapter'), 'Which plug? Type G', null);
  setMessageDraft(remote, id('Tickets'), 'Print both', null);
  const w = merged(base, local, remote);
  assert.deepEqual(w.drafts.map(d => d.text).sort(), ['Print both', 'Which plug? Type G']);
  const both = copy(base); setMessageDraft(both, id('Adapter'), 'Which plug? Type C', null);
  cannot(base, local, both, /drafts: changed on both/);
  const sent = copy(base); submitMessageDraft(sent, id('Adapter'), 2000);
  cannot(base, sent, local, /drafts: deleted on one device/);
  assert.equal(merged(base, sent, remote).messages.at(-1).text, 'Which plug?');
});
test('a reply to an older message stays after it when the other device added messages', () => {
  const base = packing(), local = copy(base), remote = copy(base);
  message(remote, 'Passport', 'Expires in 2031', null, 3000); message(remote, 'Chargers', 'Two USB-C', null, 3001);
  message(local, 'Passport', 'Yes, top drawer', base.messages[0].id, 2000);
  const w = merged(base, local, remote);
  assert.deepEqual(w.messages.map(m => m.text), ['In the drawer?', 'Expires in 2031', 'Two USB-C', 'Yes, top drawer']);
});
test('a message edited on one device while being edited on the other cannot merge', () => {
  const base = packing(), local = copy(base), remote = copy(base), m = base.messages[0];
  local.editDrafts = [{messageId: m.id, expectedRevision: m.id, expectedText: m.text, text: 'In the desk?'}];
  remote.messages = [{...m, revisions: [{id: crypto.randomUUID(), author: 'local', model: null, createdAt: 5, text: 'In the safe?'}]}];
  cannot(base, local, remote, /being edited/);
});
test('a conversation marked done on one device and written to on the other cannot merge', () => {
  const base = packing(); base.version = 2; base.requiredFeatures = ['thread-done-v1']; base.threadsDone = [];
  const local = copy(base), remote = copy(base), root = base.messages[0];
  setThreadDone(local, root.taskId, root.id, true, 9000);
  message(remote, 'Passport', 'Not there', root.id, 8000);
  cannot(base, local, remote, /marked done/);
  const other = copy(base); message(other, 'Chargers', 'Two', null, 8000);
  assert.equal(merged(base, local, other).threadsDone.length, 1);
});
test('a running timer anywhere cannot merge; time logged on one device merges', () => {
  const base = packing(), local = tick(copy(base), 'Passport', 1), remote = copy(base);
  remote.timer = {taskId: task(base, 'Adapter').id, startedAt: 5};
  cannot(base, local, remote, /timer/);
  const timed = copy(base); timed.timer = {taskId: task(base, 'Adapter').id, startedAt: 5};
  cannot(timed, tick(copy(timed), 'Passport', 1), tick(copy(timed), 'Chargers', 2), /timer/);
  const logged = copy(base); logged.entries.push({id: 'e1', taskId: task(base, 'Adapter').id, start: 1, end: 2});
  assert.deepEqual(merged(base, local, logged).entries.map(e => e.id), ['e1']);
});
test('this device\'s change already in the other copy (a lost receipt) merges as the same change on both', () => {
  const base = packing(), sent = tick(copy(base), 'Passport', 10), local = copy(sent), remote = copy(sent);
  task(local, 'Tickets').context = 'In the app'; tick(remote, 'Chargers', 20);
  const w = merged(base, local, remote);
  assert.deepEqual(w.taskOperations.map(op => op.at), [10, 20]);
  assert.equal(task(w, 'Tickets').context, 'In the app');
});
test('the same task ticked on both devices cannot merge, though the task itself changed the same way', () => {
  const base = packing();
  cannot(base, tick(copy(base), 'Passport', 1), tick(copy(base), 'Passport', 2), /on both devices/);
});
test('under a choice, the same repeating task completed on both devices keeps the chosen side\'s completion and next occurrence only', () => {
  const base = repeating(), local = complete(copy(base), 50), remote = complete(copy(base), 60);
  for (const [prefer, side, at] of [['l', local, 50], ['r', remote, 60]]) {
    const result = mergeWorkspaces(freeze(base), freeze(local), freeze(remote), structural, prefer);
    assert.ok(result.workspace, result.cannot);
    const w = result.workspace;
    assert.deepEqual(w.tasks.filter(t => t.title === 'Water plants').map(t => [t.state, t.repeat.index]), [['done', 1], ['open', 2]]);
    assert.equal(w.tasks.find(t => t.repeat?.index === 2).id, side.tasks.find(t => t.repeat?.index === 2).id);
    assert.deepEqual(w.taskOperations.map(op => op.at), [at]);
  }
});
test('under a choice, the same task ticked on both devices keeps one completion record, the chosen side\'s, and the other side\'s other ticks', () => {
  const base = packing(), local = tick(copy(base), 'Passport', 1), remote = tick(tick(copy(base), 'Passport', 2), 'Chargers', 3);
  for (const [prefer, ats] of [['l', [1, 3]], ['r', [2, 3]]]) {
    const result = mergeWorkspaces(freeze(base), freeze(local), freeze(remote), structural, prefer);
    assert.ok(result.workspace, result.cannot);
    assert.deepEqual(result.workspace.taskOperations.map(op => op.at).sort(), ats);
    assert.deepEqual(result.workspace.tasks.filter(t => t.state === 'done').map(t => t.title), ['Passport', 'Chargers']);
  }
});
test('identical additions on both devices, such as copied agent posts, are kept once', () => {
  const base = packing(), local = tick(copy(base), 'Passport', 1), remote = tick(copy(base), 'Chargers', 2), post = {id: crypto.randomUUID(), taskId: task(base, 'Adapter').id, author: 'local', model: null, createdAt: 4, text: 'Type G', replyTo: null};
  local.messages = [...local.messages, post]; remote.messages = [...remote.messages, post];
  assert.deepEqual(merged(base, local, remote).messages.map(m => m.text), ['In the drawer?', 'Type G']);
});
test('an unknown top-level field or the workspace renamed differently on both cannot merge; a rename or an archive on one merges', () => {
  const base = packing(), local = tick(copy(base), 'Passport', 1), remote = tick(copy(base), 'Chargers', 2);
  cannot(base, local, {...remote, futureField: []}, /futureField/);
  cannot(base, {...local, futureField: []}, {...local, futureField: []}, /futureField/);
  assert.equal(merged(base, local, {...remote, name: 'Trip'}).name, 'Trip');
  cannot(base, {...local, name: 'Holiday'}, {...remote, name: 'Trip'}, /name: changed on both/);
  const archived = copy(remote), t = task(archived, 'Chargers');
  t.archivedAt = 30; archived.archiveOperations = [{id: crypto.randomUUID(), taskId: t.id, at: 30, author: 'local', model: null, kind: 'archive', before: null, after: 30}];
  const w = merged(base, local, archived);
  assert.deepEqual([task(w, 'Chargers').archivedAt, w.archiveOperations.length, task(w, 'Passport').state], [30, 1, 'done']);
});
test('one task edited on both devices in different fields keeps both edits; the same field edited differently cannot merge, but for its text', () => {
  const base = packing(), local = copy(base), remote = copy(base);
  task(local, 'Adapter').title = 'Adapter (EU)'; task(remote, 'Adapter').context = 'Two of them'; task(remote, 'Adapter').priority = 3;
  const t = task(merged(base, local, remote), 'Adapter (EU)');
  assert.deepEqual([t.context, t.priority], ['Two of them', 3]);
  const notes = copy(base); task(notes, 'Adapter').context = 'One will do'; task(notes, 'Adapter').priority = 1;
  cannot(base, remote, notes, /tasks: changed on both/);
});
test('a task\'s text edited differently on both devices merges: the other device\'s stands and this device\'s is kept once in the notes', () => {
  const base = packing(), local = copy(base), remote = copy(base);
  Object.assign(task(local, 'Adapter'), {title: 'Adapter (EU)', action: 'Buy one', context: 'One will do'});
  Object.assign(task(remote, 'Adapter'), {title: 'Adapter (US)', action: 'Borrow one', context: 'Two of them'});
  const w = merged(base, local, remote), t = task(w, 'Adapter (US)');
  assert.deepEqual([t.action, t.context], ['Borrow one', 'Two of them\n\nTitle kept from another tab or device: Adapter (EU)\n\nNext action kept from another tab or device: Buy one\n\nNotes kept from another tab or device: One will do']);
  const short = copy(base), long = copy(base);
  Object.assign(task(short, 'Adapter'), {action: 'Borrow', title: 'Invoice 1243 due 3 Dec'}); Object.assign(task(long, 'Adapter'), {action: 'Borrow one', title: 'Invoice 1234 due 3 Dec'});
  const near = task(merged(base, short, long), 'Invoice 1234 due 3 Dec');
  assert.deepEqual([near.action, near.context], ['Borrow one', 'Title kept from another tab or device: Invoice 1243 due 3 Dec']);
  // A shortening here that the other device's text starts with is kept, not undone unseen; notes cleared here stay a
  // collision; a kept line is skipped only where that line is in the notes, not the bare text.
  const notes = copy(base); task(notes, 'Adapter').context = 'Para one\n\nPara two';
  const cut = copy(notes), grown = copy(notes);
  task(cut, 'Adapter').context = 'Para one'; task(grown, 'Adapter').context = 'Para one\n\nPara two\n\nPara three';
  assert.equal(task(merged(notes, cut, grown), 'Adapter').context, 'Para one\n\nPara two\n\nPara three\n\nNotes kept from another tab or device: Para one');
  const cleared = copy(notes); task(cleared, 'Adapter').context = '';
  cannot(notes, cleared, grown, /changed on both/);
  const named = copy(base), mentions = copy(base);
  task(named, 'Adapter').title = 'Adapter (EU)'; Object.assign(task(mentions, 'Adapter'), {title: 'Adapter (US)', context: 'Not Adapter (EU)'});
  assert.equal(task(merged(base, named, mentions), 'Adapter (US)').context, 'Not Adapter (EU)\n\nTitle kept from another tab or device: Adapter (EU)');
});
const retitle = (w, id, title, at) => { const t = w.tasks.find(t => t.id === id), before = {title: t.title}; t.title = title; return {id: crypto.randomUUID(), kind: 'edit', task: id, fields: {title}, before, after: {title}, agent: 'claude', by: 'agent', authority: 'own', at, applied_at: at + 1}; };
test('an agent\'s two title writes applied on different devices merge to the later one, with no kept line', () => {
  for (const titles of [['Usage: 14% of week used, 8% under pace', 'Usage: 14% of week used, 9% under pace'], ['Invented status: build green', 'Invented status: deploy waiting']]) {
    const base = packing(), mac = copy(base), phone = copy(base);
    const id = task(base, 'Adapter').id, changes = [retitle(phone, id, titles[0], 200), retitle(mac, id, titles[1], 300)];
    for (const [l, r] of [[mac, phone], [phone, mac]]) {
      const t = merged2(freeze(base), freeze(l), freeze(r), changes).tasks.find(t => t.id === task(base, 'Adapter').id);
      assert.deepEqual([t.title, t.context], [titles[1], task(base, 'Adapter').context]);
    }
  }
  // Without the journal (not read yet after a reload) nothing says either is the agent's, so this device's is kept.
  const base = packing(), mac = copy(base), phone = copy(base);
  retitle(phone, task(base, 'Adapter').id, 'Usage: 14% of week used, 8% under pace', 200); retitle(mac, task(base, 'Adapter').id, 'Usage: 15% of week used, 9% under pace', 300);
  const t = merged(base, phone, mac).tasks.find(t => t.id === task(base, 'Adapter').id);
  assert.deepEqual([t.title, t.context], ['Usage: 15% of week used, 9% under pace', 'Title kept from another tab or device: Usage: 14% of week used, 8% under pace']);
});
test('a title the agent wrote on one device and the owner typed on the other keeps the owner\'s, on either side', () => {
  const base = packing(), id = task(base, 'Adapter').id, agent = copy(base), owner = copy(base);
  const changes = [retitle(agent, id, 'Invented status: 3 left', 500)];
  task(owner, 'Adapter').title = 'Adapter, owner\'s words';
  for (const [l, r] of [[agent, owner], [owner, agent]]) {
    const t = merged2(freeze(base), freeze(l), freeze(r), changes).tasks.find(t => t.id === id);
    assert.deepEqual([t.title, t.context], ['Adapter, owner\'s words', task(base, 'Adapter').context]);
  }
});
test('time entries changed on both devices merge by id: the later end of one entry, every entry either added, none dropped; any other change on both stays a collision', () => {
  const base = packing(), id = task(base, 'Adapter').id;
  base.entries.push({id: 'e1', taskId: id, start: 1000, end: 2000, source: 'focus'}, {id: 'e2', taskId: id, start: 3000, end: 4000, source: 'focus'});
  declareFeatures(base);
  const local = copy(base), remote = copy(base);
  local.entries[0].end = 5000; remote.entries[0].end = 3000;
  local.entries.push({id: 'e3', taskId: id, start: 6000, end: 7000, source: 'focus'}); remote.entries.push({id: 'e4', taskId: id, start: 6000, end: 8000, source: 'focus'});
  local.entries[1].end = 4500; remote.entries.splice(1, 1);
  for (const [l, r] of [[local, remote], [remote, local]]) {
    const w = merged(base, l, r);
    assert.deepEqual(Object.fromEntries(w.entries.map(e => [e.id, e.end])), {e1: 5000, e2: 4500, e3: 7000, e4: 8000});
  }
  const moved = copy(base), started = copy(base);
  moved.entries[0].start = 1500; moved.entries[0].end = 5000; started.entries[0].start = 1200;
  cannot(base, moved, started, /entries: changed on both/);
  const shifted = copy(base), gone = copy(base);
  shifted.entries[1].start = 3500; shifted.entries[1].end = 4500; gone.entries.splice(1, 1);
  cannot(base, shifted, gone, /entries: deleted on one device and changed on the other/);
});
test('prefer settles each collision for its side and keeps the other side\'s changes that do not collide', () => {
  const base = packing(), local = copy(base), remote = copy(base);
  task(local, 'Adapter').context = 'Mine'; task(remote, 'Adapter').context = 'Theirs'; task(remote, 'Adapter').title = 'Plug adapter';
  add(remote, 'Sun cream', 'Packing'); task(local, 'Tickets').context = 'In the app';
  const ours = mergeWorkspaces(base, local, remote, structural, 'l').workspace, theirs = mergeWorkspaces(base, local, remote, structural, 'r').workspace;
  assert.deepEqual([task(ours, 'Plug adapter').context, task(theirs, 'Plug adapter').context], ['Mine', 'Theirs']);
  for (const w of [ours, theirs]) assert.deepEqual([task(w, 'Sun cream')?.parent, task(w, 'Tickets').context], [task(base, 'Packing').id, 'In the app']);
  const gone = remove(base, 'Adapter');
  assert.equal(task(mergeWorkspaces(base, gone, remote, structural, 'l').workspace, 'Plug adapter'), undefined);
  const restored = mergeWorkspaces(base, gone, remote, structural, 'r').workspace;
  assert.deepEqual([titles(restored), task(restored, 'Plug adapter').context], [['Packing', 'Passport', 'Chargers', 'Plug adapter', 'Tickets', 'Water plants', 'Sun cream'], 'Theirs']);
});
test('required features are the union of both sides and the version the higher', () => {
  const base = packing(), local = copy(base), remote = tick(copy(base), 'Chargers', 2);
  task(local, 'Water plants').repeat = {rule: DAY, series: crypto.randomUUID(), index: 1, at: 1793520000000};
  local.version = 2; local.requiredFeatures = ['web-repeats-v1'];
  let w = merged(base, local, remote);
  assert.deepEqual([w.version, w.requiredFeatures], [2, ['web-repeats-v1']]);
  const marked = Object.assign(copy(remote), {version: 2, requiredFeatures: ['thread-done-v1'], threadsDone: []});
  setThreadDone(marked, base.messages[0].taskId, base.messages[0].id, true, 7);
  w = merged(base, local, marked);
  assert.deepEqual([w.version, w.requiredFeatures], [2, ['thread-done-v1', 'web-repeats-v1']]);
});
test('properties: merge(base, x, x) is x; with one side unchanged the other side wins, whatever its key order', () => {
  const base = packing(), local = tick(copy(base), 'Passport', 1), remote = sortKeys(tick(copy(base), 'Chargers', 2));
  add(local, 'Socks', 'Packing');
  assert.deepEqual(merged(base, local, copy(local)), local);
  assert.deepEqual(merged(base, copy(base), remote), remote);
  assert.deepEqual(merged(base, local, sortKeys(base)), local);
  const w = merged(sortKeys(base), local, remote);
  assert.deepEqual(w.tasks.filter(t => t.state === 'done').map(t => t.title), ['Passport', 'Chargers'], 'sorted keys alone are not a change');
});
test('properties: swapping the two devices changes only the order of additions', () => {
  const base = packing(), local = tick(copy(base), 'Passport', 1), remote = tick(copy(base), 'Chargers', 2);
  add(local, 'Socks', 'Packing', 'Tickets'); add(remote, 'Hat', 'Packing', 'Tickets'); message(local, 'Adapter', 'G', null, 5); message(remote, 'Tickets', 'Printed', null, 6);
  const byId = w => sortKeys({...w, tasks: [...w.tasks].sort((a, b) => a.id < b.id ? -1 : 1), messages: [...w.messages].sort((a, b) => a.id < b.id ? -1 : 1), taskOperations: [...w.taskOperations].sort((a, b) => a.id < b.id ? -1 : 1)});
  const one = merged(base, local, remote), two = merged(base, remote, local);
  assert.deepEqual(byId(one), byId(two));
  assert.deepEqual(titles(one).slice(-3), ['Hat', 'Socks', 'Water plants']);
  assert.deepEqual(titles(two).slice(-3), ['Socks', 'Hat', 'Water plants']);
});
test('the inputs are left as they were', () => {
  const base = packing(), local = tick(copy(base), 'Passport', 1), remote = tick(copy(base), 'Chargers', 2);
  add(local, 'Socks', 'Packing'); const before = JSON.stringify([base, local, remote]);
  const w = mergeWorkspaces(base, local, remote, structural).workspace;
  w.tasks[0].title = 'Changed'; w.taskOperations.length = 0;
  assert.equal(JSON.stringify([base, local, remote]), before);
});
test('without a stand-in, the merge is checked with validate', {skip: !wasm && 'needs the link kernel from npm run build'}, () => {
  const base = packing(), result = mergeWorkspaces(base, tick(copy(base), 'Passport', 1), tick(copy(base), 'Chargers', 2));
  assert.ok(result.workspace, result.cannot);
  const local = copy(base), remote = copy(base);
  task(local, 'Passport').parent = task(base, 'Chargers').id; task(remote, 'Tickets').title = ' ';
  assert.match(mergeWorkspaces(base, local, remote).cannot, /not valid/);
});
// The Mac's timer runs on Passport. The phone ticked Passport, then the rest of Packing with Packing, then archived it.
test('the branch above the task this copy times keeps this copy\'s version: the other device\'s ticks and archive of it stay out, and are counted', {skip: !wasm && 'needs the link kernel from npm run build'}, () => {
  const base = packing(), mac = copy(base), phone = copy(base), list = task(phone, 'Packing'), rest = ['Chargers', 'Adapter', 'Tickets'].map(title => task(phone, title));
  mac.timer = {taskId: task(mac, 'Passport').id, startedAt: 1000, run: {id: crypto.randomUUID(), ownerDeviceId: 'invented-mac'}}; declareFeatures(mac);
  const op = (kind, scope, root, changes, at) => ({id: crypto.randomUUID(), taskId: root.id, at, author: 'local', model: null, kind, scope, changes});
  const done = t => { t.state = 'done'; return {taskId: t.id, title: t.title, before: 'open', after: 'done'}; };
  phone.taskOperations = [op('complete', 'task', task(phone, 'Passport'), [done(task(phone, 'Passport'))], 2000), op('complete', 'subtree', list, [done(list), ...rest.map(done)], 3000)];
  list.archivedAt = 4000; phone.archiveOperations = [{id: crypto.randomUUID(), taskId: list.id, at: 4000, author: 'local', model: null, kind: 'archive', before: null, after: 4000}];
  const kept = withAdditions(base, undefined, mac, phone);
  assert.deepEqual([task(kept, 'Packing').state, task(kept, 'Packing').archivedAt, task(kept, 'Chargers').state, kept.timer.taskId], ['open', undefined, 'open', task(mac, 'Passport').id]);
  assert.deepEqual(left([base], mac, phone, kept), {tasks: 0, messages: 0, entries: 0, taskOperations: 2, archiveOperations: 1, drafts: 0, editDrafts: 0, threadsDone: 0});
});
test('a combined copy the check refuses is cannot, with the check\'s reason', () => {
  const base = packing(), result = mergeWorkspaces(base, tick(copy(base), 'Passport', 1), tick(copy(base), 'Chargers', 2), () => { throw Error('Invalid task history.'); });
  assert.equal(result.cannot, 'The combined copy is not valid: Invalid task history.');
});

// Two open devices each add an agent's new tasks (app/agent-exchange.ts materialises the journal's record on every open
// device), so the copy both last synced holds none of them. An agent's later change is applied by one device only, and
// the journal keeps what it replaced and set (the actions list the exchange returns), as `act` records it here.
const created = (title, at, parent = null) => ({task_id: crypto.randomUUID(), parent, title, next_action: '', notes: '', estimate_minutes: 5, priority: 1, assign: 'owner', agent: 'claude', created_at: at});
const act = (w, title, kind, fields, at) => {
  const t = task(w, title);
  const values = kind === 'close' ? (tick(w, title, at), {before: {state: 'open'}, after: {state: 'done'}}) : applyAction(w, {kind, task: t.id, agent: 'claude', fields});
  assert.ok(values);
  declareFeatures(w);
  return {id: crypto.randomUUID(), kind, task: t.id, fields, ...values, agent: 'claude', by: 'agent', authority: 'own', at, applied_at: at + 1};
};
function bothAdded(titles) {
  const base = packing(), mac = copy(base), phone = copy(base), records = titles.map((title, i) => created(title, 100 + i));
  for (const w of [mac, phone]) for (const x of records) assert.ok(materialiseCreated(w, x));
  for (const w of [mac, phone]) declareFeatures(w);
  return {base, mac, phone};
}
test('an agent\'s task both devices added, then changed by the agent on one device only, merges to the agent\'s later values', () => {
  const {base, mac, phone} = bothAdded(['Agent row A', 'Agent row B', 'Agent row C', 'Agent row D']);
  const changes = [act(mac, 'Agent row A', 'schedule', {priority: 3}, 200), act(mac, 'Agent row B', 'assign', {to: 'agent'}, 201), act(mac, 'Agent row C', 'close', null, 202), act(phone, 'Agent row D', 'schedule', {priority: 2}, 203)];
  cannot(base, mac, phone, /tasks: changed on both/);
  for (const [l, r] of [[mac, phone], [phone, mac]]) {
    const result = mergeWorkspaces(freeze(base), freeze(l), freeze(r), structural, undefined, changes);
    assert.ok(result.workspace, result.cannot);
    const w = result.workspace;
    assert.deepEqual([task(w, 'Agent row A').priority, task(w, 'Agent row B').tags, task(w, 'Agent row C').state, task(w, 'Agent row D').priority], [3, ['agent:claude'], 'done', 2]);
    assert.equal(w.taskOperations.length, 1);
  }
});
test('an agent\'s two changes to one field, applied on different devices, merge to the later one', () => {
  const {base, mac, phone} = bothAdded(['Agent row A']);
  const changes = [act(mac, 'Agent row A', 'schedule', {priority: 2}, 200), act(phone, 'Agent row A', 'schedule', {priority: 3}, 300)];
  for (const [l, r] of [[mac, phone], [phone, mac]]) assert.equal(task(mergeWorkspaces(base, l, r, structural, undefined, changes).workspace, 'Agent row A').priority, 3);
});
test('the owner\'s own edit to a field an agent changed on the other device is still shown; one after the agent\'s on the same device merges', () => {
  const {base, mac, phone} = bothAdded(['Agent row A']);
  const changes = [act(mac, 'Agent row A', 'schedule', {priority: 2}, 200)];
  task(phone, 'Agent row A').priority = 3;
  assert.match(mergeWorkspaces(base, mac, phone, structural, undefined, changes).cannot, /tasks: changed on both/);
  task(phone, 'Agent row A').priority = 1; task(mac, 'Agent row A').priority = 3;
  assert.equal(task(merged2(base, mac, phone, changes), 'Agent row A').priority, 3);
});
function diverged() {
  const base = packing(), mac = tick(copy(base), 'Adapter', 300), phone = copy(base), parent = created('Agent project', 100);
  for (const x of [parent, ...[1, 2, 3, 4, 5].map(i => created(`Agent step ${i}`, 100 + i, parent.task_id)), ...[1, 2, 3, 4].map(i => created(`Agent extra ${i}`, 110 + i))]) {
    assert.ok(materialiseCreated(phone, x));
    phone.messages.push({id: crypto.randomUUID(), taskId: x.task_id, author: 'agent:claude', model: 'invented-model', createdAt: x.created_at + 1, text: `Invented post on ${x.title}`, replyTo: null});
  }
  declareFeatures(mac); declareFeatures(phone);
  message(phone, 'Passport', 'Invented owner message', null, 400); message(phone, 'Agent step 2', 'Invented owner reply', null, 401); message(phone, 'Adapter', 'Invented note on a done task', null, 402);
  return {base, mac, phone};
}
const holdsPhoneWork = w => { assert.equal(w.tasks.filter(t => t.originSource === 'agent:claude').length, 10); assert.equal(w.messages.length, 1 + 10 + 3); };
test('either choice in the comparison keeps the tasks and messages only the other device has, where the copies cannot merge on their own', () => {
  const {base, mac, phone} = diverged();
  cannot(base, mac, phone, /branch the other device completed/);
  for (const prefer of ['l', 'r']) {
    const result = mergeWorkspaces(freeze(base), freeze(mac), freeze(phone), structural, prefer);
    assert.ok(result.workspace, result.cannot);
    holdsPhoneWork(result.workspace);
    assert.equal(task(result.workspace, 'Adapter').state, 'done');
  }
});
test('after Keep this device on the Mac, the phone\'s own sync onto the Mac\'s copy keeps everything, with what it wrote since', () => {
  const {base, mac, phone} = diverged();
  for (const prefer of ['l', 'r']) {
    const kept = mergeWorkspaces(base, mac, phone, structural, prefer).workspace, later = copy(phone);
    message(later, 'Agent extra 4', 'Invented message after the choice', null, 500);
    const w = merged(phone, later, kept);
    assert.equal(w.messages.length, 1 + 10 + 3 + 1);
    assert.equal(w.tasks.filter(t => t.originSource === 'agent:claude').length, 10);
  }
});

const settle = (b, l, r, changes = []) => { const settled = [], result = mergeWorkspaces(freeze(b), freeze(l), freeze(r), structural, undefined, changes, settled); assert.ok(result.workspace, result.cannot); return {w: result.workspace, settled}; };
const alike = (b, l, r, changes) => { const one = settle(b, l, r, changes), two = settle(b, r, l, changes); assert.deepEqual(sortKeys(one.w), sortKeys(two.w), 'both devices settle on one copy'); return one; };
test('settled: lists reordered on different devices both keep their order; one list reordered on both takes one order', () => {
  const base = packing(), shop = newTask('Shopping');
  base.tasks.push(shop, newTask('Milk', shop.id), newTask('Bread', shop.id));
  const swap = (w, a, b) => { const i = w.tasks.findIndex(t => t.title === a), j = w.tasks.findIndex(t => t.title === b); [w.tasks[i], w.tasks[j]] = [w.tasks[j], w.tasks[i]]; return w; };
  const local = swap(copy(base), 'Passport', 'Chargers'), remote = swap(copy(base), 'Milk', 'Bread');
  assert.deepEqual(titles(alike(base, local, remote).w), ['Packing', 'Chargers', 'Passport', 'Adapter', 'Tickets', 'Water plants', 'Shopping', 'Bread', 'Milk']);
  const same = titles(alike(base, local, swap(swap(copy(base), 'Adapter', 'Tickets'), 'Milk', 'Bread')).w);
  assert.deepEqual(same.slice(6), ['Shopping', 'Bread', 'Milk'], 'the list only one device reordered');
  assert.ok(['Chargers,Passport,Adapter,Tickets', 'Passport,Chargers,Tickets,Adapter'].includes(same.slice(1, 5).join()), 'the list both reordered');
});
// A task's place among its siblings, which is all the order shows.
const kids = (w, title) => { const id = title && task(w, title).id; return w.tasks.filter(t => t.parent === (id ?? null)).map(t => t.title); };
test('settled: a task kept that one device deleted is no reorder of that device\'s, so the other\'s reorder stands', () => {
  // The ids make each device's order the standing one once.
  for (const lead of ['0', 'f']) {
    const base = workspace('empty'), list = newTask('Packing'), id = c => c + crypto.randomUUID().slice(1);
    base.tasks.push(list, {...newTask('Water plants'), id: id(lead)}, newTask('Passport', list.id), {...newTask('Chargers', list.id), id: id('8')}, newTask('Adapter', list.id));
    const local = remove(base, 'Passport'), remote = copy(base);
    local.tasks.push(local.tasks.splice(local.tasks.indexOf(task(local, 'Water plants')), 1)[0]);
    task(remote, 'Passport').priority = 3;
    const [c, a] = [remote.tasks.indexOf(task(remote, 'Chargers')), remote.tasks.indexOf(task(remote, 'Adapter'))];
    [remote.tasks[c], remote.tasks[a]] = [remote.tasks[a], remote.tasks[c]];
    const w = alike(base, local, remote).w;
    assert.deepEqual(kids(w, 'Packing'), ['Passport', 'Adapter', 'Chargers']);
    assert.deepEqual(kids(w), ['Packing', 'Water plants']);
  }
});
test('settled: a task moved under another on one device joins the other device\'s reorder of its new siblings', () => {
  const base = packing(), shop = newTask('Shopping');
  base.tasks.push(shop, newTask('Milk', shop.id), newTask('Bread', shop.id));
  const local = copy(base), remote = copy(base), milk = task(local, 'Milk');
  local.tasks.splice(local.tasks.indexOf(milk), 1);
  local.tasks.splice(local.tasks.indexOf(task(local, 'Tickets')) + 1, 0, {...milk, parent: task(local, 'Packing').id});
  const [p, c] = [remote.tasks.indexOf(task(remote, 'Passport')), remote.tasks.indexOf(task(remote, 'Chargers'))];
  [remote.tasks[p], remote.tasks[c]] = [remote.tasks[c], remote.tasks[p]];
  const w = alike(base, local, remote).w;
  assert.deepEqual(kids(w, 'Packing'), ['Chargers', 'Passport', 'Adapter', 'Tickets', 'Milk']);
  assert.deepEqual(kids(w, 'Shopping'), ['Bread']);
  assert.deepEqual(kids(w), ['Packing', 'Water plants', 'Shopping']);
});
test('settled: the later change stands where both times are known', () => {
  const base = packing(), local = copy(base), remote = copy(base), id = task(base, 'Adapter').id;
  task(local, 'Adapter').priority = 3; task(remote, 'Adapter').priority = 4;
  const changes = [{task: id, before: {priority: 2}, after: {priority: 4}, at: 100, applied_at: 101}, {task: id, before: {priority: 2}, after: {priority: 3}, at: 200, applied_at: 201}];
  const {w, settled} = alike(base, local, remote, changes);
  assert.equal(task(w, 'Adapter').priority, 3);
  assert.deepEqual(settled, [{list: 'tasks', id, field: 'priority', kept: 3, other: 4, from: 'this'}]);
});
test('settled: with no times, a value beats none, either way round, and then the one whose JSON sorts last', () => {
  const base = packing(); task(base, 'Adapter').due = 1000;
  const set = copy(base), cleared = copy(base); task(set, 'Adapter').due = 3000; task(cleared, 'Adapter').due = null;
  for (const [l, r] of [[set, cleared], [cleared, set]]) {
    const {w, settled} = alike(base, l, r);
    assert.equal(task(w, 'Adapter').due, 3000, 'the deadline set stands over the one cleared');
    assert.deepEqual(settled.map(x => [x.field, x.kept, x.other]), [['due', 3000, null]]);
  }
  const a = copy(base), b = copy(base); task(a, 'Adapter').estimate = 11; task(b, 'Adapter').estimate = 13;
  assert.equal(task(alike(base, a, b).w, 'Adapter').estimate, 13);
  const cut = copy(base), typed = copy(base); task(cut, 'Adapter').action = ''; task(typed, 'Adapter').action = 'Buy two';
  assert.equal(task(alike(base, cut, typed).w, 'Adapter').action, 'Buy two', 'text cleared on one device and typed on the other keeps the text');
});
test('settled: a side that only saved a field again empty, or left it as the base, did not change it', () => {
  const base = packing(), again = copy(base), other = copy(base);
  task(again, 'Adapter').tags = []; task(again, 'Adapter').due = null; task(other, 'Adapter').tags = ['Invented tag']; task(other, 'Adapter').due = 5000;
  declareFeatures(again); declareFeatures(other);
  const {w, settled} = alike(base, again, other);
  assert.deepEqual([task(w, 'Adapter').tags, task(w, 'Adapter').due, settled], [['Invented tag'], 5000, []]);
  assert.deepEqual(task(merged(base, again, other), 'Adapter').tags, ['Invented tag'], 'nor without settling');
});
test('settled: an edit beats a delete, and what a kept record names comes back with it', () => {
  const base = packing(), gone = remove(base, 'Passport'), edited = copy(base), child = copy(base);
  task(edited, 'Passport').context = 'Renewed in May';
  const one = alike(base, gone, edited);
  assert.equal(task(one.w, 'Passport').context, 'Renewed in May');
  assert.deepEqual(one.settled.map(x => [x.list, x.id, x.field, x.other]), [['tasks', task(base, 'Passport').id, undefined, null]]);
  const packed = remove(base, 'Packing'); add(child, 'Photocopy', 'Passport');
  const {w} = alike(base, packed, child);
  assert.deepEqual(['Packing', 'Passport', 'Photocopy'].map(t => !!task(w, t)), [true, true, true], 'the new child brings back its parent and the parent above');
  assert.equal(task(w, 'Chargers'), undefined, 'what nothing kept names stays deleted');
});
test('settled: a message, a time entry or a draft added to a task the other device deleted brings it back', () => {
  const base = packing();
  const added = [
    w => message(w, 'Passport', 'Invented reply'),
    w => w.entries.push({id: crypto.randomUUID(), taskId: task(w, 'Passport').id, start: 1000, end: 61000}),
    w => setMessageDraft(w, task(w, 'Passport').id, 'Invented draft', null),
  ];
  for (const add of added) for (const gone of [remove(base, 'Passport'), remove(base, 'Packing')]) {
    const other = copy(base);add(other);
    const {w, settled} = alike(base, gone, other);
    assert.ok(task(w, 'Packing') && task(w, 'Passport'), 'the task and the parent above come back');
    assert.equal(!!task(w, 'Chargers'), !!task(gone, 'Chargers'), 'what nothing kept names stays as the deleting device left it');
    assert.ok(settled.some(s => s.list === 'tasks' && s.id === task(base, 'Passport').id));
  }
});
test('settled: one task completed on both keeps the later completion; of two moves that would make a loop, one stands', () => {
  const base = packing(), early = tick(copy(base), 'Adapter', 10), late = tick(copy(base), 'Adapter', 20);
  const {w} = alike(base, early, late);
  assert.deepEqual(w.taskOperations.map(op => op.at), [20]);
  const a = copy(base), b = copy(base);
  task(a, 'Passport').parent = task(base, 'Chargers').id; task(b, 'Chargers').parent = task(base, 'Passport').id;
  task(a, 'Adapter').title = 'Travel adapter';
  const loop = alike(base, a, b), ids = ['Passport', 'Chargers'].map(t => task(base, t).id).sort();
  assert.equal(loop.w.tasks.find(t => t.id === ids[0]).parent, base.tasks.find(t => t.id === ids[0]).parent, 'the first by id goes back');
  assert.equal(loop.w.tasks.find(t => t.id === ids[1]).parent, ids[0], 'the other move stands');
  assert.ok(task(loop.w, 'Travel adapter'), 'and so does every other change');
  assert.deepEqual(loop.settled.map(x => [x.id, x.field]), [[ids[0], 'parent']]);
});
test('settled: an order both changed, a list field both changed, a running timer neither changed and the name', () => {
  const base = packing(), a = copy(base), b = copy(base);
  a.tasks.reverse(); b.tasks.push(b.tasks.shift());
  a.parentReviewQueue = [task(base, 'Passport').id]; b.parentReviewQueue = [task(base, 'Chargers').id];
  a.name = 'Invented A'; b.name = 'Invented B';
  const {w, settled} = alike(base, a, b);
  assert.deepEqual(new Set(w.parentReviewQueue), new Set([task(base, 'Passport').id, task(base, 'Chargers').id]));
  assert.equal(w.name, 'Invented B');
  assert.deepEqual(settled.map(x => [x.list, x.id]), [['workspace', 'name']]);
  const timed = copy(base); timed.timer = {taskId: task(base, 'Adapter').id, startedAt: 50};
  const l = copy(timed), r = copy(timed); task(l, 'Adapter').estimate = 11; task(r, 'Adapter').action = 'Invented action';
  assert.deepEqual(settle(timed, l, r).w.timer, timed.timer);
  cannot(timed, l, r, /timer/);
});

test('settled: a message one device deleted stays deleted when the other device edited it later', () => {
  const base = packing(), m = base.messages[0];
  const local = copy(base), remote = copy(base);
  local.messages[0] = {...m, withdrawnAt: 2000, revisions: [{id: crypto.randomUUID(), author: 'local', model: null, createdAt: m.createdAt, text: m.text}]};
  remote.messages[0] = {...m, revisions: [{id: crypto.randomUUID(), author: 'local', model: null, createdAt: 9000, text: 'Invented edit made later'}], text: 'Invented edit made later'};
  for (const [l, r] of [[local, remote], [remote, local]]) {
    const {w, settled} = settle(base, l, r);
    assert.notEqual(w.messages[0].withdrawnAt, undefined, 'still deleted');
    assert.equal(settled.filter(x => x.list === 'messages').length, 1);
  }
  const restored = copy(local); delete restored.messages[0].withdrawnAt;
  const again = settle(local, restored, copy(local)).w;
  assert.equal(again.messages[0].withdrawnAt, undefined, 'a restore the other device did not contradict still stands');
});
const grant = (id, kinds, extra = {}) => ({id, persona: 'claude', kinds, root: null, of: 'own', until: null, at: 1000, ...extra});
const authorised = (b, l, r) => { const w = packing(); w.version = 2; w.requiredFeatures = ['agent-authority-v1']; const mk = a => { const x = copy(w); if (a) x.agentAuthority = a; return x; }; return settle(mk(b), mk(l), mk(r)).w.agentAuthority; };
test('settled: agent permissions merge grant by grant and kind by kind, so a downgrade is not reverted by a copy that did not know of it', () => {
  const a = grant('11111111-1111-4111-8111-111111111111', ['assign', 'close', 'edit']), b = grant('22222222-2222-4222-8222-222222222222', ['assign']);
  const base = {grants: [a, b]};
  // One device removes a kind and another adds a grant: both stand.
  const downgraded = {grants: [{...a, kinds: ['assign', 'edit']}, b]}, added = {grants: [a, b, grant('33333333-3333-4333-8333-333333333333', ['assign'])]};
  for (const [l, r] of [[downgraded, added], [added, downgraded]]) {
    const merged = authorised(base, l, r);
    assert.deepEqual(merged.grants.map(g => [g.id.slice(0, 2), g.kinds]), [['11', ['assign', 'edit']], ['22', ['assign']], ['33', ['assign']]]);
  }
  // A revoked grant stays revoked though the other device changed it; a kind one device added is added beside a removal of another.
  const revoked = {grants: [b]}, widened = {grants: [{...a, kinds: ['assign', 'close', 'edit', 'move']}, b]};
  assert.deepEqual(authorised(base, revoked, widened).grants.map(g => g.id.slice(0, 2)), ['22']);
  const both = authorised(base, downgraded, widened).grants.find(g => g.id === a.id);
  assert.deepEqual(both.kinds, ['assign', 'edit', 'move'], 'create removed on one device, complete added on the other');
  // The narrower of two changes to one field stands: the nearer expiry and the narrower reach.
  const sooner = {grants: [{...a, until: 5000, of: 'held'}, b]}, later = {grants: [{...a, until: 9000, of: 'any'}, b]};
  const narrowed = authorised(base, sooner, later).grants.find(g => g.id === a.id);
  assert.deepEqual([narrowed.until, narrowed.of], [5000, 'held']);
  assert.deepEqual(authorised(undefined, base, undefined), base);
});
test('settled: of two drafts on one task the one grown from the other is the draft, and a stale send keeps both whole copies', () => {
  const base = packing(), id = task(base, 'Passport').id;
  const draft = text => ({id: crypto.randomUUID(), taskId: id, text, replyTo: null});
  const local = copy(base), remote = copy(base);
  local.drafts = [draft('Invented first thought')]; remote.drafts = [draft('Invented first thought, then more')];
  for (const [l, r] of [[local, remote], [remote, local]]) assert.equal(settle(base, l, r).w.drafts[0].text, 'Invented first thought, then more');
  const other = copy(base); other.drafts = [draft('Something unrelated typed elsewhere')];
  const {w, settled} = settle(base, local, other);
  assert.equal(w.drafts.length, 1);
  assert.deepEqual(settled.filter(x => x.list === 'drafts').map(x => x.id), [id]);
  const current = prepareSync({workspace: local, dirty: true, syncVersion: 1, syncBound: true, generation: 2, base: {version: 1, workspace: copy(base)}});
  const out = mergeStale(current, {version: 2, workspace: other}, new Set([current.outgoing.operationId]), [], [], 1000);
  assert.equal(out.recoveries[0].device.drafts[0].text, 'Invented first thought', 'this device\'s draft is in the saved copy');
  assert.equal(out.recoveries[0].remote.workspace.drafts[0].text, 'Something unrelated typed elsewhere');
});
test('a workspace setting both devices changed differently: the owner\'s choice settles it by the chosen side; unchosen, it still asks', () => {
  const base = workspace('demo'), local = structuredClone(base), remote = structuredClone(base);
  local.parentReviewQueue = [base.tasks[0].id]; remote.parentReviewQueue = [base.tasks[1].id];
  cannot(base, local, remote, /parentReviewQueue changed/);
  assert.deepEqual(mergeWorkspaces(base, local, remote, structural, 'l').workspace.parentReviewQueue, [base.tasks[0].id]);
  assert.deepEqual(mergeWorkspaces(base, local, remote, structural, 'r').workspace.parentReviewQueue, [base.tasks[1].id]);
  const format = structuredClone(remote); format.id = 'invented-other';
  assert.match(mergeWorkspaces(base, local, format, structural, 'l').cannot, /id changed/, 'never the workspace identity');
});

test('settled: a draft typed on after another device sent it goes on beside the message', () => {
  const base = packing(), id = task(base, 'Passport').id;
  setMessageDraft(base, id, 'Where is', null);
  const sent = copy(base), typing = copy(base);
  setMessageDraft(sent, id, 'Where is it?', null); submitMessageDraft(sent, id, 100);
  setMessageDraft(typing, id, 'Where is the old one?', null); task(typing, 'Adapter').title = 'Travel adapter';
  const {w} = alike(base, sent, typing);
  assert.deepEqual([w.messages.map(m => m.text), w.drafts.map(d => d.text)], [['In the drawer?', 'Where is it?'], ['Where is the old one?']]);
  assert.notEqual(w.drafts[0].id, w.messages[1].id);
  assert.ok(task(w, 'Travel adapter'));
  const less = copy(base); setMessageDraft(less, id, 'Where is it', null);
  assert.deepEqual(alike(base, sent, less).w.drafts, [], 'one the message already says goes');
});
test('settled: an edit begun on a message deleted or edited on the other device does not stop the merge', () => {
  const base = packing(), id = base.messages[0].id, on = base.messages[0].taskId;
  const editing = copy(base); beginMessageEdit(editing, on, id); updateMessageEdit(editing, on, id, 'Renew it in May'); task(editing, 'Adapter').title = 'Travel adapter';
  const deleted = copy(base); deleteMessage(deleted, on, id, 100);
  const one = alike(base, editing, deleted);
  assert.deepEqual([one.w.messages[0].text, one.w.editDrafts ?? [], !!task(one.w, 'Travel adapter')], ['Deleted message', [], true]);
  assert.ok(one.settled.some(x => x.list === 'editDrafts'), 'the words typed are in the saved copy');
  const twice = copy(base), once = copy(base);
  for (const [w, text, at] of [[twice, 'First', 2000], [once, 'Second', 3000]]) { beginMessageEdit(w, on, id); updateMessageEdit(w, on, id, text); submitMessageEdit(w, on, id, at); }
  beginMessageEdit(twice, on, id); updateMessageEdit(twice, on, id, 'First again');
  const {w} = alike(base, twice, once);
  assert.deepEqual([w.messages[0].revisions.map(r => r.text), w.editDrafts[0].text, w.editDrafts[0].expectedText], [['Second'], 'First again', 'In the drawer?'], 'it asks to be compared before it is saved');
});
test('settled: a timer on a task the other device deleted brings the task back, and deletes nothing else it should not', () => {
  const base = packing(), timing = copy(base), gone = remove(remove(base, 'Passport'), 'Chargers');
  timing.timer = {taskId: task(base, 'Passport').id, startedAt: 50, run: {id: 'invented-run', ownerDeviceId: 'invented-phone'}}; declareFeatures(timing);
  const {w} = alike(base, timing, gone);
  assert.deepEqual([!!task(w, 'Passport'), !!task(w, 'Chargers'), w.timer.taskId], [true, false, task(base, 'Passport').id]);
});
test('settled: a task deleted with tracked time stays deleted when the other device uses its timer', () => {
  const base = packing(), run = {id: 'invented-run', ownerDeviceId: 'invented-phone'}, start = {id: 'invented-next', ownerDeviceId: 'invented-phone'};
  const timed = title => { const w = copy(base), taskId = task(w, title).id; w.entries.push({id: 'timer:invented-run', taskId, start: 10, end: 20, timerRun: run}); w.timerTerminals = [{...run, taskId, start: 10, end: 20, entryId: 'timer:invented-run', kind: 'stopped'}]; declareFeatures(w); return w; };
  for (const [title, where] of [['Passport', 'Packing'], ['Packing', null]]) {
    const held = timed(title), gone = deleteTasks(held, task(held, title).id), timing = copy(held);
    const other = title === 'Packing' ? add(timing, 'Elsewhere') : task(timing, 'Adapter');
    timing.timer = {taskId: other.id ?? task(timing, 'Elsewhere').id, startedAt: 50, run: start};
    const {w} = alike(held, gone, timing);
    assert.equal(task(w, title), undefined, `${title} stays deleted`);
    assert.deepEqual(w.entries.map(e => e.taskId), where ? [task(held, where).id] : [], 'its time stays where deleting put it');
  }
});
test('settled: a repeating task completed on one device and only renamed on the other takes both', () => {
  const base = repeating(), done = complete(copy(base), 100), renamed = copy(base);
  task(renamed, 'Water plants').title = 'Water the plants';
  const {w} = alike(base, done, renamed);
  assert.deepEqual(w.tasks.filter(t => t.repeat).map(t => [t.title, t.state]), [['Water the plants', 'done'], ['Water plants', 'open']]);
  assert.equal(w.taskOperations.length, 1);
});
test('settled: an agent permission for a branch the other device deleted goes with the branch', () => {
  const base = packing(), allowed = copy(base), gone = remove(base, 'Passport');
  allowed.agentAuthority = {grants: ['Passport', 'Chargers'].map((t, i) => ({id: `00000000-0000-4000-8000-00000000000${i}`, persona: 'claude', kinds: ['edit'], root: task(base, t).id, of: 'any', until: null, at: 10}))}; declareFeatures(allowed);
  const {w} = alike(base, allowed, gone);
  assert.deepEqual([task(w, 'Passport'), w.agentAuthority.grants.map(g => g.root)], [undefined, [task(base, 'Chargers').id]]);
});
