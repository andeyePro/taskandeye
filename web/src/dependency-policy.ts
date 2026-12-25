// Explicit active-workspace conversion only. Frozen operations/history are not
// rewritten; existing completion evidence is preserved rather than invented.
import{validate,workspaceFeatures,type Workspace}from'./model';
import{parseNativeBridge,nativeCompletionFields}from'./native-schema';
export function activateDependencies(input:Workspace):Workspace{
 const w=validate(input);if(w.dependencyPolicy)return w;
 const stamps=new Map<string,string|undefined>();
 if(w.nativeImport){const{bridge,source}=parseNativeBridge(w.nativeImport.bridgeJSON,'native-events-v1');for(const n of bridge.snapshot.nodes)stamps.set(n.id,nativeCompletionFields(n,source).completedAt);}
 for(const op of w.taskOperations??[])for(const c of op.changes)stamps.set(c.taskId,c.after==='done'?new Date(op.at).toISOString():undefined);
 w.dependencyPolicy='native-events-v1';for(const t of w.tasks){const at=stamps.get(t.id);if(at===undefined)delete t.completedAt;else t.completedAt=at;}
 w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...workspaceFeatures(w)])].sort();return validate(w);
}
