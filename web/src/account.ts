export type Account = {accountId:string;workspaceId:string|null;workspaceRevoked?:boolean;expiresAt:number;memberships:{workspaceId:string;entitled:boolean}[]};
export type AccountStatus = {enabled:true;fixture:boolean;localPrivate?:boolean;enrollmentAvailable?:boolean;browserAgentDescriptorAvailable?:boolean;agentExchange?:string;nativeOwner?:{configured:true;methods:('save-item'|'append-message'|'edit-message'|'withdraw-message')[];controls?:string[];batch?:string[];projects?:true;usage?:boolean;queue?:boolean};subjects:string[];account:Account|null};
export async function accountRequest(path:string,body?:unknown,expectedScope?:string):Promise<any> {
  throw new Error('This build has no account service. Your local work is unchanged.');
  
}
export async function accountStatus():Promise<AccountStatus> {
  const value=await accountRequest('/api/account');
  if(value?.enabled!==true||typeof value.fixture!=='boolean'||value.localPrivate!==undefined&&typeof value.localPrivate!=='boolean'||value.enrollmentAvailable!==undefined&&typeof value.enrollmentAvailable!=='boolean'||!Array.isArray(value.subjects)||!value.subjects.every((s:unknown)=>typeof s==='string'))throw new Error('Invalid account service response.');
  if(value.browserAgentDescriptorAvailable!==undefined&&typeof value.browserAgentDescriptorAvailable!=='boolean')throw Error('Invalid browser agent capability.');
  if(value.agentExchange!==undefined&&typeof value.agentExchange!=='string')throw Error('Invalid agent exchange capability.');
  const a=value.account;
  if(value.nativeOwner!==undefined&&(!value.nativeOwner||value.nativeOwner.configured!==true||!Array.isArray(value.nativeOwner.methods)||!value.nativeOwner.methods.every((m:unknown)=>['save-item','append-message','edit-message','withdraw-message'].includes(String(m)))))throw new Error('Invalid native owner capability response.');
  if(value.nativeOwner?.controls!==undefined&&(!Array.isArray(value.nativeOwner.controls)||!value.nativeOwner.controls.every((m:unknown)=>['set-priority','create','move','completion-preview','completion-confirm','completion-descendant','completion-cancel','reopen-task'].includes(String(m)))))throw new Error('Invalid native control capability response.');
  if(value.nativeOwner?.projects!==undefined&&value.nativeOwner.projects!==true)throw Error('Invalid native project capability response.');
  if(value.nativeOwner?.usage!==undefined&&typeof value.nativeOwner.usage!=='boolean')throw Error('Invalid native usage capability response.');
  if(value.nativeOwner?.queue!==undefined&&typeof value.nativeOwner.queue!=='boolean')throw Error('Invalid native queue capability response.');
  if(a!==null&&(!a||typeof a.accountId!=='string'||!a.accountId||(a.workspaceId!==null&&typeof a.workspaceId!=='string')||(a.workspaceRevoked!==undefined&&typeof a.workspaceRevoked!=='boolean')||!Number.isSafeInteger(a.expiresAt)||!Array.isArray(a.memberships)||!a.memberships.every((m:any)=>typeof m.workspaceId==='string'&&typeof m.entitled==='boolean')))throw new Error('Invalid account session response.');
  return value;
}
export const accountScope=(a:Account):string=>JSON.stringify(['account',a.accountId,a.workspaceId]);
