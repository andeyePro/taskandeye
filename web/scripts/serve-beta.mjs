import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME = {html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',wasm:'application/wasm',webmanifest:'application/manifest+json',svg:'image/svg+xml',txt:'text/plain; charset=utf-8',gz:'application/gzip',json:'application/json'};

export function parseHeaders(text) {
  const rules = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { rules.push({pattern:line.trim(),headers:[]}); continue; }
    const at = line.indexOf(':');
    rules.at(-1)?.headers.push([line.slice(0,at).trim(),line.slice(at+1).trim()]);
  }
  return rules;
}
const matches = (pattern,path) => new RegExp('^'+pattern.split('*').map(part=>part.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$').test(path);

export async function serveBeta(directory, port = 0, onRequest = () => {}) {
  const root = resolve(directory);
  const rules = parseHeaders(await readFile(join(root,'_headers'),'utf8'));
  const server = http.createServer(async (req,res) => {
    onRequest(req);
    const path = new URL(req.url,'http://localhost').pathname, name = path.endsWith('/') ? path+'index.html' : path;
    const file = resolve(join(root,decodeURIComponent(name)));
    const headers = {};
    for (const rule of rules) if (matches(rule.pattern,path)) for (const [key,value] of rule.headers) headers[key] = value;
    let status = 200, body;
    try {
      if (!file.startsWith(root+sep) || req.method !== 'GET' && req.method !== 'HEAD') throw Error('refused');
      body = await readFile(file);
    } catch {
      status = 404; body = await readFile(join(root,'404.html'));
    }
    res.writeHead(status,{'Content-Type':MIME[(status===404?'404.html':file).split('.').pop()]??'application/octet-stream',...headers});
    res.end(req.method === 'HEAD' ? undefined : body);
  });
  await new Promise(done => server.listen(port,'127.0.0.1',done));
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [port = '4174', directory = fileURLToPath(new URL('../dist-beta/',import.meta.url))] = process.argv.slice(2);
  const server = await serveBeta(directory,Number(port));
  console.log(`Task&I beta preview: http://127.0.0.1:${server.address().port}/`);
}
