type LoggedProblem = { at: number; said: string; detail: string; times: number };
const KEY = 'taskandeye-sync-problems-v1', KEEP = 20;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function readProblems(storage: () => Store = () => localStorage): LoggedProblem[] {
  try { const list = JSON.parse(storage().getItem(KEY) ?? '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
}
export function logProblem(said: string, detail: string, at = Date.now(), storage: () => Store = () => localStorage): void {
  const list = readProblems(storage), last = list[0];
  if (last?.said === said && last.detail === detail) { last.at = at; last.times++; } else list.unshift({ at, said, detail, times: 1 });
  try { storage().setItem(KEY, JSON.stringify(list.slice(0, KEEP))); } catch {  }
}
export const problemsText = (list: readonly LoggedProblem[]): string =>
  list.map(p => `${new Date(p.at).toISOString()}${p.times > 1 ? ` (${p.times} times)` : ''}\n${p.said}\n${p.detail}`).join('\n\n');
