export type Present = { code: string; bought_at: string; expires_at: string; redeemed: boolean; refunded: boolean; emailed: boolean };
export type Kept = { token: string; at: number; paid?: string };
export const PRESENT_PAGE = '/present';
const KEPT = 'taskandeye-presents', TOKEN = /^[A-Za-z0-9_-]{43}$/;

function readKept(text: string | null): Kept[] {
  try { const all = JSON.parse(text ?? '[]') as Kept[]; return Array.isArray(all) ? all.filter(k => TOKEN.test(k?.token)) : []; } catch { return []; }
}
export function withKept(all: Kept[], one: Kept): Kept[] {
  const had = all.find(k => k.token === one.token);
  return [...all.filter(k => k !== had), { ...had, ...one }].slice(-100);
}
export function keep(one: Kept, storage: () => Storage = () => localStorage): boolean {
  try { const s = storage(); s.setItem(KEPT, JSON.stringify(withKept(readKept(s.getItem(KEPT)), one))); return readKept(s.getItem(KEPT)).some(k => k.token === one.token); } catch { return false; }
}
const GIVEN = 'taskandeye-presents-given', here = new Set<string>();
function givenCodes(storage: () => Storage = () => localStorage): Set<string> {
  try { const all = JSON.parse(storage().getItem(GIVEN) ?? '[]') as unknown; return new Set([...here, ...Array.isArray(all) ? all.filter((c): c is string => typeof c === 'string') : []]); } catch { return new Set(here); }
}
export function giveCodes(codes: string[], storage: () => Storage = () => localStorage): void {
  const all = givenCodes(storage); for (const code of codes) if (code) { all.add(code); here.add(code); }
  try { if (all.size) storage().setItem(GIVEN, JSON.stringify([...all].slice(-5000))); } catch {  }
}
export function kept(storage: () => Storage = () => localStorage): Kept[] { try { return readKept(storage().getItem(KEPT)); } catch { return []; } }
