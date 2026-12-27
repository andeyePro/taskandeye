import { access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export async function releaseAssets(directory) {
  const names = ['app.js','app.css','core.wasm','manifest.webmanifest','icon.svg'];
  const hashes = Object.fromEntries(await Promise.all(names.map(async name => [name,digest(await readFile(join(directory,name)))])));
  let html = await readFile(join(directory,'index.html'),'utf8');
  const integrity = name => `sha256-${Buffer.from(hashes[name],'hex').toString('base64')}`;
  html = html.replace('./app.js"', `./app.js?v=${hashes['app.js']}&amp;core=${hashes['core.wasm']}" integrity="${integrity('app.js')}"`)
    .replace('./app.css"', `./app.css?v=${hashes['app.css']}" integrity="${integrity('app.css')}"`);
  await writeFile(join(directory,'index.html'),html);
  const assets = {
    './index.html':digest(html),
    [`./app.js?v=${hashes['app.js']}&core=${hashes['core.wasm']}`]:hashes['app.js'],
    [`./app.css?v=${hashes['app.css']}`]:hashes['app.css'],
    [`./core.wasm?v=${hashes['core.wasm']}`]:hashes['core.wasm'],
    './manifest.webmanifest':hashes['manifest.webmanifest'], './icon.svg':hashes['icon.svg']
  };
  // The beta's privacy statement opens offline too, and Help answers there.
  for (const name of ['help-index.json','privacy.html','beta-page.css']) if (await access(join(directory,name)).then(()=>true,()=>false)) assets['./'+name]=digest(await readFile(join(directory,name)));
  const cache = `taskandeye-release-${digest(JSON.stringify(assets))}`;
  await writeFile(join(directory,'sw.js'),`const CACHE=${JSON.stringify(cache)};
const ASSETS=${JSON.stringify(assets)};
const absolute=path=>new URL(path,self.registration.scope).href;
const fresh=async response=>new Response(await response.arrayBuffer(),{status:response.status,statusText:response.statusText,headers:response.headers});
async function verified(response,hash){
  if(!response.ok)throw new Error('Asset unavailable');
  const bytes=await response.clone().arrayBuffer();
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(actual!==hash)throw new Error('Asset changed');
  return response;
}
// The page of the release that last opened the tasks here, kept by that page (src/app/keep-build.ts). It opens when there is no
// connection, before this worker's own, which can be older: a page from the network can be a newer release than this worker,
// whose successor may not finish installing. BEFORE is that page as it was when this worker began to install.
const OPENED='taskandeye-opened',PAGE=absolute('./index.html?opened'),BEFORE=absolute('./index.html?opened-before');
const openedPage=async()=>await (await caches.match(PAGE))?.text()??'';
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const before=await openedPage();
  // What a page of this release already brought here is not downloaded again: on a poor connection that is most of the update.
  const entries=await Promise.all(Object.entries(ASSETS).map(async([path,hash])=>[absolute(path),await verified((path.includes('?v=')&&await caches.match(absolute(path)))||await fetch(absolute(path),{cache:'no-store'}),hash)]));
  const cache=await caches.open(CACHE);
  await cache.put(BEFORE,new Response(before));
  // A host that redirects /index.html to / hands back a redirected response, which a navigation refuses: store the bytes afresh.
  await Promise.all(entries.map(async([url,response])=>cache.put(url,await fresh(response))));
  await self.skipWaiting();
})()));
// Keep this release and the one before it, which tabs opened before the update may still use; delete older ones.
// CacheStorage lists caches in the order they were created.
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const older=(await caches.keys()).filter(name=>name!==CACHE&&name.startsWith('taskandeye-release-'));
  await Promise.all(older.slice(0,-1).map(name=>caches.delete(name)));
  // Downloaded after that page last opened, this release is the newer. One that opened meanwhile may be newer still: it stays.
  const last=await openedPage();
  if(last&&last===await (await (await caches.open(CACHE)).match(BEFORE))?.text())await (await caches.open(OPENED)).delete(PAGE);
  await self.clients.claim();
})()));
const needs=html=>{
  const app=/app\\.js\\?v=([a-f0-9]{64})&amp;core=([a-f0-9]{64})/.exec(html),css=/app\\.css\\?v=[a-f0-9]{64}/.exec(html);
  return app&&css?{app:app[1],urls:[app[0].replace('&amp;','&'),css[0],'core.wasm?v='+app[2]].map(name=>absolute('./'+name))}:null;
};
async function opened(){
  const page=await caches.match(PAGE);
  if(!page)return;
  for(const url of needs(await page.clone().text()).urls)if(!await caches.match(url))return;
  return page;
}
async function asset(url){
  const cache=await caches.open(CACHE),kept=await cache.match(url)??await caches.match(url),version=new URL(url).searchParams.get('v');
  if(kept)return kept;
  if(!/^[a-f0-9]{64}$/.test(version))throw new Error('Invalid asset version');
  const response=await verified(await fetch(url),version);
  await cache.put(url,response.clone()).catch(()=>{});
  return response;
}
// A page from the network counts as here once all it needs is here: its few lines can come through a connection too weak for the
// rest. It is set aside for keep-build.ts, which keeps it if it opens the tasks. Nothing for a server error.
async function arrive(network){
  const response=await network;
  if(response.status>=500&&response.status!==511)return;
  const page=response.ok&&/html/.test(response.headers.get('content-type'))&&needs(await response.clone().text());
  if(page){
    await fresh(response.clone()).then(async copy=>(await caches.open(OPENED)).put(absolute('./index.html?page='+page.app),copy)).catch(()=>{});
    await Promise.all(page.urls.map(asset));
  }
  return response;
}
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.startsWith('/auth/'))return;
  if(event.request.mode==='navigate'){
    // A network that answers nothing (a train tunnel, one bar) would hold the page blank: after 4 s the release kept here opens,
    // and what is still on its way is kept for the next opening.
    // A server error page opens this release too; any other answer, a redirect included, passes through, and so does a
    // 511 from a network that answers with its own login page (one that breaks TLS fails, and this release opens).
    const cached=async()=>{const cache=await caches.open(CACHE),index=absolute('./index.html'),path=url.origin+url.pathname;return (path!==index&&await cache.match(path))||await opened()||cache.match(index);};
    const network=fetch(event.request,{cache:'no-store'});
    const arrived=arrive(network);
    event.waitUntil(arrived.catch(()=>{}));
    event.respondWith(Promise.race([arrived,new Promise(resolve=>setTimeout(resolve,4000))]).catch(()=>{}).then(async response=>response??await cached()??network));
    return;
  }
  if(url.searchParams.get('v')&&/\\/(app\\.js|app\\.css|core\\.wasm)$/.test(url.pathname)){
    event.respondWith(asset(url.href).catch(()=>new Response('',{status:503})));
    return;
  }
  if(Object.keys(ASSETS).some(path=>absolute(path)===url.href)){
    event.respondWith(caches.open(CACHE).then(cache=>cache.match(event.request)));
  }
});
`);
  return cache;
}
