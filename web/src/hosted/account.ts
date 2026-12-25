import { type ArkChainLink, type Bytes, type KeyPair, accountKeys, b64url, confirmPrfPath, encodeRecoveryKey, fromB64url, importPublic, newArk, newRecoverySecret, prfSalt, RECOVERY_LETTERS, recoveryKeyPairs, verifyArkChain } from '../e2ee';
import { type DeviceStore, type StoredDevice, type UnverifiedArk, newDeviceKeys, sealDeviceKeys, storeArk, storedArk } from './device-store';
import { type Directory, type Unlocked, directoryItem, liveEntry, unlocked, verifyDirectory } from './directory';
import { HostedApiError, HostedFlowError } from './errors';
import type { AccountTransport, AuthTransport, CreationOptionsJSON, DirectoryItem } from './transport';
import type { Authenticator, Registration } from './webauthn';

export type HostedSession = { u: Unlocked; directory: Directory; device: StoredDevice };

const unchained = () => new HostedFlowError('ark_unchained', 'This device was offered account keys it can’t verify, so it kept its own and opened nothing. Check Settings › Devices on another of your devices before you change anything here.');
export const otherAccount = () => new HostedFlowError('other_account', 'This browser is set up for another Task&I account. To use a different account here, forget this device’s keys first.');
export const keptKeys = (e: unknown): e is HostedFlowError => e instanceof HostedFlowError && (e.code === 'ark_unchained' || e.code === 'other_account');
export async function checkStep(store: DeviceStore, device: StoredDevice, chain: ArkChainLink[] | undefined, u: Unlocked): Promise<UnverifiedArk | undefined> {
  const from = device.ark?.version, to = u.arkVersion;
  if (from === undefined) return undefined;
  if (to < from) throw new HostedFlowError('stale_ark_version', 'The service offered an older account key than this device holds. Nothing was changed here.');
  const kept = await storedArk(store, device, from);
  if (!kept) {
    if (device.chained) throw unchained();
    return from < to ? { from, to } : undefined;
  }
  let reached = from, ask = (await accountKeys(kept)).ask.publicRaw;
  for (let link; reached < to && (link = chain?.find(l => l.ark_version === reached + 1)); reached++) {
    if (!(await verifyArkChain(await importPublic('Ed25519', ask), u.acct, link))) throw unchained();
    ask = fromB64url(link.ask, 32);
  }
  if (reached === to) {
    if (b64url(ask) !== b64url(u.ask.publicRaw)) throw unchained();
    return undefined;
  }
  if (device.chained) throw unchained();
  return { from: reached, to };
}
export async function checkKept(store: DeviceStore, chain: ArkChainLink[] | undefined, u: Unlocked): Promise<UnverifiedArk | undefined> {
  const device = await store.load();
  if (device?.ark && device.acct !== u.acct) throw otherAccount();
  return device?.acct === u.acct ? checkStep(store, device, chain, u) : undefined;
}

export async function openSession(transport: AccountTransport, u: Unlocked, device: StoredDevice): Promise<HostedSession> {
  const directory = await verifyDirectory(u, await transport.account());
  const own = liveEntry(directory, device.id);
  if (!own || own.entry.kind !== 'account' || own.entry.dx !== b64url(device.keys.dx.publicRaw) || own.entry.ds !== b64url(device.keys.ds.publicRaw)) throw new HostedFlowError('directory_untrusted', 'This device is not a certified account device in the directory.');
  return { u, directory, device };
}

export type ConfirmRecoveryKey = (key: string, group: number, again: boolean) => Promise<string | null>;
const normalise = (text: string) => text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
const recoveryGroup = (key: string, group: number): string => key.split('-')[group];
const groupMatches = (key: string, group: number, typed: string): boolean => {
  const text = normalise(typed);
  return (text.length === 5 && text[0] === RECOVERY_LETTERS[group - 1] ? text.slice(1) : text) === recoveryGroup(key, group);
};
async function confirmRecovery(key: string, show: ConfirmRecoveryKey, required: boolean): Promise<boolean> {
  const group = 1 + (crypto.getRandomValues(new Uint8Array(1))[0] % 11);
  for (let again = false; ; again = true) {
    const typed = await show(key, group, again);
    if (typed === null) break;
    if (groupMatches(key, group, typed)) return true;
  }
  if (required) throw new HostedFlowError('recovery_unconfirmed', 'The recovery key was not typed back. Nothing was sent; type it back to continue.');
  return false;
}
type NewRecovery = { key: string; unlock: KeyPair; auth: KeyPair; confirmed: boolean };
export async function newRecovery(show: ConfirmRecoveryKey, required: boolean): Promise<NewRecovery> {
  const drawn = newRecoverySecret(), key = await encodeRecoveryKey(drawn), pairs = await recoveryKeyPairs(drawn);
  return { key, ...pairs, confirmed: await confirmRecovery(key, show, required) };
}
export const recoveryItem = (u: Unlocked, r: NewRecovery): Promise<DirectoryItem> =>
  directoryItem(u, { id: crypto.randomUUID(), kind: 'path', path_kind: 'recovery', dx: r.unlock.publicRaw, ds: r.auth.publicRaw, label: { name: 'Recovery key', confirmed: r.confirmed } });

type PrfOutcome = { status: 'created'; pair: KeyPair } | { status: 'unavailable' | 'refused'; reason: string };
async function checkPrfPath(authenticator: Authenticator, options: CreationOptionsJSON, credentialId: Bytes): Promise<PrfOutcome> {
  const salt = await prfSalt(), request = { challenge: b64url(crypto.getRandomValues(new Uint8Array(32))), rpId: options.rp.id, allowCredentials: [{ id: b64url(credentialId), type: 'public-key' }], userVerification: 'required' };
  const again = (challenge: string) => authenticator.get({ ...request, challenge }, { eval: salt }).catch((error: unknown) => error instanceof Error ? error : new Error(String(error)));
  const first = await again(request.challenge);
  if (first instanceof Error) return { status: 'unavailable', reason: `This passkey was not used again: ${first.message}` };
  if (!first.prf) return { status: 'unavailable', reason: 'This passkey returned no PRF value; it can sign in but not unlock.' };
  const second = await again(b64url(crypto.getRandomValues(new Uint8Array(32))));
  if (second instanceof Error) return { status: 'unavailable', reason: `This passkey was not used a second time: ${second.message}` };
  if (!second.prf) return { status: 'unavailable', reason: 'This passkey returned no PRF value the second time.' };
  try {
    return { status: 'created', pair: await confirmPrfPath({ ...first, prfOutput: first.prf, attachment: first.attachment ?? '' }, { ...second, prfOutput: second.prf, attachment: second.attachment ?? '' }) };
  } catch (error) { return { status: 'refused', reason: (error as Error).message }; }
}
const prfItem = (u: Unlocked, pair: KeyPair, credentialId: Bytes) =>
  directoryItem(u, { id: crypto.randomUUID(), kind: 'path', path_kind: 'prf', dx: pair.publicRaw, label: { name: 'Passkey', credential: b64url(credentialId) } });
export const deviceItem = (u: Unlocked, id: string, dx: Uint8Array, ds: Uint8Array, label: string) =>
  directoryItem(u, { id, kind: 'account', dx, ds, label: { name: label } });

type CreateAccount = {
  transport: AuthTransport & AccountTransport; authenticator: Authenticator; store: DeviceStore;
  name?: string; deviceLabel: string; confirmRecoveryKey: ConfirmRecoveryKey;
  requireRecoveryConfirmation?: boolean;
};
type CreatedAccount = { session: HostedSession; recoveryKey: string; prf: PrfOutcome['status']; prfReason?: string };

export async function createAccount(o: CreateAccount): Promise<CreatedAccount> {
  if ((await o.store.load())?.ark) throw otherAccount();
  const recovery = await newRecovery(o.confirmRecoveryKey, o.requireRecoveryConfirmation ?? true);
  const { account, options } = await o.transport.registerOptions(o.name === undefined ? {} : { name: o.name });
  const registration = await o.authenticator.create(options, { eval: await prfSalt() });
  const step = { sent: false };
  try { return await register(o, recovery, account, options, registration, step); } catch (error) {
    const refused = error instanceof HostedApiError && error.status >= 400 && error.status < 500;
    if (!step.sent || refused) await o.authenticator.forget?.(options.rp.id, registration.credentialId).catch(() => {});
    throw error;
  }
}
async function register(o: CreateAccount, recovery: NewRecovery, account: string, options: CreationOptionsJSON, registration: Registration, step: { sent: boolean }): Promise<CreatedAccount> {
  const prf = registration.prfEnabled ? await checkPrfPath(o.authenticator, options, registration.credentialId) : { status: 'unavailable' as const, reason: 'This passkey does not support PRF; it can sign in but not unlock.' };
  const u = await unlocked(account, 1, newArk()), made = await newDeviceKeys(), { keys } = made, id = crypto.randomUUID();
  const directory = [await deviceItem(u, id, keys.dx.publicRaw, keys.ds.publicRaw, o.deviceLabel), await recoveryItem(u, recovery), ...(prf.status === 'created' ? [await prfItem(u, prf.pair, registration.credentialId)] : [])];
  step.sent = true;
  const done = await o.transport.register({ ask: b64url(u.ask.publicRaw), directory, response: registration.response });
  if (done.account !== account || done.ark_version !== u.arkVersion) throw new HostedFlowError('directory_untrusted', 'The service registered a different account or key version.');
  const session = await openSession(o.transport, u, await storeArk(o.store, await sealDeviceKeys(o.store, u.acct, id, made), u.arkVersion, u.ark));
  return { session, recoveryKey: recovery.key, prf: prf.status, ...(prf.status === 'created' ? {} : { prfReason: prf.reason }) };
}

export async function deleteAccount(transport: Pick<AccountTransport, 'account'> & { deleteAccount(): Promise<void> }, authenticator: Authenticator, known: readonly string[]): Promise<void> {
  const passkeys = await transport.account().then(a => a.passkeys.map(p => p.id), () => known);
  await transport.deleteAccount();
  for (const id of passkeys) await authenticator.forget?.(undefined, fromB64url(id)).catch(() => {});
}

export async function addPasskey(transport: AccountTransport, authenticator: Authenticator, u: Unlocked, name?: string, enrolment: DirectoryItem[] = []): Promise<{ id: string; device?: string; prf: PrfOutcome['status'] }> {
  const { options } = await transport.passkeyOptions(name === undefined ? {} : { name });
  const registration = await authenticator.create(options, { eval: await prfSalt() });
  const prf = registration.prfEnabled ? await checkPrfPath(authenticator, options, registration.credentialId) : { status: 'unavailable' as const, reason: '' };
  const directory = [...enrolment, ...(prf.status === 'created' ? [await prfItem(u, prf.pair, registration.credentialId)] : [])];
  const { id, device } = await transport.addPasskey({ ark_version: u.arkVersion, directory, response: registration.response });
  return { id, ...(device ? { device } : {}), prf: prf.status };
}

export async function enrol(store: DeviceStore, u: Unlocked, label: string, send: (item: DirectoryItem) => Promise<void>, o: { again?: StoredDevice; step?: UnverifiedArk } = {}): Promise<StoredDevice> {
  const device = o.again ?? await sealDeviceKeys(store, u.acct, crypto.randomUUID(), await newDeviceKeys());
  await store.setPending(device);
  await send(await deviceItem(u, device.id, device.keys.dx.publicRaw, device.keys.ds.publicRaw, label));
  return adopt(store, u, device, o.step);
}
async function adopt(store: DeviceStore, u: Unlocked, device: StoredDevice, step?: UnverifiedArk): Promise<StoredDevice> {
  const kept = await storeArk(store, device, u.arkVersion, u.ark, step);
  await store.setPending(null);
  return kept;
}
export async function enrolDevice(transport: AccountTransport, store: DeviceStore, u: Unlocked, label: string, directory: Directory, step?: UnverifiedArk): Promise<HostedSession> {
  const pending = await store.pending(), own = pending?.acct === u.acct ? pending : null;
  const listed = own ? liveEntry(directory, own.id)?.entry : undefined;
  if (own && listed) {
    if (listed.kind !== 'account' || listed.dx !== b64url(own.keys.dx.publicRaw) || listed.ds !== b64url(own.keys.ds.publicRaw)) throw new HostedFlowError('directory_untrusted', 'The service lists this device’s pending enrolment with other keys. Nothing was changed here.');
    return openSession(transport, u, await adopt(store, u, own, step));
  }
  const unknown = own && ![...directory.entries, ...directory.rejected].some(e => e.entry.id === own.id);
  return openSession(transport, u, await enrol(store, u, label, async item => { await transport.addDevice({ ark_version: u.arkVersion, directory: [item] }); }, { again: unknown ? own : undefined, step }));
}
