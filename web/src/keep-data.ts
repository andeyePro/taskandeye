import{isIOS,type PlatformNavigator}from'./platform';

// 'clears': WebKit in a tab, which deletes a site's storage after 30 days on which the browser was used and the site was not (7 after
// some links). 'space': any other browser that has not promised to keep it, which may delete it when the disk is nearly full.
export type Risk='clears'|'space'|null;
const ua=(nav:PlatformNavigator)=>nav?.userAgent??'';
// Every browser on an iPhone or iPad; elsewhere Safari, the one that names Safari and not Chrome.
export const isWebKit=(nav:PlatformNavigator=globalThis.navigator as PlatformNavigator):boolean=>isIOS(nav)||/Safari\//.test(ua(nav))&&!/Chrom(e|ium)\/|Android/.test(ua(nav));
// persist() asks the person in Firefox, so there it waits for a press; every other browser decides by itself.
export const asksPerson=(nav:PlatformNavigator=globalThis.navigator as PlatformNavigator):boolean=>/Firefox\//.test(ua(nav));
export const browserName=(nav:PlatformNavigator=globalThis.navigator as PlatformNavigator):string=>asksPerson(nav)?'Firefox':isWebKit(nav)&&!/(Cr|Fx|Edg|OP)iOS|GSA\//.test(ua(nav))?'Safari':'This browser';
export const deviceWord=(nav:PlatformNavigator=globalThis.navigator as PlatformNavigator):string=>/iPhone|iPod/.test(ua(nav))?'iPhone':isIOS(nav)?'iPad':/Macintosh/.test(ua(nav))?'Mac':'device';
export function storageRisk({nav,installed,synced,persistent}:{nav:PlatformNavigator;installed:boolean;synced:boolean;persistent:boolean}):Risk{
 if(synced||persistent)return null;
 return isWebKit(nav)?installed?null:'clears':'space';
}
declare global{var TASKANDEYE_GONE_CARD:boolean|undefined;}
export const goneCard=():boolean=>globalThis.TASKANDEYE_GONE_CARD??true;
export const usedBefore=(cookie:string):boolean=>/(?:^|;\s*)taskandeye=1(?:;|$)/.test(cookie);
