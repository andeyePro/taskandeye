import{test}from'node:test';import assert from'node:assert/strict';import vm from'node:vm';import{webcrypto}from'node:crypto';
import{mkdtemp,readFile,rm,writeFile}from'node:fs/promises';import{tmpdir}from'node:os';import{join}from'node:path';import{build}from'esbuild';
import{releaseAssets}from'../scripts/release-assets.mjs';
const ORIGIN='https://example.test/',key=r=>new URL(typeof r==='string'?r:r.url,ORIGIN).href;
const pageCode=(await build({entryPoints:[new URL('../src/app/keep-build.ts',import.meta.url).pathname],bundle:true,write:false,format:'iife',globalName:'kept'})).outputFiles[0].text;
const beforeFix=await readFile(new URL('./fixtures/release-worker-before-20261227.js',import.meta.url),'utf8');
async function device(t){
 const stores=new Map(),releases={},asked=[],net={serve:'a',cut:false,slow:false,stall:null};let active=null;
 const cache=name=>{if(!stores.has(name))stores.set(name,new Map());const s=stores.get(name);return{put:async(r,v)=>{const bytes=await v.arrayBuffer();s.set(key(r),new Response(bytes,{status:v.status,headers:v.headers}));},match:async r=>s.get(key(r))?.clone(),delete:async r=>s.delete(key(r)),keys:async()=>[...s.keys()].map(url=>({url}))};};
 const caches={open:async name=>cache(name),keys:async()=>[...stores.keys()],delete:async name=>stores.delete(name),match:async r=>{for(const name of stores.keys()){const found=await cache(name).match(r);if(found)return found;}}};
 const fetch=async r=>{
  const url=new URL(key(r)),name=url.pathname==='/'?'index.html':url.pathname.slice(1);asked.push(name);
  if(net.cut)throw new TypeError('offline');
  if(net.slow&&name==='index.html'||net.stall?.test(name))return new Promise(()=>{});
  return new Response(await readFile(join(releases[net.serve].dir,name)),{headers:{'content-type':name.endsWith('.html')?'text/html':'application/octet-stream'}});
 };
 for(const name of ['a','b','c']){
  const dir=await mkdtemp(join(tmpdir(),'keep-build-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  for(const [file,bytes] of Object.entries({'index.html':'<link href="./app.css"><script src="./app.js"></script>','app.js':'app '+name,'app.css':'style','core.wasm':'core','manifest.webmanifest':'{}','icon.svg':'i','privacy.html':'privacy words'}))await writeFile(join(dir,file),bytes);
  await releaseAssets(dir);releases[name]={dir,html:await readFile(join(dir,'index.html'),'utf8'),sw:await readFile(join(dir,'sw.js'),'utf8')};
 }
 const which=text=>Object.keys(releases).find(name=>releases[name].html===text);
 const worker=(name,old=false)=>{
  const listeners={},lines=releases[name].sw.split('\n');
  vm.runInNewContext(old?lines.slice(0,2).join('\n')+'\n'+beforeFix:releases[name].sw,{URL,Response,crypto:webcrypto,Uint8Array,caches,fetch,setTimeout:run=>setTimeout(run,80),
   self:{registration:{scope:ORIGIN},location:{origin:ORIGIN.slice(0,-1)},clients:{claim(){}},skipWaiting(){},addEventListener(kind,fn){listeners[kind]=fn;}}});
  const send=async(kind,request)=>{let answer,wait;listeners[kind]({request,waitUntil(p){wait=p;},respondWith(p){answer=p;}});return request?answer:wait;};
  return{install:()=>send('install'),activate:async()=>{await send('activate');active=send;},start:async()=>{await send('install');await send('activate');active=send;}};
 };
 const get=url=>active?active('fetch',{url:ORIGIN+url,method:'GET',mode:'cors'}):fetch(ORIGIN+url);
 // Opens a page as a browser does: its document, then what it names; `lost`, and then the connection goes. `opens` false is a build that cannot read the tasks.
 const go=async({path='',opens=true,direct=false,lost=false}={})=>{
  const text=await(await(direct?fetch(ORIGIN+path):active('fetch',{url:ORIGIN+path,method:'GET',mode:'navigate'}))).text(),name=which(text);
  if(!name)return text;
  const src=/\.\/app\.js[^"]*/.exec(text)[0].replace('&amp;','&'),online=[];
  if(!direct)for(const url of [src.slice(2),/app\.css\?v=\w+/.exec(text)[0],'core.wasm?v='+src.slice(-64)])assert.equal((await get(url)).status,200,name+' '+url);
  const context={URL,Response,btoa,caches,location:{href:ORIGIN},document:{querySelector:()=>({getAttribute:()=>src})},navigator:{serviceWorker:{getRegistration:async()=>({active})}},addEventListener:(kind,fn)=>online.push(fn),
   fetch:(url,init)=>init?.integrity||direct?fetch(url):active('fetch',{url,method:'GET',mode:'cors'}).then(r=>r??fetch(url),()=>fetch(url))};
  vm.runInNewContext(pageCode+';globalThis.kept=kept',context);
  if(lost)net.cut=true;
  await(opens?context.kept.keepThisBuild():context.kept.forgetThisBuild());
  return Object.assign(new String(name),{online:async()=>{for(const fn of online.splice(0))fn();await new Promise(r=>setTimeout(r,50));},events:online});
 };
 const offline=async(name,what)=>{net.cut=true;assert.equal(String(await go({opens:false,path:'index.html'})),name,what);net.cut=false;};
 return{net,asked,stores,caches,worker,go,offline,releases};
}
// A build that opens is remembered, so `peek` looks without opening or failing.
const peek=async d=>{const kept=new Map([...d.stores].map(([n,s])=>[n,new Map(s)]));const name=String(await d.go());d.stores.clear();for(const [n,s] of kept)d.stores.set(n,s);return name;};

for(const old of [true,false])test(`a release that opened once opens again with a cut or slow connection, over ${old?'the worker devices have now':'the new worker'}`,async t=>{
 const d=await device(t);await d.worker('a',old).start();assert.equal(String(await d.go()),'a');
 d.net.serve='b';assert.equal(String(await d.go()),'b');
 d.net.cut=true;assert.equal(await peek(d),'b','cut');assert.equal(await d.go({path:'privacy.html'}),'privacy words');d.net.cut=false;
 d.net.slow=true;assert.equal(await peek(d),'b','slow');
});
test('half of a newer release never replaces the one that last opened, and never leaves the page waiting',async t=>{
 const d=await device(t);await d.worker('a').start();await d.go();d.net.serve='b';await d.go();
 d.net.serve='c';d.net.stall=/app\.js/;assert.equal(await peek(d),'b','the document came, its app did not');
 d.net.stall=null;d.net.cut=true;assert.equal(await peek(d),'b');
 d.net.cut=false;d.net.stall=null;const next=d.worker('c'),read=d.releases.c.dir;d.releases.c.dir='/nowhere';await assert.rejects(next.install());d.releases.c.dir=read;
 d.net.cut=true;assert.equal(await peek(d),'b');
});
test('a worker that finishes after a newer release opened does not bring its own older page back; one downloaded since does',async t=>{
 const d=await device(t);await d.worker('a').start();await d.go();
 d.net.serve='b';const b=d.worker('b');await b.install();
 d.net.serve='c';assert.equal(String(await d.go()),'c');await b.activate();
 d.net.cut=true;assert.equal(await peek(d),'c');d.net.cut=false;
 d.asked.length=0;const c=d.worker('c');await c.install();assert.deepEqual(d.asked.filter(n=>/app\.|core/.test(n)),[],'nothing its page already brought is downloaded again');await c.activate();
 d.net.cut=true;assert.equal(await peek(d),'c');
});
test('two tabs: the older one, late to be kept, does not replace the newer',async t=>{
 const d=await device(t);d.net.serve='c';await d.worker('c',true).start();
 d.net.serve='a';const older=await d.go({lost:true});assert.equal(String(older),'a');assert.equal(older.events.length,1,'it waits for the connection');
 d.net.cut=false;d.net.serve='b';await d.go();d.net.serve='a';await older.online();
 d.net.cut=true;assert.equal(await peek(d),'b');
});
test('a page whose connection goes as it opens is kept once the connection is back',async t=>{
 const d=await device(t);await d.worker('a',true).start();d.net.serve='b';const page=await d.go({lost:true});
 d.net.cut=false;await page.online();d.net.cut=true;assert.equal(await peek(d),'b');
});
test('a build that cannot open the tasks is not the one kept, and a page opened past the worker is',async t=>{
 const d=await device(t);await d.worker('a').start();await d.go();d.net.serve='b';await d.go();
 assert.equal(String(await d.go({opens:false})),'b');await d.offline('a','what could not open gives way to the worker’s own');
 assert.equal(String(await d.go({direct:true})),'b');d.net.cut=true;assert.equal(await peek(d),'b','a reload that skipped the worker');
});
test('with its pages evicted, the release opens from the network and is kept again',async t=>{
 const d=await device(t);await d.worker('a').start();await d.go();d.net.serve='b';await d.go();
 d.stores.clear();d.net.cut=true;await assert.rejects(d.go());
 d.net.cut=false;assert.equal(String(await d.go()),'b');d.net.cut=true;assert.equal(await peek(d),'b');
});
