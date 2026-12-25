import { type Bytes, fromB64url } from './bytes';
import { type DirectoryEntry, accountKeys, certifyEntry, newArk, sealArk } from './account';
import { FormatError } from './errors';
import { type KeyringDocument, Keyring } from './keyring';
import { type Sealed } from './seal';

type RevocationBundle = {
  ark: Bytes; arkVersion: number;
  sealed: { path: string; sealed: Sealed }[];
  directory: { entry: DirectoryEntry; cert: string }[];
  keyrings: Keyring[]; documents: KeyringDocument[];
};
export async function revokeAccountDevice(input: { acct: string; arkVersion: number; revoked: string; remaining: DirectoryEntry[]; keyrings: Keyring[] }): Promise<RevocationBundle> {
  if (input.remaining.some(e => e.id === input.revoked)) throw new FormatError('The revoked device is still in the remaining directory.');
  const ark = newArk(), arkVersion = input.arkVersion + 1, { ask, krk } = await accountKeys(ark);
  const sealed: RevocationBundle['sealed'] = [], directory: RevocationBundle['directory'] = [];
  for (const entry of input.remaining) {
    directory.push({ entry, cert: await certifyEntry(ask.privateKey, entry) });
    if (entry.kind !== 'agent') sealed.push({ path: entry.id, sealed: await sealArk(fromB64url(entry.dx, 32), { acct: input.acct, arkVersion, path: entry.id }, ark) });
  }
  const keyrings = input.keyrings.map(k => k.rotateOnRevoke());
  const documents: KeyringDocument[] = [];
  for (const k of keyrings) documents.push(await k.wrap(krk, arkVersion));
  return { ark, arkVersion, sealed, directory, keyrings, documents };
}
