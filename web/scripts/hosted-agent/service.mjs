import {authProof} from './keys.mjs';

const RESPONSE_LIMIT = 16 * 1024 * 1024;
export const fail = (code, detail) => { throw Object.assign(new Error(code), {code, ...(detail === undefined ? {} : {detail})}); };

export const renamed = (code, was, reason) => fail(code, {was, reason});
const UNREACHABLE = 'Task&I could not be reached from here: this computer may be offline, or a network sign-in page may be in the way. Try again later; the same request_id is safe to send again.';
const DOWN = 'Task&I answered with a fault of its own. Try again later; the same request_id is safe to send again.';

const openSocket = (url, headers) => new Promise((resolve, reject) => {
  const s = new WebSocket(url, {headers});
  s.addEventListener('open', () => resolve(s), {once: true});
  s.addEventListener('error', () => reject(Object.assign(new Error('socket_refused'), {code: 'socket_refused'})), {once: true});
});

export function createService({origin, fetch = globalThis.fetch, socket = openSocket}) {
  async function send(method, path, {token, body, model} = {}) {
    const headers = model ? {'Taskandeye-Model': model} : {};
    if (token) headers.Authorization = `Bearer ${token}`;
    else if (method !== 'GET') headers.Origin = origin;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const chunks = [];
    let response, size = 0;
    try {
      response = await fetch(`${origin}/v1${path}`, {method, headers, redirect: 'error', signal: AbortSignal.timeout(15000), ...(body !== undefined ? {body: JSON.stringify(body)} : {})});
      for await (const chunk of response.body ?? []) {
        size += chunk.length;
        if (size > RESPONSE_LIMIT) break;
        chunks.push(chunk);
      }
    } catch { renamed('unreachable', 'hosted_agent_failed', UNREACHABLE); }
    if (size > RESPONSE_LIMIT) fail('response_limit');
    const {status} = response, type = response.headers.get('Content-Type') ?? '', bytes = new Uint8Array(Buffer.concat(chunks));
    let value = bytes;
    if (type.startsWith('application/json')) {
      try { value = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)); } catch { renamed('unreachable', 'request_refused', UNREACHABLE); }
    } else if (!type.startsWith('application/octet-stream') && status !== 429 && (status < 500 || status === 511)) {
      renamed('unreachable', status === 200 ? 'hosted_agent_failed' : status === 401 ? 'grant_revoked' : status === 402 ? 'payment_required' : 'request_refused', UNREACHABLE);
    }
    return {status, body: value, retryAfter: response.headers.get('Retry-After')};
  }

  function refused({status, body, retryAfter}) {
    const limit = body?.error?.code === 'E_LIMIT' ? {detail: {limit: body.error.details?.counter}} : {};
    if (status === 429) throw Object.assign(new Error('rate_limited'), {code: 'rate_limited', ...limit, ...(/^[0-9]+$/.test(retryAfter ?? '') ? {retryAfter: Number(retryAfter)} : {})});
    if (status >= 500 && !limit.detail) renamed('service_down', 'request_refused', DOWN);
    fail(status === 401 ? 'grant_revoked' : status === 402 ? 'payment_required' : 'request_refused', limit.detail);
  }
  const ok = result => {
    if (result.status !== 200) refused(result);
    if (result.body === null || typeof result.body !== 'object' || result.body instanceof Uint8Array) renamed('unreachable', 'hosted_agent_failed', UNREACHABLE);
    return result.body;
  };

  return {
    async startPairing(acct, dx, ds, ticket) {
      const result = await send('POST', '/pair', {body: {acct, ds, dx, ...(ticket ? {ticket} : {})}});
      if (result.status === 409 && result.body?.error?.details?.reason === 'ticket_used') fail('ticket_used');
      return ok(result);
    },
    async pairing(pid) {
      const result = await send('GET', `/pair/${pid}`);
      if (result.status === 404) fail('pairing_expired');
      return ok(result);
    },
    async token(keys, device) {
      const {nonce} = ok(await send('POST', '/auth/device/challenge', {body: {device}}));
      const {token, expires} = ok(await send('POST', '/auth/device', {body: {device, nonce, sig: await authProof(keys, nonce, device)}}));
      return {token, expires};
    },
    async projection(token, ws, gid, model) {
      const result = await send('GET', `/w/${ws}/grants/${gid}/proj`, {token, model});
      if (result.status === 404 && result.body?.error?.details?.kind === 'projection') fail('projection_unavailable');
      return result.status === 200 && result.body instanceof Uint8Array ? result.body : refused(result);
    },
    async exchange(token, ws, gid, after) {
      return ok(await send('GET', `/w/${ws}/grants/${gid}/xchg?after=${after}&limit=500`, {token}));
    },
    postExchange: async (token, ws, gid, envelopes) => ok(await send('POST', `/w/${ws}/grants/${gid}/xchg`, {token, body: {envelopes}})),
    async blob(token, ws, eid) {
      const result = await send('GET', `/w/${ws}/blobs/${eid}`, {token});
      if (result.status === 404) fail('image_unavailable');
      return result.status === 200 && result.body instanceof Uint8Array ? result.body : refused(result);
    },
    async checkIn(token, ws, gid) {
      const said = ok(await send('POST', `/w/${ws}/grants/${gid}/checkin`, {token}));
      if (typeof said.at !== 'string' || Number.isNaN(Date.parse(said.at))) renamed('unreachable', 'hosted_agent_failed', UNREACHABLE);
      return said;
    },
    leases: async (token, ws) => ok(await send('GET', `/w/${ws}/leases`, {token})).leases,
    async live(token, ws, {onState, onHeard, onClose, listen = false, gid}) {
      const url = new URL(`${origin}/v1/w/${ws}/live`);
      if (listen) url.searchParams.set('listen', '1');
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const s = await socket(String(url), {Authorization: `Bearer ${token}`}, gid).catch(async error => {
        if (error.code !== 'socket_refused') throw error;
        refused(await send('GET', `/w/${ws}/live${url.search}`, {token}));
      });
      s.addEventListener('message', event => {
        onHeard(String(event.data));
        let state;
        try { state = JSON.parse(String(event.data)); } catch { return; }
        if (Number.isSafeInteger(state?.proj) && Number.isSafeInteger(state?.xchg)) onState({proj: state.proj, xchg: state.xchg});
      });
      s.addEventListener('close', event => onClose(event.code));
      return {close: () => s.close(1000), ping: () => s.send('ping')};
    },
    async lease(token, ws, body) {
      const result = await send('POST', `/w/${ws}/leases`, {token, body});
      if (result.status === 409 && result.body?.error?.details?.reason === 'lease_held') return {held: true};
      return ok(result);
    },
  };
}
