import { type Bytes, b64url, concat, fromB64url, labelled, utf8 } from './bytes';
import { canonical } from './canonical';
import { FormatError, NonceReuseError } from './errors';
import { type KeyPair, aesGcmDecrypt, aesGcmEncrypt, generateKeyPair, hkdf, importPublic, x25519 } from './primitives';

export type Purpose = 'ark' | 'grant' | 'pair' | 'inbox';
export type Sealed = { ct: string; epk: string };
const PURPOSES: readonly string[] = ['ark', 'grant', 'pair', 'inbox'];
const spent = new WeakSet<CryptoKey>();

const adBytes = (ad: unknown): Uint8Array => ad instanceof Uint8Array ? ad : canonical(ad);
async function sealKey(ss: Uint8Array, ePub: Uint8Array, rPub: Uint8Array, purpose: Purpose): Promise<Bytes> {
  if (!PURPOSES.includes(purpose)) throw new FormatError('Seal purpose must be ark, grant, pair or inbox.');
  return hkdf(ss, concat(ePub, rPub), labelled('taskandeye-e2ee-v1/seal', utf8(purpose)), 44);
}

export async function seal(recipientPublic: Uint8Array, purpose: Purpose, ad: unknown, plaintext: Uint8Array, ephemeral?: KeyPair): Promise<Sealed> {
  const e = ephemeral ?? await generateKeyPair('X25519');
  if (spent.has(e.privateKey)) throw new NonceReuseError();
  spent.add(e.privateKey);
  const ss = await x25519(e.privateKey, await importPublic('X25519', recipientPublic));
  const okm = await sealKey(ss, e.publicRaw, recipientPublic, purpose);
  return { ct: b64url(await aesGcmEncrypt(okm.slice(0, 32), okm.slice(32, 44), plaintext, adBytes(ad))), epk: b64url(e.publicRaw) };
}

export async function openSealed(recipient: KeyPair, purpose: Purpose, ad: unknown, sealed: Sealed): Promise<Bytes> {
  if (!sealed || typeof sealed !== 'object' || Object.keys(sealed).sort().join() !== 'ct,epk') throw new FormatError('A sealed value is exactly {ct, epk}.');
  const ePub = fromB64url(sealed.epk, 32);
  const ss = await x25519(recipient.privateKey, await importPublic('X25519', ePub));
  const okm = await sealKey(ss, ePub, recipient.publicRaw, purpose);
  return aesGcmDecrypt(okm.slice(0, 32), okm.slice(32, 44), fromB64url(sealed.ct), adBytes(ad));
}
