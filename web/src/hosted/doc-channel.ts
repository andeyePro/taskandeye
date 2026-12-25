import { type Envelope, Keyring, blobEid, importPublic, openEnvelope, sealPayload } from '../e2ee';
import { type ImageBytes, type ImageType, verifyImageBytes } from '../message-images';
import { sent, spent } from '../busy';
import type { HostedSession } from './account';
import type { DeviceStore } from './device-store';
import { signerKey } from './directory';
import { HostedApiError, HostedFlowError } from './errors';
import type { DocPut, WorkspaceTransport } from './transport';
import type { Restored } from '../sync';

export async function createHostedWorkspace(session: HostedSession, transport: WorkspaceTransport, ws: string = crypto.randomUUID()): Promise<{ ws: string; keyring: Keyring }> {
  const keyring = Keyring.create(session.u.acct, ws);
  const created = await transport.createWorkspace({ keyring: await keyring.wrap(session.u.krk, session.u.arkVersion), ws });
  if (created.ws !== ws) throw new HostedFlowError('directory_untrusted', 'The service created a different workspace id.');
  return { ws, keyring };
}
export async function loadKeyring(session: HostedSession, transport: WorkspaceTransport, ws: string, store?: DeviceStore): Promise<Keyring> {
  const view = await transport.keyring(ws), doc = view.keyring;
  if (!doc || doc.acct !== session.u.acct || doc.ws !== ws || doc.ark_version !== session.u.arkVersion) throw new HostedFlowError('directory_untrusted', 'The keyring is missing or belongs to another account, workspace or key version.');
  const keyring = await Keyring.unwrap(doc, session.u.krk);
  if (keyring.epoch !== view.epoch) throw new HostedFlowError('directory_untrusted', 'The keyring does not hold the current epoch.');
  const seen = await store?.epoch(ws), { arkVersion } = session.u;
  if (seen && keyring.epoch < seen.epoch + Math.max(0, arkVersion - seen.arkVersion)) throw new HostedFlowError('directory_untrusted', 'The service offered older keys for your tasks than this device expects. Nothing was changed here.');
  if (store && (seen?.epoch !== keyring.epoch || seen.arkVersion !== arkVersion)) await store.sawEpoch(ws, { epoch: keyring.epoch, arkVersion });
  return keyring;
}

function assertIntegerNumbers(value: unknown): void {
  const stack: [unknown, string][] = [[value, '$']];
  while (stack.length) {
    const [v, path] = stack.pop()!;
    if (typeof v === 'number') {
      if (!Number.isSafeInteger(v) || Object.is(v, -0)) throw new HostedFlowError('non_integer_number', `The workspace holds ${String(v)} at ${path}; hosted sync carries whole numbers only. Nothing was sent.`);
    } else if (Array.isArray(v)) v.forEach((x, i) => stack.push([x, `${path}[${i}]`]));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) stack.push([x, `${path}.${k}`]);
  }
}

export async function prepareDoc(session: HostedSession, keyring: Keyring, ws: string, workspace: unknown, base: number): Promise<DocPut> {
  const start = performance.now();
  assertIntegerNumbers(workspace);
  const envelope = await sealPayload('doc', workspace, { acct: session.u.acct, ws, dev: session.device.id, ver: base + 1, z: 'deflate-raw' }, { baseKey: keyring.baseKey(), signKey: session.device.keys.ds.privateKey });
  spent(performance.now() - start); sent(envelope.c.length);
  return { base, envelope, operationId: crypto.randomUUID() };
}

export type PushResult = { status: 'accepted'; version: number } | { status: 'stale'; current: number } | { status: 'epoch' };
export async function pushDoc(transport: WorkspaceTransport, ws: string, put: DocPut): Promise<PushResult> {
  try {
    const { version } = await transport.putDoc(ws, put);
    if (version !== put.base + 1) throw new HostedFlowError('doc_rejected', 'The service acknowledged a different version.');
    return { status: 'accepted', version };
  } catch (error) {
    if (error instanceof HostedApiError && error.reason === 'stale_version') return { status: 'stale', current: Number(error.details.version) };
    if (error instanceof HostedApiError && error.code === 'E_EPOCH') return { status: 'epoch' };
    throw error;
  }
}

export async function openDoc(session: HostedSession, keyring: Keyring, ws: string, version: number, envelope: Envelope): Promise<unknown> {
  if (envelope.h?.ver !== version) throw new HostedFlowError('doc_rejected', 'The document envelope is bound to a different version.');
  if (Number(/^ws:([0-9]+)$/.exec(envelope.h.key)?.[1]) > keyring.epoch) throw new HostedFlowError('keyring_stale', 'This device has not read the keys this document is sealed under.');
  const start = performance.now(), opened = await openEnvelope(envelope, { baseKey: keyring.baseKeyFor(envelope.h.key), verifyKey: await importPublic('Ed25519', signerKey(session.directory, envelope.h.dev)), expect: { acct: session.u.acct, ws, kind: 'doc' } });
  spent(performance.now() - start);
  return opened.value;
}

export type Accept = (workspace: unknown) => void;
type Pulled = { restores?: Restored[] } & ({ status: 'empty'; version: number } | { status: 'current'; version: number; workspace: unknown } | { status: 'rejected'; version: number; workspace: unknown; error: Error });
export async function pullDoc(session: HostedSession, transport: WorkspaceTransport, keyring: Keyring, ws: string, accept?: Accept): Promise<Pulled> {
  const { version, envelope, restores } = await transport.getDoc(ws), after = restores ? { restores } : {};
  if (!envelope) return { status: 'empty', version, ...after };
  const workspace = await openDoc(session, keyring, ws, version, envelope);
  try { accept?.(workspace); } catch (error) { return { status: 'rejected', version, workspace, error: error as Error, ...after }; }
  return { status: 'current', version, workspace, ...after };
}

export async function uploadImage(session: HostedSession, transport: WorkspaceTransport, keyring: Keyring, ws: string, sha256: string, image: ImageBytes): Promise<string> {
  await verifyImageBytes(sha256, image);
  const envelope = await sealPayload('blob', { type: image.type, bytes: image.data }, { acct: session.u.acct, ws, dev: session.device.id }, { baseKey: keyring.baseKey(), signKey: session.device.keys.ds.privateKey, idKey: keyring.wik });
  await transport.putBlob(ws, envelope.h.eid, envelope);
  return envelope.h.eid;
}
export async function fetchImage(session: HostedSession, transport: WorkspaceTransport, keyring: Keyring, ws: string, sha256: string): Promise<ImageBytes | null> {
  const eid = await blobEid(keyring.wik, sha256), envelope = await transport.getBlob(ws, eid);
  if (!envelope) return null;
  if (envelope.h?.eid !== eid) throw new HostedFlowError('doc_rejected', 'The service returned a different image.');
  const opened = await openEnvelope(envelope, { baseKey: keyring.baseKeyFor(envelope.h.key), verifyKey: await importPublic('Ed25519', signerKey(session.directory, envelope.h.dev)), idKey: keyring.wik, expect: { acct: session.u.acct, ws, kind: 'blob' } });
  const blob = opened.value as { sha256: string; type: string; bytes: Uint8Array }, image = { type: blob.type as ImageType, data: blob.bytes };
  await verifyImageBytes(sha256, image);
  return image;
}
