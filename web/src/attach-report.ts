import{MAX_IMAGE_BYTES,MAX_IMAGE_SIDE,MAX_MESSAGE_IMAGES}from'./message-images';
export const ATTACH_TIMEOUT_MS=20000,MAX_DECODE_PIXELS=16777216;
export class AttachError extends Error{}
export const reasons={
 type:'is not a supported type',read:'could not be read',large:'is too large to shrink on this device',
 slow:'took too long (may still be downloading from iCloud: open it in Photos first, then try again)',
 full:'was not saved: storage is full',shrink:'took too long to shrink on this device',
 saveSlow:'was not saved: this device\'s storage did not answer. Close and reopen the app, then try again',cap:`has no room: a message can carry up to ${MAX_MESSAGE_IMAGES} images`,save:'was not saved on this device',same:'is already attached',
};
export const reasonOf=(e:unknown):string=>e instanceof AttachError?e.message:reasons.read;
export const saveReasonOf=(e:unknown):AttachError=>new AttachError((e as {name?:string}|null)?.name==='QuotaExceededError'?reasons.full:reasons.save);
// `late` receives a value that arrives after the time is up, so it can be released.
export function within<T>(work:Promise<T>,ms:number,late?:(v:T)=>void,reason:string=reasons.slow):Promise<T>{
 return new Promise((resolve,reject)=>{
  let over=false;const timer=setTimeout(()=>{over=true;reject(new AttachError(reason));},ms);
  work.then(v=>{if(over)late?.(v);else{clearTimeout(timer);resolve(v);}},e=>{if(!over){clearTimeout(timer);reject(e);}});
 });
}
// A photo over the side limit is shrunk while it is decoded; one side is given so a turned photo keeps its shape.
export function decodeOptions(size:{width:number;height:number}|null):ImageBitmapOptions|undefined{
 if(!size||Math.max(size.width,size.height)<=MAX_IMAGE_SIDE)return undefined;
 return size.width>=size.height?{resizeWidth:MAX_IMAGE_SIDE,resizeQuality:'high'}:{resizeHeight:MAX_IMAGE_SIDE,resizeQuality:'high'};
}
// The stored bytes must match the stored size: keep them only when they are within both caps as the header and the decoded picture both say.
export const needsReencode=(bytes:number,size:{width:number;height:number}|null,shrunk:boolean,decoded:{width:number;height:number}):boolean=>
 bytes>MAX_IMAGE_BYTES||shrunk||Math.max(decoded.width,decoded.height,size?.width??0,size?.height??0)>MAX_IMAGE_SIDE;
export const unreadableReason=(size:{width:number;height:number}|null):string=>size&&size.width*size.height>MAX_DECODE_PIXELS?reasons.large:reasons.read;
const shown=(name:string)=>name.length>40?name.slice(0,37)+'…':name||'Photo';
export const failureList=(failed:Failure[]):string=>failed.map(f=>`${shown(f.name)} ${f.reason}`).join('; ');
export type Failure={name:string;reason:string};
// `head` is shown bold; null when every photo was added, since the thumbnails already say so.
export function attachSummary(added:number,failed:Failure[]):{head:string;rest:string}|null{
 if(!failed.length)return null;
 return{head:`${failed.length} photo${failed.length===1?'':'s'} not added`,rest:`: ${failureList(failed)}.${added?` ${added} added.`:''}`};
}
