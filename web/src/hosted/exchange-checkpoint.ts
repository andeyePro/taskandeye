import { type Bytes, type ContentBaseKey, type Envelope, canonicalString, openEnvelope, sealPayload, utf8 } from '../e2ee';
import { HostedApiError, HostedFlowError } from './errors';
import { type Journal, type Row, emptyJournal } from './agent-journal';
import type { ExchangePage, GrantTransport } from './transport';

export type ExchangeRequest = { call: string; request: Row; request_id: string; persona: string; at: string; needs?: string[] };
export type Pending = { seq: number; eid: string; request: ExchangeRequest | null; request_id: string };
export type Fold = { journal: Journal; after: number; pending: Map<string, Pending>; answered: Set<string>; active: number | null; resendOf: Map<string, string>; resend: Map<string, Pending>; stale: Map<string, Pending>; settled: Set<string> };
export const emptyFold = (): Fold => ({ journal: emptyJournal(), after: 0, pending: new Map(), answered: new Set(), active: null, resendOf: new Map(), resend: new Map(), stale: new Map(), settled: new Set() });

type Entry = [string, ...unknown[]];
const MAPS = ['pending', 'resendOf', 'resend', 'stale'] as const, SETS = ['answered', 'settled'] as const;
function foldEntries(f: Fold): Entry[] {
  const out: Entry[] = [['active', f.active]];
  for (const [table, rows] of Object.entries(f.journal)) for (const [key, row] of Object.entries(rows)) out.push(['journal', table, key, row]);
  for (const name of MAPS) for (const [key, value] of f[name]) out.push([name, key, value]);
  for (const name of SETS) { const ids = [...f[name]]; for (let i = 0; i < ids.length; i += 500) out.push([name, ids.slice(i, i + 500)]); }
  return out;
}
function foldOf(entries: readonly Entry[], after: number): Fold {
  const f = { ...emptyFold(), after };
  for (const [name, a, b, c] of entries) {
    if (name === 'active') f.active = a as number | null;
    else if (name === 'journal' && Object.hasOwn(f.journal, a as string)) f.journal[a as keyof Journal][b as string] = c as Row;
    else if ((SETS as readonly string[]).includes(name)) for (const id of a as string[]) f[name as 'answered'].add(id);
    else if ((MAPS as readonly string[]).includes(name)) (f[name as 'pending'] as Map<string, unknown>).set(a as string, b);
    else throw new HostedFlowError('doc_rejected', 'This page is too old to read this connection. Reload it.');
  }
  return f;
}
export function sameFold(a: Fold, b: Fold): boolean {
  const x = foldEntries(a), y = foldEntries(b);
  return a.after === b.after && x.length === y.length && x.every((entry, i) => canonicalString(entry) === canonicalString(y[i]));
}

const PART_BYTES = 4_000_000;
export type Place = { acct: string; ws: string; gid: string; gk: Uint8Array; base: ContentBaseKey };
type CheckpointTransport = Pick<GrantTransport, 'putCheckpoint' | 'getCheckpoint' | 'trimExchange'>;

export async function putCheckpoint(t: CheckpointTransport, p: Place, signer: { id: string; key: CryptoKey }, f: Fold): Promise<NonNullable<ExchangePage['checkpoint']>> {
  const id = crypto.randomUUID(), chunks: Entry[][] = [[]];
  let size = 0;
  for (const entry of foldEntries(f)) {
    const bytes = utf8(canonicalString(entry)).length + 1;
    if (size && size + bytes > PART_BYTES) { chunks.push([]); size = 0; }
    chunks.at(-1)!.push(entry); size += bytes;
  }
  for (const [part, entries] of chunks.entries()) {
    const checkpoint = { v: 1, gid: p.gid, id, covers: f.after, part, parts: chunks.length, entries };
    const envelope = await sealPayload('xchg', { request_id: `checkpoint:${id}:${part}`, checkpoint }, { acct: p.acct, ws: p.ws, dev: signer.id, z: 'deflate-raw' }, { baseKey: p.base, signKey: signer.key, idKey: p.gk as Bytes });
    await t.putCheckpoint(p.ws, p.gid, { id, part, covers: f.after }, envelope);
  }
  return { id, parts: chunks.length, through: f.after };
}

export async function openCheckpoint(t: CheckpointTransport, p: Place, at: NonNullable<ExchangePage['checkpoint']>, open: <T>(envelope: Envelope, read: (verifyKey: CryptoKey) => Promise<T>) => Promise<T>): Promise<{ fold: Fold; signers: Set<string> }> {
  const entries: Entry[] = [], signers = new Set<string>();
  for (let part = 0; part < at.parts; part++) {
    const envelope = await t.getCheckpoint(p.ws, p.gid, { id: at.id, part });
    let value;
    try {
      value = await open(envelope, async verifyKey => (await openEnvelope(envelope, { baseKey: p.base, verifyKey, idKey: p.gk as Bytes, expect: { acct: p.acct, ws: p.ws, kind: 'xchg' } })).value as { checkpoint?: Record<string, unknown> });
    } catch (error) {
      if (error instanceof HostedFlowError && error.code === 'directory_untrusted') throw new HostedFlowError('directory_untrusted', 'its record was sealed by a device you removed. Disconnect this agent and connect it again');
      throw error;
    }
    const c = value.checkpoint;
    if (!c || c.v !== 1 || c.gid !== p.gid || c.id !== at.id || c.covers !== at.through || c.part !== part || c.parts !== at.parts || !Array.isArray(c.entries)) throw new HostedFlowError('doc_rejected', 'its record does not open');
    for (const entry of c.entries as Entry[]) entries.push(entry);
    signers.add(envelope.h.dev);
  }
  return { fold: foldOf(entries, at.through), signers };
}
export const checkpointGone = (error: unknown): boolean => error instanceof HostedApiError && error.status === 404 && error.details.kind === 'checkpoint';
