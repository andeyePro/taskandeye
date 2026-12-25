import { type Bytes, concat, readU32, u32 } from './bytes';
import { FormatError } from './errors';

const FRAME = 256;
export function frame(payload: Uint8Array): Bytes {
  const total = Math.ceil((4 + payload.length) / FRAME) * FRAME;
  return concat(u32(payload.length), payload, new Uint8Array(total - 4 - payload.length));
}
export function unframe(plaintext: Uint8Array): Bytes {
  if (plaintext.length < 4 || plaintext.length % FRAME !== 0) throw new FormatError('Framed plaintext is not a whole number of 256-byte blocks.');
  const length = readU32(plaintext, 0);
  if (length > plaintext.length - 4) throw new FormatError('Frame length runs beyond the plaintext.');
  if (Math.ceil((4 + length) / FRAME) * FRAME !== plaintext.length) throw new FormatError('Frame carries more padding than one block.');
  for (let i = 4 + length; i < plaintext.length; i++) if (plaintext[i] !== 0) throw new FormatError('Frame padding is not zero.');
  return plaintext.slice(4, 4 + length);
}
