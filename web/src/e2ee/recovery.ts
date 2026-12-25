import { type Bytes, concat, hex, labelled, randomBytes, sha256 } from './bytes';
import { RecoveryKeyError } from './errors';
import { type KeyPair, hkdfLabel, keyPairFromSeed } from './primitives';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const SECRET_BYTES = 25, CHECK_BITS = 20, CHARS = 44, PREFIX = 'TI1';
export const RECOVERY_LETTERS = 'ABCDEFGHJKM';
export const printRecoveryKey = (key: string): string => key.split('-').map((g, i) => (i === 0 ? g : RECOVERY_LETTERS[i - 1] + g)).join('-');

export const newRecoverySecret = (): Bytes => randomBytes(SECRET_BYTES);
async function recoveryChecksum(secret: Uint8Array): Promise<string> {
  return hex((await sha256(labelled('taskandeye-e2ee-v1/recovery-check', secret))).slice(0, 3)).slice(0, 5);
}
export async function encodeRecoveryKey(secret: Uint8Array): Promise<string> {
  if (secret.length !== SECRET_BYTES) throw new RecoveryKeyError('A recovery secret is 25 bytes.');
  const check = (await sha256(labelled('taskandeye-e2ee-v1/recovery-check', secret))).slice(0, 3);
  let bits = 0n;
  for (const b of concat(secret, check)) bits = (bits << 8n) | BigInt(b);
  bits >>= 4n;
  let text = '';
  for (let i = CHARS - 1; i >= 0; i--) text += CROCKFORD[Number((bits >> BigInt(5 * i)) & 31n)];
  return [PREFIX, ...text.match(/.{4}/g)!].join('-');
}
export async function decodeRecoveryKey(input: string): Promise<Bytes> {
  const compact = String(input).toUpperCase().replace(/[\s-]/g, '');
  if (!compact.startsWith(PREFIX)) throw new RecoveryKeyError('A recovery key starts with TI1-.');
  let body = compact.slice(PREFIX.length);
  if (body.length === CHARS + RECOVERY_LETTERS.length) {
    const groups = body.match(/.{5}/g)!, wrong = groups.findIndex((g, i) => g[0] !== RECOVERY_LETTERS[i]);
    if (wrong >= 0) throw new RecoveryKeyError(`Group ${RECOVERY_LETTERS[wrong]} should start with ${RECOVERY_LETTERS[wrong]}.`);
    body = groups.map(g => g.slice(1)).join('');
  }
  body = body.replace(/O/g, '0').replace(/[IL]/g, '1');
  if (body.length !== CHARS) throw new RecoveryKeyError(`A recovery key has ${CHARS} characters after TI1-, or ${CHARS + RECOVERY_LETTERS.length} with its group letters.`);
  let bits = 0n;
  for (const c of body) {
    const v = CROCKFORD.indexOf(c);
    if (v < 0) throw new RecoveryKeyError(`"${c}" is not a recovery key character.`);
    bits = (bits << 5n) | BigInt(v);
  }
  const check = Number(bits & ((1n << BigInt(CHECK_BITS)) - 1n));
  const secret = new Uint8Array(SECRET_BYTES);
  let s = bits >> BigInt(CHECK_BITS);
  for (let i = SECRET_BYTES - 1; i >= 0; i--) { secret[i] = Number(s & 255n); s >>= 8n; }
  if (parseInt(await recoveryChecksum(secret), 16) !== check) throw new RecoveryKeyError('This recovery key has a typing mistake: its checksum does not match.');
  return secret;
}

export async function recoveryKeyPairs(secret: Uint8Array): Promise<{ unlock: KeyPair; auth: KeyPair }> {
  if (secret.length !== SECRET_BYTES) throw new RecoveryKeyError('A recovery secret is 25 bytes.');
  const none = new Uint8Array(0);
  return {
    unlock: await keyPairFromSeed('X25519', await hkdfLabel(secret, none, 'taskandeye-e2ee-v1/recovery-x25519', 32)),
    auth: await keyPairFromSeed('Ed25519', await hkdfLabel(secret, none, 'taskandeye-e2ee-v1/recovery-ed25519', 32)),
  };
}
