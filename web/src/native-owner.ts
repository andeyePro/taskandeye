import{readNativeOwnerRecord,writeNativeOwnerRecord}from'./storage';
import{nativeHash}from'./native-schema';
import{accountScope,type Account}from'./account';
export type OwnerMethod='save-item'|'append-message'|'edit-message'|'withdraw-message';
type OwnerRequest={operationId:string;baseVersion:number;sourceSHA256:string;method:OwnerMethod;fields:Record<string,unknown>};
export type OwnerPending={scope:string;workspaceId:string;epoch:string;request:OwnerRequest;original:unknown;state:'prepared'|'dispatched';generation:number};
export type OwnerBinding={workspaceId:string;view:string;epoch:string;version:number;sourceSHA256:string;history:string[]};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export function nativeOwnerMode(features:readonly string[]|undefined):boolean{return !!features?.includes('native-owner-commands-v1');}
export async function prepareNativeOwner(account:Account,current:OwnerBinding,request:OwnerRequest,original:unknown,check:()=>void):Promise<OwnerPending>{
 check();const scope=accountScope(account);if(account.workspaceId!==current.workspaceId||!uuid.test(request.operationId)||!Number.isSafeInteger(request.baseVersion)||request.baseVersion<0||! /^[a-f0-9]{64}$/.test(request.sourceSHA256))throw Error('Invalid native command binding.');
 validateOwnerRequest(account,current,request);const old=await readNativeOwnerRecord(scope) as {pending?:OwnerPending;generation?:number}|null;check();if(old?.pending)throw Error('Recover the pending command before submitting another.');
 const generation=old?.generation??0,pending:OwnerPending={scope,workspaceId:current.workspaceId,epoch:current.epoch,request:structuredClone(request),original:structuredClone(original),state:'prepared',generation:generation+1};
 await writeNativeOwnerRecord(scope,{pending},generation,{workspaceId:current.workspaceId,check});check();return pending;
}
export async function dispatchNativeOwner(p:OwnerPending,a:Account,c:OwnerBinding,check:()=>void):Promise<any>{
 assertBinding(p,a,c);check();if(c.version!==p.request.baseVersion||c.sourceSHA256!==p.request.sourceSHA256)throw Error('The source changed; pending input retained.');
 const stored=await readNativeOwnerRecord(p.scope) as {pending?:OwnerPending;generation:number}|null;check();if(stored?.pending?.request.operationId!==p.request.operationId||stored.pending.state!=='prepared')throw Error('Command is no longer unattempted.');
 await writeNativeOwnerRecord(p.scope,{pending:{...p,state:'dispatched'}},stored.generation,{workspaceId:p.workspaceId,check});check();const result=await ownerPost({action:'execute',request:p.request},p.scope);check();return result;
}
export async function reconcileNativeOwner(p:OwnerPending,a:Account,c:OwnerBinding,action:'recover'|'cancel'|'refresh',check:()=>void):Promise<any>{assertBinding(p,a,c);check();const result=await ownerPost(action==='refresh'?{action:'refresh',request:{operationId:crypto.randomUUID(),pendingOperationId:p.request.operationId}}:{action,operationId:p.request.operationId,...(action==='cancel'?{request:p.request}:{})},p.scope);check();return result;}
export async function clearNativeOwner(scope:string,operationId:string,workspaceId:string,check:()=>void):Promise<void>{const old=await readNativeOwnerRecord(scope) as {pending?:OwnerPending;generation:number}|null;check();if(old?.pending?.request.operationId!==operationId)throw Error('Pending command changed.');await writeNativeOwnerRecord(scope,{pending:null},old.generation,{workspaceId,check});check();}
function assertBinding(p:OwnerPending,a:Account,c:OwnerBinding):void{if(accountScope(a)!==p.scope||a.workspaceId!==p.workspaceId||c.workspaceId!==p.workspaceId||c.epoch!==p.epoch||!c.history.includes(p.request.sourceSHA256))throw Error('Account, workspace or original source history changed. Pending command retained.');}
export async function ownerPost(body:unknown,scope:string):Promise<any>{const r=await fetch('/api/native-owner',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Taskandeye-Scope':scope},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});const value=await r.json();if(!r.ok)throw Error(`Native request failed (${r.status}); keep input and recover the original command. ${value.message??''}`);if(value.scope!==scope||!value.result||typeof value.result!=='object')throw Error('Invalid native response binding; recover the pending command.');return value.result;}

const methodFields:Record<OwnerMethod,string[]>={
 'save-item':['node','mutationID','expectedHead','title','body','assignee'],
 'append-message':['node','mutationID','expectedHead','text','replyTo'],
 'edit-message':['node','mutationID','expectedHead','messageID','text'],
 'withdraw-message':['node','mutationID','expectedHead','messageID'],
};
export function ownerMeaning(workspaceId:string,request:OwnerRequest):string{
 const f=request.fields,op={'save-item':'save_item','append-message':'append_activity','edit-message':'edit_activity','withdraw-message':'withdraw_activity'}[request.method];
 return nativeHash(JSON.stringify({actor:'local',assignee:f.assignee??null,body:f.body??null,fingerprint:null,incoming_id:null,model:null,node:f.node,operation:op,reply_to:f.messageID??f.replyTo??null,text:f.text??null,title:f.title??null,workspace:workspaceId}));
}
function validateOwnerRequest(a:Account,c:OwnerBinding,r:OwnerRequest):void{
 const f=r.fields,shape=methodFields[r.method],bad=()=>{throw Error('The native command needs text or field review. Your raw input is retained.');};
 const text=(x:unknown):x is string=>typeof x==='string'&&x===x.normalize('NFC')&&!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(x);
 if(!shape||!f||Object.getPrototypeOf(f)!==Object.prototype||Object.keys(f).some(k=>!shape.includes(k))||typeof f.node!=='string'||!uuid.test(f.node)||typeof f.mutationID!=='string'||!uuid.test(f.mutationID)||!Number.isSafeInteger(f.expectedHead)||Number(f.expectedHead)<0)bad();
 for(const key of shape){if(['node','mutationID','expectedHead'].includes(key))continue;if(['replyTo','assignee'].includes(key)&&f[key]==null)continue;if(!text(f[key]))bad();}
 if(r.method==='save-item'&&(typeof f.title!=='string'||!f.title.trim()||f.assignee!=null&&!['local','astra'].includes(String(f.assignee))))bad();
 if('text'in f&&(typeof f.text!=='string'||!f.text.trim()))bad();
 if(f.replyTo!=null&&!uuid.test(String(f.replyTo))||f.messageID!=null&&!uuid.test(String(f.messageID)))bad();
 const intent={...r,binding:{account:a.accountId,workspace:c.workspaceId},semanticHash:ownerMeaning(c.workspaceId,r)};
 if(new TextEncoder().encode(JSON.stringify(intent)).length>65536)bad();
}

export function mergeNativeDrafts<T>(base:readonly T[]|undefined,local:readonly T[]|undefined,remote:readonly T[]|undefined,key:(value:T)=>string):T[]|undefined{
 if(base===undefined&&local===undefined&&remote===undefined)return undefined;
 const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b),b=new Map((base??[]).map(x=>[key(x),x])),l=new Map((local??[]).map(x=>[key(x),x])),r=new Map((remote??[]).map(x=>[key(x),x])),out:T[]=[];
 for(const id of new Set([...r.keys(),...l.keys(),...b.keys()])){
  const before=b.get(id),device=l.get(id),account=r.get(id);let value:T|undefined;
  if(same(device,before))value=account;else if(same(account,before)||same(device,account))value=device;
  else throw Error('A draft changed in another browser. Keep both copies and compare before applying the native result.');
  if(value!==undefined)out.push(structuredClone(value));
 }
 return out;
}
