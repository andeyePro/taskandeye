import{taskLink}from'./task-link';
export type TitledTask={id:string;title:string};
type LinkPlace={href:string;external:false}|{href:string;external:true;host:string};
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
export const NATIVE_LINK=`taskandeye://node/(${UUID})(?:/message/(${UUID}|legacy:[0-9a-f]{64}))?`;
const nativeURI=new RegExp(`^${NATIVE_LINK}$`);
export function nativeLinkIdentity(value:string):{nodeID:string;messageID?:string}|null{
  const match=nativeURI.exec(value);return match&&match[0]===value?{nodeID:match[1],...(match[2]?{messageID:match[2]}:{})}:null;
}
// The first 8 of a task's id, or the whole of it, as a short link has them (navigation.ts).
export const SHORT_ID='([0-9a-f]{8}(?:(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})?)';
export const SHORT_HEAD=new RegExp(`^#t/(?:[a-z0-9-]*-)?${SHORT_ID}(?:/[0-9a-f-]{8,36})?$`);
// The app's own addresses that a message may open: a task or message, Settings, the time view and the diary. Not one that pairs a device, changes
// a setting or says where someone is: those open as any page does, and ask there.
const IN_APP=/^#(?:t\/|task=|settings(?:\/|$)|(?:time|diary)(?:\/|$))/;
const GUIDE=/^\/docs(?:\/|$)/;
const OURS=['task.andeye.com','task-beta.andeye.com'],APP_PATHS=['/','/app','/index.html'];
const here=():Location|undefined=>globalThis.location,hereHost=():string|undefined=>here()?.origin.replace(/^[a-z]+:\/\//,'');
export function headTask<T extends TitledTask>(head:string,tasks:readonly T[]):T|undefined{
  const found=tasks.filter(t=>t.id.startsWith(head));return found.length===1?found[0]:undefined;
}
function ours(url:URL,workspaceId:string,tasks:readonly TitledTask[]):boolean{
  const at=here(),app=APP_PATHS.includes(url.pathname);
  if(hereHost()===url.host)return url.pathname===at!.pathname||app&&APP_PATHS.includes(at!.pathname);
  if(!app||!OURS.includes(url.host))return false;
  // The other address holds this workspace only where the link names it, or names a task that is here.
  const head=SHORT_HEAD.exec(url.hash)?.[1];if(head)return !!headTask(head,tasks);
  if(url.hash.startsWith('#task='))try{return JSON.parse(decodeURIComponent(url.hash.slice(6)))[0]===workspaceId;}catch{return false;}
  return OURS.includes(hereHost()??'')&&!/^#t(?:\/|ask=)/.test(url.hash);
}
export function linkPlace(value:string,workspaceId:string,tasks:readonly TitledTask[]=[]):LinkPlace|null{
  if(IN_APP.test(value))return{href:value,external:false};
  // Written without its address, as /#t/… or /app#t/…, it is this Task&I's.
  const path=/^(\/[\w./-]*)(#.*)?$/.exec(value);
  if(path&&!value.startsWith('//')){if(APP_PATHS.includes(path[1]!)&&IN_APP.test(path[2]??''))return{href:path[2]!,external:false};return GUIDE.test(path[1]!)?{href:value,external:false}:null;}
  const native=nativeLinkIdentity(value);
  if(native)return{href:taskLink(workspaceId,native.nodeID,native.messageID),external:false};
  let url:URL;try{url=new URL(value);}catch{return null;}
  if(url.protocol==='mailto:')return{href:value,external:true,host:url.pathname};
  if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.username||url.password)return null;
  if(IN_APP.test(url.hash)&&ours(url,workspaceId,tasks))return{href:url.hash,external:false};
  // Task&I on its other address, for a task that is not here, or the guide: another page, in this window. An address that pairs a device
  // or changes a setting is not one of these (IN_APP).
  if(OURS.includes(hereHost()??'')&&OURS.includes(url.host)&&(GUIDE.test(url.pathname)||APP_PATHS.includes(url.pathname)&&(!url.hash||IN_APP.test(url.hash))))return{href:value,external:false};
  return{href:value,external:true,host:url.host};
}
// The host to show after a link's words, or null where the words already say it. An address in letters of another alphabet that look
// like ours is written out as the network has it (xn--…), whatever the words say.
export function hostToShow(words:string,host:string):string|null{
  const bare=(h:string)=>h.replace(/^www\./,'');
  if(/(?:^|\.)xn--/.test(host))return host;
  if(words.trim().replace(/^mailto:/i,'')===host)return null;
  if(/^\S+$/.test(words.trim()))try{const said=new URL(/^https?:\/\//i.test(words.trim())?words.trim():'https://'+words.trim());if(!said.username&&!said.password&&bare(said.host)===bare(host))return null;}catch{/* Not an address. */}
  return host;
}
