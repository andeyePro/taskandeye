import { type Workspace, validate } from './model';
import { withoutFocusTasks } from './focus';
import { replyQuote } from './conversation';
import { keepDiary } from './diary';

export function asksBeforeDelete(w: Workspace, roots: readonly string[]): boolean {
  const on = (r: { taskId: string }) => roots.includes(r.taskId);
  return roots.length !== 1 || w.tasks.some(t => t.parent === roots[0]) || w.entries.some(on) || !!w.timer && on(w.timer) || !!w.messages?.some(on);
}
export function deleteTasks(input: Workspace, roots: string | readonly string[]): Workspace {
  // Each task that goes, and the task its time goes to.
  const gone = new Map((typeof roots === 'string' ? [roots] : roots).map(id => [id, input.tasks.find(t => t.id === id)?.parent ?? null]));
  for (let grew = true; grew;) { grew = false; for (const t of input.tasks) if (t.parent !== null && gone.has(t.parent) && !gone.has(t.id)) { gone.set(t.id, gone.get(t.parent)!); grew = true; } }
  const w = structuredClone(input) as Workspace & Record<string, unknown>;
  const moved = <T extends { taskId: string }>(r: T) => { r.taskId = gone.get(r.taskId) ?? r.taskId; };
  w.entries.forEach(moved); w.timerTerminals?.forEach(moved); w.timerHandoffs?.forEach(moved);
  if (w.timer) moved(w.timer);
  keepDiary(w, gone);
  w.tasks = w.tasks.filter(t => !gone.has(t.id));
  for (const t of w.tasks) t.dependencies = t.dependencies.filter(d => !gone.has(d));
  if (w.focus) { const f = withoutFocusTasks(w.focus, id => gone.has(id)); if (f) w.focus = f; else delete w.focus; }
  if (w.timer && gone.has(w.timer.taskId)) w.timer = null;
  if (w.agentAuthority) w.agentAuthority = { ...w.agentAuthority, grants: w.agentAuthority.grants.filter(g => g.root === null || !gone.has(g.root)) };
  if (w.parentReviewQueue) w.parentReviewQueue = w.parentReviewQueue.filter(t => !gone.has(t));
  if (w.taskOperations) w.taskOperations = w.taskOperations.filter(op => !gone.has(op.taskId)).map(op => ({ ...op, changes: op.changes.filter(c => !gone.has(c.taskId)) })).filter(op => op.changes.length);
  for (const [key, value] of Object.entries(w)) if (Array.isArray(value)) w[key] = value.filter(r => !(r !== null && typeof r === 'object' && typeof (r as { taskId?: unknown }).taskId === 'string' && gone.has((r as { taskId: string }).taskId)));
  if (w.timerCorrections) { const runs = new Set((w.timerTerminals ?? []).map(t => t.id)); w.timerCorrections = w.timerCorrections.filter(c => runs.has(c.runId)); }
  const kept = new Set((w.messages ?? []).map(m => m.id)), own = (text: string) => { const q = replyQuote(text); return q && q.body.trim() ? q.body : text; };
  for (const m of w.messages ?? []) if (m.replyTo !== null && !kept.has(m.replyTo) && m.movedFrom === undefined) {
    m.replyTo = null; delete m.replyRevision; m.text = own(m.text);
    for (const r of m.revisions ?? []) r.text = own(r.text);
  }
  if (w.editDrafts) w.editDrafts = w.editDrafts.filter(d => kept.has(d.messageId));
  for (const d of w.drafts ?? []) if (d.replyTo !== null && !kept.has(d.replyTo)) { d.replyTo = null; delete d.replyRevision; }
  try { return validate(w); } catch { throw new Error('This task is linked to records Task&I has to keep, so it can’t be deleted. Abandon it instead.'); }
}
