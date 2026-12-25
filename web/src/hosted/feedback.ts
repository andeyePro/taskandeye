import type { Outgoing } from './help-support';
import { asText } from './help-support';

const FEEDBACK_URL = 'https://contact.andeye.com/api/feedback';
export const COMMENT_LIMIT = 2000, FEEDBACK_MESSAGE_LIMIT = 1000;
export const leftWords = (comment: string): string => { const left = COMMENT_LIMIT - [...comment].length; return left > 200 ? '' : left < 0 ? `Too long by ${(-left).toLocaleString('en-GB')}` : `${left} left`; };
export type Feedback = { message: string; guide: NonNullable<Outgoing['guide']>; comment: string };
export const feedbackOf = (o: Outgoing, comment: string): Feedback => ({ message: o.message, guide: o.guide ?? [], comment: comment.trim() });
export const feedbackText = (o: Outgoing, comment: string): string => [asText(o), comment.trim()].filter(Boolean).join('\n\n');
export async function sendFeedback(f: Feedback, request: typeof fetch = (...args) => fetch(...args), online = () => navigator.onLine !== false): Promise<string> {
  try {
    const r = await request(FEEDBACK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f), credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30_000) });
    const said = await r.json().catch(() => null) as { ok?: unknown; max_chars?: unknown } | null;
    if (r.ok && said?.ok === true) return '';
    if (r.status === 400 && typeof said?.max_chars === 'number') return `It wasn’t sent: it’s too long. It can have ${said.max_chars.toLocaleString('en-GB')} characters.`;
    return r.status === 429 ? 'It wasn’t sent: we have all the feedback we can take today. Try again tomorrow, or copy it.' : 'It wasn’t sent: we can’t take feedback just now. Try again later, or copy it.';
  } catch { return online() ? 'It wasn’t sent: no answer came. Try again, or copy it.' : 'It wasn’t sent: you’re offline. Try again when you’re back online.'; }
}
