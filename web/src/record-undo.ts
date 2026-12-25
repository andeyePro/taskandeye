import { dismissAwaiting } from './awaiting';
import { deleteMessage, editDraftFor, messageDeleted, messageRevision, messageText } from './conversation';
import { focusRoots, withoutFocusTasks, type Focus } from './focus';
import { MAX_MESSAGE_IMAGES } from './message-images';
import { mergedInto } from './merged-into';
import { validate, declareFeatures, workspaceFeatures, type Entry, type Message, type MessageDraft, type MessageEditDraft, type Workspace } from './model';
import { equalRecord as same } from './storage';
import { AGAIN, besideTime, deletedToo, nextTurn, pieces, putBeside, runsOf, tellDeleted, uncounted, type Run } from './task-undelete';
import { applyLinkEdit, effectiveLinkState, previewLinkEdit, type LinkRequest } from './web-links';

type Link = Omit<Extract<LinkRequest, { from: string }>, 'kind' | 'id'>;
export type Kept = { turn: number } & (
  | { kind: 'message'; was: Message; left: Message; edit?: MessageEditDraft }
  // An edit of a message, and a message not sent, discarded with what was typed in it.
  | { kind: 'edit'; was: MessageEditDraft }
  | { kind: 'draft'; was: MessageDraft }
  | { kind: 'time'; was: Entry; left: Entry | null; near: Run; beside: Entry[]; put?: Entry[] }
  | { kind: 'focus'; was: Focus }
  | { kind: 'awaiting'; message: string }
  | { kind: 'link'; was: Link });

const find = (w: Workspace, id: string) => w.messages?.find(m => m.id === id);
export function messageKept(before: Workspace, after: Workspace, id: string): Kept[] {
  const was = find(before, id), left = find(after, id), edit = editDraftFor(before, id);
  return was && left && !same(was, left) ? structuredClone([{ kind: 'message', turn: nextTurn(), was, left, ...edit ? { edit } : {} }]) as Kept[] : [];
}
// typed: what was in the box, which may be ahead of the draft saved.
export function editKept(before: Workspace, id: string, typed?: string): Kept[] {
  const m = find(before, id), was = editDraftFor(before, id), text = typed ?? was?.text;
  if (!m || text === undefined || !text.trim() || text === messageText(m)) return [];
  return [structuredClone({ kind: 'edit', turn: nextTurn(), was: { ...was ?? { messageId: id, expectedRevision: messageRevision(m), expectedText: messageText(m) }, text } })];
}
// The most that was in an unsent message as it was typed, while what is left is part of it. Given back once the box is empty: that is
// what Undo brings back. `draft`: its id, as the next message starts again.
const most = new Map<string, { draft: string | undefined; text: string }>();
export function mostTyped(box: string, draft: string | undefined, text: string): string {
  const was = most.get(box), kept = was && (was.draft === undefined || was.draft === draft) && was.text.includes(text) ? was.text : text;
  most.set(box, { draft, text: kept });
  return text.trim() ? '' : kept;
}
export function draftKept(before: Workspace, after: Workspace, task: string, typed = ''): Kept[] {
  const was = before.drafts?.find(d => d.taskId === task), now = after.drafts?.find(d => d.taskId === task), text = typed || was?.text || '';
  const images = (was?.images ?? []).filter(i => !now?.images?.some(x => x.sha256 === i.sha256)), words = text.trim() && !now?.text.trim() && !before.messages?.some(m => m.taskId === task && messageText(m) === text);
  if (!words && !images.length || was && after.messages?.some(m => m.id === was.id)) return [];
  const { images: _, ...rest } = was ?? { id: now?.id ?? crypto.randomUUID(), taskId: task, replyTo: null };
  return [structuredClone({ kind: 'draft', turn: nextTurn(), was: { ...rest, text: words ? text : '', ...images.length ? { images } : {} } as MessageDraft })];
}
export function timeKept(before: Workspace, after: Workspace): Kept[] {
  const now = new Map(after.entries.map(e => [e.id, e])), taken = new Set(before.entries.filter(e => !same(now.get(e.id), e)).map(e => e.id));
  tellDeleted('entries', [...taken].filter(id => !now.has(id)));
  const turn = nextTurn();
  return structuredClone(runsOf(before.entries, e => e.id, e => taken.has(e.id)).flatMap(run => (run.rows as unknown as Entry[]).map((was): Kept => (
    { kind: 'time', turn, was, left: now.get(was.id) ?? null, near: run, beside: besideTime(before.entries.filter(e => !taken.has(e.id)), [was]) }))));
}
export const focusKept = (before: Workspace): Kept[] => before.focus ? [structuredClone({ kind: 'focus', turn: nextTurn(), was: before.focus })] : [];
export const awaitingKept = (message: string): Kept[] => [{ kind: 'awaiting', turn: nextTurn(), message }];
export function linkKept(before: Workspace, id: string): Kept[] {
  const r = links(before)[id];
  return r ? [{ kind: 'link', turn: nextTurn(), was: { from: r.from, to: r.to, type: r.type, lag: r.lag, blocking: r.blocking, note: r.note ?? null } }] : [];
}
const links = (w: Workspace): Record<string, Omit<Link, 'note'> & { note?: string | null }> => w.linkEdits ? effectiveLinkState(w).snapshot.links : w.nativeLinks?.links ?? {};

const both = (older: string, newer: string): string => !newer.trim() || older.includes(newer) ? older : newer.includes(older) ? newer : `${older}\n\n${newer}`;
const DELETED_TOO = 'It was deleted on another device too, so it stays deleted.', NO_TASK = 'The task it was on is gone.';

// Each changes `w`. True where something went back, a sentence where it could not, false where there was nothing to do.
function putBack(w: Workspace, k: Kept, at: number): true | false | string {
  if (k.kind === 'message') {
    const m = find(w, k.was.id);
    if (!m) return NO_TASK;
    if (!messageDeleted(m) && m.withdrawnAt === undefined) return false;
    if (m.withdrawnAt !== k.left.withdrawnAt || deletedToo('messages', m.id, k.turn)) return DELETED_TOO;
    // Where it was moved to, or who it is for now, stays.
    for (const f of ['text', 'images', 'revisions', 'archivedRevision', 'withdrawnAt'] as const) if (k.was[f] === undefined) delete m[f]; else Object.assign(m, { [f]: structuredClone(k.was[f]) });
    if (k.edit && !editDraftFor(w, m.id)) w.editDrafts = [...w.editDrafts ?? [], structuredClone(k.edit)];
    return true;
  }
  if (k.kind === 'edit') {
    const m = find(w, k.was.messageId), now = editDraftFor(w, k.was.messageId);
    if (!m || m.withdrawnAt !== undefined) return 'The message it was an edit of is gone.';
    if (now?.text.includes(k.was.text)) return false;
    if (now) { now.text = now.text === messageText(m) ? k.was.text : both(k.was.text, now.text); return true; }
    const known = [m.id, ...(m.revisions ?? []).map(r => r.id)].includes(k.was.expectedRevision);
    w.editDrafts = [...w.editDrafts ?? [], { ...structuredClone(k.was), ...known ? {} : { expectedRevision: messageRevision(m), expectedText: messageText(m) } }];
    return true;
  }
  if (k.kind === 'draft') {
    const task = mergedInto(w, k.was.taskId), now = w.drafts?.find(d => d.taskId === task);
    if (!w.tasks.some(t => t.id === task)) return NO_TASK;
    if (now) {
      const text = both(k.was.text, now.text), images = [...now.images ?? [], ...(k.was.images ?? []).filter(i => !now.images?.some(x => x.sha256 === i.sha256))].slice(0, MAX_MESSAGE_IMAGES);
      if (text === now.text && images.length === (now.images?.length ?? 0)) return false;
      now.text = text; if (images.length) now.images = structuredClone(images);
      return true;
    }
    const taken = new Set((w.messages ?? []).flatMap(m => [m.id, ...(m.revisions ?? []).map(r => r.id)])), to = k.was.replyTo === null ? undefined : find(w, k.was.replyTo), d = structuredClone(k.was);
    d.taskId = task; if (taken.has(d.id) || w.drafts?.some(x => x.id === d.id)) d.id = crypto.randomUUID();
    if (!to || to.taskId !== task && to.movedFrom === undefined) { d.replyTo = null; delete d.replyRevision; }
    w.drafts = [...w.drafts ?? [], d];
    return true;
  }
  if (k.kind === 'time') return timeBack(w, k, at);
  if (k.kind === 'focus') {
    if (w.focus) return false;
    if (k.was.until !== undefined && k.was.until <= at) return 'Its time is over.';
    const here = new Set(w.tasks.filter(t => t.state === 'open' || t.state === 'blocked').map(t => t.id)), f = withoutFocusTasks(structuredClone(k.was), id => !here.has(id));
    if (!f || !focusRoots(f).length) return 'What it was on is finished or gone.';
    w.focus = f; return true;
  }
  if (k.kind === 'awaiting') {
    const n = w.awaitingDismissals?.length ?? 0;
    w.awaitingDismissals = w.awaitingDismissals?.filter(d => d.message !== k.message);
    if (!w.awaitingDismissals) delete w.awaitingDismissals;
    return (w.awaitingDismissals?.length ?? 0) < n;
  }
  if (Object.values(links(w)).some(r => sameLink(r, k.was))) return false;
  if ([k.was.from, k.was.to].some(id => !w.tasks.some(t => t.id === id))) return 'One of its tasks is gone.';
  const next = applyLinkEdit(w, previewLinkEdit(w, { kind: 'set', ...k.was }, at), at);
  if (next) Object.assign(w, next);
  return !!next;
}
const sameLink = (r: { from: string; to: string; type: string }, x: Link): boolean => r.from === x.from && r.to === x.to && r.type === x.type;

// Time deleted goes back less what has been recorded over the same minutes since, so none counts twice.
function timeBack(w: Workspace, k: Extract<Kept, { kind: 'time' }>, at: number): true | false | string {
  const now = w.entries.find(e => e.id === k.was.id), task = mergedInto(w, now?.taskId ?? k.was.taskId), beside = new Map(k.beside.map(e => [e.id, e]));
  if (k.left ? !now || !same([now.start, now.end], [k.left.start, k.left.end]) : !!now) return k.left && !now ? DELETED_TOO : false;
  if (!k.left && deletedToo('entries', k.was.id, k.turn)) return DELETED_TOO;
  if (!w.tasks.some(t => t.id === task)) return NO_TASK;
  const from = k.left ? k.left.end : k.was.start, left = uncounted(w, k.was, from, beside);
  const again = 'That time has been recorded again since, so it is not counted twice.';
  if (!left.length && k.was.end > from) return again;
  if (k.left) {
    const end = left[0]![0] === from ? left[0]![1] : from;
    if (end === from) return again;
    if (now!.timerRun) {
      const limit = w.timerHandoffs?.find(h => h.fromRunId === now!.timerRun!.id)?.at ?? Infinity;
      if (end > limit) return again;
      w.timerCorrections = [...w.timerCorrections ?? [], { id: crypto.randomUUID(), runId: now!.timerRun.id, fromEnd: now!.end, end, at, recoveryId: `undo:${now!.id}` }];
    }
    now!.end = end; k.put = [structuredClone(now!)];
    return end === k.was.end || AGAIN;
  }
  k.put = pieces({ ...k.was, taskId: task }, left);
  const have = new Set(w.entries.map(e => e.id));
  w.entries = putBeside(w.entries, { ...k.near, rows: k.near.rows.flatMap(r => (r as unknown as Entry).id === k.was.id ? k.put! : [r]) as unknown as Run['rows'] }, e => e.id, e => k.put!.some(p => p.id === e.id) && !have.has(e.id));
  return left.length === 1 && left[0]![0] === k.was.start && left[0]![1] === k.was.end || AGAIN;
}

function takeAway(w: Workspace, k: Kept, at: number): boolean {
  if (k.kind === 'message') {
    const m = find(w, k.was.id);
    // Nothing written in it since goes with it.
    if (!m || m.withdrawnAt !== undefined || !same([m.text, m.revisions, m.images], [k.was.text, k.was.revisions, k.was.images])) return false;
    if (messageDeleted(k.left)) deleteMessage(w, m.taskId, m.id, at); else m.withdrawnAt = at;
    w.editDrafts = w.editDrafts?.filter(d => d.messageId !== m.id); if (!w.editDrafts) delete w.editDrafts;
    k.left = structuredClone(m); k.turn = nextTurn();
    return true;
  }
  if (k.kind === 'edit') {
    const n = w.editDrafts?.length ?? 0; w.editDrafts = (w.editDrafts ?? []).filter(d => d.messageId !== k.was.messageId || d.text !== k.was.text);
    return w.editDrafts.length < n;
  }
  if (k.kind === 'draft') {
    const task = mergedInto(w, k.was.taskId), d = w.drafts?.find(d => d.taskId === task), gone = new Set((k.was.images ?? []).map(i => i.sha256));
    if (!d || k.was.text && d.text !== k.was.text) return false;
    if (k.was.text) d.text = '';
    if (d.images) { d.images = d.images.filter(i => !gone.has(i.sha256)); if (!d.images.length) delete d.images; }
    if (!d.text && !d.images && d.replyTo === null) w.drafts = w.drafts!.filter(x => x !== d);
    return true;
  }
  if (k.kind === 'time') {
    const put = k.put ?? [], here = new Map(w.entries.map(e => [e.id, e]));
    if (!put.length || !put.every(p => { const e = here.get(p.id); return e && e.start === p.start && e.end === p.end; })) return false;
    if (k.left) {
      const e = here.get(k.was.id)!;
      if (e.timerRun) w.timerCorrections = [...w.timerCorrections ?? [], { id: crypto.randomUUID(), runId: e.timerRun.id, fromEnd: e.end, end: k.left.end, at, recoveryId: `undo:${e.id}` }];
      e.end = k.left.end;
    } else w.entries = w.entries.filter(e => !put.some(p => p.id === e.id));
    k.turn = nextTurn();
    return true;
  }
  if (k.kind === 'focus') { if (!same(w.focus, k.was)) return false; delete w.focus; return true; }
  if (k.kind === 'awaiting') return dismissAwaiting(w, k.message, at);
  const id = Object.entries(links(w)).find(([, r]) => sameLink(r, k.was))?.[0], next = id && applyLinkEdit(w, previewLinkEdit(w, { kind: 'remove', id }, at), at);
  if (next) Object.assign(w, next);
  return !!next;
}

export function applyKept(input: Workspace, kept: readonly Kept[], direction: 'undo' | 'redo', at: number): { workspace: Workspace | null; applied: number; notes: string[] } {
  const w = structuredClone(input), notes = new Set<string>();
  let applied = 0;
  for (const k of kept) {
    const done = direction === 'undo' ? putBack(w, k, at) : takeAway(w, k, at);
    if (typeof done === 'string') notes.add(done);
    if (done === true || done === AGAIN) applied++;
  }
  if (!applied) return { workspace: null, applied, notes: [...notes] };
  if (workspaceFeatures(w).length) declareFeatures(w);
  return { workspace: validate(w), applied, notes: [...notes] };
}
