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
async function verified(response,hash){
  if(!response.ok)throw new Error('Asset unavailable');
  const bytes=await response.clone().arrayBuffer();
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(actual!==hash)throw new Error('Asset changed');
  return response;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const entries=await Promise.all(Object.entries(ASSETS).map(async([path,hash])=>[absolute(path),await verified(await fetch(absolute(path),{cache:'no-store'}),hash)]));
  const cache=await caches.open(CACHE);
  // A host that redirects /index.html to / hands back a redirected response, which a navigation refuses: store the bytes afresh.
  await Promise.all(entries.map(async([url,response])=>cache.put(url,new Response(await response.arrayBuffer(),{status:response.status,statusText:response.statusText,headers:response.headers}))));
  await self.skipWaiting();
})()));
// Keep this release and the one before it, which tabs opened before the update may still use; delete older ones.
// CacheStorage lists caches in the order they were created.
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const older=(await caches.keys()).filter(name=>name!==CACHE&&name.startsWith('taskandeye-release-'));
  await Promise.all(older.slice(0,-1).map(name=>caches.delete(name)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.startsWith('/auth/'))return;
  if(event.request.mode==='navigate'){
    // A network that answers nothing (a train tunnel, one bar) would hold the page blank: after 4 s this release opens.
    // A server error page opens this release too; any other answer, a redirect included, passes through, and so does a
    // 511 from a network that answers with its own login page (one that breaks TLS fails, and this release opens).
    const cached=async()=>{const cache=await caches.open(CACHE);return (await cache.match(url.origin+url.pathname))??cache.match(absolute('./index.html'));};
    const network=fetch(event.request,{cache:'no-store'});
    event.respondWith(Promise.race([network,new Promise(resolve=>setTimeout(resolve,4000))]).then(async response=>response&&(response.status<500||response.status===511)?response:await cached()??response??network).catch(cached));
    return;
  }
  const version=url.searchParams.get('v');
  if(version&&/\\/(app\\.js|app\\.css|core\\.wasm)$/.test(url.pathname)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      const cached=await cache.match(event.request);
      if(cached)return cached;
      for(const name of await caches.keys()){
        if(name===CACHE||!name.startsWith('taskandeye-release-'))continue;
        const previous=await (await caches.open(name)).match(event.request);
        if(previous)return previous;
      }
      try{
        if(!/^[a-f0-9]{64}$/.test(version))throw new Error('Invalid asset version');
        const response=await verified(await fetch(event.request),version);
        await cache.put(event.request,response.clone());
        return response;
      }catch{return new Response('',{status:503});}
    })());
    return;
  }
  if(Object.keys(ASSETS).some(path=>absolute(path)===url.href)){
    event.respondWith(caches.open(CACHE).then(cache=>cache.match(event.request)));
  }
});
`);
  return cache;
}
