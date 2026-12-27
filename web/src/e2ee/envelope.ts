import { type Bytes, b64url, concat, copy, equalBytes, fromB64url, hex, isUuid, labelled, randomBytes, readU16, readU32, sha256, u16, u32, utf8 } from './bytes';
import { breathe, due } from '../pace';
import { type Json, canonical, canonicalInPieces, parseCanonical, parseInPieces } from './canonical';
import { EidMismatchError, FormatError, NonceReuseError, SignatureError } from './errors';
import { frame, unframe } from './framing';
import { blobEid, opEid, randomEid, xchgEid } from './ids';
import { aesGcmDecrypt, aesGcmEncrypt, ed25519Sign, ed25519Verify, hkdf } from './primitives';

export const KINDS = {
  op: { pf: 'op-record-v1', base: 'ws', fixedVer: true },
  doc: { pf: 'taskandeye-web-workspace', base: 'ws', fixedVer: false },
  snap: { pf: 'taskandeye-e2ee-snapshot-v1', base: 'ws', fixedVer: false },
  blob: { pf: 'taskandeye-e2ee-blob-v1', base: 'ws', fixedVer: true },
  proj: { pf: 'taskandeye-e2ee-projection-v1', base: 'grant', fixedVer: false },
  xchg: { pf: 'taskandeye-e2ee-exchange-v1', base: 'grant', fixedVer: true },
} as const;
export type Kind = keyof typeof KINDS;
type Compression = 'none' | 'deflate-raw';
export type Header = { v: 1; suite: 1; acct: string; ws: string; kind: Kind; pf: string; key: string; eid: string; ver: number; dev: string; n: string; z: Compression };
export type Envelope = { c: string; h: Header; s: string };
type Blob1 = { type: string; bytes: Uint8Array };

const HEADER_KEYS = ['acct', 'dev', 'eid', 'key', 'kind', 'n', 'pf', 'suite', 'v', 'ver', 'ws', 'z'];
const KEY_REF = /^(?:ws:(0|[1-9][0-9]*)|grant:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))$/;
const MAX_INFLATED = 64 * 1024 * 1024;

function validateHeader(h: unknown): Header {
  if (!h || typeof h !== 'object' || Array.isArray(h)) throw new FormatError('Header is not an object.');
  const x = h as Record<string, unknown>;
  if (Object.keys(x).sort().join() !== HEADER_KEYS.join()) throw new FormatError('Header fields are not exactly those of §6.1.');
  if (x.v !== 1 || x.suite !== 1) throw new FormatError('Unsupported envelope version or suite.');
  if (!isUuid(x.acct) || !isUuid(x.ws) || !isUuid(x.dev)) throw new FormatError('Header ids must be lowercase UUIDs.');
  if (typeof x.kind !== 'string' || !Object.hasOwn(KINDS, x.kind)) throw new FormatError('Unknown envelope kind.');
  const kind = KINDS[x.kind as Kind];
  if (x.pf !== kind.pf) throw new FormatError('Payload format does not match the kind.');
  const ref = typeof x.key === 'string' ? KEY_REF.exec(x.key) : null;
  if (!ref || (kind.base === 'ws') !== (ref[1] !== undefined) || (ref[1] !== undefined && !Number.isSafeInteger(Number(ref[1])))) throw new FormatError('Base key reference does not suit the kind.');
  fromB64url(x.eid as string, 16);
  fromB64url(x.n as string, 32);
  if (!Number.isSafeInteger(x.ver) || (x.ver as number) < 0 || (kind.fixedVer && x.ver !== 0)) throw new FormatError('Header ver is out of range for the kind.');
  if (x.z !== 'none' && x.z !== 'deflate-raw') throw new FormatError('Unknown compression.');
  return x as Header;
}

export class ContentBaseKey {
  readonly #bytes: Bytes;
  readonly #used = new Set<string>();
  constructor(readonly ref: string, bytes: Uint8Array) {
    if (!KEY_REF.test(ref) || bytes.length !== 32) throw new FormatError('A base key is 32 bytes with a ws:<epoch> or grant:<uuid> reference.');
    this.#bytes = copy(bytes);
  }
  static workspace(epoch: number, wsk: Uint8Array) { return new ContentBaseKey(`ws:${epoch}`, wsk); }
  static grant(gid: string, gk: Uint8Array) { return new ContentBaseKey(`grant:${gid}`, gk); }
  claim(n: string): void {
    if (this.#used.has(n)) throw new NonceReuseError();
    this.#used.add(n);
  }
  async contentKey(header: Header): Promise<Bytes> {
    return hkdf(this.#bytes, fromB64url(header.n, 32), labelled('taskandeye-e2ee-v1/content', await sha256(canonical(header))), 44);
  }
}

const signatureMessage = async (ad: Uint8Array, c: Uint8Array): Promise<Bytes> => labelled('taskandeye-e2ee-v1/sig', await sha256(ad), await sha256(c));

const CHUNK = 65536;
async function pipe(bytes: Uint8Array, transform: CompressionStream | DecompressionStream): Promise<Bytes> {
  const reader = (transform.readable as ReadableStream<Uint8Array>).getReader(), writer = transform.writable.getWriter();
  void (async () => {
    for (let at = 0; at < bytes.length; at += CHUNK) { await writer.write(bytes.subarray(at, at + CHUNK) as Bytes); if (due()) await breathe(); }
    await writer.close();
  })().catch(() => {  });
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_INFLATED) { await reader.cancel(); throw new FormatError('Decompressed payload is too large.'); }
      parts.push(value);
    }
  } catch (error) { if (error instanceof FormatError) throw error; throw new FormatError('Compressed payload is damaged.'); }
  return concat(...parts);
}

type SealFields = { acct: string; ws: string; kind: Kind; eid: string; ver: number; dev: string; z?: Compression };
type SealKeys = { baseKey: ContentBaseKey; signKey: CryptoKey; salt?: Uint8Array };

const sealed = new WeakMap<object, { of: string; c: Bytes }>();
async function sealEnvelope(fields: SealFields, payload: Uint8Array, keys: SealKeys): Promise<Envelope> {
  const salt = keys.salt ?? randomBytes(32);
  const h = validateHeader({ v: 1, suite: 1, acct: fields.acct, ws: fields.ws, kind: fields.kind, pf: KINDS[fields.kind]?.pf, key: keys.baseKey.ref, eid: fields.eid, ver: fields.ver, dev: fields.dev, n: b64url(salt), z: fields.z ?? 'none' });
  keys.baseKey.claim(h.n);
  const body = h.z === 'deflate-raw' ? await pipe(payload, new CompressionStream('deflate-raw')) : payload;
  const ad = canonical(h), okm = await keys.baseKey.contentKey(h);
  const c = await aesGcmEncrypt(okm.slice(0, 32), okm.slice(32, 44), frame(body), ad);
  const s = await ed25519Sign(keys.signKey, await signatureMessage(ad, c)), env = { c: b64url(c), h, s: b64url(s) };
  sealed.set(env, { of: env.c, c });
  return env;
}

function encodePayload(kind: Kind, value: unknown): Bytes {
  if (kind === 'blob') throw new FormatError('Use encodeBlob for blob payloads.');
  if (kind === 'op') {
    const { seq: _seq, ...record } = value as Record<string, Json>;
    return canonical(record);
  }
  return canonical(value);
}
async function encodeBlob(blob: Blob1): Promise<{ payload: Bytes; sha256: string }> {
  const digest = hex(await sha256(blob.bytes));
  const meta = canonical({ sha256: digest, type: blob.type });
  if (meta.length > 0xffff) throw new FormatError('Blob metadata is too long.');
  return { payload: concat(u16(meta.length), meta, blob.bytes), sha256: digest };
}
async function decodeBlob(payload: Uint8Array): Promise<{ sha256: string; type: string; bytes: Bytes }> {
  if (payload.length < 2 || 2 + readU16(payload, 0) > payload.length) throw new FormatError('Blob metadata length runs beyond the payload.');
  const end = 2 + readU16(payload, 0), meta = parseCanonical(payload.subarray(2, end)) as Record<string, unknown>;
  if (!meta || typeof meta !== 'object' || Object.keys(meta).sort().join() !== 'sha256,type' || typeof meta.type !== 'string' || typeof meta.sha256 !== 'string') throw new FormatError('Blob metadata is not {sha256, type}.');
  const bytes = payload.slice(end);
  if (hex(await sha256(bytes)) !== meta.sha256) throw new FormatError('Blob bytes do not match their SHA-256.');
  return { sha256: meta.sha256, type: meta.type, bytes };
}

type PayloadContext = { acct: string; ws: string; dev: string; ver?: number; eid?: string; z?: Compression };
type PayloadKeys = SealKeys & { idKey?: Uint8Array };

function requireIdKey(kind: Kind, idKey: Uint8Array | undefined): Uint8Array {
  if (!idKey) throw new FormatError(`A ${kind} envelope id is keyed: pass ${kind === 'xchg' ? 'the grant key' : 'WIK'} as idKey.`);
  return idKey;
}
async function keyedEid(kind: Kind, value: Record<string, unknown>, idKey: Uint8Array | undefined): Promise<string | null> {
  if (kind === 'op') {
    if (typeof value.opID !== 'string') throw new FormatError('An op record needs a string opID.');
    return opEid(requireIdKey(kind, idKey), value.opID);
  }
  if (kind === 'blob') return blobEid(requireIdKey(kind, idKey), value.sha256 as string);
  if (kind === 'xchg') {
    if (typeof value.request_id !== 'string') throw new FormatError('An exchange request needs a string request_id.');
    return xchgEid(requireIdKey(kind, idKey), value.request_id);
  }
  return null;
}

export async function sealPayload(kind: Kind, value: unknown, ctx: PayloadContext, keys: PayloadKeys): Promise<Envelope> {
  let payload: Bytes, id: string | null;
  if (kind === 'blob') {
    const encoded = await encodeBlob(value as Blob1);
    payload = encoded.payload; id = await keyedEid(kind, { sha256: encoded.sha256 }, keys.idKey);
  } else {
    const keyed = kind === 'op' || kind === 'xchg';
    payload = keyed ? encodePayload(kind, value) : await canonicalInPieces(value);
    id = keyed ? await keyedEid(kind, parseCanonical(payload) as Record<string, unknown>, keys.idKey) : null;
  }
  if (id && ctx.eid !== undefined && ctx.eid !== id) throw new EidMismatchError();
  if (KINDS[kind].fixedVer ? (ctx.ver ?? 0) !== 0 : ctx.ver === undefined) throw new FormatError(`A ${kind} envelope needs ${KINDS[kind].fixedVer ? 'ver 0' : 'its version'}.`);
  return sealEnvelope({ acct: ctx.acct, ws: ctx.ws, kind, dev: ctx.dev, ver: ctx.ver ?? 0, eid: id ?? ctx.eid ?? randomEid(), z: ctx.z }, payload, keys);
}

type OpenOptions = {
  baseKey?: ContentBaseKey;
  contentKey?: Uint8Array;
  verifyKey: CryptoKey;
  idKey?: Uint8Array;
  expect?: { acct?: string; ws?: string; kind?: Kind };
};
export type Opened = { header: Header; payload: Bytes; value: Json | { sha256: string; type: string; bytes: Bytes } };

export const parseEnvelope = (value: unknown): Envelope => parts(value).env;
function parts(value: unknown): { env: Envelope; c: Bytes; s: Bytes } {
  if (!value || typeof value !== 'object' || Object.keys(value).sort().join() !== 'c,h,s') throw new FormatError('An envelope is exactly {c, h, s}.');
  const e = value as Record<string, unknown>;
  if (typeof e.c !== 'string') throw new FormatError('Envelope ciphertext is not a string.');
  const own = sealed.get(value), c = own?.of === e.c ? own.c : fromB64url(e.c), s = fromB64url(e.s as string, 64);
  return { env: { c: e.c, h: validateHeader(e.h), s: e.s as string }, c, s };
}

export async function openEnvelope(input: Envelope, options: OpenOptions): Promise<Opened> {
  const { env, c, s } = parts(input), h = env.h;
  for (const field of ['acct', 'ws', 'kind'] as const) if (options.expect?.[field] !== undefined && options.expect[field] !== h[field]) throw new FormatError(`Envelope ${field} is not the one expected.`);
  if (options.baseKey && options.baseKey.ref !== h.key) throw new FormatError(`Envelope is sealed under ${h.key}, not ${options.baseKey.ref}.`);
  const ad = canonical(h);
  if (!(await ed25519Verify(options.verifyKey, s, await signatureMessage(ad, c)))) throw new SignatureError();
  const okm = options.baseKey ? await options.baseKey.contentKey(h) : options.contentKey;
  if (!okm || okm.length !== 44) throw new FormatError('Opening needs the base key or the 44-byte content key.');
  const body = unframe(await aesGcmDecrypt(okm.slice(0, 32), okm.slice(32, 44), c, ad));
  const payload = h.z === 'deflate-raw' ? await pipe(body, new DecompressionStream('deflate-raw')) : body;
  if (h.kind === 'blob') {
    const blob = await decodeBlob(payload);
    if ((options.idKey || !options.contentKey) && (await keyedEid('blob', blob, options.idKey)) !== h.eid) throw new EidMismatchError();
    return { header: h, payload, value: blob };
  }
  const value = await parseInPieces(payload);
  if (h.kind === 'op' && (!value || typeof value !== 'object' || Array.isArray(value) || 'seq' in value)) throw new FormatError('An op payload is one record without seq.');
  const id = await keyedEid(h.kind, (value ?? {}) as Record<string, unknown>, options.idKey);
  if (id !== null && id !== h.eid) throw new EidMismatchError();
  return { header: h, payload, value };
}

export async function derivedContentKey(env: Envelope, baseKey: ContentBaseKey): Promise<Bytes> {
  if (baseKey.ref !== env.h.key) throw new FormatError(`Envelope is sealed under ${env.h.key}, not ${baseKey.ref}.`);
  return baseKey.contentKey(validateHeader(env.h));
}

const MAGIC = utf8('TIE1');
export function encodeBinary(input: Envelope): Bytes {
  const { env, c, s } = parts(input), header = canonical(env.h);
  return concat(MAGIC, u32(header.length), header, u32(c.length), c, s);
}
export function decodeBinary(bytes: Uint8Array): Envelope {
  if (bytes.length < 12 + 64 || !equalBytes(bytes.subarray(0, 4), MAGIC)) throw new FormatError('Not a TIE1 binary envelope.');
  const hl = readU32(bytes, 4);
  if (8 + hl + 4 + 64 > bytes.length) throw new FormatError('Binary envelope is truncated.');
  const header = parseCanonical(bytes.subarray(8, 8 + hl)), cl = readU32(bytes, 8 + hl), at = 12 + hl;
  if (at + cl + 64 !== bytes.length) throw new FormatError('Binary envelope is truncated or has trailing bytes.');
  return parseEnvelope({ c: b64url(bytes.subarray(at, at + cl)), h: header, s: b64url(bytes.subarray(at + cl)) });
}
