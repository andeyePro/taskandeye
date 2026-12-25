// Local web action ledger. Scratch frames reuse the shared Rust fold; they are
// never represented as records from the immutable imported native archive.
import{validate,timestamp,workspaceFeatures,type Workspace}from'./model';
import{activateDependencies}from'./dependency-policy';
import{foldWebLinkLogs,linkKernel,linkSnapshotJSON,type LinkOp,type LinkState}from'./native-links';
import{strictNativeJSON,nativeHash,type NativeSource}from'./native-schema';
import{digest}from'./personal-schema';
type ClearLink={op:'clear_link';link:string};
type WebLinkWrite={owner:string;opID:string;ops:(LinkOp|ClearLink)[]};
type WebLinkAction={id:string;at:number;authoredAt:number;author:'local';model:null;requestHash:string;writes:WebLinkWrite[]};
export type WebLinkLedger={version:1;actions:WebLinkAction[]};
export type LinkRequest={kind:'set'|'edit';id?:string;from:string;to:string;type:LinkOp['type'];lag:number;blocking:boolean;note:string|null}|{kind:'remove';id:string};
export type LinkPreview={version:1;id:string;workspaceId:string;expected:string;request:LinkRequest;authoredAt:number;requestHash:string;plan:WebLinkWrite[]};
const NONE=0xffffffff,kinds=['fs','ss','ff','sf','reference'];
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const fail=(why:string):never=>{throw new Error('Link edit: '+why+'. Current data and the imported source are unchanged.');};
function baseLogs(w:Workspace):NativeSource['nodes']{
 if(!w.nativeImport)return[];
 const bridge=strictNativeJSON(w.nativeImport.bridgeJSON)as {sourceJSON:string},source=strictNativeJSON(bridge.sourceJSON)as NativeSource;
 return source.nodes.map(n=>({id:n.id,jsonl:n.jsonl}));
}
export function effectiveLinkState(w:Workspace):LinkState{
 const logs=baseLogs(w),byOwner=new Map(logs.map(n=>[n.id,n])),heads=new Map<string,number>();
 const known=new Set(w.tasks.map(t=>t.id)),operationIDs=new Set<string>();
 for(const n of logs){known.add(n.id);let head=0;for(const line of n.jsonl.trimEnd().split('\n').filter(Boolean)){const r=strictNativeJSON(line)as {seq:number;opID:string};head=Math.max(head,r.seq);operationIDs.add(r.opID);}heads.set(n.id,head);}
 const ledger=w.linkEdits;
 if(ledger!==undefined){
  if(w.dependencyPolicy!=='native-events-v1'||!object(ledger)||!exact(ledger,['version','actions'])||ledger.version!==1||!Array.isArray(ledger.actions)||ledger.actions.length>10000)return fail('unsupported action ledger or dependency policy');
  let last=0,total=0,operations=0;
  for(const a of ledger.actions){
   if(!object(a)||!exact(a,['id','at','authoredAt','author','model','requestHash','writes'])||!uuid(a.id)||operationIDs.has(a.id)||!timestamp(a.at)||!timestamp(a.authoredAt)||a.authoredAt<last||a.at<a.authoredAt||a.author!=='local'||a.model!==null||typeof a.requestHash!=='string'||!/^[a-f0-9]{64}$/.test(a.requestHash)||!Array.isArray(a.writes)||!a.writes.length||a.writes.length>11001)return fail('invalid action identity, clock or attribution');
   operationIDs.add(a.id);last=a.at;
   for(const write of a.writes){
    if(!object(write)||!exact(write,['owner','opID','ops'])||!uuid(write.owner)||!known.has(write.owner)||!uuid(write.opID)||operationIDs.has(write.opID)||!Array.isArray(write.ops)||!write.ops.length||write.ops.length>100001||write.ops.some(op=>!object(op)||!['set_link','clear_link'].includes(op.op as string))||++total>100000||(operations+=write.ops.length)>100000)return fail('invalid owner, operation identity or write allocation');
    operationIDs.add(write.opID);let log=byOwner.get(write.owner);if(!log){log={id:write.owner,jsonl:''};logs.push(log);byOwner.set(write.owner,log);}
    const head=heads.get(write.owner)??0,seq=head+1;if(seq>0xffffffff)return fail('owner revision exhausted');heads.set(write.owner,seq);
    // Minimal representation frames, not native attribution/history claims.
    log.jsonl+=JSON.stringify({nodeID:write.owner,opID:write.opID,seq,baseRev:head,ops:write.ops})+'\n';
   }
  }
 }
 const state=foldWebLinkLogs({nodes:logs},strictNativeJSON);if(Object.keys(state.snapshot.links).length>20000)return fail('current relation graph exceeds the supported bound');return state;
}
export function validateWebLinks(w:Workspace):void{if(w.linkEdits!==undefined)effectiveLinkState(w);}
function derivedLinkID(owner:string,other:string,type:LinkOp['type']):string{
 if(!uuid(owner)||!uuid(other)||!kinds.includes(type))return fail('invalid identity input');
 const hash=nativeHash('uuid7:link:'+owner+':'+other+':'+type),bytes=Array.from({length:10},(_,i)=>parseInt(hash.slice(i*2,i*2+2),16));
 const h='000000000000'+(0x70|(bytes[0]&15)).toString(16)+bytes[1].toString(16).padStart(2,'0')+(0x80|(bytes[2]&63)).toString(16)+bytes.slice(3).map(n=>n.toString(16).padStart(2,'0')).join('');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
function request(value:LinkRequest):LinkRequest{
 if(!object(value)||!['set','edit','remove'].includes(value.kind))return fail('unsupported request');
 if(value.kind==='remove'){if(!exact(value,['kind','id'])||!uuid(value.id))return fail('invalid removal identity');return{kind:'remove',id:value.id};}
 const keys=['kind','from','to','type','lag','blocking','note',...(value.kind==='edit'?['id']:[])];
 if(!exact(value,keys)||value.kind==='edit'&&!uuid(value.id)||!uuid(value.from)||!uuid(value.to)||!kinds.includes(value.type)||!Number.isSafeInteger(value.lag)||typeof value.blocking!=='boolean'||!(value.note===null||typeof value.note==='string'))return fail('invalid relation fields');
 return{kind:value.kind,...(value.kind==='edit'?{id:value.id}:{}),from:value.from,to:value.to,type:value.type,lag:value.lag,blocking:value.blocking,note:value.note};
}
const wide=(n:number):number[]=>[n%0x100000000,Math.floor(n/0x100000000)];
function planned(w:Workspace,r:LinkRequest,authoredAt:number):Omit<WebLinkWrite,'opID'>[]{
 const state=effectiveLinkState(w),claims=state.claims,ids=new Set<string>(w.tasks.map(t=>t.id));for(const c of claims)for(const id of[c.owner,c.id,c.row.from,c.row.to])ids.add(id);
 let candidate:string|undefined;
 if(r.kind==='remove')ids.add(r.id);else{const owner=r.type==='reference'?r.from:r.to,other=r.type==='reference'?r.to:r.from;candidate=derivedLinkID(owner,other,r.type);for(const id of[r.from,r.to,candidate,...(r.id?[r.id]:[])])ids.add(id);}
 const sorted=[...ids].sort(),indices=new Map(sorted.map((id,i)=>[id,i])),live=new Set(w.tasks.map(t=>t.id)),rows:number[]=[];
 for(const c of claims)rows.push(indices.get(c.owner)!,indices.get(c.id)!,indices.get(c.row.from)!,indices.get(c.row.to)!,kinds.indexOf(c.row.type),...wide(Date.parse(c.row.created_at)+62135596800000),0);
 const words=rows.length+sorted.length+(claims.length+1)*5;if(words>6_000_000)return fail('planner allocation bound');const core=linkKernel(),p=core.allocate(words);if(!p)return fail('planner memory unavailable');
 try{new Uint32Array(core.memory.buffer,p,rows.length).set(rows);new Uint32Array(core.memory.buffer,p+rows.length*4,sorted.length).set(sorted.map(id=>Number(live.has(id))));const out=p+(rows.length+sorted.length)*4;
  const n=core.plan_link_write(p,claims.length,p+rows.length*4,sorted.length,r.kind==='set'?0:r.kind==='edit'?1:2,r.kind==='set'?NONE:indices.get(r.id!)!,candidate?indices.get(candidate)!:NONE,r.kind==='remove'?NONE:indices.get(r.from)!,r.kind==='remove'?NONE:indices.get(r.to)!,r.kind==='remove'?NONE:kinds.indexOf(r.type),out,claims.length+1)>>>0;
  if(n===NONE||n>claims.length+1){const owners=candidate?claims.filter(c=>c.id===candidate).map(c=>w.tasks.find(t=>t.id===c.owner)?.title??c.owner):[];return fail('relation conflicts with an existing identity, owner or destination'+(owners.length?'; candidate identity '+candidate+' is claimed at '+[...new Set(owners)].join(', '):'')+'; review All workspace relations first');}
  const plan=new Uint32Array(core.memory.buffer,out,n*5),groups=new Map<number,Omit<WebLinkWrite,'opID'>>();
  for(let i=0;i<n;i++){const[owner,link,kind,source,group]=plan.subarray(i*5,i*5+5);if(owner>=sorted.length||link>=sorted.length||kind>1)return fail('invalid shared writer result');let write=groups.get(group);if(!write){write={owner:sorted[owner],ops:[]};groups.set(group,write);}if(write.owner!==sorted[owner])return fail('invalid shared owner group');
   if(kind===1)write.ops.push({op:'clear_link',link:sorted[link]});else{if(r.kind==='remove'||source!==NONE&&source>=claims.length)return fail('invalid shared removal plan');write.ops.push({op:'set_link',link:sorted[link],from:r.from,to:r.to,type:r.type,blocking:r.blocking,lag:r.lag,note:r.note,created_at:source===NONE?new Date(authoredAt).toISOString():claims[source].row.created_at});}
  }return[...groups.values()];
 }finally{core.release(p,words);}
}
const previewHash=(p:Omit<LinkPreview,'requestHash'>|LinkPreview)=>digest([p.version,p.id,p.workspaceId,p.expected,p.request,p.authoredAt,p.plan]);
export function previewLinkEdit(input:Workspace,proposal:LinkRequest,at=Date.now()):LinkPreview{
 const w=activateDependencies(input),r=request(proposal);if(!timestamp(at))return fail('invalid surface clock');const authoredAt=Math.max(at,w.linkEdits?.actions.at(-1)?.at??0),plan=planned(w,r,authoredAt).map(p=>({...p,opID:crypto.randomUUID()}));
 const p={version:1 as const,id:crypto.randomUUID(),workspaceId:input.id,expected:digest(input),request:r,authoredAt,plan};const preview={...p,requestHash:previewHash(p)};applyLinkEdit(input,preview,authoredAt);return preview;
}
export function applyLinkEdit(input:Workspace,p:LinkPreview,at=Date.now()):Workspace|null{
 const current=validate(input);if(p.version!==1||!uuid(p.id)||p.workspaceId!==current.id||p.requestHash!==previewHash(p)||!timestamp(p.authoredAt))return fail('review changed; preview again');
 const existing=current.linkEdits?.actions.find(a=>a.id===p.id);if(existing){if(existing.requestHash!==p.requestHash)return fail('action identity reused for different content');return null;}
 if(digest(current)!==p.expected)return fail('workspace changed; preview again');if(!timestamp(at))return fail('invalid save clock');const w=activateDependencies(current),r=request(p.request),expected=planned(w,r,p.authoredAt);
 if(linkSnapshotJSON(expected)!==linkSnapshotJSON(p.plan.map(({opID:_id,...plan})=>plan)))return fail('planned operations changed; preview again');if(!p.plan.length)return null;
 (w.linkEdits??={version:1,actions:[]}).actions.push({id:p.id,at:Math.max(at,p.authoredAt,w.linkEdits?.actions.at(-1)?.at??0),authoredAt:p.authoredAt,author:'local',model:null,requestHash:p.requestHash,writes:structuredClone(p.plan)});
 w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...workspaceFeatures(w)])].sort();return validate(w);
}
