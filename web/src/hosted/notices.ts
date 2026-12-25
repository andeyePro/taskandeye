import type { LifecycleView, Usage } from './transport';

const day = 86_400_000;
const PURGE_NOTICE_DAYS = [60, 30, 7] as const;
export type PurgeNotice = { date: string; images: number; days: number; stage: (typeof PURGE_NOTICE_DAYS)[number] };

export function purgeNotices(view: LifecycleView, now = Date.now()): PurgeNotice[] {
  const byDate = new Map<string, number>();
  for (const blob of view.blobs) {
    if (blob.state !== 'archived' || !blob.purge_due) continue;
    const due = Date.parse(blob.purge_due);
    if (due - now > PURGE_NOTICE_DAYS[0] * day) continue;
    const date = new Date(due).toISOString().slice(0, 10);
    byDate.set(date, (byDate.get(date) ?? 0) + 1);
  }
  return [...byDate].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, images]) => {
    const days = Math.max(0, Math.ceil((Date.parse(date) + day - now) / day));
    return { date, images, days, stage: [...PURGE_NOTICE_DAYS].reverse().find(d => days <= d) ?? PURGE_NOTICE_DAYS[0] };
  });
}

const WARN_AT = 0.8;
export type UsageLevel = { counter: string; used: number; limit: number; ratio: number; level: 'ok' | 'warning' | 'limit' };
type Of = 'month' | 'agents-month' | 'day' | 'archive' | 'pictures' | 'agents' | 'tasks';
function limitOf(counter: string): Of {
  if (counter.endsWith('_per_day')) return counter.startsWith('archived_') ? 'archive' : 'day';
  if (counter.endsWith('_per_month')) return counter.startsWith('agents_') ? 'agents-month' : 'month';
  return counter.startsWith('blob_') || counter === 'picture_bytes' ? 'pictures' : counter.startsWith('agents_') ? 'agents' : 'tasks';
}
const NAMES: Record<Of, string> = { month: 'This month’s sync', 'agents-month': 'Agents’ monthly allowance', day: 'Today’s extra reading', archive: 'Today’s archived pictures', pictures: 'Picture storage', agents: 'Agent storage', tasks: 'Sync storage' };
const percent = (l: { used: number; limit: number }) => Math.min(100, Math.floor(l.used / l.limit * 100));
export function usageWords(level: Pick<UsageLevel, 'counter' | 'used' | 'limit' | 'level'>): string {
  const of = limitOf(level.counter), timed = of === 'month' || of === 'agents-month' || of === 'day' || of === 'archive';
  return level.level === 'limit' ? `${NAMES[of]} is ${timed ? 'used up' : 'full'}` : `${NAMES[of]} is ${percent(level)}% ${timed ? 'used' : 'full'}`;
}
const renewal = (now: number) => { const d = new Date(now); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }); };
function nearingWords(level: Pick<UsageLevel, 'counter' | 'used' | 'limit'>, now = Date.now()): string {
  const words = `${usageWords({ ...level, level: 'warning' })}. `;
  switch (limitOf(level.counter)) {
    case 'month': return `${words}At 100%, changes wait here until ${renewal(now)}.`;
    case 'agents-month': return `${words}At 100%, agents wait until ${renewal(now)}.`;
    case 'pictures': return `${words}At 100%, new pictures stay on this device.`;
    case 'agents': return `${words}Disconnect an unused agent to free some.`;
    default: return `${words}At 100%, changes stay on this device.`;
  }
}
export function limitWords(counter: string, now = Date.now()): string {
  switch (limitOf(counter)) {
    case 'month': return `Sync is used up until ${renewal(now)}. Your changes are saved on this device.`;
    case 'agents-month': return `Agents’ requests are used up until ${renewal(now)}. Your own changes still sync.`;
    case 'day': return 'Sync is used up for today. This device still works, and checks again tomorrow.';
    case 'archive': return 'Too many archived pictures opened today. More open tomorrow.';
    case 'pictures': return 'Picture storage is full. New pictures stay on this device; the rest syncs.';
    case 'agents': return 'Agent storage is full. Disconnect an unused agent. Your own changes still sync.';
    default: return 'Sync storage is full. Your changes are saved on this device.';
  }
}
export function untold(levels: UsageLevel[], told: string[], now = Date.now()): { key: string; level: UsageLevel; words: string } | null {
  for (const level of levels) {
    if (level.level === 'ok') continue;
    const key = [limitOf(level.counter), level.level, ...level.counter.endsWith('_per_month') ? [new Date(now).toISOString().slice(0, 7)] : []].join(' ');
    if (!told.includes(key)) return { key, level, words: level.level === 'limit' ? limitWords(level.counter, now) : nearingWords(level, now) };
  }
  return null;
}
export function usageLevels(usage: Usage | undefined): UsageLevel[] {
  return Object.entries(usage ?? {}).filter(([, u]) => u.limit > 0).map(([counter, { used, limit }]) => {
    const ratio = used / limit;
    return { counter, used, limit, ratio, level: ratio >= 1 ? 'limit' as const : ratio >= WARN_AT ? 'warning' as const : 'ok' as const };
  }).sort((a, b) => b.ratio - a.ratio);
}
