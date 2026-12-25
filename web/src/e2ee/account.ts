import { type Bytes, b64url, concat, equalBytes, fromB64url, hex, labelled, randomBytes, readU32, sha256, utf8, uuidBytes } from './bytes';
import { canonical } from './canonical';
import { CertificateError, FormatError } from './errors';
import { type KeyPair, ed25519Sign, ed25519Verify, hkdf, hkdfLabel, hmacSha256, keyPairFromSeed } from './primitives';
import { type Sealed, openSealed, seal } from './seal';

export const newArk = (): Bytes => randomBytes(32);
const NONE = new Uint8Array(0);
export async function accountKeys(ark: Uint8Array): Promise<{ ask: KeyPair; krk: Bytes }> {
  if (ark.length !== 32) throw new FormatError('ARK is 32 bytes.');
  return {
    ask: await keyPairFromSeed('Ed25519', await hkdfLabel(ark, NONE, 'taskandeye-e2ee-v1/ask', 32)),
    krk: await hkdfLabel(ark, NONE, 'taskandeye-e2ee-v1/keyring', 32),
  };
}

type ArkBinding = { acct: string; arkVersion: number; path: string };
const arkAd = (b: ArkBinding) => ({ acct: b.acct, ark_version: b.arkVersion, path: b.path });
export const sealArk = (pathPublic: Uint8Array, binding: ArkBinding, ark: Uint8Array, ephemeral?: KeyPair): Promise<Sealed> => seal(pathPublic, 'ark', arkAd(binding), ark, ephemeral);
export async function openArk(path: KeyPair, binding: ArkBinding, sealed: Sealed): Promise<Bytes> {
  const ark = await openSealed(path, 'ark', arkAd(binding), sealed);
  if (ark.length !== 32) throw new FormatError('Sealed ARK is not 32 bytes.');
  return ark;
}

export const prfSalt = (): Promise<Bytes> => sha256(utf8('taskandeye-e2ee-v1/prf-salt'));
export async function prfUnlockKeyPair(prfOutput: Uint8Array, credentialId: Uint8Array): Promise<KeyPair> {
  if (prfOutput.length !== 32) throw new FormatError('A PRF output is 32 bytes; an empty or short value cannot unlock.');
  return keyPairFromSeed('X25519', await hkdf(prfOutput, await sha256(credentialId), utf8('taskandeye-e2ee-v1/prf-unlock'), 32));
}
type PrfAssertion = { credentialId: Uint8Array; prfOutput: Uint8Array; attachment: string };
export async function confirmPrfPath(first: PrfAssertion, second: PrfAssertion): Promise<KeyPair> {
  if (first.attachment !== 'platform' || second.attachment !== 'platform') throw new FormatError('A PRF unlock path is created only from on-device (platform) assertions.');
  if (!equalBytes(first.credentialId, second.credentialId)) throw new FormatError('Both assertions must come from the same passkey.');
  const a = await prfUnlockKeyPair(first.prfOutput, first.credentialId), b = await prfUnlockKeyPair(second.prfOutput, second.credentialId);
  if (!equalBytes(a.publicRaw, b.publicRaw)) throw new FormatError('This passkey returned different PRF values; it cannot be an unlock path.');
  return a;
}

export const sealPairing = (dxPublic: Uint8Array, acct: string, pid: string, ark: Uint8Array, ephemeral?: KeyPair): Promise<Sealed> => seal(dxPublic, 'pair', { acct, pid }, ark, ephemeral);
export async function openPairing(dx: KeyPair, acct: string, pid: string, sealed: Sealed): Promise<Bytes> {
  const ark = await openSealed(dx, 'pair', { acct, pid }, sealed);
  if (ark.length !== 32) throw new FormatError('Sealed ARK is not 32 bytes.');
  return ark;
}
const sixDigits = (digest: Uint8Array) => String(readU32(digest, 0) % 1_000_000).padStart(6, '0');
export async function pairingCheckNumber(pid: string, dxPublic: Uint8Array, dsPublic: Uint8Array): Promise<string> {
  return sixDigits(await sha256(labelled('taskandeye-e2ee-v1/sas', utf8(pid), dxPublic, dsPublic)));
}
export async function pairingCommit(nonce: Uint8Array, dxPublic: Uint8Array, dsPublic: Uint8Array): Promise<string> {
  if (nonce.length !== 32) throw new FormatError('A pairing nonce is 32 bytes.');
  return b64url(await sha256(labelled('taskandeye-e2ee-v1/pair-commit', nonce, dxPublic, dsPublic)));
}
export async function pairingCheck(pid: string, dxPublic: Uint8Array, dsPublic: Uint8Array, askPublic: Uint8Array, newNonce: Uint8Array, approverNonce: Uint8Array): Promise<string> {
  if (newNonce.length !== 32 || approverNonce.length !== 32) throw new FormatError('A pairing nonce is 32 bytes.');
  return sixDigits(await sha256(labelled('taskandeye-e2ee-v1/sas2', uuidBytes(pid), dxPublic, dsPublic, askPublic, newNonce, approverNonce)));
}

export type ArkChainLink = { ark_version: number; ask: string; sig: string };
const chainMessage = (acct: string, arkVersion: number, ask: string) => labelled('taskandeye-e2ee-v1/ark-chain', canonical({ acct, ark_version: arkVersion, ask }));
export async function signArkChain(previousAsk: CryptoKey, acct: string, arkVersion: number, askPublic: Uint8Array): Promise<ArkChainLink> {
  const ask = b64url(askPublic);
  return { ark_version: arkVersion, ask, sig: b64url(await ed25519Sign(previousAsk, chainMessage(acct, arkVersion, ask))) };
}
export async function verifyArkChain(previousAskPublic: CryptoKey, acct: string, link: ArkChainLink): Promise<boolean> {
  let sig: Bytes;
  try { sig = fromB64url(link.sig, 64); fromB64url(link.ask, 32); } catch { return false; }
  return ed25519Verify(previousAskPublic, sig, chainMessage(acct, link.ark_version, link.ask));
}

export type AgentTicket = { acct: string; secret: Bytes };
export const newAgentTicket = (acct: string): AgentTicket => ({ acct, secret: randomBytes(16) });
export const encodeAgentTicket = (t: AgentTicket): string => b64url(concat(uuidBytes(t.acct), t.secret));
export function decodeAgentTicket(text: string): AgentTicket {
  const raw = fromB64url(text, 32), h = hex(raw.subarray(0, 16));
  return { acct: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`, secret: raw.slice(16) };
}
export async function agentTicketKeys(secret: Uint8Array): Promise<{ id: string; macKey: Bytes }> {
  if (secret.length !== 16) throw new FormatError('An agent ticket secret is 16 bytes.');
  return { id: b64url(await hkdfLabel(secret, NONE, 'taskandeye-e2ee-v1/agent-ticket-id', 16)), macKey: await hkdfLabel(secret, NONE, 'taskandeye-e2ee-v1/agent-ticket-mac', 32) };
}
const ticketMac = (macKey: Uint8Array, acct: string, dxPublic: Uint8Array, dsPublic: Uint8Array) => hmacSha256(macKey, labelled('taskandeye-e2ee-v1/agent-ticket', utf8(acct), dxPublic, dsPublic));
export const agentTicketMac = async (macKey: Uint8Array, acct: string, dxPublic: Uint8Array, dsPublic: Uint8Array): Promise<string> => b64url(await ticketMac(macKey, acct, dxPublic, dsPublic));
export async function verifyAgentTicket(macKey: Uint8Array, acct: string, dxPublic: Uint8Array, dsPublic: Uint8Array, mac: string): Promise<boolean> {
  let given: Bytes;
  try { given = fromB64url(mac, 32); } catch { return false; }
  return equalBytes(given, await ticketMac(macKey, acct, dxPublic, dsPublic));
}
type AgentGrantProof = { acct: string; device: string; gid: string; pid: string; sealed: Sealed; ws: string };
const grantMac = (macKey: Uint8Array, g: AgentGrantProof) => hmacSha256(macKey, labelled('taskandeye-e2ee-v1/agent-grant', canonical({ acct: g.acct, device: g.device, gid: g.gid, pid: g.pid, sealed: { ct: g.sealed.ct, epk: g.sealed.epk }, ws: g.ws })));
export const agentGrantMac = async (macKey: Uint8Array, g: AgentGrantProof): Promise<string> => b64url(await grantMac(macKey, g));
export async function verifyAgentGrant(macKey: Uint8Array, g: AgentGrantProof, mac: string): Promise<boolean> {
  try { return equalBytes(fromB64url(mac, 32), await grantMac(macKey, g)); } catch { return false; }
}

export type DirectoryEntry = { acct: string; created: string; dx: string; ds?: string; id: string; kind: 'account' | 'agent' | 'path'; label_ct: string; path_kind?: 'prf' | 'recovery'; grant?: { gid: string; root_ct: string; personas: string[] } };
const ENTRY_REQUIRED = ['acct', 'created', 'dx', 'id', 'kind', 'label_ct'];
const ENTRY_OPTIONAL = ['ds', 'grant', 'path_kind'];
export function validateEntry(entry: DirectoryEntry): DirectoryEntry {
  const keys = Object.keys(entry ?? {});
  if (!ENTRY_REQUIRED.every(k => keys.includes(k)) || !keys.every(k => ENTRY_REQUIRED.includes(k) || ENTRY_OPTIONAL.includes(k))) throw new FormatError('Directory entry fields are not those of §4.6.');
  if (!['account', 'agent', 'path'].includes(entry.kind)) throw new FormatError('Directory entry kind is account, agent or path.');
  if ((entry.kind === 'path') !== (entry.path_kind !== undefined)) throw new FormatError('path_kind is present exactly on unlock-path entries.');
  if (entry.path_kind !== undefined && entry.path_kind !== 'prf' && entry.path_kind !== 'recovery') throw new FormatError('path_kind is prf or recovery.');
  if ((entry.kind === 'agent') !== (entry.grant !== undefined)) throw new FormatError('grant is present exactly on agent entries.');
  if (entry.ds === undefined && entry.path_kind !== 'prf') throw new FormatError('Every entry but a PRF unlock path carries ds.');
  fromB64url(entry.dx, 32);
  if (entry.ds !== undefined) fromB64url(entry.ds, 32);
  return entry;
}
const certMessage = (entry: DirectoryEntry) => labelled('taskandeye-e2ee-v1/dir', canonical(validateEntry(entry)));
export async function certifyEntry(signer: CryptoKey, entry: DirectoryEntry): Promise<string> {
  return b64url(await ed25519Sign(signer, certMessage(entry)));
}
export async function verifyEntry(signerPublic: CryptoKey, entry: DirectoryEntry, cert: string): Promise<DirectoryEntry> {
  let signature: Bytes;
  try { signature = fromB64url(cert, 64); } catch { throw new CertificateError(); }
  if (!(await ed25519Verify(signerPublic, signature, certMessage(entry)))) throw new CertificateError();
  return entry;
}
