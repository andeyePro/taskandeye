import type { DeviceStore, SeenEpoch, StoredDevice } from './device-store';

const DB = 'taskandeye-hosted-v1', STORE = 'device', DEVICE = 'device', DX = 'device-dx', PENDING = 'pending', PENDING_DX = 'pending-dx', KEY = 'storage-key', EPOCHS = 'epochs';

export class IndexedDbDeviceStore implements DeviceStore {
  #db: Promise<IDBDatabase> | null = null;
  #key: Promise<CryptoKey> | null = null;
  constructor(private readonly factory: IDBFactory = indexedDB) {}

  private db(): Promise<IDBDatabase> {
    if (!this.#db) {
      const opening: Promise<IDBDatabase> = new Promise<IDBDatabase>((resolve, reject) => {
        const r = this.factory.open(DB, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      }).then(db => { db.onversionchange = () => { db.close(); drop(); }; db.onclose = drop; return db; }), drop = () => { if (this.#db === opening) this.#db = null; };
      opening.catch(drop); this.#db = opening;
    }
    return this.#db;
  }
  private async run<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
    let t: IDBTransaction;
    try { t = (await this.db()).transaction(STORE, mode); } catch { this.#db = null; t = (await this.db()).transaction(STORE, mode); }
    const r = act(t.objectStore(STORE));
    return new Promise((resolve, reject) => { t.oncomplete = () => resolve(r ? r.result : undefined); t.onerror = t.onabort = () => reject(t.error ?? r?.error); });
  }

  private async read(key: string, dxKey: string): Promise<StoredDevice | null> {
    let dx: IDBRequest<StoredDevice['keys']['dx'] | undefined> | undefined;
    const device = await this.run<StoredDevice>('readonly', s => { dx = s.get(dxKey); return s.get(key); });
    return device ? { ...device, keys: { ...device.keys, dx: dx?.result ?? device.keys.dx } } : null;
  }
  private async write(key: string, dxKey: string, device: StoredDevice): Promise<void> {
    const { dx } = device.keys;
    await this.run('readwrite', s => { s.put({ ...device, keys: { ...device.keys, dx: { publicRaw: dx.publicRaw } } }, key); s.put(dx, dxKey); });
  }
  load(): Promise<StoredDevice | null> { return this.read(DEVICE, DX); }
  save(device: StoredDevice): Promise<void> { return this.write(DEVICE, DX, device); }
  pending(): Promise<StoredDevice | null> { return this.read(PENDING, PENDING_DX); }
  async setPending(device: StoredDevice | null): Promise<void> {
    if (device) await this.write(PENDING, PENDING_DX, device); else await this.run('readwrite', s => { s.delete(PENDING); s.delete(PENDING_DX); });
  }
  async clear(): Promise<void> { this.#key = null; await this.run('readwrite', s => { for (const key of [DEVICE, DX, PENDING, PENDING_DX, KEY, EPOCHS]) s.delete(key); }); }
  async epoch(ws: string): Promise<SeenEpoch | null> { return (await this.run<Record<string, SeenEpoch>>('readonly', s => s.get(EPOCHS)))?.[ws] ?? null; }
  async sawEpoch(ws: string, seen: SeenEpoch): Promise<void> {
    await this.run('readwrite', s => { const r = s.get(EPOCHS); r.onsuccess = () => { s.put({ ...r.result, [ws]: seen }, EPOCHS); }; });
  }
  record<T>(key: string): { load(): Promise<T | null>; save(value: T): Promise<void>; clear(): Promise<void> } {
    return {
      load: async () => (await this.run<T>('readonly', s => s.get(key))) ?? null,
      save: async value => { await this.run('readwrite', s => s.put(value, key)); },
      clear: async () => { await this.run('readwrite', s => s.delete(key)); },
    };
  }
  storageKey(): Promise<CryptoKey> {
    return this.#key ??= (async () => {
      const kept = await this.run<CryptoKey>('readonly', s => s.get(KEY));
      if (kept) return kept;
      const made = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) as CryptoKey;
      try { await this.run('readwrite', s => s.add(made, KEY)); return made; } catch { return (await this.run<CryptoKey>('readonly', s => s.get(KEY)))!; }
    })();
  }
}
