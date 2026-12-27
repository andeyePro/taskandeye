import { type ArkChainLink, type DirectoryEntry, type Envelope, type KeyringDocument, type Sealed, b64url, canonicalString, decodeBinary, encodeBinary, fromB64url, signLabelled, utf8 } from '../e2ee';
import { SAYS_PRICE, type Switch, type BillingView, type Checkout } from './billing';
import type { InboxTransport, InboxView } from './email-inbox';
import { HostedApiError } from './errors';
import type { WakeSaid } from './wake';
import { SOURCE_COMMIT, SYNC_LEVEL } from '../build-profile';
import { noteServiceTime } from '../clock';
import type { ProblemReport } from './problem-report';
import type { Restored } from '../sync';

export type CreationOptionsJSON = { challenge: string; rp: { id?: string; name: string }; user: { id: string; name: string; displayName: string }; excludeCredentials?: { id: string; type?: string; transports?: string[] }[]; [key: string]: unknown };
export type RequestOptionsJSON = { challenge: string; rpId?: string; allowCredentials?: { id: string; type?: string; transports?: string[] }[]; userVerification?: string; [key: string]: unknown };
export type CredentialJSON = { id: string; rawId: string; type: 'public-key'; response: Record<string, string | string[] | undefined>; authenticatorAttachment: string | null; clientExtensionResults: Record<string, never> };

export type DirectoryItem = { ark: Sealed; cert: string; entry: DirectoryEntry };
export type ListedEntry = { cert: string; entry: DirectoryEntry; revoked: string | null };
export type ArkWrap = { path: string; sealed: Sealed };
export type Usage = Record<string, { limit: number; used: number }>;
type UsageNotice = { counter: string; level: 'warning' | 'limit'; limit: number; used: number };
export type AccountView = { email_inbox?: true; account: string; ark_version: number; ark_chain?: ArkChainLink[]; directory: ListedEntry[]; passkeys: { created: string; id: string }[]; workspaces: { created: string; ws: string }[]; wraps: ArkWrap[]; usage?: Usage; notices?: UsageNotice[] };
export type SignInArk = { ark_version: number; path: string; sealed: Sealed };

export type PairingView = { pid: string; dx: string; ds: string; sealed: Sealed | null; device: string | null; kind?: 'account' | 'agent'; commit?: string | null; ask_e?: string | null; nonce_e?: string | null; nonce_n?: string | null; proof?: string };
export type RevokeBody = {
  ark_version: number;
  next: { ark_version: number; ask: string; chain: string; directory: { cert: string; entry: DirectoryEntry }[]; wraps: ArkWrap[]; keyrings: { epoch: number; keyring: KeyringDocument; ws: string }[] };
};
type KeyringView = { epoch: number; keyring: KeyringDocument | null };
type DocView = { envelope: Envelope | null; version: number; restores?: Restored[] };
type DocBaseView = { envelope: Envelope; version: number } | { envelope: null; version: null };
export type DocPut = { base: number; envelope: Envelope; operationId: string; restore?: string };
type PullView = { envelopes: { envelope: Envelope; pos: number }[]; head: number; reset?: { snapshot: string } };
type PushView = { results: { eid: string; pos?: number; status: 'accepted' | 'duplicate' | 'eid_conflict' }[] };
export type LifecycleView = { blobs: { archived_at: string | null; eid: string; ia_at: string | null; purge_due: string | null; state: 'archived' | 'purged' | 'active' }[] };
type LifecyclePage = LifecycleView & { next: string | null };

export interface AuthTransport {
  registerOptions(body: { name?: string }): Promise<{ account: string; options: CreationOptionsJSON }>;
  register(body: { ask: string; directory: DirectoryItem[]; response: CredentialJSON }): Promise<{ account: string; ark_version: number }>;
  loginOptions(): Promise<{ options: RequestOptionsJSON }>;
  login(body: { response: CredentialJSON }): Promise<{ account: string; ark: SignInArk | null }>;
  recoverChallenge(body: { key: string }): Promise<{ nonce: string }>;
  recover(body: { key: string; nonce: string; sig: string }): Promise<{ account: string; ark: SignInArk; ark_chain?: ArkChainLink[] }>;
  logout(): Promise<void>;
  logoutAll(): Promise<void>;
}
export interface AccountTransport {
  account(): Promise<AccountView>;
  passkeyOptions(body: { name?: string }): Promise<{ options: CreationOptionsJSON }>;
  addPasskey(body: { ark_version: number; directory: DirectoryItem[]; response: CredentialJSON }): Promise<{ id: string; device?: string }>;
  deletePasskey(id: string): Promise<void>;
  addDevice(body: { ark_version: number; directory: DirectoryItem[] }): Promise<{ id: string }>;
  bindDevice(device: string, ds: CryptoKey): Promise<boolean>;
  revokeDevice(id: string, body: RevokeBody, sealed?: '1' | 'keep_going'): Promise<{ ark_version: number }>;
  rotateRecovery(body: { ark_version: number; directory: DirectoryItem[]; replaces: string }): Promise<{ id: string }>;
}
export interface PairingTransport {
  pairStart(body: { commit: string; ds: string; dx: string }): Promise<{ code: string; expires: string; pid: string }>;
  pairGet(pid: string): Promise<PairingView>;
  pairFind(code: string): Promise<PairingView>;
  pairNonce(pid: string, body: { ask: string; nonce: string }): Promise<void>;
  pairReveal(pid: string, nonce: string): Promise<void>;
  pairSeal(pid: string, body: { ark_version: number; item: DirectoryItem; sealed: Sealed }): Promise<void>;
  pairCancel(pid: string): Promise<void>;
}
export interface TicketTransport {
  pairTicket(id: string): Promise<(PairingView & { mac: string }) | null>;
}
export interface WorkspaceTransport {
  createWorkspace(body: { keyring: KeyringDocument; ws: string }): Promise<{ ws: string }>;
  deleteWorkspace(ws: string): Promise<void>;
  keyring(ws: string): Promise<KeyringView>;
  rotate(ws: string, body: { epoch: number; keyring: KeyringDocument }): Promise<{ epoch: number }>;
  push(ws: string, body: { envelopes: Envelope[] }): Promise<PushView>;
  pull(ws: string, after: number, limit?: number): Promise<PullView>;
  getDoc(ws: string): Promise<DocView>;
  putDoc(ws: string, body: DocPut): Promise<{ version: number; restores?: Restored[] }>;
  getDocBase(ws: string): Promise<DocBaseView>;
  putDocBase(ws: string, version: number): Promise<{ version: number }>;
  getRestoredDoc(ws: string, version: number): Promise<DocView>;
  putSnapshot(ws: string, body: { envelopes: Envelope[] }): Promise<void>;
  latestSnapshot(ws: string): Promise<{ envelopes: Envelope[] } | null>;
  putBlob(ws: string, eid: string, envelope: Envelope): Promise<void>;
  getBlob(ws: string, eid: string): Promise<Envelope | null>;
  missingBlobs(ws: string, eids: string[]): Promise<{ missing: string[] }>;
  blobLifecycle(ws: string, body: { at: string; eids: string[]; state: 'active' | 'archived' }): Promise<void>;
  lifecyclePage(ws: string, after: string | null, limit?: number): Promise<LifecyclePage>;
}
type AnsweredBy = { device: string; at: string; client?: string };
export type ExchangePage = { envelopes: { envelope: Envelope; seq: number; answered_by?: AnsweredBy }[]; head: number; through?: number; checkpoint?: { id: string; parts: number; through: number }; trim?: number };
export type ExchangePost = { head: number; results: { eid: string; seq: number; status: 'accepted' | 'duplicate' | 'eid_conflict' }[] };
type LeaseView = { dev: string; lk: string; until: string; eta?: string };
type LapsedLease = { dev: string; lk: string; since: string; until: string };
type GrantSeen = { gid: string; at: string; listening: boolean };
export type GrantModel = { gid: string; model: string | null; allowed: string | null };
export interface GrantTransport {
  createGrant(ws: string, body: { item: { cert: string; entry: DirectoryEntry }; pid: string; proof?: string; sealed: Sealed }): Promise<{ device: string; gid: string }>;
  deleteGrant(ws: string, gid: string): Promise<void>;
  putGrantBlobs(ws: string, gid: string, body: { eids: string[] }): Promise<void>;
  getProjection(ws: string, gid: string): Promise<Envelope | null>;
  putProjection(ws: string, gid: string, envelope: Envelope, content?: string, list?: boolean): Promise<{ ver: number; unchanged?: true }>;
  projectionUnchanged(ws: string, gid: string, content: string): Promise<{ unchanged: boolean; ver: number }>;
  postExchange(ws: string, gid: string, body: { envelopes: Envelope[] }, list?: boolean): Promise<ExchangePost>;
  getExchange(ws: string, gid: string, after: number, limit?: number): Promise<ExchangePage>;
  putCheckpoint(ws: string, gid: string, at: { id: string; part: number; covers: number }, envelope: Envelope): Promise<void>;
  getCheckpoint(ws: string, gid: string, at: { id: string; part: number }): Promise<Envelope>;
  trimExchange(ws: string, gid: string, body: { from: string | null; id: string; parts: number }): Promise<{ through: number; trimmed: number }>;
  lease(ws: string, body: { lk: string; session_hash: string; until: string | null; eta?: string | null }): Promise<{ lk: string; until: string | null }>;
  leases(ws: string): Promise<{ leases: LeaseView[]; lapsed?: LapsedLease[] }>;
  grantsSeen(ws: string): Promise<{ grants: GrantSeen[] }>;
  allowModel(ws: string, gid: string, allowed: string | null): Promise<GrantModel>;
}
export interface AgentPairTransport {
  pairAgent(body: { acct: string; ds: string; dx: string; ticket: { id: string; mac: string } }): Promise<{ code: string; expires: string; pid: string }>;
}
export type HostedTransport = AuthTransport & AccountTransport & PairingTransport & TicketTransport & AgentPairTransport & WorkspaceTransport & GrantTransport;

export async function lifecycle(transport: Pick<WorkspaceTransport, 'lifecyclePage'>, ws: string): Promise<LifecycleView> {
  const blobs: LifecycleView['blobs'] = [];
  for (let after: string | null = null; ;) {
    const page: LifecyclePage = await transport.lifecyclePage(ws, after);
    blobs.push(...page.blobs);
    if (page.next === null || page.next === after) return { blobs };
    after = page.next;
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const SLOWEST_BYTES_PER_MS = 32;
const seg = encodeURIComponent;

export class FetchTransport implements HostedTransport, InboxTransport {
  constructor(private readonly base = '/v1', private readonly request: typeof fetch = (...args) => fetch(...args), private readonly wait = 30_000) {}

  onUsage: (usage: string) => void = () => {};

  private async call<T>(method: Method, path: string, body?: unknown, missing?: T, wait = this.wait): Promise<T> {
    const response = await this.send(method, path, body === undefined ? undefined : { type: 'application/json', bytes: canonicalString(body) }, wait);
    if (missing !== undefined && response.status === 404) return missing;
    return this.read<T>(response);
  }
  private async send(method: Method, path: string, body?: { type: string; bytes: string | Uint8Array<ArrayBuffer> }, wait = this.wait): Promise<Response> {
    const headers: Record<string, string> = { 'Taskandeye-Build': SOURCE_COMMIT || 'unrecorded', 'Taskandeye-Sync': String(SYNC_LEVEL), ...(path.startsWith('/billing') ? SAYS_PRICE : {}), ...(body ? { 'Content-Type': body.type } : {}), ...(method === 'GET' ? {} : { 'Idempotency-Key': crypto.randomUUID() }) };
    const sending = body ? Math.round(body.bytes.length / SLOWEST_BYTES_PER_MS) : 0;
    const response = await this.request(this.base + path, { method, credentials: 'same-origin', headers, signal: AbortSignal.timeout(wait + sending), ...(body ? { body: body.bytes } : {}) });
    noteServiceTime(response.headers.get('Date'));
    const usage = response.headers.get('Taskandeye-Usage');
    if (usage !== null) this.onUsage(usage);
    return response;
  }
  private async read<T>(response: Response): Promise<T> {
    const text = await response.text();
    let value: unknown = null;
    try { value = text ? JSON.parse(text) : null; } catch {  }
    if (!response.ok) {
      const error = (value as { error?: { code?: unknown; details?: Record<string, unknown>; retriable?: unknown } } | null)?.error;
      throw new HostedApiError(response.status, typeof error?.code === 'string' ? error.code : 'E_HTTP', typeof error?.details?.reason === 'string' ? error.details.reason : `http_${response.status}`, error?.details ?? {}, error?.retriable === true);
    }
    if (text && value === null) throw new HostedApiError(response.status, 'E_HTTP', 'malformed_response');
    return value as T;
  }

  registerOptions(body: { name?: string }) { return this.call<{ account: string; options: CreationOptionsJSON }>('POST', '/auth/register/options', body); }
  register(body: { ask: string; directory: DirectoryItem[]; response: CredentialJSON }) { return this.call<{ account: string; ark_version: number }>('POST', '/auth/register', body); }
  loginOptions() { return this.call<{ options: RequestOptionsJSON }>('POST', '/auth/login/options', {}); }
  login(body: { response: CredentialJSON }) { return this.call<{ account: string; ark: SignInArk | null }>('POST', '/auth/login', body); }
  recoverChallenge(body: { key: string }) { return this.call<{ nonce: string }>('POST', '/auth/recover/challenge', body); }
  recover(body: { key: string; nonce: string; sig: string }) { return this.call<{ account: string; ark: SignInArk; ark_chain?: ArkChainLink[] }>('POST', '/auth/recover', body); }
  async logout() { await this.call('POST', '/auth/logout', {}); }
  async logoutAll() { await this.call('POST', '/auth/logout-all', {}); }
  async deleteAccount() { await this.call('DELETE', '/account'); }

  account() { return this.call<AccountView>('GET', '/account'); }
  billing() { return this.call<BillingView>('GET', '/billing'); }
  checkout() { return this.call<Checkout>('GET', '/billing/checkout'); }
  paymentMade(transaction: string) { return this.call<{ ok: true; seen: boolean }>('POST', '/billing/paid', { transaction }); }
  reportProblem(report: ProblemReport) { return this.call<{ ok: true }>('POST', '/problem-reports', report); }
  copyNoticeSeen() { return this.call<{ ok: true }>('POST', '/billing/copy-notice', {}); }
  switchPreview() { return this.call<Switch>('POST', '/billing/switch', {}); }
  switchToYearly(agreed: { amount: number; currency: string }) { return this.call<{ ok: true }>('POST', '/billing/switch', { agreed }); }
  giftState(code: string) { return this.call<{ state: string }>('POST', '/billing/gift-state', { code }); }
  redeemGift(code: string) { return this.call<{ ok: true; redeemed: 'now' | 'before'; paid_until: string; credit?: number }>('POST', '/billing/redeem', { code }); }
  supportToken() { return this.call<{ token: string; exp: number }>('POST', '/support/chat-token', {}); }
  async assistant(body: object): Promise<Response> {
    const response = await this.send('POST', '/assistant', { type: 'application/json', bytes: JSON.stringify(body) }, 300_000);
    return response.ok ? response : this.read<never>(response);
  }
  wake(body: object) { return this.call<WakeSaid>('POST', '/wake', body); }
  inbox() { return this.call<InboxView>('GET', '/inbox'); }
  putInboxKey(body: { ark_version: number; cert: string; ik: string }) { return this.call<{ ark_version: number }>('PUT', '/inbox/key', body); }
  newInboxAddress() { return this.call<{ address: string }>('POST', '/inbox/address', {}); }
  inboxOff() { return this.call<{ address: null }>('DELETE', '/inbox/address'); }
  deleteInboxItem(id: string) { return this.call<{ deleted: boolean }>('DELETE', `/inbox/items/${seg(id)}`); }
  passkeyOptions(body: { name?: string }) { return this.call<{ options: CreationOptionsJSON }>('POST', '/passkeys/options', body); }
  addPasskey(body: { ark_version: number; directory: DirectoryItem[]; response: CredentialJSON }) { return this.call<{ id: string; device?: string }>('POST', '/passkeys', body); }
  async deletePasskey(id: string) { await this.call('DELETE', `/passkeys/${seg(id)}`); }
  addDevice(body: { ark_version: number; directory: DirectoryItem[] }) { return this.call<{ id: string }>('POST', '/devices', body); }
  async bindDevice(device: string, ds: CryptoKey) {
    const challenge = await this.call<{ nonce: string } | null>('POST', '/auth/device/challenge', { device }, null);
    if (!challenge) return false;
    const sig = b64url(await signLabelled(ds, 'taskandeye-e2ee-v1/auth', fromB64url(challenge.nonce, 32), utf8(device)));
    return (await this.call<{ bound: boolean }>('POST', '/auth/device', { device, nonce: challenge.nonce, sig })).bound;
  }
  revokeDevice(id: string, { ark_version, next }: RevokeBody, sealed: '1' | 'keep_going' = '1') {
    return this.call<{ ark_version: number }>('POST', `/devices/${seg(id)}/revoke?checkpoints=${sealed}`, { ark_version, ask: next.ask, certs: next.directory.map(d => ({ cert: d.cert, id: d.entry.id })), chain: next.chain, labels: Object.fromEntries(next.directory.map(d => [d.entry.id, d.entry.label_ct])), workspaces: next.keyrings, wraps: next.wraps.map(w => ({ ark: w.sealed, path: w.path })) });
  }

  rotateRecovery(body: { ark_version: number; directory: DirectoryItem[]; replaces: string }) { return this.call<{ id: string }>('POST', '/recovery/rotate', body); }

  pairStart(body: { commit: string; ds: string; dx: string }) { return this.call<{ code: string; expires: string; pid: string }>('POST', '/pair', body); }
  pairGet(pid: string) { return this.call<PairingView>('GET', `/pair/${seg(pid)}`); }
  pairFind(code: string) { return this.call<PairingView>('POST', '/pair/code', { code }); }
  async pairNonce(pid: string, body: { ask: string; nonce: string }) { await this.call('POST', `/pair/${seg(pid)}/nonce`, body); }
  async pairReveal(pid: string, nonce: string) { await this.call('POST', `/pair/${seg(pid)}/reveal`, { nonce }); }
  async pairSeal(pid: string, body: { ark_version: number; item: DirectoryItem; sealed: Sealed }) { await this.call('POST', `/pair/${seg(pid)}/seal`, body); }
  async pairCancel(pid: string) { await this.call('DELETE', `/pair/${seg(pid)}`); }
  pairAgent(body: { acct: string; ds: string; dx: string; ticket: { id: string; mac: string } }) { return this.call<{ code: string; expires: string; pid: string }>('POST', '/pair', body); }
  pairTicket(id: string) { return this.call<(PairingView & { mac: string }) | null>('POST', '/pair/ticket', { id }, null); }

  createWorkspace(body: { keyring: KeyringDocument; ws: string }) { return this.call<{ ws: string }>('POST', '/workspaces', body); }
  async deleteWorkspace(ws: string) { await this.call('DELETE', `/workspaces/${seg(ws)}`); }
  keyring(ws: string) { return this.call<KeyringView>('GET', `/w/${seg(ws)}/keyring`); }
  rotate(ws: string, body: { epoch: number; keyring: KeyringDocument }) { return this.call<{ epoch: number }>('POST', `/w/${seg(ws)}/rotate`, body); }
  push(ws: string, body: { envelopes: Envelope[] }) { return this.call<PushView>('POST', `/w/${seg(ws)}/push`, body); }
  pull(ws: string, after: number, limit = 500) { return this.call<PullView>('GET', `/w/${seg(ws)}/pull?after=${after}&limit=${limit}`); }
  getDoc(ws: string) { return this.call<DocView>('GET', `/w/${seg(ws)}/doc`, undefined, undefined, this.wait * 2); }
  putDoc(ws: string, body: DocPut) { return this.call<{ version: number; restores?: Restored[] }>('PUT', `/w/${seg(ws)}/doc`, body, undefined, this.wait * 2); }
  getDocBase(ws: string) { return this.call<DocBaseView>('GET', `/w/${seg(ws)}/doc/base`, undefined, undefined, this.wait * 2); }
  getRestoredDoc(ws: string, version: number) { return this.call<DocView>('GET', `/w/${seg(ws)}/doc/restored/${version}`, undefined, undefined, this.wait * 2); }
  putDocBase(ws: string, version: number) { return this.call<{ version: number }>('PUT', `/w/${seg(ws)}/doc/base`, { version }); }
  async putSnapshot(ws: string, body: { envelopes: Envelope[] }) { await this.call('POST', `/w/${seg(ws)}/snapshots`, body); }
  latestSnapshot(ws: string) { return this.call<{ envelopes: Envelope[] } | null>('GET', `/w/${seg(ws)}/snapshots/latest`, undefined, null); }
  async putBlob(ws: string, eid: string, envelope: Envelope) { await this.read(await this.send('PUT', `/w/${seg(ws)}/blobs/${seg(eid)}`, { type: 'application/octet-stream', bytes: encodeBinary(envelope) }, this.wait * 2)); }
  async getBlob(ws: string, eid: string) {
    const response = await this.send('GET', `/w/${seg(ws)}/blobs/${seg(eid)}`, undefined, this.wait * 2);
    if (response.status === 404) return null;
    if (!response.ok) return this.read<never>(response);
    return decodeBinary(new Uint8Array(await response.arrayBuffer()));
  }
  missingBlobs(ws: string, eids: string[]) { return this.call<{ missing: string[] }>('POST', `/w/${seg(ws)}/blobs/missing`, { eids }); }
  async blobLifecycle(ws: string, body: { at: string; eids: string[]; state: 'active' | 'archived' }) { await this.call('POST', `/w/${seg(ws)}/blobs/lifecycle`, body); }
  lifecyclePage(ws: string, after: string | null, limit = 1000) { return this.call<LifecyclePage>('GET', `/w/${seg(ws)}/blobs/lifecycle?${after === null ? '' : `after=${seg(after)}&`}limit=${limit}`); }

  createGrant(ws: string, body: { item: { cert: string; entry: DirectoryEntry }; pid: string; proof?: string; sealed: Sealed }) { return this.call<{ device: string; gid: string }>('POST', `/w/${seg(ws)}/grants`, body); }
  async deleteGrant(ws: string, gid: string) { await this.call('DELETE', `/w/${seg(ws)}/grants/${seg(gid)}`); }
  async putGrantBlobs(ws: string, gid: string, body: { eids: string[] }) { await this.call('PUT', `/w/${seg(ws)}/grants/${seg(gid)}/blobs`, body); }
  async getProjection(ws: string, gid: string) {
    const response = await this.send('GET', `/w/${seg(ws)}/grants/${seg(gid)}/proj`, undefined, this.wait * 2);
    if (response.status === 404) return null;
    if (!response.ok) return this.read<never>(response);
    return decodeBinary(new Uint8Array(await response.arrayBuffer()));
  }
  async putProjection(ws: string, gid: string, envelope: Envelope, content?: string, list = false) { return this.read<{ ver: number; unchanged?: true }>(await this.send('PUT', `/w/${seg(ws)}/grants/${seg(gid)}/proj?${new URLSearchParams({ ...content ? { content } : {}, ...list ? { view: 'tasks' } : {} })}`, { type: 'application/octet-stream', bytes: encodeBinary(envelope) }, this.wait * 2)); }
  projectionUnchanged(ws: string, gid: string, content: string) { return this.call<{ unchanged: boolean; ver: number }>('POST', `/w/${seg(ws)}/grants/${seg(gid)}/proj/unchanged`, { content }); }
  postExchange(ws: string, gid: string, body: { envelopes: Envelope[] }, list = false) { return this.call<ExchangePost>('POST', `/w/${seg(ws)}/grants/${seg(gid)}/xchg${list ? '?view=tasks' : ''}`, body); }
  getExchange(ws: string, gid: string, after: number, limit = 500) { return this.call<ExchangePage>('GET', `/w/${seg(ws)}/grants/${seg(gid)}/xchg?after=${after}&limit=${limit}&checkpoints=1`); }
  async putCheckpoint(ws: string, gid: string, at: { id: string; part: number; covers: number }, envelope: Envelope) { await this.read(await this.send('PUT', `/w/${seg(ws)}/grants/${seg(gid)}/xchg/checkpoint?id=${seg(at.id)}&part=${at.part}&covers=${at.covers}`, { type: 'application/octet-stream', bytes: encodeBinary(envelope) }, this.wait * 2)); }
  async getCheckpoint(ws: string, gid: string, at: { id: string; part: number }) {
    const response = await this.send('GET', `/w/${seg(ws)}/grants/${seg(gid)}/xchg/checkpoint?id=${seg(at.id)}&part=${at.part}`, undefined, this.wait * 2);
    if (!response.ok) return this.read<never>(response);
    return decodeBinary(new Uint8Array(await response.arrayBuffer()));
  }
  trimExchange(ws: string, gid: string, body: { from: string | null; id: string; parts: number }) { return this.call<{ through: number; trimmed: number }>('POST', `/w/${seg(ws)}/grants/${seg(gid)}/xchg/trim`, body); }
  lease(ws: string, body: { lk: string; session_hash: string; until: string | null }) { return this.call<{ lk: string; until: string | null }>('POST', `/w/${seg(ws)}/leases`, body); }
  leases(ws: string) { return this.call<{ leases: LeaseView[]; lapsed?: LapsedLease[] }>('GET', `/w/${seg(ws)}/leases?lapsed=1`); }
  allowModel(ws: string, gid: string, allowed: string | null) { return this.call<GrantModel>('PUT', `/w/${seg(ws)}/grants/${seg(gid)}/model`, { allowed }); }
  grantsSeen(ws: string) { return this.call<{ grants: GrantSeen[] }>('GET', `/w/${seg(ws)}/grants/seen`); }
}
