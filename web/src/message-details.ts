import{parseNativeBridge}from'./native-schema';
import{currentText}from'./personal-schema';
import type{Workspace,Message}from'./model';
export type MessageTimestamps={created:number|null;edited:number|null;localEdit:boolean};
export function messageTimestamps(w:Workspace,m:Message):MessageTimestamps{
 if(m.author!=='imported')return{created:m.createdAt,edited:m.withdrawnAt!==undefined&&currentText(m)!=='Deleted message'?m.withdrawnAt:m.revisions?.at(-1)?.createdAt??null,localEdit:true};
 const node=parseNativeBridge(w.nativeImport!.bridgeJSON,w.dependencyPolicy).bridge.snapshot.nodes.find(n=>n.id===m.taskId);
 let created:number|null=null,edited:number|null=null,previous:string|undefined,live=m.revisions?.filter(r=>r.author==='imported').at(-1)?.text??m.text,localEdit=false;
 // Native MessageTimestamps reads modern activity records, not legacy exchanges.
 for(const{record,activity}of node?.activityHistory??[]){
  const source=activity.messages.find(s=>s.id===m.id);if(!source)continue;
  if(previous===undefined)created=Date.parse(record.ts);
  else if(previous.normalize('NFC')!==source.text.normalize('NFC'))edited=Date.parse(record.ts);
  previous=source.text;if(source.deleted!==true)live=source.text;
 }
 previous??=live;
 for(const a of w.nativeMessageAmendments??[])if(a.messageId===m.id){
  if(a.kind==='edit')live=a.text!;
  const next=a.kind==='withdraw'?'Deleted message':live;
  if(previous.normalize('NFC')!==next.normalize('NFC')){edited=a.at;localEdit=true;}
  previous=next;
 }
 return{created,edited,localEdit};
}
