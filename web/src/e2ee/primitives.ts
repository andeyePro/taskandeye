import { type Bytes, concat, fromB64url, labelled, utf8 } from './bytes';
import { AeadError, E2eeError, FormatError, UnsupportedError } from './errors';

const subtle = (): SubtleCrypto => {
  if (!globalThis.crypto?.subtle) throw new UnsupportedError('SubtleCrypto');
  return globalThis.crypto.subtle;
};
async function call<T>(primitive: string, run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (error) {
    if (error instanceof E2eeError) throw error;
    if ((error as DOMException)?.name === 'NotSupportedError') throw new UnsupportedError(primitive);
    throw new FormatError(`${primitive} refused its input.`);
  }
}

export async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Promise<Bytes> {
  return call('HKDF-SHA-256', async () => {
    const key = await subtle().importKey('raw', ikm as Bytes, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as Bytes, info: info as Bytes }, key, length * 8));
  });
}
export const hkdfLabel = (ikm: Uint8Array, salt: Uint8Array, label: string, length: number): Promise<Bytes> => hkdf(ikm, salt, utf8(label), length);

export async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Bytes> {
  return call('HMAC-SHA-256', async () => {
    const k = await subtle().importKey('raw', key as Bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await subtle().sign('HMAC', k, data as Bytes));
  });
}

export async function aesGcmEncrypt(key: Uint8Array, nonce: Uint8Array, plaintext: Uint8Array, ad: Uint8Array): Promise<Bytes> {
  if (key.length !== 32 || nonce.length !== 12) throw new FormatError('AES-256-GCM needs a 32-byte key and a 12-byte nonce.');
  return call('AES-256-GCM', async () => {
    const k = await subtle().importKey('raw', key as Bytes, 'AES-GCM', false, ['encrypt']);
    return new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: nonce as Bytes, additionalData: ad as Bytes, tagLength: 128 }, k, plaintext as Bytes));
  });
}
export async function aesGcmDecrypt(key: Uint8Array, nonce: Uint8Array, ciphertext: Uint8Array, ad: Uint8Array): Promise<Bytes> {
  if (key.length !== 32 || nonce.length !== 12) throw new FormatError('AES-256-GCM needs a 32-byte key and a 12-byte nonce.');
  const k = await call('AES-256-GCM', () => subtle().importKey('raw', key as Bytes, 'AES-GCM', false, ['decrypt']));
  try {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: nonce as Bytes, additionalData: ad as Bytes, tagLength: 128 }, k, ciphertext as Bytes));
  } catch { throw new AeadError(); }
}

const PKCS8 = { X25519: '302e020100300506032b656e04220420', Ed25519: '302e020100300506032b657004220420' } as const;
type Curve = keyof typeof PKCS8;
export type KeyPair = { privateKey: CryptoKey; publicKey: CryptoKey; publicRaw: Bytes };
const usages = (curve: Curve): { priv: KeyUsage[]; pub: KeyUsage[] } => curve === 'X25519' ? { priv: ['deriveBits'], pub: [] } : { priv: ['sign'], pub: ['verify'] };

export async function publicRaw(key: CryptoKey): Promise<Bytes> {
  return new Uint8Array(await call(key.algorithm.name, () => subtle().exportKey('raw', key)));
}
export async function importPublic(curve: Curve, raw: Uint8Array): Promise<CryptoKey> {
  if (raw.length !== 32) throw new FormatError(`${curve} public keys are 32 bytes.`);
  return call(curve, () => subtle().importKey('raw', raw as Bytes, { name: curve }, true, usages(curve).pub));
}
export async function generateKeyPair(curve: Curve): Promise<KeyPair> {
  const pair = await call(curve, () => subtle().generateKey({ name: curve }, false, [...usages(curve).priv, ...usages(curve).pub]) as Promise<CryptoKeyPair>);
  return { privateKey: pair.privateKey, publicKey: pair.publicKey, publicRaw: await publicRaw(pair.publicKey) };
}
export async function keyPairFromSeed(curve: Curve, seed: Uint8Array): Promise<KeyPair> {
  if (seed.length !== 32) throw new FormatError(`${curve} seeds are 32 bytes.`);
  const pkcs8 = concat(Uint8Array.from(PKCS8[curve].match(/../g)!, h => parseInt(h, 16)), seed);
  return call(curve, async () => {
    const temporary = await subtle().importKey('pkcs8', pkcs8, { name: curve }, true, usages(curve).priv);
    const jwk = await subtle().exportKey('jwk', temporary);
    if (typeof jwk.x !== 'string') throw new UnsupportedError(`${curve} public key derivation`);
    const raw = fromB64url(jwk.x, 32);
    const privateKey = await subtle().importKey('pkcs8', pkcs8, { name: curve }, false, usages(curve).priv);
    return { privateKey, publicKey: await importPublic(curve, raw), publicRaw: raw };
  });
}
export async function x25519(privateKey: CryptoKey, publicKey: CryptoKey): Promise<Bytes> {
  return new Uint8Array(await call('X25519', () => subtle().deriveBits({ name: 'X25519', public: publicKey } as EcdhKeyDeriveParams, privateKey, 256)));
}
export async function ed25519Sign(privateKey: CryptoKey, message: Uint8Array): Promise<Bytes> {
  return new Uint8Array(await call('Ed25519', () => subtle().sign({ name: 'Ed25519' }, privateKey, message as Bytes)));
}
export async function ed25519Verify(publicKey: CryptoKey, signature: Uint8Array, message: Uint8Array): Promise<boolean> {
  if (signature.length !== 64) return false;
  return call('Ed25519', () => subtle().verify({ name: 'Ed25519' }, publicKey, signature as Bytes, message as Bytes));
}
export const signLabelled = (key: CryptoKey, label: string, ...parts: Uint8Array[]): Promise<Bytes> => ed25519Sign(key, labelled(label, ...parts));

export async function missingPrimitives(): Promise<string[]> {
  const missing: string[] = [];
  const probe = async (name: string, run: () => Promise<unknown>) => { try { await run(); } catch { missing.push(name); } };
  const s = globalThis.crypto?.subtle;
  if (!s) return ['SubtleCrypto'];
  await probe('AES-256-GCM', () => s.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']));
  await probe('HKDF-SHA-256', () => hkdf(new Uint8Array(32), new Uint8Array(0), new Uint8Array(0), 32));
  await probe('HMAC-SHA-256', () => hmacSha256(new Uint8Array(32), new Uint8Array(0)));
  await probe('X25519', () => s.generateKey({ name: 'X25519' }, false, ['deriveBits']));
  await probe('Ed25519', () => s.generateKey({ name: 'Ed25519' }, false, ['sign']));
  if (typeof CompressionStream === 'undefined') missing.push('CompressionStream deflate-raw');
  return missing;
}
