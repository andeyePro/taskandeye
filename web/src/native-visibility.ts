import{nativeHash,parseNativeBridge}from'./native-schema';
import{currentRevision,currentText,digest}from'./personal-schema';
import type{Workspace,Message}from'./model';
export type NativeVisibilityBasis='native-source'|'legacy-web-preferences';
export type NativeConversationVisibility={version:1;basis:NativeVisibilityBasis;archived:Record<string,string>};
type NativeVisibilityReview={version:1;expected:string};
const object=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const reviewKey=(w:Workspace):string=>digest([w.id,w.nativeImport?.bridgeSHA256,w.messages]);
export const nativeConversationText=(m:Message):string=>m.withdrawnAt!==undefined?'Deleted message':currentText(m);
function nativeTextArchived(preferences:{archived:Record<string,string>},node:string,message:string,text:string):boolean{
 return preferences.archived[node+':'+message]===nativeHash(text);
}
export function setNativeTextArchived(preferences:{archived:Record<string,string>},node:string,message:string,text:string,archived:boolean):boolean{
 const key=node+':'+message,hash=archived?nativeHash(text):undefined;
 if(archived&&preferences.archived[key]===hash||!archived&&!Object.hasOwn(preferences.archived,key))return false;
 if(archived)preferences.archived[key]=hash!;else delete preferences.archived[key];return true;
}
export function messageArchived(w:Workspace,m:Message):boolean{
 return w.nativeConversationVisibility?nativeTextArchived(w.nativeConversationVisibility,m.taskId,m.id,nativeConversationText(m)):m.archivedRevision===currentRevision(m);
}
export function validateNativeVisibility(w:Workspace):void{
 const v=w.nativeConversationVisibility;
 if(v===undefined){if(w.requiredFeatures?.includes('native-conversation-visibility-v1'))throw Error('Native archive preferences are missing. Existing data is unchanged.');return;}
 if(!w.nativeImport||!object(v)||Object.keys(v).some(k=>!['version','basis','archived'].includes(k))||v.version!==1||!['native-source','legacy-web-preferences'].includes(v.basis)||!object(v.archived)||Object.values(v.archived).some(h=>typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h)))throw Error('Invalid native archive preferences. Existing data is unchanged.');
}
export function previewNativeVisibility(w:Workspace):NativeVisibilityReview{
 if(!w.nativeImport||w.nativeConversationVisibility)throw Error('This workspace does not need archive preference review.');
 return{version:1,expected:reviewKey(w)};
}
export function activateNativeVisibility(w:Workspace,review:NativeVisibilityReview,basis:NativeVisibilityBasis):boolean{
 if(review.version!==1||!w.nativeImport||w.nativeConversationVisibility||reviewKey(w)!==review.expected||!['native-source','legacy-web-preferences'].includes(basis))throw Error('Archive preferences changed. Review both choices again. Existing data is unchanged.');
 const{source}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy),archived=structuredClone(source.visibility.archived);
 if(basis==='legacy-web-preferences')for(const m of w.messages??[]){
  const key=m.taskId+':'+m.id;
  if(m.archivedRevision===undefined){delete archived[key];continue;}
  const revision=m.archivedRevision===m.id?m:m.revisions?.find(r=>r.id===m.archivedRevision);
  if(!revision)throw Error('The retained archived revision is unavailable. Existing data is unchanged.');
  archived[key]=nativeHash(m.archivedRevision===currentRevision(m)?nativeConversationText(m):revision.text);
 }
 w.nativeConversationVisibility={version:1,basis,archived};return true;
}
