import { type Bytes, b64url } from './bytes';
import { canonical } from './canonical';
import { type KeyPair, hkdfLabel, keyPairFromSeed, signLabelled } from './primitives';
import { type Sealed, openSealed } from './seal';

export const inboxKeyPair = async (ark: Uint8Array): Promise<KeyPair> =>
  keyPairFromSeed('X25519', await hkdfLabel(ark, new Uint8Array(0), 'taskandeye-e2ee-v1/inbox', 32));
export async function certifyInboxKey(ask: CryptoKey, acct: string, arkVersion: number, ik: Uint8Array): Promise<string> {
  return b64url(await signLabelled(ask, 'taskandeye-e2ee-v1/inbox', canonical({ acct, ark_version: arkVersion, ik: b64url(ik) })));
}
export const openInboxItem = (ik: KeyPair, acct: string, arkVersion: number, id: string, sealed: Sealed): Promise<Bytes> =>
  openSealed(ik, 'inbox', { acct, ark_version: arkVersion, id }, sealed);
