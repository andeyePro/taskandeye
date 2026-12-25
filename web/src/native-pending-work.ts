import{type Workspace}from'./model';
import{parseNativeBridge,type NativePendingSidecar}from'./native-schema';
export function nativePendingFiles(w:Workspace):NativePendingSidecar[]{return w.nativeImport?parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy).source.pendingSidecars??[]:[];}
export function nativePendingPhase(file:NativePendingSidecar):string{
 if(file.path!=='multi-reply-draft.json')return 'Pending native operations';
 try{const value=JSON.parse(file.rawJSON);return typeof value?.phase==='string'&&['composing','submitted','partial','uncertain'].includes(value.phase)?value.phase:'Unrecognised native batch state';}catch{return 'Unrecognised native batch state';}
}
