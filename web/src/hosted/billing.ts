import { monthly, offer, yearly } from './pricing.json';
import { type Credit, pounds } from '../assistant-credit';
import { HostedApiError } from './errors';

export type BillingView =
  | { configured: false; entitled: true; state: 'off'; support_chat?: boolean; assistant?: boolean; ai_credit?: Credit; wake?: boolean }
  | {
    configured: true; enforced: boolean; entitled: boolean; state: 'comped' | 'paid' | 'past_due' | 'none'; plan: string | null; paid_until: string | null;
    checkout_ready: boolean; client_token: string | null; environment: 'sandbox' | 'production';
    prices: { monthly: string | null; yearly: string | null; offer: string | null }; offer_ends_at: string | null;
    gift_ready?: boolean; gifts?: Gift[]; gifts_total?: number; stops_at?: string | null; year_ok?: boolean;
    renews_at?: string | null; cancels_at?: string | null; offer_ended_at?: string | null; can_switch?: boolean; support_chat?: boolean; assistant?: boolean; ai_credit?: Credit; wake?: boolean; owner_gifts?: boolean;
    copy_deletes_at?: string | null; copy_deleted_at?: string | null;
  };
export type Checkout = { client_token: string | null; environment: 'sandbox' | 'production'; offer_ended_at?: string | null };
export type Choice = 'monthly' | 'yearly' | 'offer';
export type Gift = { code: string; bought_at: string; expires_at: string; redeemed: boolean; refunded?: boolean };

export const giftsBought = (view: BillingView | null): number => view?.configured ? view.gifts_total ?? view.gifts?.length ?? 0 : 0;

export type Buy = 'monthly' | 'yearly' | 'year' | 'gift';
const BUYS: readonly Buy[] = ['monthly', 'yearly', 'year', 'gift'];
const linkParam = (hash: string, name: string) => new URLSearchParams(hash.replace(/^#/, '')).get(name);
export function readBuyLink(hash: string): Buy | null {
  const buy = linkParam(hash, 'buy')?.toLowerCase();
  return BUYS.find(b => b === buy) ?? null;
}
export function giftCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{20}$/.test(code) ? code.match(/.{5}/g)!.join('-') : null;
}
export const readRedeemLink = (hash: string): string | null => giftCode(linkParam(hash, 'redeem') ?? '');
export const brokenRedeemLink = (hash: string): string | null => { const code = linkParam(hash, 'redeem'); return code !== null && !giftCode(code) ? code : null; };
export const GIFT_LINK_BROKEN = 'This gift link isn’t complete, so its code can’t be read. Open the whole link again, or ask for it to be sent again.';
export const GIFT_STATES: Record<string, string | undefined> = {
  unknown: 'That gift code isn’t one we know. Open the whole link again, or ask for it to be sent again.',
  redeemed: 'That present has already been used. If you used it, sign in with the cloud icon: your year is on your account.',
  refunded: 'That gift was refunded, so its code no longer works. Ask the person who gave it to you.',
  expired: 'That gift code was not used by its date, so it has expired.',
  cancelled: 'That present was cancelled, so its code no longer works. Ask the person who gave it to you.',
};
export const NOT_A_CODE = 'That isn’t a gift code. A gift code has 20 letters and numbers. Check it and try again.';
export const giftLink = (app: string, code: string, noAi = false): string => `${app}#redeem=${code}${noAi ? '&ai=no' : ''}`;
export const CONTACT_URL = 'https://contact.andeye.com/?topic=support&product=taskandeye';

export const subscribes = (view: BillingView | null): boolean => !!view?.configured && (view.plan === 'monthly' || view.plan === 'yearly');
type Purchase = { price: string } | { problem: string; contact: boolean; instead?: Buy[]; change?: true };
const YEAR_AGAIN = 'You’ve already had a one-off year. You can buy one as a present for someone else, or carry on at the normal price.';
export const YEAR_BECAME_GIFT = 'You’ve already had a one-off year, so this one is a present: here is its code to give to someone else.';
export type Switch = { amount: number; credit: number; currency: string; renews_amount: number; renews_at: string };
export function money(amount: number, currency: string): string {
  const shown = new Intl.NumberFormat('en-GB', { style: 'currency', currency });
  return shown.format(amount / 10 ** shown.resolvedOptions().maximumFractionDigits!);
}
export const switchWords = (s: Switch, timeZone?: string): string => `You pay ${money(s.amount, s.currency)} now, tax included, from the card you pay with: a year, less ${money(s.credit, s.currency)} for the part of this month you haven’t used. Your year starts today. Plus then renews on ${date(s.renews_at, timeZone)} at ${money(s.renews_amount, s.currency)}, unless you cancel.`;
export const SWITCHED = 'You now pay yearly.';

export const offerOver = (gift: boolean): string => gift ? `${OFFER_NAME} as a present isn’t on sale now. Gift codes already bought still work.` : 'That offer has ended. You can buy Plus monthly or yearly.';
const PERIODS = { monthly: 'monthly', yearly: 'yearly' } as const;
export function purchase(view: BillingView | null, buy: Exclude<Buy, 'gift'>, timeZone?: string): Purchase {
  const closed = { problem: 'Buying Plus isn’t open yet.', contact: true };
  if (!view?.configured || !view.client_token) return closed;
  if (view.entitled && view.state === 'comped') return { problem: 'You have Plus free for life, so there is nothing to buy.', contact: false };
  const subscribed = view.entitled && subscribes(view);
  if (buy === 'year') {
    const normal = view.entitled || !view.checkout_ready ? [] : ['yearly', 'monthly'] as const, present = view.gift_ready && view.prices.offer ? ['gift'] as const : [];
    if (subscribed) return { problem: `You already subscribe to Plus. ${sentence(planWords(view, timeZone))}`, contact: false, ...present.length && { instead: [...present] } };
    if (!view.prices.offer) return view.offer_ended_at ? { problem: offerOver(false), contact: true, instead: [...normal] } : { problem: `${OFFER_NAME} isn’t on sale now.`, contact: true };
    if (view.year_ok === false) return { problem: YEAR_AGAIN, contact: false, instead: [...normal, ...present] };
    return { price: view.prices.offer };
  }
  if (view.entitled) {
    if (buy === 'yearly' && view.can_switch) return { problem: `You already have Plus, monthly. ${sentence(planWords(view, timeZone))} You can change to yearly.`, contact: false, change: true };
    const other = subscribed && view.state === 'paid' && view.plan !== buy ? ` To change to ${PERIODS[buy]}, ${view.renews_at ? `cancel ${PERIODS[view.plan as keyof typeof PERIODS]} at paddle.net, then ` : ''}buy ${PERIODS[buy]} when Plus ends.` : '';
    return { problem: `You already have Plus. ${sentence(planWords(view, timeZone))}${other}`, contact: false };
  }
  const price = view.checkout_ready ? view.prices[buy] : null;
  return price ? { price } : closed;
}

export const deleteQuestion = (view: BillingView | null): string => `Delete your account? Your tasks are deleted from Sync and from this device. Other devices are signed out and lose them too.${subscribes(view) ? ' Your Plus subscription is cancelled with no further payments.' : ''}${view?.configured && view.state === 'paid' ? ' The Plus you have left goes too; for a refund, ask at paddle.net.' : ''}${view?.configured && view.gifts?.some(g => !g.redeemed && !g.refunded) ? ' You have a gift code nobody has used: copy it first, and it still works.' : ''}${view?.ai_credit && view.ai_credit.balance > 0 ? ` Your Assistant credit, ${pounds(view.ai_credit.balance)}, goes too: ask for any refund at paddle.net first.` : ''} This can’t be undone.`;

export const PRICES = { monthly: monthly.GBP, yearly: yearly.GBP, offer: offer.GBP };
export const YEAR_PRICE = Number(offer.GBP.slice(1)), SAYS_PRICE = { 'Taskandeye-Year-Price': String(YEAR_PRICE) };
export const OFFER_NAME = 'A year of Plus';
export const CHOICE_LABELS: Record<Choice, string> = { monthly: `${PRICES.monthly} a month`, yearly: `${PRICES.yearly} a year`, offer: `One year for ${PRICES.offer}` };
export const OWN_PRICE = 'Shown in £. You pay your own country’s price at checkout.';
export const abroad = (timeZone: string): boolean => !/^(?:Europe\/(?:London|Belfast|Guernsey|Jersey|Isle_of_Man)|GB)$/.test(timeZone);
export const START_NOTICE = 'Plus starts straight away. You can still cancel for a full refund: within 30 days if you pay for a year, or 14 days if you pay monthly.';
export const TERMS_URL = '/terms', REFUNDS_URL = '/docs/billing/refunds/';
export const INSTEAD_LABELS: Record<Buy, string> = { monthly: CHOICE_LABELS.monthly, yearly: CHOICE_LABELS.yearly, year: CHOICE_LABELS.offer, gift: `Buy a present for ${PRICES.offer}` };
export const PAYMENT_NOTICE = 'Syncing your devices needs Plus, our paid plan, which this account doesn’t have. Your tasks are safe on this device.';

export const MANAGE = 'Cancel, change your card or get receipts at paddle.net', RECEIPTS = 'Your receipts are at paddle.net';
const sentence = (words: string): string => /[.)]$/.test(words) ? words : `${words}.`;
const date = (iso: string, timeZone?: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...(timeZone ? { timeZone } : {}) });

export function planWords(view: BillingView | null, timeZone?: string): string {
  if (!view?.configured) return '';
  if (view.state === 'comped') return 'Plus: free for life';
  if (view.state === 'past_due' && view.stops_at) return `Payment failed. Plus stops on ${date(view.stops_at, timeZone)}. Update your card at paddle.net`;
  if (view.state === 'paid' && view.renews_at) {
    const waits = view.paid_until && Date.parse(view.paid_until) - Date.parse(view.renews_at) > 86_400_000;
    return `Plus renews on ${date(view.renews_at, timeZone)}${waits ? '. You also have a year of Plus, which starts when your subscription ends' : ''}`;
  }
  if (view.state === 'paid' && view.paid_until && view.cancels_at) return `Plus until ${date(view.paid_until, timeZone)}. Your subscription is cancelled: nothing more is charged`;
  if (view.paid_until && (view.state === 'paid' || view.state === 'past_due')) return `${view.state === 'past_due' ? 'Payment failed. ' : ''}Plus until ${date(view.paid_until, timeZone)}${view.state === 'paid' && view.plan === 'gift' ? '. It was a present: there is nothing to pay, and it won’t renew' : ''}`;
  return view.paid_until ? `Plus ended on ${date(view.paid_until, timeZone)}` : 'You don’t have Plus, our paid plan';
}
export function plusSays(view: BillingView | null, signedIn: boolean, timeZone?: string): { words: string; link: boolean } {
  if (view?.configured && view.entitled) return { words: view.state === 'comped' ? 'You have Plus, free for life.' : sentence(planWords(view, timeZone)).replace(/^Plus renews/, 'You have Plus. It renews').replace(/^Plus until/, 'You have Plus until').replace(/^Payment failed\./, 'You have Plus, but a payment failed.'), link: false };
  if (view?.configured) return { words: view.paid_until ? `You don’t have Plus now: it ended on ${date(view.paid_until, timeZone)}.` : 'Plus is our paid plan. You don’t have it.', link: true };
  return { words: `Plus is our paid plan.${signedIn ? '' : ' If you already have it, sign in with the cloud icon.'}`, link: true };
}
export function presentOpened(now: boolean, paidUntil: string, view: BillingView | null, timeZone?: string): string {
  const until = date(paidUntil, timeZone);
  if (view?.configured && view.renews_at) return `${now ? 'You now have another year of Plus, a present.' : 'You have already opened this present.'} There is nothing to pay for it. It starts when your subscription ends, and until you cancel that at paddle.net, you go on paying for it.`;
  return `${now ? `You now have Plus until ${until}, a present.` : `You have already opened this present. You have Plus until ${until}.`} There is nothing to pay, now or later: it won’t renew.`;
}

type CopyNotice = { key: string; words: string; gone: boolean };
export function copyNotice(view: BillingView | null, now = Date.now()): CopyNotice | null {
  if (!view?.configured) return null;
  if (view.copy_deleted_at) return { key: `gone:${view.copy_deleted_at}`, gone: true, words: `Our synced copy of your tasks was deleted on ${date(view.copy_deleted_at, 'UTC')}, more than 90 days after Plus ended. The tasks on this device are kept. ${view.entitled ? 'You have Plus again, so they sync from here.' : 'Start Plus and they sync again.'}` };
  if (!view.copy_deletes_at || view.entitled) return null;
  const left = Math.floor((Date.parse(view.copy_deletes_at) - now) / 86_400_000);
  return { key: `${left <= 7 ? 7 : left <= 30 ? 30 : 60}:${view.copy_deletes_at}`, gone: false, words: `Plus has ended. We delete our synced copy of your tasks on ${date(view.copy_deletes_at, 'UTC')}. The tasks on this device stay. Start Plus before then to keep the copy.` };
}

export const choices = (view: BillingView | null): Choice[] =>
  view?.configured && view.entitled === false && view.checkout_ready ? (['monthly', 'yearly', ...view.prices.offer && view.year_ok !== false ? ['offer' as const] : []]) : [];
export const canSubscribe = (view: BillingView | null): boolean => choices(view).length > 0;

const PAYMENT_CHECKS = [3000, 3000, 5000, 10_000, 15_000, 30_000, 30_000, ...Array(8).fill(60_000) as number[]];
export async function untilPaid(seen: () => Promise<boolean>, going: () => boolean, wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms)), waits = PAYMENT_CHECKS): Promise<boolean> {
  for (let i = 0; going(); i++) {
    if (await seen()) return true;
    if (i >= waits.length) return false;
    await wait(waits[i]);
  }
  return false;
}
export const tellOfPayment = (check: number): boolean => check === 0 || check > 4;
export const paymentLink = (search: string): boolean => /^txn_[0-9a-z]+$/.test(new URLSearchParams(search).get('_ptxn') ?? '');
export const PAYMENT_LATE = 'You have paid, but it has not reached Task&I yet. Nothing is lost: we know about it and will put it right. Please don’t pay again.';
export type Paid = { account: string; transaction: string; at: number; until: string | null; had: number };
const PAID_KEPT = 7 * 86_400_000;
export function readPaid(text: string | null, account: string, now = Date.now()): Paid | null {
  try { const p = JSON.parse(text ?? 'null') as Paid | null; return p && p.account === account && now - p.at < PAID_KEPT ? p : null; } catch { return null; }
}
export const paidArrived = (view: BillingView | null, p: Pick<Paid, 'until' | 'had'>): boolean => giftsBought(view) > p.had || !!view?.configured && view.entitled && view.paid_until !== p.until;
export const PAID_WAITING = 'Thank you, you have paid. Waiting for Paddle to tell us, usually less than a minute…';
export const CREDIT_WAITING = 'Thank you, you have paid. Your credit is usually here in less than a minute…';
export const PAID_ALREADY = 'You have just paid, and Paddle has not told us yet. Please don’t pay again: this page carries on by itself when it hears.';
export const PAID_BY_LINK = 'Thank you. Your payment is made. What you bought is in the Task&I account you bought it with: open the cloud icon there.';
export const NOTHING_CHARGED = 'Thank you. That’s done, and nothing was charged.';
export const NOT_PAID = 'The checkout was closed before you paid.';
export const NOT_OPENED = 'Paddle’s checkout didn’t open, so nothing was charged. Check your connection, turn off any ad blocker for this page, and try again.';
export const paidLinkQuestion = (view: BillingView | null, timeZone?: string): string | null => view?.configured && view.entitled && view.state === 'paid' ? `You already have Plus. ${sentence(planWords(view, timeZone))} Paddle’s link may be to a checkout you left before you bought it. Carry on only to change your card or buy something else.` : null;
export const plusOn = (view: BillingView | null, timeZone?: string): string => `Thank you, Plus is on. ${sentence(planWords(view, timeZone)).replace(/^Plus renews/, 'It renews').replace(/^Plus until/, 'You have it until')} Paddle emails your receipt.`;
export const paymentRefused = (e: unknown): boolean => {
  const api = e instanceof HostedApiError ? e : e instanceof Error ? e.cause : null;
  return api instanceof HostedApiError && api.status === 402 && api.code === 'E_PAYMENT';
};
