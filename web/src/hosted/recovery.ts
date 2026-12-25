import { type KeyPair, type Keyring, AeadError, b64url, certifyEntry, decodeRecoveryKey, fromB64url, openArk, prfSalt, recoveryKeyPairs, revokeAccountDevice, signArkChain, signLabelled } from '../e2ee';
import { type ConfirmRecoveryKey, type HostedSession, addPasskey, checkKept, enrol, newRecovery, openSession, recoveryItem } from './account';
import { repostRevokedRows } from './agents';
import { type DeviceStore, type StoredDevice, type UnverifiedArk, storeArk, storedArk } from './device-store';
import { type Unlocked, live, liveEntry, sealLabel, unlocked, verifyDirectory } from './directory';
import { type PushResult, loadKeyring, openDoc, prepareDoc, pushDoc } from './doc-channel';
import { HostedApiError, HostedFlowError } from './errors';
import type { AccountTransport, AuthTransport, GrantTransport, RevokeBody, WorkspaceTransport } from './transport';
import { reopenSession, resumeSession } from './unlock';
import type { Authenticator } from './webauthn';

const RECOVER_LABEL = 'taskandeye-e2ee-v1/recover';
type RecoveryKeys = { unlock: KeyPair; auth: KeyPair };
export async function recoveryKeys(typed: string): Promise<RecoveryKeys> {
  let secret;
  try { secret = await decodeRecoveryKey(typed); } catch (error) { throw new HostedFlowError('recovery_key_invalid', (error as Error).message, error); }
  return recoveryKeyPairs(secret);
}
export async function openRecovery(transport: AuthTransport, keys: RecoveryKeys, store: DeviceStore): Promise<{ u: Unlocked; path: string; step: UnverifiedArk | undefined }> {
  const key = b64url(keys.auth.publicRaw), { nonce } = await transport.recoverChallenge({ key });
  let answer;
  try { answer = await transport.recover({ key, nonce, sig: b64url(await signLabelled(keys.auth.privateKey, RECOVER_LABEL, fromB64url(nonce, 32), keys.auth.publicRaw)) }); } catch (error) {
    if (error instanceof HostedApiError && error.status === 401) throw new HostedFlowError('recovery_failed', 'No account opens with this recovery key. Either making the account was never finished, so start again with Create account, or a newer key has replaced this one.', error);
    throw error;
  }
  const { account, ark, ark_chain } = answer;
  let bytes;
  try { bytes = await openArk(keys.unlock, { acct: account, arkVersion: ark.ark_version, path: ark.path }, ark.sealed); } catch (error) {
    throw new HostedFlowError('recovery_failed', error instanceof AeadError ? 'This recovery key does not open the account.' : 'The recovery copy was damaged.', error);
  }
  const u = await unlocked(account, ark.ark_version, bytes);
  return { u, path: ark.path, step: await checkKept(store, ark_chain, u) };
}

type FinishRecovery = { transport: AuthTransport & AccountTransport; authenticator: Authenticator; store: DeviceStore; deviceLabel: string; confirmRecoveryKey: ConfirmRecoveryKey; requireRecoveryConfirmation?: boolean };

export async function finishRecovery(o: FinishRecovery, u: Unlocked, used: { path: string; unlock: KeyPair; step: UnverifiedArk | undefined }): Promise<{ session: HostedSession; recoveryKey: string }> {
  const recovery = await newRecovery(o.confirmRecoveryKey, o.requireRecoveryConfirmation ?? true), path = await recoveryItem(u, recovery);
  const device = await enrol(o.store, u, o.deviceLabel, async item => { await o.transport.addDevice({ ark_version: u.arkVersion, directory: [item, path] }); }, { step: used.step });
  await signInAgain(o, u);
  return { session: await replaced(o.transport, u, device, used.path), recoveryKey: recovery.key };
}
async function signInAgain(o: FinishRecovery, u: Unlocked): Promise<void> {
  const { options } = await o.transport.loginOptions();
  const signedIn = await o.transport.login({ response: (await o.authenticator.get(options, { eval: await prfSalt() })).response });
  if (signedIn.account !== u.acct) throw new HostedFlowError('recovery_failed', 'The passkey signed in to a different account.');
}
async function replaced(transport: AccountTransport, u: Unlocked, device: StoredDevice, used: string): Promise<HostedSession> {
  const session = await openSession(transport, u, device);
  if (liveEntry(session.directory, used)) throw new HostedFlowError('directory_untrusted', 'The used recovery key is still listed.');
  return session;
}

type RecoverAccount = FinishRecovery & { recoveryKey: string; passkeyName?: string };

export async function recoverAccount(o: RecoverAccount): Promise<{ session: HostedSession; recoveryKey: string }> {
  const keys = await recoveryKeys(o.recoveryKey), { u, path, step } = await openRecovery(o.transport, keys, o.store);
  const recovery = await newRecovery(o.confirmRecoveryKey, o.requireRecoveryConfirmation ?? true), newPath = await recoveryItem(u, recovery);
  let holds = false;
  const device = await enrol(o.store, u, o.deviceLabel, async item => {
    const added = await addPasskey(o.transport, o.authenticator, u, o.passkeyName, [item, newPath]).catch((e: unknown) => { if ((e as HostedFlowError)?.code !== 'passkey_exists') throw e; holds = true; return null; });
    if (!added) await o.transport.addDevice({ ark_version: u.arkVersion, directory: [item, newPath] });
    else if (added.device !== item.entry.id) throw new HostedFlowError('directory_untrusted', 'The service bound the new session to a different device.');
  }, { step });
  if (holds) await signInAgain(o, u);
  return { session: await replaced(o.transport, u, device, path), recoveryKey: recovery.key };
}

export async function rotateRecovery(session: HostedSession, transport: AccountTransport, confirmRecoveryKey: ConfirmRecoveryKey): Promise<{ session: HostedSession; recoveryKey: string }> {
  const { u } = session, old = live(await verifyDirectory(u, await transport.account())).filter(e => e.entry.path_kind === 'recovery');
  if (old.length !== 1) throw new HostedFlowError('directory_untrusted', 'This account does not have exactly one recovery key.');
  const recovery = await newRecovery(confirmRecoveryKey, true), path = await recoveryItem(u, recovery);
  try { await transport.rotateRecovery({ ark_version: u.arkVersion, directory: [path], replaces: old[0].entry.id }); } catch (error) {
    if (error instanceof HostedApiError && (error.reason === 'stale_ark_version' || error.reason === 'recovery_replaced')) throw new HostedFlowError('stale_ark_version', 'Another device changed the recovery key or the account keys first. Nothing was changed here; reopen Account & devices to see it.', error);
    throw error;
  }
  const rotated = await openSession(transport, u, session.device);
  if (liveEntry(rotated.directory, old[0].entry.id) || !liveEntry(rotated.directory, path.entry.id)) throw new HostedFlowError('directory_untrusted', 'The service did not replace the recovery key.');
  return { session: rotated, recoveryKey: recovery.key };
}

export async function revokeDevice(session: HostedSession, transport: AccountTransport & WorkspaceTransport & GrantTransport, store: DeviceStore, id: string, wait = sleep): Promise<{ session: HostedSession; keyrings: Keyring[]; republished: PushResult[] }> {
  if (id === session.device.id) throw new HostedFlowError('directory_untrusted', 'Revoke this device from another one.');
  const { u } = session, directory = await verifyDirectory(u, await transport.account());
  if (liveEntry(directory, id)?.entry.kind !== 'account') throw new HostedFlowError('directory_untrusted', 'That device is not a live account device of this account.');
  const remaining = live(directory).filter(e => e.entry.id !== id), current = { ...session, directory };
  const keyrings: Keyring[] = [], republished: PushResult[] = [];
  for (const ws of directory.workspaces) {
    const keyring = await loadKeyring(current, transport, ws, store);
    keyrings.push(keyring);
    for (let tries = 0; ; tries++) {
      const { version, envelope } = await transport.getDoc(ws);
      if (envelope?.h.dev !== id) break;
      const pushed = await pushDoc(transport, ws, await prepareDoc(current, keyring, ws, await openDoc(current, keyring, ws, version, envelope), version));
      republished.push(pushed);
      if (pushed.status === 'accepted') break;
      if (tries) throw new HostedFlowError('doc_rejected', 'That device is still writing. Try again.');
    }
    await repostRevokedRows(current, transport, keyring, ws, id);
  }
  const bundle = await revokeAccountDevice({ acct: u.acct, arkVersion: u.arkVersion, revoked: id, remaining: remaining.map(e => e.entry), keyrings });
  const next = await unlocked(u.acct, bundle.arkVersion, bundle.ark), certified: RevokeBody['next']['directory'] = [];
  for (const { entry, label } of remaining) {
    const relabelled = { ...entry, label_ct: label ? await sealLabel(next.ark, u.acct, entry.id, label) : entry.label_ct };
    certified.push({ cert: await certifyEntry(next.ask.privateKey, relabelled), entry: relabelled });
  }
  const body: RevokeBody = { ark_version: u.arkVersion, next: {
    ark_version: next.arkVersion, ask: b64url(next.ask.publicRaw), chain: (await signArkChain(u.ask.privateKey, u.acct, next.arkVersion, next.ask.publicRaw)).sig, directory: certified, wraps: bundle.sealed.map(s => ({ path: s.path, sealed: s.sealed })),
    keyrings: bundle.documents.map((keyring, i) => ({ epoch: bundle.keyrings[i].epoch, keyring, ws: keyring.ws })),
  } };
  const pending: Pending = { version: next.arkVersion, ark: (await storeArk(sealOnly(store), session.device, next.arkVersion, next.ark)).ark!, keyrings: body.next.keyrings };
  await store.save({ ...session.device, pending } as Kept);
  const revoke = async () => {
    for (let tries = 0; ; tries++) {
      try { return await transport.revokeDevice(id, body, tries < 2 ? '1' : 'keep_going'); } catch (error) {
        if (tries > 1 || !(error instanceof HostedApiError) || error.reason !== 'checkpoint_signer') throw error;
        for (const keyring of keyrings) await repostRevokedRows(current, transport, keyring, keyring.ws, id);
      }
    }
  };
  try { await revoke(); } catch (error) {
    const verdict = error instanceof HostedApiError && error.status >= 400 && error.status < 500 ? 'no' : await landed(transport, next, session.device, [2000, 5000, 10000], wait);
    if (verdict === 'no') await store.save(session.device);
    if (verdict !== 'yes') throw error instanceof HostedApiError && error.reason === 'stale_ark_version' ? new HostedFlowError('stale_ark_version', 'Another device changed the account keys first. Unlock again and retry.', error) : error;
  }
  const device = await finishRevocation(transport, store, { ...session.device, pending });
  return { session: await openSession(transport, next, device), keyrings: bundle.keyrings, republished };
}

type Pending = { version: number; ark: NonNullable<StoredDevice['ark']>; keyrings: RevokeBody['next']['keyrings'] };
type Kept = StoredDevice & { pending?: Pending };
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const sealOnly = (store: DeviceStore): DeviceStore => ({ load: () => store.load(), save: async () => {}, clear: () => store.clear(), storageKey: () => store.storageKey(), pending: () => store.pending(), setPending: async () => {}, epoch: ws => store.epoch(ws), sawEpoch: async () => {} });
async function landed(transport: AccountTransport, next: Unlocked, device: StoredDevice, waits: number[], wait: (ms: number) => Promise<void>): Promise<'yes' | 'no' | 'unknown'> {
  let verdict: 'no' | 'unknown' = 'unknown';
  for (const ms of [0, ...waits]) {
    if (ms) await wait(ms);
    try { await openSession(transport, next, device); return 'yes'; } catch (error) {
      if (error instanceof HostedFlowError && (error.code === 'stale_ark_version' || error.code === 'directory_untrusted')) verdict = 'no';
    }
  }
  return verdict;
}
async function finishRevocation(transport: WorkspaceTransport, store: DeviceStore, device: Kept & { pending: Pending }): Promise<StoredDevice> {
  const promoted = { ...device, ark: device.pending.ark };
  await store.save(promoted);
  const left: Pending['keyrings'] = [];
  let failure: unknown;
  for (const k of device.pending.keyrings) {
    try { if ((await transport.keyring(k.ws)).epoch < k.epoch) await transport.rotate(k.ws, { epoch: k.epoch, keyring: k.keyring }); } catch (error) {
      if (error instanceof HostedApiError && (error.status === 404 || error.code === 'E_EPOCH')) continue;
      left.push(k); failure ??= error;
    }
  }
  const done = { ...promoted, pending: left.length ? { ...device.pending, keyrings: left } : undefined };
  await store.save(done);
  if (left.length) throw failure;
  return done;
}
export async function settleRevocation(transport: AccountTransport & WorkspaceTransport, store: DeviceStore): Promise<boolean> {
  const device = await store.load() as Kept | null, pending = device?.pending;
  if (!device || !pending) return false;
  if (device.ark?.version !== pending.version) {
    const ark = await storedArk(store, { ...device, ark: pending.ark }, pending.version);
    const verdict = ark ? await landed(transport, await unlocked(device.acct, pending.version, ark), device, [], sleep) : 'no';
    if (verdict === 'no') await store.save({ ...device, pending: undefined } as Kept);
    if (verdict !== 'yes') return false;
  }
  await finishRevocation(transport, store, { ...device, pending });
  return true;
}

export async function reopenWorkspace(o: { transport: AccountTransport & WorkspaceTransport; store: DeviceStore }, session: HostedSession, ws: string): Promise<{ session: HostedSession; keyring: Keyring } | 'pending' | null> {
  await settleRevocation(o.transport, o.store).catch(() => false);
  try {
    const next = await reopenSession(o, session);
    return next && { session: next, keyring: await loadKeyring(next, o.transport, ws, o.store) };
  } catch (error) {
    if ((await o.store.load() as Kept | null)?.pending) return 'pending';
    throw error;
  }
}

type RevokeMany = { removed?: (count: number, total: number, result: { session: HostedSession; keyrings: Keyring[] }) => void; wait?: (ms: number) => Promise<void> };
export async function revokeDevices(session: HostedSession, transport: AccountTransport & WorkspaceTransport & GrantTransport, store: DeviceStore, ids: string[], o: RevokeMany = {}): Promise<HostedSession> {
  const wait = o.wait ?? sleep;
  await settleRevocation(transport, store).catch(() => false);
  if ((await store.load())?.ark?.version !== session.u.arkVersion) session = await resumeSession({ transport, store }) ?? session;
  for (const [i, id] of ids.entries()) {
    for (let waits = 0, unlocks = 0; liveEntry(session.directory, id)?.entry.kind === 'account';) {
      try {
        const result = await revokeDevice(session, transport, store, id, wait);
        session = result.session; o.removed?.(i + 1, ids.length, result);
      } catch (error) {
        if (error instanceof HostedApiError && error.code === 'E_RATE_LIMITED' && waits++ < 3) { await wait(Number(error.details.retry_after_ms) || 60_000); continue; }
        if (!(error instanceof HostedFlowError && error.code === 'stale_ark_version') || unlocks++) throw error;
        const again = await resumeSession({ transport, store });
        if (!again) throw error;
        session = again;
        if (liveEntry(session.directory, id)?.entry.kind !== 'account') o.removed?.(i + 1, ids.length, { session, keyrings: [] });
      }
    }
  }
  return session;
}
