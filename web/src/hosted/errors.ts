import { limitWords } from './notices';

const PLAIN: Record<string, string> = {
  live_sockets_caller: 'Task&I is open in too many tabs here. Close some; changes still sync when you edit.',
  pairing_cap: 'Too many pairings are waiting. Cancel one, or wait ten minutes, then try again.',
  lease_cap_device: 'This device is holding too many tasks open for agents. Finish or release some, then try again.',
  passkey_cap: 'This account has as many passkeys as it can hold. Remove one first.',
  device_required: 'This browser is not linked to your sign-in yet. Reload the page, then try again.',
  payment_required: 'Syncing your devices needs Plus, our paid plan, which this account doesn’t have. Your tasks are safe on this device.',
  switch_none: 'There is no monthly subscription to change. Close this and open the cloud icon to see your plan.',
  switch_declined: 'Your card was refused, so nothing has changed and nothing was charged. Change your card at paddle.net, then try again.',
  switch_refused: 'Paddle can’t change your plan just now, so nothing has changed and nothing was charged. Try again tomorrow, or contact us.',
  switch_price: 'The price has changed a little since it was shown, so nothing was charged. Here is the new one.',
  gift_unknown: 'That gift code isn’t one we know. Check it and try again.',
  gift_code: 'That isn’t a gift code. Check it and try again.',
  gift_redeemed: 'That gift code has already been used on another account. If that account is yours, sign in to it instead. If not, contact us.',
  gift_expired: 'That gift code was not used by its date, so it has expired. Contact us if you think that’s wrong.',
  gift_cancelled: 'That present was cancelled, so its code no longer works. Ask the person who gave it to you.',
  gift_in_a_row: 'You’ve already had a one-off year. You can give this code to someone else, or carry on at the normal price.',
  gift_refunded: 'That gift was refunded, so its code no longer works. Ask the person who gave it to you.',
  billing_cancel_failed: 'Your subscription couldn’t be cancelled just now, so nothing was deleted. Try again in a minute, or contact support.',
  device_cap:'This account has as many devices as it can hold. On a signed-in device, open the cloud icon, remove a device you no longer use, then sign in here again.',
};
function plain(code: string, reason: string, details: Record<string, unknown>): string {
  if (PLAIN[reason]) return PLAIN[reason];
  if (code === 'E_LIMIT' && typeof details.counter === 'string' && details.counter.startsWith('agent_')) return 'An agent has reached its usage limit, so its new requests wait. Your own work is unaffected.';
  if (code === 'E_LIMIT') return limitWords(typeof details.counter === 'string' ? details.counter : '');
  if (code === 'E_RATE_LIMITED') return 'Too many requests at once. Wait a minute and try again.';
  return `${code}: ${reason}`;
}
export class HostedApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly reason: string, readonly details: Record<string, unknown> = {}, readonly retriable = false) {
    super(plain(code, reason, details)); this.name = 'HostedApiError';
  }
}

type FlowErrorCode =
  | 'prf_unavailable' | 'prf_unlock_failed' | 'prf_hybrid'
  | 'passkey_exists' | 'no_device_key' | 'device_unlock_failed'
  | 'pairing_failed' | 'pairing_check_refused' | 'pairing_expired'
  | 'sign_in_failed' | 'recovery_unconfirmed' | 'recovery_key_invalid' | 'recovery_failed'
  | 'directory_untrusted' | 'stale_ark_version' | 'keyring_stale' | 'ark_unchained' | 'other_account'
  | 'non_integer_number' | 'doc_rejected' | 'archive_unverified'
  | 'migration_target_not_empty' | 'migration_conflict';
export class HostedFlowError extends Error {
  constructor(readonly code: FlowErrorCode, message: string, readonly cause?: unknown) { super(message); this.name = 'HostedFlowError'; }
}

export function transientFailure(e: unknown): boolean {
  if (e instanceof HostedApiError) return e.status >= 500 || e.status === 429 || e.retriable;
  return !(e instanceof HostedFlowError);
}

export const RETRYING = 'Sync paused. It tries again by itself; your changes are saved here.';
export function syncProblem(e: unknown): { message: string; detail: string } {
  const cause = (e as { cause?: unknown } | null)?.cause, api = e instanceof HostedApiError ? e : cause instanceof HostedApiError ? cause : null;
  if (api) return { message: PLAIN[api.reason] ?? RETRYING, detail: `${api.status} ${api.code}: ${api.reason}` };
  if (e instanceof HostedFlowError) return { message: RETRYING, detail: `${e.code}: ${e.message}` };
  return { message: RETRYING, detail: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
}

type HostedProblem = { kind: 'busy' | 'refused'; message: string; detail: string };
export function hostedProblem(e: unknown): HostedProblem | null {
  if (e instanceof HostedFlowError) return { kind: 'refused', message: e.message, detail: e.code };
  if (!(e instanceof HostedApiError)) return null;
  const kind = e.code === 'E_RATE_LIMITED' ? 'busy' : 'refused', detail = `${e.status} ${e.code}: ${e.reason}`;
  return { kind, message: e.message === `${e.code}: ${e.reason}` ? 'The service refused this. Try again, or reload the page.' : e.message, detail };
}
