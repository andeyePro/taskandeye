import {lstatSync, unlinkSync} from 'node:fs';
import {readPrivateJSON, writePrivateJSON} from './files.mjs';
import {b64url, checkNumber, decodeAgentTicket, deviceKeys, grantProven, newSeed, ticketProof} from './keys.mjs';
import {fail, renamed} from './service.mjs';
import {readSaid} from '../../dist/agent-model.mjs';

export const PROTOCOL = 'taskandeye-hosted-agent-v1';
const FIELDS = ['acct', 'device', 'ds', 'dx', 'gid', 'origin', 'pid', 'protocol', 'sealed', 'ws'];
const uuid = x => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const seed = x => typeof x === 'string' && /^[A-Za-z0-9_-]{43}$/.test(x);
const b64 = x => typeof x === 'string' && /^[A-Za-z0-9_-]+$/.test(x);

export function checkOrigin(origin) {
  let url;
  try { url = new URL(origin); } catch { fail('invalid_connection'); }
  if (url.origin !== origin || url.username || url.password || !(url.protocol === 'https:' || url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))) fail('invalid_connection');
  return origin;
}

export function readConnection(path) {
  let c;
  try { c = readPrivateJSON(path, 16384); } catch (error) {
    if (error.code === 'ENOENT') renamed('not_connected', 'hosted_agent_failed', 'There is no connection file there: in Task&I, copy the agent ticket, then run connect with it (help says more).');
    if (error instanceof SyntaxError || error instanceof TypeError) renamed('invalid_connection', 'hosted_agent_failed', 'The connection file is damaged: disconnect this one in Task&I, then connect again.');
    throw error;
  }
  const granted = [c?.device, c?.gid, c?.ws, c?.sealed];
  if (!c || Object.keys(c).sort().join(',') !== FIELDS.join(',') || c.protocol !== PROTOCOL || !uuid(c.acct) || !uuid(c.pid) || !seed(c.dx) || !seed(c.ds)
    || !(granted.every(x => x === null) || uuid(c.device) && uuid(c.gid) && uuid(c.ws) && Object.keys(c.sealed ?? {}).sort().join(',') === 'ct,epk' && b64(c.sealed.ct) && b64(c.sealed.epk))) {
    fail('invalid_connection');
  }
  checkOrigin(c.origin);
  return c;
}

const sessionPath = path => path.replace(/(\.json)?$/, '.session.json');

export function readSession(path, c, now) {
  let s;
  try { s = readPrivateJSON(sessionPath(path), 4096); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const live = s?.origin === c.origin && s.device === c.device && seed(s.token) && Date.parse(s.expires) - 60_000 > now();
  return live ? {token: s.token, expires: s.expires} : null;
}

export const writeSession = (path, c, {token, expires}) => writePrivateJSON(sessionPath(path), {device: c.device, expires, origin: c.origin, token});

const seenPath = path => path.replace(/(\.json)?$/, '.seen.json');

export function readSeen(path) {
  let s;
  try { s = readPrivateJSON(seenPath(path), 4096); } catch (error) { if (error.code === 'ENOENT') return {proj: 0, xchg: 0}; throw error; }
  const n = x => Number.isSafeInteger(x) && x >= 0 ? x : 0;
  return {proj: n(s?.proj), xchg: n(s?.xchg)};
}

export const writeSeen = (path, seen) => writePrivateJSON(seenPath(path), seen);

const ringPath = path => path.replace(/(\.json)?$/, '.ring.json');
const known = (map, test, cap) => Object.fromEntries(Object.entries(map !== null && typeof map === 'object' && !Array.isArray(map) ? map : {}).filter(([k, v]) => test(v)).slice(-cap));

export function readRing(path) {
  let s;
  try { s = readPrivateJSON(ringPath(path), 65536); } catch (error) { if (error.code === 'ENOENT') return {ids: null, session: null, rings: {}, told: null, brief: null, done: {}, answered: {}, retried: {}, claimSession: null, asked: {}, handed: {}, sent: {}, model: null}; throw error; }
  const rings = {};
  for (const [task, r] of Object.entries(s?.rings !== null && typeof s?.rings === 'object' ? s.rings : {})) {
    if (typeof r?.s === 'string' && Number.isSafeInteger(r.at) && Number.isSafeInteger(r.until) && typeof r.title === 'string') rings[task] = {s: r.s, at: r.at, until: r.until, title: r.title, ...r.warned === true ? {warned: true} : {}, ...r.claim === true ? {claim: true} : {}, ...Number.isSafeInteger(r.eta) ? {eta: r.eta} : {}};
  }
  const told = typeof s?.told?.key === 'string' && Number.isSafeInteger(s.told.at) ? {key: s.told.key, at: s.told.at} : null;
  return {brief: typeof s?.brief === 'string' ? s.brief : null, ids: Array.isArray(s?.ids) ? s.ids.filter(x => typeof x === 'string') : null, session: typeof s?.session === 'string' ? s.session : null, rings, told,
    done: known(s?.done, v => Number.isSafeInteger(v), 100), answered: known(s?.answered, v => Array.isArray(v) && v.length <= 100 && v.every(x => typeof x === 'string'), 30),
    retried: known(s?.retried, v => typeof v === 'string', 30), claimSession: typeof s?.claimSession === 'string' ? s.claimSession : null,
    asked: known(s?.asked, v => Number.isSafeInteger(v), 100),
    handed: known(s?.handed, v => Number.isSafeInteger(v?.at), 200),
    sent: known(s?.sent, v => Number.isSafeInteger(v) && v > 0, 300),
    model: readSaid(s?.model)};
}

export const writeRing = (path, ring) => writePrivateJSON(ringPath(path), ring);

export function forgetSession(path) {
  try { unlinkSync(sessionPath(path)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export function forgetGrant(path) {
  for (const kept of ['session', 'seen', 'ring', 'notified']) {
    try { unlinkSync(path.replace(/(\.json)?$/, `.${kept}.json`)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

export async function startPairing(path, {origin, acct, service}) {
  if (!uuid(acct)) fail('usage');
  checkOrigin(origin);
  try { lstatSync(path); fail('connection_exists'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const draft = {protocol: PROTOCOL, origin, acct, dx: newSeed(), ds: newSeed()};
  const keys = await deviceKeys(draft);
  const {code, expires, pid} = await service.startPairing(acct, b64url(keys.dx.publicRaw), b64url(keys.ds.publicRaw));
  writePrivateJSON(path, {...draft, pid, device: null, gid: null, ws: null, sealed: null}, {fresh: true});
  return {code, check: await checkNumber(pid, keys), expires};
}

export async function finishPairing(path, c, service) {
  const p = await service.pairing(c.pid);
  if (p.kind !== 'agent' || p.sealed === null) fail('pairing_pending');
  const next = {...c, device: p.device, gid: p.gid, ws: p.ws, sealed: p.sealed};
  readConnection(path);
  forgetGrant(path);
  writePrivateJSON(path, next);
  return readConnection(path);
}

export function readTicket(token) {
  try { return decodeAgentTicket(token); } catch { fail('usage'); }
}

export async function connectTicket(path, {origin, ticket, service, poll = 3000, now = Date.now, waiting = () => {}}) {
  const draft = {protocol: PROTOCOL, origin, acct: ticket.acct, dx: newSeed(), ds: newSeed()};
  const keys = await deviceKeys(draft);
  const {pid, expires} = await service.startPairing(ticket.acct, b64url(keys.dx.publicRaw), b64url(keys.ds.publicRaw), await ticketProof(ticket, keys));
  waiting('Waiting for Connect in Task&I…');
  for (;;) {
    if (now() > Date.parse(expires)) fail('pairing_expired');
    await new Promise(done => setTimeout(done, poll));
    const p = await service.pairing(pid).catch(error => { if (error.code === 'rate_limited') return null; throw error; });
    if (p?.kind === 'agent' && p.sealed !== null) {
      if (p.proof === undefined) fail('owner_outdated', {reason: 'Not connected: reload Task&I, disconnect this agent there, then copy the command again.'});
      if (!await grantProven(ticket, {...p, pid})) fail('pairing_refused', {reason: 'Not connected: this connection did not come from your Task&I. Disconnect it there, then copy the command again.'});
      forgetGrant(path);
      writePrivateJSON(path, {...draft, pid, device: p.device, gid: p.gid, ws: p.ws, sealed: p.sealed});
      return readConnection(path);
    }
  }
}
