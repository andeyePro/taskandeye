import { SOURCE_COMMIT, VERSION } from '../build-profile';
import { HostedApiError, HostedFlowError } from './errors';

const CHECKS: readonly (readonly [RegExp, string])[] = [
  [/does not know the workspace field/, 'unknown_field'], [/share one key/, 'duplicate_records'], [/[Nn]ative/, 'mac_import'],
  [/requirements|feature declaration|schema version|compatibility/, 'features'], [/not a supported Task&I workspace/, 'workspace_format'],
  [/[Tt]imer/, 'timer'], [/edit times/, 'edit_times'], [/time entry|time log|Time&I|tracking choice/, 'time_entries'], [/contains a cycle/, 'task_loop'],
  [/missing or invalid context|dependenc/, 'task_links'], [/duplicate task data|task draft/i, 'tasks'], [/task history|[Cc]ompletion/, 'task_history'],
  [/archive/i, 'archive'], [/done conversations/, 'done_marks'], [/edit draft/, 'message_edits'], [/draft/, 'drafts'], [/image|photo/i, 'images'],
  [/message|reply|conversation/i, 'messages'], [/repeat/i, 'repeats'], [/estimate/i, 'estimates'], [/importance/i, 'priorities'], [/parent review/, 'parent_reviews'],
  [/permission|agent|reviewer/i, 'agents'], [/participant|read mark/i, 'people'], [/device|place/i, 'devices'], [/energy/i, 'energy'], [/focus/i, 'focus'],
  [/date|UTC|planning/, 'dates'], [/[Mm]etadata|[Tt]ags|node label/, 'task_details'],
];
const SYNC: readonly (readonly [RegExp, string])[] = [
  [/older revision/, 'service_behind'], [/receipt did not match|Invalid operation receipt/, 'receipt'], [/Invalid sync version/, 'sync_version'],
  [/different workspace/, 'other_workspace'], [/Sync account changed/, 'other_account'], [/pending operation changed/, 'pending_changed'],
];
const SERVICE = ['stale_epoch', 'stale_ark_version', 'operation_reused', 'receipt_collision', 'base_gone', 'too_large', 'device_not_enrolled', 'device_not_caller', 'device_required', 'bad_signature', 'keyring', 'not_found', 'malformed_response', 'reload'];
const FLOW = ['directory_untrusted', 'keyring_stale', 'ark_unchained', 'other_account', 'non_integer_number', 'doc_rejected', 'device_unlock_failed', 'no_device_key'];
const NAMED = ['not_merged', 'merged_on_own_copy', 'merged_whole_copies', 'merged_additions_only', 'update_required', 'service_refused', 'other'];
const RULES: readonly string[] = [...new Set([...CHECKS.map(([, r]) => `invalid_${r}`), ...SYNC.map(([, r]) => r), ...SERVICE, ...FLOW, ...NAMED])].sort();
export const KINDS = ['archiveOperations', 'drafts', 'editDrafts', 'entries', 'messages', 'taskOperations', 'tasks', 'threadsDone', 'timerTerminals'] as const;
export type ProblemReport = { build: string; counts: Record<typeof KINDS[number], number>; rule: string; v: 1; version: string };

const named = (list: readonly (readonly [RegExp, string])[], text: string): string | undefined => list.find(([words]) => words.test(text))?.[1];
export const brokenRule = (text: string, none = 'other'): string => { const r = named(CHECKS, text); return r ? `invalid_${r}` : none; };
export function ruleOf(e: unknown): string {
  const cause = (e as { cause?: unknown } | null)?.cause, api = e instanceof HostedApiError ? e : cause instanceof HostedApiError ? cause : null;
  if (api) return SERVICE.includes(api.reason) ? api.reason : 'service_refused';
  if (e instanceof HostedFlowError) return FLOW.includes(e.code) ? e.code : 'other';
  const text = String((e as Error | null)?.message ?? '');
  return named(SYNC, text) ?? brokenRule(text);
}
function problemReport(rule: string, workspace: unknown, version = VERSION, build = SOURCE_COMMIT): ProblemReport {
  const w = (workspace ?? {}) as Record<string, unknown>;
  const counts = Object.fromEntries(KINDS.map(k => [k, Array.isArray(w[k]) ? Math.min((w[k] as unknown[]).length, 1_000_000) : 0])) as ProblemReport['counts'];
  return { build: /^[0-9a-f]{40}$/.test(build) ? build.slice(0, 12) : '', counts, rule: RULES.includes(rule) ? rule : 'other', v: 1, version: /^\d{1,4}(\.\d{1,4}){0,2}/.exec(version)?.[0] ?? '' };
}

const KEY = 'taskandeye-problem-reports-v1', WAITING = 10;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
type Kept = { on?: true; days: Record<string, number>; waiting: ProblemReport[] };
function load(storage: Store): Kept {
  try { const k = JSON.parse(storage.getItem(KEY) ?? '{}'); return { ...(k?.on === true ? { on: true as const } : {}), days: k?.days ?? {}, waiting: Array.isArray(k?.waiting) ? k.waiting : [] }; } catch { return { days: {}, waiting: [] }; }
}
const save = (storage: Store, kept: Kept): boolean => { try { storage.setItem(KEY, JSON.stringify(kept)); return true; } catch { return false; } };
export const reportsOn = (storage: Store = localStorage): boolean => load(storage).on === true;
export const setReports = (on: boolean, storage: Store = localStorage): boolean => save(storage, { ...(on ? { on: true as const } : {}), days: load(storage).days, waiting: [] });
export function noteProblem(rule: string, workspace: unknown, now = Date.now(), storage: Store = localStorage): boolean {
  const kept = load(storage), report = problemReport(rule, workspace), day = Math.floor(now / 86_400_000);
  if (!kept.on || kept.days[report.rule] === day || kept.waiting.length >= WAITING) return false;
  return save(storage, { ...kept, days: { ...kept.days, [report.rule]: day }, waiting: [...kept.waiting, report] });
}
let sending = false;
export async function sendReports(post: (report: ProblemReport) => Promise<unknown>, storage: Store = localStorage): Promise<void> {
  if (sending || !reportsOn(storage)) return;
  sending = true;
  try {
    for (let next = load(storage).waiting[0]; next; next = load(storage).waiting[0]) {
      try { await post(next); } catch (e) { if (!(e instanceof HostedApiError) || e.status >= 500) return; }
      const kept = load(storage);
      if (!save(storage, { ...kept, waiting: kept.waiting.slice(1) })) return;
    }
  } finally { sending = false; }
}
