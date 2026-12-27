import{assertNativeLiveUpgrade}from'./native-live';
import{parseTaskEdits,type TaskEditStore}from'./task-edits';
import { check, validate, assertWorkspaceUpgrade, upgradeWorkspace, workspace, type Task, type Workspace } from './model';
import { copyRecord } from './copy-record';
import { IMAGE_BUNDLE_FORMAT, embeddedImages, packImageBackup, referencedImages, unpackImageBackup, type ImageBytes } from './message-images';
import { readImage, saveImage } from './image-store';
export type Outgoing = { operationId: string; baseVersion: number; workspace: Workspace };
export type Recovery = { id: string; createdAt: number; device: Workspace; remote: { version: number; workspace: Workspace }; outgoing: Outgoing | null; kind?: 'timer-replacement'; base?: { version: number; workspace: Workspace } };
type Quarantined = { kind: 'conflict-copy' | 'pending-operation'; raw: unknown; error: string };
export type Local = { parentReviewQueue?:{workspaceId:string;ids:string[]}; workspace: Workspace; dirty: boolean; syncVersion: number; syncBound: boolean; generation: number; syncScope?: string; outgoing?: Outgoing | null; base?: { version: number; workspace: Workspace }; recoveries?: Recovery[]; quarantined?: Quarantined[];
  restore?: string;
  // Set anew by each write that replaces the workspace (a restore, another workspace opened): a tab that did not see it
  // does not carry on from the record (app/state.ts adoptStored).
  replacement?: string;
  undeleted?: Task[] };
const natural = (n: number): boolean => Number.isSafeInteger(n) && n >= 0;
export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;
// Older portable exports carry every image's bytes inside the one file, so reading one is bounded separately and far higher
// than a workspace. New exports keep image bytes in separate bundles and never reach it.
const MAX_EXPORT_BYTES = 512 * 1024 * 1024;
const mib = (n: number) => `${n / 1024 / 1024} MiB`;
const two = (n: number) => String(n).padStart(2, '0');
// The device's own date and time to the minute, so two backups made on one day keep separate names.
export function backupStamp(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
}
export const backupName = (blob: Blob, stem: string): string => `${stem}.${blob.type === 'application/json' ? 'json' : 'json.gz'}`;
// Saved conflict copies are whole workspaces, so they are capped (the newest 20 are kept) and kept in a record of their own,
// 'recoveries', checked when read or changed and not again on every save of the workspace beside them. The workspace record then
// holds none, which an older build reads as no copies and leaves the record alone. Behind the beta app, as the message limit is.
declare global { var TASKANDEYE_COPIES_APART: boolean | undefined; }
export const copiesApart = (): boolean => globalThis.TASKANDEYE_COPIES_APART ?? true === true;
const MAX_COPIES = 20;
export function newestCopies(copies: Recovery[]): Recovery[] {
  if (!copiesApart() || copies.length <= MAX_COPIES) return copies;
  return [...copies].sort((a, b) => a.createdAt - b.createdAt).slice(-MAX_COPIES);
}
// The copies as last read from or written to their own record, by their ids: a copy is never changed once made (an import
// that names one with other contents is refused), so a save that leaves the ids alone writes and checks nothing. Null stands
// for copies not known to be there, as those still held in the workspace record.
// The copies in their own record with any still inside the workspace record that it lacks, by id; null when there is no record of
// their own. moved: some were inside, so the next save must write both records.
function joinCopies(own: unknown, inside: unknown): { copies: unknown[]; moved: boolean } | null {
  if (!Array.isArray(own)) return null;
  const ids = new Set(own.map((c: { id?: unknown }) => c?.id)), extra = Array.isArray(inside) ? inside.filter((c: { id?: unknown }) => !ids.has(c?.id)) : [];
  return { copies: [...own, ...extra], moved: extra.length > 0 };
}
const copiesKey = (copies: Recovery[] | undefined): string => (copies ?? []).map(r => r.id).join();
let storedCopies: string | null = null;
function validateCopies(input: unknown): Recovery[] {
  if (!Array.isArray(input)) throw new Error('Invalid saved conflict copies.');
  const ids = new Set<string>();
  return input.map(r => {
    if (!r || typeof r.id !== 'string' || !r.id || ids.has(r.id) || !natural(r.createdAt) || r.createdAt > 253402300799999 ||
      !r.remote || !natural(r.remote.version) || r.base !== undefined && (!r.base || !natural(r.base.version))) throw new Error('Invalid saved conflict copy.');
    ids.add(r.id);
    const device = validate(r.device), remote = validate(r.remote.workspace);
    if (r.kind!==undefined && r.kind!=='timer-replacement') throw new Error('Invalid saved comparison kind.');
    if (r.kind==='timer-replacement' && !device.timer && !remote.timer) throw new Error('A timer replacement copy has no captured timer.');
    if (device.id !== remote.id && r.kind!=='timer-replacement') throw new Error('Conflict copies belong to different workspaces.');
    const outgoing = validateLocal({workspace:device,dirty:true,syncVersion:r.outgoing?.baseVersion ?? 0,syncBound:true,generation:0,outgoing:r.outgoing ?? null}).outgoing ?? null;
    // The base is kept as the device's own base is (validateLocal): one that no longer validates is left out, never the copy.
    let base:Recovery['base'];if(r.base!==undefined)try{base={version:r.base.version,workspace:validate(r.base.workspace)};}catch{base=undefined;}
    return {id:r.id,createdAt:r.createdAt,device,remote:{version:r.remote.version,workspace:remote},outgoing,...(r.kind==='timer-replacement'?{kind:'timer-replacement' as const}:{}),...(base?{base}:{})};
  });
}
// A copy to make a change on. The base, a pending send and the saved conflict copies hold whole workspaces (some twenty copies held 60
// of them, copied twice at every save) and are only ever replaced, never changed in place, so they are shared.
const SHARED = new Set(['base', 'outgoing', 'recoveries']);
export const copyLocal = (l: Local): Local => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, SHARED.has(k) ? v : copyRecord(v)])) as Local;
const sentChecked = new WeakSet<Workspace>();
// `reading`: a record read from storage, whose base copy is checked then rather than on every save. `own`: the caller's own, checked as it
// is and not copied.
export function validateLocal(input: Local, reading = false, own = false, known?: Workspace): Local {
  const checked = own ? check : validate;
  if (!input || typeof input.dirty !== 'boolean' || typeof input.syncBound !== 'boolean' ||
    !natural(input.syncVersion) || !natural(input.generation)) throw new Error('Invalid local sync state. Existing data has not been reset.');
  if(input.syncScope!==undefined&&(typeof input.syncScope!=='string'||!input.syncScope||input.syncScope.length>1000))throw new Error('Invalid account sync binding.');
  if(input.replacement!==undefined&&(typeof input.replacement!=='string'||!input.replacement||input.replacement.length>100))throw new Error('Invalid local sync state. Existing data has not been reset.');
  const local = { ...input, workspace: input.workspace === known ? known : checked(input.workspace) };
  const taskIds=new Set(local.workspace.tasks.map(t=>t.id));const queue=input.parentReviewQueue;if(queue!==undefined&&(!queue||queue.workspaceId!==local.workspace.id||!Array.isArray(queue.ids)||queue.ids.some(id=>typeof id!=='string'||!taskIds.has(id))||new Set(queue.ids).size!==queue.ids.length))throw new Error('Invalid local parent review queue.');
  if (input.outgoing != null) {
    const o = input.outgoing;
    if (typeof o.operationId !== 'string' || !o.operationId || o.operationId.length > 200 ||
      !natural(o.baseVersion) || o.baseVersion !== input.syncVersion || !input.dirty)
      throw new Error('Invalid pending sync operation. Existing data has not been reset.');
    local.outgoing = { operationId: o.operationId, baseVersion: o.baseVersion, workspace: own && sentChecked.has(o.workspace) ? o.workspace : checked(o.workspace) };
    sentChecked.add(local.outgoing.workspace);
    if (local.outgoing.workspace.id !== local.workspace.id) throw new Error('Pending sync belongs to another workspace.');
  }
  // A base this build cannot read is left out: the next conflict compares the two whole copies, as before.
  if (input.base !== undefined && reading) try { if (!natural(input.base.version)) throw new Error('Invalid base copy.'); local.base = { version: input.base.version, workspace: validate(input.base.workspace) }; } catch { delete local.base; }
  if (input.recoveries !== undefined) local.recoveries = validateCopies(input.recoveries);
  if (input.quarantined !== undefined && (!Array.isArray(input.quarantined) || input.quarantined.some(q => !q || !['conflict-copy','pending-operation'].includes(q.kind) || typeof q.error !== 'string'))) throw new Error('Invalid held records.');
  return local;
}
// A conflict copy or pending operation saved by an older build can fail a rule this build added.
// The live workspace still opens; the failing record is held raw, with its reason, for export.
function openLocal(input: Local): Local {
  try { return validateLocal(input, true); }
  catch {
    const { outgoing, recoveries, ...rest } = input, quarantined = [...(rest.quarantined ?? [])], ids = new Set<string>(), local = validateLocal(rest, true);
    const salvage = <T>(kind: Quarantined['kind'], raw: unknown, check: () => T): T | undefined => { try { return check(); } catch (e) { quarantined.push({ kind, raw, error: e instanceof Error ? e.message : String(e) }); return undefined; } };
    if (outgoing != null) local.outgoing = salvage('pending-operation', outgoing, () => validateLocal({ ...rest, outgoing }).outgoing) ?? null;
    if (recoveries !== undefined) local.recoveries = (Array.isArray(recoveries) ? recoveries : [recoveries]).flatMap(r => {
      const copy = salvage('conflict-copy', r, () => { const [copy] = validateCopies([r]); if (ids.has(copy.id)) throw new Error('Invalid saved conflict copy.'); ids.add(copy.id); return copy; });
      return copy ? [copy] : [];
    });
    local.quarantined = quarantined;
    return local;
  }
}
export const DB = 'taskandeye-web-validation-v1';
export class SaveConflict extends Error { constructor(readonly record:'active'|'task-edits'='active') { super('Another tab was saving at the same moment, so that was not done. Try again.'); } }
// The other tab replaced the workspace (a restore, a sign-in or sign-out), so nothing of the one before goes onto it
// (app/state.ts keepApart).
export class WorkspaceReplaced extends SaveConflict { constructor() { super(); this.message = 'Another tab replaced this workspace. Press Carry on to open it here.'; } }
const saves=typeof BroadcastChannel==='function'?new BroadcastChannel('taskandeye-saves'):null;
// Node's channel (the unit tests) would otherwise keep the process alive.
(saves as {unref?:()=>void}|null)?.unref?.();
export function onOtherTabSave(heard:(replaced:boolean)=>void):void{saves?.addEventListener('message',e=>heard(e.data==='replaced'));}
const announce=(replaced=false):void=>saves?.postMessage(replaced?'replaced':'saved');
// The storage opened, but the saved record failed validation; `record` is that record, untouched.
export class StoredDataInvalid extends Error { constructor(readonly record: unknown, reason: unknown) { super(reason instanceof Error ? reason.message : String(reason)); } }
export const storageTiming = { attempt: 10_000, total: 120_000, backoff: 250, backoffMax: 4000, retryEvery: 15_000 };
// A save the page gave up on while its transaction may still have landed (a phone resuming runs the timer before the events
// queued while it slept), which the page then checks for (app/state.ts adoptLanded) instead of refusing every later save.
export class StorageStalled extends Error {}
const stalled = () => new StorageStalled('Not saved yet: this device’s storage has not answered for 2 minutes. Your work is on screen and this page keeps trying: leave it open, or download a backup.');
// WebKit reports a lost or closing connection as UnknownError or InvalidStateError.
const lost = (e: unknown) => e instanceof StorageStalled || ['UnknownError', 'InvalidStateError'].includes((e as { name?: string } | null)?.name ?? '');
const wakers = new Set<() => void>();
// The page is shown again or the network is back: a wait ends now, and a try that has run over a second is given up.
export function resumeStorage(): void { for (const wake of [...wakers]) wake(); }
const onResume = () => { if (globalThis.document?.visibilityState !== 'hidden') resumeStorage(); };
for (const type of ['pageshow', 'focus', 'online']) globalThis.addEventListener?.(type, onResume);
globalThis.document?.addEventListener?.('visibilitychange', onResume);
const sleep = (ms: number) => new Promise<void>(resolve => { const wake = () => { clearTimeout(timer); wakers.delete(wake); resolve(); }, timer = setTimeout(wake, ms); wakers.add(wake); });
const waiters = new Set<(waiting: boolean) => void>();
let waiting = 0;
// Told when a try failed and storage is being tried again, and when that ends either way.
export function onStorageWaiting(listener: (waiting: boolean) => void): void { waiters.add(listener); }
const wait = (by: 1 | -1) => { const was = waiting > 0; waiting += by; if (was !== waiting > 0) for (const l of waiters) l(waiting > 0); };
// `attempt` gets `hung`, which settles when this try has run for too long or the page was shown again; it rejects when the
// storage is lost, and is run again then.
async function retrying<T>(attempt: (hung: Promise<void>) => Promise<T>): Promise<T> {
  const deadline = Date.now() + storageTiming.total; let delay = storageTiming.backoff, flagged = false;
  try {
    for (;;) {
      const started = Date.now(); let drop = () => {};
      const hung = new Promise<void>(resolve => {
        const timer = setTimeout(resolve, storageTiming.attempt), wake = () => { if (Date.now() - started > 1000) resolve(); };
        wakers.add(wake); drop = () => { clearTimeout(timer); wakers.delete(wake); };
      });
      try { return await attempt(hung); }
      catch (e) { if (!lost(e)) throw e; if (Date.now() >= deadline) throw stalled(); }
      finally { drop(); }
      if (!flagged) { flagged = true; wait(1); }
      await sleep(delay); delay = Math.min(delay * 2, storageTiming.backoffMax);
    }
  } finally { if (flagged) wait(-1); }
}
function openOnce(hung: Promise<void>): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1); let over = false;
    const fail = (e: unknown) => { over = true; reject(e); };
    void hung.then(() => fail(stalled()));
    r.onupgradeneeded = () => r.result.createObjectStore('local');
    r.onsuccess = () => { if (over) r.result.close(); else resolve(r.result); };
    r.onerror = () => fail(r.error); r.onblocked = () => fail(stalled());
  });
}
const open = (): Promise<IDBDatabase> => retrying(openOnce);
// `run` is tried on a fresh connection until it answers; it must be safe to run again, and `hung` tells it to abort.
const persistent = <T>(run: (db: IDBDatabase, hung: Promise<void>) => Promise<T>): Promise<T> => retrying(async hung => {
  const db = await openOnce(hung);
  try { return await Promise.race([run(db, hung), hung.then((): never => { throw stalled(); })]); } finally { db.close(); }
});
export async function read(): Promise<Local | null> {
  return persistent((db, hung) => new Promise((resolve, reject) => {
    const tx = db.transaction('local'), store = tx.objectStore('local'), r = store.get('active');
    void hung.then(() => { try { tx.abort(); } catch { /* it finished */ } });
    r.onsuccess = () => {
      const apart = store.get('recoveries');
      apart.onsuccess = () => {
        try {
          // Copies still inside the workspace record beside a record of their own were saved there by an older build open in
          // another tab: they are kept too, and the next save moves them across.
          const joined = r.result ? joinCopies(apart.result?.copies, r.result.recoveries) : null;
          const record = joined ? { ...r.result, recoveries: joined.copies } : r.result;
          const opened = record ? openLocal(record) : null;
          // Copies that failed a check were held aside, so the next save writes the record again without them.
          storedCopies = opened && joined && !joined.moved && (opened.quarantined?.length ?? 0) === (r.result.quarantined?.length ?? 0) ? copiesKey(opened.recoveries) : null;
          resolve(opened);
        } catch(e) { reject(new StoredDataInvalid(r.result, e)); }
      };
    };
    r.onerror = () => reject(r.error);
  }));
}
export type TaskEditWrite={scope:string;value:TaskEditStore;expected:number;source?:{scope:string;expected:number;missing?:true}};
// `checked`: the workspace the caller has just checked in this same turn.
export async function write(local: Local, restoring = false, taskEdit?:TaskEditWrite, replacing = false, checked?:Workspace): Promise<number> {
  const apart = copiesApart(), copiesChanged = apart && copiesKey(local.recoveries) !== storedCopies;
  const candidate = validateLocal(apart && !copiesChanged ? { ...local, recoveries: undefined } : local, false, true, checked);
  if (copiesChanged && candidate.recoveries) candidate.recoveries = newestCopies(candidate.recoveries);
  // What goes into the workspace record: without the copies when they are kept apart.
  const record = (generation: number): Local => { const { recoveries, ...rest } = candidate; void recoveries; return { ...(apart ? rest : candidate), generation }; };
  if (candidate.generation === Number.MAX_SAFE_INTEGER) throw new Error('Local save generation is exhausted. Export a backup before continuing.');
  let tried = false;
  return persistent((db, hung) => new Promise<number>((resolve, reject) => {
    const again = tried; tried = true;
    const tx = db.transaction('local', 'readwrite'); const store = tx.objectStore('local');
    // WebKit can still deliver a request's success after the transaction was given up on and aborted; aborting it again throws.
    const stop = (): void => { try { tx.abort(); } catch { /* it already ended: onabort or oncomplete says how */ } };
    let conflict: SaveConflict | null = null; let writeError: unknown = null; const request = store.get('active');
    const putActive = (): void => {
      // Checked again in the same breath as it is written: it is no copy, and the storage took a moment to open.
      check(candidate.workspace);
      store.put(record(local.generation + 1), 'active');
      if (copiesChanged) { if (candidate.recoveries?.length) store.put({ copies: candidate.recoveries }, 'recoveries'); else store.delete('recoveries'); }
    };
    request.onsuccess = () => {
      if ((request.result?.generation ?? 0) !== local.generation) {
        // Only a later try of this same save: an earlier one that was given up on had landed after all.
        if (again && equalRecord(request.result, record(local.generation + 1))) return;
        conflict = new SaveConflict('active'); stop(); return; }
      try {
        if(!restoring)assertWorkspaceUpgrade(request.result?.workspace??null,candidate.workspace);
        else if(request.result?.workspace?.id===candidate.workspace.id)assertNativeLiveUpgrade(request.result.workspace,candidate.workspace);
        if(taskEdit){
          const change=taskEdit,value=parseTaskEdits(change.value,candidate.workspace.id);if(!Number.isSafeInteger(change.expected)||change.expected<0||change.expected===Number.MAX_SAFE_INTEGER||value.generation!==change.expected)throw new Error('Task draft generation is invalid or exhausted. Export your draft before continuing.');
          const writeDestination=()=>{const draftRead=store.get('task-edits:'+change.scope);draftRead.onsuccess=()=>{try{const prior=parseTaskEdits(draftRead.result,candidate.workspace.id);if(prior.generation!==change.expected){conflict=new SaveConflict('task-edits');stop();return;}store.put({...value,generation:change.expected+1},'task-edits:'+change.scope);putActive();}catch(e){writeError=e;stop();}};};
          if(change.source){
            const source=change.source;if(!source.scope||source.scope===change.scope||!Number.isSafeInteger(source.expected)||source.expected<0)throw new Error('Invalid draft recovery source. Review the saved records again.');
            const sourceRead=store.get('task-edits:'+source.scope);sourceRead.onsuccess=()=>{try{if(source.missing?sourceRead.result!=null:sourceRead.result==null||parseTaskEdits(sourceRead.result,candidate.workspace.id).generation!==source.expected){conflict=new SaveConflict('task-edits');stop();return;}writeDestination();}catch(e){writeError=e;stop();}};
          }else writeDestination();
        }else putActive();
      }
      catch (e) { writeError = e; stop(); }
    };
    // Aborted when given up on, a stalled write cannot land later under a save this page has already tried again.
    void hung.then(stop);
    tx.oncomplete = () => { if (copiesChanged) storedCopies = copiesKey(candidate.recoveries); announce(replacing); resolve(local.generation + 1); };
    tx.onabort = () => reject(conflict ?? writeError ?? tx.error ?? new Error('Local save failed.'));
  }));
}
// Restore from the screen that names invalid saved data: replaces that record with a backup, only while it is still the one shown.
// Saved conflict copies are in a record of their own, which may hold work the backup lacks, so they stay.
export async function replaceInvalid(found: StoredDataInvalid, w: Workspace): Promise<void> {
  const generation = (found.record as {generation?: number} | null)?.generation ?? 0;
  const candidate = validateLocal({workspace:w,dirty:true,syncVersion:0,syncBound:false,generation:(natural(generation) && generation < Number.MAX_SAFE_INTEGER ? generation : 0) + 1});
  await persistent((db, hung) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction('local', 'readwrite'), store = tx.objectStore('local'), request = store.get('active');
    let changed = false;
    void hung.then(() => { try { tx.abort(); } catch { /* it finished */ } });
    request.onsuccess = () => { if (equalRecord(request.result, candidate)) return; if (JSON.stringify(request.result) !== JSON.stringify(found.record)) { changed = true; tx.abort(); return; } store.put(candidate, 'active'); storedCopies = null; };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(changed ? new SaveConflict() : tx.error ?? new Error('Local save failed.'));
  }));
}
type HeldTab = { saved: Workspace; workspace: Workspace; replacement?: string };
const HELD_TAB = 'held-tab:', heldRange = () => IDBKeyRange.bound(HELD_TAB, 'held-tab;', false, true);
const settled = (tx: IDBTransaction, hung: Promise<void>) => new Promise<void>((resolve, reject) => {
  void hung.then(() => { try { tx.abort(); } catch { /* it finished */ } });
  tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error ?? new Error('Local save failed.'));
});
export async function holdTab(value: HeldTab): Promise<void> {
  const key = HELD_TAB + crypto.randomUUID();
  await persistent((db, hung) => { const tx = db.transaction('local', 'readwrite'); tx.objectStore('local').put(value, key); return settled(tx, hung); });
}
export async function heldTabs(): Promise<{ key: string; value: HeldTab }[]> {
  return persistent(async (db, hung) => {
    const tx = db.transaction('local'), store = tx.objectStore('local'), keys = store.getAllKeys(heldRange()), values = store.getAll(heldRange());
    await settled(tx, hung);
    return keys.result.map((key, i) => ({ key: String(key), value: values.result[i] as HeldTab }));
  });
}
export async function dropHeldTab(key: string): Promise<void> {
  await persistent((db, hung) => { const tx = db.transaction('local', 'readwrite'); tx.objectStore('local').delete(key); return settled(tx, hung); });
}
let firstRun:((seeded:Workspace)=>void)|null=null;
// The app's welcome registers here. It runs only in the tab whose write stored the first-run sample.
export function onFirstRun(listener:(seeded:Workspace)=>void):void{firstRun=listener;}
// Two tabs can open on one stored generation (first run, or a build upgrade); the loser re-reads the winner's record once.
export async function openStored(): Promise<Local> {
  for (let retried = false; ; retried = true) {
    const stored = await read(), local = stored ?? {workspace:workspace('steps'),dirty:true,syncVersion:0,syncBound:false,generation:0};
    const upgraded = upgradeWorkspace(local.workspace), changed = !equalRecord(upgraded, local.workspace);
    if (!changed && local.generation !== 0) return local;
    const next = changed ? {...local,workspace:upgraded,dirty:true} : local;
    let generation: number;
    try { generation = await write(next); } catch (e) { if (retried || !(e instanceof SaveConflict)) throw e; continue; }
    if (!stored) firstRun?.(next.workspace);
    return {...next,generation};
  }
}
// A file Restore cannot use, in words for the person who chose it.
export class BackupFileError extends Error {}
export const NOT_A_BACKUP = 'This file is damaged or isn’t a Task&I backup. Nothing was changed.';
export async function encodeBackup(input: unknown, max = MAX_BACKUP_BYTES): Promise<Blob> {
  const json = new Blob([JSON.stringify(input)], { type: 'application/json' });
  if (json.size > max) throw new Error(`This workspace is over ${mib(max)}, the most one backup file can hold. Your data is unchanged.`);
  const encoded = typeof CompressionStream === 'undefined' ? json
    : new Response(json.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  const file = await encoded;
  if (file.size > max) throw new Error(`This backup is over ${mib(max)}, the most Task&I can open again. Your data is unchanged.`);
  return file;
}
export async function decodeBackup(file: Blob, max = MAX_BACKUP_BYTES): Promise<unknown> {
  if (file.size > max) throw new BackupFileError(`This file is too large: Task&I can open backups up to ${mib(max)}. Your data is unchanged.`);
  const header = new Uint8Array(await file.slice(0,2).arrayBuffer());
  let stream = file.stream();
  if (header[0] === 0x1f && header[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new BackupFileError('This browser can’t open this backup. Restore it in a newer browser. Nothing was changed.');
    stream = stream.pipeThrough(new DecompressionStream('gzip'));
  }
  const reader = stream.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) { const r = await reader.read(); if (r.done) break; size += r.value.byteLength;
      if (size > max) { await reader.cancel(); throw new BackupFileError(`This backup is too large to open: it is over ${mib(max)} once unpacked. Your data is unchanged.`); }
      chunks.push(r.value);
    }
    return JSON.parse(await new Blob(chunks as BlobPart[]).text());
  } catch (e) { throw e instanceof BackupFileError ? e : new BackupFileError(NOT_A_BACKUP, { cause: e }); } finally { reader.releaseLock(); }
}
export async function backup(w: Workspace): Promise<Blob> { return encodeBackup(validate(w)); }
export async function exportBackup(w: Workspace, read: (sha256: string) => Promise<ImageBytes | null> = readImage): Promise<Blob> { return encodeBackup(await packImageBackup(validate(w), read), MAX_EXPORT_BYTES); }
export const INCREMENT_FORMAT = 'taskandeye-incremental-backup' as const;
export function partialBackup(createdAt: unknown, name = ''): BackupFileError {
  const n = Number(/-increment-(\d+)/.exec(name)?.[1] ?? 0), when = typeof createdAt === 'number' ? ` made before ${new Date(createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : '';
  return new BackupFileError(`This file holds only what changed since an earlier download. Choose it together with the last file${when} without “increment” in its name${n > 1 ? `, and every increment file up to ${String(n - 1).padStart(3, '0')}` : ', and any increment files between them'}. Nothing was changed.`);
}
// Image bytes are verified and kept before the caller replaces the workspace; a refused backup stores nothing it references.
export async function restore(file: Blob, save: (sha256: string, b: ImageBytes) => Promise<void> = saveImage): Promise<Workspace> {
  const input = await decodeBackup(file, MAX_EXPORT_BYTES), { format, createdAt } = (input ?? {}) as { format?: unknown; createdAt?: unknown };
  if (format === INCREMENT_FORMAT) throw partialBackup(createdAt, (file as Partial<File>).name);
  if (format === IMAGE_BUNDLE_FORMAT) throw new BackupFileError('This file holds only the pictures of a backup. Choose it together with the backup’s other file. Nothing was changed.');
  if (format === 'taskandeye-conflict-copies') throw new BackupFileError('This file holds saved conflict copies, not a backup. Nothing was changed.');
  const { workspace, images } = await unpackImageBackup(input), w = validate(workspace);
  for (const r of referencedImages(w)) { const b = images.get(r.sha256); if (b) await save(r.sha256, b); }
  return w;
}
const copyImages = (copies: Recovery[]) => copies.flatMap(c => [c.device, c.remote.workspace, ...(c.outgoing ? [c.outgoing.workspace] : [])].flatMap(referencedImages));
// The archive holds the copies' workspaces only, so it stays version 1 however many images they reference; their bytes are
// in this device's image store and in Download's images files. Version 2, which embedded them, is still read.
export async function backupRecoveryArchive(copies: Recovery[]): Promise<Blob> {
  return encodeBackup({format:'taskandeye-conflict-copies',version:1,copies:validateCopies(copies)});
}
export async function restoreRecoveryArchive(file: Blob, save: (sha256: string, b: ImageBytes) => Promise<void> = saveImage): Promise<Recovery[]> {
  const input = await decodeBackup(file) as {format?:unknown;version?:unknown;copies?:unknown;images?:unknown} | null;
  if (!input || input.format!=='taskandeye-conflict-copies' || (input.version!==1 && (input.version!==2 || Object.keys(input).sort().join()!=='copies,format,images,version'))) throw new Error('This is not a supported conflict-copy archive. Nothing was imported.');
  const copies = validateCopies(input.copies);
  if (input.version===2) {
    const images = await embeddedImages(input.images,'Invalid image in the conflict-copy archive. Nothing was imported.');
    for (const r of copyImages(copies)) { const b = images.get(r.sha256); if (b) await save(r.sha256, b); }
  }
  return copies;
}
// Compare JSON records without key-order sensitivity or recursive depth limits.
export function equalRecord(a: unknown, b: unknown): boolean {
  const stack: [unknown,unknown][] = [[a,b]];
  while (stack.length) {
    const [x,y] = stack.pop()!;
    if (Object.is(x,y)) continue;
    if (!x || !y || typeof x!=='object' || typeof y!=='object' || Array.isArray(x)!==Array.isArray(y)) return false;
    const keys = Object.keys(x), other = Object.keys(y);
    if (keys.length!==other.length) return false;
    for (const key of keys) {
      if (!Object.hasOwn(y,key)) return false;
      stack.push([(x as Record<string,unknown>)[key],(y as Record<string,unknown>)[key]]);
    }
  }
  return true;
}
export function mergeRecoveryArchive(current: Local, input: Recovery[]): Local | null {
  const incoming = validateCopies(input), existing = current.recoveries ?? [];
  const byId = new Map(existing.map(r=>[r.id,r]));
  const added: Recovery[] = [];
  for (const copy of incoming) {
    const previous = byId.get(copy.id);
    if (previous && !equalRecord(previous,copy)) throw new Error('A saved copy ID has different contents. Nothing was imported.');
    if (!previous) added.push(copy);
  }
  return added.length ? { ...current, recoveries:newestCopies([...existing,...added]) } : null;
}

// Browser-origin coordination identity, never included in workspace backups/sync.
export async function deviceIdentity():Promise<string>{
 const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('local','readwrite'),store=tx.objectStore('local'),r=store.get('device-id');let value:string;
 r.onsuccess=()=>{if(r.result===undefined){value=crypto.randomUUID();store.put(value,'device-id');}else if(typeof r.result==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(r.result))value=r.result;else{tx.abort();}};
 tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(new Error('Browser timer identity could not open safely. Existing data was retained.'));
 });}finally{db.close();}
}

// Editor drafts use their own record so replacing/syncing a workspace cannot
// discard them. The scope includes the account binding and workspace ID.
export async function readTaskEditRecord(scope:string):Promise<unknown> {
  const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('local'),r=tx.objectStore('local').get('task-edits:'+scope);r.onsuccess=()=>resolve(r.result??null);r.onerror=()=>reject(r.error);});}finally{db.close();}
}
export async function readNativeOwnerRecord(scope:string):Promise<unknown>{const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('local'),r=tx.objectStore('local').get('native-owner:'+scope);r.onsuccess=()=>resolve(r.result??null);r.onerror=()=>reject(r.error);});}finally{db.close();}}
type NativeRecordBinding={workspaceId:string;check:()=>void;sourceSHA256?:string;version?:number};
export async function readNativeControlRecord(scope:string):Promise<unknown>{const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('local'),r=tx.objectStore('local').get('native-control:'+scope);r.onsuccess=()=>resolve(r.result??null);r.onerror=()=>reject(r.error);});}finally{db.close();}}
export function writeNativeOwnerRecord(scope:string,value:unknown,expectedGeneration:number,binding?:NativeRecordBinding):Promise<number>{return writeNativeRecord('native-owner',scope,value,expectedGeneration,binding);}
export function writeNativeControlRecord(scope:string,value:unknown,expectedGeneration:number,binding:NativeRecordBinding):Promise<number>{return writeNativeRecord('native-control',scope,value,expectedGeneration,binding);}
async function writeNativeRecord(family:'native-owner'|'native-control',scope:string,value:unknown,expected:number,binding?:NativeRecordBinding):Promise<number>{
 if(!scope||!Number.isSafeInteger(expected)||expected<0||expected===Number.MAX_SAFE_INTEGER)throw Error('Native command metadata generation is invalid.');
 const db=await open();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('local','readwrite'),store=tx.objectStore('local'),key=family+':'+scope,r=store.get(key);let failure:unknown;
  const abort=(e:unknown)=>{failure=e;tx.abort();};
  r.onsuccess=()=>{
   if((r.result?.generation??0)!==expected){abort(new SaveConflict());return;}
   const other=store.get((family==='native-owner'?'native-control':'native-owner')+':'+scope);
   other.onsuccess=()=>{
    if((value as {pending?:unknown})?.pending&&other.result?.pending){abort(Error('Recover the pending Native command before starting another.'));return;}
    const batch=store.get('native-batch:'+scope);batch.onsuccess=()=>{
    if((value as {pending?:unknown})?.pending&&batch.result?.pending){abort(Error('Recover the pending Native Batch before starting another command.'));return;}
    const active=store.get('active');active.onsuccess=()=>{try{
     binding?.check();const a=active.result;
     if(binding&&(a?.syncScope!==scope||a?.workspace?.id!==binding.workspaceId))throw Error('Active native account or workspace changed.');
     if(binding?.sourceSHA256!==undefined&&(a.workspace.nativeImport?.sourceSHA256!==binding.sourceSHA256||a.syncVersion!==binding.version))throw Error('Native source or account version changed. Pending input retained.');
     store.put({...structuredClone(value as object),generation:expected+1},key);
    }catch(e){abort(e);}};
    };
   };
  };
  tx.oncomplete=()=>resolve(expected+1);tx.onabort=()=>reject(failure??tx.error??Error('Native command metadata could not save.'));
 });}finally{db.close();}
}
// Task drafts save on every key in a title or notes, so they keep one connection rather than opening one per key. It is
// dropped when another tab asks to upgrade, when the browser closes it, or when WebKit has lost it while hidden.
let draftConnection:Promise<IDBDatabase>|undefined;
function draftDatabase():Promise<IDBDatabase>{
  if(!draftConnection){
    const opening:Promise<IDBDatabase>=open().then(db=>{db.onversionchange=()=>{db.close();drop();};db.onclose=drop;return db;}),drop=()=>{if(draftConnection===opening)draftConnection=undefined;};
    opening.catch(drop);draftConnection=opening;
  }
  return draftConnection;
}
export async function writeTaskEditRecord(scope:string,value:TaskEditStore,expected:number):Promise<number> {
  if(!Number.isSafeInteger(expected)||expected<0||expected===Number.MAX_SAFE_INTEGER||value.generation!==expected)throw new Error('Task draft generation is invalid or exhausted. Export your draft before continuing.');
  return retrying(async hung=>{
    try{
      let db=await draftDatabase(),tx:IDBTransaction;
      try{tx=db.transaction('local','readwrite');}catch{draftConnection=undefined;db=await draftDatabase();tx=db.transaction('local','readwrite');}
      const open=tx;
      return await Promise.race([new Promise<number>((resolve,reject)=>{
        const store=open.objectStore('local'),read=store.get('task-edits:'+scope);let failure:unknown;
        void hung.then(()=>{try{open.abort();}catch{/* it finished */}});
        read.onsuccess=()=>{try{const current=parseTaskEdits(read.result,value.workspaceId);parseTaskEdits(value,value.workspaceId);if(current.generation!==expected){if(equalRecord(read.result,{...value,generation:expected+1}))return;failure=new SaveConflict('task-edits');open.abort();return;}store.put({...value,generation:expected+1},'task-edits:'+scope);}catch(e){failure=e;open.abort();}};
        open.oncomplete=()=>{announce();resolve(expected+1);};open.onabort=()=>reject(failure??open.error??new Error('Task draft could not save.'));
      }),hung.then((): never=>{throw stalled();})]);
    }catch(e){if(lost(e)){const old=draftConnection;draftConnection=undefined;void old?.then(d=>d.close(),()=>{});}throw e;}
  });
}

export async function taskEditRecordScopes(after:string|null=null):Promise<{scopes:string[];next:string|null}>{
  const prefix='task-edits:',db=await open();try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('local'),range=IDBKeyRange.bound(after===null?prefix:prefix+after,'task-edits;',after!==null,true),request=tx.objectStore('local').openKeyCursor(range),scopes:string[]=[];let more=false;
    request.onsuccess=()=>{const cursor=request.result;if(!cursor)return;if(scopes.length===100){more=true;return;}scopes.push((cursor.key as string).slice(prefix.length));cursor.continue();};
    tx.oncomplete=()=>resolve({scopes,next:more?scopes.at(-1)!:null});tx.onabort=()=>reject(tx.error??new Error('Saved device draft records could not be listed. Nothing was changed.'));
  });}finally{db.close();}
}

