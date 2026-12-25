import { type Bytes, b64url, canonicalString, fromB64url, openPairing, pairingCheck, pairingCommit, parseCanonical, sealPairing, utf8, AeadError } from '../e2ee';
import { type HostedSession, checkKept, deviceItem, openSession } from './account';
import { type DeviceStore, newDeviceKeys, sealDeviceKeys, storeArk } from './device-store';
import { liveEntry, unlocked, verifyDirectory } from './directory';
import { HostedApiError, HostedFlowError } from './errors';
import type { AccountTransport, PairingTransport, PairingView } from './transport';

const newNonce = (): Bytes => crypto.getRandomValues(new Uint8Array(32));
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export type PairingDisplay = { pid: string; code: string; check: string | null; qr: string; expires: string };
type NewDevicePairing = {
  transport: AccountTransport & PairingTransport; store: DeviceStore; acct: string;
  show: (display: PairingDisplay) => void;
  wait?: (ms: number) => Promise<void>; interval?: number; now?: () => number;
};

export async function pairAsNewDevice(o: NewDevicePairing): Promise<HostedSession> {
  const made = await newDeviceKeys(), { keys } = made, dx = b64url(keys.dx.publicRaw), ds = b64url(keys.ds.publicRaw), nonce = newNonce();
  let ask = '';
  const { pid, code, expires } = await o.transport.pairStart({ commit: await pairingCommit(nonce, keys.dx.publicRaw, keys.ds.publicRaw), ds, dx });
  const display: PairingDisplay = { pid, code, expires, check: null, qr: canonicalString({ ds, dx, pid }) };
  o.show({ ...display });
  const wait = o.wait ?? sleep, now = o.now ?? Date.now, until = Date.parse(expires);
  let view: PairingView;
  for (;;) {
    view = await o.transport.pairGet(pid);
    if (display.check === null && view.nonce_e && view.ask_e) {
      ask = view.ask_e;
      display.check = await pairingCheck(pid, keys.dx.publicRaw, keys.ds.publicRaw, fromB64url(ask, 32), nonce, fromB64url(view.nonce_e, 32));
      o.show({ ...display });
      await o.transport.pairReveal(pid, b64url(nonce));
    }
    if (view.sealed && view.device) {
      if (display.check === null) throw new HostedFlowError('pairing_failed', 'The other device approved without a check number. Reload Task&I on it, then start again here.');
      break;
    }
    if (now() >= until) { await o.transport.pairCancel(pid).catch(() => {}); throw new HostedFlowError('pairing_expired', 'Pairing expired before another device approved it. Start again.'); }
    await wait(o.interval ?? 2000);
  }
  let ark;
  try { ark = await openPairing(keys.dx, o.acct, pid, view.sealed); } catch (error) {
    throw new HostedFlowError('pairing_failed', error instanceof AeadError ? 'The approval could not be opened on this device. Start pairing again.' : 'The approval was damaged.', error);
  }
  const account = await o.transport.account(), u = await unlocked(o.acct, account.ark_version, ark);
  if (b64url(u.ask.publicRaw) !== ask) throw new HostedFlowError('pairing_failed', 'The approval did not come from the device that showed the check number. Nothing was kept.');
  const step = await checkKept(o.store, account.ark_chain, u);
  const entry = liveEntry(await verifyDirectory(u, account), view.device!)?.entry;
  if (entry?.kind !== 'account' || entry.dx !== dx || entry.ds !== ds) throw new HostedFlowError('pairing_failed', 'The approving device did not certify this device’s keys.');
  const device = await sealDeviceKeys(o.store, o.acct, entry.id, made);
  return openSession(o.transport, u, await storeArk(o.store, device, u.arkVersion, u.ark, step));
}

export { qrModules } from './qr';
export type PairingLink = { qr: string; name: string };
export function pairingLink(base: string, display: PairingDisplay, name: string): string {
  const { ds, dx, pid } = JSON.parse(display.qr) as { ds: string; dx: string; pid: string };
  return `${base}#pair=${pid}.${dx}.${ds}&name=${encodeURIComponent(name)}`;
}
export function readPairingLink(hash: string): PairingLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, '')), [pid, dx, ds, ...rest] = (params.get('pair') ?? '').split('.');
  if (!pid || !dx || !ds || rest.length) return null;
  return { qr: canonicalString({ ds, dx, pid }), name: (params.get('name') ?? '').slice(0, 64) };
}

type PairingTarget = { qr: string } | { code: string };
type ApprovePairing = { label: string; confirmCheck: (check: string) => Promise<boolean>; wait?: (ms: number) => Promise<void>; interval?: number };
export async function approvePairing(session: HostedSession, transport: PairingTransport, target: PairingTarget, o: ApprovePairing): Promise<{ id: string }> {
  let view: PairingView;
  if ('qr' in target) {
    const scanned = parseCanonical(utf8(target.qr)) as { ds?: unknown; dx?: unknown; pid?: unknown };
    if (!scanned || typeof scanned.pid !== 'string' || typeof scanned.dx !== 'string' || typeof scanned.ds !== 'string' || Object.keys(scanned).length !== 3) throw new HostedFlowError('pairing_failed', 'This is not a Task&I pairing code.');
    view = await transport.pairGet(scanned.pid);
    if (view.pid !== scanned.pid || view.dx !== scanned.dx || view.ds !== scanned.ds) throw new HostedFlowError('pairing_failed', 'The service holds different keys for this pairing than the code shows. Nothing was approved.');
  } else {
    view = await transport.pairFind(target.code.trim());
  }
  if (typeof view.commit !== 'string') throw new HostedFlowError('pairing_failed', 'The new device runs an older Task&I. Reload the page on it, then start again.');
  const { pid, commit } = view, dx = fromB64url(view.dx, 32), ds = fromB64url(view.ds, 32), nonce = newNonce();
  const refused = async (code: HostedFlowError['code'], message: string) => { await transport.pairCancel(pid).catch(() => {}); return new HostedFlowError(code, message); };
  await transport.pairNonce(pid, { ask: b64url(session.u.ask.publicRaw), nonce: b64url(nonce) });
  const wait = o.wait ?? sleep, until = Date.now() + 10 * 60_000;
  let revealed: Bytes;
  for (;;) {
    let next: PairingView;
    try { next = await transport.pairGet(pid); } catch (error) {
      if (error instanceof HostedApiError && error.status === 404) throw new HostedFlowError('pairing_expired', 'The new device stopped pairing. Start again on it.', error);
      throw error;
    }
    if (next.nonce_n) { revealed = fromB64url(next.nonce_n, 32); break; }
    if (Date.now() >= until) throw await refused('pairing_expired', 'The new device did not answer. Start again on it.');
    await wait(o.interval ?? 1000);
  }
  if (await pairingCommit(revealed, dx, ds) !== commit) throw await refused('pairing_failed', 'The new device’s answer does not match its keys. Nothing was approved.');
  if (!(await o.confirmCheck(await pairingCheck(pid, dx, ds, session.u.ask.publicRaw, revealed, nonce)))) throw await refused('pairing_check_refused', 'The check numbers did not match, so the device was not approved.');
  const id = crypto.randomUUID(), item = await deviceItem(session.u, id, dx, ds, o.label);
  await transport.pairSeal(pid, { ark_version: session.u.arkVersion, item, sealed: await sealPairing(dx, session.u.acct, pid, session.u.ark) });
  return { id };
}
