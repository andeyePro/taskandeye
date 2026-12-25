import{applyNativeCapacity}from'./native-capacity';
import{validateNativeMessageText,validateNativeMessageWrite,nativeMessageTextEqual}from'./native-message-write';
import{validate,type Workspace,type Message}from'./model';
import type{NativeMessageAmendment}from'./native-schema';
import{currentRevision,currentText}from'./personal-schema';
export const nativeHumanMessage=(w:Workspace,m:Message):boolean=>!!w.nativeImport&&m.author==='imported'&&m.sourceAttribution?.actor==='local'&&m.actorId===w.personal?.humanId;
export const nativeAmendmentHistory=(w:Workspace,m:Message):NativeMessageAmendment[]=>nativeHumanMessage(w,m)&&m.withdrawnAt===undefined?w.nativeMessageAmendments?.filter(a=>a.messageId===m.id)??[]:[];
export const nativeAmendmentHead=(w:Workspace,id:string):string|null=>w.nativeMessageAmendments?.filter(a=>a.messageId===id).at(-1)?.id??null;
export function amendNativeMessage(w:Workspace,id:string,kind:NativeMessageAmendment['kind'],at:number,expectedHead:string|null,text:string|null=null):void{
 validate(w);const m=w.messages?.find(m=>m.id===id);if(!m||!nativeHumanMessage(w,m))throw new Error('Only an imported native-human message can receive a local amendment.');
 if(nativeAmendmentHead(w,id)!==expectedHead)throw new Error('Local amendment history changed. Review again; your draft is kept.');
 if(kind==='edit'){if(m.withdrawnAt!==undefined)throw new Error('Restore this message before editing it. Your draft is kept.');if(text===null)throw new Error('Provide text for the native message edit.');validateNativeMessageText(text);if(nativeMessageTextEqual(text,currentText(m)))return;validateNativeMessageWrite(text);}
 const candidate=structuredClone(w),target=candidate.messages!.find(m=>m.id===id)!,operationId=crypto.randomUUID(),beforeRevision=currentRevision(m);
 const a:NativeMessageAmendment={id:operationId,taskId:m.taskId,messageId:id,sourceSHA256:w.nativeImport!.sourceSHA256,kind,at,author:'local',model:null,acknowledged:true,previous:expectedHead,beforeRevision,beforeWithdrawnAt:m.withdrawnAt??null,afterRevision:kind==='edit'?operationId:beforeRevision,afterWithdrawnAt:kind==='edit'?(m.withdrawnAt??null):kind==='withdraw'?at:null,text};
 if(kind==='edit')target.revisions=[...(target.revisions??[]),{id:operationId,author:'local',model:null,createdAt:at,text:text!}];
 else if(kind==='withdraw')target.withdrawnAt=at;else delete target.withdrawnAt;
 candidate.nativeMessageAmendments=[...(candidate.nativeMessageAmendments??[]),a];applyNativeCapacity(w,candidate,m.taskId);validate(candidate);Object.assign(w,candidate);
}
