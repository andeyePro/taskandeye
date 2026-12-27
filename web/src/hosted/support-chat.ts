import type { BillingView } from './billing';
import { HostedApiError } from './errors';
import type { Exchange } from '../support-chats';

const SUPPORT_CHAT_URL = 'https://contact.andeye.com/api/chat';
export const SUPPORT_FORM_URL = 'https://contact.andeye.com/?source=task.andeye.com&topic=support&product=taskandeye';
export const SUPPORT_CHAT_NOTICE = 'You’re talking to an AI, not a person, and it can be wrong. It sees only what you type here, not your tasks. We keep a copy for 30 days. Yours stays with your tasks, for only you to read.';
export const PAST_CHATS_NOTICE = 'Only you can read these, on every device you sign in on. Your agents never see them. We keep our own copy for 30 days.';
export const MESSAGE_LIMIT = 5000;
const DAY = 86_400_000, SERVICE_KEEPS = 30 * DAY, MESSAGES = 12, LONGEST_WAIT = 60_000, PATIENCE = 90_000;

export type ChatLine = { from: 'you' | 'ai'; text: string; notice?: string; at?: number };
export type SupportChat = { conversation: string; lines: ChatLine[]; at: number; draft?: string; over?: 'person' | 'full'; slowUntil?: number; pausedUntil?: number };
type ChatReply = { reply: string; escalated: boolean; paused: boolean; paused_until: string | null; slow_until: string | null; notice: string | null; ended?: boolean; accepts?: unknown };
export type Asked = { reply: string; notice: string | null; person: boolean; slowUntil?: number; accepts?: unknown } | { said: string; over?: 'full'; slowUntil?: number; pausedUntil?: number; renew?: true; refusedField?: true };

export const SAID = {
  off: 'There appears to be an issue with AI support. Your message is kept here. If it can’t wait, ask a person: they reply by email.',
  noPlus: 'Support chat comes with Plus, our paid plan, which this account doesn’t have. Ask a person instead: they reply by email.',
  signedOut: 'You’re signed out here. Reload the page, sign in, and send it again.',
  busy: 'Too many messages at once. Wait a minute, then send it again.',
  offline: 'You’re offline. Your message is kept here: send it when you’re back online.',
  unanswered: 'There appears to be an issue with AI support. Your message is kept here: send it again later or, if it can’t wait, ask a person.',
  paused: 'Support chat is paused for your account. Ask a person instead: they reply by email.',
  full: 'This chat has had its 12 messages. Start a new one to send yours.',
  person: 'The AI has stopped here. For a person’s reply, press Copy chat, then Ask a person, and paste it there.',
  chatsFull: 'Your support chats are full. Delete one in Past chats first.',
  later: 'This chat isn’t in your account yet. Try again when the cloud icon shows Synced.',
  forgotten: 'The AI no longer has this chat. Say again what it needs to know.',
  waitFirst: 'Wait for the AI’s answer first.',
  deleted: 'Deleted here. Our copy goes within 30 days.',
  fieldRefused: 'Support needs this in plain words. Check it below and press Send again.',
  recoveryKey: 'That looks like your recovery key. Never send it to anyone, us included. Take it out first.',
};
export const offersHelp = (view: BillingView | null): boolean => !!view?.entitled && (view.configured || offersSupportChat(view));
export const offersSupportChat = (view: BillingView | null): boolean => !!view?.entitled && view.support_chat === true;

const chatKey = (account: string) => `taskandeye.support-chat:${account}`;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const supportChatKey = chatKey;
export const newSupportChat = (now = Date.now()): SupportChat => ({ conversation: crypto.randomUUID(), lines: [], at: now });
export function readSupportChat(account: string, storage: Store, now = Date.now()): SupportChat {
  try {
    const kept = JSON.parse(storage.getItem(chatKey(account)) ?? 'null') as SupportChat | null;
    if (kept && typeof kept.conversation === 'string' && Array.isArray(kept.lines)) return kept;
  } catch {  }
  return newSupportChat(now);
}
export function keepSupportChat(account: string, storage: Store, chat: SupportChat): void { try { storage.setItem(chatKey(account), JSON.stringify(chat)); } catch {  } }
export function forgetSupportChat(account: string, storage: Store): void { try { storage.removeItem(chatKey(account)); } catch {  } }
export const chatOnlyHere = (account: string, storage: Store): boolean => readSupportChat(account, storage).lines.length > 0;
export function chatGoesWithTasks(account: string, storage: Store, left: object | null): void { if (left) forgetSupportChat(account, storage); }

export const messageLength = (text: string): number => [...text.trim()].length;
export const holdsRecoveryKey = (text: string): boolean => /TI1[\s-]*(?:[0-9A-Z]{4,5}[\s-]*){11}/i.test(text);

const time = (iso: string | null | undefined): number | undefined => { const t = Date.parse(iso ?? ''); return Number.isNaN(t) ? undefined : t; };
const wait = (iso: string | null | undefined, now: number): number | undefined => { const t = time(iso); return t === undefined ? undefined : Math.min(t, now + LONGEST_WAIT); };

export async function askSupport(conversation: string, message: string, token: () => Promise<{ token: string }>, request: typeof fetch = (...args) => fetch(...args), online = () => navigator.onLine !== false, guide?: object): Promise<Asked> {
  const post = async () => request(SUPPORT_CHAT_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: (await token()).token, conversation_id: conversation, message, ...(guide ? { guide } : {}) }), signal: AbortSignal.timeout(PATIENCE) });
  let response: Response, said: ChatReply | null;
  try {
    response = await post();
    if (response.status === 401) response = await post();
    said = await response.json().catch(() => null) as ChatReply | null;
  } catch (e) {
    if (!(e instanceof HostedApiError)) return { said: online() ? SAID.unanswered : SAID.offline };
    return { said: e.status === 402 ? SAID.noPlus : e.status === 401 ? SAID.signedOut : e.status === 429 ? SAID.busy : e.reason === 'support_chat_off' ? SAID.off : SAID.unanswered };
  }
  const now = Date.now();
  if (response.status === 429) return { said: '', slowUntil: Math.max(wait(said?.slow_until, now) ?? 0, now + 1000) };
  if (response.status === 401 || response.status === 503) return { said: SAID.off };
  if (response.status === 403) return { said: SAID.unanswered, renew: true };
  if (response.status === 400 && guide) return { said: SAID.fieldRefused, refusedField: true };
  if (!response.ok || typeof said?.reply !== 'string') return { said: SAID.unanswered };
  if (said.ended) return { said: SAID.full, over: 'full' };
  if (said.paused) { const until = time(said.paused_until); return until === undefined ? { said: SAID.paused } : { said: '', pausedUntil: until }; }
  return { reply: said.reply, notice: said.notice, person: said.escalated, slowUntil: wait(said.slow_until, now), ...(said.accepts === undefined ? {} : { accepts: said.accepts }) };
}
export function withAnswer(chat: SupportChat, message: string, asked: Asked, typed: string, now = Date.now()): SupportChat {
  const { slowUntil: _, pausedUntil: __, ...rest } = chat, slow = asked.slowUntil === undefined ? {} : { slowUntil: asked.slowUntil };
  if ('said' in asked) return { ...rest, ...(asked.renew ? { conversation: crypto.randomUUID() } : {}), ...slow, ...(asked.pausedUntil === undefined ? {} : { pausedUntil: asked.pausedUntil }), ...(asked.over ? { over: asked.over } : {}), draft: typed.trim() ? `${message}\n\n${typed}` : message };
  return { ...rest, ...slow, ...(asked.person ? { over: 'person' as const } : {}), at: now, draft: typed, lines: [...chat.lines, { from: 'you', text: message, at: now }, { from: 'ai', text: asked.reply, ...(asked.notice ? { notice: asked.notice } : {}) }] };
}

export function exchangesOf(chat: SupportChat): Exchange[] {
  const out: Exchange[] = [];
  for (let i = 0; i + 1 < chat.lines.length; i += 2) {
    const you = chat.lines[i]!, ai = chat.lines[i + 1]!, last = i + 2 >= chat.lines.length;
    out.push({ at: you.at ?? chat.at - (chat.lines.length - 2 - i) / 2, you: you.text, ai: ai.text, ...(ai.notice ? { notice: ai.notice } : {}), ...(last && chat.over === 'person' ? { person: true as const } : {}) });
  }
  return out;
}
export function wholeChat(chat: SupportChat, kept: readonly Exchange[]): SupportChat {
  const key = (x: Exchange) => `${x.at}\n${x.you}`, all = [...new Map([...kept, ...exchangesOf(chat)].map(x => [key(x), x])).values()].sort((a, b) => a.at - b.at);
  const over = chat.over ?? (all.at(-1)?.person ? 'person' : all.length >= MESSAGES ? 'full' : undefined);
  return { ...chat, at: all.at(-1)?.at ?? chat.at, ...(over ? { over } : {}), lines: all.flatMap((x): ChatLine[] => [{ from: 'you', text: x.you, at: x.at }, { from: 'ai', text: x.ai, ...(x.notice ? { notice: x.notice } : {}) }]) };
}
export const serviceForgot = (chat: SupportChat, now = Date.now()): boolean => chat.lines.length > 0 && now - chat.at >= SERVICE_KEEPS;

export function pausedWords(chat: SupportChat, now = Date.now(), timeZone?: string): string {
  if (!chat.pausedUntil || chat.pausedUntil <= now) return '';
  const until = new Date(chat.pausedUntil), zone = timeZone ? { timeZone } : {};
  const back = chat.pausedUntil - now < DAY ? `at ${until.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...zone })}` : `on ${until.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...zone })}`;
  return `Support chat is paused. It’s back ${back}. You can ask a person at any time.`;
}
export function slowWords(chat: SupportChat, now = Date.now()): string {
  const left = (chat.slowUntil ?? 0) - now;
  return left > 0 ? `You can send again in ${Math.ceil(left / 1000)} s` : '';
}
export const chatText = (chat: SupportChat, draft = ''): string =>
  [...chat.lines.map(l => `${l.from === 'you' ? 'Me' : 'AI'}: ${l.text}`), ...(draft.trim() ? [`Me: ${draft.trim()}`] : [])].join('\n\n');
