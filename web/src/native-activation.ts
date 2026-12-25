import type{Workspace}from'./model';
type Activation={workspaceId:string;view:string;token:symbol};
let active:Activation|null=null;
const canonical=(w:Workspace)=>JSON.stringify(Object.fromEntries(Object.entries(w).filter(([key])=>!['drafts','editDrafts','nativeConversationVisibility'].includes(key))));
export function beginNativeActivation(workspaceId:string,view:string):symbol{if(active)throw Error('A native connection is already preparing.');const token=Symbol();active={workspaceId,view,token};return token;}
export function endNativeActivation(token:symbol):void{if(active?.token===token)active=null;}
export function captureNativeActivation(workspaceId:string,view:string):Activation|null{return active?.workspaceId===workspaceId&&active.view===view?active:null;}
export function guardNativeActivation(before:Workspace,after:Workspace,view:string,captured:Activation|null,permit?:symbol,replacing=false):void{
 if(replacing)return;
 const gate=captureNativeActivation(before.id,view)??(captured?.workspaceId===before.id&&captured.view===view?captured:null);
 if(gate&&gate.token!==permit&&canonical(before)!==canonical(after))throw Error('The native connection is preparing. Your input is kept; save after it finishes.');
}
