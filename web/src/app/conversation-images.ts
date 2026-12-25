import{MAX_IMAGE_BYTES,MAX_IMAGE_SIDE,MAX_MESSAGE_IMAGES,imageSize,sha256Hex,sniffImageType,toBase64,type ImageBytes,type MessageImage}from'../message-images';
import{PHOTO_BYTES,PHOTO_SIDE,validPhoto}from'../participants';
import{ATTACH_TIMEOUT_MS,AttachError,attachSummary,decodeOptions,failureList,needsReencode,reasonOf,reasons,saveReasonOf,unreadableReason,within,type Failure}from'../attach-report';
import{fetchImage,readImage,saveImage}from'../image-store';
import{draftFor,setDraftImages}from'../conversation';
import type{Workspace}from'../model';
import{escapeHtml as esc}from'../plain-links';
import{error,plainError}from'./dom';
import{SaveConflict,WorkspaceReplaced}from'../storage';
import{local,render,workspaceView}from'./state';
import{undoable}from'./undo';
import{draftKept}from'../record-undo';
import type{Step}from'../undo-history';
import{focusField}from'./scroll-keeper';
export const IMAGE_ACCEPT='image/png,image/jpeg,image/webp,image/gif';
const UNSUPPORTED='Only PNG, JPEG, WebP and GIF images can be attached. Your draft is kept.';
function canvasBlob(c:HTMLCanvasElement,type:string,quality?:number):Promise<Blob|null>{
 return new Promise(resolve=>c.toBlob(resolve,type,quality));
}
async function decode(file:Blob){
 const original=new Uint8Array(await file.arrayBuffer()),type=sniffImageType(original);
 if(!type)throw new AttachError(reasons.type);
 const size=imageSize(original),options=decodeOptions(size);
 let bitmap:ImageBitmap,shrunk=false;
 try{
  if(!options)bitmap=await createImageBitmap(file);
  else try{bitmap=await createImageBitmap(file,options);shrunk=true;}
  // A full-size decode of a photo this large can take the whole page down, so it is not tried.
  catch{if(unreadableReason(size)===reasons.large)throw new AttachError(reasons.large);bitmap=await createImageBitmap(file);}
 }catch(e){throw e instanceof AttachError?e:new AttachError(unreadableReason(size));}
 return{original,type,bitmap,size,shrunk};
}
// Within both caps the bytes are kept exactly; otherwise the image is scaled to fit and re-encoded,
// as PNG when that fits and as JPEG at falling quality and size when it does not.
async function encode({original,type,bitmap,size,shrunk}:Awaited<ReturnType<typeof decode>>):Promise<{ref:MessageImage;bytes:ImageBytes}>{
 let bytes:ImageBytes={type,data:original},width=bitmap.width,height=bitmap.height;
 if(needsReencode(original.length,size,shrunk,bitmap)){
  let scale=Math.min(1,MAX_IMAGE_SIDE/Math.max(width,height)),blob:Blob|null=null;
  const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
  if(!context)throw new AttachError(reasons.large);
  try{
   for(let tries=0;tries<12&&!blob;tries++,scale*=.8){
    canvas.width=width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=height=Math.max(1,Math.round(bitmap.height*scale));
    context.clearRect(0,0,width,height);context.drawImage(bitmap,0,0,width,height);
    for(const[encoding,quality]of[['image/png',undefined],['image/jpeg',.9],['image/jpeg',.8],['image/jpeg',.7]]as const){const b=await canvasBlob(canvas,encoding,quality);if(b&&b.size<=MAX_IMAGE_BYTES){blob=b;break;}}
   }
  }finally{canvas.width=canvas.height=0;}
  if(!blob)throw new AttachError(reasons.large);
  const data=new Uint8Array(await blob.arrayBuffer()),encoded=sniffImageType(data);
  if(!encoded)throw new AttachError(reasons.read);
  bytes={type:encoded,data};
 }
 const sha256=await sha256Hex(bytes.data);
 return {ref:{sha256,type:bytes.type,bytes:bytes.data.length,width,height},bytes};
}
async function prepareImage(file:Blob):Promise<{ref:MessageImage;bytes:ImageBytes}>{
 const decoded=await within(decode(file),ATTACH_TIMEOUT_MS,d=>d.bitmap.close());
 try{return await within(encode(decoded),ATTACH_TIMEOUT_MS,undefined,reasons.shrink);}finally{decoded.bitmap.close();}
}
async function square(bitmap:ImageBitmap):Promise<string>{
 const side=Math.min(bitmap.width,bitmap.height),out=Math.min(PHOTO_SIDE,side),canvas=document.createElement('canvas'),context=canvas.getContext('2d');
 if(!context)throw new AttachError(reasons.large);
 try{
  canvas.width=canvas.height=out;context.fillStyle='#fff';context.fillRect(0,0,out,out);context.imageSmoothingQuality='high';
  context.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,out,out);
  for(const quality of[.85,.75,.6,.45]){
   const b=await canvasBlob(canvas,'image/jpeg',quality);if(!b||b.size>PHOTO_BYTES)continue;
   const photo=toBase64(new Uint8Array(await b.arrayBuffer()));
   if(!validPhoto(photo))throw new AttachError(reasons.read);
   return photo;
  }
  throw new AttachError(reasons.large);
 }finally{canvas.width=canvas.height=0;}
}
export async function participantPhoto(file:Blob):Promise<string>{
 const decoded=await within(decode(file),ATTACH_TIMEOUT_MS,d=>d.bitmap.close());
 try{return await within(square(decoded.bitmap),ATTACH_TIMEOUT_MS,undefined,reasons.shrink);}finally{decoded.bitmap.close();}
}
// The composer's own status line, one per task: it survives a redraw and stays until that task's next attach or send.
const notes=new Map<string,string>();
const paintNote=(task:string)=>{for(const p of document.querySelectorAll<HTMLElement>('.attach-status'))if(p.dataset.attachTask===task)p.innerHTML=notes.get(task)??'';};
const stamps=new Map<string,number>();
export const attachStamp=(task:string):number=>stamps.get(task)??0;
const setNote=(task:string,head:string,rest='')=>{stamps.set(task,attachStamp(task)+1);if(head)notes.set(task,`<strong>${esc(head)}</strong>${esc(rest)}`);else notes.delete(task);paintNote(task);};
export const attachStatus=(task:string,id='attach-status')=>`<p id="${id}" class="attach-status" role="status" data-attach-task="${esc(task)}">${notes.get(task)??''}</p>`;
// Picks for one task run strictly one after another, one bitmap at a time, and end in one combined summary.
type Added={ref:MessageImage;name:string};
type Queue={files:File[];total:number;done:number;prepared:Added[];failed:Failure[];added:number;waiting:boolean;committing:boolean;workspaceId:string;change:(next:(current:MessageImage[])=>MessageImage[])=>Promise<void>};
const queues=new Map<string,Queue>();
const progress=(task:string,q:Queue)=>{
 const left=q.total-q.done+1;
 if(q.waiting)setNote(task,'Wait',q.committing?': adding photos…':`: adding ${left} photo${left===1?'':'s'}…`);
 else setNote(task,q.total>1?`Adding ${q.done} of ${q.total}`:'Adding photo','…');
};
export const attaching=(task:string):boolean=>queues.has(task);
// Send and Send and next do nothing while photos are still being added, so none is sent without them.
export function holdForAttach(task:string):boolean{
 const q=queues.get(task);if(!q)return false;
 q.waiting=true;progress(task,q);return true;
}
// A send that finished clears the line only if no photos are being added and nothing was said since it began.
export const endAttach=(task:string,since:number):void=>{if(!queues.has(task)&&attachStamp(task)===since)setNote(task,'');};
async function drain(task:string,q:Queue):Promise<void>{
 const stopped=(why:string,uncommitted=0)=>{
  const left=q.files.length+q.prepared.length+uncommitted+q.failed.length;queues.delete(task);
  setNote(task,'Adding stopped',`: ${why} ${left} photo${left===1?'':'s'} not added${q.failed.length?`: ${failureList(q.failed)}`:''}.${q.added?` ${q.added} added.`:''}`);
 };
 try{
  while(q.files.length||q.prepared.length){
   while(q.files.length){
    if(local.workspace.id!==q.workspaceId)return stopped('the workspace changed.');
    const file=q.files.shift()!;q.done++;
    progress(task,q);
    try{
     const p=await prepareImage(file);
     // A duplicate is named as one before it can use up a free place.
     if([...(draftFor(local.workspace,task)?.images??[]),...q.prepared.map(a=>a.ref)].some(i=>i.sha256===p.ref.sha256)){q.failed.push({name:file.name,reason:reasons.same});continue;}
     if(MAX_MESSAGE_IMAGES-(draftFor(local.workspace,task)?.images?.length??0)-q.prepared.length<=0){q.failed.push({name:file.name,reason:reasons.cap});continue;}
     await within(saveImage(p.ref.sha256,p.bytes).catch(e=>{throw saveReasonOf(e);}),ATTACH_TIMEOUT_MS,undefined,reasons.saveSlow);
     q.prepared.push({ref:p.ref,name:file.name});
    }catch(e){q.failed.push({name:file.name,reason:reasonOf(e)});}
   }
   if(!q.prepared.length)continue;
   const batch=q.prepared;q.prepared=[];let fresh:Added[]=[],refused:Failure[]=[];
   q.committing=true;
   try{
    await q.change(current=>{
     // Made again where another tab saved first, so each run starts afresh.
     const have=new Set(current.map(c=>c.sha256));fresh=[];refused=[];
     for(const p of batch){
      if(have.has(p.ref.sha256))refused.push({name:p.name,reason:reasons.same});
      else if(have.size>=MAX_MESSAGE_IMAGES)refused.push({name:p.name,reason:reasons.cap});
      else{have.add(p.ref.sha256);fresh.push(p);}
     }
     return [...current,...fresh.map(p=>p.ref)];
    });
   }catch(e){
    q.committing=false;
    // Other tabs kept saving first: the photos are ready, and go in once those tabs pause.
    if(e instanceof SaveConflict&&!(e instanceof WorkspaceReplaced)){q.prepared=batch;await new Promise(r=>setTimeout(r,1000));continue;}
    return stopped(plainError(e).message,batch.length);
   }
   q.committing=false;q.failed.push(...refused);q.added+=fresh.length;
  }
  queues.delete(task);
  const summary=attachSummary(q.added,q.failed),press=q.waiting?' Press Send.':'';
  if(summary)setNote(task,summary.head,summary.rest+press);else setNote(task,q.waiting?'Photos added.':'',press);
 }catch(e){stopped(plainError(e).message);}
}
function enqueue(task:string,workspaceId:string,files:File[],change:Queue['change']):void{
 const q=queues.get(task);
 if(q){q.files.push(...files);q.total+=files.length;q.change=change;return;}
 const fresh:Queue={files:[...files],total:files.length,done:0,prepared:[],failed:[],added:0,waiting:false,committing:false,workspaceId,change};
 queues.set(task,fresh);void drain(task,fresh);
}
const urls=new Map<string,string>();
async function imageURL(sha256:string):Promise<string|null>{
 const cached=urls.get(sha256);if(cached)return cached;
 const scope=local.syncBound?local.syncScope:undefined;
 const b=await readImage(sha256).catch(()=>null)??(scope?await fetchImage(sha256,scope):null);
 if(!b)return null;
 const url=urls.get(sha256)??URL.createObjectURL(new Blob([b.data as BlobPart],{type:b.type}));urls.set(sha256,url);return url;
}
const img=(i:MessageImage)=>`<img data-image-sha="${esc(i.sha256)}" alt="Image, ${i.width} by ${i.height} pixels" width="${i.width}" height="${i.height}">`;
export function messageImages(images:MessageImage[]):string{
 return `<div class="message-images">${images.map(i=>`<button type="button" class="message-image" data-view-image="${esc(i.sha256)}" aria-label="View image full size">${img(i)}</button>`).join('')}</div>`;
}
export function draftImages(images:MessageImage[]|undefined):string{
 return images?.length?`<div class="message-images draft-images" aria-label="Images to send">${images.map(i=>`<figure class="draft-image">${img(i)}<button type="button" data-remove-draft-image="${esc(i.sha256)}" aria-label="Remove image">×</button></figure>`).join('')}</div>`:'';
}
// Set from memory at once on a redraw; bytes not yet on this page load in the background.
export function showImages(root:ParentNode):void{
 root.querySelectorAll<HTMLImageElement>('img[data-image-sha]').forEach(image=>{
  const sha256=image.dataset.imageSha!,cached=urls.get(sha256);
  if(cached){image.src=cached;return;}
  void imageURL(sha256).then(url=>{if(url)image.src=url;else{image.classList.add('image-missing');image.alt='Image not available on this device';image.closest('.message-image')?.setAttribute('disabled','');}});
 });
}
export function viewImage(sha256:string,returnFocus:HTMLElement):void{
 const url=urls.get(sha256);if(!url)return;
 let dialog=document.getElementById('image-viewer') as HTMLDialogElement|null;
 if(!dialog){
  dialog=document.createElement('dialog');dialog.id='image-viewer';dialog.setAttribute('aria-label','Image');
  dialog.innerHTML='<form method="dialog"><button type="submit" class="image-viewer-close">Close</button></form><img alt="Full-size image">';
  dialog.onclick=e=>{if(e.target===dialog)dialog!.close();};
  document.body.append(dialog);
 }
 const shown=dialog;
 shown.querySelector('img')!.src=url;shown.onclose=()=>{if(returnFocus.isConnected)returnFocus.focus({preventScroll:true});};
 shown.showModal();
}
function imageFiles(data:DataTransfer|null):File[]{
 return [...(data?.items??[])].filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter((f):f is File=>!!f);
}
// also: what else is kept with the draft as a picture goes in it (conversation.ts keepDraftDiary).
export function bindConversationImages(form:HTMLFormElement|null,also:(w:Workspace,task:string)=>unknown=()=>{}):void{
 document.querySelectorAll<HTMLButtonElement>('[data-view-image]').forEach(button=>{button.onclick=()=>viewImage(button.dataset.viewImage!,button);});
 showImages(document);
 if(!form)return;
 const id=form.dataset.conversationTask!,workspaceId=form.dataset.conversationWorkspace!,view=workspaceView;
 const change=(next:(current:MessageImage[])=>MessageImage[])=>undoable(REMOVED,id,current=>{
  if(view!==workspaceView||current.workspace.id!==workspaceId)throw new Error('The workspace changed. No image was attached or removed.');
  setDraftImages(current.workspace,id,next(draftFor(current.workspace,id)?.images??[]));also(current.workspace,id);return {...current,dirty:true};
 },{publish:true,commit:{view},step:(before,after)=>removed(before,after,id)}).then(()=>render());
 bindImageForm(form,id,workspaceId,change);
}
const REMOVED='removed a picture';
export const removed=(before:Workspace,after:Workspace,task:string):Step|null=>{const kept=draftKept(before,after,task);return kept.length?{label:REMOVED,target:task,tasks:[],kept}:null;};
// Pasting, dropping, picking and taking off pictures in one form, for the draft on one task (the message box, and the diary's own).
export function bindImageForm(form:HTMLFormElement,id:string,workspaceId:string,change:Queue['change']):void{
 const attach=async(files:File[])=>enqueue(id,workspaceId,files,change);
 const composer=form.querySelector<HTMLTextAreaElement>('textarea')!;
 composer.onpaste=e=>{
  const files=imageFiles(e.clipboardData);if(!files.length)return;
  e.preventDefault();
  // Text copied along with an image still goes in at the caret.
  const text=e.clipboardData?.getData('text/plain');
  if(text){composer.setRangeText(text,composer.selectionStart,composer.selectionEnd,'end');composer.dispatchEvent(new Event('input',{bubbles:true}));}
  void attach(files).catch(error);
 };
 form.ondragover=e=>{if([...(e.dataTransfer?.items??[])].some(i=>i.kind==='file')){e.preventDefault();form.classList.add('image-drop');}};
 form.ondragleave=e=>{if(!form.contains(e.relatedTarget as Node|null))form.classList.remove('image-drop');};
 // A dropped file is never opened in place of the page; only images attach.
 form.ondrop=e=>{form.classList.remove('image-drop');if(![...(e.dataTransfer?.items??[])].some(i=>i.kind==='file'))return;e.preventDefault();const files=imageFiles(e.dataTransfer);if(files.length)void attach(files).catch(error);else setNote(id,'Not added',': '+UNSUPPORTED);};
 const picker=form.querySelector<HTMLInputElement>('input[type=file]');
 if(picker)picker.onchange=()=>{const files=[...picker.files??[]];picker.value='';if(files.length)void attach(files).catch(error);};
 form.querySelectorAll<HTMLButtonElement>('[data-remove-draft-image]').forEach(button=>{
  button.onclick=()=>{const sha256=button.dataset.removeDraftImage!;button.disabled=true;void change(current=>current.filter(i=>i.sha256!==sha256)).then(()=>focusField(document.getElementById(composer.id),'image-removed')).catch(error);};
 });
}
