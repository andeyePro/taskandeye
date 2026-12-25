import { type Bytes, concat } from './bytes';
import { FormatError } from './errors';
import { type KeyPair, generateKeyPair, keyPairFromSeed } from './primitives';
import { type Sealed, openSealed, seal } from './seal';

export type DeviceKeys = { dx: KeyPair; ds: KeyPair };
export async function generateDeviceKeys(): Promise<DeviceKeys> {
  return { dx: await generateKeyPair('X25519'), ds: await generateKeyPair('Ed25519') };
}
export async function deviceKeysFromSeeds(dxSeed: Uint8Array, dsSeed: Uint8Array): Promise<DeviceKeys> {
  return { dx: await keyPairFromSeed('X25519', dxSeed), ds: await keyPairFromSeed('Ed25519', dsSeed) };
}

type GrantBinding = { acct: string; gid: string; ws: string };
export const sealGrant = (dxPublic: Uint8Array, binding: GrantBinding, gk: Uint8Array, lk: Uint8Array, ephemeral?: KeyPair): Promise<Sealed> => {
  if (gk.length !== 32 || lk.length !== 32) throw new FormatError('GK and LK are 32 bytes each.');
  return seal(dxPublic, 'grant', { acct: binding.acct, gid: binding.gid, ws: binding.ws }, concat(gk, lk), ephemeral);
};
export async function openGrant(dx: KeyPair, binding: GrantBinding, sealed: Sealed): Promise<{ gk: Bytes; lk: Bytes }> {
  const keys = await openSealed(dx, 'grant', { acct: binding.acct, gid: binding.gid, ws: binding.ws }, sealed);
  if (keys.length !== 64) throw new FormatError('A sealed grant is GK || LK, 64 bytes.');
  return { gk: keys.slice(0, 32), lk: keys.slice(32) };
}
