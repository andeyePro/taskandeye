import { agentWorkspace } from '../diary';
import type { Lapsed } from '../agent-working';
import { AGENT_PERSONAS, scopesDiffer } from '../agent-exchange';
import { type ModelRead, readSaid } from '../agent-model';
import { focusScope } from '../focus';
import { focusOrder } from '../critical-path';
import { agentOrder } from '../priority-navigation';
import { type Bytes, type DirectoryEntry, ContentBaseKey, type Keyring, aesGcmDecrypt, aesGcmEncrypt, b64url, blobEid, canonical, certifyEntry, derivedContentKey, fromB64url, hkdfLabel, canonicalString, importPublic, leaseKey, newAgentTicket, agentGrantMac, encodeAgentTicket, openAgentModel, openEnvelope, pairingCheckNumber, parseCanonical, sealAgentModel, sealGrant, sealPayload, validateEntry, verifyAgentTicket } from '../e2ee';
import { count, sent, spent } from '../busy';
import type { Workspace } from '../model';
import { postHome } from '../message-moves';
import { branchIds } from '../agent-exchange';
import type { HostedSession } from './account';
import { type Journal, type JournalDelta, type OwnDevice, type Row, ExchangeError, TIME_PERSONA, connectionPersonas, keepsTime, timeProjection, timerTakes, agentClosings, agentSnapshot, primeSnapshot, applyAgentCall, applyDelta, connectRefusal, emptyJournal, exchangeState, journalDelta, journalThreadMarks, namesSeen, ownerCall, recordRefusal, reviewerView } from './agent-journal';
import { live, sealLabel, signerKey } from './directory';
import { HostedApiError, HostedFlowError, transientFailure } from './errors';
import { type ExchangeRequest, type Fold, type Pending, type Place, checkpointGone, emptyFold, openCheckpoint, putCheckpoint, sameFold } from './exchange-checkpoint';
import { withSigners } from './sync-adapter';
import type { ExchangePage, ExchangePost, GrantModel, GrantTransport, PairingTransport, PairingView, TicketTransport, WorkspaceTransport } from './transport';
import { breathe, whenQuiet } from '../pace';
import { utf8InPieces } from '../e2ee/canonical';

export type AgentGrant = { gid: string; device: string; ds: string; personas: string[]; root: string | null; gk: Bytes; label: string; created: string };
const agentLabel = (personas: string[]) => personas.map(p => connectionPersonas[p]).join(' and ');

const rootAd = (acct: string, gid: string, ws: string) => canonical({ acct, gid, ws });
const rootKey = (wik: Uint8Array) => hkdfLabel(wik, new Uint8Array(0), 'taskandeye-e2ee-v1/grant-root', 32);
async function sealGrantRoot(keyring: Keyring, gid: string, value: { gk: Uint8Array; root: string | null }): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ct = await aesGcmEncrypt(await rootKey(keyring.wik), nonce, canonical({ gk: b64url(value.gk), root: value.root }), rootAd(keyring.acct, gid, keyring.ws));
  const out = new Uint8Array(12 + ct.length); out.set(nonce); out.set(ct, 12);
  return b64url(out);
}
async function openGrantRoot(keyring: Keyring, gid: string, rootCt: string): Promise<{ gk: Bytes; root: string | null } | null> {
  try {
    const raw = fromB64url(rootCt);
    const value = parseCanonical(await aesGcmDecrypt(await rootKey(keyring.wik), raw.slice(0, 12), raw.slice(12), rootAd(keyring.acct, gid, keyring.ws))) as { gk: string; root: string | null };
    return { gk: fromB64url(value.gk, 32), root: value.root };
  } catch { return null; }
}

export async function agentGrants(session: HostedSession, keyring: Keyring): Promise<AgentGrant[]> {
  const grants: AgentGrant[] = [];
  for (const { entry, label } of live(session.directory)) {
    if (entry.kind !== 'agent' || !entry.grant || !entry.ds) continue;
    const opened = await openGrantRoot(keyring, entry.grant.gid, entry.grant.root_ct);
    if (opened) grants.push({ gid: entry.grant.gid, device: entry.id, ds: entry.ds, personas: entry.grant.personas, ...opened, label: label?.name ?? agentLabel(entry.grant.personas), created: entry.created });
  }
  return grants;
}

type TicketView = PairingView & { macKey?: Uint8Array };
export async function ticketPairing(transport: TicketTransport & Pick<PairingTransport, 'pairCancel'>, acct: string, ticket: { id: string; macKey: Uint8Array }): Promise<TicketView | null> {
  const view = await transport.pairTicket(ticket.id);
  if (!view) return null;
  let verified = false;
  try { verified = view.kind === 'agent' && await verifyAgentTicket(ticket.macKey, acct, fromB64url(view.dx, 32), fromB64url(view.ds, 32), view.mac); } catch {  }
  if (!verified) {
    await transport.pairCancel(view.pid).catch(() => {});
    throw new HostedFlowError('pairing_check_refused', 'Not connected: the agent’s keys didn’t match. Copy the command again.');
  }
  return { ...view, macKey: ticket.macKey };
}

type ConnectAgent = AgentOwner & {
  transport: PairingTransport; code: string;
  confirmCheck: (check: string) => Promise<boolean>;
  choose: () => Promise<{ root: string | null; personas: string[] }>;
};
export async function connectAgent(o: ConnectAgent): Promise<AgentGrant> {
  const view = await o.transport.pairFind(o.code.trim());
  if (view.kind !== 'agent') throw new HostedFlowError('pairing_failed', 'That code is for a new device. Use Pair a device for it.');
  const check = await pairingCheckNumber(view.pid, fromB64url(view.dx, 32), fromB64url(view.ds, 32));
  if (!(await o.confirmCheck(check))) {
    await o.transport.pairCancel(view.pid).catch(() => {});
    throw new HostedFlowError('pairing_check_refused', 'The check numbers did not match, so the agent was not connected.');
  }
  return grantAgent(o, view, await o.choose());
}

export type AgentOwner = { session: HostedSession; transport: GrantTransport; keyring: Keyring; ws: string };
export async function grantAgent(o: AgentOwner, view: TicketView, { root, personas, label: named, gid = crypto.randomUUID() }: { root: string | null; personas: string[]; label?: string; gid?: string }): Promise<AgentGrant> {
  if (!personas.length || !personas.every(p => Object.hasOwn(connectionPersonas, p)) || new Set(personas).size !== personas.length || personas.includes(TIME_PERSONA) && personas.length > 1) throw new HostedFlowError('pairing_failed', 'Choose Claude, Codex or both.');
  const dx = fromB64url(view.dx, 32), u = o.session.u, id = crypto.randomUUID(), gk = crypto.getRandomValues(new Uint8Array(32)) as Bytes, label = named ?? agentLabel(personas);
  const entry: DirectoryEntry = validateEntry({
    acct: u.acct, created: new Date().toISOString(), ds: view.ds, dx: view.dx, grant: { gid, personas, root_ct: await sealGrantRoot(o.keyring, gid, { gk, root }) },
    id, kind: 'agent', label_ct: await sealLabel(u.ark, u.acct, id, { name: label }),
  });
  const sealed = await sealGrant(dx, { acct: u.acct, gid, ws: o.ws }, gk, o.keyring.leaseKey);
  const done = await o.transport.createGrant(o.ws, { item: { cert: await certifyEntry(u.ask.privateKey, entry), entry }, pid: view.pid, sealed, ...view.macKey && { proof: await agentGrantMac(view.macKey, { acct: u.acct, device: id, gid, pid: view.pid, sealed, ws: o.ws }) } });
  if (done.gid !== gid || done.device !== id) throw new HostedFlowError('directory_untrusted', 'The service recorded a different grant.');
  return { gid, device: id, ds: view.ds, personas, root, gk, label, created: entry.created };
}

export type { ExchangeRequest };
type State = Reading & { published: { ver: number; text: string } | null; read: boolean; trim?: number; shown: Set<string>; told?: Told };
type Told = { since: number; at: number };
type Running = { since: number; until?: number; told?: number };
const TOLD_MS = 86_400_000;
type Reading = Fold & { grant: AgentGrant; base: ContentBaseKey; from: string | null; beyond?: true };

type AgentHostOptions = {
  ws: string;
  transport: GrantTransport & Pick<WorkspaceTransport, 'getBlob'>;
  session: () => HostedSession; reloadSession: () => Promise<HostedSession>; keyring: () => Keyring;
  workspace: () => Workspace; version: () => number;
  devices?: () => readonly OwnDevice[];
  knownDevices?: () => ReadonlySet<string> | undefined;
  goneDevices?: () => ReadonlySet<string> | undefined;
  rereadDevices?: (asked: readonly string[]) => Promise<boolean>;
  now?: () => number;
  stale?: () => boolean;
  behind?: () => boolean;
  olderChanged?: () => void;
};
const OLDER_DEVICE_MS = 86_400_000;
export const HOLD_MS = 10 * 60_000;
export const SETTLE_MS = 30_000;
const BY_STATE: ReadonlySet<string> = new Set(['invalid_request', 'wrong_scope', 'wrong_thread', 'scope_missing', 'not_found', 'not_assigned', 'not_authorised', 'open_children', 'time_off', 'timer_pressed']);
const ENDS_BRANCH: ReadonlySet<string> = new Set(['complete', 'abandon', 'close_branch', 'archive', 'delete_task']);
function namedIn({ call, request: r }: ExchangeRequest): string[] {
  const items = Array.isArray(r.items) ? r.items as Row[] : [];
  return [r.task, r.taskId, r.parent, r.after, r.template, r.replyTo, r.message, r.where, r.root, r.asked_in, r.action_id, r.cluster_id, call === 'move_messages' ? r.to : null, call === 'withdraw' ? r.id : null,
    ...[r.tasks, r.ids, r.answers, r.add_needs].flatMap(list => Array.isArray(list) ? list : []), ...items.flatMap(i => [i?.task, i?.fields?.parent, i?.fields?.after])].filter((v): v is string => typeof v === 'string');
}
type Latest = { by: string; value: Listed } | null | 'unread';
type Listed = { tasks: Row[]; messages: Row[]; replies: Row[]; to_review?: Row[] } & Row;
const idsListed = (p: Listed): Set<string> => new Set([...p.tasks, ...p.messages, ...p.replies].map(x => x.id as string).concat((p.to_review ?? []).map(x => x.action_id ?? x.cluster_id)));
function differs(seen: Listed, here: Listed, named: ReadonlySet<string>, shown: ReadonlySet<string>): boolean {
  const parents = new Map(seen.tasks.map(t => [t.id, t.parent])), text = (x: unknown) => canonicalString(plain(x ?? null));
  const within = (id: unknown) => { for (let at = id, n = 0; typeof at === 'string' && n < 10000; at = parents.get(at), n++) if (named.has(at)) return true; return false; };
  const lacks = (theirs: Row[], ours: Row[], about: (x: Row) => boolean) => { const own = new Map(ours.map(x => [x.id, x])); return theirs.some(x => about(x) && (own.has(x.id) ? text(x) !== text(own.get(x.id)) : !shown.has(x.id))); };
  return lacks(seen.tasks, here.tasks, t => within(t.id)) || lacks([...seen.messages, ...seen.replies], [...here.messages, ...here.replies], m => named.has(m.id) || named.has(m.taskId))
    || ['authority', 'denyChecks'].some(k => text(seen[k]) !== text(here[k])) || ((seen.places ?? []) as Row[]).some(p => !(here.places as Row[] | undefined)?.some(own => own.id === p.id && own.name === p.name));
}
export function deviceReader(read: (asked: readonly string[]) => Promise<void>, now: () => number = Date.now): (asked: readonly string[]) => Promise<boolean> {
  let readAt = -Infinity, failedAt = -Infinity, running: Promise<boolean> | undefined, seen = new Set<string>(), early: number[] = [];
  const reader = (asked: readonly string[]): Promise<boolean> => {
    if (running) return running.then(() => reader(asked));
    const t = now(), worked = readAt > failedAt, novel = asked.some(id => !seen.has(id));
    early = early.filter(at => t - at < 60_000);
    if (t - Math.max(readAt, failedAt) < 60_000) {
      if (!worked || !novel || early.length >= 3) return Promise.resolve(worked);
      early.push(t);
    }
    return running = read(asked).then(() => { readAt = now(); seen = new Set(asked); return true; }, () => { failedAt = now(); return false; }).finally(() => { running = undefined; });
  };
  return reader;
}
type LeaseRecord = { task: string; agent: string; until: number; gid: string; eta?: number };
export type ConnectRequest = { by: string; agent: string; id: string; ticket: string; task: string; persona: string; kinds: string[]; label: string | null; until: number };
type ConnectedBy = { by: string; by_name: string; agent: string; kinds: string[]; task: string; at: number };
const isRequest = (v: unknown): v is ExchangeRequest => { const r = v as ExchangeRequest; return !!r && typeof r === 'object' && ['at,call,persona,request,request_id', 'at,call,needs,persona,request,request_id'].includes(Object.keys(r).sort().join()) && (r.needs === undefined || Array.isArray(r.needs) && r.needs.every(n => typeof n === 'string')) && typeof r.call === 'string' && !!r.request && typeof r.request === 'object' && !Array.isArray(r.request) && typeof r.persona === 'string' && typeof r.at === 'string'; };
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const IMAGE_RETRY = 10 * 60_000;

function failureReason(error: unknown): string {
  if (error instanceof HostedApiError) {
    if (error.code === 'E_LIMIT') {
      const counter = String(error.details.counter);
      if (error.status === 429) return 'this month’s sync is used up';
      return counter.startsWith('agent_') ? 'its record is full. Disconnect it and connect it again' : counter.startsWith('agents_') ? 'agent storage is full. Disconnect an unused agent' : 'storage is full';
    }
    if (error.status === 429 || error.status >= 500) return 'the service is busy';
    if (error.status === 401) return 'sign in again';
    return `the service refused it (${error.reason})`;
  }
  if (error instanceof ExchangeError) return `its request was refused (${error.code})`;
  const name = (error as Error | undefined)?.name ?? '';
  if (['TimeoutError', 'AbortError'].includes(name) || /network|fetch/i.test((error as Error | undefined)?.message ?? '')) return 'no answer from the service';
  return String((error as Error | undefined)?.message ?? error).slice(0, 100);
}

export const ACCEPTS = ['answers', 'no_reply', 'status', 'answered', 'needs_you'] as const;
const KNOWS = [...ACCEPTS, 'asked_in', 'own_task', 'thread', 'take_timer'] as const;
const SCHEDULES = ['priority', 'due', 'hardDeadline', 'holdUntil', 'softTarget', 'nextReviewAt'];
const restsOnRules = (r: ExchangeRequest | null): boolean => !!r && (r.call === 'take_timer' || r.request.asked_in !== undefined || r.request.thread !== undefined || r.call === 'update_task' && SCHEDULES.some(f => r.request[f] !== undefined));
const rulesOf = (r: ExchangeRequest | null): string[] => !r ? [] : [...new Set([...r.needs ?? [], ...r.request.asked_in === undefined ? [] : ['asked_in'], ...r.request.thread === undefined ? [] : ['thread'], ...r.call === 'update_task' && SCHEDULES.some(f => r.request[f] !== undefined) ? ['own_task'] : []])];
const olderRefusal = (r: ExchangeRequest | null, value: Record<string, unknown>): boolean => typeof value.error === 'string' && rulesOf(r).some(n => !Array.isArray(value.knows) || !value.knows.includes(n));
const REAPPLY_MS = 7 * 86_400_000;
async function derivedId(hash: 'SHA-1' | 'SHA-256', label: string, id: string, version: number): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest(hash, new TextEncoder().encode(label + id))).subarray(0, 16);
  b[6] = b[6] & 0x0f | version << 4; b[8] = b[8] & 0x3f | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export const resentId = (id: string) => derivedId('SHA-1', 'taskandeye-resend:', id, 5);
export const reappliedId = (id: string) => derivedId('SHA-256', 'taskandeye-reapply:', id, 8);
const PROJECTION_RECENT_MS = 30 * 86_400_000;
const PROJECTION_BOUND_CHARS = 2 * 1024 * 1024;
declare global { var TASKANDEYE_PROJECTION_BOUND: boolean | undefined; }
const projectionBounded = (): boolean => globalThis.TASKANDEYE_PROJECTION_BOUND ?? true === true;
type Shown = { id: string; parent: string | null; title?: string; context?: string; state?: string; completedAt?: string; archivedAt?: number; closedAt?: number; dependencies?: string[] };
type Said = { taskId: string; text?: string; createdAt?: number; currentCreatedAt?: number };
type Bounded = { tasks: Shown[]; messages: Said[]; replies: Said[]; threadsDone?: { taskId: string }[] };
function projectionChars(whole: Record<string, unknown>): number {
  const snapshot = whole as unknown as Bounded;
  let n = 0;
  for (const t of snapshot.tasks) n += 400 + (t.title?.length ?? 0) + (t.context?.length ?? 0);
  for (const m of snapshot.messages) n += 300 + (m.text?.length ?? 0);
  for (const m of snapshot.replies) n += 300 + (m.text?.length ?? 0);
  return n;
}
function boundProjection<S extends Record<string, unknown>>(whole: S, now: number, over = PROJECTION_BOUND_CHARS): S {
  if (projectionChars(whole) <= over) return whole;
  const snapshot = whole as unknown as Bounded;
  const since = now - PROJECTION_RECENT_MS;
  const closedAt = (t: Shown): number | null => { const at = Math.max(t.closedAt ?? -Infinity, t.archivedAt ?? -Infinity, t.completedAt === undefined ? -Infinity : Date.parse(t.completedAt)); return Number.isFinite(at) ? at : null; };
  const open = (t: Shown) => t.archivedAt === undefined && (t.state === 'open' || t.state === 'blocked');
  const talking = new Set([...snapshot.messages, ...snapshot.replies].filter(m => Math.max(m.createdAt ?? -Infinity, m.currentCreatedAt ?? -Infinity) >= since).map(m => m.taskId));
  const kept = new Set(snapshot.tasks.filter(t => open(t) || talking.has(t.id) || (closedAt(t) ?? Infinity) >= since).map(t => t.id));
  const byId = new Map(snapshot.tasks.map(t => [t.id, t]));
  const listed = new Set(kept);
  for (const id of kept) for (let at = byId.get(id)?.parent; at && !listed.has(at); at = byId.get(at)?.parent) listed.add(at);
  if (listed.size === snapshot.tasks.length) return whole;
  const tasks = snapshot.tasks.filter(t => listed.has(t.id)).map(t => t.dependencies?.some(d => !listed.has(d)) ? { ...t, dependencies: t.dependencies.filter(d => listed.has(d)) } : t);
  return { ...whole, tasks, messages: snapshot.messages.filter(m => kept.has(m.taskId)), replies: snapshot.replies.filter(m => kept.has(m.taskId)), ...(snapshot.threadsDone ? { threadsDone: snapshot.threadsDone.filter(m => kept.has(m.taskId)) } : {}) };
}
async function projectionContent(gk: Uint8Array, text: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', await hkdfLabel(gk, new Uint8Array(0), 'taskandeye-e2ee-v1/projection-content', 32) as Uint8Array<ArrayBuffer>, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, await utf8InPieces(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
}

const WORDS_ONLY: ReadonlySet<string> = new Set(['comment', 'reply', 'status', 'usage', 'no_reply', 'answered']);
export class AgentHost {
  private states = new Map<string, State>();
  private imageKeys = new Map<string, { eid: string; key: string; sha256: string }>();
  private imageMisses = new Map<string, number>();
  private lkCache = new Map<string, string>();
  leases: LeaseRecord[] = [];
  lapsed: Lapsed | undefined;
  private contact: Map<string, { at: number; listening: boolean }> | null = null;
  private contactRead = 0;
  private readonly now: () => number;
  private next = new Map<string, number>();
  private rest = new Set<string>();
  private older = new Map<string, number>();
  constructor(private readonly o: AgentHostOptions) { this.now = o.now ?? Date.now; }
  olderDevices(): ReadonlySet<string> {
    const t = this.now();
    return new Set([...this.older].filter(([, at]) => t - at <= OLDER_DEVICE_MS).map(([dev]) => dev));
  }
  private failures = new Map<string, { reason: string; at: number }>();
  failureOf(gid: string): string | undefined { return this.failures.get(gid)?.reason; }
  get failing(): boolean { return this.failures.size > 0; }
  failureKey(): string { return JSON.stringify([...this.failures].map(([gid, f]) => [gid, f.reason]).sort()); }

  get grants(): AgentGrant[] { return [...this.states.values()].map(s => s.grant); }
  granted = false;
  setGrants(grants: AgentGrant[]): void {
    this.granted = true;
    const next = new Map<string, State>();
    for (const grant of grants) next.set(grant.gid, this.states.get(grant.gid) ?? { ...this.reading(grant), published: null, read: false, shown: new Set() });
    this.states = next;
    this.timerWas ??= this.timerKey();
    for (const gid of this.failures.keys()) if (!next.has(gid)) this.failures.delete(gid);
    void this.heardModels([]);
  }
  private reading(grant: AgentGrant): Reading { return { ...emptyFold(), grant, base: ContentBaseKey.grant(grant.gid, grant.gk), from: null }; }
  journal(gid: string): Journal | undefined { return this.states.get(gid)?.journal; }
  active(gid: string): number | null | undefined { const s = this.states.get(gid); return s?.read ? s.active : undefined; }
  private fold(s: Fold, delta: JournalDelta): void {
    applyDelta(s.journal, delta);
    const later = (t: unknown) => { if (typeof t === 'number' && Number.isFinite(t) && (s.active === null || t > s.active)) s.active = t; };
    for (const r of Object.values(delta.requests ?? {})) later(r?.at);
    for (const r of Object.values(delta.replies ?? {})) if (r?.receipt?.author !== this.o.session().u.acct) later(r?.receipt?.createdAt);
  }
  private named = 0;
  private held = new Map<string, number>();
  private holds = new Set<string>();
  get holding(): boolean { return this.holds.size > 0; }
  private waiting = new Map<string, { gid: string; request: string; since: number; listed: boolean }>();
  get catchingUp(): boolean { return [...this.waiting.values()].some(x => this.now() - x.since < 60_000); }
  renamed(): boolean {
    const read = [...this.states.values()].filter(s => s.read).length, more = read > this.named;
    this.named = read;
    return more && Object.keys(AGENT_PERSONAS).some(p => scopesDiffer(this.grants, p));
  }
  replies(): Row[] { return [...this.states.values()].flatMap(s => Object.values(s.journal.replies).map(r => ({ ...r.receipt, gid: s.grant.gid }))).sort((a, b) => a.createdAt - b.createdAt); }
  threads(): ReturnType<typeof journalThreadMarks> { return [...this.states.values()].flatMap(s => journalThreadMarks(s.journal)); }

  private context(journal: Journal, order: () => number, sent?: number) {
    const devices = this.o.knownDevices?.(), reviewable = [...this.states.values()].map(s => ({ gid: s.grant.gid, label: s.grant.label, journal: s.journal }));
    const ticket = () => encodeAgentTicket(newAgentTicket(this.o.session().u.acct));
    return { journal, workspace: agentWorkspace(this.o.workspace()), version: this.o.version(), now: this.now, order, reviewable, ticket, ownDevices: this.o.devices?.() ?? [], ...(devices ? { devices } : {}), ...(sent !== undefined && Number.isFinite(sent) ? { sent } : {}) };
  }
  private grantContext(s: State) { return { account: this.o.session().u.acct, workspace: this.o.ws, id: s.grant.gid, root: s.grant.root, personas: s.grant.personas, others: this.grants.filter(g => g !== s.grant), cap: this.connectedBy(s.grant.gid)?.kinds ?? null }; }

  connectedBy(gid: string): ConnectedBy | undefined {
    const own = this.states.get(gid)?.journal.limits.connection;
    if (own) return { by: own.by, by_name: own.by_name, agent: own.agent, kinds: own.kinds, task: own.task, at: own.at };
    for (const s of this.states.values()) for (const row of Object.values(s.journal.connects)) {
      if (row.gid === gid) return { by: s.grant.gid, by_name: s.grant.label, agent: row.agent, kinds: row.kinds, task: row.task, at: row.sealed_at };
    }
    return undefined;
  }
  connectRequests(): ConnectRequest[] {
    const now = this.now();
    return [...this.states.values()].flatMap(s => Object.values(s.journal.connects).filter(r => r.gid === null && r.expires_at > now)
      .map(r => ({ by: s.grant.gid, agent: r.agent, id: r.id, ticket: r.ticket, task: r.task, persona: r.persona, kinds: r.kinds, label: r.label, until: r.expires_at })));
  }
  connectRefusal(by: string, id: string): string | null {
    const s = this.states.get(by);
    return s ? connectRefusal(this.context(s.journal, () => 0), this.grantContext(s), id) : 'The connection that asked for it is disconnected.';
  }
  async connectSealing(by: string, id: string, gid: string): Promise<void> {
    const s = this.states.get(by);
    if (!s) throw new ExchangeError('invalid_request');
    await this.ownerOn(s, { action: 'connect-sealing', connect_id: id, gid });
  }
  async connectLimits(gid: string, limits: Omit<ConnectedBy, 'at'>): Promise<void> {
    const s = this.states.get(gid);
    if (s) await this.ownerOn(s, { action: 'connect-limits', ...limits });
  }

  async pull(gid: string): Promise<void> {
    const s = this.states.get(gid);
    if (!s) return;
    s.trim = (await this.readOn(s)).trim;
    s.read = true;
  }

  private place(s: Reading): Place { return { acct: this.o.session().u.acct, ws: this.o.ws, gid: s.grant.gid, gk: s.grant.gk, base: s.base }; }
  private async readOn(s: Reading, { until = Infinity, quiet = false } = {}): Promise<ExchangePage> {
    const gid = s.grant.gid;
    const acct = this.o.session().u.acct, agentKey = await importPublic('Ed25519', fromB64url(s.grant.ds, 32));
    let fresh: Promise<HostedSession> | undefined, unread: unknown;
    const signers = { session: this.o.session, reloadSession: () => fresh ??= this.o.reloadSession().catch(error => { if (transientFailure(error)) unread = error; throw error; }) };
    for (let gone = 0; ;) {
      const page = await this.o.transport.getExchange(this.o.ws, gid, s.after);
      if (page.checkpoint) {
        const at = page.checkpoint;
        try {
          const { fold } = await openCheckpoint(this.o.transport, this.place(s), at, (envelope, read) => withSigners(signers, async session => read(await importPublic('Ed25519', signerKey(session.directory, envelope.h.dev)))));
          Object.assign(s, fold, { from: at.id });
        } catch (error) {
          if (!checkpointGone(error) || ++gone > 2) throw error;
        }
        if (s.after >= until) return page;
        continue;
      }
      for (const { envelope, seq, answered_by } of page.envelopes) {
        if (seq > until) { s.after = until; return page; }
        const eid = envelope.h.eid;
        try {
          if (envelope.h.dev === s.grant.device) {
            const opened = await openEnvelope(envelope, { baseKey: s.base, verifyKey: agentKey, idKey: s.grant.gk, expect: { acct, ws: this.o.ws, kind: 'xchg' } });
            const value = opened.value as Record<string, unknown>, p = { seq, eid, request: isRequest(value) ? value : null, request_id: String(value.request_id) };
            if (!s.answered.has(eid)) s.pending.set(eid, p);
            if (rulesOf(p.request).length) {
              const original = s.resendOf.get(p.request_id);
              if (original !== undefined) s.resend.set(original, p); else s.resendOf.set(await resentId(p.request_id), p.request_id);
            }
          } else {
            const opened = await withSigners(signers, async session => openEnvelope(envelope, { baseKey: s.base, verifyKey: await importPublic('Ed25519', signerKey(session.directory, envelope.h.dev)), idKey: s.grant.gk, expect: { acct, ws: this.o.ws, kind: 'xchg' } }))
              .catch(error => { if (error instanceof HostedFlowError && error.code === 'directory_untrusted') return null; throw error; });
            const delta = (opened?.value as { journal?: JournalDelta } | undefined)?.journal ?? {};
            if (Object.keys(delta).some(table => !Object.hasOwn(s.journal, table))) s.beyond = true;
            this.fold(s, delta);
            const p = s.pending.get(eid), request = p?.request ?? null, value = opened?.value as Record<string, unknown> | undefined;
            if (opened && !quiet && restsOnRules(request)) this.answeredBy(envelope.h.dev, opened.value as Record<string, unknown>, answered_by ? Date.parse(answered_by.at) : this.now());
            if (typeof value?.reapplies === 'string') { s.settled.add(value.reapplies); s.stale.delete(value.reapplies); }
            else if (p) {
              const original = s.resendOf.get(p.request_id) ?? p.request_id;
              if (value && olderRefusal(request, value)) { if (original === p.request_id) s.stale.set(original, p); }
              else { s.settled.add(original); s.stale.delete(original); }
            }
            s.answered.add(eid); s.pending.delete(eid);
          }
        } catch (error) {
          if (unread !== undefined && error === unread) throw error;
          if (envelope.h.dev !== s.grant.device) s.beyond = true;
        }
        s.after = Math.max(s.after, seq);
      }
      if (!page.envelopes.length || s.after >= page.head || s.after >= until) return page;
    }
  }

  async trim(gid: string): Promise<boolean> {
    const s = this.states.get(gid), covers = s?.trim;
    if (!s || covers === undefined) return false;
    s.trim = undefined;
    const whole = this.reading(s.grant), session = this.o.session();
    await this.readOn(whole, { until: covers, quiet: true });
    if (whole.after !== covers || whole.beyond) return false;
    const made = await putCheckpoint(this.o.transport, this.place(s), { id: session.device.id, key: session.device.keys.ds.privateKey }, whole);
    const { fold } = await openCheckpoint(this.o.transport, this.place(s), made, async (_, read) => read(session.device.keys.ds.publicKey));
    if (!sameFold(fold, whole)) return false;
    const rest: Reading = { ...this.reading(s.grant), ...fold };
    await this.readOn(rest, { quiet: true });
    const held = (f: Fold) => canonicalString({ journal: plain(f.journal), pending: [...f.pending.keys()].sort() });
    if (held(rest) !== held(s)) return false;
    await this.o.transport.trimExchange(this.o.ws, gid, { from: whole.from, id: made.id, parts: made.parts });
    return true;
  }
  private trims = new Map<string, number>();
  private trimLater(s: State): void {
    const gid = s.grant.gid;
    if (s.trim === undefined || this.now() - (this.trims.get(gid) ?? -Infinity) < 86_400_000) return;
    this.trims.set(gid, this.now());
    void this.trim(gid).catch(() => {  });
  }

  private answeredBy(dev: string, value: Record<string, unknown>, at: number): void {
    const was = this.older.get(dev), older = typeof value.error === 'string' && !Array.isArray(value.knows);
    if (was !== undefined && at < was) return;
    if (older) this.older.set(dev, at); else this.older.delete(dev);
    if (was !== this.older.get(dev)) this.o.olderChanged?.();
  }

  private async post(s: State, payload: Record<string, unknown>): Promise<ExchangePost['results'][number]['status'] | undefined> {
    const session = this.o.session();
    const envelope = await sealPayload('xchg', plain(payload), { acct: session.u.acct, ws: this.o.ws, dev: session.device.id }, { baseKey: s.base, signKey: session.device.keys.ds.privateKey, idKey: s.grant.gk });
    const { results } = await this.o.transport.postExchange(this.o.ws, s.grant.gid, { envelopes: [envelope] }, keepsTime(s.grant));
    return results[0]?.status;
  }

  private async latest(s: State): Promise<Latest> {
    try {
      const envelope = await this.o.transport.getProjection(this.o.ws, s.grant.gid);
      if (!envelope) return null;
      const read = await withSigners(this.o, async session => openEnvelope(envelope, { baseKey: s.base, verifyKey: await importPublic('Ed25519', signerKey(session.directory, envelope.h.dev)), expect: { acct: session.u.acct, ws: this.o.ws, kind: 'proj' } }));
      return { by: envelope.h.dev, value: read.value as Listed };
    } catch { return 'unread'; }
  }
  private waits(s: State, p: Pending, seen: Latest): boolean {
    const w = this.o.workspace(), named = new Set(namedIn(p.request!)), needed = s.grant.root === null ? named : new Set([...named, s.grant.root]);
    const here = new Set([...w.tasks.map(t => t.id), ...(w.messages ?? []).map(m => m.id), ...Object.keys(s.journal.replies), ...[...this.states.values()].flatMap(x => [...Object.keys(x.journal.actions), ...Object.keys(x.journal.clusters)])]);
    const missing = [...needed].filter(id => !here.has(id) && !s.shown.has(id));
    const wait = this.waiting.get(p.eid) ?? { gid: s.grant.gid, request: p.request_id, since: this.now(), listed: false }, other = seen && seen !== 'unread' && seen.by !== this.o.session().device.id ? seen.value : null;
    if (other) { const ids = idsListed(other); wait.listed = missing.some(id => ids.has(id)); }
    let changed = false;
    if (other && !missing.length) try { changed = differs(other, this.view(s), needed, s.shown); } catch {  }
    const lacking = missing.length > 0 || changed, behind = this.o.behind?.() ?? false;
    if (!lacking && !behind) return false;
    const coming = missing.some(id => { const row = s.journal.tasks[id]; return !!row && row.decision !== 'remove' && row.materialised_at === null; });
    const limit = behind && lacking ? Infinity : behind || coming || wait.listed || (seen === 'unread' ? missing.length > 0 : changed && Number(other?.version) > this.o.version()) ? HOLD_MS : SETTLE_MS;
    if (this.now() - wait.since >= limit) return false;
    this.waiting.set(p.eid, wait);
    return true;
  }
  private view(s: State): Listed {
    const x = this.context(s.journal, () => 0), c = this.grantContext(s);
    if (keepsTime(s.grant)) return timeProjection(x, c) as Listed;
    return Object.assign(agentSnapshot(x, c), { places: this.o.workspace().places ?? [] }) as unknown as Listed;
  }
  private about(p: Pending, latest: Latest | undefined): Set<string> {
    const seen = latest && latest !== 'unread' ? latest.value : null, r = p.request, ids = new Set(r ? namedIn(r) : []), w = this.o.workspace();
    if (typeof r?.request.id === 'string') ids.add(r.request.id);
    for (const m of [...w.messages ?? [], ...seen?.messages ?? [], ...seen?.replies ?? []]) if (ids.has(m.id)) ids.add(m.taskId);
    if (r && ENDS_BRANCH.has(r.call)) for (const id of branchIds(w, [...ids])) ids.add(id);
    return ids;
  }

  async apply(gid: string): Promise<number> {
    const s = this.states.get(gid);
    this.holds.delete(gid);
    if (!s) return 0;
    const stale = this.o.stale?.() ?? false;
    let applied = 0;
    const known = this.o.knownDevices?.(), gone = this.o.goneDevices?.();
    const unknown = (p: Pending) => known && p.request ? [...JSON.stringify(p.request.request).matchAll(/on:device:([0-9a-f-]{36})/g)].map(m => m[1]).filter(id => !known.has(id) && !gone?.has(id)) : [];
    const again = [...s.stale.values()].filter(p => !s.settled.has(p.request_id) && (!s.resend.has(p.request_id) || s.answered.has(s.resend.get(p.request_id)!.eid)) && this.now() - Date.parse(p.request?.at ?? '') <= REAPPLY_MS);
    const queue = [...[...s.pending.values()].filter(p => !s.answered.has(p.eid) && !s.settled.has(s.resendOf.get(p.request_id) ?? p.request_id)), ...again];
    const asked = [...new Set(queue.flatMap(unknown))];
    const fresh = asked.length && this.o.rereadDevices ? await this.o.rereadDevices(asked).catch(() => false) : true;
    const behind: Set<string>[] = [];
    let seen: Latest | undefined, letGo = (): void => {};
    for (const p of queue.sort((a, b) => a.seq - b.seq)) {
      const reapply = s.stale.get(p.request_id) === p;
      if (reapply ? s.settled.has(p.request_id) : s.answered.has(p.eid)) continue;
      if (p.request?.needs?.some(n => !(KNOWS as readonly string[]).includes(n))) continue;
      if (!fresh && unknown(p).length) {
        const since = this.held.get(p.eid) ?? this.now();
        this.held.set(p.eid, since);
        if (this.now() - since < HOLD_MS) { this.holds.add(gid); break; }
      }
      if (stale && rulesOf(p.request).length) {
        const since = this.held.get(p.eid) ?? this.now();
        this.held.set(p.eid, since);
        if (this.now() - since < HOLD_MS) { this.holds.add(gid); continue; }
      }
      if (behind.length) { const about = this.about(p, seen); if (behind.some(ids => [...about].some(id => ids.has(id)))) { behind.push(about); this.holds.add(gid); continue; } }
      await whenQuiet();
      letGo(); letGo = await primeSnapshot(this.context(s.journal, () => 0), this.grantContext(s));
      let journal!: Journal, outcome!: { result: Row } | { error: string; detail?: Record<string, unknown> };
      const attempt = () => {
        journal = structuredClone(s.journal);
        let n = 0, understood = false;
        try {
          const r = p.request;
          if (r && !s.grant.personas.includes(r.persona)) throw new ExchangeError('invalid_request', { persona: r.persona, connected: s.grant.personas, reason: `This connection is ${s.grant.personas.map(x => connectionPersonas[x]).join(' and ')}'s, but the call was sent as ${connectionPersonas[r.persona] ?? r.persona}: add "agent":"${s.grant.personas[0]}" to the call.` });
          if (!r || (r.request.agent !== undefined && r.request.agent !== r.persona) || (r.request.request_id !== undefined && r.request.request_id !== r.request_id) || 'action' in r.request) throw new ExchangeError('invalid_request');
          understood = true;
          const request = { ...r.request, action: r.call, agent: r.persona, ...(r.call === 'reply' ? {} : { request_id: r.request_id }) };
          outcome = { result: applyAgentCall(this.context(journal, () => p.seq * 1000 + n++, Date.parse(r.at)), this.grantContext(s), request) };
        } catch (error) {
          outcome = error instanceof ExchangeError ? { error: error.code, ...(error.detail ? { detail: error.detail } : {}) } : { error: (error as Error)?.message === 'use_native_connection' ? 'use_native_connection' : 'invalid_request' };
        }
        return understood && ('error' in outcome ? BY_STATE.has(outcome.error) && typeof outcome.detail?.limit !== 'string' : Array.isArray(outcome.result.skipped) && outcome.result.skipped.length > 0);
      };
      if (attempt()) {
        if (seen === undefined) seen = await this.latest(s);
        if (this.waits(s, p, seen)) { behind.push(this.about(p, seen)); this.holds.add(gid); continue; }
        attempt();
      }
      if ('error' in outcome) {
        const clean = structuredClone(s.journal);
        recordRefusal(this.context(clean, () => p.seq * 1000), p.request?.call ?? 'unknown', p.request?.request ?? null, p.request_id, new ExchangeError(outcome.error, outcome.detail));
        Object.assign(journal, clean);
      }
      const resend = s.resend.get(p.request_id);
      if (reapply) { if ('result' in outcome) delete journal.refusals[p.request_id]; if (resend) delete journal.refusals[resend.request_id]; }
      let delta = journalDelta(s.journal, journal), status;
      const answer = reapply ? { request_id: await reappliedId(p.request_id), reapplies: p.request_id } : { request_id: p.request_id };
      const payload = 'result' in outcome ? { ...answer, result: outcome.result, journal: delta } : { ...answer, error: outcome.error, ...outcome.detail, journal: delta, ...(restsOnRules(p.request) ? { knows: [...KNOWS] } : {}) };
      try { status = await this.post(s, payload); } catch (error) {
        if (!(error instanceof HostedApiError && error.status === 413)) throw error;
        delta = {};
        status = await this.post(s, { ...answer, error: 'invalid_request', limit: 'response_bytes', journal: delta });
      }
      const original = s.resendOf.get(p.request_id) ?? p.request_id;
      if (status === 'accepted' || reapply && status === 'eid_conflict') { s.settled.add(original); s.stale.delete(original); }
      if (status === 'accepted') { this.held.delete(p.eid); this.fold(s, delta); s.answered.add(p.eid); s.pending.delete(p.eid); applied++; if (!WORDS_ONLY.has(p.request?.call ?? '')) this.next.set(gid, 2); }
      else {
        await this.pull(gid);
        if (status === 'eid_conflict') { this.held.delete(p.eid); s.answered.add(p.eid); s.pending.delete(p.eid); }
      }
    }
    for (const [eid, x] of this.waiting) if (x.gid === gid && !s.pending.has(eid) && !s.stale.has(x.request)) this.waiting.delete(eid);
    letGo();
    return applied;
  }

  private async ownerOn(s: State, input: Row): Promise<Row> {
    for (let attempt = 0; ; attempt++) {
      const journal = structuredClone(s.journal);
      const result = ownerCall(this.context(journal, () => (s.after + 1) * 1000), this.grantContext(s), input);
      const delta = journalDelta(s.journal, journal);
      if (!Object.keys(delta).length) return result;
      if (attempt && await this.post(s, { request_id: crypto.randomUUID(), owner: input.action, journal: delta }) === 'accepted') { this.fold(s, delta); if (input.action !== 'exchange') this.address(s.grant.gid); return result; }
      if (attempt > 1) throw new HostedFlowError('doc_rejected', 'Another device changed this agent record at the same moment. Try again.');
      await this.pull(s.grant.gid);
    }
  }
  private owed: Row[] = [];
  private async settle(): Promise<Row> {
    let last: Row = {};
    while (this.owed.length) { last = await this.acknowledge(this.owed[0]); this.owed.shift(); }
    return last;
  }
  private async acknowledge(input: Row): Promise<Row> {
    const states = [...this.states.values()];
    switch (input.action) {
      case 'updates-applied': case 'updates-dropped': {
        const ids: unknown[] = Array.isArray(input.update_ids) ? input.update_ids : [];
        for (const s of states) { const mine = ids.filter(id => typeof id === 'string' && Object.hasOwn(s.journal.updates, id)); if (mine.length) await this.ownerOn(s, { ...input, update_ids: mine }); }
        return input.action === 'updates-applied' ? { applied: ids.length } : { dropped: ids.length };
      }
      case 'actions-applied': {
        const items: Row[] = Array.isArray(input.items) ? input.items : [];
        for (const s of states) { const mine = items.filter(i => typeof i?.id === 'string' && Object.hasOwn(s.journal.actions, i.id)); if (mine.length) await this.ownerOn(s, { ...input, items: mine }); }
        return { applied: items.length };
      }
      default: {
        const ids: unknown[] = Array.isArray(input.ids) ? input.ids : [];
        for (const s of states) { const mine = ids.filter(id => typeof id === 'string' && Object.hasOwn(s.journal.actions, id)); if (mine.length) await this.ownerOn(s, { ...input, ids: mine }); }
        return input.action === 'actions-dropped' ? { dropped: ids.length } : input.action === 'actions-redone' ? { redone: ids.length } : { undone: ids.length };
      }
    }
  }
  async owner(input: Row): Promise<Row> {
    try { return await this.ownerNow(input); } catch (error) {
      if (!(error instanceof ExchangeError && ['wrong_thread', 'unknown_ask', 'invalid_request'].includes(error.code))) throw error;
      for (const gid of [...this.states.keys()]) await this.pull(gid).catch(() => {});
      return this.ownerNow(input);
    }
  }
  private async ownerNow(input: Row): Promise<Row> {
    const states = [...this.states.values()], holder = (table: keyof Journal, key: unknown) => states.find(s => typeof key === 'string' && Object.hasOwn(s.journal[table], key));
    switch (input?.action) {
      case 'exchange': {
        await this.settle();
        const views = [];
        for (const s of states) views.push(await this.ownerOn(s, input));
        const by = <T extends Row>(list: T[], key: string) => list.sort((a, b) => a[key] - b[key]);
        return {
          asks: by(views.flatMap(v => v.asks), 'created_at'), time: views.flatMap((v, i) => keepsTime(states[i].grant) ? (v.time as Row[]).map(x => ({ ...x, gid: states[i].grant.gid })) : v.time), takes: states.filter(s => keepsTime(s.grant)).flatMap(s => timerTakes(s.journal, s.grant.gid)), completions: views.flatMap(v => v.completions),
          created: by(views.flatMap(v => v.created), 'created_at'), updates: by(views.flatMap(v => v.updates), 'at'), actions: by(views.flatMap(v => v.actions), 'at'),
          added: by(views.flatMap(v => v.added), 'created_at'), changed: by(views.flatMap(v => v.changed), 'at'), clusters: by(views.flatMap(v => v.clusters), 'at'), fills: by(views.flatMap(v => v.fills ?? []), 'at'), verdicts: by(views.flatMap(v => v.verdicts ?? []), 'at'),
          leases: this.leases, ...this.lapsed ? { lapsed: this.lapsed } : {}, queued: states.flatMap(s => [...s.pending.values()].flatMap(p => !s.answered.has(p.eid) && p.request && ['comment', 'ask', 'reply'].includes(p.request.call) && typeof p.request.request.task === 'string' ? [{ task: p.request.request.task, agent: p.request.persona }] : [])), policy: views.find(v => v.policy)?.policy ?? null,
          spent: views.flatMap((v, i) => Object.entries(v.spent as Record<string, { tokens: number }>).map(([task, x]) => ({ task, gid: states[i].grant.gid, tokens: x.tokens }))),
          statuses: views.flatMap((v, i) => ((v.statuses ?? []) as Row[]).map(x => ({ ...x, gid: states[i].grant.gid }))),
        };
      }
      case 'strategy-policy': { let last: Row = {}; for (const s of states) last = await this.ownerOn(s, input); return last; }
      case 'updates-applied': case 'updates-dropped': case 'actions-applied': case 'actions-dropped': this.owed.push(input); return this.settle();
      case 'actions-undone': case 'actions-redone': return this.acknowledge(input);
      case 'cluster-reopen': { const s = holder('clusters', input.cluster_id); if (!s) throw new ExchangeError('invalid_request'); return this.ownerOn(s, input); }
      case 'verdict-done': case 'verdict-reverse': { const s = holder('verdicts', input.verdict_id); if (!s) throw new ExchangeError('invalid_request'); return this.ownerOn(s, input); }
      case 'review': {
        const refs: unknown[] = Array.isArray(input.refs) ? input.refs : [];
        const held = (s: State, ref: unknown) => typeof ref === 'string' && /^(actions|tasks|updates):/.test(ref) && Object.hasOwn(s.journal[ref.slice(0, ref.indexOf(':')) as keyof Journal], ref.slice(ref.indexOf(':') + 1));
        for (const s of states) { const mine = refs.filter(ref => held(s, ref)); if (mine.length) await this.ownerOn(s, { ...input, refs: mine }); }
        return { reviewed: refs.length };
      }
      case 'cluster-resolve': { const s = holder('clusters', input.cluster_id); if (!s) throw new ExchangeError('invalid_request'); return this.ownerOn(s, input); }
      case 'fill-resolve': { const s = holder('fills', input.fill_id); if (!s) throw new ExchangeError('invalid_request'); return this.ownerOn(s, input); }
      case 'completion-resolve': { const s = holder('completions', input.completion_id); if (!s) throw new ExchangeError('invalid_request'); return this.ownerOn(s, input); }
      case 'created-resolve': { const s = holder('tasks', input.task_id); if (!s) throw new ExchangeError('invalid_request'); return this.ownerOn(s, input); }
      case 'reply': {
        const home = postHome(this.o.workspace(), this.replies() as { id: string; taskId: string; replyTo: string | null }[]);
        const found = states.filter(s => typeof input.replyTo === 'string' && Object.hasOwn(s.journal.replies, input.replyTo) && home(s.journal.replies[input.replyTo].receipt) === input.taskId);
        if (found.length !== 1) throw new ExchangeError('wrong_thread');
        return this.ownerOn(found[0], input);
      }
      case 'thread-done': {
        const home = postHome(this.o.workspace(), this.replies() as { id: string; taskId: string; replyTo: string | null }[]);
        const found = states.filter(s => typeof input.root === 'string' && Object.hasOwn(s.journal.replies, input.root) && home(s.journal.replies[input.root].receipt) === input.task);
        if (found.length !== 1) throw new ExchangeError('wrong_thread');
        return this.ownerOn(found[0], input);
      }
      case 'ask-seen': case 'ask-defer': case 'ask-answer': { const s = holder('asks', input.ask_id); if (!s) throw new ExchangeError('unknown_ask'); return this.ownerOn(s, input); }
    }
    throw new ExchangeError('invalid_request');
  }

  private async images(messages: { images?: { sha256: string }[] }[]): Promise<{ eid: string; key: string; sha256: string }[]> {
    const keyring = this.o.keyring(), found = [];
    for (const sha of new Set(messages.flatMap(m => (m.images ?? []).map(i => i.sha256)))) {
      if (!this.imageKeys.has(sha) && !((this.imageMisses.get(sha) ?? 0) > this.now())) {
        const eid = await blobEid(keyring.wik, sha), envelope = await this.o.transport.getBlob(this.o.ws, eid).catch(() => undefined);
        if (envelope === undefined) continue;
        if (envelope && envelope.h.eid === eid) { this.imageKeys.set(sha, { eid, key: b64url(await derivedContentKey(envelope, keyring.baseKeyFor(envelope.h.key))), sha256: sha }); this.imageMisses.delete(sha); }
        else this.imageMisses.set(sha, this.now() + IMAGE_RETRY);
      }
      const image = this.imageKeys.get(sha);
      if (image) found.push(image);
    }
    return found;
  }
  imagesStored(): void { this.imageMisses.clear(); }
  restored(): void { for (const s of this.states.values()) s.published = null; }
  async projection(gid: string): Promise<Row> {
    const s = this.states.get(gid)!, x = this.context(s.journal, () => 0), c = this.grantContext(s);
    let snapshot: Row;
    if (keepsTime(c)) try { return timeProjection(x, c); } catch (error) {
      if (!(error instanceof ExchangeError)) throw error;
      return timeProjection({ ...x, workspace: { ...x.workspace, tasks: [] } }, { ...c, root: null });
    }
    try { snapshot = agentSnapshot(x, c); } catch (error) {
      if (!(error instanceof ExchangeError)) throw error;
      snapshot = { protocol: 'taskandeye-browser-agent-v1', connection: c.id, workspace: c.workspace, root: c.root, version: x.version, fingerprint: '', tasks: [], messages: [], replies: [] };
    }
    const { places, devices } = namesSeen(x, c, snapshot as Parameters<typeof namesSeen>[2]);
    if (projectionBounded()) snapshot = boundProjection(snapshot, this.now());
    const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const shown = new Set((snapshot.tasks as Row[]).map(t => t.id)), agentClosed = agentClosings([...this.states.values()].map(st => st.journal)).filter(a => shown.has(a.task));
    const scope = focusScope(x.workspace, this.now()), order = scope ? focusOrder(x.workspace, scope.ids, shown) : [], ranked = agentOrder(x.workspace, shown, this.now());
    return plain({ ...snapshot, accepts: [...ACCEPTS], ...(agentClosed.length ? { agentClosed } : {}), ...(devices.length ? { devices } : {}), ...(places.length ? { places } : {}), time_zone, ...(order.length ? { focus_order: order } : {}), ...(ranked.length ? { priority_order: ranked } : {}), ...reviewerView(x, c), exchange: exchangeState(x, c), images: await this.images(snapshot.messages) });
  }
  private async toldAt(s: State, running: Running | undefined, again: boolean): Promise<Told | undefined> {
    if (running?.until === undefined || this.now() - running.until >= TOLD_MS) return undefined;
    const { since } = running;
    if (!again && s.told?.since === since) return s.told;
    const mine = !again && s.published ? JSON.parse(s.published.text).running as Running | undefined : null;
    if (mine !== null && !(mine?.since === since && mine.until !== undefined)) return { since, at: this.now() };
    const latest = await this.latest(s), was = latest && latest !== 'unread' ? latest.value.running as Running | undefined : undefined;
    return { since, at: was?.since === since && was.until !== undefined && typeof was.told === 'number' ? was.told : this.now() };
  }
  shows(gid: string, message: string): boolean { return this.states.get(gid)?.published?.text.includes(message) === true; }
  async publish(gid: string): Promise<boolean> {
    await whenQuiet();
    const s = this.states.get(gid);
    if (!s || this.o.behind?.()) return false;
    const letGo = keepsTime(s.grant) ? null : await primeSnapshot(this.context(s.journal, () => 0), this.grantContext(s));
    await breathe();
    const start = performance.now(), payload = await this.projection(gid);
    letGo?.();
    await breathe();
    const text = JSON.stringify({ ...payload, version: null });
    spent(performance.now() - start);
    if (s.published?.text === text) return false;
    for (const id of idsListed(payload as Listed)) s.shown.add(id);
    const content = await projectionContent(s.grant.gk, text);
    if (!s.published) {
      const held = await this.o.transport.projectionUnchanged(this.o.ws, gid, content).catch(error => { if (error instanceof HostedApiError && error.status === 404 && error.details.kind === 'grant') throw error; return null; });
      if (held?.unchanged) { s.published = { ver: held.ver, text }; return false; }
    }
    let ver = s.published ? s.published.ver + 1 : ((await this.o.transport.getProjection(this.o.ws, gid))?.h.ver ?? 0) + 1;
    const session = this.o.session();
    for (let attempt = 0; ; attempt++) {
      const told = await this.toldAt(s, payload.running, attempt > 0);
      const sealing = performance.now(), envelope = await sealPayload('proj', { ...payload, ...(told ? { running: { ...payload.running, told: told.at } } : {}), at: new Date(this.now()).toISOString() }, { acct: session.u.acct, ws: this.o.ws, dev: session.device.id, ver, z: 'deflate-raw' }, { baseKey: s.base, signKey: session.device.keys.ds.privateKey });
      spent(performance.now() - sealing); sent(envelope.c.length); count('copy');
      try {
        const put = await this.o.transport.putProjection(this.o.ws, gid, envelope, content, keepsTime(s.grant));
        if (put.unchanged) { s.published = { ver: put.ver, text }; s.told = undefined; return false; }
        s.told = told;
        break;
      } catch (error) {
        if (attempt > 1 || !(error instanceof HostedApiError) || error.reason !== 'stale_version') throw error;
        ver = Number(error.details.ver) + 1;
      }
    }
    if (!keepsTime(s.grant)) await this.o.transport.putGrantBlobs(this.o.ws, gid, { eids: (payload.images as { eid: string }[]).map(i => i.eid) });
    s.published = { ver, text };
    return true;
  }

  async readLeases(): Promise<LeaseRecord[]> {
    const read = this.now(), { leases, lapsed } = await this.o.transport.leases(this.o.ws), byLk = new Map<string, string>();
    if (leases.length || lapsed?.length) for (const lk of this.o.keyring().lk) for (const t of this.o.workspace().tasks) byLk.set(await this.lk(lk, t.id), t.id);
    const holders = new Map(this.grants.map(g => [g.device, g]));
    const held = (l: { lk: string; dev: string }) => { const task = byLk.get(l.lk), g = holders.get(l.dev); return task && g ? { task, agent: g.personas[0]!, gid: g.gid } : null; };
    this.lapsed = lapsed && { read, leases: lapsed.flatMap(l => { const h = held(l); return h ? [{ ...h, since: Date.parse(l.since), until: Date.parse(l.until) }] : []; }) };
    return this.leases = leases.flatMap(l => { const task = byLk.get(l.lk), g = holders.get(l.dev); return task && g ? [{ task, agent: g.personas[0], until: Date.parse(l.until), gid: g.gid, ...l.eta ? { eta: Date.parse(l.eta) } : {} }] : []; });
  }
  async readSeen(): Promise<boolean> {
    const { grants } = await this.o.transport.grantsSeen(this.o.ws);
    const next = new Map(grants.map(g => [g.gid, { at: Date.parse(g.at), listening: g.listening }]));
    const before = JSON.stringify([...this.contact ?? []].map(([gid, s]) => [gid, s.listening, s.listening ? 0 : s.at]));
    this.contact = next;
    this.contactRead = this.now();
    return JSON.stringify([...next].map(([gid, s]) => [gid, s.listening, s.listening ? 0 : s.at])) !== before;
  }
  contactOf(gid: string): { at: number | null; listening: boolean; read: number } | undefined {
    if (this.contact === null) return undefined;
    return { ...this.contact.get(gid) ?? { at: null, listening: false }, read: this.contactRead };
  }
  private sealedModels = new Map<string, GrantModel>();
  models: ReadonlyMap<string, ModelRead> = new Map();
  modelsChanged: () => void = () => {};
  private modelsRead = 0;
  async heardModels(rows: readonly GrantModel[]): Promise<void> {
    for (const row of rows) this.sealedModels.set(row.gid, row);
    const next = new Map<string, ModelRead>(), read = ++this.modelsRead;
    for (const { gid, gk } of this.grants) {
      const row = this.sealedModels.get(gid);
      if (!row?.model) continue;
      const open = (what: 'allowed' | 'model', sealed: string) => openAgentModel(gk, gid, what, sealed).catch(() => null);
      const said = readSaid(await open('model', row.model));
      if (said) next.set(gid, { ...said, allowed: row.allowed !== null && await open('allowed', row.allowed) === true });
    }
    if (read !== this.modelsRead || JSON.stringify([...next]) === JSON.stringify([...this.models])) return;
    this.models = next;
    this.modelsChanged();
  }
  async allowModel(gid: string, allowed: boolean): Promise<void> {
    const grant = this.states.get(gid)?.grant;
    if (grant) await this.heardModels([await this.o.transport.allowModel(this.o.ws, gid, allowed ? await sealAgentModel(grant.gk, gid, 'allowed', true) : null)]);
  }
  private async lk(key: Uint8Array, task: string): Promise<string> {
    const cacheKey = b64url(key) + '\n' + task;
    let value = this.lkCache.get(cacheKey);
    if (!value) { value = await leaseKey(key, task); this.lkCache.set(cacheKey, value); }
    return value;
  }

  behind(heads: Record<string, number>): string[] {
    return [...this.states].filter(([gid, s]) => (heads[gid] ?? 0) > s.after).map(([gid]) => gid);
  }

  address(gid: string, rounds = 1): void { this.next.set(gid, Math.max(rounds, this.next.get(gid) ?? 0)); }
  private timerWas: string | undefined;
  private timerKey(): string { const w = this.o.workspace(); return JSON.stringify([w.id, w.timer, w.timerTerminals?.length, w.timerCorrections?.length]); }
  timerMoved(): boolean {
    const times = [...this.states.values()].filter(s => keepsTime(s.grant)), key = times.length ? this.timerKey() : undefined, was = this.timerWas;
    this.timerWas = key;
    if (key === undefined || key === was) return false;
    let moved = false;
    for (const s of times) try {
      if (s.published && JSON.stringify(JSON.parse(s.published.text).running) === JSON.stringify(this.view(s).running)) continue;
      this.address(s.grant.gid); moved = true;
    } catch {  }
    return moved;
  }
  pendingTasks(gids: Iterable<string>): Set<string> {
    const tasks = new Set<string>();
    for (const gid of gids) for (const p of this.states.get(gid)?.pending.values() ?? []) for (const id of [p.request?.request.task, p.request?.request.taskId]) if (typeof id === 'string') tasks.add(id);
    return tasks;
  }
  async read(gids: Iterable<string>): Promise<void> { for (const gid of gids) await this.pull(gid).catch(() => {}); }

  async sync(moved?: Iterable<string>, { paced = false, later }: { paced?: boolean; later?: ReadonlySet<string> } = {}): Promise<{ applied: number; published: number }> {
    let applied = 0, published = 0;
    const read = moved === undefined ? null : new Set(moved);
    for (const gid of [...this.states.keys()]) await this.guard(gid, async s => {
      if (!later?.has(gid)) {
        if (!read || read.has(gid)) await this.pull(gid);
        const made = this.connectedBy(gid);
        if (made && s.read && !s.journal.limits.connection) await this.connectLimits(gid, { by: made.by, by_name: made.by_name, agent: made.agent, kinds: made.kinds, task: made.task });
        applied += await this.apply(gid);
      }
      if (paced && (!this.next.has(gid) || this.o.behind?.())) { this.rest.add(gid); return; }
      if (await this.publish(gid)) published++;
      const more = (this.next.get(gid) ?? 0) - 1;
      if (more > 0) this.next.set(gid, more); else this.next.delete(gid);
      this.rest.delete(gid);
      this.trimLater(s);
    });
    return { applied, published };
  }
  async publishRest(budget: number, clock: () => number = () => performance.now()): Promise<{ spent: number; left: boolean }> {
    const start = clock();
    if (this.o.behind?.()) return { spent: 0, left: this.rest.size > 0 };
    for (const gid of [...this.rest]) {
      if (clock() - start >= budget) break;
      this.rest.delete(gid);
      await this.guard(gid, async s => { await this.publish(gid); this.trimLater(s); });
    }
    return { spent: clock() - start, left: this.rest.size > 0 };
  }
  publishNext(): Promise<unknown>[] { return [...this.next.keys()].map(gid => this.publish(gid)); }
  private async guard(gid: string, work: (s: State) => Promise<void>): Promise<void> {
    const s = this.states.get(gid);
    if (!s) return;
    try { await work(s); this.failures.delete(gid); } catch (error) {
      if (error instanceof HostedApiError && error.status === 404 && error.details.kind === 'grant') { this.states.delete(gid); this.failures.delete(gid); return; }
      this.failures.set(gid, { reason: failureReason(error), at: this.now() });
    }
  }
}

export class AgentRounds {
  private n = 0;
  private started = 0;
  busy = false;
  constructor(private readonly stuck = 120_000, private readonly now = () => Date.now()) {}
  begin(): { round: number; abandoned: number | null } | null {
    const at = this.now(), abandoned = this.busy ? this.n : null;
    if (abandoned !== null && at - this.started < this.stuck) return null;
    this.busy = true; this.started = at;
    return { round: ++this.n, abandoned };
  }
  current(round: number): boolean { return round === this.n; }
  end(round: number): void { if (round === this.n) this.busy = false; }
  age(): number { return this.busy ? this.now() - this.started : 0; }
}

export async function revokeGrant(session: HostedSession, transport: GrantTransport & Pick<WorkspaceTransport, 'rotate' | 'keyring'>, keyring: Keyring, ws: string, gid: string): Promise<Keyring> {
  try { await transport.deleteGrant(ws, gid); } catch (error) { if (!(error instanceof HostedApiError && error.status === 404)) throw error; }
  const next = keyring.rotateOnRevoke();
  await transport.rotate(ws, { epoch: next.epoch, keyring: await next.wrap(session.u.krk, session.u.arkVersion) });
  return next;
}

export async function repostRevokedRows(session: HostedSession, transport: GrantTransport, keyring: Keyring, ws: string, revoked: string): Promise<void> {
  const acct = session.u.acct;
  for (const grant of await agentGrants(session, keyring)) {
    const base = ContentBaseKey.grant(grant.gid, grant.gk), place = { acct, ws, gid: grant.gid, gk: grant.gk, base }, writer = new Map<string, [keyof Journal, string, string]>();
    let journal = emptyJournal();
    try {
      for (let after = 0; ;) {
        const page = await transport.getExchange(ws, grant.gid, after);
        if (page.checkpoint) {
          const { fold, signers } = await openCheckpoint(transport, place, page.checkpoint, async (envelope, read) => read(await importPublic('Ed25519', signerKey(session.directory, envelope.h.dev))));
          if (signers.has(revoked)) {
            const made = await putCheckpoint(transport, place, { id: session.device.id, key: session.device.keys.ds.privateKey }, fold);
            const { fold: stored } = await openCheckpoint(transport, place, made, async (_, read) => read(session.device.keys.ds.publicKey));
            if (sameFold(stored, fold)) await transport.trimExchange(ws, grant.gid, { from: page.checkpoint.id, id: made.id, parts: made.parts });
          }
          ({ journal, after } = fold);
          continue;
        }
        for (const { envelope, seq } of page.envelopes) {
          after = Math.max(after, seq);
          if (envelope.h.dev === grant.device) continue;
          let delta: JournalDelta;
          try { delta = ((await openEnvelope(envelope, { baseKey: base, verifyKey: await importPublic('Ed25519', signerKey(session.directory, envelope.h.dev)), idKey: grant.gk, expect: { acct, ws, kind: 'xchg' } })).value as { journal?: JournalDelta }).journal ?? {}; } catch { continue; }
          applyDelta(journal, delta);
          for (const table of Object.keys(journal) as (keyof Journal)[]) for (const key of Object.keys(delta[table] ?? {})) writer.set(`${table}\n${key}`, [table, key, envelope.h.dev]);
        }
        if (!page.envelopes.length || after >= page.head) break;
      }
      let rows: JournalDelta = {}, size = 0;
      const send = async () => {
        const envelope = await sealPayload('xchg', { request_id: crypto.randomUUID(), owner: 'revoke-device', journal: rows }, { acct, ws, dev: session.device.id }, { baseKey: base, signKey: session.device.keys.ds.privateKey, idKey: grant.gk });
        await transport.postExchange(ws, grant.gid, { envelopes: [envelope] }, keepsTime(grant));
        rows = {}; size = 0;
      };
      for (const [table, key, dev] of writer.values()) {
        if (dev !== revoked) continue;
        const row = journal[table][key] ?? null, bytes = canonical(row).length;
        if (size && size + bytes > 65536) await send();
        (rows[table] ??= {})[key] = row; size += bytes;
      }
      if (size) await send();
    } catch {
    }
  }
}
