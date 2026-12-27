import { type Envelope, type Keyring, canonicalString } from '../e2ee';
import type { HostedSession } from './account';
import { DOC_MAX_BYTES, sealedBytes, tooBigLine } from '../document-size';
import type { Workspace } from '../model';
import { openDoc, prepareDoc, pullDoc } from './doc-channel';
import { HostedApiError, HostedFlowError, RETRYING, transientFailure } from './errors';
import type { DocPut, WorkspaceTransport } from './transport';
import type { Restored } from '../sync';

export type DocLink = {
  transport: WorkspaceTransport; ws: string; scope: string;
  session: () => HostedSession; reloadSession: () => Promise<HostedSession>;
  keyring: () => Promise<Keyring>; reloadKeyring: () => Promise<Keyring>;
  firstSends?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  landed?: (version: number) => void;
};

const FIRST_SEND = 'taskandeye-first-send-v1', UNAPPLIED_DAYS = 25, CLOCK_SLACK_MS = 5 * 60_000;
const firstSendKey = (scope: string) => `${FIRST_SEND}:${scope}`;
export function recordCreated(scope: string, storage: Pick<Storage, 'setItem'>, operationId: string): void { try { storage.setItem(firstSendKey(scope), JSON.stringify({ operationId, at: Date.now() })); } catch {  } }
export function forgetFirstSend(scope: string, storage: Pick<Storage, 'removeItem'>): void { try { storage.removeItem(firstSendKey(scope)); } catch {  } }

export class HostedSyncError extends Error {
  constructor(readonly code: 'limit' | 'rate_limited' | 'refused' | 'too_large', message: string, readonly cause?: unknown) { super(message); this.name = 'HostedSyncError'; }
}
const refusal = (e: unknown) => { const api = e instanceof HostedSyncError ? e.cause : e; return api instanceof HostedApiError ? api : null; };
export const signedOut = (e: unknown): boolean => { const api = refusal(e); return api?.status === 401 && api.code === 'E_AUTH'; };
export const serviceBusy = (e: unknown): boolean => { const api = refusal(e); return !!api && api.code !== 'E_LIMIT' && transientFailure(api); };
export const storageFull = (e: unknown): boolean => refusal(e)?.code === 'E_LIMIT';
export const deviceRequired = (e: unknown): boolean => refusal(e)?.reason === 'device_required';
function plain(error: HostedApiError): Error {
  if (error.code === 'E_LIMIT') return new HostedSyncError('limit', error.message, error);
  if (error.code === 'E_RATE_LIMITED') return new HostedSyncError('rate_limited', 'Too many changes at once. Sync tries again shortly; your work is saved here.', error);
  return new HostedSyncError('refused', RETRYING, error);
}

export async function withSigners<T>(link: Pick<DocLink, 'session' | 'reloadSession'>, open: (session: HostedSession) => Promise<T>): Promise<T> {
  try { return await open(link.session()); } catch (error) {
    if (!(error instanceof HostedFlowError && error.code === 'directory_untrusted')) throw error;
    return open(await link.reloadSession());
  }
}

export function docRequest(link: DocLink): typeof fetch {
  const sealed = new Map<string, DocPut>();
  const key = firstSendKey(link.scope);
  const madeAt = (operationId: string): number | null => { try { const r = JSON.parse(link.firstSends?.getItem(key) ?? 'null'); return r?.operationId === operationId && Number.isFinite(r.at) ? r.at : null; } catch { return null; } };
  const newest = (w: Partial<Workspace>): number | null => { const at = [...(w.messages ?? []).map(m => m.createdAt), ...(w.taskOperations ?? []).map(o => o.at)].filter(Number.isFinite); return at.length ? Math.max(...at) : null; };
  const youngEnough = (outgoing: { operationId: string; workspace: unknown }): boolean => { const at = madeAt(outgoing.operationId) ?? newest(outgoing.workspace as Partial<Workspace>), age = at === null ? NaN : Date.now() - at; return age >= -CLOCK_SLACK_MS && age < UNAPPLIED_DAYS * 86_400_000; };
  const reply = (status: number, body: object) => Object.assign(new Response(null, { status, headers: { 'Content-Type': 'application/json' } }), { json: async () => Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) });
  const pull = async () => {
    const open = () => withSigners(link, async session => pullDoc(session, link.transport, await link.keyring(), link.ws));
    try { return await open(); } catch (error) {
      if (!(error instanceof HostedFlowError && error.code === 'keyring_stale')) throw error;
      await link.reloadKeyring();
      return open();
    }
  };
  const current = async () => {
    const pulled = await pull();
    return { version: pulled.version, workspace: pulled.status === 'empty' ? null : pulled.workspace, restores: pulled.restores };
  };
  return async (_input, init) => {
    if ((init?.method ?? 'GET') === 'GET') return reply(200, { ...(await current()), scope: link.scope });
    const outgoing = JSON.parse(String(init!.body)) as { operationId: string; baseVersion: number; workspace: unknown; restore?: string };
    const receipt = (restores?: Restored[]) => reply(200, { scope: link.scope, version: outgoing.baseVersion + 1, workspace: outgoing.workspace, restores });
    for (let epochRetry = true; ; epochRetry = false) {
      let put = sealed.get(outgoing.operationId);
      if (!put) {
        put = { ...(await prepareDoc(link.session(), await link.keyring(), link.ws, outgoing.workspace, outgoing.baseVersion)), operationId: outgoing.operationId, ...outgoing.restore ? { restore: outgoing.restore } : {} };
        const bytes = sealedBytes(put.envelope);
        if (bytes > DOC_MAX_BYTES) throw new HostedSyncError('too_large', tooBigLine(outgoing.workspace as Workspace));
        sealed.set(outgoing.operationId, put);
      }
      try {
        const { version, restores } = await link.transport.putDoc(link.ws, put);
        if (version !== outgoing.baseVersion + 1) return reply(409, { error: 'operation_reused' });
        sealed.delete(outgoing.operationId);
        link.landed?.(outgoing.baseVersion + 1);
        return receipt(restores);
      } catch (error) {
        if (!(error instanceof HostedApiError)) throw error;
        if (error.status === 413 && error.reason === 'too_large') { sealed.delete(outgoing.operationId); throw new HostedSyncError('too_large', tooBigLine(outgoing.workspace as Workspace), error); }
        if (error.code === 'E_EPOCH' && epochRetry) { sealed.delete(outgoing.operationId); await link.reloadKeyring(); continue; }
        if (error.reason === 'stale_version') return reply(409, youngEnough(outgoing) || error.details.unapplied === true ? { error: 'stale_version', unapplied: true } : { error: 'stale_version' });
        if (error.reason === 'operation_reused' || error.reason === 'receipt_collision') {
          const now = await current();
          if (now.version === outgoing.baseVersion + 1 && now.workspace !== null && canonicalString(now.workspace) === canonicalString(outgoing.workspace)) { sealed.delete(outgoing.operationId); return receipt(now.restores); }
          return reply(409, { error: 'operation_reused' });
        }
        if (error.status === 426) throw error;
        throw plain(error);
      }
    }
  };
}

type KeptLink = Pick<DocLink, 'transport' | 'ws' | 'session' | 'reloadSession' | 'keyring' | 'reloadKeyring'>;
export async function keptBase(link: KeptLink, version: number): Promise<unknown | null> {
  const kept = await link.transport.getDocBase(link.ws);
  return kept.version === version && kept.envelope ? openKept(link, version, kept.envelope) : null;
}
export async function restoredDoc(link: KeptLink, version: number): Promise<unknown | null> {
  const { envelope } = await link.transport.getRestoredDoc(link.ws, version);
  return envelope ? openKept(link, version, envelope).catch(e => { if (e instanceof HostedFlowError && e.code === 'directory_untrusted') return null; throw e; }) : null;
}
async function openKept(link: KeptLink, version: number, envelope: Envelope): Promise<unknown> {
  const open = () => withSigners(link, async session => openDoc(session, await link.keyring(), link.ws, version, envelope));
  try { return await open(); } catch (error) {
    if (!(error instanceof HostedFlowError && error.code === 'keyring_stale')) throw error;
    await link.reloadKeyring();
    return open();
  }
}
