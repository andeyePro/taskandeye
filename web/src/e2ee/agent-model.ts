import { type Bytes, b64url, fromB64url, utf8 } from './bytes';
import { type Json, canonical, canonicalString, parseCanonical } from './canonical';
import { aesGcmDecrypt, aesGcmEncrypt, hkdfLabel } from './primitives';

const SIZE = 256;
const key = (gk: Uint8Array): Promise<Bytes> => hkdfLabel(gk, new Uint8Array(0), 'taskandeye-e2ee-v1/agent-model', 32);
type What = 'allowed' | 'model';
export async function sealAgentModel(gk: Uint8Array, gid: string, what: What, value: Json): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(12)), text = utf8(canonicalString(value).padEnd(SIZE));
  if (text.length !== SIZE) throw new Error('agent_model_size');
  const ct = await aesGcmEncrypt(await key(gk), nonce, text, canonical({ gid, what }));
  const out = new Uint8Array(12 + ct.length);
  out.set(nonce); out.set(ct, 12);
  return b64url(out);
}
export async function openAgentModel(gk: Uint8Array, gid: string, what: What, sealed: string): Promise<Json> {
  const raw = fromB64url(sealed, 12 + SIZE + 16);
  return parseCanonical(utf8(new TextDecoder().decode(await aesGcmDecrypt(await key(gk), raw.slice(0, 12), raw.slice(12), canonical({ gid, what }))).trimEnd()));
}
