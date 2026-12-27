import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, webcrypto } from 'node:crypto';
import vm from 'node:vm';
import { releaseAssets } from '../scripts/release-assets.mjs';

test('release hashes pin HTML assets and worker rejects mixed bytes before publishing its cache', async()=>{
  const directory=await mkdtemp(join(tmpdir(),'release-assets-'));
  try {
    const files={'index.html':'<link href="./app.css"><script src="./app.js"></script>','app.js':'application','app.css':'style','core.wasm':'core','manifest.webmanifest':'{}','icon.svg':'icon'};
    const prepare=async()=>{for(const [name,bytes] of Object.entries(files))await writeFile(join(directory,name),bytes);return releaseAssets(directory);};
    const first=await prepare(),html=await readFile(join(directory,'index.html'),'utf8');
    const hash=name=>createHash('sha256').update(files[name]).digest('hex');
    assert.ok(html.includes(`app.js?v=${hash('app.js')}&amp;core=${hash('core.wasm')}`));
    assert.ok(html.includes(`app.css?v=${hash('app.css')}`));
    assert.ok(html.includes(`integrity="sha256-${Buffer.from(hash('app.js'),'hex').toString('base64')}"`));
    assert.ok(html.includes(`integrity="sha256-${Buffer.from(hash('app.css'),'hex').toString('base64')}"`));
    assert.equal(await prepare(),first);
    files['core.wasm']='new core';assert.notEqual(await prepare(),first);
    const listeners={},stored=new Map();let mixed=true,skipped=false;
    vm.runInNewContext(await readFile(join(directory,'sw.js'),'utf8'),{
      URL,Response,crypto:webcrypto,Uint8Array,
      self:{registration:{scope:'https://example.test/'},location:{origin:'https://example.test'},clients:{claim(){}},skipWaiting(){skipped=true;},addEventListener(name,fn){listeners[name]=fn;}},
      caches:{async match(){},async keys(){return[];},async open(){return{async put(url,response){stored.set(url,await response.text());},async match(url){return stored.has(url)?new Response(stored.get(url)):undefined;}};}},
      async fetch(url){const name=new URL(typeof url==='string'?url:url.url).pathname.slice(1);return new Response(mixed&&name==='core.wasm'?'wrong bytes':await readFile(join(directory,name)));}
    });
    let work;listeners.install({waitUntil(p){work=p;}});
    await assert.rejects(work,/Asset changed/);assert.equal(stored.size,0);assert.equal(skipped,false);
    mixed=false;listeners.install({waitUntil(p){work=p;}});await work;assert.equal(stored.size,7);assert.equal(skipped,true);
    let response;listeners.fetch({waitUntil(){},request:{url:`https://example.test/core.wasm?v=${'0'.repeat(64)}`,method:'GET'},respondWith(p){response=p;}});
    assert.equal((await response).status,503);
    for(const pathname of ['/api/private','/auth/session'])listeners.fetch({waitUntil(){},request:{url:'https://example.test'+pathname,method:'GET'},respondWith(){assert.fail('intercepted account request');}});
  } finally {await rm(directory,{recursive:true,force:true});}
});

test('the worker keeps the previous release cache, deletes older ones and serves the beta privacy page offline', async()=>{
  const directory=await mkdtemp(join(tmpdir(),'release-assets-'));
  try {
    const files={'index.html':'<link href="./app.css"><script src="./app.js"></script>','app.js':'a','app.css':'c','core.wasm':'w','manifest.webmanifest':'{}','icon.svg':'i','privacy.html':'privacy words','beta-page.css':'p'};
    for(const [name,bytes] of Object.entries(files))await writeFile(join(directory,name),bytes);
    const cache=await releaseAssets(directory),listeners={},stores=new Map([['taskandeye-release-oldest',new Map()],['unrelated-cache',new Map()],['taskandeye-release-previous',new Map()]]);
    vm.runInNewContext(await readFile(join(directory,'sw.js'),'utf8'),{
      URL,Response,crypto:webcrypto,Uint8Array,setTimeout(){},
      self:{registration:{scope:'https://example.test/'},location:{origin:'https://example.test'},clients:{claim(){}},skipWaiting(){},addEventListener(name,fn){listeners[name]=fn;}},
      caches:{async match(){},async keys(){return[...stores.keys()];},async delete(name){return stores.delete(name);},async open(name){if(!stores.has(name))stores.set(name,new Map());const s=stores.get(name);return{async put(url,response){s.set(url,await response.text());},async match(url){url=typeof url==='string'?url:url.url;return s.has(url)?new Response(s.get(url)):undefined;}};}},
      async fetch(url){if(typeof url!=='string'&&url.mode==='navigate')throw new TypeError('offline');const name=new URL(typeof url==='string'?url:url.url).pathname.slice(1);return new Response(await readFile(join(directory,name)));}
    });
    let work;listeners.install({waitUntil(p){work=p;}});await work;
    assert.equal(stores.get(cache).get('https://example.test/privacy.html'),'privacy words');
    listeners.activate({waitUntil(p){work=p;}});await work;
    assert.deepEqual([...stores.keys()],['unrelated-cache','taskandeye-release-previous',cache]);
    let response;listeners.fetch({waitUntil(){},request:{url:'https://example.test/privacy.html',method:'GET',mode:'navigate'},respondWith(p){response=p;}});
    assert.equal(await (await response).text(),'privacy words');
    listeners.fetch({waitUntil(){},request:{url:'https://example.test/some/route',method:'GET',mode:'navigate'},respondWith(p){response=p;}});
    assert.match(await (await response).text(),/app\.js\?v=/);
  } finally {await rm(directory,{recursive:true,force:true});}
});

test('a navigation the network never answers opens the cached release, as in a train tunnel', async()=>{
  const directory=await mkdtemp(join(tmpdir(),'release-assets-'));
  try {
    const files={'index.html':'<link href="./app.css"><script src="./app.js"></script>','app.js':'a','app.css':'c','core.wasm':'w','manifest.webmanifest':'{}','icon.svg':'i'};
    for(const [name,bytes] of Object.entries(files))await writeFile(join(directory,name),bytes);
    await releaseAssets(directory);
    const listeners={},stored=new Map(),delays=[];
    vm.runInNewContext(await readFile(join(directory,'sw.js'),'utf8'),{
      URL,Response,crypto:webcrypto,Uint8Array,setTimeout:(run,ms)=>{delays.push(ms);setTimeout(run,0);},
      self:{registration:{scope:'https://example.test/'},location:{origin:'https://example.test'},clients:{claim(){}},skipWaiting(){},addEventListener(name,fn){listeners[name]=fn;}},
      caches:{async match(){},async keys(){return[];},async open(){return{async put(url,response){stored.set(url,await response.text());},async match(url){return stored.has(url)?new Response(stored.get(url)):undefined;}};}},
      async fetch(url){if(typeof url!=='string'&&url.mode==='navigate')return new Promise(()=>{});return new Response(await readFile(join(directory,new URL(typeof url==='string'?url:url.url).pathname.slice(1))));}
    });
    let work;listeners.install({waitUntil(p){work=p;}});await work;
    let response;listeners.fetch({waitUntil(){},request:{url:'https://example.test/',method:'GET',mode:'navigate'},respondWith(p){response=p;}});
    const opened=await Promise.race([response,new Promise(resolve=>setTimeout(()=>resolve('still waiting'),500))]);
    assert.notEqual(opened,'still waiting');
    assert.match(await opened.text(),/app\.js\?v=/);
    assert.deepEqual(delays,[4000]);
  } finally {await rm(directory,{recursive:true,force:true});}
});

test('a navigation the service answers with a server error opens the cached release instead; other answers, and a Wi-Fi login page (511), pass through', async()=>{
  const directory=await mkdtemp(join(tmpdir(),'release-assets-'));
  try {
    const files={'index.html':'<link href="./app.css"><script src="./app.js"></script>','app.js':'a','app.css':'c','core.wasm':'w','manifest.webmanifest':'{}','icon.svg':'i'};
    for(const [name,bytes] of Object.entries(files))await writeFile(join(directory,name),bytes);
    await releaseAssets(directory);
    const listeners={},stored=new Map();let answer;
    vm.runInNewContext(await readFile(join(directory,'sw.js'),'utf8'),{
      URL,Response,crypto:webcrypto,Uint8Array,setTimeout(){},
      self:{registration:{scope:'https://example.test/'},location:{origin:'https://example.test'},clients:{claim(){}},skipWaiting(){},addEventListener(name,fn){listeners[name]=fn;}},
      caches:{async match(){},async keys(){return[];},async open(){return{async put(url,response){stored.set(url,await response.text());},async match(url){return stored.has(url)?new Response(stored.get(url)):undefined;}};}},
      async fetch(url){if(typeof url!=='string'&&url.mode==='navigate')return answer();return new Response(await readFile(join(directory,new URL(typeof url==='string'?url:url.url).pathname.slice(1))));}
    });
    let work;listeners.install({waitUntil(p){work=p;}});await work;
    const open=async()=>{let response;listeners.fetch({waitUntil(){},request:{url:'https://example.test/',method:'GET',mode:'navigate'},respondWith(p){response=p;}});return response;};
    for(const status of[500,502,503]){answer=()=>new Response('Invented error page',{status});const opened=await open();assert.equal(opened.status,200,String(status));assert.match(await opened.text(),/app\.js\?v=/);}
    answer=()=>new Response('fresh',{status:200});assert.equal(await (await open()).text(),'fresh');
    answer=()=>new Response('missing',{status:404});assert.equal((await open()).status,404);
    answer=()=>new Response('Sign in to the Wi-Fi',{status:511});assert.equal(await (await open()).text(),'Sign in to the Wi-Fi');
  } finally {await rm(directory,{recursive:true,force:true});}
});

test('a host that redirects /index.html still leaves a cached page a navigation can open, and replaces a redirected entry', async()=>{
  const directory=await mkdtemp(join(tmpdir(),'release-assets-'));
  try {
    const files={'index.html':'<link href="./app.css"><script src="./app.js"></script>','app.js':'a','app.css':'c','core.wasm':'w','manifest.webmanifest':'{}','icon.svg':'i','privacy.html':'privacy words','beta-page.css':'p'};
    for(const [name,bytes] of Object.entries(files))await writeFile(join(directory,name),bytes);
    const cache=await releaseAssets(directory),listeners={},redirected=body=>Object.defineProperty(new Response(body),'redirected',{value:true});
    const stored=new Map([['https://example.test/index.html',redirected('stale')]]);
    vm.runInNewContext(await readFile(join(directory,'sw.js'),'utf8'),{
      URL,Response,crypto:webcrypto,Uint8Array,setTimeout(){},
      self:{registration:{scope:'https://example.test/'},location:{origin:'https://example.test'},clients:{claim(){}},skipWaiting(){},addEventListener(name,fn){listeners[name]=fn;}},
      caches:{async match(){},async keys(){return[cache];},async open(){return{async put(url,response){stored.set(url,response);},async match(url){return stored.get(typeof url==='string'?url:url.url)?.clone();}};}},
      async fetch(url){if(typeof url!=='string'&&url.mode==='navigate')throw new TypeError('offline');return redirected(await readFile(join(directory,new URL(typeof url==='string'?url:url.url).pathname.slice(1))));}
    });
    let work;listeners.install({waitUntil(p){work=p;}});await work;
    assert.equal(stored.size,9);
    for(const [url,response] of stored)assert.equal(response.redirected,false,url);
    let response;listeners.fetch({waitUntil(){},request:{url:'https://example.test/',method:'GET',mode:'navigate'},respondWith(p){response=p;}});
    const opened=await response;
    assert.equal(opened.redirected,false);assert.match(await opened.text(),/app\.js\?v=/);
  } finally {await rm(directory,{recursive:true,force:true});}
});
