import{declareFeatures,newTask,type Task,type Workspace}from'./model';
import{mergedInto}from'./merged-into';
export type EmailChoice='reply'|'read'|'waiting';
export const EMAIL_CHOICES:readonly EmailChoice[]=['reply','read','waiting'];
export const EMAIL_CHOICE_WORDS:Record<EmailChoice,string>={reply:'Reply needed',read:'Read',waiting:'Waiting for them'};
export type TaskEmail={from:string;fromName?:string;subject:string;messageId?:string;gmail?:true;receivedAt:number;choice:EmailChoice};
export type ParsedEmail={from:string;fromName:string;subject:string;messageId:string|null;lines:string;gmail:boolean};

const TITLE_MAX=300,LINES_MAX=600,FIELD_MAX=998;
// Headers are read as Latin-1 bytes; one written in raw UTF-8 (SMTPUTF8) is read again as UTF-8.
const raw8=(v:string)=>{if(!/[\x80-\xff]/.test(v))return v;try{return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(v,c=>c.charCodeAt(0)&0xff));}catch{return v;}};
// A cut never leaves half of a character that takes two units, which no copy of the workspace could store.
const cut=(s:string,max:number)=>s.length>max?s.slice(0,max).replace(/[\ud800-\udbff]$/,''):s;
const oneLine=(s:string,max:number)=>cut(s.replace(/\s+/g,' ').trim(),max);
// Anyone who has the address chooses what is read here, so no header or line longer than this reaches a pattern that could take
// quadratic time over it.
const READ_MAX=4096;

// RFC 822 headers, unfolded, names lower-cased, in order: the first of a name is the topmost.
function splitMessage(text:string):{headers:[string,string][];body:string}{
 const at=text.search(/\r?\n\r?\n/),head=at<0?text:text.slice(0,at),body=at<0?'':text.slice(at).replace(/^\r?\n\r?\n/,'');
 const headers:[string,string][]=[];
 for(const line of head.split(/\r?\n/)){
  if(/^[ \t]/.test(line)&&headers.length){headers[headers.length-1]![1]+=' '+raw8(line.trim());continue;}
  const colon=line.indexOf(':');if(colon>0)headers.push([line.slice(0,colon).trim().toLowerCase(),raw8(line.slice(colon+1).trim())]);
 }
 return{headers,body};
}
const header=(h:[string,string][],name:string):string|undefined=>h.find(([n])=>n===name)?.[1].slice(0,READ_MAX);
const param=(value:string,name:string):string|undefined=>{const m=new RegExp(`(?:^|;)\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]*))`,'i').exec(value);return m?m[1]??m[2]:undefined;};
const decoder=(charset:string|undefined)=>{try{return new TextDecoder((charset||'utf-8').trim().toLowerCase());}catch{return new TextDecoder('utf-8');}};
const latin1=(s:string)=>Uint8Array.from(s,c=>c.charCodeAt(0)&0xff);
// One character per byte. TextDecoder's 'latin1' is windows-1252, which reads bytes 80 to 9F as other characters.
const bytesText=(b:Uint8Array)=>{let s='';for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode(...b.subarray(i,i+0x8000));return s;};
function quotedPrintable(s:string,underscores=false):Uint8Array{
 const t=(underscores?s.replace(/_/g,' '):s).replace(/=\r?\n/g,''),out:number[]=[];
 for(let i=0;i<t.length;i++){const c=t[i]!;if(c==='='&&/^[0-9A-Fa-f]{2}$/.test(t.slice(i+1,i+3))){out.push(parseInt(t.slice(i+1,i+3),16));i+=2;}else out.push(c.charCodeAt(0)&0xff);}
 return Uint8Array.from(out);
}
const base64=(s:string):Uint8Array=>{const t=s.replace(/[^A-Za-z0-9+/]/g,'');try{return latin1(atob(t.length%4===1?t.slice(0,-1):t+'='.repeat((4-t.length%4)%4)));}catch{return new Uint8Array(0);}};
// RFC 2047 encoded words; whitespace between two of them is dropped, and two that follow each other in one charset are read
// as one, since some mailers split a character between them.
export function decodeWords(value:string):string{
 return value.replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g,'$1').replace(/(?:=\?[^?]+\?[BbQq]\?[^?]*\?=)+/g,run=>{
  const parts:{charset:string;bytes:number[]}[]=[];
  for(const [,charset,kind,text]of run.matchAll(/=\?([^?*]+)(?:\*[^?]*)?\?([BbQq])\?([^?]*)\?=/g)){
   const bytes=kind!.toUpperCase()==='B'?base64(text!):quotedPrintable(text!,true),last=parts.at(-1);
   if(last?.charset===charset!.toLowerCase())for(const b of bytes)last.bytes.push(b);else parts.push({charset:charset!.toLowerCase(),bytes:[...bytes]});
  }
  return parts.map(p=>decoder(p.charset).decode(Uint8Array.from(p.bytes))).join('');
 });
}
function address(value:string):{address:string;name:string}{
 const v=decodeWords(value),angle=/<([^<>\s]+@[^<>\s]+)>/.exec(v),bare=/[^\s<>"(),;:]+@[^\s<>"(),;:]+/.exec(v);
 const address=(angle?.[1]??bare?.[0]??'').toLowerCase();
 const name=angle?v.slice(0,angle.index).replace(/^\s*"?|"?\s*$/g,'').replace(/\\(.)/g,'$1').trim():(/\(([^)]*)\)/.exec(v)?.[1]??'');
 return{address,name:name===address?'':name};
}
function dropBlocks(html:string,tag:string):string{
 const lower=html.toLowerCase();let out='',from=0;
 for(;;){const start=lower.indexOf(`<${tag}`,from);if(start<0)return out+html.slice(from);out+=html.slice(from,start);const end=lower.indexOf(`</${tag}`,start);if(end<0)return out;from=end;}
}
const stripTags=(html:string)=>dropBlocks(dropBlocks(html,'style'),'script').replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi,'\n').replace(/<[^<>]*>/g,'')
 .replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&amp;/g,'&');
// The message's first text: text/plain over text/html, never an attachment.
function bodyText(headers:[string,string][],body:string,depth=0):{plain?:string;html?:string}{
 const type=(header(headers,'content-type')??'text/plain').toLowerCase(),disposition=(header(headers,'content-disposition')??'').toLowerCase();
 if(type.startsWith('multipart/')&&depth<8){
  const boundary=param(header(headers,'content-type')!,'boundary');if(!boundary)return{};
  const found:{plain?:string;html?:string}={};
  for(const part of body.split(new RegExp(`\\r?\\n?--${boundary.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?:--)?[ \\t]*\\r?\\n?`)).slice(1)){
   if(!part.trim())continue;const p=splitMessage(part),got=bodyText(p.headers,p.body,depth+1);found.plain??=got.plain;found.html??=got.html;
   if(found.plain!==undefined)break;
  }
  return found;
 }
 if(disposition.startsWith('attachment')||!type.startsWith('text/'))return{};
 const encoding=(header(headers,'content-transfer-encoding')??'').toLowerCase(),bytes=encoding==='base64'?base64(body):encoding==='quoted-printable'?quotedPrintable(body):latin1(body);
 const text=decoder(param(type,'charset')).decode(bytes);
 return type.startsWith('text/html')?{html:stripTags(text)}:{plain:text};
}
const FORWARD=/^-{5,}\s*(?:Forwarded message|Original Message)\s*-{5,}$|^Begin forwarded message:$/i;
// Gmail's own marks on a message it sent or forwarded: then Open email finds it there by its Message-ID.
const fromGmail=(h:[string,string][],messageId:string|null)=>h.some(([n,v])=>n.startsWith('x-gm-')||n==='x-google-smtp-source'||n==='x-forwarded-for'||n==='arc-seal'&&/\bd=google\.com\b/i.test(v)||n==='dkim-signature'&&/\bd=(gmail|googlemail)\.com\b/i.test(v))||/@mail\.gmail\.com$/i.test(messageId??'');

// The message as it arrived. A forward (Forwarded message, Original Message, Apple Mail's Begin forwarded message) is read for the
// sender and subject it forwards, since those are whom a reply goes to; its Message-ID stays the forward's own.
export function parseEmail(raw:Uint8Array):ParsedEmail{
 const{headers,body}=splitMessage(bytesText(raw));
 const messageId=/<?([^<>\s]+@[^<>\s]+)>?/.exec(header(headers,'message-id')??'')?.[1]??null;
 let from=address(header(headers,'reply-to')??header(headers,'from')??''),subject=oneLine(decodeWords(header(headers,'subject')??''),TITLE_MAX);
 const found=bodyText(headers,body);
 let lines=(found.plain??found.html??'').replace(/\r\n?/g,'\n').split('\n').map(l=>l.slice(0,READ_MAX).trim());
 const forward=lines.findIndex(l=>FORWARD.test(l));
 if(forward>=0){
  let i=forward+1;const fields:Record<string,string>={};
  for(;i<lines.length&&i<forward+12;i++){const m=/^(From|Subject|Date|To|Cc|Sent):\s*(.*)$/i.exec(lines[i]!.replace(/^\*+|\*+$/g,''));if(m)fields[m[1]!.toLowerCase()]=m[2]!;else if(lines[i]&&Object.keys(fields).length)break;}
  if(fields.from){const f=address(fields.from);if(f.address)from=f;}
  if(fields.subject)subject=oneLine(fields.subject,TITLE_MAX);
  lines=lines.slice(i);
 }else subject=subject.replace(/^((fwd?|fw):\s*)+/i,'');
 const kept:string[]=[];
 for(const l of lines){if(!l||l.startsWith('>'))continue;if(/^On .+ wrote:$/.test(l)||/^--\s*$/.test(l))break;kept.push(l);if(kept.length===5)break;}
 const text=kept.join('\n');
 return{from:cut(from.address,FIELD_MAX),fromName:oneLine(from.name,FIELD_MAX),subject,messageId:messageId&&cut(messageId,FIELD_MAX),lines:text.length>LINES_MAX?cut(text,LINES_MAX-1)+'…':text,gmail:fromGmail(headers,messageId)};
}

const DAY=86400000;
// Reply needed aims at two working days (Monday to Friday) after the email arrived, at the same time of day. UTC weekdays, so
// every device that makes the task makes the same one.
export function replyTarget(receivedAt:number):number{
 let t=receivedAt;for(let n=0;n<2;){t+=DAY;const d=new Date(t).getUTCDay();if(d!==0&&d!==6)n++;}
 return t;
}
// One task per email, whose id is the email's own, so two devices that open it at once make the same task and it merges as one.
export function emailTask(w:Workspace,item:{id:string;received:number},e:ParsedEmail):Task{
 const sender=e.fromName?`${e.fromName} <${e.from}>`:e.from;
 const t:Task={...newTask(e.subject||(sender?`Email from ${sender}`:'Email'),null,w),id:item.id,context:[sender&&`From: ${sender}`,e.lines].filter(Boolean).join('\n\n')};
 t.softTarget=replyTarget(item.received);
 t.email={from:e.from,...e.fromName?{fromName:e.fromName}:{},subject:e.subject,...e.messageId?{messageId:e.messageId}:{},...e.gmail?{gmail:true as const}:{},receivedAt:item.received,choice:'reply'};
 return t;
}
export function addEmailTask(w:Workspace,t:Task):boolean{
 if(mergedInto(w,t.id)!==t.id||w.tasks.some(x=>x.id===t.id))return false;
 w.tasks.push(t);declareFeatures(w);return true;
}
// Reply needed sets the two-working-day target; Read and Waiting for them take it away, if it is still the one Reply needed set.
export function setEmailChoice(t:Task,choice:EmailChoice):boolean{
 if(!t.email||t.email.choice===choice)return false;
 const target=replyTarget(t.email.receivedAt);
 if(choice==='reply'){if(t.softTarget===undefined)t.softTarget=target;}
 else if(t.softTarget===target)delete t.softTarget;
 t.email={...t.email,choice};return true;
}
// Open email: the message itself in Gmail, found by its Message-ID; otherwise a reply to the sender in the mail app.
export function openEmailUrl(e:TaskEmail):string{
 if(e.gmail&&e.messageId)return`https://mail.google.com/mail/u/0/#search/rfc822msgid:${encodeURIComponent(e.messageId)}`;
 return`mailto:${encodeURIComponent(e.from).replace(/%40/g,'@')}?subject=${encodeURIComponent(/^re:/i.test(e.subject)?e.subject:`Re: ${e.subject}`)}`;
}
const field=(v:unknown,max:number,empty=false)=>typeof v==='string'&&(empty||v.length>0)&&v.length<=max&&!/[\r\n]/.test(v);
export function validateTaskEmail(input:unknown):void{
 if(input===undefined)return;
 const e=input as Record<string,unknown>,keys=['choice','from','fromName','gmail','messageId','receivedAt','subject'];
 if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).some(k=>!keys.includes(k))||!field(e.from,FIELD_MAX,true)||!field(e.subject,TITLE_MAX,true)||
  e.fromName!==undefined&&!field(e.fromName,FIELD_MAX)||e.messageId!==undefined&&!field(e.messageId,FIELD_MAX)||e.gmail!==undefined&&e.gmail!==true||
  typeof e.receivedAt!=='number'||!Number.isSafeInteger(e.receivedAt)||e.receivedAt<0||!EMAIL_CHOICES.includes(e.choice as EmailChoice))
  throw new Error('Invalid email on a task. Nothing has been replaced.');
}
