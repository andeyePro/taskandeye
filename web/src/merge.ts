import { declareFeatures, validate, workspaceFeatures, type Entry, type Message, type MessageEditDraft, type Task, type TaskOperation, type ThreadDone, type Workspace } from './model';
import { currentText } from './personal-schema';
import { startsConversation } from './message-moves';
import { withoutDeletedChats } from './support-chats';
import type { MessageCheck } from './message-checks';
import { equalRecord as same } from './storage';
import { settleFocus, withoutFocusTasks, type Focus } from './focus';
import { settleEnergy, type Energy } from './energy';
import { laterTracking } from './time-off';
import { settleShared, type SharedStrategy } from './strategy';
import { keepPrivate, settleDiary, type DiaryChoice } from './diary';
import { keepLine, keptNote } from './task-edits';
import { seededId } from './repeats';
import { timerEntryId, type TimerTerminal } from './timer-run-schema';
import { trueNow } from './clock';
import { editedAt, laterTimes } from './edit-times';
import { laterJoins } from './thread-join';
import { laterMerged, type MergedTask } from './merged-into';
import { finishMerges, joinMerged } from './task-merge';

type Row = Record<string, unknown>;
type Side = 'l' | 'r';
type Keyed = { key: 'id' | 'taskId' | 'messageId' | 'rootId'; ordered: boolean };
// latest: records keyed by `latest`, each the one with the later `at` of either side where both changed the list; one
// naming a task the merge left out goes, whichever side changed it. rank, where given, comes first: the higher wins.
type Latest = { latest: (r: Row) => string; rank?: (r: Row) => number; taken?: true };
type Rule = 'same' | 'either' | 'union' | 'max' | 'idle' | 'focus' | 'energy' | 'strategy' | 'later' | 'diary' | Keyed | Latest;
// same: identical on all three copies. either: changed on at most one side. idle: no running timer on any copy. Keyed
// lists merge record by record; an unordered list is looked up by key only, so its order is taken from one side or the
// base and never refuses.
const rules: Record<keyof Workspace, Rule> = {
  format: 'same', version: 'max', requiredFeatures: 'union', id: 'same', name: 'either', priorityPolicy: 'same', assistanceAcceptances: 'same',
  dependencyPolicy: 'same', linkEdits: 'same', nativeLinks: 'same', tasks: { key: 'id', ordered: true }, entries: { key: 'id', ordered: true }, nativeHistoricalTime: 'same',
  timer: 'idle', timerTerminals: 'same', timerHandoffs: 'same', timerCorrections: 'same', parentReviews: { key: 'taskId', ordered: false },
  parentReviewQueue: 'same', nativeImport: 'same', nativeLive: 'same', nativeTaskDrafts: 'same', nativeDraftDecisions: 'same', nativeCaptureDraft: 'same',
  nativeCaptureDecisions: 'same', nativeMessageDrafts: 'same', nativeMessageDraftDecisions: 'same', nativeMessageAmendments: 'same',
  nativeAmendmentDrafts: 'same', nativeAmendmentDraftDecisions: 'same', nativeOrphanDrafts: 'same', nativeOrphanDecisions: 'same',
  nativeRawTaskDrafts: 'same', nativeRawTaskDecisions: 'same', archiveOperations: { key: 'id', ordered: true }, taskOperations: { key: 'id', ordered: true },
  personal: 'same', personalAcks: 'same', nativeBatchRecoveries: 'same', batchExecution: 'same', batchReply: 'same', nativeCapacity: 'same',
  nativeConversationVisibility: 'same', messages: { key: 'id', ordered: true }, drafts: { key: 'taskId', ordered: false },
  editDrafts: { key: 'messageId', ordered: false }, threadsDone: { key: 'rootId', ordered: false }, agentAuthority: 'same',
  participants: { latest: r => r.id as string }, readMarks: { latest: r => `${r.who}\n${r.taskId}` }, deviceNames: { latest: r => r.id as string },
  // A device linked, or removed, stays so whatever a later rename on another device says (device-names.ts).
  unlinkedDevices: { latest: r => r.id as string, rank: r => r.to !== undefined ? 2 : r.removed ? 1 : 0 }, deviceKinds: { latest: r => r.kind as string },
  // A place removed stays so whatever a later rename on another device says (places.ts).
  places: { latest: r => r.id as string, rank: r => r.removed ? 1 : 0 },
  folds: { latest: r => r.taskId as string },
  // The one focus: whichever device's is later stands, and a task in it another device deleted leaves it (focus.ts).
  focus: 'focus',
  // Energy: the later session whole; within one, the later change of each level and every refusal (energy.ts). The log only grows: each row by its id.
  energy: 'energy', energyLog: { latest: r => r.id as string },
  messageChecks: { latest: r => `${r.message}\n${r.line}\n${r.text}` },
  // A receipt that an agent checked a Deny message: the later one for the same message and agent stands (deny-checks.ts).
  denyChecks: { latest: r => `${r.message}\n${r.agent}` },
  // When to check every ticked Deny again: the later change stands, whole (deny-recheck.ts).
  denySchedule: 'later',
  // An agent's receipt that it read a message and will not reply: the later one for the same message and agent stands (no-reply.ts).
  noReplyReceipts: { latest: r => `${r.message}\n${r.agent}` },
  // Task&I's status asks to an agent: the later ask about one message to one agent stands, so two devices never count twice (status-asks.ts).
  statusAsks: { latest: r => `${r.message}\n${r.agent}` },
  answeredElsewhere: { latest: r => `${r.message}\n${r.agent}` },
  awaitingDismissals: { latest: r => r.message as string, taken: true },
  // A brief to the agents is never changed, so the union of both devices' briefs, each by its id (brief.ts).
  briefs: { latest: r => r.id as string },
  strategyShared: 'strategy',
  commandPrefs: { latest: r => r.command as string },
  // Which Mac's Time&I each browser is beside: a browser writes only its own row (time-once.ts).
  timeDevices: { latest: r => r.device as string },
  looks: { latest: r => r.id as string },
  diary: 'diary',
};
const settleLater = <T extends {at:number}>(l: T | undefined, r: T | undefined): T | undefined => !l || !r ? l ?? r : l.at !== r.at ? l.at > r.at ? l : r : JSON.stringify(l) > JSON.stringify(r) ? l : r;
type MergeResult = { workspace: Workspace } | { cannot: string };
// One thing both devices changed that the merge settled by itself: the record (a workspace field's name for a whole
// field), the task field (none for a whole record), the value kept and the one not, and which device's was kept. A whole
// record kept or not is the record, or null where it is deleted.
export type Settled = { list: string; id: string; field?: string; kept: unknown; other: unknown; from: 'this' | 'other' };
type Note = (list: string, id: string, field: string | undefined, kept: unknown, other: unknown, side: Side) => void;
const empty = (v: unknown) => v === undefined || v === null || v === '' || Array.isArray(v) && !v.length;
const sortKey = (v: unknown) => JSON.stringify(v) ?? '';
// Which of two different values stands: the later change where both times are known and differ, else a value over
// none, else the one whose JSON sorts last, so both devices settle it alike whichever of them merges.
function later(l: unknown, r: unknown, la?: number, ra?: number): Side {
  if (la !== undefined && ra !== undefined && la !== ra) return la > ra ? 'l' : 'r';
  if (empty(l) !== empty(r)) return empty(l) ? 'r' : 'l';
  return sortKey(l) > sortKey(r) ? 'l' : 'r';
}
// When a record last changed, where it says: a history record's or mark's `at`, a time entry's end, a message's newest
// revision, withdrawal or move.
function stamp(row: Row): number | undefined {
  const times = [row.at, row.end, row.createdAt, row.withdrawnAt, (row.movedFrom as { at?: unknown } | undefined)?.at, ...((row.revisions ?? []) as Row[]).map(x => x.createdAt)].filter((x): x is number => typeof x === 'number');
  return times.length ? Math.max(...times) : undefined;
}
// An agent's change as its journal records it once a device applied it (app/agent-exchange.ts): the values it replaced
// and set on one task. One not applied yet carries null.
export type AgentChange = { task: string; before: Row | null; after: Row | null; at: number };
type Change = { rows: Map<string, Row>; order: string[]; changed: Set<string>; deleted: Set<string> };
type List = { base: Map<string, Row>; l: Change; r: Change };
type Lists = Record<'tasks' | 'entries' | 'archiveOperations' | 'taskOperations' | 'parentReviews' | 'messages' | 'drafts' | 'editDrafts' | 'threadsDone', List>;
const keyed = (list: unknown, key: string): Map<string, Row> | null => {
  const rows = (list ?? []) as Row[], map = new Map(rows.map(r => [r[key] as string, r]));
  return map.size === rows.length ? map : null;
};
function change(base: Map<string, Row>, list: unknown, key: string): Change | null {
  const rows = keyed(list, key);
  return rows && { rows, order: [...rows.keys()], changed: new Set([...rows].filter(([k, r]) => !same(base.get(k), r)).map(([k]) => k)), deleted: new Set([...base.keys()].filter(k => !rows.has(k))) };
}
const meets = (a: Set<unknown>, b: Set<unknown>): boolean => [...a].some(x => b.has(x));
// Every id a record may refer to. A repeat's series is a name, not a reference: an agent's repeating task names its
// series after its own id. Where a message was moved from is history, not a reference: that task may since be deleted.
const names = (x: unknown): string[] => typeof x === 'string' ? [x] : typeof x === 'object' && x !== null ? Object.entries(x).flatMap(([k, v]) => k === 'series' || k === 'movedFrom' ? [] : names(v)) : [];
// The records a side changed or added that the other side's copy does not hold the same.
const own = (list: List, s: Side) => new Set([...list[s].changed].filter(k => !same(list.l.rows.get(k), list.r.rows.get(k))));
// The repeat series of the tasks a side changed, added or deleted. `turns`: only of those whose state or rule it changed, or
// that it added or deleted, since any other change, such as to a title, merges field by field beside a completion.
const turned = (tasks: List, s: Side, k: string) => { const was = tasks.base.get(k), now = tasks[s].rows.get(k); return !was || !now || was.state !== now.state || !same(was.repeat, now.repeat); };
const series = (tasks: List, s: Side, turns = false) => new Set([...own(tasks, s), ...tasks[s].deleted].filter(k => !turns || turned(tasks, s, k)).flatMap(k => [tasks.base.get(k), tasks[s].rows.get(k)]).map(t => (t as Task | undefined)?.repeat?.series).filter(x => x !== undefined));
const touches = (op: Row): string[] => [(op as TaskOperation).taskId, ...(op as TaskOperation).changes.map(x => x.taskId)];
// The tasks a side's own completion history changes.
const operated = (ops: List, s: Side) => new Set([...own(ops, s)].flatMap(k => touches(ops[s].rows.get(k)!)));
// Every message after the one it answers, as the workspace keeps them.
export function answersAfter(messages: Message[]): Message[] {
  const ids = new Set(messages.map(m => m.id)), out: Message[] = [], done = new Set<string>();
  for (let left = messages, before = -1; left.length !== before;) {
    before = left.length;
    left = left.filter(m => { if (m.replyTo !== null && ids.has(m.replyTo) && !done.has(m.replyTo)) return true; done.add(m.id); out.push(m); return false; });
  }
  return out;
}

// One value both sides hold: the side that changed it from the base, or `prefer`'s when both did. Undefined when both
// changed it differently and neither is preferred.
const pick = (b: unknown, l: unknown, r: unknown, prefer?: Side): { value: unknown } | undefined =>
  same(l, r) || same(b, r) ? { value: l } : same(b, l) ? { value: r } : prefer ? { value: prefer === 'l' ? l : r } : undefined;
// A task both devices added since the base, as each open device adds an agent's new task itself, has no base row, so a
// field one device's agent change set reads as changed on both. Where the agent's applied changes explain a difference,
// the field's base is the value the first of them replaced, when one copy still holds it, or else the earlier of two
// changes' values, so the later change merges as that device's own. A close sets the state, and completedAt with it.
function born(l: Row, r: Row, changes: readonly AgentChange[]): Row {
  const out: Row = {};
  for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
    const f = k === 'completedAt' ? 'state' : k, mine = changes.filter(c => Object.hasOwn(c.before!, f) || Object.hasOwn(c.after!, f));
    if (same(l[k], r[k]) || !mine.length) continue;
    const at = (side: Row) => mine.map(c => same(side[f], c.after![f])).lastIndexOf(true);
    const first = mine[0].before![f], ls = same(l[f], first), rs = same(r[f], first), la = at(l), ra = at(r);
    const side = ls !== rs ? (ls ? l : r) : !ls && la >= 0 && ra >= 0 && la !== ra ? (la < ra ? l : r) : null;
    if (side) out[k] = side[k];
  }
  return out;
}
const TEXT = ['title', 'action', 'context'] as const;
type TextField = typeof TEXT[number];
function text(f: TextField, b: unknown, l: string, r: string, changes: readonly AgentChange[], lost: [TextField, string][], newer?: Side): { value: string } | undefined {
  const at = (v: string) => changes.map(c => Object.hasOwn(c.after!, f) && c.after![f] === v).lastIndexOf(true), la = at(l), ra = at(r);
  if (la >= 0 && ra >= 0) return { value: la > ra ? l : r };
  if ((la >= 0) !== (ra >= 0)) return { value: la >= 0 ? r : l };
  if (!l && !newer) return undefined;
  const [stands, other] = newer === 'l' ? [l, r] : [r, l];
  if (other && !(stands.startsWith(other) && typeof b === 'string' && other.startsWith(b) && other.length > b.length)) lost.push([f, other]);
  return { value: stands };
}
function fields(base: Row | undefined, l: Row, r: Row, prefer?: Side, changes: readonly AgentChange[] = [], note?: (field: string, kept: unknown, other: unknown, side: Side) => void): Row | string {
  const out: Row = {}, lost: [TextField, string][] = [];
  const at = (f: string, v: unknown) => changes[changes.map(c => Object.hasOwn(c.after!, f) && same(c.after![f], v)).lastIndexOf(true)]?.at;
  const settled = new Map<string, Side>();
  for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
    if (k === 'edited') { out[k] = laterTimes(l[k], r[k]); continue; }
    if (k === 'joinedThreads') { out[k] = laterJoins(l[k], r[k]); continue; }
    if (k === 'mergedFrom') { out[k] = laterMerged(l[k] as MergedTask[] | undefined, r[k] as MergedTask[] | undefined); continue; }
    const b = base?.[k], la = at(k, l[k]) ?? editedAt(base, l, k), ra = at(k, r[k]) ?? editedAt(base, r, k);
    const newer = la !== undefined && ra !== undefined && la !== ra ? la > ra ? 'l' : 'r' : undefined;
    let kept = pick(b, l[k], r[k], prefer) ?? joinMerged(k, base, l, r) ?? (!(newer && note) && empty(b) && (empty(l[k]) || empty(r[k])) ? { value: empty(l[k]) ? r[k] : l[k] } : undefined) ?? (TEXT.includes(k as TextField) && typeof l[k] === 'string' && typeof r[k] === 'string' ? text(k as TextField, b, l[k], r[k], changes, lost, newer) : undefined);
    if (!kept && k === 'trackTime') kept = { value: laterTracking(l[k], r[k]) };
    if (!kept && note) { const side = later(l[k], r[k], la, ra); kept = { value: (side === 'l' ? l : r)[k] }; settled.set(k, side); }
    if (!kept) return 'changed on both devices';
    if (kept.value !== undefined) out[k] = kept.value;
  }
  const state = settled.get('state');
  if (state) { settled.delete('completedAt'); const from = state === 'l' ? l : r; if (from.completedAt === undefined) delete out.completedAt; else out.completedAt = from.completedAt; }
  for (const [k, side] of settled) note!(k, (side === 'l' ? l : r)[k], (side === 'l' ? r : l)[k], side);
  for (const [f, value] of lost) if (!(out.context as string).includes(keptNote(f, value))) out.context = keepLine(out.context as string, f, value).context;
  return out;
}
// A time entry both devices changed merges field by field, taking the later end where both moved it: a running focus
// span's end only grows (app/focus-time.ts). Undefined where both changed anything else.
function laterEnd(base: Row | undefined, l: Row, r: Row): Row | undefined {
  // One Time&I slice both devices recorded before they synced, through the same connection or two: one entry, the shorter where one
  // device knew that its time was switched off, and the same one on both.
  if (!base) return l.source === 'time&i' && l.slice !== undefined && l.slice === r.slice ? (l.end !== r.end ? (l.end as number) < (r.end as number) : sortKey(l) < sortKey(r)) ? l : r : undefined;
  const out: Row = {};
  for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
    const kept = pick(base[k], l[k], r[k]) ?? (k === 'end' ? { value: Math.max(l.end as number, r.end as number) } : undefined);
    if (!kept) return undefined;
    if (kept.value !== undefined) out[k] = kept.value;
  }
  return out;
}
const onlyLonger = (base: Row | undefined, x: Row) => !!base && (x.end as number) > (base.end as number) && !differs(base, x, k => k !== 'end');
const MOVE = ['taskId', 'movedFrom'], LATE = ['needsYou', 'blocking'];
const moves = (k: string) => MOVE.includes(k), rest = (k: string) => !moves(k);
const differs = (a: Row, b: Row, keys: (k: string) => boolean) => [...new Set([...Object.keys(a), ...Object.keys(b)])].some(k => keys(k) && !same(a[k], b[k]));
// Only a move changed it from the base.
const onlyMoved = (base: Row | undefined, x: Row | undefined) => !!base && !!x && !differs(base, x, rest);
function moveMerge(base: Row | undefined, l: Row, r: Row): Row | undefined {
  const at = (x: Row) => (x.movedFrom as { at: number } | undefined)?.at ?? -1;
  const later = at(l) !== at(r) ? (at(l) > at(r) ? l : r) : JSON.stringify(l) > JSON.stringify(r) ? l : r;
  if (!base) return differs(l, r, k => rest(k) && !LATE.includes(k)) ? undefined : { ...later, ...Object.fromEntries(LATE.flatMap(k => (l[k] ?? r[k]) === undefined ? [] : [[k, later[k] ?? l[k] ?? r[k]]])) };
  const lm = differs(base, l, moves), rm = differs(base, r, moves), lo = differs(base, l, rest), ro = differs(base, r, rest);
  if (!lm && !rm || lo && ro) return undefined;
  const mover = lm && rm ? later : lm ? l : r, out: Row = { ...(lo ? l : r), taskId: mover.taskId };
  if (mover.movedFrom === undefined) delete out.movedFrom; else out.movedFrom = mover.movedFrom;
  return out;
}
type Auto = { note: (id: string, field: string | undefined, kept: unknown, other: unknown, side: Side) => void; revive: ReadonlySet<string> };
// Which of two records both devices changed stands, under `settled`. A message one device withdrew (deleted) stays withdrawn
// whatever the other did to it after: it is not brought back by an edit stamped later. Of two drafts on one task, the one
// the other grew from is older; else they are told apart as any two records are. The older draft is not lost: the merge
// lists it as set aside, which makes the sync keep both whole copies as a saved conflict copy.
function settledSide(kind: 'messages' | 'drafts' | undefined, base: Row | undefined, l: Row, r: Row): Side {
  if (kind === 'messages') {
    const gone = (x: Row) => x.withdrawnAt !== undefined;
    if (gone(l) !== gone(r) && (!base || !gone(base))) return gone(l) ? 'l' : 'r';
  }
  if (kind === 'drafts' && typeof l.text === 'string' && typeof r.text === 'string' && l.text !== r.text) {
    if (r.text.startsWith(l.text)) return 'r';
    if (l.text.startsWith(r.text)) return 'l';
  }
  return later(l, r, stamp(l), stamp(r));
}
function combine({ base, l, r }: List, ordered: boolean, prefer?: Side, agent?: ReadonlyMap<string, AgentChange[]>, moved?: 'messages' | 'marks', timed = false, auto?: Auto, kind?: 'messages' | 'drafts'): Row[] | string {
  const kept = new Map<string, Row>();
  for (const k of new Set([...base.keys(), ...l.rows.keys(), ...r.rows.keys()])) {
    const ld = l.deleted.has(k), rd = r.deleted.has(k);
    if (l.changed.has(k) && r.changed.has(k) && !same(l.rows.get(k), r.rows.get(k))) {
      const lr = l.rows.get(k)!, rr = r.rows.get(k)!;
      let row = agent ? fields(base.get(k) ?? born(lr, rr, agent.get(k) ?? []), lr, rr, prefer, agent.get(k), auto && ((f, kept, other, side) => auto.note(k, f, kept, other, side))) : (moved ? moveMerge(base.get(k), lr, rr) : timed && !prefer ? laterEnd(base.get(k), lr, rr) : undefined) ?? (prefer ? (prefer === 'l' ? l : r).rows.get(k)! : 'changed on both devices');
      if (typeof row === 'string' && auto) { const side = settledSide(kind, base.get(k), lr, rr); row = side === 'l' ? lr : rr; auto.note(k, undefined, row, side === 'l' ? rr : lr, side); }
      if (typeof row === 'string') return row;
      kept.set(k, row);
      continue;
    }
    if (ld && r.changed.has(k) || rd && l.changed.has(k)) {
      if (moved === 'marks' && onlyMoved(base.get(k), (ld ? r : l).rows.get(k)) && (!prefer || (prefer === 'l' ? ld : rd))) continue;
      if (timed && !prefer && onlyLonger(base.get(k), (ld ? r : l).rows.get(k)!)) { kept.set(k, (ld ? r : l).rows.get(k)!); continue; }
      if (auto) { const row = (ld ? r : l).rows.get(k)!; kept.set(k, row); auto.note(k, undefined, row, null, ld ? 'r' : 'l'); continue; }
      if (!prefer) return 'deleted on one device and changed on the other';
      if (!(prefer === 'l' ? ld : rd)) kept.set(k, (prefer === 'l' ? l : r).rows.get(k)!);
      continue;
    }
    if (!ld && !rd) kept.set(k, (l.changed.has(k) ? l : r).rows.get(k)!);
    else if (auto?.revive.has(k) && !(ld && rd)) { kept.set(k, base.get(k)!); auto.note(k, undefined, base.get(k), null, ld ? 'r' : 'l'); }
  }
  const was = [...base.keys()].filter(k => kept.has(k)), ours = l.order.filter(k => base.has(k) && kept.has(k)), theirs = r.order.filter(k => base.has(k) && kept.has(k));
  // A record one side deleted and `prefer` kept is no move of that side's: it goes back after its neighbour in the base.
  const reordered = (list: string[], c: Change) => !same(list, was.filter(k => c.rows.has(k)));
  const fill = (list: string[]) => was.reduce((out, k, i) => out.includes(k) ? out : (at => [...out.slice(0, at), k, ...out.slice(at)])(i ? out.indexOf(was[i - 1]) + 1 : 0), list);
  const both = reordered(ours, l) && reordered(theirs, r) && !same(ours, theirs);
  if (both && ordered && !auto) return 'reordered on both devices';
  // Reordered on both: the children of each parent take the order of the device that reordered them, in the places the
  // standing order gives that parent's children; the standing order is whole only where both reordered the same children.
  // Whether a device reordered them is judged on its own list, as `reordered` judges the whole: a record kept that it
  // deleted is no move of its.
  const settleOrder = () => {
    const parent = (k: string) => sortKey(kept.get(k)!.parent), mine = fill(ours), yours = fill(theirs), stands = sortKey(ours) > sortKey(theirs) ? mine : yours;
    const children = (list: string[]) => { const of = new Map<string, string[]>(); for (const k of list) { const p = parent(k); if (!of.has(p)) of.set(p, []); of.get(p)!.push(k); } return of; };
    const moved = (list: string[], c: Change) => { const now = children(list), then = children(was.filter(k => c.rows.has(k))); return (p: string) => !same(now.get(p) ?? [], then.get(p) ?? []); };
    const lMoved = moved(ours, l), rMoved = moved(theirs, r), a = children(mine), b = children(yours), won = children(stands);
    const next = new Map([...children(was).keys()].map(p => [p, [...(lMoved(p) === rMoved(p) ? won : lMoved(p) ? a : b).get(p)!]]));
    return stands.map(k => next.get(parent(k))!.shift()!);
  };
  const order = both ? ordered ? settleOrder() : was : reordered(ours, l) ? fill(ours) : reordered(theirs, r) ? fill(theirs) : was, after = new Map<string | null, string[]>(), added = new Set<string>();
  for (const side of [r, l]) {
    let anchor: string | null = null;
    for (const k of side.order) {
      if (base.has(k)) { if (kept.has(k)) anchor = k; }
      else if (!added.has(k)) { added.add(k); after.set(anchor, [...after.get(anchor) ?? [], k]); }
    }
  }
  return [...after.get(null) ?? [], ...order.flatMap(k => [k, ...after.get(k) ?? []])].map(k => kept.get(k)!);
}
// Changes that are each fine alone but not together, checked both ways round. A change made the same way on both sides
// (this device's own change already in the other copy) is neither side's own.
function clash(v: Lists, a: 'l' | 'r', b: 'l' | 'r'): string | null {
  const gone = new Set([...v.tasks[a].deleted, ...v.messages[a].deleted]), tasks = v.tasks, ours = own(tasks, a), theirs = own(tasks, b);
  for (const list of Object.values(v)) for (const k of own(list, b)) if (!gone.has(k) && names(list[b].rows.get(k)).some(id => gone.has(id))) return 'A task or message deleted on one device is used by a change on the other.';
  if (meets(series(tasks, a), series(tasks, b))) return 'A repeating task changed on both devices.';
  // A task completed, reopened, abandoned, blocked or unblocked, archived or restored closes its whole branch to the other
  // device: its own changes to any task below it, and its messages, message drafts and edit drafts on it or below it,
  // cannot merge. The branch is followed as either device has it, since either may have moved a task into it.
  const ended = new Set([...ours].filter(k => { const t = tasks[a].rows.get(k) as Task, was = tasks.base.get(k) as Task | undefined; return was ? t.state !== was.state || t.archivedAt !== was.archivedAt : t.state !== 'open' || t.archivedAt !== undefined; }));
  const parentOf = (s: Side, id: string) => ((tasks[s].rows.get(id) ?? tasks.base.get(id)) as Task | undefined)?.parent ?? null;
  const within = (start: string | null) => {
    const seen = new Set<string>(), todo = start === null ? [] : [start];
    for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
      if (ended.has(id)) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      for (const s of [a, b]) { const p = parentOf(s, id); if (p !== null) todo.push(p); }
    }
    return false;
  };
  for (const k of theirs) if (within(parentOf(a, k)) || within(parentOf(b, k))) return 'A task was changed under a task the other device completed, reopened, abandoned or archived.';
  for (const list of [v.messages, v.drafts]) for (const k of own(list, b)) if (within((list[b].rows.get(k) as { taskId: string }).taskId)) return 'A message or draft was written in a branch the other device completed, reopened, abandoned or archived.';
  // An edit draft still holding the message's own text (Edit opened, nothing typed) is no change, as lifecycle.ts counts it.
  for (const k of own(v.editDrafts, b)) {
    const m = (v.messages[b].rows.get(k) ?? v.messages.base.get(k)) as Message | undefined;
    if (m && (v.editDrafts[b].rows.get(k) as MessageEditDraft).text !== currentText(m) && within(m.taskId)) return 'A message or draft was written in a branch the other device completed, reopened, abandoned or archived.';
  }
  // A move leaves the text being edited as it was, so the edit goes on, on the message's new task.
  for (const k of own(v.editDrafts, b)) if (own(v.messages, a).has(k) && !onlyMoved(v.messages.base.get(k), v.messages[a].rows.get(k))) return 'A message being edited on one device changed on the other.';
  // A move writes no message and marks or reopens no conversation, so a moved message or mark is left out here.
  const changes = (list: List, s: Side) => new Set([...own(list, s)].filter(k => !onlyMoved(list.base.get(k), list[s].rows.get(k))));
  const owners = (list: List, s: 'l' | 'r', keys: Set<string>) => new Set([...keys].map(k => (list[s].rows.get(k) ?? list.base.get(k))!.taskId));
  // A message written also writes to its conversation where that was in the base: a move since must not hide it from a mark
  // made there.
  const written = (keys: Set<string>) => {
    const rows = v.messages[b].rows, out = owners(v.messages, b, keys);
    for (const k of keys) for (let at = rows.get(k), seen = new Set<string>(); at && !seen.has(at.id as string); at = at.replyTo === null ? undefined : rows.get(at.replyTo as string)) {
      seen.add(at.id as string);
      const was = v.messages.base.get(at.id as string);
      if (was) { out.add(was.taskId as string); break; }
    }
    return out;
  };
  if (meets(owners(v.threadsDone, a, new Set([...changes(v.threadsDone, a), ...v.threadsDone[a].deleted])), written(changes(v.messages, b)))) return 'A conversation was marked done or reopened on one device and written to on the other.';
  if (meets(operated(v.taskOperations, a), operated(v.taskOperations, b))) return 'The same task was completed, reopened or abandoned on both devices.';
  return null;
}
// A side no longer changes record k: it holds the base's, or, for one it added, none.
function undo(list: List, s: Side, k: string): void {
  const c = list[s], was = list.base.get(k);
  c.changed.delete(k);
  if (was) c.rows.set(k, was);
  else { c.rows.delete(k); c.order = c.order.filter(x => x !== k); }
}
// Under `prefer`, the same repeating task changed on both devices, or the same task completed, reopened or abandoned on
// both, takes the preferred side's records: the other side's changes to those tasks, the occurrences it added and its
// history records on them are left out, so the copy never holds two completions or two next occurrences.
// `note`, given under `settled`, hears of each task whose other version is left out.
function yieldTo({ tasks, taskOperations: ops }: Lists, keep: Side, give: Side, note?: Note): void {
  const g = tasks[give], kept = series(tasks, keep, !!note), repeats = new Set([...series(tasks, give, !!note)].filter(s => kept.has(s)));
  const twice = new Set([...operated(ops, keep)].filter(k => operated(ops, give).has(k)));
  const ofSeries = (k: string) => [g.rows.get(k), tasks.base.get(k)].some(t => { const s = (t as Task | undefined)?.repeat?.series; return s !== undefined && repeats.has(s); });
  const dropped = [...own(ops, give)].filter(k => touches(ops[give].rows.get(k)!).some(t => twice.has(t) || ofSeries(t)));
  const undone = new Set([...twice, ...dropped.flatMap(k => touches(ops[give].rows.get(k)!))]);
  for (const k of [...g.changed]) if (undone.has(k) || ofSeries(k)) {
    const other = g.rows.get(k);
    undo(tasks, give, k);
    if (note && !same(other, tasks[keep].rows.get(k))) note('tasks', k, undefined, tasks[keep].rows.get(k) ?? null, other, keep);
  }
  // The steps it added under an occurrence left out go with it.
  for (let more = true; more;) {
    more = false;
    for (const k of [...g.changed]) { const p = (g.rows.get(k) as Task | undefined)?.parent; if (p && !tasks.base.has(k) && !g.rows.has(p)) { undo(tasks, give, k); more = true; } }
  }
  for (const k of dropped) undo(ops, give, k);
}
// Under `settled`, the side whose records stand where both devices changed one repeat or completed one task (yieldTo):
// the one whose newest completion history is later (a completion over none), else by `later` on the tasks each changed. Null where neither clashes.
function keeper({ tasks, taskOperations: ops }: Lists): Side | null {
  if (!meets(series(tasks, 'l', true), series(tasks, 'r', true)) && !meets(operated(ops, 'l'), operated(ops, 'r'))) return null;
  const at = (s: Side) => { const times = [...own(ops, s)].map(k => ops[s].rows.get(k)!.at as number); return Math.max(-1, ...times); };
  const rows = (s: Side) => [...own(tasks, s)].sort().map(k => tasks[s].rows.get(k));
  return later(rows('l'), rows('r'), at('l'), at('r'));
}
const needs = (r: Row): unknown[] => [r.parent, r.taskId, r.rootId, r.messageId, r.movedFrom === undefined ? r.replyTo : null, ...(r.dependencies ?? []) as string[], ...((r.changes ?? []) as Row[]).map(c => c.taskId)];
const USERS = ['tasks', 'entries', 'timerTerminals', 'archiveOperations', 'taskOperations', 'parentReviews', 'messages', 'drafts', 'editDrafts', 'threadsDone'] as const;
const users = (out: Record<string, unknown>): Row[] => [...USERS.flatMap(f => (out[f] ?? []) as Row[]), ...out.timer ? [out.timer as Row] : []];
const heldIds = (w: { tasks?: unknown; messages?: unknown }) => new Set([...(w.tasks ?? []) as Task[], ...(w.messages ?? []) as Message[]].map(x => x.id));
function missing(base: Workspace, out: Record<string, unknown>): string[] {
  const here = heldIds(out), gone = new Set([...heldIds(base)].filter(id => !here.has(id)));
  return gone.size ? [...new Set(users(out).flatMap(needs))].filter((id): id is string => gone.has(id as string)) : [];
}
function mend(base: Workspace, local: Workspace, remote: Workspace, out: Record<string, unknown>, note: Note): void {
  const tasks = new Map((out.tasks as Task[]).map(t => [t.id, t])), was = new Map(base.tasks.map(t => [t.id, t])), mine = new Map(local.tasks.map(t => [t.id, t])), theirs = new Map(remote.tasks.map(t => [t.id, t]));
  const change = (t: Task, to: Partial<Task>) => { const next = { ...t, ...to }; tasks.set(t.id, next); return next; };
  const sound = new Set<string>();
  for (const id of [...tasks.keys()].sort()) {
    const path = new Set<string>();
    for (let at: string | null = id; at !== null && tasks.has(at) && !sound.has(at);) {
      if (path.has(at)) {
        const loop = [...path].slice([...path].indexOf(at)), back = loop.filter(k => was.has(k) && was.get(k)!.parent !== tasks.get(k)!.parent).sort()[0];
        if (back === undefined) return;
        const moved = tasks.get(back)!.parent, to = was.get(back)!.parent;
        change(tasks.get(back)!, { parent: to !== null && tasks.has(to) ? to : null });
        note('tasks', back, 'parent', tasks.get(back)!.parent, moved, mine.get(back)?.parent === moved ? 'r' : 'l');
        path.clear(); at = id; continue;
      }
      path.add(at); at = tasks.get(at)!.parent;
    }
    for (const k of path) sound.add(k);
  }
  const lost = (id: string) => mine.get(id) ?? theirs.get(id);
  const above = (id: string): string => {
    let at = lost(id), series = at?.repeat?.series;
    for (let n = 0; at && at.parent !== null && n <= mine.size + theirs.size; n++) { if (tasks.has(at.parent)) return at.parent; at = lost(at.parent); series ??= at?.repeat?.series; }
    return (out.tasks as Task[]).filter(t => series !== undefined && t.repeat?.series === series).sort((x, y) => y.repeat!.index - x.repeat!.index)[0]?.id ?? id;
  };
  for (const t of [...tasks.values()]) if (t.dependencies.some(d => !tasks.has(d))) change(t, { dependencies: t.dependencies.filter(d => tasks.has(d)) });
  out.tasks = (out.tasks as Task[]).map(t => tasks.get(t.id)!);
  const homed = <T extends { taskId: string }>(r: T): T => tasks.has(r.taskId) ? r : { ...r, taskId: above(r.taskId) };
  for (const f of ['entries', 'timerTerminals', 'timerHandoffs', 'messages'] as const) if (out[f]) out[f] = (out[f] as { taskId: string }[]).map(homed);
  if (out.messages) out.messages = (out.messages as Message[]).map(m => { if (m.movedFrom?.taskId !== m.taskId) return m; const { movedFrom: _, ...rest } = m; return rest; });
  if (out.timer) out.timer = homed(out.timer as NonNullable<Workspace['timer']>);
  if (out.drafts) {
    const said = new Map((out.messages as Message[] | undefined)?.map(m => [m.id, m]));
    out.drafts = (out.drafts as { id: string; text: string }[]).flatMap(d => { const m = said.get(d.id); return !m ? [d] : m.text.startsWith(d.text) ? [] : [{ ...d, id: seededId(`draft:${d.id}`) }]; });
    const drafted = new Set((out.drafts as Row[]).map(d => d.taskId).filter(id => tasks.has(id as string)));
    out.drafts = (out.drafts as { taskId: string }[]).flatMap(d => { const to = homed(d); if (to === d) return [d]; if (!drafted.has(to.taskId)) { drafted.add(to.taskId); return [to]; } note('drafts', d.taskId, undefined, null, d, mine.has(d.taskId) ? 'r' : 'l'); return []; });
  }
  if (out.editDrafts) {
    const messages = new Map((out.messages as Message[]).map(m => [m.id, m]));
    out.editDrafts = (out.editDrafts as MessageEditDraft[]).flatMap(d => {
      const m = messages.get(d.messageId);
      if (!m || m.withdrawnAt === undefined && [m.id, ...(m.revisions ?? []).map(x => x.id)].includes(d.expectedRevision)) return [d];
      if (d.text === d.expectedText) return [];
      if (m.withdrawnAt === undefined) return [{ ...d, expectedRevision: m.id, expectedText: m.text }];
      note('editDrafts', d.messageId, undefined, null, d, local.editDrafts?.some(x => x.messageId === d.messageId) ? 'r' : 'l');
      return [];
    });
  }
  const authority = out.agentAuthority as Workspace['agentAuthority'];
  if (authority?.grants.some(g => g.root !== null && !tasks.has(g.root))) out.agentAuthority = { ...authority, grants: authority.grants.filter(g => g.root === null || tasks.has(g.root)) };
}
type Grant = { id: string; kinds: string[]; root: string | null; of: string; until: number | null; at: number } & Row;
const REACH = ['own', 'held', 'any'];
const kindsOf = (g: Grant | undefined) => g?.kinds ?? [];
function settleGrant(b: Grant | undefined, l: Grant, r: Grant): Grant {
  const was = new Set(kindsOf(b)), kinds = new Set<string>();
  for (const k of new Set([...kindsOf(l), ...kindsOf(r)])) if (!was.has(k) || kindsOf(l).includes(k) && kindsOf(r).includes(k)) kinds.add(k);
  const root = pick(b?.root, l.root, r.root) ?? { value: l.root === null ? r.root : r.root === null ? l.root : l.at >= r.at ? l.root : r.root };
  const of = pick(b?.of, l.of, r.of) ?? { value: REACH[Math.min(REACH.indexOf(l.of), REACH.indexOf(r.of))] };
  const until = pick(b?.until, l.until, r.until) ?? { value: l.until === null ? r.until : r.until === null ? l.until : Math.min(l.until, r.until) };
  return { ...(l.at >= r.at ? l : r), kinds: [...kinds].sort(), root: root.value as string | null, of: of.value as string, until: until.value as number | null, at: Math.max(l.at, r.at) };
}
function settleAuthority(b: Workspace['agentAuthority'], l: Workspace['agentAuthority'], r: Workspace['agentAuthority']): Workspace['agentAuthority'] {
  if (!l || !r) return l ?? r;
  const rows = (a: Workspace['agentAuthority']) => new Map(((a?.grants ?? []) as unknown as Grant[]).map(g => [g.id, g]));
  const base = rows(b), ours = rows(l), theirs = rows(r), grants: Grant[] = [];
  for (const id of new Set([...ours.keys(), ...theirs.keys()])) {
    const was = base.get(id), mine = ours.get(id), other = theirs.get(id);
    // Revoked on either device, and not made again: gone.
    if (was && (!mine || !other)) continue;
    const grant = mine && other ? (same(mine, other) ? mine : settleGrant(was, mine, other)) : (mine ?? other)!;
    // Every kind taken away is a grant revoked.
    if (grant.kinds.length) grants.push(grant);
  }
  const ids = (a: Workspace['agentAuthority']) => new Map((a?.reviewers ?? []).map(x => [x.id, x])), was = ids(b), mine = ids(l), other = ids(r);
  const reviewers = [...new Set([...mine.keys(), ...other.keys()])].filter(id => !was.has(id) || mine.has(id) && other.has(id)).map(id => (mine.get(id) ?? other.get(id))!).sort((x, y) => x.id < y.id ? -1 : 1);
  return { grants: grants.sort((x, y) => x.id < y.id ? -1 : 1) as never, ...(reviewers.length || l.reviewers || r.reviewers ? { reviewers } : {}) };
}
// `check` is model.ts's validate, which also returns the copy this function hands back; tests without the wasm core
// pass a structural stand-in. `agent`: the agent changes the journal holds, of which the applied ones settle the tasks
// both devices added (born).
// `settled`: settle every collision and clash by itself, listing each there (see the top of this file); ignored with `prefer`.
export function mergeWorkspaces(base: Workspace, local: Workspace, remote: Workspace, check: (w: unknown) => Workspace = validate, prefer?: Side, agent: readonly AgentChange[] = [], settled?: Settled[], now = trueNow()): MergeResult {
  const checked = (w: unknown): MergeResult => {
    // Work one device did on a task the other merged away follows it (task-merge.ts); as it is, where that makes no valid copy.
    try { return { workspace: check(finishMerges(w as Workspace, base, check)) }; } catch (e) { return { cannot: `The combined copy is not valid: ${(e as Error).message}` }; }
  };
  const unknown = [base, local, remote].flatMap(w => Object.keys(w)).find(k => !Object.hasOwn(rules, k));
  if (unknown !== undefined) return { cannot: `This build does not know the workspace field ${unknown}.` };
  const auto = !prefer && !!settled, note: Note = (list, id, field, kept, other, side) => { settled!.push({ list, id, ...field === undefined ? {} : { field }, kept, other, from: side === 'l' ? 'this' : 'other' }); };
  if (auto) [local, remote] = oneTimer(base, local, remote, note, now);
  if (same(local, remote) || same(base, remote)) return checked(local);
  if (same(base, local)) return checked(remote);
  const lists = {} as Lists;
  for (const [field, rule] of Object.entries(rules) as [keyof Workspace, Rule][]) {
    if (typeof rule !== 'object' || 'latest' in rule) continue;
    const rows = keyed(base[field], rule.key), l = rows && change(rows, local[field], rule.key), r = rows && change(rows, remote[field], rule.key);
    if (!l || !r) return { cannot: `Two records in ${field} share one key.` };
    lists[field as keyof Lists] = { base: rows!, l, r };
  }
  const keep = auto ? keeper(lists) : null;
  if (prefer) yieldTo(lists, prefer, prefer === 'l' ? 'r' : 'l');
  else if (keep) yieldTo(lists, keep, keep === 'l' ? 'r' : 'l', note);
  else if (!auto) { const why = clash(lists, 'l', 'r') ?? clash(lists, 'r', 'l'); if (why) return { cannot: why }; }
  // A field both devices changed, under `settled`: one changed only by one device is that device's, as a list both
  // changed holds what either holds, in the order of their JSON, so alike on both devices; any other, by `later`.
  const settle = (field: string, b: unknown, l: unknown, r: unknown): unknown => {
    const kept = pick(b, l, r);
    if (kept) return kept.value;
    if (Array.isArray(l) && Array.isArray(r)) return [...new Map([...l, ...r].map(x => [sortKey(x), x])).entries()].sort(([x], [y]) => x < y ? -1 : x > y ? 1 : 0).map(([, x]) => x);
    const side = later(l, r);
    note('workspace', field, undefined, side === 'l' ? l : r, side === 'l' ? r : l, side);
    return side === 'l' ? l : r;
  };
  const applied = new Map<string, AgentChange[]>();
  for (const c of agent.filter(c => c.before && c.after).sort((a, b) => a.at - b.at)) applied.set(c.task, [...applied.get(c.task) ?? [], c]);
  const build = (revive: ReadonlySet<string>): Record<string, unknown> | string => {
    const out: Record<string, unknown> = {};
    for (const [field, rule] of Object.entries(rules) as [keyof Workspace, Rule][]) {
      const b: unknown = base[field], l: unknown = local[field], r: unknown = remote[field];
      let value: unknown;
      // A list only one device changed is that device's, except where one holds a record to bring back (revive), or yieldTo left
      // out changes it holds.
      const whole = !(typeof rule === 'object' && 'key' in rule && (revive.size > 0 || prefer || keep));
      // Under `settled`, a timer changed on one device only, or on neither, is that device's.
      if (rule === 'idle') { const kept = auto ? pick(b, l, r) : b === null && l === null && r === null ? { value: null } : undefined; if (!kept) return 'A timer is running.'; value = kept.value; }
      else if (field === 'nativeConversationVisibility') { const [vb, vl, vr] = [base, local, remote].map(w => archiveByMessage(w, base)); if (same(vb, vl) && same(vb, vr)) value = vl; else if (auto) value = settleArchive(vb, vl, vr); else return `${field} changed.`; }
      else if (rule === 'same') { if (same(b, l) && same(b, r)) value = l; else if (auto && field === 'agentAuthority') value = settleAuthority(b as Workspace['agentAuthority'], l as Workspace['agentAuthority'], r as Workspace['agentAuthority']); else if (auto && field !== 'format' && field !== 'id') value = settle(field, b, l, r); else if (prefer && field !== 'format' && field !== 'id' && !/^(timer|native)/.test(field)) value = pick(b, l, r, prefer)!.value; else return `${field} changed.`; }
      else if (rule === 'either') { const kept = pick(b, l, r, prefer); if (!kept && !auto) return `${field}: changed on both devices`; value = kept ? kept.value : settle(field, b, l, r); }
      // Never fewer than either declares: a feature declared stays declared, and what needs it may come from either copy.
      else if (rule === 'union') value = same(l, r) ? l : [...new Set([...(l as string[] | undefined) ?? [], ...(r as string[] | undefined) ?? []])].sort();
      else if (same(l, r) || whole && same(b, r)) value = l;
      else if (whole && same(b, l)) value = r;
      else if (rule === 'focus') value = settleFocus(l as Focus | undefined, r as Focus | undefined);
      else if (rule === 'energy') value = settleEnergy(l as Energy | undefined, r as Energy | undefined);
      else if (rule === 'later') value = settleLater(l as {at:number} | undefined, r as {at:number} | undefined);
      else if (rule === 'strategy') value = settleShared(l as SharedStrategy | undefined, r as SharedStrategy | undefined);
      else if (rule === 'diary') value = settleDiary(l as DiaryChoice | undefined, r as DiaryChoice | undefined);
      else if (rule === 'max') value = Math.max(l as number, r as number);
      else if (field === 'messageChecks') value = withoutDeletedChats(latest(rule as Latest, l as Row[] | undefined, r as Row[] | undefined) as MessageCheck[]);
      else if ('latest' in rule) { const rows = latest(rule, l as Row[] | undefined, r as Row[] | undefined), was = rule.taken && b as Row[] | undefined, in2 = (x: unknown, row: Row) => ((x ?? []) as Row[]).some(y => same(y, row)); value = was ? rows.filter(row => !in2(was, row) || in2(l, row) && in2(r, row)) : rows; }
      else { value = combine(lists[field as keyof Lists], rule.ordered, prefer, field === 'tasks' ? applied : undefined, field === 'messages' ? 'messages' : field === 'threadsDone' ? 'marks' : undefined, field === 'entries', auto ? { note: (id, f, kept, other, side) => note(field, id, f, kept, other, side), revive } : undefined, field === 'messages' || field === 'drafts' ? field : undefined); if (typeof value === 'string') return `${field}: ${value}`; }
      if (typeof rule === 'object' && 'latest' in rule && Array.isArray(value)) { const tasks = new Set((out.tasks as Task[]).map(t => t.id)); value = (value as Row[]).filter(row => typeof row.taskId !== 'string' || tasks.has(row.taskId)); }
      // A focus keeps only the tasks the merge kept, whichever side it came from.
      if (rule === 'focus') { const kept = new Set((out.tasks as Task[]).map(t => t.id)); value = withoutFocusTasks(value as Focus | undefined, id => !kept.has(id)); }
      if (value !== undefined) out[field] = value;
    }
    return out;
  };
  // Under `settled`, an edit beats a delete: what one device deleted comes back where a record the merge keeps needs it, and so
  // on up, as a task kept under a parent the other device deleted brings the parent back.
  const revive = new Set<string>(), noted = settled?.length ?? 0;
  let made = build(revive);
  for (let more = auto && typeof made !== 'string' ? missing(base, made) : []; more.length && typeof made !== 'string'; more = typeof made === 'string' ? [] : missing(base, made).filter(id => !revive.has(id))) {
    for (const id of more) revive.add(id);
    settled!.length = noted; made = build(revive);
  }
  if (typeof made === 'string') return { cannot: made };
  const out = made;
  if (auto) { mend(base, local, remote, out, note); takeTimer(base, out as Workspace, now, note); }
  follow(base, [local, remote], out);
  if (out.messages) out.messages = answersAfter(out.messages as Message[]);
  if (out.nativeConversationVisibility) out.nativeConversationVisibility = archiveByTask(out.nativeConversationVisibility as NonNullable<Workspace['nativeConversationVisibility']>, [...base.messages ?? [], ...(out.messages as Message[] | undefined) ?? []]);
  return checked(out);
}
type Live = NonNullable<Workspace['timer']>;
const DAY = 86_400_000;
// The newest time the last common copy holds. A run begun since cannot have started long before it: the clock that stamped
// such a run was wrong, so how long it ran is not known.
function newest(base: Workspace, now: number): number {
  let at = 0;
  for (const t of [...base.entries.map(e => e.end), ...(base.messages ?? []).map(m => m.createdAt), ...(base.taskOperations ?? []).map(o => o.at)]) if (t > at && t <= now) at = t;
  return at;
}
function takenAt(base: Workspace, entries: readonly Entry[], t: Live, now: number): number | null {
  if (!t.run) return null;
  const known = new Set(base.entries.map(e => e.id));
  const starts = entries.filter(e => e.source === 'focus' && e.device !== undefined && e.device !== t.run!.ownerDeviceId && e.taskId !== t.taskId && e.start > t.startedAt && e.start <= now && !known.has(e.id)).map(e => e.start);
  return starts.length ? Math.min(...starts) : null;
}
const endRun = (t: Live & { run: NonNullable<Live['run']> }, at: number): [Entry, TimerTerminal] => {
  const id = timerEntryId(t.run);
  return [{ id, taskId: t.taskId, start: t.startedAt, end: at, timerRun: { ...t.run }, ...t.source ? { source: t.source } : {} }, { ...t.run, taskId: t.taskId, start: t.startedAt, end: at, entryId: id, kind: 'stopped' }];
};
function takeTimer(base: Workspace, out: Workspace, now: number, note: Note): void {
  const t = out.timer, at = t && takenAt(base, out.entries, t, now);
  if (!t?.run || at === null) return;
  const [entry, terminal] = endRun({ ...t, run: t.run }, at);
  out.entries = [...out.entries, entry]; out.timerTerminals = [...out.timerTerminals ?? [], terminal]; out.timer = null;
  declareFeatures(out);
  note('workspace', 'timer', undefined, null, t, 'r');
}
function oneTimer(base: Workspace, l: Workspace, r: Workspace, note: Note, now: number): [Workspace, Workspace] {
  const history = (w: Workspace) => [w.timer, w.timerTerminals ?? [], w.timerHandoffs ?? [], w.timerCorrections ?? [], w.entries.filter(e => e.timerRun)];
  if (same(history(l), history(r)) || same(history(base), history(r)) || same(history(base), history(l))) return [l, r];
  const entry = (w: Workspace, id: string | null) => w.entries.find(e => e.id === id);
  const end = (w: Workspace, t: TimerTerminal) => t.kind === 'stopped' ? entry(w, t.entryId)?.end ?? t.end ?? -1 : -1;
  // Each ended run, from the copy whose end stands: the later end, unless that runs into another run begun after this one,
  // as when one copy switched to another task and the other stopped later; then the end that does not.
  const starts = [l, r].flatMap(w => [...(w.timerTerminals ?? []).map(t => [t.id, t.start] as const), ...w.timer ? [[w.timer.run?.id ?? '', w.timer.startedAt] as const] : []]);
  const ended = new Map<string, Workspace>();
  for (const w of [r, l]) for (const t of w.timerTerminals ?? []) {
    const was = ended.get(t.id), other = was?.timerTerminals!.find(x => x.id === t.id);
    if (!was) { ended.set(t.id, w); continue; }
    const cap = Math.min(Infinity, ...starts.filter(([id, at]) => id !== t.id && at > t.start).map(([, at]) => at)), mine = end(w, t), theirs = end(was, other!);
    // At one end on both, the copy that changed it since the base: deleting a task moves its time to the task above.
    const old = base.timerTerminals?.find(x => x.id === t.id);
    if (mine <= cap && (theirs > cap || mine > theirs) || mine < theirs && theirs > cap && mine > cap || mine === theirs && same(other, old) && !same(t, old)) ended.set(t.id, w);
  }
  // A run of the base one copy has no more went with the task deleted there, and stays gone unless the other changed it since.
  for (const t of base.timerTerminals ?? []) if ([l, r].some(w => w.timer?.run?.id !== t.id && !w.timerTerminals?.some(x => x.id === t.id)) && same(ended.get(t.id)?.timerTerminals!.find(x => x.id === t.id), t)) ended.delete(t.id);
  const terminals = [...ended].map(([id, w]) => structuredClone(w.timerTerminals!.find(t => t.id === id)!));
  const entries = new Map(terminals.filter(t => t.entryId !== null).map(t => [t.entryId!, structuredClone(entry(ended.get(t.id)!, t.entryId)!)]));
  const corrections = [...ended].flatMap(([id, w]) => structuredClone((w.timerCorrections ?? []).filter(c => c.runId === id)));
  const key = (t: Live) => t.run?.id ?? `${t.taskId}\n${t.startedAt}`, before = new Set((base.timerTerminals ?? []).map(t => t.id));
  const going = [...new Map([l.timer, r.timer].filter((t): t is Live => !!t && !(t.run && ended.has(t.run.id))).map(t => [key(t), t])).values()];
  // When a copy with no timer stopped one since the base: the latest end of the runs it ended since.
  const stops = [l, r].filter(w => !w.timer).map(w => Math.max(-1, ...(w.timerTerminals ?? []).filter(t => !before.has(t.id)).map(t => end(w, t)))).filter(at => at >= 0);
  // A discarded run tracked no time, so it is no switch to another task.
  const since = (w: Workspace) => (w.timerTerminals ?? []).filter(t => !before.has(t.id) && t.kind !== 'discarded');
  const begun = [l, r].flatMap(w => since(w).map(t => t.start));
  const events = [...going.map(t => t.startedAt), ...stops, ...begun].sort((a, b) => a - b), last = events.at(-1);
  const runs = [...going].sort((a, b) => a.startedAt - b.startedAt || (key(a) < key(b) ? -1 : 1)), winner = runs.at(-1);
  let timer = winner && winner.startedAt === last && !stops.some(at => at > winner.startedAt) ? winner : null;
  // One timer per account: a run on the same task begun earlier, with nothing tracked between the two starts (no other run
  // begun, stopped or still going there), is the same work timed twice, so the earlier start stands and the later run is
  // set aside unrecorded (discarded), its time inside the earlier run's.
  const tracked = [l, r].flatMap(w => since(w).map(t => [t.start, Math.max(t.start, end(w, t))] as const));
  const earlier = timer && runs.find(t => t !== timer && t.taskId === timer!.taskId && t.startedAt <= timer!.startedAt && !tracked.some(([s, e]) => s < timer!.startedAt && e > t.startedAt));
  const absorbed = earlier ? timer : null;
  if (earlier) timer = earlier;
  const added: Workspace['entries'] = [], floor = newest(base, now);
  for (const t of runs) {
    if (t === timer) continue;
    if (t === absorbed) { if (t.run) terminals.push({ ...t.run, taskId: t.taskId, start: t.startedAt, end: null, entryId: null, kind: 'discarded' }); continue; }
    const next = Math.min(events.find(e => e > t.startedAt) ?? t.startedAt, takenAt(base, [...l.entries, ...r.entries], t, now) ?? Infinity);
    // Never past now, as from a clock that is ahead, nor counted at all from one that is far behind.
    const at = t.startedAt < floor - DAY && base.timer?.run?.id !== t.run?.id ? t.startedAt : Math.max(t.startedAt, Math.min(next, now));
    if (t.run) {
      const [entry, terminal] = endRun({ ...t, run: t.run }, at);
      entries.set(entry.id, entry); terminals.push(terminal);
    } else added.push({ id: `timer:${t.taskId}:${t.startedAt}`, taskId: t.taskId, start: t.startedAt, end: at, ...t.source ? { source: t.source } : {} });
  }
  terminals.sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1));
  // A handoff stands where the runs it joins still meet as it says (timer-run-schema.ts), one from each run.
  const meets = (h: NonNullable<Workspace['timerHandoffs']>[number]) => { const from = terminals.find(t => t.id === h.fromRunId), to = terminals.find(t => t.id === h.toRunId); return from?.kind === 'stopped' && from.end === h.at && (to ? to.start === h.at : timer?.run?.id === h.toRunId && timer.startedAt === h.at); };
  const handoffs = [...new Map([...r.timerHandoffs ?? [], ...l.timerHandoffs ?? []].filter(meets).map(h => [h.fromRunId, h])).values()].filter((h, i, all) => all.findIndex(x => x.toRunId === h.toRunId) === i).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const made = (w: Workspace): Workspace => {
    const out = structuredClone(w);
    out.timer = structuredClone(timer);
    for (const [field, list] of [['timerTerminals', terminals], ['timerHandoffs', handoffs], ['timerCorrections', corrections]] as const) if (list.length) (out as Record<string, unknown>)[field] = structuredClone(list); else delete out[field];
    out.entries = out.entries.map(e => entries.get(e.id) ? structuredClone(entries.get(e.id)!) : e);
    for (const e of [...entries.values(), ...added]) if (!out.entries.some(x => x.id === e.id)) out.entries.push(structuredClone(e));
    if (workspaceFeatures(out).length) declareFeatures(out);
    return out;
  };
  const [ml, mr] = [made(l), made(r)];
  if (!same(l.timer, r.timer) || !same(history(l), history(ml))) note('workspace', 'timer', undefined, timer, same(timer, l.timer) ? r.timer : l.timer, same(timer, l.timer) ? 'l' : 'r');
  return [ml, mr];
}
// A copy both devices may stand on when none is known to be their last common one: what the two hold alike, record by
// record, and this device's settings. Nothing either copy holds reads as deleted on the other, so a merge on it keeps
// every task, message, time entry and draft of both; what both hold differently settles as any collision does.
export function unionBase(local: Workspace, remote: Workspace): Workspace {
  const out = structuredClone(local) as Record<string, unknown>;
  for (const [field, rule] of Object.entries(rules) as [keyof Workspace, Rule][]) {
    if (typeof rule !== 'object' || !('key' in rule)) continue;
    const mine = new Map(((local[field] ?? []) as Row[]).map(x => [x[rule.key], x])), alike = ((remote[field] ?? []) as Row[]).filter(x => same(mine.get(x[rule.key]), x));
    if (alike.length || local[field] !== undefined) out[field] = structuredClone(alike); else delete out[field];
  }
  return out as Workspace;
}
const BY_MESSAGE = 'message\n';
function archiveByMessage(w: Workspace, base: Workspace): Workspace['nativeConversationVisibility'] {
  const v = w.nativeConversationVisibility;
  if (!v) return v;
  const on = new Map([...base.messages ?? [], ...w.messages ?? []].map(m => [m.id, m.taskId]));
  return { ...v, archived: Object.fromEntries(Object.entries(v.archived).map(([k, hash]) => { const i = k.indexOf(':'), id = k.slice(i + 1); return [on.get(id) === k.slice(0, i) ? BY_MESSAGE + id : k, hash]; })) };
}
// Under `settled`, the Mac app's archive merges mark by mark: a mark either device set or cleared stands, and one both
// changed differently settles by `later`, as any field does.
type Archive = NonNullable<Workspace['nativeConversationVisibility']>;
function settleArchive(b: Archive | undefined, l: Archive | undefined, r: Archive | undefined): Archive | undefined {
  if (!l || !r) return l ?? r;
  const archived: Record<string, string> = {};
  for (const k of new Set([...Object.keys(l.archived), ...Object.keys(r.archived)])) {
    const kept = pick(b?.archived[k], l.archived[k], r.archived[k]) ?? { value: (later(l.archived[k], r.archived[k]) === 'l' ? l : r).archived[k] };
    if (kept.value !== undefined) archived[k] = kept.value as string;
  }
  return { ...l, basis: (pick(b?.basis, l.basis, r.basis)?.value ?? l.basis) as Archive['basis'], archived };
}
function archiveByTask(v: NonNullable<Workspace['nativeConversationVisibility']>, messages: readonly Message[] = []): NonNullable<Workspace['nativeConversationVisibility']> {
  const on = new Map(messages.map(m => [m.id, m.taskId]));
  return { ...v, archived: Object.fromEntries(Object.entries(v.archived).map(([k, hash]) => { if (!k.startsWith(BY_MESSAGE)) return [k, hash]; const id = k.slice(BY_MESSAGE.length); return [`${on.get(id)}:${id}`, hash]; })) };
}
function follow(base: Workspace, sides: readonly Workspace[], out: Record<string, unknown>): void {
  if (!out.messages) return;
  const was = new Set((base.messages ?? []).map(m => m.id)), wrote = sides.map(w => new Map((w.messages ?? []).map(m => [m.id, m]))), at = new Map<string, Message>();
  out.messages = (out.messages as Message[]).map(m => {
    const above = m.replyTo === null ? undefined : at.get(m.replyTo);
    let row = m;
    if (!was.has(m.id) && above && above.taskId !== m.taskId && wrote.find(s => s.get(m.id)?.taskId === m.taskId)?.get(above.id)?.taskId === m.taskId) {
      row = { ...m, taskId: above.taskId };
      if (row.movedFrom?.taskId === row.taskId) { if (above.movedFrom) row.movedFrom = above.movedFrom; else delete row.movedFrom; }
    }
    at.set(m.id, row);
    return row;
  });
  if (out.threadsDone) out.threadsDone = (out.threadsDone as ThreadDone[]).flatMap(d => { const root = at.get(d.rootId); return !root ? [d] : !startsConversation(root, at) ? [] : root.taskId === d.taskId ? [d] : [{ ...d, taskId: root.taskId }]; });
}
function latest({ latest: key, rank = () => 0 }: Latest, l: Row[] = [], r: Row[] = []): Row[] {
  const kept = new Map<string, Row>();
  for (const row of [...l, ...r]) { const k = key(row), was = kept.get(k), d = was && rank(row) - rank(was); if (!was || d! > 0 || d === 0 && ((row.at as number) > (was.at as number) || row.at === was.at && JSON.stringify(row) > JSON.stringify(was))) kept.set(k, row); }
  return [...kept.values()];
}
// The records a choice between whole copies keeps or removes, by the field that names each.
export type Kind = 'tasks' | 'messages' | 'entries' | 'taskOperations' | 'archiveOperations' | 'drafts' | 'editDrafts' | 'threadsDone';
const KEYS: Record<Kind, string> = { tasks: 'id', messages: 'id', entries: 'id', taskOperations: 'id', archiveOperations: 'id', drafts: 'taskId', editDrafts: 'messageId', threadsDone: 'rootId' };
const KINDS = Object.keys(KEYS) as Kind[];
const listOf = (w: Workspace, k: Kind) => (w[k] ?? []) as Row[];
// The records `from` holds that none of `known` does: added on that device since.
function additions(known: readonly Workspace[], from: Workspace): Record<Kind, Row[]> {
  return Object.fromEntries(KINDS.map(k => { const had = new Set(known.flatMap(w => listOf(w, k).map(r => r[KEYS[k]]))); return [k, listOf(from, k).filter(r => !had.has(r[KEYS[k]]))]; })) as Record<Kind, Row[]>;
}
// How many of `from`'s additions (records none of `known` nor `into` holds) `result` lacks, by kind.
export function left(known: readonly Workspace[], into: Workspace, from: Workspace, result: Workspace): Record<Kind, number> {
  const added = additions([...known, into], from);
  return Object.fromEntries(KINDS.map(k => { const kept = new Set(listOf(result, k).map(r => r[KEYS[k]])); return [k, added[k].filter(r => !kept.has(r[KEYS[k]])).length]; })) as Record<Kind, number>;
}
// Where the copies cannot merge, `into` with `from`'s additions since `base` (records none of `base`, `sent` nor `into`
// holds), so a choice of `into` drops none of them where it can keep them; what stays out, left counts. When in doubt a
// record stays out: the copy must be one the app and the merge would accept. Null when even the tasks and messages alone
// do not make a valid copy; `into` itself when there is nothing to add.
// - What a task or message uses that `into` lacks comes with it from `from`: a subtask whose parent `into` deleted brings
//   the parent back, as does a message on a task `into` deleted.
// - An occurrence of a repeat comes only when its series is new (none of `base`, `sent` and `into` has a task of it), or
//   with `from`'s ticks of that series (followed, below), all of its occurrences or none. A series that moved on here may
//   have lost that occurrence to a tick or an undo on another device, which only the ticks can tell. `restoring`, a
//   deliberate Restore of a backup, asks for it by name: it comes back wherever repeatClash allows.
// - Side records, tried in tiers and left out if the copy is then not valid, so they never stop the tasks and messages:
//   - `from`'s history (ticks, archives) on tasks `into` left as `base` had them, which take `from`'s version with it:
//     a task is followed only when every such record on it can be, and not when `into`'s timer runs on it or below it;
//     a repeat only when `into` left every task of its series alone; and the ticks only when the merge itself would
//     take them onto `into` (no clash, a valid copy), given `into`'s timer, timer history and settings on all three
//     copies; history on carried tasks comes with them;
//   - time entries whose task is in the copy, a timer's with its stop and corrections, unless `into` stopped or still
//     runs that run, or a run handed over from one it did; an older build's entry, with no run, unless `into` holds or
//     runs one on that task from that start, or `base` ran one there;
//   - drafts and done marks with the task or message they are about.
// An occurrence `into` cannot hold beside its own: it has that one under another id, or another one of the repeat open
// (repeats.ts validateRepeatSeries).
export const repeatClash = (into: Workspace, t: Task): boolean => into.tasks.some(x => x.repeat !== undefined && x.repeat.series === t.repeat?.series &&
  (x.repeat.index === t.repeat.index || [x, t].every(y => y.state === 'open' || y.state === 'blocked')));
function withDevices(into: Workspace, from: Workspace): Workspace {
  const fields = (['unlinkedDevices', 'deviceKinds', 'places'] as const).filter(f => from[f]?.length);
  if (!fields.length) return into;
  const w = structuredClone(into) as Record<string, unknown>;
  for (const f of fields) w[f] = latest(rules[f] as Latest, into[f] as Row[] | undefined, from[f] as Row[]);
  if (fields.every(f => same(w[f], into[f]))) return into;
  declareFeatures(w as Workspace);
  return validate(w as Workspace);
}
export function withAdditions(base: Workspace, sent: Workspace | undefined, kept: Workspace, from: Workspace, restoring = false): Workspace | null {
  // A diary private on either device stays so; a backup's own choice is not asked.
  const into = withDevices(restoring || !from.diary || from.diary.readable ? kept : keepPrivate(from, kept), from), added = additions([base, ...sent ? [sent] : [], into], from);
  if (KINDS.every(k => !added[k].length)) return into;
  const rows = new Map([...from.tasks, ...from.messages ?? []].map((x): [string, Row] => [x.id, x])), theirs = new Map(from.tasks.map(t => [t.id, t]));
  const here = new Set([...into.tasks, ...into.messages ?? []].map(x => x.id)), uses = (r: Row) => names(r).filter(id => rows.has(id) || here.has(id));
  const was = new Map(base.tasks.map(t => [t.id, t])), mine = new Map(into.tasks.map(t => [t.id, t]));
  const seriesOf = (w: Workspace, s: string) => w.tasks.filter(t => t.repeat?.series === s).sort((a, b) => a.id < b.id ? -1 : 1);
  // The ticks `into` may follow, by the tasks they touch.
  const history = [...added.taskOperations, ...added.archiveOperations], touched = (op: Row) => uses(op).filter(id => theirs.has(id));
  // The task whose timer runs here, and every task above it in either copy, keep this copy's version: a timer runs on an
  // open task, in a branch neither closed nor archived.
  const timing = new Set<string>();
  for (const tree of [mine, theirs]) for (let id = into.timer?.taskId ?? null, n = 0; id !== null && n <= tree.size; id = tree.get(id)?.parent ?? null, n++) timing.add(id);
  const out = new Set(history.filter(op => !touched(op).length || touched(op).some(id => !mine.has(id) || !same(mine.get(id), was.get(id)) || timing.has(id))).flatMap(touched));
  const repeats = new Set<string>(), seriesAt = (id: string) => theirs.get(id)?.repeat?.series ?? mine.get(id)?.repeat?.series;
  // `out` only grows, within the tasks the history touches and `into`'s, so the loop ends once a pass adds none.
  for (let size = -1; size !== out.size;) {
    size = out.size;
    for (const op of history) if (touched(op).some(id => out.has(id))) touched(op).forEach(id => out.add(id));
    for (const s of new Set(history.flatMap(touched).filter(id => !out.has(id)).map(seriesAt).filter(x => x !== undefined)))
      if (!same(seriesOf(into, s), seriesOf(base, s)) || seriesOf(into, s).some(t => out.has(t.id)))
        for (const id of [...seriesOf(into, s).map(t => t.id), ...history.flatMap(touched).filter(id => seriesAt(id) === s)]) out.add(id);
  }
  let followable = history.filter(op => touched(op).length > 0 && touched(op).every(id => !out.has(id)));
  for (const op of followable) for (const id of touched(op)) { const s = seriesAt(id); if (s) repeats.add(s); }
  // The merge's own test: `into` and `base` with only those ticks (and their series' new occurrences), as another
  // device's change, merge cleanly. The fields the merge needs alike on all three (a timer, its history, settings) are
  // `into`'s on all three, so the trial judges only the ticks.
  if (followable.length) {
    const trial = (w: Workspace): Workspace => {
      const x = structuredClone(w) as Record<string, unknown>;
      for (const [f, rule] of Object.entries(rules)) if (rule === 'idle') x[f] = null; else if (rule === 'same' || rule === 'either') { if (into[f as keyof Workspace] === undefined) delete x[f]; else x[f] = structuredClone(into[f as keyof Workspace]); }
      return x as Workspace;
    };
    const ticked = trial(base), copy = ticked as Record<string, unknown>;
    for (const id of new Set(followable.flatMap(touched))) ticked.tasks[ticked.tasks.findIndex(t => t.id === id)] = structuredClone(theirs.get(id)!);
    ticked.tasks.push(...structuredClone(added.tasks.filter(t => (t as Task).repeat && repeats.has((t as Task).repeat!.series)) as Task[]));
    for (const k of ['taskOperations', 'archiveOperations'] as const) { const mineK = listOf(ticked, k), more = followable.filter(op => listOf(from, k).includes(op)); if (more.length) copy[k] = [...mineK, ...structuredClone(more)]; }
    if (workspaceFeatures(ticked).length) declareFeatures(ticked);
    if (!('workspace' in mergeWorkspaces(trial(base), trial(into), ticked))) { followable = []; repeats.clear(); }
  }
  const fresh = (s: string) => !seriesOf(base, s).length && !seriesOf(into, s).length && !(sent && seriesOf(sent, s).length);
  // Runs `into` stopped or still runs, and those handed over from one of them, whose time it already holds.
  const timed = new Set([...(into.timerTerminals ?? []).map(t => t.id), ...into.timer?.run ? [into.timer.run.id] : []]);
  for (let more = true; more;) { more = false; for (const h of from.timerHandoffs ?? []) if (timed.has(h.fromRunId) && !timed.has(h.toRunId)) { timed.add(h.toRunId); more = true; } }
  const plain = [...into.entries.filter(e => !e.timerRun), ...into.timer && !into.timer.run ? [{ taskId: into.timer.taskId, start: into.timer.startedAt }] : [], ...base.timer && !base.timer.run ? [{ taskId: base.timer.taskId, start: base.timer.startedAt }] : []];
  const unseen = (e: Entry) => e.timerRun ? !timed.has(e.timerRun.id) && !!from.timerTerminals?.some(t => t.id === e.timerRun!.id && t.kind === 'stopped') : !plain.some(x => x.taskId === e.taskId && x.start === e.start);
  // side: the side records; ticks: with them, the followed history.
  const build = (side: boolean, ticks: boolean): Workspace | null => {
    const w = structuredClone(into), copy = w as Record<string, unknown>, followed = ticks ? followable : [], series = ticks ? repeats : new Set<string>();
    for (const id of new Set(followed.flatMap(touched))) w.tasks[w.tasks.findIndex(t => t.id === id)] = structuredClone(theirs.get(id)!);
    const take = new Set<string>(), todo = [...added.tasks, ...added.messages].map(x => x.id as string);
    for (let k = todo.pop(); k !== undefined; k = todo.pop()) if (!take.has(k)) { take.add(k); todo.push(...names(rows.get(k)).filter(id => rows.has(id) && !here.has(id))); }
    for (const t of from.tasks) if (take.has(t.id) && t.repeat && !fresh(t.repeat.series) && !series.has(t.repeat.series) && !(restoring && !repeatClash(into, t))) take.delete(t.id);
    for (let more = true; more;) { more = false; for (const k of take) if (names(rows.get(k)).some(id => rows.has(id) && !here.has(id) && !take.has(id))) { take.delete(k); more = true; } }
    // A followed series comes whole, or the ticks do not come.
    if (added.tasks.some(t => (t as Task).repeat && series.has((t as Task).repeat!.series) && !take.has(t.id as string))) return null;
    const result = new Set([...here, ...take]);
    for (const k of KINDS) {
      const fits = k === 'tasks' || k === 'messages' ? (r: Row) => take.has(r.id as string)
        : !side ? () => false
        : k === 'entries' ? (r: Row) => uses(r).every(id => result.has(id)) && unseen(r as Entry)
        : k === 'taskOperations' || k === 'archiveOperations' ? (r: Row) => followed.includes(r) || uses(r).every(id => take.has(id))
        : (r: Row) => take.has(r[KEYS[k]] as string) && uses(r).every(id => result.has(id));
      const kept = (k === 'tasks' || k === 'messages' ? listOf(from, k) : added[k]).filter(fits);
      if (kept.length) copy[k] = [...listOf(w, k), ...structuredClone(kept)];
    }
    const runs = new Set((copy.entries as Entry[]).filter(e => e.timerRun && !timed.has(e.timerRun.id)).map(e => e.timerRun!.id));
    if (runs.size) {
      w.timerTerminals = [...w.timerTerminals ?? [], ...structuredClone(from.timerTerminals!.filter(t => runs.has(t.id)))];
      const corrections = (from.timerCorrections ?? []).filter(c => runs.has(c.runId));
      if (corrections.length) w.timerCorrections = [...w.timerCorrections ?? [], ...structuredClone(corrections)];
    }
    // Version 2 needs at least one declared feature, so a copy that needs none stays as it was.
    if (workspaceFeatures(w).length) declareFeatures(w);
    try { return validate(w); } catch { return null; }
  };
  return build(true, true) ?? build(true, false) ?? build(false, false);
}
