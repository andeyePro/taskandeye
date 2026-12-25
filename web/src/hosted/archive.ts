import { type Keyring, sha256, hex } from '../e2ee';
import { BACKUP_FORMAT, type EmbeddedImages, type ImageBytes, imageBundle, readImageBundle, referencedImages, splitImages, unpackImageBackup } from '../message-images';
import { decodeBackup, encodeBackup } from '../storage';
import { fetchImage, pullDoc } from './doc-channel';
import { HostedFlowError } from './errors';
import { type DocLink, withSigners } from './sync-adapter';
import type { WorkspaceTransport } from './transport';

export type Archive = { file: Blob; imageFiles: Blob[]; sha256: string; version: number; images: number; missing: string[] };

export async function exportArchive(signers: Pick<DocLink, 'session' | 'reloadSession'>, transport: WorkspaceTransport, keyring: Keyring, ws: string): Promise<Archive> {
  const pulled = await withSigners(signers, session => pullDoc(session, transport, keyring, ws));
  if (pulled.status === 'empty') throw new HostedFlowError('archive_unverified', 'This hosted workspace has no document yet.');
  return archiveOf(pulled.workspace, pulled.version, sha => withSigners(signers, session => fetchImage(session, transport, keyring, ws, sha)));
}
export async function archiveOf(held: unknown, version: number, read: (sha256: string) => Promise<ImageBytes | null>): Promise<Archive> {
  const workspace = held as Parameters<typeof referencedImages>[0];
  const fetched = new Map<string, ImageBytes>(), refs = referencedImages(workspace);
  for (const r of refs) {
    const image = await read(r.sha256);
    if (image) fetched.set(r.sha256, image);
  }
  const parts: EmbeddedImages[] = [];
  await splitImages(refs, async sha => fetched.get(sha) ?? null, new Set(), async images => { parts.push(images); });
  const single = parts.length <= 1;
  const file = await encodeBackup(single && parts.length ? { format: BACKUP_FORMAT, version: 1, workspace, images: parts[0] } : workspace);
  const imageFiles = single ? [] : await Promise.all(parts.map(p => encodeBackup(imageBundle(p)))), digest = hex(await sha256(new Uint8Array(await file.arrayBuffer())));
  const back = single ? await unpackImageBackup(await decodeBackup(file)) : { workspace: await decodeBackup(file), images: new Map<string, ImageBytes>() };
  for (const f of imageFiles) for (const [k, v] of await readImageBundle(await decodeBackup(f))) back.images.set(k, v);
  const same = JSON.stringify(back.workspace) === JSON.stringify(workspace) && back.images.size === fetched.size && [...fetched.keys()].every(k => back.images.has(k));
  if (!same) throw new HostedFlowError('archive_unverified', 'The archive did not read back as the workspace it was built from. Nothing was offered.');
  return { file, imageFiles, sha256: digest, version, images: fetched.size, missing: refs.map(r => r.sha256).filter(s => !fetched.has(s)) };
}
