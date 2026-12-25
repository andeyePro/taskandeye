import { type Bytes, b64url, openArk, prfSalt, prfUnlockKeyPair } from '../e2ee';
import { type ConfirmRecoveryKey, type HostedSession, checkKept, checkStep, enrolDevice, keptKeys, openSession, otherAccount } from './account';
import { type DeviceStore, type StoredDevice, type UnverifiedArk, deviceDx, storeArk, storedArk } from './device-store';
import { type Unlocked, liveEntry, unlocked, verifyDirectory } from './directory';
import { HostedApiError, HostedFlowError } from './errors';
import { type PairingDisplay, pairAsNewDevice } from './pairing';
import { finishRecovery, openRecovery, recoveryKeys } from './recovery';
import type { AccountTransport, AccountView, AuthTransport, PairingTransport, SignInArk } from './transport';
import type { Assertion, Authenticator } from './webauthn';

type UnlockPath = 'prf' | 'device' | 'pairing' | 'recovery';
type Attempt = { path: UnlockPath; error: HostedFlowError };
export type Unlock = {
  transport: AuthTransport & AccountTransport & PairingTransport; authenticator: Authenticator; store: DeviceStore; deviceLabel: string;
  pairing?: { show: (display: PairingDisplay) => void; wait?: (ms: number) => Promise<void>; interval?: number; now?: () => number };
  recovery?: { key: () => Promise<string | null>; confirmRecoveryKey: ConfirmRecoveryKey; requireRecoveryConfirmation?: boolean };
};
type UnlockResult =
  | { status: 'unlocked'; via: UnlockPath; session: HostedSession; attempts: Attempt[]; recoveryKey?: string }
  | { status: 'locked'; acct: string; attempts: Attempt[]; offer: ('pairing' | 'recovery')[] };

const fail = (code: HostedFlowError['code'], message: string, cause?: unknown) => new HostedFlowError(code, message, cause);

async function adopted(transport: AccountTransport, store: DeviceStore, device: StoredDevice, u: Unlocked, step: UnverifiedArk | undefined): Promise<HostedSession> {
  return openSession(transport, u, await storeArk(store, device, u.arkVersion, u.ark, step));
}

async function prfPath(o: Unlock, acct: string, assertion: Assertion, ark: SignInArk | null): Promise<HostedSession> {
  if (!assertion.prf || !ark) throw fail('prf_unavailable', 'This passkey cannot unlock here; it signed you in only.');
  let pair, bytes: Bytes;
  try { pair = await prfUnlockKeyPair(assertion.prf, assertion.credentialId); } catch (error) { throw fail('prf_unavailable', 'This passkey returned an unusable PRF value.', error); }
  try { bytes = await openArk(pair, { acct, arkVersion: ark.ark_version, path: ark.path }, ark.sealed); } catch (error) {
    throw fail(assertion.attachment === 'cross-platform' ? 'prf_hybrid' : 'prf_unlock_failed', 'This passkey could not unlock here. Use another device or the recovery key.', error);
  }
  const u = await unlocked(acct, ark.ark_version, bytes), view = await o.transport.account(), directory = await verifyDirectory(u, view);
  const path = liveEntry(directory, ark.path)?.entry;
  if (path?.path_kind !== 'prf' || path.dx !== b64url(pair.publicRaw)) throw fail('directory_untrusted', 'The passkey path that opened the account is not certified in its directory.');
  const step = await checkKept(o.store, view.ark_chain, u), device = await o.store.load();
  if (device?.acct === acct && liveEntry(directory, device.id)) return adopted(o.transport, o.store, device, u, step);
  return enrolDevice(o.transport, o.store, u, o.deviceLabel, directory, step);
}

async function devicePath(o: { transport: AccountTransport; store: DeviceStore }, acct: string, view: AccountView): Promise<HostedSession> {
  const device: StoredDevice | null = await o.store.load();
  if (!device || device.acct !== acct) throw fail('no_device_key', 'This device holds no key for this account.');
  if (device.ark && view.ark_version < device.ark.version) throw fail('stale_ark_version', 'The service offered an older account key than this device holds. Nothing was changed here.');
  let bytes = await storedArk(o.store, device, view.ark_version);
  if (!bytes) {
    const wrap = view.wraps.find(w => w.path === device.id);
    if (!wrap) throw fail('device_unlock_failed', 'This device is no longer enrolled in the account.');
    const dx = await deviceDx(o.store, device);
    if (!dx) throw fail('device_unlock_failed', 'This browser did not keep this device’s key. Sign in with your passkey.');
    try { bytes = await openArk(dx, { acct, arkVersion: view.ark_version, path: device.id }, wrap.sealed); } catch (error) {
      throw fail('device_unlock_failed', 'This device’s key does not open the account.', error);
    }
  }
  const u: Unlocked = await unlocked(acct, view.ark_version, bytes);
  try { return await adopted(o.transport, o.store, device, u, await checkStep(o.store, device, view.ark_chain, u)); } catch (error) {
    throw error instanceof HostedFlowError && error.code === 'directory_untrusted' ? fail('device_unlock_failed', 'This device is no longer a certified account device.', error) : error;
  }
}

async function recoveryPath(o: Unlock, acct: string, typed: string): Promise<{ session: HostedSession; recoveryKey: string }> {
  const keys = await recoveryKeys(typed), { u, path, step } = await openRecovery(o.transport, keys, o.store);
  if (u.acct !== acct) throw fail('recovery_failed', 'This recovery key belongs to a different account than the passkey.');
  return finishRecovery({ ...o.recovery!, transport: o.transport, authenticator: o.authenticator, store: o.store, deviceLabel: o.deviceLabel }, u, { path, unlock: keys.unlock, step });
}

export async function signInAndUnlock(o: Unlock): Promise<UnlockResult> {
  const { options } = await o.transport.loginOptions();
  const assertion = await o.authenticator.get(options, { eval: await prfSalt() });
  let signedIn;
  try { signedIn = await o.transport.login({ response: assertion.response }); } catch (error) {
    if (error instanceof HostedApiError && error.reason === 'sign_in_failed') throw new HostedFlowError('sign_in_failed', 'This passkey is not linked to an account here. If you did not finish creating an account, delete this passkey in the Passwords app, then create the account again.', error);
    throw error;
  }
  const { account: acct, ark } = signedIn;
  const kept = await o.store.load();
  if (kept?.ark && kept.acct !== acct) return { status: 'locked', acct, attempts: [{ path: 'device', error: otherAccount() }], offer: [] };
  const attempts: Attempt[] = [];
  const attempt = async <T>(path: UnlockPath, run: () => Promise<T>): Promise<T | null> => {
    try { return await run(); } catch (error) {
      if (!(error instanceof HostedFlowError)) throw error;
      attempts.push({ path, error }); return null;
    }
  };
  const viaPrf = await attempt('prf', () => prfPath(o, acct, assertion, ark));
  if (viaPrf) return { status: 'unlocked', via: 'prf', session: viaPrf, attempts };
  const view = await o.transport.account();
  const viaDevice = await attempt('device', () => devicePath(o, acct, view));
  if (viaDevice) return { status: 'unlocked', via: 'device', session: viaDevice, attempts };
  if (attempts.some(a => keptKeys(a.error))) return { status: 'locked', acct, attempts, offer: [] };
  if (o.pairing) {
    const viaPairing = await attempt('pairing', () => pairAsNewDevice({ ...o.pairing!, transport: o.transport, store: o.store, acct }));
    if (viaPairing) return { status: 'unlocked', via: 'pairing', session: viaPairing, attempts };
  }
  const typed = o.recovery ? await o.recovery.key() : null;
  if (typed !== null) {
    const viaRecovery = await attempt('recovery', () => recoveryPath(o, acct, typed));
    if (viaRecovery) return { status: 'unlocked', via: 'recovery', session: viaRecovery.session, attempts, recoveryKey: viaRecovery.recoveryKey };
  }
  return { status: 'locked', acct, attempts, offer: ['pairing', 'recovery'] };
}

export async function resumeSession(o: { transport: AccountTransport; store: DeviceStore }): Promise<HostedSession | null> {
  const device = await o.store.load();
  if (!device) return null;
  let view: AccountView;
  try { view = await o.transport.account(); } catch (error) {
    if (error instanceof HostedApiError && error.status === 401) return null;
    throw error;
  }
  if (view.account === device.acct) return devicePath(o, device.acct, view);
  if (device.ark) throw otherAccount();
  return null;
}

export const keysChanged = (e: unknown): boolean => e instanceof HostedFlowError && (e.code === 'directory_untrusted' || e.code === 'stale_ark_version');
export async function reopenSession(o: { transport: AccountTransport; store: DeviceStore }, session: HostedSession): Promise<HostedSession | null> {
  const view = await o.transport.account();
  return view.account === session.u.acct && view.ark_version > session.u.arkVersion ? devicePath(o, session.u.acct, view) : null;
}
