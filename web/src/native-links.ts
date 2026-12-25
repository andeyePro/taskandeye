// JSON/Unicode decoding and immutable row mapping only. All identity, ownership,
// ordering, replacement, contention and workspace union policy is shared Rust.
import type{NativeSource}from'./native-schema';
export const NATIVE_RAW_LOG_LIMIT=10_000;
declare const TASKANDEYE_LINK_KERNEL_BASE64:string;
export type LinkOp={op:'set_link';link:string;from:string;to:string;type:'fs'|'ss'|'ff'|'sf'|'reference';lag:number;blocking:boolean;created_at:string;note:string|null};
type Ref={owner:string;record:Record<string,unknown>;op:LinkOp|{op:'clear_link';link:string}};
export type NativeLinkSnapshot={links:Record<string,Omit<LinkOp,'op'|'link'|'note'>&{note?:string}>;link_ops:Record<string,string>;contested:string[];shadowed:string[]};
type LinkClaim={owner:string;id:string;row:NativeLinkSnapshot['links'][string];opID:string;contested:boolean};
export type LinkState={snapshot:NativeLinkSnapshot;claims:LinkClaim[]};
type LinkCore={plan_original_history(pool:number,len:number,rows:number,count:number,out:number):number;classify_native_allocation(pool:number,len:number,rows:number,count:number):number;validate_manual_planning(lo:number,hi:number,present:number,days:number,count:number):number;plan_native_occurrence(node:number,nodeLen:number,pool:number,poolLen:number,rows:number,count:number,out:number):number;legacy_estimate_duration(input:number,len:number):number;parse_estimate_duration(input:number,len:number,out:number):number;plan_estimate_duration(lo:number,hi:number,out:number):number;resolve_basic_dates(input:number,present:number,out:number):number;outline_status_allowed(filter:number,state:number):number;search_source_allowed(scope:number,kind:number,author:number,actor:number):number;validate_assistance(p:number,n:number):number;plan_assistance_accept(p:number,n:number,candidate:number,target:number,sameScope:number,sameAction:number,replay:number,out:number):number;validate_task_metadata(p:number,count:number,present:number):number;plan_link_write(p:number,n:number,live:number,ids:number,mode:number,target:number,candidate:number,from:number,to:number,kind:number,out:number,capacity:number):number;fold_typed_link_claims(r:number,n:number,o:number,m:number,identities:number,out:number,capacity:number):number;typed_link_requires_events(from:number,to:number,same:number,kind:number,blocking:number):number;memory:WebAssembly.Memory;allocate(n:number):number;release(p:number,n:number):void;fold_typed_links(r:number,n:number,o:number,m:number,identities:number,out:number,capacity:number):number};
let engine:LinkCore|undefined;
export function linkKernel():LinkCore{if(!engine){const bytes=Uint8Array.from(atob(TASKANDEYE_LINK_KERNEL_BASE64),c=>c.charCodeAt(0));engine=new WebAssembly.Instance(new WebAssembly.Module(bytes),{}).exports as unknown as LinkCore;}return engine;}
const fail=(why:string):never=>{throw new Error('Native links: '+why+'. Preserve the source and regenerate; no data was changed.');};
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const natural=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=0xffffffff;
const kinds=['fs','ss','ff','sf','reference'];
const wide=(x:bigint):[number,number]=>{const n=BigInt.asUintN(64,x);return[Number(n&0xffffffffn),Number(n>>32n)];};
function created(value:unknown):number{if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)||value.startsWith('0000-'))return fail('invalid authored timestamp');const n=Date.parse(value);if(!Number.isSafeInteger(n)||new Date(n).toISOString()!==value)return fail('invalid authored calendar');return n+62135596800000;}
function foldLogs(source:Pick<NativeSource,'nodes'>,parse:(text:string)=>unknown,web:boolean):LinkState{
 if(!Array.isArray(source.nodes)||source.nodes.length>(web?11000:NATIVE_RAW_LOG_LIMIT))return fail('invalid node logs');
 const identities=new Set<string>(),logs:{owner:string;records:Record<string,unknown>[]}[]=[],owners=new Set<string>();let count=0;
 const refs:Ref[]=[];
 for(const n of source.nodes){if(!uuid(n?.id)||owners.has(n.id)||typeof n.jsonl!=='string')return fail('duplicate or invalid owner');owners.add(n.id);identities.add(n.id);if(n.jsonl&&!n.jsonl.endsWith('\n'))return fail('JSONL requires final LF');const records:Record<string,unknown>[]=[];
  for(const line of n.jsonl?n.jsonl.slice(0,-1).split('\n'):[]){const r=parse(line);if(!object(r)||r.nodeID!==n.id||!natural(r.seq)||r.seq===0||!natural(r.baseRev)||typeof r.opID!=='string'||!Array.isArray(r.ops)||!r.ops.length||r.ops.length>(web?100001:1000))return fail('record envelope or owner mismatch');records.push(r);if(++count>1_000_000||records.length>(web?100000:10000))return fail('record allocation bound');
   for(const op of r.ops){if(!object(op)||typeof op.op!=='string')return fail('invalid operation');if(!['set_link','clear_link'].includes(op.op)){if(!['set_title','set_field','insert_block','replace_block','delete_block','move_block'].includes(op.op))return fail('unsupported operation '+op.op);continue;}
    const keys=op.op==='clear_link'?['op','link']:['op','link','from','to','type','lag','blocking','created_at','note'];if(Object.keys(op).length!==keys.length||keys.some(k=>!Object.hasOwn(op,k))||!uuid(op.link))return fail('invalid closed link payload');identities.add(op.link);
    if(op.op==='set_link'){if(!uuid(op.from)||!uuid(op.to)||typeof op.type!=='string'||!kinds.includes(op.type)||typeof op.lag!=='number'||!Number.isSafeInteger(op.lag)||typeof op.blocking!=='boolean'||!(op.note===null||typeof op.note==='string'&&[...op.note].length>=1&&[...op.note].length<=1000&&!op.note.includes('\n')&&![...op.note].some(c=>{const n=c.codePointAt(0)!;return n>=0xd800&&n<=0xdfff;})&&op.note.normalize('NFC')===op.note))return fail('invalid link payload scalar');created(op.created_at);identities.add(op.from);identities.add(op.to);}
   }
  }logs.push({owner:n.id,records});
 }
 const ids=[...identities].sort(),indices=new Map(ids.map((id,i)=>[id,i])),recordWords:number[]=[],opWords:number[]=[];
 for(const log of logs)for(const r of log.records){const start=refs.length;
  for(const value of r.ops as Record<string,unknown>[]){if(value.op!=='set_link'&&value.op!=='clear_link')continue;const op=value as unknown as Ref['op'];refs.push({owner:log.owner,record:r,op});if(op.op==='clear_link')opWords.push(indices.get(op.link)!,1,0xffffffff,0xffffffff,0xffffffff,0,0,0,0,0,0);else opWords.push(indices.get(op.link)!,0,indices.get(op.from)!,indices.get(op.to)!,kinds.indexOf(op.type),...wide(BigInt(op.lag)),Number(op.blocking),...wide(BigInt(created(op.created_at))),0);}
  recordWords.push(indices.get(log.owner)!,indices.get(r.nodeID as string)!,r.seq as number,r.baseRev as number,start,refs.length-start);
 }
 const empty:NativeLinkSnapshot={links:{},link_ops:{},contested:[],shadowed:[]};const state:LinkState={snapshot:empty,claims:[]};if(!ids.length)return state;
 const words=recordWords.length+opWords.length+refs.length*(web?10:5);if(words>6_000_000)return fail('link allocation bound');if(!words)return state;
 const core=linkKernel(),p=core.allocate(words);if(!p)return fail('link memory unavailable');
 try{let memory=new Uint32Array(core.memory.buffer,p,words);memory.set(recordWords);memory.set(opWords,recordWords.length);const out=p+(recordWords.length+opWords.length)*4,result=core.fold_typed_links(p,count,p+recordWords.length*4,refs.length,ids.length,out,refs.length)>>>0;if(result===0xffffffff||result>refs.length)return fail('invalid link ownership, lag or log context');memory=new Uint32Array(core.memory.buffer,out,result*5);
  for(let i=0;i<result;i++){const[owner,link,index,contested,shadowed]=memory.subarray(i*5,i*5+5),ref=refs[index];if(!ref||ref.op.op!=='set_link'||ids[owner]!==ref.owner||ids[link]!==ref.op.link||contested>1||shadowed>1)return fail('invalid shared-core result');const{op:_op,link:_link,note,...row}=ref.op;empty.links[_link]={...row,...(note===null?{}:{note})};empty.link_ops[_link]=ref.record.opID as string;if(contested)empty.contested.push(_link);if(shadowed)empty.shadowed.push(_link);}
  if(web){const cp=out+refs.length*20,n=core.fold_typed_link_claims(p,count,p+recordWords.length*4,refs.length,ids.length,cp,refs.length)>>>0;if(n===0xffffffff||n>refs.length)return fail('invalid shared owner claims');const values=new Uint32Array(core.memory.buffer,cp,n*5);for(let i=0;i<n;i++){const[owner,link,index,contested]=values.subarray(i*5,i*5+5),ref=refs[index];if(!ref||ref.op.op!=='set_link'||ids[owner]!==ref.owner||ids[link]!==ref.op.link||contested>1)return fail('invalid shared owner claim result');const{op:_op,link:_link,note,...row}=ref.op;state.claims.push({owner:ids[owner],id:_link,row:{...row,...(note===null?{}:{note})},opID:ref.record.opID as string,contested:!!contested});}}
  return state;
 }finally{core.release(p,words);}
}

function foldNativeLinks(source:Pick<NativeSource,'nodes'>,parse:(text:string)=>unknown):NativeLinkSnapshot{return foldLogs(source,parse,false).snapshot;}
// Wider scratch bounds do not widen the native-source importer wrapper above.
export function foldWebLinkLogs(source:Pick<NativeSource,'nodes'>,parse:(text:string)=>unknown):LinkState{return foldLogs(source,parse,true);}

export function linkSnapshotJSON(value:unknown):string{
 const ordered=(x:unknown):unknown=>Array.isArray(x)?x.map(ordered):object(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,ordered(x[k])])):x;
 return JSON.stringify(ordered(value));
}
export function nativeLinkSnapshot(source:Pick<NativeSource,'nodes'>,snapshot:unknown,parse:(s:string)=>unknown):NativeLinkSnapshot|undefined{
 const has=source.nodes.some(n=>n.jsonl.trimEnd().split('\n').filter(Boolean).some(line=>{const r=parse(line);return object(r)&&Array.isArray(r.ops)&&r.ops.some(op=>object(op)&&(op.op==='set_link'||op.op==='clear_link'));}));
 if(!has&&snapshot===undefined)return undefined;
 if(snapshot===undefined)return fail('missing shared link snapshot');
 const folded=foldNativeLinks(source,parse);if(linkSnapshotJSON(folded)!==linkSnapshotJSON(snapshot))return fail('source/snapshot coverage mismatch');return folded;
}

export function assertNativeLinkSupport(links:NativeLinkSnapshot|undefined,live:Set<string>):void{
 if(!links)return;
 for(const[id,r]of Object.entries(links.links)){const result=linkKernel().typed_link_requires_events(Number(live.has(r.from)),Number(live.has(r.to)),Number(r.from===r.to),kinds.indexOf(r.type),Number(r.blocking))>>>0;
  if(result===1)throw new Error('Native links/'+id+': blocking typed dependency requires the shared event-graph adapter; keep this export for the next supported build, without deleting the edge. No data was changed.');
  if(result!==0)return fail('invalid dependency support result');
 }
}
