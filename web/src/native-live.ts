import type{Workspace}from'./model';
import{validate,workspaceFeatures,timestamp}from'./model';
import{mapNativeProjection}from'./native-migration';
import{nativeHash,parseNativeBridge,strictNativeJSON,type NativeImport,type NativeSource}from'./native-schema';
import{digest}from'./personal-schema';
type Undo={at:number;remove:string[];insert:string[]};
type NativeLiveCheckpoint={bridgeSHA256:string;sourceSHA256:string;observedAt:number;undo:Undo[]};
type NativeLiveLog={kind:'tree'|'node'|'time';id:string;records:number;head:number;sha256:string};
export type NativeLive={version:1;original:Omit<NativeImport,'bridgeJSON'>;checkpoints:NativeLiveCheckpoint[];archive:Record<string,string>};
type NativeLivePreview={version:1;expected:string;expectedSourceSHA256:string;bridgeJSON:string;bridgeSHA256:string;observedAt:number;reviewSHA256:string};
function fail(reason:string):never{throw Error('Native live continuity: '+reason+'. No data was changed.');}
function same(a:unknown,b:unknown):boolean{
 if(a===b)return true;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((value,i)=>same(value,b[i]));
 if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
 const x=a as Record<string,unknown>,y=b as Record<string,unknown>,keys=Object.keys(x).sort(),other=Object.keys(y).sort();
 return keys.length===other.length&&keys.every((key,i)=>key===other[i]&&same(x[key],y[key]));
}
function logs(source:NativeSource):{kind:NativeLiveLog['kind'];id:string;raw:string}[]{return[{kind:'tree',id:source.workspace,raw:source.tree},...source.nodes.map(n=>({kind:'node' as const,id:n.id,raw:n.jsonl})),{kind:'time',id:source.workspace,raw:source.time}];}
function records(raw:string):string[]{
 if(raw==='')return[];const rows=raw.split('\n');if(rows.at(-1)==='')rows.pop();if(rows.some(r=>!r))fail('empty canonical record');return rows;
}
function checkpoint(bridgeJSON:string,observedAt:number,policy:Workspace['dependencyPolicy']){
 const{bridge,source}=parseNativeBridge(bridgeJSON,policy),operations=new Set<string>(),identities=new Set<string>();
 logs(source).forEach(log=>{
  const key=log.kind+':'+log.id;if(identities.has(key))fail('duplicate log identity');identities.add(key);
  const rows=records(log.raw);let head=0,timeLog:string|undefined;
  for(const raw of rows){
   // Parse only the envelope; the original record string is never reserialized.
   const r=strictNativeJSON(raw,true)as Record<string,unknown>,counter=log.kind==='time'?r.commit:r.seq;
   if(!r||!Number.isSafeInteger(counter)||counter!==head+1||typeof r.opID!=='string'||!r.opID||operations.has(r.opID))fail('canonical counter or operation identity reused/reordered');
   if(log.kind==='time'){
    if(r.workspace!==source.workspace||typeof r.logID!=='string'||!r.logID||timeLog!==undefined&&r.logID!==timeLog||!Number.isSafeInteger(r.seq)||r.seq!==counter)fail('time log identity/counter fork');timeLog=r.logID;
   }else if(r.nodeID!==log.id)fail('canonical log identity fork');
   operations.add(r.opID);head=counter as number;
  }
  if(log.kind==='time'&&(bridge.snapshot.timeHead!==head||timeLog!==undefined&&bridge.snapshot.timeLogID!==timeLog))fail('time checkpoint disagrees');
  if(log.kind==='node'){const n=bridge.snapshot.nodes.find(n=>n.id===log.id);if(n&&n.head!==head)fail('node checkpoint disagrees');}
 });
 return{bridgeJSON,bridgeSHA256:nativeHash(bridgeJSON),sourceSHA256:bridge.sourceSHA256,observedAt};
}
function extension(before:string,after:string,policy:Workspace['dependencyPolicy']):void{
 const a=parseNativeBridge(before,policy),b=parseNativeBridge(after,policy);
 if(a.bridge.sourceSHA256===b.bridge.sourceSHA256)fail('source has not advanced; supplied projection changes require a fresh converter');
 for(const key of ['format','workspace','name','colours']as const)if(!same(a.source[key],b.source[key]))fail('source metadata/identity fork: '+key);
 if(a.source.provenance.kind!==b.source.provenance.kind)fail('source provenance kind fork');
 if(a.bridge.snapshot.timeLogID!==b.bridge.snapshot.timeLogID)fail('time log identity fork');
 const next=logs(b.source);
 for(const old of logs(a.source)){
  const current=next.find(n=>n.kind===old.kind&&n.id===old.id);if(!current)fail('missing canonical log '+old.id);
  const prefix=records(old.raw),rows=records(current.raw);
  if(rows.length<prefix.length||prefix.some((r,i)=>r!==rows[i]))fail('canonical record bytes changed, removed or reordered');
 }
}
// Content-defined boundaries resynchronize after an insertion without splitting UTF-16 pairs.
function chunks(raw:string):string[]{
 const out:string[]=[];let start=0,rolling=0;
 for(let i=0;i<raw.length;i++){
  const code=raw.charCodeAt(i);
  if(code>=0xd800&&code<=0xdbff){
   if(i+1>=raw.length||raw.charCodeAt(i+1)<0xdc00||raw.charCodeAt(i+1)>0xdfff)fail('invalid Unicode');
   if(i-start===4095){out.push(raw.slice(start,i));start=i;rolling=0;}
  }
  else if(code>=0xdc00&&code<=0xdfff&&(i===0||raw.charCodeAt(i-1)<0xd800||raw.charCodeAt(i-1)>0xdbff))fail('invalid Unicode');
  rolling=((rolling<<1)+Math.imul(code+1,2654435761))>>>0;
  const size=i+1-start;
  if(!(code>=0xd800&&code<=0xdbff)&&(size>=4096||size>=512&&(rolling&2047)===0)){out.push(raw.slice(start,i+1));start=i+1;rolling=0;}
 }
 if(start<raw.length)out.push(raw.slice(start));return out;
}
function exactKeys(value:object,keys:string[]):void{if(!value||Object.keys(value).sort().join(',')!==keys.sort().join(','))fail('unknown or missing ledger field');}
function undo(current:string[],previous:string[]):Undo[]{
 const positions=(a:string[])=>{const m=new Map<string,number>();a.forEach((h,i)=>m.set(h,m.has(h)?-1:i));return m;};
 const a=positions(current),b=positions(previous),pairs:{x:number;y:number;prev:number}[]=[],tails:number[]=[];
 current.forEach((h,x)=>{const y=b.get(h);if(a.get(h)!==x||y===undefined||y<0)return;
  let lo=0,hi=tails.length;while(lo<hi){const mid=(lo+hi)>>>1;if(pairs[tails[mid]].y<y)lo=mid+1;else hi=mid;}
  pairs.push({x,y,prev:lo?tails[lo-1]:-1});tails[lo]=pairs.length-1;
 });
 const anchors:{x:number;y:number}[]=[];let i=tails.at(-1)??-1;while(i>=0){anchors.push(pairs[i]);i=pairs[i].prev;}anchors.reverse();anchors.push({x:current.length,y:previous.length});
 const patches:Undo[]=[];let x=0,y=0;
 for(const anchor of anchors){let endX=anchor.x,endY=anchor.y;
  while(x<endX&&y<endY&&current[x]===previous[y]){x++;y++;}
  while(endX>x&&endY>y&&current[endX-1]===previous[endY-1]){endX--;endY--;}
  if(x!==endX||y!==endY)patches.push({at:x,remove:current.slice(x,endX),insert:previous.slice(y,endY)});
  x=anchor.x+1;y=anchor.y+1;
 }
 return patches;
}
function reverse(list:string[],patches:Undo[]):string[]{
 if(!Array.isArray(patches))fail('invalid undo patches');let end=0,lastAt=-1;const out:string[]=[];
 for(const p of patches){
  exactKeys(p,['at','remove','insert']);
  if(!Number.isSafeInteger(p.at)||p.at<end||p.at<=lastAt||p.at>list.length||!Array.isArray(p.remove)||!Array.isArray(p.insert)||!p.remove.length&&!p.insert.length||p.at+p.remove.length>list.length)fail('invalid patch index/overlap');
  for(const h of [...p.remove,...p.insert])if(typeof h!=='string'||!/^([a-f0-9]{64})$/.test(h))fail('invalid chunk reference');
  for(let i=0;i<p.remove.length;i++)if(list[p.at+i]!==p.remove[i])fail('removed chunk hash mismatch');
  for(let i=end;i<p.at;i++)out.push(list[i]);for(const h of p.insert)out.push(h);end=p.at+p.remove.length;lastAt=p.at;
 }
 for(let i=end;i<list.length;i++)out.push(list[i]);return out;
}
function reconstruct(w:Workspace):string[]{
 const live=w.nativeLive!;exactKeys(live,['version','original','checkpoints','archive']);
 exactKeys(live.original,['version','bridgeSHA256','sourceSHA256','importedAt']);
 if(live.version!==1||live.original.version!==1||!timestamp(live.original.importedAt)||!Array.isArray(live.checkpoints)||!live.checkpoints.length||!live.archive||Array.isArray(live.archive)||typeof live.archive!=='object')fail('invalid ledger');
 const active=chunks(w.nativeImport!.bridgeJSON),available=new Map<string,string>();
 for(const raw of active){const h=nativeHash(raw);if(available.has(h)&&available.get(h)!==raw)fail('chunk collision');available.set(h,raw);}
 const archived=new Set<string>(),used=new Set<string>();
 for(const [h,raw]of Object.entries(live.archive)){
  if(typeof raw!=='string'||!raw.length||raw.length>4096||nativeHash(raw)!==h||available.has(h))fail('corrupt or redundant chunk');chunks(raw);available.set(h,raw);archived.add(h);
 }
 let list=active.map(nativeHash);const result:string[]=[w.nativeImport!.bridgeJSON];
 for(let i=live.checkpoints.length-1;i>=0;i--){
  const c=live.checkpoints[i];exactKeys(c,['bridgeSHA256','sourceSHA256','observedAt','undo']);
  if(nativeHash(result[result.length-1])!==c.bridgeSHA256)fail('checkpoint bridge hash mismatch');
  list=reverse(list,c.undo);
  const text:string[]=[];for(const h of list){const raw=available.get(h);if(raw===undefined)fail('missing chunk');if(archived.has(h))used.add(h);text.push(raw);}
  result.push(text.join(''));
 }
 if(used.size!==archived.size)fail('unused archive chunk');
 result.reverse();if(nativeHash(result[0])!==live.original.bridgeSHA256)fail('original bridge hash mismatch');return result;
}
const validatedKeys:string[]=[];
function validationKey(w:Workspace):string{return JSON.stringify({live:w.nativeLive,active:w.nativeImport,id:w.id,version:w.version,policy:w.dependencyPolicy,features:w.requiredFeatures});}
function remember(w:Workspace):void{const key=validationKey(w);if(!validatedKeys.includes(key)){validatedKeys.push(key);if(validatedKeys.length>2)validatedKeys.shift();}}
export function validateNativeLive(w:Workspace):void{
 const live=w.nativeLive;
 if(live===undefined){if(w.requiredFeatures?.includes('native-live-continuity-v1'))fail('missing ledger');return;}
 if(!live||!w.nativeImport||w.version!==2||!w.requiredFeatures?.includes('native-live-continuity-v1'))fail('invalid ledger');
 const key=validationKey(w);if(validatedKeys.includes(key))return;
 const bridges=reconstruct(w),original=checkpoint(bridges[0],live.original.importedAt,w.dependencyPolicy);
 if(original.sourceSHA256!==live.original.sourceSHA256||parseNativeBridge(bridges[0],w.dependencyPolicy).source.workspace!==w.id)fail('original identity/hash mismatch');
 let previous=original;
 for(let i=0;i<live.checkpoints.length;i++){
  const c=live.checkpoints[i];if(!timestamp(c.observedAt)||c.observedAt<previous.observedAt)fail('invalid observation timestamp');
  const expected=checkpoint(bridges[i+1],c.observedAt,w.dependencyPolicy);
  if(c.sourceSHA256!==expected.sourceSHA256||c.bridgeSHA256!==expected.bridgeSHA256)fail('checkpoint hash mismatch');
  extension(previous.bridgeJSON,expected.bridgeJSON,w.dependencyPolicy);previous=expected;
 }
 exactKeys(w.nativeImport,['version','bridgeJSON','bridgeSHA256','sourceSHA256','importedAt']);
 if(w.nativeImport.importedAt!==live.original.importedAt||w.nativeImport.version!==1||w.nativeImport.bridgeJSON!==previous.bridgeJSON||w.nativeImport.bridgeSHA256!==previous.bridgeSHA256||w.nativeImport.sourceSHA256!==previous.sourceSHA256)fail('active bridge is not the ledger head');
 remember(w);
}
export function nativeLiveOriginal(w:Workspace):NativeImport{
 validateNativeLive(w);if(!w.nativeImport)fail('missing original import');
 return w.nativeLive?{...w.nativeLive.original,bridgeJSON:reconstruct(w)[0]}:{...w.nativeImport};
}
export function assertNativeLiveUpgrade(before:Workspace,after:Workspace):void{
 if(!before.nativeLive){
  if(after.nativeLive){validateNativeLive(after);if(!before.nativeImport||!same(before.nativeImport,nativeLiveOriginal(after)))fail('first live checkpoint must retain the accepted original import');}return;
 }
 validateNativeLive(before);validateNativeLive(after);const a=before.nativeLive,b=after.nativeLive;
 if(!b||!same(a.original,b.original)||b.checkpoints.length<a.checkpoints.length||a.checkpoints.some((c,i)=>!same(c,b.checkpoints[i]))||nativeLiveOriginal(before).bridgeJSON!==nativeLiveOriginal(after).bridgeJSON)fail('retained live history cannot be deleted or replaced');
}
const carried=['drafts','editDrafts','nativeConversationVisibility']as const;
export function assertNativeProjection(current:Workspace,bridgeJSON=current.nativeImport?.bridgeJSON):void{
 if(!current.nativeImport||!bridgeJSON)fail('requires an explicit original Native import');
 const reference=parseNativeBridge(bridgeJSON,current.dependencyPolicy);
 if(reference.bridge.sourceSHA256!==current.nativeImport.sourceSHA256)fail('projection reference source differs');
 const baseline=mapNativeProjection(bridgeJSON,current.nativeImport.importedAt,current.dependencyPolicy).workspace;
 const ignored=new Set<string>(['nativeLive','requiredFeatures',...carried]);
 if(bridgeJSON!==current.nativeImport.bridgeJSON)ignored.add('nativeImport');
 for(const key of new Set([...Object.keys(current),...Object.keys(baseline)])){
  if(!ignored.has(key)&&!same(current[key as keyof Workspace],baseline[key as keyof Workspace]))fail('unsupported web overlay: '+key);
 }
 if(current.personalAcks?.length)fail('source-pinned personal acknowledgments need an explicit adapter');
}
function transition(current:Workspace,bridgeJSON:string,observedAt:number):Workspace{
 validate(current);if(!current.nativeImport)fail('requires an explicit original Native import');
 if(!timestamp(observedAt)||observedAt<(current.nativeLive?.checkpoints.at(-1)?.observedAt??current.nativeImport.importedAt))fail('invalid observation timestamp');
 assertNativeProjection(current);
 const c=checkpoint(bridgeJSON,observedAt,current.dependencyPolicy);
 if(c.bridgeSHA256===current.nativeImport.bridgeSHA256)fail('bridge has not advanced');
 extension(current.nativeImport.bridgeJSON,bridgeJSON,current.dependencyPolicy);
 const out=mapNativeProjection(bridgeJSON,current.nativeImport.importedAt,current.dependencyPolicy).workspace;
 for(const key of carried)if(Object.hasOwn(current,key))Object.assign(out,{[key]:structuredClone(current[key])});
 const {bridgeJSON:originalJSON,...original}=current.nativeImport;
 out.nativeLive=current.nativeLive?structuredClone(current.nativeLive):{version:1,original,checkpoints:[],archive:{}};
 const oldChunks=chunks(originalJSON),newChunks=chunks(bridgeJSON),available=new Map<string,string>(Object.entries(out.nativeLive.archive));
 for(const raw of oldChunks){const h=nativeHash(raw);if(available.has(h)&&available.get(h)!==raw)fail('chunk collision');available.set(h,raw);}
 for(const raw of newChunks){const h=nativeHash(raw);if(available.has(h)&&available.get(h)!==raw)fail('chunk collision');available.delete(h);}
 out.nativeLive.archive=Object.fromEntries(available);
 const oldHashes=oldChunks.map(nativeHash),newHashes=newChunks.map(nativeHash),patches=undo(newHashes,oldHashes),restored=reverse(newHashes,patches);
 if(restored.length!==oldHashes.length||restored.some((h,i)=>h!==oldHashes[i]))fail('undo encoding differs from the previous bridge');
 out.nativeLive.checkpoints.push({bridgeSHA256:c.bridgeSHA256,sourceSHA256:c.sourceSHA256,observedAt,undo:patches});out.version=2;
 out.requiredFeatures=[...new Set([...(current.requiredFeatures??[]),...workspaceFeatures(out)])].sort();
 remember(out);return validate(out);
}
export function previewNativeLive(current:Workspace,bridgeJSON:string,observedAt:number):NativeLivePreview{
 transition(current,bridgeJSON,observedAt);
 const p={version:1 as const,expected:digest(current),expectedSourceSHA256:current.nativeImport!.sourceSHA256,bridgeJSON,bridgeSHA256:nativeHash(bridgeJSON),observedAt};
 return{...p,reviewSHA256:digest(p)};
}
export function applyNativeLive(current:Workspace,preview:NativeLivePreview):Workspace{
 const{reviewSHA256,...p}=preview;
 if(p.version!==1||digest(p)!==reviewSHA256||digest(current)!==p.expected||current.nativeImport?.sourceSHA256!==p.expectedSourceSHA256||nativeHash(p.bridgeJSON)!==p.bridgeSHA256)fail('stale or changed preview');
 return transition(current,p.bridgeJSON,p.observedAt);
}
