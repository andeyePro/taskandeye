import { type Bytes, utf8, fromUtf8 } from './bytes';
import { FormatError } from './errors';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const byteOrder = (a: string, b: string): number => {
  const x = utf8(a), y = utf8(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};
const SHORT: Record<string, string> = { '"': '\\"', '\\': '\\\\', '\b': '\\b', '\t': '\\t', '\n': '\\n', '\f': '\\f', '\r': '\\r' };
function string(value: string): string {
  if (/[\ud800-\udfff]/u.test(value.replace(/[\ud800-\udbff][\udc00-\udfff]/g, ''))) throw new FormatError('Canonical JSON cannot carry a lone surrogate.');
  return '"' + value.normalize('NFC').replace(/["\\\u0000-\u001f]/g, c => SHORT[c] ?? '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '"';
}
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
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value as Record<string, unknown>).map(([k, v]) => [k.normalize('NFC'), v] as const);
    entries.sort((a, b) => byteOrder(a[0], b[0]));
    for (let i = 1; i < entries.length; i++) if (entries[i][0] === entries[i - 1][0]) throw new FormatError('Duplicate key after NFC normalisation.');
    return '{' + entries.map(([k, v]) => string(k) + ':' + write(v)).join(',') + '}';
  }
  throw new FormatError(`Canonical JSON cannot carry ${typeof value}.`);
}
export const canonicalString = (value: unknown): string => write(value);
export const canonical = (value: unknown): Bytes => utf8(write(value));

export function parseCanonical(bytes: Uint8Array): Json {
  const text = fromUtf8(bytes);
  let value: Json;
  try { value = JSON.parse(text); } catch { throw new FormatError('Payload is not JSON.'); }
  if (write(value) !== text) throw new FormatError('Payload is not canonical JSON.');
  return value;
}
