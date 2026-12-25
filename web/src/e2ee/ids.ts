import { b64url, labelled, randomBytes, utf8 } from './bytes';
import { hmacSha256 } from './primitives';

async function opaqueId(key: Uint8Array, label: string, value: string): Promise<string> {
  return b64url((await hmacSha256(key, labelled(label, utf8(value)))).slice(0, 16));
}
export const opEid = (wik: Uint8Array, opID: string) => opaqueId(wik, 'op', opID);
export const blobEid = (wik: Uint8Array, sha256Hex: string) => opaqueId(wik, 'blob', sha256Hex);
export const xchgEid = (gk: Uint8Array, requestId: string) => opaqueId(gk, 'xchg', requestId);
export const leaseKey = (lk: Uint8Array, taskId: string) => opaqueId(lk, 'lease', taskId);
export const randomEid = (): string => b64url(randomBytes(16));
