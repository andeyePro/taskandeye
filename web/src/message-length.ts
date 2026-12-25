// How long a message may be sent, and when one is too long to show whole. Only new sends are refused: a message already
// saved is never checked against the limit, so every earlier workspace stays loadable.
export const MAX_SEND_BYTES=200*1024;
export const COLLAPSE_LINES=40;
export const COLLAPSE_CHARS=4000;
export const PREVIEW_LINES=12;
// A line can be megabytes long, so the first lines are also cut by length.
const PREVIEW_CHARS=1200;
const encoder=new TextEncoder();
export const utf8Size=(text:string):number=>encoder.encode(text).length;
export function sizeLabel(bytes:number):string{
 if(bytes<1024*1024)return`${Math.max(1,Math.round(bytes/1024))} KB`;
 return`${(bytes/1048576).toFixed(1)} MB`;
}
// A UTF-16 unit is one to three bytes, so most texts are settled without encoding them.
export const tooLongToSend=(text:string):boolean=>text.length>MAX_SEND_BYTES||text.length*3>MAX_SEND_BYTES&&utf8Size(text)>MAX_SEND_BYTES;
export const tooLongMessage=(text:string):string=>`Too long to send (${sizeLabel(utf8Size(text))}). Attach it as a file or paste the part that matters.`;
declare global{var TASKANDEYE_SEND_LIMIT:boolean|undefined;}
const sizeLimitsOn=():boolean=>globalThis.TASKANDEYE_SEND_LIMIT??true===true;
export function checkSendLength(text:string):void{if(sizeLimitsOn()&&tooLongToSend(text))throw new Error(tooLongMessage(text));}
const MAX_AGENT_REPLY=8000;
export function checkAgentReply(text:string):void{if([...text].length>MAX_AGENT_REPLY)throw new Error('Too long: an answer to an agent can be up to 8,000 characters, with the words it quotes. Shorten it; your text is kept.');}
export const MAX_DRAFT_BYTES=1024*1024;
export const MAX_NOTES_BYTES=1024*1024;
export function checkGrowth(next:string,previous:string,max:number,what:string):void{
 if(!sizeLimitsOn()||next.length<=previous.length)return;
 if(next.length>max||next.length*3>max&&utf8Size(next)>max)throw new Error(`This ${what} is too long (${sizeLabel(utf8Size(next))}). Shorten it or attach it as a file; what you typed stays on screen.`);
}
function lineCount(text:string):number{let n=1,at=-1;while((at=text.indexOf('\n',at+1))>=0)n++;return n;}
export type Length={long:boolean;lines:number;bytes:number;label:string};
export function measure(text:string):Length{
 const lines=lineCount(text),long=lines>COLLAPSE_LINES||text.length>COLLAPSE_CHARS;
 if(!long)return{long,lines,bytes:0,label:''};
 const bytes=utf8Size(text);
 return{long,lines,bytes,label:lines>COLLAPSE_LINES?`${lines.toLocaleString('en')} lines`:sizeLabel(bytes)};
}
export function preview(text:string):string{
 let end=0;
 for(let n=0;n<PREVIEW_LINES;n++){const at=text.indexOf('\n',end);if(at<0){end=text.length;break;}end=at+1;}
 let out=text.slice(0,Math.min(end,PREVIEW_CHARS+1));
 if(out.length>PREVIEW_CHARS)out=out.slice(0,PREVIEW_CHARS);
 if(/[\ud800-\udbff]$/.test(out))out=out.slice(0,-1);
 return out.replace(/\s+$/,'');
}
