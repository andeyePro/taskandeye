import {spawn} from 'node:child_process';
import {envelopeVersion} from './keys.mjs';

export const LOOK_SECONDS = 90;
const quoted = text => `"${String(text).replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n')}"`;
export function curlFetch(url, {method = 'GET', headers = {}, body} = {}, run = spawn) {
  return new Promise((resolve, reject) => {
    const curl = run('curl', ['--config', '-'], {stdio: ['pipe', 'pipe', 'pipe']}), out = [], heads = [];
    curl.on('error', reject);
    curl.stdout.on('data', c => out.push(c));
    curl.stderr.on('data', c => heads.push(c));
    curl.on('close', code => {
      if (code !== 0) return reject(new Error('unreachable'));
      const [, code_, rows] = /^(\d{3})\n([\s\S]*)$/.exec(Buffer.concat(heads).toString('utf8')) ?? [], status = Number(code_), said = new Headers();
      if (!(status >= 200 && status <= 599)) return reject(new Error('unreachable'));
      try { for (const [name, values] of Object.entries(JSON.parse(rows))) if (!/^content-(?:encoding|length)$/i.test(name)) for (const value of values) said.append(name, value); } catch { return reject(new Error('unreachable')); }
      resolve(new Response([204, 205, 304].includes(status) ? null : Buffer.concat(out), {status, headers: said}));
    });
    curl.stdin.on('error', () => {});
    curl.stdin.end([`url = ${quoted(url)}`, `request = ${quoted(method)}`, 'silent', 'max-time = 20', 'write-out = "%{stderr}%{http_code}\\n%{header_json}"', ...Object.entries(headers).map(([k, v]) => `header = ${quoted(`${k}: ${v}`)}`), ...body === undefined ? [] : [`data-binary = ${quoted(body)}`]].join('\n') + '\n');
  });
}
export const lookingSocket = (fetch, every = 15_000) => async (url, headers, gid) => {
  const at = `${url.replace(/^ws/, 'http').replace(/\/live(?:\?.*)?$/, '')}/grants/${gid}/proj`;
  const version = async () => { const r = await fetch(at, {headers});if (r.status === 404) return 0;if (r.status !== 200) throw new Error('refused');return envelopeVersion(new Uint8Array(await r.arrayBuffer())); };
  const on = {message: [], close: []}, tell = (type, event) => { for (const f of on[type]) f(event); };
  let last = null, misses = 0, open = true;
  const look = async () => {
    if (!open) return;
    try { const ver = await version();misses = 0;if (open && ver !== last) { last = ver;tell('message', {data: JSON.stringify({proj: ver, xchg: 0})}); } } catch { if (++misses >= 5 && open) { open = false;clearInterval(timer);tell('close', {code: 1006}); } }
  };
  const timer = setInterval(look, every);
  setTimeout(look, 0);
  return {addEventListener: (type, f) => { on[type]?.push(f); }, close: () => { open = false;clearInterval(timer); }, send: text => { if (text === 'ping') setTimeout(() => { if (open) tell('message', {data: 'pong'}); }, 0); }};
};
export async function look(agent, seconds, now = Date.now) {
  for (const until = now() + seconds * 1000; ;) {
    const left = Math.ceil((until - now()) / 1000);
    if (left < 1) return {waiting: false};
    const {changed, projection_ver, exchange_head, ...news} = await agent.call({action: 'wait', timeout_s: left});
    if (Object.keys(news).length) return {waiting: true, ...news};
    if (!changed) return {waiting: false};
  }
}
