const OPENED='taskandeye-opened',at=(name:string):string=>new URL('./'+name,location.href).href;
const words=async(page?:Response):Promise<string>=>await page?.clone().text()??'';
const thisApp=():string=>document.querySelector('script[src*="app.js?v="]')?.getAttribute('src')?.slice(2)??'';
const isThis=(text:string):boolean=>!!thisApp()&&text.includes(thisApp().replace('&','&amp;'));
const lastOpened=async():Promise<string>=>words(await caches.match(at('index.html?opened')));

export async function keepThisBuild(last?:string):Promise<void>{
 try{
  const app=thisApp();if(!app||!(await navigator.serviceWorker?.getRegistration())?.active)return;
  last??=await lastOpened();
  let page:Response|undefined;const before:Cache[]=[];
  for(const name of await caches.keys()){
   if(!name.startsWith('taskandeye-release-'))continue;
   const cache=await caches.open(name),index=await cache.match(at('index.html'));
   if(isThis(await words(index)))page??=index;
   else if(index&&!await cache.match(at('index.html?opened-before')))before.push(cache);
  }
  if(isThis(last)&&!before.length)return;
  page??=await caches.match(at('index.html?page='+/v=(\w+)/.exec(app)![1]));
  page??=await fetch(at('index.html?now'),{cache:'no-store'});
  const text=await words(page),css=/app\.css\?v=[a-f0-9]{64}/.exec(text)?.[0];
  if(!page.ok||!isThis(text)||!css)return;
  const opened=await caches.open(OPENED);
  const needed=[app,css,'core.wasm?v='+app.slice(-64)];
  for(const name of needed){
   if(await caches.match(at(name)))continue;
   const hash=/v=(\w+)/.exec(name)![1]!.replace(/../g,pair=>String.fromCharCode(parseInt(pair,16)));
   await (before[0]??opened).put(at(name),await fetch(at(name),{integrity:'sha256-'+btoa(hash)}));
  }
  // Another tab opened another release meanwhile: that one stays.
  if(await lastOpened()!==last)return;
  const copy=async():Promise<Response>=>new Response(await page!.clone().arrayBuffer(),{status:page!.status,headers:page!.headers});
  await opened.put(at('index.html?opened'),await copy());
  for(const cache of before)await cache.put(at('index.html'),await copy());
  // What only another release used goes.
  for(const request of await opened.keys())if(!['index.html?opened',...needed].some(name=>at(name)===request.url))await opened.delete(request);
 }catch{addEventListener('online',()=>void keepThisBuild(last),{once:true});}
}
export async function forgetThisBuild():Promise<void>{
 try{if(isThis(await lastOpened()))await (await caches.open(OPENED)).delete(at('index.html?opened'));}catch{/* No storage for pages here. */}
}
