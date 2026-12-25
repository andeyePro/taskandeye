import { type Bytes, type DeviceKeys, type KeyPair, generateDeviceKeys, generateKeyPair, keyPairFromSeed } from '../e2ee';

type Sealed = { nonce: Bytes; ct: Bytes };
export type UnverifiedArk = { from: number; to: number };
export type StoredDevice = { acct: string; id: string; keys: { dx: KeyPair | Pick<KeyPair, 'publicRaw'>; ds: KeyPair }; ark?: Sealed & { version: number }; chained?: true; unverifiedArk?: UnverifiedArk; dxSeed?: Sealed };
export type SeenEpoch = { epoch: number; arkVersion: number };
export interface DeviceStore {
  epoch(ws: string): Promise<SeenEpoch | null>;
  sawEpoch(ws: string, seen: SeenEpoch): Promise<void>;
  load(): Promise<StoredDevice | null>;
  save(device: StoredDevice): Promise<void>;
  clear(): Promise<void>;
  storageKey(): Promise<CryptoKey>;
  pending(): Promise<StoredDevice | null>;
  setPending(device: StoredDevice | null): Promise<void>;
}

const ad = (d: StoredDevice, version: number) => new TextEncoder().encode(`taskandeye-e2ee-v1/device-ark\u0000${d.acct}\u0000${d.id}\u0000${version}`);
const seedAd = (d: StoredDevice) => new TextEncoder().encode(`taskandeye-e2ee-v1/device-dx-seed\u0000${d.acct}\u0000${d.id}`);
async function encrypt(store: DeviceStore, data: Uint8Array, additionalData: Uint8Array): Promise<Sealed> {
  const nonce = crypto.getRandomValues(new Uint8Array(12)) as Bytes;
  return { nonce, ct: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: additionalData as Bytes }, await store.storageKey(), data as Bytes)) as Bytes };
}
async function decrypt(store: DeviceStore, sealed: Sealed, additionalData: Uint8Array): Promise<Bytes | null> {
  try {
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.nonce, additionalData: additionalData as Bytes }, await store.storageKey(), sealed.ct)) as Bytes;
    return plain.length === 32 ? plain : null;
  } catch { return null; }
}
export async function storeArk(store: DeviceStore, device: StoredDevice, version: number, ark: Uint8Array, unverified?: UnverifiedArk): Promise<StoredDevice> {
  const next: StoredDevice = { ...device, ark: { version, ...(await encrypt(store, ark, ad(device, version))) }, chained: true, ...unverified && { unverifiedArk: unverified } };
  await store.save(next);
  return next;
}
export async function storedArk(store: DeviceStore, device: StoredDevice, version: number): Promise<Bytes | null> {
  return device.ark?.version === version ? decrypt(store, device.ark, ad(device, version)) : null;
}

type NewDeviceKeys = { keys: DeviceKeys; dxSeed?: Bytes };
export async function newDeviceKeys(): Promise<NewDeviceKeys> {
  const dxSeed = crypto.getRandomValues(new Uint8Array(32)) as Bytes;
  try { return { keys: { dx: await keyPairFromSeed('X25519', dxSeed), ds: await generateKeyPair('Ed25519') }, dxSeed }; } catch { return { keys: await generateDeviceKeys() }; }
}
export async function sealDeviceKeys(store: DeviceStore, acct: string, id: string, made: NewDeviceKeys): Promise<StoredDevice> {
  const device: StoredDevice = { acct, id, keys: made.keys };
  if (made.dxSeed) device.dxSeed = await encrypt(store, made.dxSeed, seedAd(device));
  return device;
}
export async function deviceDx(store: DeviceStore, device: StoredDevice): Promise<KeyPair | null> {
  const { dx } = device.keys;
  if ('privateKey' in dx) return dx;
  const seed = device.dxSeed && await decrypt(store, device.dxSeed, seedAd(device));
  if (!seed) return null;
  const pair = await keyPairFromSeed('X25519', seed);
  return pair.publicRaw.every((b, i) => b === dx.publicRaw[i]) ? pair : null;
}
