import{newTask,validate,workspaceFeatures,type Workspace}from'./model';
import{digest}from'./personal-schema';
import{typedDate}from'./typed-date';
export type DeviceCaptureDraft={requestId:string;taskId:string;title:string;context:string;parent:string|null;revision:number;dateAsWords?:string};
// The title and deadline a draft gives its task: in the beta, a date typed last is the deadline, unless those words were kept as words.
export function captureTitle(d:Pick<DeviceCaptureDraft,'title'|'dateAsWords'>):{title:string;due?:number;phrase?:string}{
  const read=typedDate(d.title);
  return read&&read.phrase!==d.dateAsWords?{title:read.title,due:read.at,phrase:read.phrase}:{title:d.title};
}
export function validateDeviceCapture(raw:unknown):DeviceCaptureDraft{
  const d=raw as DeviceCaptureDraft;
  if(!d||typeof d.requestId!=='string'||!d.requestId||typeof d.taskId!=='string'||!d.taskId||typeof d.title!=='string'||typeof d.context!=='string'||(d.parent!==null&&(typeof d.parent!=='string'||!d.parent))||!Number.isSafeInteger(d.revision)||d.revision<1)throw new Error('The saved capture draft is unreadable. Its record has been kept for download.');
  return structuredClone(d);
}
export function prepareDeviceCapture(existing:DeviceCaptureDraft|undefined,parent:string|null):DeviceCaptureDraft{return existing?validateDeviceCapture(existing):{requestId:crypto.randomUUID(),taskId:crypto.randomUUID(),title:'',context:'',parent,revision:1};}
// The parent is optional so callers that only type keep the draft's destination.
export function updateDeviceCapture(d:DeviceCaptureDraft,fields:Pick<DeviceCaptureDraft,'title'|'context'>&{parent?:string|null;dateAsWords?:string}):DeviceCaptureDraft{
  validateDeviceCapture(d);const parent=fields.parent===undefined?d.parent:fields.parent,words=fields.dateAsWords??d.dateAsWords;if(d.title===fields.title&&d.context===fields.context&&d.parent===parent&&d.dateAsWords===words)return structuredClone(d);
  if(parent!==null&&(typeof parent!=='string'||!parent))throw new Error('Choose a task to add inside, or the top level.');
  if(d.revision===Number.MAX_SAFE_INTEGER)throw new Error('Capture revision is exhausted. Download the saved draft before continuing.');
  return{...d,title:fields.title,context:fields.context,parent,revision:d.revision+1,...(words===undefined?{}:{dateAsWords:words})};
}
export function captureParentChoices(w:Pick<Workspace,'tasks'>):{id:string;title:string;depth:number}[]{
  const children=new Map<string|null,Workspace['tasks']>();for(const t of w.tasks){const group=children.get(t.parent)??[];group.push(t);children.set(t.parent,group);}
  const out:{id:string;title:string;depth:number}[]=[],stack=[...(children.get(null)??[])].reverse().map(t=>({t,depth:0}));
  while(stack.length){const{t,depth}=stack.pop()!;if(t.archivedAt!==undefined||t.state==='done'||t.state==='dropped')continue;out.push({id:t.id,title:t.title,depth});for(const child of [...(children.get(t.id)??[])].reverse())stack.push({t:child,depth:depth+1});}
  return out;
}
export function captureHasChanges(d:DeviceCaptureDraft):boolean{return d.title!==''||d.context!==''||Object.hasOwn(d,'outlineBirth');}

function captureNotes(body:string):string{
  const whitespace=/^[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]*$/u;
  const blocks:string[]=[],lines:string[]=[];let fence='',length=0;
  const finish=()=>{if(lines.length){const block=lines.join('\n');if(block.includes('\r')||block.startsWith('\n')||block.endsWith('\n'))throw new Error('Capture notes contain an unsupported block. The original draft is kept.');blocks.push(block.normalize('NFC'));lines.length=0;}};
  for(const line of body.split('\n')){
    if(!fence){if(whitespace.test(line)){finish();continue;}const open=/^ {0,3}(`{3,}|~{3,})/.exec(line);if(open){fence=open[1][0];length=open[1].length;}lines.push(line);}
    else{lines.push(line);const close=/^ {0,3}(`+|~+)([\s\S]*)$/.exec(line);if(close&&close[1][0]===fence&&close[1].length>=length&&whitespace.test(close[2])){fence='';length=0;}}
  }
  finish();return blocks.join('\n\n');
}

export function captureReceipt(d:DeviceCaptureDraft):string{return 'web-capture:'+d.requestId+':'+digest([d.title.trim(),d.context,d.parent]);}
export function captureWasCommitted(w:Workspace,d:DeviceCaptureDraft,samePayload:boolean):boolean{const source=w.tasks.find(t=>t.id===d.taskId)?.originSource;return source!==undefined&&(samePayload?source===captureReceipt(d):source.startsWith('web-capture:'+d.requestId+':'));}
export function captureSavedTask(w:Workspace,d:DeviceCaptureDraft):string|null{
  const t=w.tasks.find(t=>t.id===d.taskId);if(!t)return null;
  if(t.originSource!==captureReceipt(d))throw new Error('This capture identity already has a different saved result. Your draft is kept for review.');return t.id;
}
export function applyDeviceCapture(input:Workspace,d:DeviceCaptureDraft):Workspace{
  validateDeviceCapture(d);const w=validate(input);if(captureSavedTask(w,d))return w;
  const read=captureTitle(d),title=read.title.trim();if(!title||[...title].length>500||/[\r\n]/.test(title)||/[\uD800-\uDFFF]/u.test(title))throw new Error('Use a title of 1–500 characters on one line. Your capture draft is kept.');
  if(d.parent!==null&&!w.tasks.some(t=>t.id===d.parent))throw new Error('The capture parent is unavailable. Your draft is kept for review.');
  if(/[\uD800-\uDFFF]/u.test(d.context))throw new Error('The capture notes contain unsupported text. Your draft is kept.');
  const t=newTask(title.normalize('NFC'),d.parent,w);t.id=d.taskId;t.context=captureNotes(d.context);t.originSource=captureReceipt(d);if(read.due!==undefined)t.due=read.due;w.tasks.push(t);
  w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...workspaceFeatures(w)])].sort();return validate(w);
}
export function advanceDeviceCapture(d:DeviceCaptureDraft):DeviceCaptureDraft{const taskId=crypto.randomUUID(),birth=(d as DeviceCaptureDraft&{outlineBirth?:Record<string,unknown>}).outlineBirth;return{...d,requestId:crypto.randomUUID(),taskId,...(birth&&birth.taskId===d.taskId?{outlineBirth:{...birth,taskId}}:{})};}
