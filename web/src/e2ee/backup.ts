import { type Bytes, b64url, fromB64url, labelled, randomBytes, utf8 } from './bytes';
import { canonical } from './canonical';

const ENCRYPTED_BACKUP = 'taskandeye-encrypted-backup';
const BACKUP_ITERATIONS = 600_000, MAX_BACKUP_ITERATIONS = 10_000_000;
type BackupKdf = { iterations: number; name: 'PBKDF2-SHA-256'; salt: string };
export type BackupKey = { key: CryptoKey; kdf: BackupKdf };
type EncryptedBackup = { format: typeof ENCRYPTED_BACKUP; version: 1; kdf: BackupKdf; nonce: string; ciphertext: string };

export class BackupPasswordError extends Error {
  constructor() { super('That password does not open this backup, or the file is damaged.'); this.name = 'BackupPasswordError'; }
}

const ad = (kdf: BackupKdf) => labelled('taskandeye-encrypted-backup-v1', canonical({ format: ENCRYPTED_BACKUP, kdf, version: 1 }));
async function backupKey(password: string, kdf: BackupKdf): Promise<CryptoKey> {
  if (kdf.name !== 'PBKDF2-SHA-256' || !Number.isSafeInteger(kdf.iterations) || kdf.iterations < BACKUP_ITERATIONS || kdf.iterations > MAX_BACKUP_ITERATIONS) throw new BackupPasswordError();
  const base = await crypto.subtle.importKey('raw', utf8(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64url(kdf.salt, 16), iterations: kdf.iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function newBackupKey(password: string, salt: Bytes = randomBytes(16)): Promise<BackupKey> {
  const kdf: BackupKdf = { iterations: BACKUP_ITERATIONS, name: 'PBKDF2-SHA-256', salt: b64url(salt) };
  return { key: await backupKey(password, kdf), kdf };
}
export async function encryptBackup(file: Blob, k: BackupKey, nonce: Bytes = randomBytes(12)): Promise<Blob> {
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: ad(k.kdf) }, k.key, new Uint8Array(await file.arrayBuffer())));
  const body: EncryptedBackup = { format: ENCRYPTED_BACKUP, version: 1, kdf: k.kdf, nonce: b64url(nonce), ciphertext: b64url(ciphertext) };
  return new Blob([JSON.stringify(body)], { type: 'application/json' });
}
export async function isEncryptedBackup(file: Blob): Promise<boolean> {
  return (await file.slice(0, 64).text()).replace(/\s/g, '').startsWith(`{"format":"${ENCRYPTED_BACKUP}"`);
}
export async function decryptBackup(file: Blob, password: string): Promise<Blob> {
  let body: EncryptedBackup;
  try { body = JSON.parse(await file.text()); } catch { throw new BackupPasswordError(); }
  if (!body || body.format !== ENCRYPTED_BACKUP || body.version !== 1 || !body.kdf || typeof body.nonce !== 'string' || typeof body.ciphertext !== 'string') throw new BackupPasswordError();
  const kdf: BackupKdf = { iterations: body.kdf.iterations, name: body.kdf.name, salt: body.kdf.salt };
  let plain: Uint8Array;
  try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(body.nonce, 12), additionalData: ad(kdf) }, await backupKey(password, kdf), fromB64url(body.ciphertext))); } catch { throw new BackupPasswordError(); }
  return new Blob([plain as BlobPart], { type: plain[0] === 0x1f && plain[1] === 0x8b ? 'application/gzip' : 'application/json' });
}
