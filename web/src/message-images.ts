const IMAGE_TYPES=['image/png','image/jpeg','image/webp','image/gif'] as const;
export type ImageType=typeof IMAGE_TYPES[number];
export type MessageImage={sha256:string;type:ImageType;bytes:number;width:number;height:number};
export type ImageBytes={type:ImageType;data:Uint8Array};
export const MAX_IMAGE_BYTES=1024*1024,MAX_IMAGE_SIDE=2000,MAX_MESSAGE_IMAGES=10;
const SHA256=/^[0-9a-f]{64}$/,imageType=(t:unknown):t is ImageType=>(IMAGE_TYPES as readonly unknown[]).includes(t);
const side=(n:unknown)=>Number.isSafeInteger(n)&&(n as number)>=1&&(n as number)<=MAX_IMAGE_SIDE;
export function validateMessageImages(list:unknown):void{
 if(list===undefined)return;
 if(!Array.isArray(list)||!list.length||list.length>MAX_MESSAGE_IMAGES)throw new Error('Invalid message images.');
 const seen=new Set<string>();
 for(const i of list){
  if(!i||typeof i!=='object'||Object.keys(i).sort().join()!=='bytes,height,sha256,type,width'||typeof i.sha256!=='string'||!SHA256.test(i.sha256)||seen.has(i.sha256)||!imageType(i.type)||!Number.isSafeInteger(i.bytes)||i.bytes<1||i.bytes>MAX_IMAGE_BYTES||!side(i.width)||!side(i.height))throw new Error('Invalid message image. Nothing has been replaced.');
  seen.add(i.sha256);
 }
}
// The type is read from the bytes, never from the clipboard's or a backup's claim.
export function sniffImageType(b:Uint8Array):ImageType|null{
 const at=(o:number,s:number[])=>s.every((v,i)=>b[o+i]===v);
 if(at(0,[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))return 'image/png';
 if(at(0,[0xff,0xd8,0xff]))return 'image/jpeg';
 if(at(0,[0x47,0x49,0x46,0x38]))return 'image/gif';
 if(at(0,[0x52,0x49,0x46,0x46])&&at(8,[0x57,0x45,0x42,0x50]))return 'image/webp';
 return null;
}
// Pixel size from the header alone, so a huge photo can be shrunk while it is decoded; null when it cannot be read.
export function imageSize(b:Uint8Array):{width:number;height:number}|null{
 const be=(o:number,n:number)=>{let v=0;for(let i=0;i<n;i++)v=v*256+(b[o+i]??NaN);return v;},le=(o:number,n:number)=>{let v=0;for(let i=n-1;i>=0;i--)v=v*256+(b[o+i]??NaN);return v;};
 const size=(width:number,height:number)=>width>0&&height>0?{width,height}:null,type=sniffImageType(b);
 if(type==='image/png')return size(be(16,4),be(20,4));
 if(type==='image/gif')return size(le(6,2),le(8,2));
 if(type==='image/webp'){
  const kind=String.fromCharCode(...b.subarray(12,16));
  if(kind==='VP8X')return size(le(24,3)+1,le(27,3)+1);
  if(kind==='VP8L'){const v=le(21,4);return Number.isNaN(v)?null:size((v&0x3fff)+1,((v>>14)&0x3fff)+1);}
  return kind==='VP8 '?size(le(26,2)&0x3fff,le(28,2)&0x3fff):null;
 }
 if(type!=='image/jpeg')return null;
 for(let p=2;p+4<=b.length;){
  if(b[p]!==0xff){p++;continue;}
  const m=b[p+1];
  if(m===0xff){p++;continue;}
  if(m>=0xc0&&m<=0xcf&&m!==0xc4&&m!==0xc8&&m!==0xcc)return size(be(p+7,2),be(p+5,2));
  p+=m===0x01||m>=0xd0&&m<=0xd8?2:2+be(p+2,2);
 }
 return null;
}
export async function sha256Hex(b:Uint8Array):Promise<string>{
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b as BufferSource)),x=>x.toString(16).padStart(2,'0')).join('');
}
// Bytes are accepted only if their hash, sniffed type and size match what the reference claims.
export async function verifyImageBytes(sha256:string,b:ImageBytes):Promise<void>{
 if(!(b.data instanceof Uint8Array)||!b.data.length||b.data.length>MAX_IMAGE_BYTES||sniffImageType(b.data)!==b.type||await sha256Hex(b.data)!==sha256)throw new Error('Image bytes do not match their reference. Nothing has been replaced.');
}
export function toBase64(b:Uint8Array):string{let s='';for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode(...b.subarray(i,i+0x8000));return btoa(s);}
export function fromBase64(s:string):Uint8Array{if(typeof s!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))throw new Error('Invalid image data.');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
type Refs={messages?:{images?:MessageImage[]}[];drafts?:{images?:MessageImage[]}[]};
export function referencedImages(w:Refs):MessageImage[]{
 const all=new Map<string,MessageImage>();
 for(const x of [...(w.messages??[]),...(w.drafts??[])])for(const i of x.images??[])all.set(i.sha256,i);
 return [...all.values()];
}
// Image bytes embedded in a backup or archive, keyed by SHA-256; images this device lacks are left out.
export type EmbeddedImages=Record<string,{type:ImageType;data:string}>;
async function embedImages(refs:MessageImage[],read:(sha256:string)=>Promise<ImageBytes|null>):Promise<EmbeddedImages>{
 const images:EmbeddedImages={};
 for(const r of refs){if(Object.hasOwn(images,r.sha256))continue;const b=await read(r.sha256);if(b)images[r.sha256]={type:b.type,data:toBase64(b.data)};}
 return images;
}
// Every embedded image is verified against its SHA-256 before any of them is kept.
export async function embeddedImages(input:unknown,refused:string):Promise<Map<string,ImageBytes>>{
 if(!input||typeof input!=='object'||Array.isArray(input))throw new Error(refused);
 const images=new Map<string,ImageBytes>();
 for(const[sha256,v]of Object.entries(input as EmbeddedImages)){
  if(!SHA256.test(sha256)||!v||!imageType(v.type))throw new Error(refused);
  const b={type:v.type,data:fromBase64(v.data)};await verifyImageBytes(sha256,b);images.set(sha256,b);
 }
 return images;
}
// A backup of a workspace that references images carries their bytes; one without stays a plain workspace.
export const BACKUP_FORMAT='taskandeye-web-backup';
type ImageBackup={format:typeof BACKUP_FORMAT;version:1;workspace:unknown;images:EmbeddedImages};
export async function packImageBackup(w:Refs,read:(sha256:string)=>Promise<ImageBytes|null>):Promise<unknown>{
 const refs=referencedImages(w);if(!refs.length)return w;
 return {format:BACKUP_FORMAT,version:1,workspace:w,images:await embedImages(refs,read)} satisfies ImageBackup;
}
export async function unpackImageBackup(input:unknown):Promise<{workspace:unknown;images:Map<string,ImageBytes>}>{
 const e=input as Partial<ImageBackup>|null;
 if(!e||typeof e!=='object'||e.format!==BACKUP_FORMAT)return {workspace:input,images:new Map()};
 if(e.version!==1||Object.keys(e).sort().join()!=='format,images,version,workspace'||!e.images||typeof e.images!=='object'||Array.isArray(e.images))throw new Error('This backup needs a newer build. Nothing was imported.');
 return {workspace:e.workspace,images:await embeddedImages(e.images,'Invalid image in backup. Nothing was imported.')};
}
// A folder backup chain keeps each referenced image as its own file beside the workspace files, so the chain's
// workspace files stay exactly what they are without images.
export const IMAGE_FILE_FORMAT='taskandeye-message-image';
type ImageFile={format:typeof IMAGE_FILE_FORMAT;version:1;sha256:string;type:ImageType;data:string};
export const imageFile=(sha256:string,b:ImageBytes):ImageFile=>({format:IMAGE_FILE_FORMAT,version:1,sha256,type:b.type,data:toBase64(b.data)});
export async function readImageFile(input:unknown):Promise<[string,ImageBytes]>{
 const f=input as Partial<ImageFile>|null,refused='Invalid image file in the backup chain. Nothing was restored.';
 if(!f||typeof f!=='object'||f.format!==IMAGE_FILE_FORMAT||f.version!==1||Object.keys(f).sort().join()!=='data,format,sha256,type,version'||typeof f.sha256!=='string'||!SHA256.test(f.sha256)||!imageType(f.type)||typeof f.data!=='string')throw new Error(refused);
 const b={type:f.type,data:fromBase64(f.data)};
 try{await verifyImageBytes(f.sha256,b);}catch{throw new Error(refused);}
 return [f.sha256,b];
}
// An images bundle holds image bytes and nothing else, so a backup's workspace file stays small. A set of images
// is split over as many bundle files as keep each under IMAGE_BUNDLE_BYTES of text; each image is in one only.
export const IMAGE_BUNDLE_FORMAT='taskandeye-image-bundle';
export const IMAGE_BUNDLE_BYTES=32*1024*1024;
type ImageBundle={format:typeof IMAGE_BUNDLE_FORMAT;version:1;images:EmbeddedImages};
export const imageBundle=(images:EmbeddedImages):ImageBundle=>({format:IMAGE_BUNDLE_FORMAT,version:1,images});
export async function readImageBundle(input:unknown):Promise<Map<string,ImageBytes>>{
 const b=input as Partial<ImageBundle>|null;
 if(!b||typeof b!=='object'||b.format!==IMAGE_BUNDLE_FORMAT||b.version!==1||Object.keys(b).sort().join()!=='format,images,version')throw new Error('Invalid images file. Nothing was restored.');
 return embeddedImages(b.images,'Invalid images file. Nothing was restored.');
}
// Calls `emit` once per full part, so the caller keeps one part in memory at a time. Images the device lacks, or
// listed in `skip`, are left out; the hashes of those written are returned.
export async function splitImages(refs:MessageImage[],read:(sha256:string)=>Promise<ImageBytes|null>,skip:ReadonlySet<string>,emit:(images:EmbeddedImages)=>Promise<void>):Promise<string[]>{
 const written:string[]=[];let part:EmbeddedImages={},size=0,held:string[]=[];
 const flush=async()=>{if(!held.length)return;await emit(part);written.push(...held);part={};size=0;held=[];};
 for(const r of refs){
  if(skip.has(r.sha256))continue;const b=await read(r.sha256);if(!b)continue;
  await verifyImageBytes(r.sha256,b);
  const data=toBase64(b.data);if(size+data.length>IMAGE_BUNDLE_BYTES)await flush();
  part[r.sha256]={type:b.type,data};held.push(r.sha256);size+=data.length+100;
 }
 await flush();return written;
}
