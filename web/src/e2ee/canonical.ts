import { type Bytes, concat, utf8, fromUtf8 } from './bytes';
import { FormatError } from './errors';
import { breathe, due } from '../pace';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const SURROGATE = /[\ud800-\udfff]/;
const byteOrder = (a: string, b: string): number => {
  if (!SURROGATE.test(a) && !SURROGATE.test(b)) return a < b ? -1 : a > b ? 1 : 0;
  const x = utf8(a), y = utf8(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
const SHORT: Record<string, string> = { '"': '\\"', '\\': '\\\\', '\b': '\\b', '\t': '\\t', '\n': '\\n', '\f': '\\f', '\r': '\\r' };
const PLAIN = /^[ !#-[\]-~]*$/;
function string(value: string): string {
  if (PLAIN.test(value)) return '"' + value + '"';
  if (/[\ud800-\udfff]/u.test(value.replace(/[\ud800-\udbff][\udc00-\udfff]/g, ''))) throw new FormatError('Canonical JSON cannot carry a lone surrogate.');
  return '"' + value.normalize('NFC').replace(/["\\\u0000-\u001f]/g, c => SHORT[c] ?? '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '"';
}
function fields(value: object): (readonly [string, unknown])[] {
  const entries = Object.entries(value).map(([k, v]) => [k.normalize('NFC'), v] as const);
  entries.sort((a, b) => byteOrder(a[0], b[0]));
  for (let i = 1; i < entries.length; i++) if (entries[i][0] === entries[i - 1][0]) throw new FormatError('Duplicate key after NFC normalisation.');
  return entries;
}
const isPlain = (value: unknown): value is object => typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
function write(value: unknown): string {
  if (value === null) return 'null';
  if (value === true) return 'true';
  if (value === false) return 'false';
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) throw new FormatError('Canonical JSON carries safe integers only.');
    return String(value);
  }
  if (typeof value === 'string') return string(value);
  if (Array.isArray(value)) return '[' + value.map(write).join(',') + ']';
  if (isPlain(value)) return '{' + fields(value).map(([k, v]) => string(k) + ':' + write(v)).join(',') + '}';
  throw new FormatError(`Canonical JSON cannot carry ${typeof value}.`);
}
export const canonicalString = (value: unknown): string => write(value);
export const canonical = (value: unknown): Bytes => utf8(write(value));
export async function utf8InPieces(text: string, size = 262_144): Promise<Bytes> {
  if (text.length <= size) return utf8(text);
  const parts: Bytes[] = [];
  for (let at = 0, end; at < text.length; at = end) {
    end = Math.min(at + size, text.length);
    if (end < text.length && text.charCodeAt(end - 1) >> 10 === 0xd800 >> 10) end++;
    parts.push(utf8(text.slice(at, end)));
    if (due()) await breathe();
  }
  return concat(...parts);
}
async function writeInPieces(value: unknown): Promise<string> {
  if (!isPlain(value)) return write(value);
  const parts: string[] = [];
  for (const [k, v] of fields(value)) {
    if (!Array.isArray(v)) { parts.push(string(k) + ':' + write(v)); continue; }
    const items: string[] = [];
    for (const item of v) { items.push(write(item)); if (due()) await breathe(); }
    parts.push(string(k) + ':[' + items.join(',') + ']');
  }
  if (due()) await breathe();
  return '{' + parts.join(',') + '}';
}
export const canonicalInPieces = async (value: unknown): Promise<Bytes> => utf8InPieces(await writeInPieces(value));

function parse(text: string): Json { try { return JSON.parse(text); } catch { throw new FormatError('Payload is not JSON.'); } }
const NOT_CANONICAL = 'Payload is not canonical JSON.';
export function parseCanonical(bytes: Uint8Array): Json {
  const text = fromUtf8(bytes), value = parse(text);
  if (write(value) !== text) throw new FormatError(NOT_CANONICAL);
  return value;
}
export async function parseInPieces(bytes: Uint8Array): Promise<Json> {
  const text = fromUtf8(bytes), value = parse(text);
  await breathe();
  if (await writeInPieces(value) !== text) throw new FormatError(NOT_CANONICAL);
  return value;
}
