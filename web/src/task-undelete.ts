import type { AuthorityGrant } from './agent-authority';
import { trueNow } from './clock';
import { messageDeleted, replyQuote } from './conversation';
import { legacyPriority } from './decimal-priority';
import { withoutEditTimes } from './edit-times';
import { branchIds, focusRoots, type Focus } from './focus';
import { answersAfter, repeatClash } from './merge';
import { checkKey, type MessageCheck } from './message-checks';
import { declareFeatures, validate, workspaceFeatures, type Entry, type MessageDraft, type Task, type TaskOperation, type Workspace } from './model';
import { prerequisiteProblem } from './prerequisites';
import { seededId } from './repeats';
import { equalRecord as same, type Local } from './storage';
import { deleteTasks } from './task-delete';
import { keepLine, keptNote } from './task-edits';
import { timerEntryId, type TimerTerminal } from './timer-run-schema';

type Row = Record<string, unknown>;
const KEYS: Record<string, (r: Row) => unknown> = { editDrafts: r => r.messageId, threadsDone: r => r.rootId, folds: r => r.taskId, parentReviews: r => r.taskId, readMarks: r => `${r.who}\n${r.taskId}`, messageChecks: r => checkKey(r as MessageCheck), statusAsks: r => `${r.message}\n${r.agent}` };
const keyIn = (list: string) => (r: Row): string => String(KEYS[list]?.(r) ?? r.id ?? JSON.stringify(r));
const rowsOf = (w: Workspace, list: string): Row[] => ((w as unknown as Row)[list] ?? []) as Row[];
const listsOf = (w: Workspace): string[] => Object.entries(w).filter(([, v]) => Array.isArray(v) && typeof v[0] === 'object').map(([k]) => k);
const TIME = ['entries', 'timerTerminals', 'timerHandoffs', 'timerCorrections'] as const;
const isTime = (list: string): boolean => (TIME as readonly string[]).includes(list);

// Rows that stood together, and the nearest rows left on either side of them.
export type Run = { rows: Row[]; before: string[]; after: string[] };
const NEAR = 5;
// roots: the tasks deleted. above: for each, the tasks above it, nearest first. siblings: the order under each parent that lost a
// task. lists: what went; for time, all that was on those tasks, as deleting moves it to the task above. changed: each field
// changed in a record that stays, before and after. looped: needs that already went round in a circle. turn: when, for deletedToo.
// beside: time then over the same minutes as theirs.
// back: tasks seen here again since, so if missing now they were deleted again.
export type Deleted = {
  roots: string[]; at: number; turn: number; back: string[]; above: Record<string, string[]>; siblings: { parent: string | null; ids: string[] }[]; policy?: Workspace['priorityPolicy'];
  lists: Record<string, Run[]>; changed: Record<string, { key: string; fields: Record<string, [unknown, unknown]> }[]>; added: Task[]; looped: string[];
  timer: Workspace['timer']; focus?: [Focus | undefined, Focus | undefined]; queue?: string[]; grants: Run[]; beside: Entry[];
};

// What another device deleted too, before this device's own delete had reached it, by list and key: Undo here leaves that deleted.
let turn = 0;
export const nextTurn = (): number => ++turn;
const goneToo = new Map<string, number>();
export const deletedToo = (list: string, key: string, since: number): boolean => (goneToo.get(`${list}\n${key}`) ?? 0) > since;
// One tab syncs for them all, so it tells the others.
const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('taskandeye-deleted-too') : null;
const mark = (ids: readonly string[]): void => { turn++; for (const id of ids) goneToo.set(id, turn); };
// Deleted by hand here: another tab's Undo of the task it was on leaves it deleted.
export function tellDeleted(list: string, keys: readonly string[]): void { const ids = keys.map(k => `${list}\n${k}`); if (ids.length) { mark(ids); tabs?.postMessage(ids); } }
tabs?.addEventListener('message', e => { if (Array.isArray(e.data)) mark(e.data.filter((x): x is string => typeof x === 'string')); });
// Node's channel (the unit tests) would otherwise keep the process alive.
(tabs as { unref?: () => void } | null)?.unref?.();
// base: the copy both devices last held; mine and theirs: the two that are merging (conflicts.ts).
export function noteDeletedToo(base: Workspace, mine: Workspace, theirs: Workspace): void {
  const ids: string[] = [], grants = (w: Workspace) => (w.agentAuthority?.grants ?? []) as unknown as Row[];
  for (const list of [...listsOf(base), 'grants']) {
    const key = keyIn(list), of = (w: Workspace) => list === 'grants' ? grants(w) : rowsOf(w, list), here = new Set([...of(mine), ...of(theirs)].map(key));
    for (const r of of(base)) if (!here.has(key(r))) ids.push(`${list}\n${key(r)}`);
  }
  // A deleted message stays, emptied.
  const deleted = (w: Workspace) => new Set((w.messages ?? []).filter(messageDeleted).map(m => m.id)), ours = deleted(mine), other = deleted(theirs), was = deleted(base);
  for (const id of ours) if (other.has(id) && !was.has(id)) ids.push(`messages\n${id}`);
  if (ids.length) { mark(ids); tabs?.postMessage(ids); }
}

function split(rows: readonly Row[], key: (r: Row) => string, taken: (r: Row) => boolean): { runs: Run[]; kept: Row[] } {
  const runs: Run[] = [], kept: Row[] = [], short: Run[] = [];
  let run: Run | null = null;
  for (const r of rows) {
    if (taken(r)) { if (!run) { run = { rows: [], before: kept.slice(-NEAR).map(key), after: [] }; runs.push(run); short.push(run); } run.rows.push(r); continue; }
    run = null; kept.push(r);
    for (const x of [...short]) { x.after.push(key(r)); if (x.after.length === NEAR) short.splice(short.indexOf(x), 1); }
  }
  return { runs, kept };
}
export const runsOf = <T extends object>(rows: readonly T[], key: (r: T) => string, taken: (r: T) => boolean): Run[] => split(rows as readonly unknown[] as Row[], key as unknown as (r: Row) => string, taken as unknown as (r: Row) => boolean).runs;
export function deleteWithUndo(input: Workspace, roots: string | readonly string[], at = trueNow()): { workspace: Workspace; deleted: Deleted } {
  const workspace = deleteTasks(input, roots), ids = (typeof roots === 'string' ? [roots] : [...roots]).filter(id => input.tasks.some(t => t.id === id));
  const left = new Set(workspace.tasks.map(t => t.id)), byId = new Map(input.tasks.map(t => [t.id, t])), gone = (id: unknown) => byId.has(id as string) && !left.has(id as string);
  const d: Deleted = { roots: ids, at, turn: ++turn, back: [], above: {}, siblings: [], ...input.priorityPolicy ? { policy: input.priorityPolicy } : {}, lists: {}, changed: {}, added: [], looped: [], timer: gone(input.timer?.taskId) ? input.timer : null, grants: [], beside: [] };
  for (const id of ids) { const up: string[] = []; for (let p = byId.get(id)!.parent; p !== null; p = byId.get(p)!.parent) up.push(p); d.above[id] = up; }
  const group = new Map<string | null, string[]>();
  for (const t of input.tasks) { const g = group.get(t.parent); if (g) g.push(t.id); else group.set(t.parent, [t.id]); }
  d.siblings = [...group].filter(([, g]) => g.length > 1 && g.some(gone)).map(([parent, siblings]) => ({ parent, ids: siblings }));
  const runs = new Set([...(input.timerTerminals ?? []), ...input.entries.flatMap(e => e.timerRun ? [{ ...e.timerRun, taskId: e.taskId }] : [])].filter(r => gone(r.taskId)).map(r => r.id));
  for (const list of listsOf(input)) {
    const key = keyIn(list), after = new Map(rowsOf(workspace, list).map(r => [key(r), r])), rows = rowsOf(input, list);
    const taken = (r: Row) => list === 'timerCorrections' ? runs.has(r.runId as string) : isTime(list) ? gone(r.taskId) : !after.has(key(r));
    const { runs: went, kept } = split(rows, key, taken);
    if (went.length) d.lists[list] = went;
    for (const r of kept) {
      const k = key(r), now = after.get(k);
      if (!now || same(r, now)) continue;
      const fields: Record<string, [unknown, unknown]> = {};
      for (const f of new Set([...Object.keys(r), ...Object.keys(now)])) if (!same(r[f], now[f])) fields[f] = [r[f], now[f]];
      (d.changed[list] ??= []).push({ key: k, fields });
    }
  }
  d.beside = besideTime(input.entries, (d.lists.entries ?? []).flatMap(r => r.rows) as unknown as Entry[]);
  d.added = workspace.tasks.filter(t => !byId.has(t.id));
  for (const t of input.tasks) for (const need of t.dependencies) if (gone(t.id) !== gone(need) && prerequisiteProblem(input, t.id, need)) d.looped.push(`${t.id} ${need}`);
  if (!same(input.focus, workspace.focus)) d.focus = [input.focus, workspace.focus];
  if (!same(input.parentReviewQueue, workspace.parentReviewQueue)) d.queue = input.parentReviewQueue!;
  d.grants = split((input.agentAuthority?.grants ?? []) as unknown as Row[], keyIn('grants'), g => gone(g.root)).runs;
  return { workspace, deleted: structuredClone(d) };
}
const tasksOf = (d: Deleted): Task[] => (d.lists.tasks ?? []).flatMap(r => r.rows) as unknown as Task[];

function putBack(now: Row[], runs: readonly Run[], key: (r: Row) => string, may: (r: Row) => boolean): Row[] {
  const here = new Set(now.map(key)), after = new Map<string, Row[]>(), before = new Map<string, Row[]>(), last: Row[] = [];
  const add = (m: Map<string, Row[]>, k: string, r: Row) => { const g = m.get(k); if (g) g.push(r); else m.set(k, [r]); };
  for (const run of runs) {
    const keys = run.rows.map(key), next = run.after.find(k => here.has(k));
    let prior = [...run.before].reverse().find(k => here.has(k));
    run.rows.forEach((r, i) => {
      if (here.has(keys[i]!)) { prior = keys[i]; return; }
      if (!may(r)) return;
      const following = prior === undefined ? keys.slice(i + 1).find(k => here.has(k)) ?? next : undefined;
      if (prior !== undefined) add(after, prior, structuredClone(r)); else if (following !== undefined) add(before, following, structuredClone(r)); else last.push(structuredClone(r));
    });
  }
  return [...now.flatMap(r => [...before.get(key(r)) ?? [], r, ...after.get(key(r)) ?? []]), ...last];
}
export const putBeside = <T extends object>(rows: readonly T[], run: Run, key: (r: T) => string, may: (r: T) => boolean): T[] => putBack(rows as readonly unknown[] as Row[], [run], key as unknown as (r: Row) => string, may as unknown as (r: Row) => boolean) as unknown[] as T[];
const put = (r: Row, f: string, v: unknown): void => { if (v === undefined) delete r[f]; else r[f] = structuredClone(v); };
type Undeleted = { workspace: Workspace; count: number; notes: string[]; tasks: Task[] };
export function undelete(input: Workspace, d: Deleted): Undeleted {
  const w = structuredClone(input), notes: string[] = [], had = new Set(input.tasks.map(t => t.id)), back = new Set(d.back), byId = new Map(tasksOf(d).map(t => [t.id, t]));
  const goneSince = (list: string, k: string) => deletedToo(list, k, d.turn);
  const quoted = (t: Task) => `“${t.title}”`;
  // Which tasks come back, and under what: the task it was under, else the nearest one above that is here or comes back.
  const coming = new Set<string>(), left: Task[] = [];
  for (const t of byId.values()) {
    if (had.has(t.id)) continue;
    if (back.has(t.id) || goneSince('tasks', t.id)) left.push(t);
    else if (t.repeat && repeatClash(w, t)) notes.push(`${quoted(t)} is not back: that repeat already has its task here.`);
    else coming.add(t.id);
  }
  const is = (id: string) => had.has(id) || coming.has(id);
  const home = (id: string): string | null => {
    for (let at: string | null = id, root = id; at !== null;) {
      if (is(at)) return at;
      root = at; at = byId.get(at)?.parent ?? null;
      if (d.above[root]) return d.above[root]!.find(is) ?? null;
    }
    return null;
  };
  const place = new Map<string, string | null>([...coming].map(id => [id, byId.get(id)!.parent === null ? null : home(byId.get(id)!.parent!) ?? (d.above[id]?.find(is) ?? null)]));
  const key = keyIn('tasks');
  w.tasks = putBack(w.tasks as unknown as Row[], d.lists.tasks ?? [], key, r => coming.has(r.id as string)) as unknown as Task[];
  const now = new Map(w.tasks.map(t => [t.id, t]));
  for (const id of coming) {
    const t = now.get(id)!, was = t.parent;
    t.parent = place.get(id)!;
    if (was !== t.parent) notes.push(`${quoted(t)} is ${t.parent === null ? 'at the top level' : `in ${quoted(now.get(t.parent)!)}`}: the task above it is gone.`);
    if (w.priorityPolicy === 'decimal-v1' && d.policy !== 'decimal-v1' && typeof t.priority === 'number') t.priority = legacyPriority(t.priority, d.policy === 'native-numeric-v1');
  }
  inOrder(w, d.siblings, coming);
  for (const t of byId.values()) if (had.has(t.id)) unsent(w, now.get(t.id)!, t);
  // Needs both ways, but none that would now go round in a circle.
  const need = (t: Task, id: string, at: number) => {
    if (!now.has(id) || t.dependencies.includes(id)) return;
    if (prerequisiteProblem(w, t.id, id) && !d.looped.includes(`${t.id} ${id}`)) { notes.push(`${quoted(t)} is no longer blocked by ${quoted(now.get(id)!)}: that would go round in a circle.`); return; }
    t.dependencies.splice(at, 0, id);
  };
  for (const id of coming) { const t = now.get(id)!, needs = t.dependencies; t.dependencies = needs.filter(x => coming.has(x)); needs.forEach((x, i) => need(t, x, i)); }
  for (const c of d.changed.tasks ?? []) {
    const t = now.get(c.key), was = (c.fields.dependencies?.[0] ?? []) as string[];
    if (t) was.forEach((id, i) => { if (byId.has(id)) need(t, id, i); });
  }
  if (time(w, d, home, goneSince)) notes.push(AGAIN);
  const messages = new Set<string>();
  for (const [list, runs] of Object.entries(d.lists)) {
    if (list === 'tasks' || isTime(list) || list === 'editDrafts' || list === 'drafts' || list === 'threadsDone') continue;
    const k = keyIn(list);
    const rows = putBack(rowsOf(w, list), runs, k, r => !goneSince(list, k(r)) && (typeof r.taskId !== 'string' || now.has(r.taskId) || list === 'taskOperations'));
    (w as unknown as Row)[list] = list !== 'taskOperations' ? rows : (rows as unknown as TaskOperation[]).flatMap(op => {
      const changes = op.changes.filter(c => now.has(c.taskId));
      return changes.length === op.changes.length && now.has(op.taskId) ? [op] : changes.length ? [{ ...op, taskId: now.has(op.taskId) ? op.taskId : changes[0]!.taskId, changes }] : [];
    });
  }
  for (const [list, changes] of Object.entries(d.changed)) {
    if (list === 'tasks') continue;
    const k = keyIn(list), at = new Map(rowsOf(w, list).map(r => [k(r), r]));
    for (const { key: id, fields } of changes) {
      const r = at.get(id);
      if (!r) continue;
      if (fields.taskId) {
        const to = home(fields.taskId[0] as string);
        if (r.movedFrom === undefined && r.wroteOn === (fields.wroteOn?.[1] ?? r.wroteOn) && to === fields.taskId[0]) for (const [f, [a]] of Object.entries(fields)) put(r, f, a);
        continue;
      }
      if (fields.replyTo && !at.has(fields.replyTo[0] as string) && !rowsOf(w, 'messages').some(m => m.id === fields.replyTo![0])) continue;
      for (const [f, [a, b]] of Object.entries(fields)) if (same(r[f], b)) put(r, f, list === 'taskOperations' && f === 'changes' ? (a as TaskOperation['changes']).filter(c => now.has(c.taskId)) : a);
    }
  }
  if (w.messages) {
    const ids = new Map(w.messages.map(m => [m.id, m]));
    for (const m of w.messages) if (m.replyTo !== null && m.movedFrom === undefined && !ids.has(m.replyTo)) { m.replyTo = null; delete m.replyRevision; const q = replyQuote(m.text); if (q?.body.trim()) m.text = q.body; }
    w.messages = answersAfter(w.messages);
    for (const m of w.messages) messages.add(m.id);
    // Drafts, edits and done marks, each only where the message it is about is here as it was.
    const of = (list: string, may: (r: Row) => boolean) => { if (d.lists[list]) (w as unknown as Row)[list] = putBack(rowsOf(w, list), d.lists[list], keyIn(list), r => !goneSince(list, keyIn(list)(r)) && may(r)); };
    of('threadsDone', r => { const m = ids.get(r.rootId as string); return !!m && m.taskId === r.taskId && ids.get(m.replyTo ?? '')?.taskId !== r.taskId; });
    of('editDrafts', r => { const m = ids.get(r.messageId as string); return !!m && [m.id, ...(m.revisions ?? []).map(x => x.id)].includes(r.expectedRevision as string); });
  }
  if (d.lists.drafts) {
    const taken = new Set((w.drafts ?? []).map(x => x.taskId)), said = new Map((w.messages ?? []).map(m => [m.id, m]));
    w.drafts = putBack(rowsOf(w, 'drafts'), d.lists.drafts, keyIn('drafts'), r => !goneSince('drafts', r.id as string) && now.has(r.taskId as string) && !taken.has(r.taskId as string) && !messages.has(r.id as string)) as unknown as MessageDraft[];
    for (const x of w.drafts) if (x.replyTo !== null) { const m = said.get(x.replyTo); if (!m || m.taskId !== x.taskId && m.movedFrom === undefined) { x.replyTo = null; delete x.replyRevision; } }
  }
  if (d.grants.length) w.agentAuthority = { ...w.agentAuthority, grants: putBack((w.agentAuthority?.grants ?? []) as unknown as Row[], d.grants, keyIn('grants'), g => now.has(g.root as string) && !goneSince('grants', g.id as string)) as unknown as AuthorityGrant[] };
  if (d.queue) { const on = w.parentReviewQueue ?? []; w.parentReviewQueue = [...d.queue.filter(id => on.includes(id) || byId.has(id) && now.has(id)), ...on.filter(id => !d.queue!.includes(id))]; }
  if (d.focus) focusBack(w, d.focus, id => now.has(id));
  // The Diary task the delete made for its entries, if they have all gone back.
  for (const t of d.added) {
    const here = w.tasks.find(x => x.id === t.id), rest = { ...w, tasks: w.tasks.filter(x => x !== here), folds: undefined, readMarks: undefined };
    if (!here || !same(withoutEditTimes(here), withoutEditTimes(t)) || JSON.stringify(rest).includes(JSON.stringify(t.id))) continue;
    w.tasks = rest.tasks;
    for (const f of ['folds', 'readMarks'] as const) if (w[f]) (w as Row)[f] = (w[f] as { taskId: string }[]).filter(r => r.taskId !== t.id);
  }
  if (left.length) notes.push(`${left.length === 1 ? quoted(left[0]!) + ' was' : `${left.length} tasks were`} deleted on another device too, so ${left.length === 1 ? 'it stays' : 'they stay'} deleted.`);
  if (workspaceFeatures(w).length) declareFeatures(w);
  const workspace = validate(w);
  let count = 0;
  for (const [list, runs] of Object.entries(d.lists)) {
    const k = keyIn(list), before = new Set(rowsOf(input, list).map(k)), after = new Set(rowsOf(workspace, list).map(k));
    count += runs.flatMap(r => r.rows).filter(r => !before.has(k(r)) && after.has(k(r))).length;
  }
  return { workspace, count, notes, tasks: [...coming].map(id => byId.get(id)!) };
}
function inOrder(w: Workspace, siblings: Deleted['siblings'], coming: ReadonlySet<string>): void {
  const at = new Map(w.tasks.map((t, i) => [t.id, i]));
  for (const { parent, ids } of siblings) {
    const here = ids.filter(id => at.has(id) && w.tasks[at.get(id)!]!.parent === parent);
    here.forEach((id, i) => {
      if (!coming.has(id)) return;
      const prior = here[i - 1], next = here.slice(i + 1).find(x => !coming.has(x)), mine = at.get(id)!;
      if ((prior === undefined || at.get(prior)! < mine) && (next === undefined || mine < at.get(next)! || prior !== undefined && at.get(next)! < at.get(prior)!)) return;
      const [t] = w.tasks.splice(mine, 1), beside = w.tasks.findIndex(x => x.id === (prior ?? next));
      w.tasks.splice(prior === undefined ? beside : beside + 1, 0, t!);
      w.tasks.forEach((x, n) => at.set(x.id, n));
    });
  }
}
function unsent(w: Workspace, t: Task, was: Task): void {
  const base = common(was as unknown as Row, t as unknown as Row), here = t as unknown as Row, mine = was as unknown as Row;
  for (const f of Object.keys({ ...mine, ...here })) {
    if (same(mine[f], here[f]) || ['id', 'edited', 'completedAt', 'dependencies', 'trackTime', 'joinedThreads', 'mergedFrom'].includes(f)) continue;
    const time = was.edited?.[f];
    if (f in base || !(f in mine)) {
      if (time === undefined || !same(base[f], here[f])) continue;
      if (f === 'parent' && (was.parent !== null && !w.tasks.some(x => x.id === was.parent) || branchIds(w.tasks, t.id).has(was.parent ?? ''))) continue;
      put(here, f, mine[f]);
      if (f === 'state') put(here, 'completedAt', was.completedAt);
      t.edited = { ...t.edited, [f]: time };
    } else if ((f === 'title' || f === 'action' || f === 'context') && time !== undefined && String(mine[f]).trim() && !t.context.includes(keptNote(f, was[f]))) t.context = keepLine(t.context, f, was[f]).context;
  }
}
// ---- Minutes already counted ----
type Span = [number, number];
export const AGAIN = 'Some of the time has been recorded again since, so only the rest is back.';
const stretch = (e: Entry): string | undefined => e.timerRun?.ownerDeviceId ?? (e.source === 'focus' ? e.device : undefined);
export const besideTime = (entries: readonly Entry[], gone: readonly Entry[]): Entry[] => {
  if (!gone.length) return [];
  const ids = new Set(gone.map(e => e.id)), from = Math.min(...gone.map(e => e.start)), to = Math.max(...gone.map(e => e.end));
  return entries.filter(e => !ids.has(e.id) && e.start < to && e.end > from && gone.some(g => e.start < g.end && g.start < e.end));
};
export function uncounted(w: Workspace, was: Entry, from: number, beside: ReadonlyMap<string, Entry>): Span[] {
  const cover: Span[] = [], mine = stretch(was);
  for (const e of w.entries) {
    const theirs = stretch(e), then = beside.get(e.id);
    if (e.id === was.id || e.actor !== undefined || mine !== undefined && theirs !== undefined && mine !== theirs) continue;
    if (!then) cover.push([e.start, e.end]); else { if (e.start < then.start) cover.push([e.start, then.start]); if (e.end > then.end) cover.push([then.end, e.end]); }
  }
  if (w.timer && w.timer.startedAt < was.end && w.timer.startedAt >= was.start) cover.push([w.timer.startedAt, was.end]);
  let left: Span[] = [[from, was.end]];
  for (const [a, b] of cover) left = left.flatMap(([s, e]): Span[] => b <= s || a >= e ? [[s, e]] : ([[s, Math.min(a, e)], [Math.max(b, s), e]] as Span[]).filter(([x, y]) => y > x));
  return left;
}
export const pieces = (was: Entry, spans: readonly Span[]): Entry[] => spans.map(([start, end], i) => ({ ...structuredClone(was), id: i ? seededId(`${was.id}:${start}`) : was.id, start, end }));
// The time spent on those tasks goes back to them: what the delete moved to the task above, what went with a task at the top, and
// the timer, with all the time it has recorded since. Time deleted by hand since stays deleted.
function time(w: Workspace, d: Deleted, home: (id: string) => string | null, goneSince: (list: string, k: string) => boolean): boolean {
  const at = (list: string) => (d.lists[list] ?? []).flatMap(r => r.rows), runs = new Map<string, string>(), hand = new Map<string, string>(), here = new Set(w.tasks.map(t => t.id));
  for (const r of at('timerTerminals')) runs.set(r.id as string, r.taskId as string);
  if (d.timer?.run) runs.set(d.timer.run.id, d.timer.taskId);
  const chain = [...(w.timerHandoffs ?? []), ...at('timerHandoffs')] as { fromRunId: string; toRunId: string }[];
  for (let grew = true; grew;) { grew = false; for (const h of chain) for (const [a, b] of [[h.fromRunId, h.toRunId], [h.toRunId, h.fromRunId]] as const) if (runs.has(a) && !runs.has(b)) { runs.set(b, runs.get(a)!); grew = true; } }
  for (const e of at('entries')) if (!e.timerRun) hand.set(e.id as string, e.taskId as string);
  // An entry the delete moved, gone now while the task it went to is here, was deleted by hand.
  const parents = new Map(tasksOf(d).map(t => [t.id, t.parent]));
  const above = (id: string): string | null => { let x: string | null = id; while (x !== null && !d.above[x]) x = parents.get(x) ?? null; return x === null ? null : d.above[x]![0] ?? null; };
  const mayBe = new Map<string, boolean>(), by = (id: string) => { let ok = mayBe.get(id); if (ok === undefined) { const up = above(id); mayBe.set(id, ok = home(id) !== null && (up === null || !here.has(up))); } return ok; };
  const whole = new Set([...runs].filter(([id, task]) => home(task) !== null && !goneSince('timerTerminals', id)).map(([id]) => id));
  const may: Record<typeof TIME[number], (r: Row) => boolean> = {
    entries: r => r.timerRun ? whole.has((r.timerRun as { id: string }).id) : by(r.taskId as string) && !goneSince('entries', r.id as string),
    timerTerminals: r => whole.has(r.id as string), timerHandoffs: r => whole.has(r.fromRunId as string), timerCorrections: r => whole.has(r.runId as string),
  };
  // Less what has been recorded over the same minutes since, so none counts twice; a timer's own record is not cut.
  let less = false;
  const spare = new Map<string, Entry[]>(), present = new Set(w.entries.map(e => e.id)), beside = new Map([...d.beside, ...at('entries') as unknown as Entry[]].map(e => [e.id, e]));
  for (const e of at('entries') as unknown as Entry[]) if (!e.timerRun && !present.has(e.id) && may.entries(e as unknown as Row)) {
    const left = uncounted(w, e, e.start, beside);
    if (left.length !== 1 || left[0]![0] !== e.start || left[0]![1] !== e.end) { less = true; spare.set(e.id, pieces(e, left)); }
  }
  for (const list of TIME) if (d.lists[list]) (w as unknown as Row)[list] = putBack(rowsOf(w, list), list === 'entries' && spare.size ? d.lists[list].map(r => ({ ...r, rows: r.rows.flatMap(x => (spare.get(x.id as string) ?? [x]) as Row[]) })) : d.lists[list], keyIn(list), r => list === 'entries' && spare.size && !hand.has(r.id as string) && !r.timerRun ? true : may[list](r));
  for (const [id, list] of spare) for (const p of list) hand.set(p.id, hand.get(id)!);
  // Another tab's Undo may have set going again a timer that had stopped by the time this delete took its record: it did stop.
  if (w.timer?.run && w.timerTerminals?.some(t => t.id === w.timer!.run!.id)) w.timer = null;
  const to = (id: string | undefined): string | null => id === undefined ? null : home(id);
  for (const e of w.entries) e.taskId = to(e.timerRun ? runs.get(e.timerRun.id) : hand.get(e.id)) ?? e.taskId;
  for (const t of w.timerTerminals ?? []) t.taskId = to(runs.get(t.id)) ?? t.taskId;
  for (const h of w.timerHandoffs ?? []) h.taskId = to(runs.get(h.fromRunId)) ?? h.taskId;
  const was = d.timer, live = w.timer, task = was && home(was.taskId);
  if (was && !was.run && task) for (const e of w.entries) if (!e.timerRun && e.start === was.startedAt && e.taskId === above(was.taskId)) e.taskId = task;
  if (live && (live.run ? runs.has(live.run.id) : was && !was.run && live.startedAt === was.startedAt)) live.taskId = to(live.run ? runs.get(live.run.id) : was!.taskId) ?? live.taskId;
  // A timer on a task at the top stopped with nothing recorded. It runs on, or, where another has begun since, ends when the task went.
  if (!was || !task || (was.run ? live?.run?.id === was.run.id || w.timerTerminals?.some(t => t.id === was.run!.id) : live?.startedAt === was.startedAt || w.entries.some(e => e.start === was.startedAt && e.taskId === task))) return less;
  const up = above(was.taskId);
  if (up !== null && here.has(up)) return less;
  if (!live) { w.timer = { ...was, taskId: task }; return less; }
  const end = Math.max(was.startedAt, d.at), source = was.source ? { source: was.source } : {};
  if (!was.run) { w.entries.push({ id: crypto.randomUUID(), taskId: task, start: was.startedAt, end, ...source }); return less; }
  const id = timerEntryId(was.run), ended: TimerTerminal = { ...was.run, taskId: task, start: was.startedAt, end, entryId: id, kind: 'stopped' };
  w.entries.push({ id, taskId: task, start: was.startedAt, end, timerRun: { ...was.run }, ...source });
  w.timerTerminals = [...w.timerTerminals ?? [], ended];
  return less;
}
function focusBack(w: Workspace, [was, left]: [Focus | undefined, Focus | undefined], here: (id: string) => boolean): void {
  const f = w.focus;
  if (!was || !same(f, left) && f?.startedAt !== was.startedAt) return;
  const now = new Set(focusRoots(f)), kept = new Set(focusRoots(left)), [taskId, ...also] = focusRoots(was).filter(id => here(id) && (now.has(id) || !kept.has(id)));
  if (taskId === undefined) return;
  const next: Focus = { ...f ?? was, taskId };
  if (also.length) next.also = also; else delete next.also;
  w.focus = next;
}

// Redo deletes the same tasks again, only while nothing has been added to them: null when something has.
export function deleteAgain(input: Workspace, d: Deleted): { workspace: Workspace; deleted: Deleted } | null {
  const roots = d.roots.filter(id => input.tasks.some(t => t.id === id));
  if (!roots.length) return null;
  const again = deleteWithUndo(input, roots), known = (list: string) => new Set((d.lists[list] ?? []).flatMap(r => r.rows).map(keyIn(list)));
  for (const list of ['tasks', 'messages', 'entries', 'drafts']) { const ids = known(list); if ((again.deleted.lists[list] ?? []).some(r => r.rows.some(x => !ids.has(keyIn(list)(x))))) return null; }
  return again;
}
// Tasks of a delete that are here again though it was not undone, as another device's edit brings them back.
export function seenAgain(d: Deleted, tasks: ReadonlySet<string>): void {
  for (const t of tasksOf(d)) if (tasks.has(t.id) && !d.back.includes(t.id)) d.back.push(t.id);
}

export function keepUndeleted(l: Local, more: readonly Task[] = []): Local {
  const { undeleted, ...rest } = l, here = new Set(l.workspace.tasks.map(t => t.id)), held = new Set(l.outgoing ? [] : (l.base?.workspace ?? l.workspace).tasks.map(t => t.id));
  const kept = l.syncBound ? [...new Map([...undeleted ?? [], ...more].map(t => [t.id, t])).values()].filter(t => here.has(t.id) && !held.has(t.id)) : [];
  return kept.length ? { ...rest, undeleted: kept } : rest;
}
// The task as it was before either changed it, field by field, by when each was last edited (edit-times.ts). `theirs` may never have
// seen this one's last edit: a field with an older time there is the older value. Where that cannot be told, the field is left
// out, so that the merge settles it as one both changed and drops no words.
function common(was: Row, theirs: Row): Row {
  const out: Row = {}, edited: Record<string, number> = {}, time = (r: Row, f: string) => (r.edited as Record<string, number> | undefined)?.[f];
  for (const f of Object.keys({ ...was, ...theirs })) {
    if (f === 'edited') continue;
    const a = time(was, f), b = time(theirs, f), equal = same(was[f], theirs[f]), words = f === 'title' || f === 'action' || f === 'context', grew = (x: unknown, from: unknown) => !words || String(x).startsWith(String(from));
    const older = !equal && a !== undefined && (b === undefined || b < a && grew(was[f], theirs[f]));
    const newer = b !== undefined && (a === undefined || b > a && grew(theirs[f], was[f]));
    if (!equal && !older && !newer) continue;
    put(out, f, older ? theirs[f] : was[f]);
    const at = older ? b : a;
    if (at !== undefined) edited[f] = at;
  }
  return { ...out, id: was.id, edited };
}
// `base` with each of those tasks both copies hold, where the other device's copy has it.
export function withUndeleted(base: Workspace, kept: readonly Task[] | undefined, mine: Workspace, theirs: Workspace): Workspace {
  if (!kept) return base;
  const held = new Set(base.tasks.map(t => t.id)), here = new Set(mine.tasks.map(t => t.id)), was = new Map(kept.map(t => [t.id, t])), first = theirs.tasks.filter(t => held.has(t.id)).slice(0, 1).map(t => t.id), runs: Run[] = [];
  let before: string[] = [];
  for (const t of theirs.tasks) if (held.has(t.id)) before = [t.id]; else if (here.has(t.id) && was.has(t.id)) runs.push({ rows: [common(was.get(t.id) as Row, t as Row)], before, after: first });
  return { ...base, tasks: putBack(base.tasks as unknown as Row[], runs, keyIn('tasks'), () => true) as unknown as Task[] };
}
