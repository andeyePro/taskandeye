export type PlatformNavigator={userAgentData?:{platform?:string};platform?:string;userAgent?:string;maxTouchPoints?:number};
// An iPad asking for the desktop page reports MacIntel too; a Mac reports no more than one touch point.
export function isMac(nav:PlatformNavigator=globalThis.navigator as PlatformNavigator):boolean{return /^mac/i.test(nav?.userAgentData?.platform??nav?.platform??'')&&(nav?.maxTouchPoints??0)<=1;}
// Running as an app on the Home Screen, not in a browser tab.
export const standalone=():boolean=>matchMedia('(display-mode: standalone)').matches||(navigator as {standalone?:boolean}).standalone===true;
// The version of iOS or iPadOS, matched in the user agent; null on anything else, or where it cannot be read.
const iosVersion=(nav:PlatformNavigator)=>{const ua=nav?.userAgent??'';return /iPhone|iPod|iPad/.test(ua)?/ OS (\d+)_/.exec(ua):/Macintosh/.test(ua)&&(nav.maxTouchPoints??0)>1?/Version\/(\d+)/.exec(ua):null;};
export const isIOS=(nav:PlatformNavigator=globalThis.navigator as PlatformNavigator):boolean=>iosVersion(nav)!==null;
export function safariAddress(href:string,origin:string,inApp:boolean,nav:PlatformNavigator):string|null{
  const ios=iosVersion(nav);
  if(!inApp||!ios||Number(ios[1])<17)return null;
  try{const url=new URL(href);return url.protocol==='https:'&&url.origin!==origin&&!url.username&&!url.password?'x-safari-'+url.href:null;}catch{return null;}
}
// The device names an on:<device> tag may give, with the words for them. A name not listed needs nothing.
export const DEVICES:Readonly<Record<string,string>>={computer:'computer',mac:'Mac',windows:'Windows PC',phone:'phone',iphone:'iPhone',android:'Android phone',tablet:'tablet',ipad:'iPad'};
// The order the Device list and Settings › Devices show the kinds in: the broad ones first.
export const KINDS_SHOWN:readonly string[]=['computer','phone','tablet','mac','windows','iphone','android','ipad'];
// The name on its own, as a button or chip shows it: "Computer", "iPhone".
export const deviceLabel=(name:string):string=>DEVICES[name].replace(/^[a-z](?![A-Z])/,c=>c.toUpperCase());
const OWN_DEVICE=/^on:device:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
export const deviceTag=(tag:string):string|null=>{const id=OWN_DEVICE.exec(tag.trim())?.[1];if(id)return 'device:'+id;const name=/^on:(.+)$/i.exec(tag.trim())?.[1].toLowerCase();return name&&Object.hasOwn(DEVICES,name)?name:null;};
export const agentDeviceTag=(tag:string):boolean=>{const name=deviceTag(tag);return tag==='on:any'||name!==null&&tag==='on:'+name;};
// The kinds another device answers to, from the label it signed in with ("Safari on iPhone", app/hosted.ts), as
// deviceNames tells them on it; an Android device may be a phone or a tablet, so only android.
export function labelKinds(label:string):readonly string[]{
  const os=/ on (\S+)$/.exec(label)?.[1];
  return os==='iPhone'?['phone','iphone']:os==='iPad'?['tablet','ipad']:os==='Android'?['android']:os==='Mac'?['computer','mac']:os==='Windows'?['computer','windows']:os==='Linux'?['computer']:[];
}
// The device names this device answers to, the kind first, or null when it cannot be told: then nothing is left out.
// An iPad asks for the Mac page, so a Mac with a touch screen is taken for an iPad; a Mac reports no touch points.
export function deviceNames(nav:PlatformNavigator=globalThis.navigator as PlatformNavigator):readonly string[]|null{
  const ua=nav?.userAgent??'';
  if(/iPhone|iPod/.test(ua))return['phone','iphone'];
  if(/iPad/.test(ua)||/Macintosh/.test(ua)&&(nav?.maxTouchPoints??0)>1)return['tablet','ipad'];
  if(/Android/.test(ua))return /Mobile/.test(ua)?['phone','android']:['tablet','android'];
  if(/Macintosh/.test(ua))return['computer','mac'];
  if(/Windows NT/.test(ua))return['computer','windows'];
  if(/CrOS|X11/.test(ua))return['computer'];
  return null;
}
