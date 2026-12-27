import {inflateRawSync} from 'node:zlib';
import {
  ContentBaseKey, aesGcmDecrypt, agentTicketKeys, agentTicketMac, verifyAgentGrant, b64url, canonical, canonicalString, decodeAgentTicket, decodeBinary, deviceKeysFromSeeds, ed25519Sign, fromB64url, hex,
  hmacSha256, leaseKey, openGrant, pairingCheckNumber, parseCanonical, parseEnvelope, sealAgentModel, sealPayload, sha256, unframe, utf8, xchgEid,
} from '../../dist/e2ee.mjs';

export {b64url, canonicalString, decodeAgentTicket, fromB64url, leaseKey, sealAgentModel, xchgEid};
const labelled = (label, ...parts) => {
  const bytes = [utf8(label), new Uint8Array(1), ...parts], out = new Uint8Array(bytes.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of bytes) { out.set(b, at); at += b.length; }
  return out;
};
const MAX_INFLATED = 64 * 1024 * 1024;

export const newSeed = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export async function deviceKeys(connection) {
  return deviceKeysFromSeeds(fromB64url(connection.dx, 32), fromB64url(connection.ds, 32));
}

export const checkNumber = (pid, keys) => pairingCheckNumber(pid, keys.dx.publicRaw, keys.ds.publicRaw);

export async function ticketProof(ticket, keys) {
  const {id, macKey} = await agentTicketKeys(ticket.secret);
  return {id, mac: await agentTicketMac(macKey, ticket.acct, keys.dx.publicRaw, keys.ds.publicRaw)};
}

export async function grantProven(ticket, p) {
  const {macKey} = await agentTicketKeys(ticket.secret);
  return verifyAgentGrant(macKey, {acct: ticket.acct, device: p.device, gid: p.gid, pid: p.pid, sealed: p.sealed, ws: p.ws}, p.proof);
}

export async function authProof(keys, nonce, device) {
  return b64url(await ed25519Sign(keys.ds.privateKey, labelled('taskandeye-e2ee-v1/auth', fromB64url(nonce, 32), utf8(device))));
}

export const grantKeys = (keys, connection) => openGrant(keys.dx, {acct: connection.acct, gid: connection.gid, ws: connection.ws}, connection.sealed);

export async function sessionHash(lk, session) {
  return b64url(await hmacSha256(lk, labelled('session', utf8(session))));
}

function expectHeader(h, connection, kind) {
  const key = kind === 'blob' ? /^ws:(0|[1-9][0-9]*)$/.test(h.key) : h.key === `grant:${connection.gid}`;
  if (h.acct !== connection.acct || h.ws !== connection.ws || h.kind !== kind || !key) throw Object.assign(new Error('binding_changed'), {code: 'binding_changed'});
}

async function openWith(envelope, contentKey) {
  const ad = canonical(envelope.h);
  const body = unframe(await aesGcmDecrypt(contentKey.slice(0, 32), contentKey.slice(32, 44), fromB64url(envelope.c), ad));
  return envelope.h.z === 'deflate-raw' ? new Uint8Array(inflateRawSync(body, {maxOutputLength: MAX_INFLATED})) : body;
}

export const envelopeVersion = bytes => decodeBinary(bytes).h.ver;

export async function openGrantEnvelope(input, connection, gk, kind) {
  const envelope = input instanceof Uint8Array ? decodeBinary(input) : parseEnvelope(input);
  expectHeader(envelope.h, connection, kind);
  const value = parseCanonical(await openWith(envelope, await ContentBaseKey.grant(connection.gid, gk).contentKey(envelope.h)));
  if (kind === 'xchg' && (typeof value?.request_id !== 'string' || await xchgEid(gk, value.request_id) !== envelope.h.eid)) {
    throw Object.assign(new Error('binding_changed'), {code: 'binding_changed'});
  }
  return {header: envelope.h, value};
}

export async function openImage(bytes, connection, key, sha) {
  const envelope = decodeBinary(bytes);
  expectHeader(envelope.h, connection, 'blob');
  const unavailable = () => Object.assign(new Error('image_unavailable'), {code: 'image_unavailable'});
  const payload = await openWith(envelope, fromB64url(key, 44)).catch(error => { throw error.code === 'aead' ? unavailable() : error; });
  const end = payload.length >= 2 ? 2 + (payload[0] << 8 | payload[1]) : Infinity;
  if (end > payload.length) throw unavailable();
  const meta = parseCanonical(payload.subarray(2, end)), image = payload.slice(end);
  if (meta?.sha256 !== sha || hex(await sha256(image)) !== sha || typeof meta.type !== 'string') throw unavailable();
  return {type: meta.type, bytes: image};
}

export function sealRequest(payload, connection, keys, gk) {
  return sealPayload('xchg', payload, {acct: connection.acct, ws: connection.ws, dev: connection.device}, {baseKey: ContentBaseKey.grant(connection.gid, gk), signKey: keys.ds.privateKey, idKey: gk});
}
