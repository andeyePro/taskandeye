import { type Bytes, type DirectoryEntry, type KeyPair, accountKeys, aesGcmDecrypt, aesGcmEncrypt, b64url, canonical, fromB64url, hkdfLabel, parseCanonical, sealArk, verifyEntry, validateEntry, certifyEntry } from '../e2ee';
import { HostedFlowError } from './errors';
import type { AccountView, ArkWrap, DirectoryItem, ListedEntry } from './transport';

export type Unlocked = { acct: string; arkVersion: number; ark: Bytes; ask: KeyPair; krk: Bytes };
export async function unlocked(acct: string, arkVersion: number, ark: Bytes): Promise<Unlocked> {
  return { acct, arkVersion, ark, ...(await accountKeys(ark)) };
}

type Label = { name: string; credential?: string; confirmed?: boolean };
const labelKey = (ark: Uint8Array) => hkdfLabel(ark, new Uint8Array(0), 'taskandeye-e2ee-v1/label', 32);
export async function sealLabel(ark: Uint8Array, acct: string, id: string, label: Label): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ct = await aesGcmEncrypt(await labelKey(ark), nonce, canonical(label), canonical({ acct, id }));
  const out = new Uint8Array(12 + ct.length); out.set(nonce); out.set(ct, 12);
  return b64url(out);
}
async function openLabel(ark: Uint8Array, acct: string, id: string, labelCt: string): Promise<Label | null> {
  try {
    const raw = fromB64url(labelCt);
    const value = parseCanonical(await aesGcmDecrypt(await labelKey(ark), raw.slice(0, 12), raw.slice(12), canonical({ acct, id }))) as Label;
    return value && typeof value.name === 'string' ? value : null;
  } catch { return null; }
}

type EntryFields = { id: string; kind: DirectoryEntry['kind']; dx: Uint8Array; ds?: Uint8Array; path_kind?: 'prf' | 'recovery'; label: Label; created?: string };
async function makeEntry(u: Unlocked, f: EntryFields): Promise<DirectoryEntry> {
  return validateEntry({
    acct: u.acct, created: f.created ?? new Date().toISOString(), dx: b64url(f.dx), ...(f.ds ? { ds: b64url(f.ds) } : {}),
    id: f.id, kind: f.kind, label_ct: await sealLabel(u.ark, u.acct, f.id, f.label), ...(f.path_kind ? { path_kind: f.path_kind } : {}),
  });
}
export async function directoryItem(u: Unlocked, f: EntryFields): Promise<DirectoryItem> {
  const entry = await makeEntry(u, f);
  return { ark: await sealArk(f.dx, { acct: u.acct, arkVersion: u.arkVersion, path: f.id }, u.ark), cert: await certifyEntry(u.ask.privateKey, entry), entry };
}

export type VerifiedEntry = { entry: DirectoryEntry; cert: string; revoked: string | null; label: Label | null };
export type Directory = { entries: VerifiedEntry[]; rejected: ListedEntry[]; wraps: ArkWrap[]; passkeys: string[]; workspaces: string[]; emailInbox: boolean };

export async function verifyDirectory(u: Unlocked, view: AccountView): Promise<Directory> {
  if (view.account !== u.acct) throw new HostedFlowError('directory_untrusted', 'The service answered for a different account.');
  if (view.ark_version !== u.arkVersion) throw new HostedFlowError('stale_ark_version', `The account key is at version ${view.ark_version}; this device holds version ${u.arkVersion}.`);
  const entries: VerifiedEntry[] = [], rejected: ListedEntry[] = [];
  for (const item of view.directory) {
    try {
      if (item.entry.acct !== u.acct) throw new Error('account');
      await verifyEntry(u.ask.publicKey, item.entry, item.cert);
      entries.push({ entry: item.entry, cert: item.cert, revoked: item.revoked, label: await openLabel(u.ark, u.acct, item.entry.id, item.entry.label_ct) });
    } catch { rejected.push(item); }
  }
  return { entries, rejected, wraps: view.wraps, passkeys: view.passkeys.map(p => p.id), workspaces: view.workspaces.map(w => w.ws), emailInbox: view.email_inbox === true };
}
export const live = (d: Directory): VerifiedEntry[] => d.entries.filter(e => e.revoked === null);
export const liveEntry = (d: Directory, id: string): VerifiedEntry | undefined => live(d).find(e => e.entry.id === id);
export function signerKey(d: Directory, dev: string): Uint8Array {
  const found = liveEntry(d, dev);
  if (!found || found.entry.kind !== 'account' || !found.entry.ds) throw new HostedFlowError('directory_untrusted', 'This envelope was signed by a device with no valid certificate.');
  return fromB64url(found.entry.ds, 32);
}

type Protection = { protected: boolean; recovery: 'confirmed' | 'unconfirmed' | 'missing'; prfPasskeys: number; devices: number; add: ('recovery_key' | 'confirm_recovery_key' | 'passkey_or_device')[] };
export function protection(d: Directory): Protection {
  const entries = live(d), recovery = entries.filter(e => e.entry.path_kind === 'recovery');
  const state = !recovery.length ? 'missing' : recovery.some(e => e.label?.confirmed === true) ? 'confirmed' : 'unconfirmed';
  const credentials = new Set(entries.filter(e => e.entry.path_kind === 'prf' && e.label?.credential && d.passkeys.includes(e.label.credential)).map(e => e.label!.credential));
  const devices = entries.filter(e => e.entry.kind === 'account').length, others = credentials.size + devices;
  const add: Protection['add'] = [];
  if (state === 'missing') add.push('recovery_key'); else if (state === 'unconfirmed') add.push('confirm_recovery_key');
  if (others < 2) add.push('passkey_or_device');
  return { protected: state === 'confirmed' && others >= 2, recovery: state, prfPasskeys: credentials.size, devices, add };
}
