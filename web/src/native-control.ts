import{accountScope,type Account}from'./account';
import{ownerPost,type OwnerBinding}from'./native-owner';
import{readNativeControlRecord,writeNativeControlRecord}from'./storage';
export type ControlMethod='set-priority'|'create'|'move'|'completion-confirm'|'completion-descendant'|'reopen-task';
type ControlRequest={operationId:string;baseVersion:number;sourceSHA256:string;method:ControlMethod;fields:Record<string,unknown>};
export type ControlPending={scope:string;workspaceId:string;epoch:string;request:ControlRequest;original:unknown;state:'prepared'|'dispatched'};
export type ControlRecord={pending?:ControlPending|null;generation:number};
export const terminalControl=(stage:string):boolean=>['published','observed-unchanged','cancelled-before-dispatch'].includes(stage);
function bound(p:ControlPending,a:Account,c:OwnerBinding,check:()=>void):void{check();if(p.scope!==accountScope(a)||p.workspaceId!==a.workspaceId||p.workspaceId!==c.workspaceId||p.epoch!==c.epoch||!c.history.includes(p.request.sourceSHA256))throw Error('Native control account or source history changed. Pending input retained.');}
export async function prepareNativeControl(a:Account,c:OwnerBinding,request:ControlRequest,original:unknown,check:()=>void):Promise<ControlPending>{
 check();validateControl(request);if(a.workspaceId!==c.workspaceId||request.baseVersion!==c.version||request.sourceSHA256!==c.sourceSHA256)throw Error('Native control source changed.');
 const scope=accountScope(a),old=await readNativeControlRecord(scope)as ControlRecord|null;check();if(old?.pending)throw Error('Recover the pending Native control first.');
 const pending:ControlPending={scope,workspaceId:c.workspaceId,epoch:c.epoch,request:structuredClone(request),original:structuredClone(original),state:'prepared'};
 await writeNativeControlRecord(scope,{pending},old?.generation??0,{workspaceId:c.workspaceId,check,sourceSHA256:c.sourceSHA256,version:c.version});check();return pending;
}
export async function dispatchNativeControl(p:ControlPending,a:Account,c:OwnerBinding,check:()=>void):Promise<any>{
 bound(p,a,c,check);if(p.request.baseVersion!==c.version||p.request.sourceSHA256!==c.sourceSHA256)throw Error('Native source changed; pending input retained.');
 const old=await readNativeControlRecord(p.scope)as ControlRecord|null;check();if(old?.pending?.request.operationId!==p.request.operationId||old.pending.state!=='prepared')throw Error('Native control was already attempted. Recover without resending.');
 await writeNativeControlRecord(p.scope,{pending:{...p,state:'dispatched'}},old.generation,{workspaceId:p.workspaceId,check,sourceSHA256:c.sourceSHA256,version:c.version});check();
 const result=await ownerPost({action:'control-execute',request:p.request},p.scope);check();return result;
}
export async function clearNativeControl(p:ControlPending,check:()=>void,unattempted=false):Promise<void>{const old=await readNativeControlRecord(p.scope)as ControlRecord|null;check();if(old?.pending?.request.operationId!==p.request.operationId||unattempted&&old.pending.state!=='prepared')throw Error('Pending Native control changed or was attempted.');await writeNativeControlRecord(p.scope,{pending:null},old.generation,{workspaceId:p.workspaceId,check});check();}
export async function reconcileNativeControl(p:ControlPending,a:Account,c:OwnerBinding,action:'recover'|'review'|'cancel'|'rebase'|'resolve',check:()=>void,review?:{reviewId:string;sourceSHA256:string;accountVersion:number}):Promise<any>{
 bound(p,a,c,check);
 if(action==='cancel'&&p.state==='prepared'){await clearNativeControl(p,check,true);return{stage:'cancelled-before-dispatch',operationId:p.request.operationId};}
 if(action==='resolve'&&!review)throw Error('Review the exact before/current Native evidence first.');
 const body=action==='resolve'?{action:'control-resolve',request:{operationId:p.request.operationId,reviewId:review!.reviewId,sourceSHA256:review!.sourceSHA256,accountVersion:review!.accountVersion}}:action==='rebase'?{action:'control-rebase',request:{operationId:crypto.randomUUID(),pendingOperationId:p.request.operationId}}:{action:'control-'+action,operationId:p.request.operationId,...(action==='cancel'?{request:p.request}:{})};
 const result=await ownerPost(body,p.scope);check();return result;
}

function validateControl(r:ControlRequest):void{
 const uuid=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
 const shapes:Record<ControlMethod,string[]>={'set-priority':['node','priority','expectedHead'],create:['title','body','parent','captureID'],move:['node','parent','before'],'completion-confirm':['previewId','choice'],'completion-descendant':['previewId','node','completed'],'reopen-task':['node']};
 const f=r.fields,shape=shapes[r.method],bad=()=>{throw Error('Native control fields need review. Original raw input is retained.');};
 if(!uuid(r.operationId)||!Number.isSafeInteger(r.baseVersion)||r.baseVersion<1||r.baseVersion>=Number.MAX_SAFE_INTEGER||!/^[a-f0-9]{64}$/.test(r.sourceSHA256)||!shape||!f||Object.getPrototypeOf(f)!==Object.prototype||Object.keys(f).some(k=>!shape.includes(k)))bad();
 for(const k of shape){const v=f[k];if(['node','captureID','previewId'].includes(k)&&!uuid(v)||['parent','before'].includes(k)&&v!==null&&!uuid(v))bad();if(['title','body'].includes(k)&&(typeof v!=='string'||v!==v.normalize('NFC')||/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(v)))bad();}
 if(r.method==='create'&&(typeof f.title!=='string'||!f.title.trim()))bad();
 if(r.method==='set-priority'&&(!Number.isSafeInteger(f.expectedHead)||Number(f.expectedHead)<0||f.priority!==null&&(!Number.isSafeInteger(f.priority)||Number(f.priority)<0||Number(f.priority)>999999)))bad();
 if(r.method==='completion-confirm'&&!['parentOnly','allDescendants'].includes(String(f.choice))||r.method==='completion-descendant'&&typeof f.completed!=='boolean'||new TextEncoder().encode(JSON.stringify(f)).length>60000)bad();
}
