import { type Bytes, b64url, copy, fromB64url, isUuid, randomBytes, utf8, uuidBytes } from './bytes';
import { canonical } from './canonical';
import { FormatError, NonceReuseError } from './errors';
import { ContentBaseKey } from './envelope';
import { aesGcmDecrypt, aesGcmEncrypt, hkdf } from './primitives';

type KeyName = 'wsk' | 'wik' | 'lk';
type WrappedKey = { ct: string; name: KeyName; nonce: string; version: number };
export type KeyringDocument = { acct: string; ark_version: number; entries: WrappedKey[]; ws: string };

const keyringKek = (krk: Uint8Array, ws: string): Promise<Bytes> => hkdf(krk, uuidBytes(ws), utf8('taskandeye-e2ee-v1/keyring-wrap'), 32);
const wrapAd = (acct: string, arkVersion: number, name: KeyName, version: number, ws: string) => canonical({ acct, ark_version: arkVersion, name, version, ws });

async function wrapKey(kek: Uint8Array, acct: string, arkVersion: number, ws: string, name: KeyName, version: number, key: Uint8Array, nonce: Uint8Array = randomBytes(12)): Promise<WrappedKey> {
  return { ct: b64url(await aesGcmEncrypt(kek, nonce, key, wrapAd(acct, arkVersion, name, version, ws))), name, nonce: b64url(nonce), version };
}
async function unwrapKey(kek: Uint8Array, acct: string, arkVersion: number, ws: string, entry: WrappedKey): Promise<Bytes> {
  const key = await aesGcmDecrypt(kek, fromB64url(entry.nonce, 12), fromB64url(entry.ct), wrapAd(acct, arkVersion, entry.name, entry.version, ws));
  if (key.length !== 32) throw new FormatError('A wrapped workspace key is 32 bytes.');
  return key;
}

export class Keyring {
  readonly #baseKeys = new Map<number, ContentBaseKey>();
  private constructor(readonly acct: string, readonly ws: string, readonly wsk: readonly Bytes[], readonly wik: Bytes, readonly lk: readonly Bytes[]) {
    if (!isUuid(acct) || !isUuid(ws)) throw new FormatError('Keyring ids must be lowercase UUIDs.');
    if (!wsk.length || !lk.length || [...wsk, wik, ...lk].some(k => k.length !== 32)) throw new FormatError('Keyring keys are 32 bytes, with at least WSK_0 and one LK.');
  }
  static create(acct: string, ws: string, keys?: { wsk: Uint8Array; wik: Uint8Array; lk: Uint8Array }): Keyring {
    return new Keyring(acct, ws, [copy(keys?.wsk ?? randomBytes(32))], copy(keys?.wik ?? randomBytes(32)), [copy(keys?.lk ?? randomBytes(32))]);
  }
  get epoch(): number { return this.wsk.length - 1; }
  get leaseKey(): Bytes { return this.lk[this.lk.length - 1]; }
  baseKey(epoch = this.epoch): ContentBaseKey {
    if (!Number.isSafeInteger(epoch) || epoch < 0 || epoch > this.epoch) throw new FormatError(`This keyring has no epoch ${epoch}.`);
    let key = this.#baseKeys.get(epoch);
    if (!key) { key = ContentBaseKey.workspace(epoch, this.wsk[epoch]); this.#baseKeys.set(epoch, key); }
    return key;
  }
  baseKeyFor(ref: string): ContentBaseKey {
    const m = /^ws:(0|[1-9][0-9]*)$/.exec(ref);
    if (!m) throw new FormatError(`${ref} is not a workspace key reference.`);
    return this.baseKey(Number(m[1]));
  }
  rotateOnRevoke(next?: { wsk: Uint8Array; lk: Uint8Array }): Keyring {
    return new Keyring(this.acct, this.ws, [...this.wsk, copy(next?.wsk ?? randomBytes(32))], this.wik, [...this.lk, copy(next?.lk ?? randomBytes(32))]);
  }
  rotateLeaseKey(next: Uint8Array = randomBytes(32)): Keyring {
    return new Keyring(this.acct, this.ws, this.wsk, this.wik, [...this.lk, copy(next)]);
  }
  async wrap(krk: Uint8Array, arkVersion: number, nonces?: Uint8Array[]): Promise<KeyringDocument> {
    const kek = await keyringKek(krk, this.ws), plan: [KeyName, number, Bytes][] = [...this.wsk.map((k, e) => ['wsk', e, k] as [KeyName, number, Bytes]), ['wik', 0, this.wik], ...this.lk.map((k, v) => ['lk', v, k] as [KeyName, number, Bytes])];
    if (nonces && (nonces.length !== plan.length || new Set(nonces.map(b64url)).size !== nonces.length)) throw new NonceReuseError();
    const entries: WrappedKey[] = [];
    for (const [i, [name, version, key]] of plan.entries()) entries.push(await wrapKey(kek, this.acct, arkVersion, this.ws, name, version, key, nonces?.[i]));
    return { acct: this.acct, ark_version: arkVersion, entries, ws: this.ws };
  }
  static async unwrap(doc: KeyringDocument, krk: Uint8Array): Promise<Keyring> {
    if (!doc || !Array.isArray(doc.entries) || !Number.isSafeInteger(doc.ark_version)) throw new FormatError('Not a keyring document.');
    const kek = await keyringKek(krk, doc.ws), found: Record<KeyName, Bytes[]> = { wsk: [], wik: [], lk: [] };
    for (const entry of doc.entries) {
      if (!Object.hasOwn(found, entry.name) || !Number.isSafeInteger(entry.version) || found[entry.name][entry.version]) throw new FormatError('Keyring entry is unknown or repeated.');
      found[entry.name][entry.version] = await unwrapKey(kek, doc.acct, doc.ark_version, doc.ws, entry);
    }
    const dense = (keys: Bytes[]) => keys.length === Object.keys(keys).length;
    if (!dense(found.wsk) || !dense(found.lk) || found.wik.length !== 1 || !found.wik[0]) throw new FormatError('Keyring has a missing epoch, lease key or WIK.');
    return new Keyring(doc.acct, doc.ws, found.wsk, found.wik[0], found.lk);
  }
}
