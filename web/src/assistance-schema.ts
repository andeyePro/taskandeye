import{linkKernel}from'./native-links';
import{validate,timestamp,workspaceFeatures,type Workspace}from'./model';
import{digest}from'./personal-schema';
const ASSISTANCE_PROVIDER='local-fake-v1',ASSISTANCE_MODEL='fixture/action-v1';
type ScopeField='title'|'action'|'context';
type AssistanceScope={version:1;requestId:string;workspaceId:string;taskId:string;expected:string;beforeAction:string;provider:typeof ASSISTANCE_PROVIDER;model:typeof ASSISTANCE_MODEL;selectedPairs:[ScopeField,string][];scopeDigest:string};
type AssistanceReview=AssistanceScope&{id:string;requestedAt:number;respondedAt:number;action:string;hash:string};
export type AssistanceAcceptance={id:string;requestId:string;taskId:string;requestHash:string;scopeDigest:string;provider:typeof ASSISTANCE_PROVIDER;model:typeof ASSISTANCE_MODEL;beforeAction:string;action:string;requestedAt:number;respondedAt:number;acceptedAt:number;author:'local';humanModel:null;fixture:true};
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x),uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x),hash=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const exact=(v:object,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const fields:ScopeField[]=['title','action','context'];
const safeText=(v:unknown):v is string=>typeof v==='string'&&![...v].some(c=>{const n=c.codePointAt(0)!;return n>=0xd800&&n<=0xdfff;});
const hiddenControl=/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/;
const fail=():never=>{throw new Error('Assistance review is invalid or stale. Prepare and review it again; saved work is unchanged.');};
const scopeHash=(s:AssistanceScope)=>digest(['assistance-scope-v1',s.workspaceId,s.taskId,s.provider,s.model,s.selectedPairs]);
const reviewHash=(r:Omit<AssistanceReview,'hash'>|AssistanceReview)=>digest([r.version,r.id,r.requestId,r.workspaceId,r.taskId,r.expected,r.beforeAction,r.provider,r.model,r.scopeDigest,r.selectedPairs,r.requestedAt,r.respondedAt,r.action]);
function checkScope(s:AssistanceScope):void{
 if(!object(s)||Object.keys(s).some(k=>!['version','requestId','workspaceId','taskId','expected','beforeAction','provider','model','selectedPairs','scopeDigest','id','requestedAt','respondedAt','action','hash'].includes(k)))return fail();
 if(s.version!==1||!uuid(s.requestId)||typeof s.workspaceId!=='string'||typeof s.taskId!=='string'||!hash(s.expected)||!safeText(s.beforeAction)||s.provider!==ASSISTANCE_PROVIDER||s.model!==ASSISTANCE_MODEL||!Array.isArray(s.selectedPairs)||s.selectedPairs.length<1||s.selectedPairs.length>3)return fail();
 let previous=-1,total=0;for(const pair of s.selectedPairs){if(!Array.isArray(pair)||pair.length!==2||!fields.includes(pair[0])||fields.indexOf(pair[0])<=previous||!safeText(pair[1]))return fail();previous=fields.indexOf(pair[0]);total+=[...pair[1]].length;}if(total>6000||s.scopeDigest!==scopeHash(s))return fail();
}
export function prepareAssistanceScope(input:Workspace,taskId:string,selected:ScopeField[]):AssistanceScope{
 const w=validate(input),t=w.tasks.find(t=>t.id===taskId);if(!t||!Array.isArray(selected)||selected.some(f=>!fields.includes(f))||new Set(selected).size!==selected.length)return fail();if(!selected.length)throw new Error('Select at least one context field to preview.');
 const s:AssistanceScope={version:1 as const,requestId:crypto.randomUUID(),workspaceId:w.id,taskId,expected:digest(w),beforeAction:t.action,provider:ASSISTANCE_PROVIDER,model:ASSISTANCE_MODEL,selectedPairs:fields.filter(f=>selected.includes(f)).map(f=>[f,t[f]]as [ScopeField,string]),scopeDigest:''};const size=s.selectedPairs.reduce((n,[,text])=>n+[...text].length,0);if(size>6000)throw new Error(`Selected context is ${size} characters; the limit is 6,000. Select fewer fields or shorten the text; nothing was truncated.`);s.scopeDigest=scopeHash(s);checkScope(s);return s;
}
export function makeAssistanceReview(scope:AssistanceScope,action:string,requestedAt:number,respondedAt:number):AssistanceReview{
 checkScope(scope);if(!timestamp(requestedAt)||!timestamp(respondedAt)||respondedAt<requestedAt||!safeText(action)||hiddenControl.test(action)||!action.trim()||[...action].length>1000)return fail();const r={...structuredClone(scope),id:crypto.randomUUID(),requestedAt,respondedAt,action};return{...r,hash:reviewHash(r)};
}
const wide=(n:number)=>[n%0x100000000,Math.floor(n/0x100000000)];
function row(r:AssistanceAcceptance):number[]{return[...wide(r.requestedAt),...wide(r.respondedAt),...wide(r.acceptedAt),[...r.action].length,Number(safeText(r.action)&&!!r.action.trim())];}
const keys=['id','requestId','taskId','requestHash','scopeDigest','provider','model','beforeAction','action','requestedAt','respondedAt','acceptedAt','author','humanModel','fixture'];
export function validateAssistance(w:Workspace):void{
 const list=w.assistanceAcceptances;if(list===undefined)return;
 if(!Array.isArray(list)||list.length>10000)return fail();const ids=new Set<string>(),requests=new Set<string>(),tasks=new Set(w.tasks.map(t=>t.id)),words:number[]=[];
 for(const r of list){if(!object(r)||!exact(r,keys)||!uuid(r.id)||ids.has(r.id)||!uuid(r.requestId)||requests.has(r.requestId)||!tasks.has(r.taskId)||!hash(r.requestHash)||!hash(r.scopeDigest)||r.provider!==ASSISTANCE_PROVIDER||r.model!==ASSISTANCE_MODEL||!safeText(r.beforeAction)||!safeText(r.action)||!timestamp(r.requestedAt)||!timestamp(r.respondedAt)||!timestamp(r.acceptedAt)||r.author!=='local'||r.humanModel!==null||r.fixture!==true)return fail();ids.add(r.id);requests.add(r.requestId);words.push(...row(r));}
 if(!words.length)return;const core=linkKernel(),p=core.allocate(words.length);if(!p)return fail();try{new Uint32Array(core.memory.buffer,p,words.length).set(words);if(core.validate_assistance(p,list.length)!==0)return fail();}finally{core.release(p,words.length);}
}
function applyAssistance(input:Workspace,r:AssistanceReview,at=Date.now()):Workspace|null{
 const w=validate(input);checkScope(r);if(r.hash!==reviewHash(r)||!uuid(r.id)||!timestamp(at))return fail();const prior=w.assistanceAcceptances??[],existing=prior.find(a=>a.id===r.id||a.requestId===r.requestId),replay=existing?(existing.id===r.id&&existing.requestHash===r.hash&&existing.taskId===r.taskId&&existing.requestId===r.requestId&&existing.action===r.action&&existing.beforeAction===r.beforeAction&&existing.scopeDigest===r.scopeDigest&&existing.requestedAt===r.requestedAt&&existing.respondedAt===r.respondedAt?1:2):0,t=w.tasks.find(t=>t.id===r.taskId);
 const candidate:AssistanceAcceptance={id:r.id,requestId:r.requestId,taskId:r.taskId,requestHash:r.hash,scopeDigest:r.scopeDigest,provider:r.provider,model:r.model,beforeAction:r.beforeAction,action:r.action,requestedAt:r.requestedAt,respondedAt:r.respondedAt,acceptedAt:Math.max(at,r.respondedAt),author:'local',humanModel:null,fixture:true};
 if(!timestamp(r.requestedAt)||!timestamp(r.respondedAt)||!safeText(r.action))return fail();const words=[...prior.flatMap(row),...row(candidate),...Array(8).fill(0)],core=linkKernel(),p=core.allocate(words.length);if(!p)return fail();let result:number;
 try{new Uint32Array(core.memory.buffer,p,words.length).set(words);result=core.plan_assistance_accept(p,prior.length,p+prior.length*32,Number(!!t),Number(w.id===r.workspaceId&&digest(w)===r.expected),Number(t?.action===r.beforeAction),replay,p+(prior.length+1)*32)>>>0;}finally{core.release(p,words.length);}
 if(result===0)return null;if(result!==1||!t)return fail();t.action=r.action;(w.assistanceAcceptances??=[]).push(candidate);w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...workspaceFeatures(w)])].sort();return validate(w);
}
export function assistanceAllowed(syncScope:string|undefined,account:{fixture:boolean}|null):string|null{
 return account?.fixture===true||account===null&&syncScope===undefined?null:account?'This device uses a production account service, which refuses synthetic fixture acceptances and cannot remove them later. Assistance stays off here.':'This device is bound to an account workspace. Check the account connection before using assistance.';
}
export function acceptAssistance(local:{workspace:Workspace;syncScope?:string},account:{fixture:boolean}|null,r:AssistanceReview,at=Date.now()):Workspace|null{const refused=assistanceAllowed(local.syncScope,account);if(refused)throw new Error(refused);return applyAssistance(local.workspace,r,at);}
