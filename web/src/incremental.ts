import { validate, timestamp, type Workspace } from './model';
import { BackupFileError, INCREMENT_FORMAT, backup, encodeBackup, decodeBackup, partialBackup, MAX_BACKUP_BYTES } from './storage';
import { BACKUP_FORMAT, IMAGE_BUNDLE_FORMAT, IMAGE_FILE_FORMAT, imageBundle, readImageBundle, readImageFile, referencedImages, splitImages, unpackImageBackup, type ImageBytes } from './message-images';
import { readImage, saveImage } from './image-store';
type Delta = {format:typeof INCREMENT_FORMAT;version:1;baseDigest:string;previousDigest:string;fromDigest:string;toDigest:string;createdAt:number;prefix:number;removed:number;insert:string};
type State = {workspace:Workspace;bytes:Uint8Array;baseDigest:string;previousDigest:string;stateDigest:string;increments:number};
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const digest=async(bytes:Uint8Array):Promise<string>=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes as BufferSource)),b=>b.toString(16).padStart(2,'0')).join('');
const natural=(n:unknown):n is number=>typeof n==='number' && Number.isSafeInteger(n) && n>=0;
const hash=(s:unknown):s is string=>typeof s==='string' && /^[0-9a-f]{64}$/.test(s);
// Do not silently coerce unknown workspace fields into a different JSON value.
function jsonBytes(value:unknown):Uint8Array {
  const stack=[value],seen=new Set<object>();
  while(stack.length){const x=stack.pop();if(x===null || typeof x==='string' || typeof x==='boolean')continue;if(typeof x==='number' && Number.isFinite(x))continue;
    if(!x || typeof x!=='object' || seen.has(x))throw new Error('Incremental backups require lossless JSON-compatible data. Download a supported full backup instead.');
    seen.add(x);const proto=Object.getPrototypeOf(x);
    if(Array.isArray(x)?proto!==Array.prototype && proto!==null:proto!==Object.prototype && proto!==null)throw new Error('Unsupported non-JSON backup value.');
    if(Object.getOwnPropertyDescriptor(Object.prototype,'toJSON') || (Array.isArray(x) && Object.getOwnPropertyDescriptor(Array.prototype,'toJSON')))throw new Error('Unsupported JSON serialization hook.');
    if(Array.isArray(x)){
      for(let i=0;i<x.length;i++){const d=Object.getOwnPropertyDescriptor(x,String(i));if(!d)throw new Error('Unsupported sparse backup array.');if(!d.enumerable || !Object.hasOwn(d,'value'))throw new Error('Unsupported backup array property.');stack.push(d.value);}
      if(Reflect.ownKeys(x).length!==x.length+1)throw new Error('Unsupported backup array properties.');
    }
    else for(const key of Reflect.ownKeys(x)){const d=Object.getOwnPropertyDescriptor(x,key)!;if(typeof key!=='string' || !d.enumerable || !Object.hasOwn(d,'value'))throw new Error('Unsupported non-JSON backup property.');stack.push(d.value);}
  }
  const bytes=encoder.encode(JSON.stringify(value));if(bytes.length>MAX_BACKUP_BYTES)throw new Error('Incremental backup result exceeds the 64 MiB supported size. Your data is unchanged.');return bytes;
}
function base64(bytes:Uint8Array):string {let text='';for(let i=0;i<bytes.length;i+=32768)text+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(text);}
function unbase64(text:string):Uint8Array {let raw:string;try{raw=atob(text);if(btoa(raw)!==text)throw new Error();}catch{throw new Error('Invalid incremental backup bytes.');}return Uint8Array.from(raw,c=>c.charCodeAt(0));}
function delta(input:unknown):Delta {
  const d=input as Delta|null,keys=['format','version','baseDigest','previousDigest','fromDigest','toDigest','createdAt','prefix','removed','insert'];
  if(!d || typeof d!=='object' || Array.isArray(d) || Object.keys(d).length!==keys.length || !keys.every(k=>Object.hasOwn(d,k)) || d.format!==INCREMENT_FORMAT || d.version!==1 || ![d.baseDigest,d.previousDigest,d.fromDigest,d.toDigest].every(hash) || !timestamp(d.createdAt) || !natural(d.prefix) || !natural(d.removed) || d.prefix>MAX_BACKUP_BYTES || d.removed>MAX_BACKUP_BYTES || typeof d.insert!=='string')throw new Error('Unsupported or invalid incremental backup. Your data is unchanged.');
  unbase64(d.insert);return d;
}
async function start(input:unknown):Promise<State>{const workspace=validate(input),bytes=jsonBytes(workspace),id=await digest(bytes);return {workspace,bytes,baseDigest:id,previousDigest:id,stateDigest:id,increments:0};}
async function apply(state:State,d:Delta):Promise<State>{
  if(d.baseDigest!==state.baseDigest || d.previousDigest!==state.previousDigest || d.fromDigest!==state.stateDigest)throw new Error('Missing, reordered or wrong-base incremental backup link. Nothing was restored.');
  if(d.prefix+d.removed>state.bytes.length)throw new Error('Invalid incremental backup range.');
  const insert=unbase64(d.insert),size=state.bytes.length-d.removed+insert.length;
  if(size>MAX_BACKUP_BYTES)throw new Error('Incremental backup result exceeds the 64 MiB supported size.');
  const bytes=new Uint8Array(size);bytes.set(state.bytes.subarray(0,d.prefix));bytes.set(insert,d.prefix);bytes.set(state.bytes.subarray(d.prefix+d.removed),d.prefix+insert.length);
  if(await digest(bytes)!==d.toDigest)throw new Error('Incremental backup integrity check failed. Nothing was restored.');
  const workspace=validate(JSON.parse(decoder.decode(bytes)));
  if(workspace.id!==state.workspace.id || await digest(jsonBytes(workspace))!==d.toDigest)throw new Error('Incremental backup changes its workspace identity or uses an unsupported encoding.');
  return {...state,workspace,bytes,stateDigest:d.toDigest,previousDigest:await digest(jsonBytes(d)),increments:state.increments+1};
}
// Ordered API for other callers: a changed order must not be silently applied.
export async function restoreOrderedBackupChain(base:Blob,increments:Blob[]):Promise<Workspace>{let state=await start(await decodeBackup(base));for(const file of increments)state=await apply(state,delta(await decodeBackup(file)));return state.workspace;}
// File pickers may return any order. Infer exactly one complete chain by hashes,
// rejecting branches, duplicates and unused links, never ordering by timestamps.
// Image files and a full backup's embedded images are collected, each verified, beside the chain.
async function readChain(files:Blob[],images=new Map<string,ImageBytes>()):Promise<State>{
  if(!files.length)throw new Error('Select a full backup and its incremental files.');
  let state:State|undefined,partial:BackupFileError|undefined;
  const links=new Map<string,{file:Blob;artifactDigest:string;baseDigest:string;fromDigest:string}>();
  for(const file of files){const input=await decodeBackup(file);
    const format=(input as {format?:unknown}|null)?.format;
    if(format===IMAGE_FILE_FORMAT){const [sha256,bytes]=await readImageFile(input);images.set(sha256,bytes);}
    else if(format===IMAGE_BUNDLE_FORMAT){for(const [sha256,bytes] of await readImageBundle(input))images.set(sha256,bytes);}
    else if(format==='taskandeye-web-validation'||format===BACKUP_FORMAT){if(state)throw new BackupFileError('These are two separate backups. Restore one, then the other. Nothing was changed.');const base=await unpackImageBackup(input);for(const [sha256,bytes] of base.images)images.set(sha256,bytes);state=await start(base.workspace);}
    else{const d=delta(input);partial??=partialBackup(d.createdAt,(file as Partial<File>).name);const artifactDigest=await digest(jsonBytes(d));if(links.has(d.previousDigest))throw new Error('Duplicate or branching incremental backup links.');links.set(d.previousDigest,{file,artifactDigest,baseDigest:d.baseDigest,fromDigest:d.fromDigest});}
  }
  if(!state)throw partial??new BackupFileError('The backup itself is missing: these files hold only its pictures. Choose them together with the file they came with. Nothing was changed.');
  const count=links.size;
  for(let i=0;i<count;i++){
    const link=links.get(state.previousDigest);if(!link)throw new BackupFileError('One of these files is missing, or belongs to another backup. Choose the file without “increment” in its name and every increment file after it. Nothing was changed.');
    links.delete(state.previousDigest);if(link.baseDigest!==state.baseDigest || link.fromDigest!==state.stateDigest)throw new Error('Incremental backup base or state does not match.');
    const d=delta(await decodeBackup(link.file));if(await digest(jsonBytes(d))!==link.artifactDigest)throw new Error('An incremental backup file changed during restore.');state=await apply(state,d);
  }
  if(links.size)throw new Error('Unused incremental backup links.');return state;
}
// Bytes of the restored workspace's images are kept on this device before the caller replaces the workspace.
export async function restoreBackupChain(files:Blob[],save:(sha256:string,b:ImageBytes)=>Promise<void>=saveImage):Promise<Workspace>{
  const images=new Map<string,ImageBytes>(),{workspace}=await readChain(files,images);
  for(const r of referencedImages(workspace)){const b=images.get(r.sha256);if(b)await save(r.sha256,b);}
  return workspace;
}
export async function incrementalBackup(files:Blob[],current:Workspace,now=Date.now()):Promise<Blob|null>{
  if(!timestamp(now))throw new Error('Invalid incremental backup timestamp.');
  // Check the original before validate's structuredClone could drop unsupported
  // non-enumerable/symbol properties or invoke an accessor.
  const bytes=jsonBytes(current),workspace=validate(current),state=await readChain(files);if(workspace.id!==state.workspace.id)throw new Error('The selected backup chain belongs to another workspace.');
  const toDigest=await digest(bytes);if(toDigest===state.stateDigest)return null;
  let prefix=0,suffix=0;while(prefix<state.bytes.length && prefix<bytes.length && state.bytes[prefix]===bytes[prefix])prefix++;
  while(suffix<state.bytes.length-prefix && suffix<bytes.length-prefix && state.bytes[state.bytes.length-1-suffix]===bytes[bytes.length-1-suffix])suffix++;
  const d:Delta={format:INCREMENT_FORMAT,version:1,baseDigest:state.baseDigest,previousDigest:state.previousDigest,fromDigest:state.stateDigest,toDigest,createdAt:now,prefix,removed:state.bytes.length-prefix-suffix,insert:base64(bytes.subarray(prefix,bytes.length-suffix))};
  return encodeBackup(d);
}
type ExportFile={name:string;blob:Blob};
export async function fullExport(workspace:Workspace,stem:string,read:(sha256:string)=>Promise<ImageBytes|null>=readImage):Promise<{files:ExportFile[];missing:number}>{
  const name=(blob:Blob,tail:string)=>`${stem}${tail}.${blob.type==='application/json'?'json':'json.gz'}`;
  const blob=await backup(workspace),files:ExportFile[]=[{name:name(blob,''),blob}];
  const images=referencedImages(workspace),written=await splitImages(images,read,new Set(),async images=>{const blob=await encodeBackup(imageBundle(images));files.push({name:name(blob,`-images-${String(files.length).padStart(3,'0')}`),blob});});
  return {files,missing:images.length-written.length};
}
