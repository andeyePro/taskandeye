// Foundation CharacterSet.whitespacesAndNewlines, measured on the native build.
const nativeBlank=/^[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000]*$/u;
export function validateNativeMessageText(text:string):void{
 const count=[...text].length;
 if(count<1||count>8000||nativeBlank.test(text))throw new Error('Use 1–8,000 Unicode scalars and include non-whitespace text. Your draft is kept.');
 if(!text.trim())throw new Error('A BOM-only message cannot be read back by the native app. Your draft is kept.');
 if(/[\ud800-\udfff]/u.test(text))throw new Error('This message contains an incomplete Unicode character. Your draft is kept.');
}
export const nativeMessageTextEqual=(a:string,b:string):boolean=>a.normalize('NFC')===b.normalize('NFC');
export function validateNativeMessageWrite(text:string):void{
 if(text.normalize('NFC')!==text)throw new Error('The native app requires NFC text for a new message or changed edit. Your exact draft is kept.');
}
