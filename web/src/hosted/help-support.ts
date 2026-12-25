import { MESSAGE_LIMIT, type Asked, askSupport } from './support-chat';

const REASONS = [['n', 'completely irrelevant'], ['q', 'not quite my question'], ['a', 'partly answered it'], ['u', 'didn’t understand it'], ['r', 'too long, didn’t read it'], ['o', 'not opened']] as const;
type Reason = typeof REASONS[number][0];
export type Tried = { id: string; name: string; reason: Reason; opening?: true | undefined };
type GuideField = { id: string; why: Reason }[];
const GUIDE_FIELD = 'guide';
const ACCEPTS_KEY = 'taskandeye-support-accepts-v1', MOST = 12;
const GUIDE = 'https://task.andeye.com/docs/', ID = /^[a-z0-9-]+(?:\/[a-z0-9-]+){0,3}(?:#[a-z0-9-]+)?$/;
export function partId(url: string): string | null {
  const id = url.startsWith(GUIDE) ? url.slice(GUIDE.length).replace(/\/(?=#|$)/, '') : '';
  return id.length <= 120 && ID.test(id) ? id : null;
}
const ORDER = 'aurqno';
export function inOrder(all: readonly (Omit<Tried, 'reason'> & { reason: Reason | 'y' })[]): Tried[] {
  const last = new Map<string, Reason | 'y'>(), out = new Map<string, Tried>();
  for (const t of all) if (t.reason !== 'o' && !last.has(t.id)) last.set(t.id, t.reason);
  for (const t of all) { const reason = last.get(t.id) ?? t.reason;if (reason !== 'y' && !out.has(t.id)) out.set(t.id, { ...t, reason }); }
  return [...out.values()].sort((a, b) => ORDER.indexOf(a.reason) - ORDER.indexOf(b.reason)).slice(0, MOST);
}
const guideField = (tried: readonly Tried[]): GuideField => [...new Map(tried.filter(t => !t.opening).map(t => [t.id, { id: t.id, why: t.reason }])).values()].slice(0, MOST);
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const readsGuide = (store: Pick<Storage, 'getItem'>): boolean => { try { return store.getItem(ACCEPTS_KEY) === GUIDE_FIELD; } catch { return false; } };
export function noteAccepts(said: unknown, store: Store): void {
  try { if (Array.isArray(said) && said.includes(GUIDE_FIELD)) store.setItem(ACCEPTS_KEY, GUIDE_FIELD); else store.removeItem(ACCEPTS_KEY); } catch {  }
}
export type Outgoing = { message: string; guide?: GuideField; asked: string; tried: readonly Tried[] };
export const inWords = (asked: string, tried: readonly Tried[], links = false): string => tried.length ? `${asked}\n\nGuide parts that didn’t help:\n${tried.map(t => `${t.name}${links ? `, ${GUIDE}${t.id.replace(/(?=#)|$/, '/')}` : ''}: ${REASONS.find(([r]) => r === t.reason)![1]}`).join('\n')}` : asked;
export function outgoing(question: string, all: readonly Tried[], reads: boolean, earlier: readonly string[] = [], limit = MESSAGE_LIMIT): Outgoing {
  const tried = all.filter(t => reads ? !t.opening : t.reason !== 'n'), ways = [...earlier, question], asked = () => ways.join('\n');
  const message = () => reads ? asked() : inWords(asked(), tried, true);
  while (ways.length > 1 && [...message()].length > limit) ways.shift();
  return { message: message(), ...(reads && tried.length ? { guide: guideField(tried) } : {}), asked: asked(), tried };
}
export const asText = (o: Outgoing): string => inWords(o.asked, o.tried, true);
export async function sendToSupport(conversation: string, o: Outgoing, token: () => Promise<{ token: string }>, store: Store, request?: typeof fetch): Promise<Asked> {
  const asked = await askSupport(conversation, o.message, token, request, undefined, o.guide);
  if (!('said' in asked)) noteAccepts(asked.accepts, store);
  else if (asked.refusedField) noteAccepts(null, store);
  return asked;
}
