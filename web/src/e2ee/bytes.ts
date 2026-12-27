import { FormatError } from './errors';

export type Bytes = Uint8Array<ArrayBuffer>;
const encoder = new TextEncoder();
export const utf8 = (text: string): Bytes => encoder.encode(text) as Bytes;
const decoder = new TextDecoder('utf-8', { fatal: true });
export function fromUtf8(bytes: Uint8Array): string {
  try { return decoder.decode(bytes); } catch { throw new FormatError('Payload is not valid UTF-8.'); }
}
export function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
export const labelled = (label: string, ...rest: Uint8Array[]): Bytes => concat(utf8(label), new Uint8Array([0]), ...rest);
export function u32(n: number): Bytes { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; }
export function u16(n: number): Bytes { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, n); return b; }
export const readU32 = (b: Uint8Array, at: number): number => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(at);
export const readU16 = (b: Uint8Array, at: number): number => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint16(at);
export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
export const copy = (b: Uint8Array): Bytes => new Uint8Array(b);

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const CODES = utf8(B64), VALUES = new Int8Array(128).fill(-1);
for (let i = 0; i < 64; i++) VALUES[CODES[i]] = i;
export function b64url(bytes: Uint8Array): string {
  const n = bytes.length, out = new Uint8Array(Math.ceil((n * 4) / 3));
  let at = 0, i = 0;
  for (; i + 2 < n; i += 3) {
    const x = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out[at++] = CODES[x >> 18]; out[at++] = CODES[(x >> 12) & 63]; out[at++] = CODES[(x >> 6) & 63]; out[at++] = CODES[x & 63];
  }
  if (i < n) {
    const x = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8);
    out[at++] = CODES[x >> 18]; out[at++] = CODES[(x >> 12) & 63];
    if (i + 1 < n) out[at++] = CODES[(x >> 6) & 63];
  }
  return decoder.decode(out);
}
export function fromB64url(text: string, length?: number): Bytes {
  const bad = () => new FormatError('Not base64url without padding.');
  if (typeof text !== 'string' || text.length % 4 === 1) throw bad();
  const out = new Uint8Array(Math.floor((text.length * 6) / 8));
  let bits = 0, value = 0, at = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i), six = code < 128 ? VALUES[code] : -1;
    if (six < 0) throw bad();
    value = ((value << 6) | six) & 0xffff; bits += 6;
    if (bits >= 8) { bits -= 8; out[at++] = (value >> bits) & 255; }
  }
  if (value & ((1 << bits) - 1)) throw new FormatError('Non-canonical base64url.');
  if (length !== undefined && out.length !== length) throw new FormatError(`Expected ${length} bytes.`);
  return out;
}
export const hex = (bytes: Uint8Array): string => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
export function fromHex(text: string): Bytes {
  if (!/^(?:[0-9a-f]{2})*$/.test(text)) throw new FormatError('Not lowercase hex.');
  return new Uint8Array(text.match(/../g)?.map(h => parseInt(h, 16)) ?? []);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);
export function uuidBytes(id: string): Bytes {
  if (!isUuid(id)) throw new FormatError('Not a lowercase hyphenated UUID.');
  return fromHex(id.replaceAll('-', ''));
}
export async function sha256(data: Uint8Array): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data as Bytes));
}
export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
