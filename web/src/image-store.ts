import{MAX_IMAGE_BYTES,fromBase64,referencedImages,toBase64,verifyImageBytes,type ImageBytes,type ImageType}from'./message-images';
import type{Workspace}from'./model';
type Stored={sha256:string;type:ImageType;data:ArrayBuffer;uploaded:string[]};
const DB='taskandeye-message-images-v1',STORE='images';
// One connection, dropped when another tab asks to upgrade, when the browser closes it, or when WebKit has lost it while hidden.
let opened:Promise<IDBDatabase>|null=null;
function db():Promise<IDBDatabase>{
 if(!opened){
  const opening:Promise<IDBDatabase>=new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'sha256'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);})
   .then(db=>{db.onversionchange=()=>{db.close();drop();};db.onclose=drop;return db;}),drop=()=>{if(opened===opening)opened=null;};
  opening.catch(drop);opened=opening;
 }
 return opened;
}
async function request<T>(mode:IDBTransactionMode,act:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 let t:IDBTransaction;
 try{t=(await db()).transaction(STORE,mode);}catch{opened=null;t=(await db()).transaction(STORE,mode);}
 const r=act(t.objectStore(STORE));
 return new Promise((resolve,reject)=>{t.oncomplete=()=>resolve(r.result);t.onerror=t.onabort=()=>reject(t.error??r.error);});
}
const record=(sha256:string)=>request<Stored|undefined>('readonly',s=>s.get(sha256));
export async function readImage(sha256:string):Promise<ImageBytes|null>{
 const r=await record(sha256);return r?{type:r.type,data:new Uint8Array(r.data)}:null;
}
export async function imagesHere():Promise<Set<string>>{return new Set((await request('readonly',s=>s.getAllKeys())).map(String));}
export async function saveImage(sha256:string,b:ImageBytes):Promise<void>{
 await verifyImageBytes(sha256,b);
 if(await record(sha256))return;
 await request('readwrite',s=>s.put({sha256,type:b.type,data:b.data.slice().buffer,uploaded:[]} satisfies Stored));
}
// Signing out (app/hosted.ts) leaves on this device only the images of what stays here.
export async function keepOnlyImages(keep:ReadonlySet<string>):Promise<void>{
 const gone=(await request('readonly',s=>s.getAllKeys())).filter(k=>!keep.has(String(k)));
 if(gone.length)await request('readwrite',s=>gone.map(k=>s.delete(k)).at(-1)!);
}
function headers(scope?:string,token?:string):Record<string,string>{return {'Content-Type':'application/json',...(scope?{'X-Taskandeye-Scope':scope}:{}),...(token?{Authorization:`Bearer ${token}`}:{})};}
const checked=new Map<string,number>(),confirmed=new Map<string,Set<string>>();
async function lacking(sha256:string[],key:string,scope:string|undefined,token:string,now:number):Promise<Set<string>>{
 const missing=new Set<string>();
 if(!sha256.length||now-(checked.get(key)??-Infinity)<60000)return missing;
 checked.set(key,now);
 for(let i=0;i<sha256.length;i+=1000){
  const response=await fetch('/api/images/missing',{method:'POST',credentials:'same-origin',headers:headers(scope,token),body:JSON.stringify({sha256:sha256.slice(i,i+1000)}),signal:AbortSignal.timeout(15000)}).catch(()=>null);
  const body=response?.ok?await response.json().catch(()=>null):null;
  if(!Array.isArray(body?.missing))break;
  for(const x of body.missing)if(typeof x==='string')missing.add(x);
 }
 return missing;
}
type ImageRemote={scope:string;missing(sha256s:string[]):Promise<Set<string>>;upload(sha256:string,b:ImageBytes):Promise<void>;fetch(sha256:string):Promise<ImageBytes|null>};
let remote:ImageRemote|null=null;
export function setImageRemote(r:ImageRemote|null):void{remote=r;}
export function askAboutImagesAgain():void{confirmed.clear();checked.clear();}
export async function uploadImages(w:Workspace,scope:string|undefined,token:string,now=Date.now()):Promise<void>{
 const key=scope??'token',held:Stored[]=[];
 for(const ref of referencedImages(w)){const r=await record(ref.sha256);if(r)held.push(r);}
 if(remote&&scope===remote.scope){
  const known=confirmed.get(key)??confirmed.set(key,new Set()).get(key)!,again=now-(checked.get(key)??-Infinity)>=60000;
  const asked=held.filter(r=>again||!known.has(r.sha256));
  if(!asked.length)return;
  const missing=new Set<string>();
  for(let i=0;i<asked.length;i+=1000)for(const sha of await remote.missing(asked.slice(i,i+1000).map(r=>r.sha256)))missing.add(sha);
  if(again)checked.set(key,now);
  for(const r of asked){if(missing.has(r.sha256))await remote.upload(r.sha256,{type:r.type,data:new Uint8Array(r.data)});known.add(r.sha256);}
  return;
 }
 const missing=await lacking(held.filter(r=>r.uploaded.includes(key)).map(r=>r.sha256),key,scope,token,now);
 for(const r of held){
  if(r.uploaded.includes(key)&&!missing.has(r.sha256))continue;
  const response=await fetch('/api/images/'+r.sha256,{method:'PUT',credentials:'same-origin',headers:headers(scope,token),body:JSON.stringify({type:r.type,data:toBase64(new Uint8Array(r.data))}),signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error('Image upload refused.');
  if(!r.uploaded.includes(key))await request('readwrite',s=>s.put({...r,uploaded:[...r.uploaded,key]}));
 }
}
export async function fetchImage(sha256:string,scope:string|undefined):Promise<ImageBytes|null>{
 if(remote&&scope===remote.scope){const b=await remote.fetch(sha256).catch(()=>null);if(b)try{await saveImage(sha256,b);}catch{return null;}return b;}
 const response=await fetch('/api/images/'+sha256,{credentials:'same-origin',headers:headers(scope),signal:AbortSignal.timeout(15000)}).catch(()=>null);
 if(!response?.ok)return null;
 const body=await response.json().catch(()=>null);
 if(!body||typeof body.data!=='string'||body.data.length>Math.ceil(MAX_IMAGE_BYTES/3)*4)return null;
 const b={type:body.type,data:fromBase64(body.data)};
 try{await saveImage(sha256,b);}catch{return null;}
 const key=scope??'token',r=await record(sha256);if(r&&!r.uploaded.includes(key))await request('readwrite',s=>s.put({...r,uploaded:[...r.uploaded,key]}));
 return b;
}
