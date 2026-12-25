import{nativeOriginalHistory}from'./native-original-history';
import{nativeManualPlanning}from'./native-manual-planning';
import{nativeOccurrenceContext}from'./native-occurrence';
import{planDuration,legacyDurationImport}from'./estimate-duration';
import{validateBasicDates,type BasicDates}from'./basic-dates';
import{validateMetadata,type TaskMetadata}from'./task-metadata';
export const NATIVE_SUPPORTED_FIELDS=new Set(['repeat_mode','rrule','repeat_interval','repeat_horizon','scheduled_start','day_allocation','instance_of','occurrence_key','materialised_complete','assignee','qa_exchange','node_activity','kind','status','completable','counts_in_rollups','consequence_class','class_source','deadline_hardness','hard_deadline','soft_target','next_review_at','due','estimate','hold_until','promised_to','origin_source','tags','priority','archive_tier','archive_summary','archived_at','completed_at','completed_by','created_at','created_by','updated_at','ref','ref_number']);
import{nativeLinkSnapshot,assertNativeLinkSupport,linkSnapshotJSON,NATIVE_RAW_LOG_LIMIT,type NativeLinkSnapshot}from'./native-links';
import {sha256} from '@noble/hashes/sha2.js';import{bytesToHex}from'@noble/hashes/utils.js';
import type{Workspace,Entry,Task}from'./model';
export const nativeHash=(s:string):string=>bytesToHex(sha256(new TextEncoder().encode(s)));
export type NativeAttribution={sourceSHA256:string;actor:'local'|'astra';recordAuthor:string;operationId:string;generation:number;protocol?:'legacy-exchange-v1';legacyRevision?:number};
export type NativeImport={version:1;bridgeJSON:string;sourceSHA256:string;bridgeSHA256:string;importedAt:number};
type NativeMessage={id:string;sequence:number;author:'local'|'astra';model:string|null;text:string;generation:number;replyTo:string|null;committedHead:number;legacyRevision?:number;deleted?:boolean};
export type NativeActivity={version:number;generation:number;messages:NativeMessage[];readGeneration:number;consumedGeneration:number;lastMutation:{committed_head:number;node_id:string;mutation_id:string;actor:string;semantic_hash:string;message_id:string|null};incoming:unknown};
export type NativeRecord={nodeID:string;opID:string;ts:string;author:string;seq:number;agent?:unknown;ops?:{op:string;field?:string;value?:unknown}[]};
type NativeExchange={version:1;requestID:string;requestHash:string;from:'local'|'astra';to:'local'|'astra';model?:string|null;proposedDefault:string;replies:{revision:number;author:'local'|'astra';model?:string|null;text:string}[];consumedAnswerRevision:number;requestSeen:boolean};
export type NativeNode={id:string;parent:string|null;rank:string;title:string;body:string;fields:Record<string,unknown>;head:number;fieldSnapshot:unknown;activity:{assignee:string|null;messages:NativeMessage[];legacy:NativeExchange|null;readGeneration:number;consumedGeneration:number};activityHistory:{record:NativeRecord;activity:NativeActivity}[];legacyHistory?:{record:NativeRecord;exchange:NativeExchange;replyIDs:string[]}[]};
type NativeDraftPayload={title:string;body:string;captureID?:string|null;parentID?:string|null;baseRevision?:number|null;assignee?:string|null;mutationID?:string|null;localRevision?:number|null;replyTo?:string|null;messageID?:string|null;withdrawal?:boolean|null};
type NativeSourceDraft={version:1;key:string;value:NativeDraftPayload};
type NativeDraftSaved={title:string;body:string;assignee:string|null};
type NativeDraftSnapshot={key:string;baseRevision:number|null;base:NativeDraftSaved|null;saved:NativeDraftSaved;head:number};
export type NativeDraftFields={title:string;context:string;assignedActorId:string|null};
export type NativeTaskDraft=NativeDraftFields&{key:string;webRevision:number};
export type NativeDraftDecision={id:string;key:string;kind:'apply'|'keep-saved';at:number;author:'local';model:null;webRevision:number;before:NativeDraftFields;proposal:NativeDraftFields};
type NativeCaptureSnapshot={key:'capture';receipt:string|null;matches:{nodeID:string;record:NativeRecord;receipt:string;match:'exact'|'changed';live:boolean}[]};
export type NativeCaptureFields={title:string;context:string;parent:string|null};
export type NativeCaptureDraft=NativeCaptureFields&{webRevision:number};
export type NativeCaptureDecision={id:string;kind:'create'|'use-existing'|'keep-source';at:number;author:'local';model:null;webRevision:number;proposal:NativeCaptureFields;taskId:string|null;separateAcknowledged:boolean};
type NativeMessageDraftSnapshot={key:string;taskId:string;head:number;semanticHash:string;mutationID:string|null;matches:{record:NativeRecord;receipt:NativeActivity['lastMutation'];match:'exact'|'collision'}[]};
export type NativeMessageDraftFields={text:string;replyTo:string|null};
export type NativeMessageRecovery=NativeMessageDraftFields&{key:string;taskId:string;webRevision:number};
export type NativeMessageDraftDecision={id:string;key:string;taskId:string;kind:'stage'|'use-existing'|'keep-source';at:number;author:'local';model:null;webRevision:number;proposal:NativeMessageDraftFields;separateAcknowledged:boolean;webDraftId:string|null;sourceMessageId:string|null;targetRevision:string|null;recipientId:string|null};
export type NativeMessageAmendment={id:string;taskId:string;messageId:string;sourceSHA256:string;kind:'edit'|'withdraw'|'restore';at:number;author:'local';model:null;acknowledged:true;previous:string|null;beforeRevision:string;beforeWithdrawnAt:number|null;afterRevision:string;afterWithdrawnAt:number|null;text:string|null};
type NativeAmendmentTarget={text:string;actor:'local'|'astra';withdrawn:boolean};
type NativeAmendmentDraftSnapshot={key:string;taskId:string;operation:'edit'|'withdraw';messageId:string;head:number;baseRevision:number|null;base:NativeAmendmentTarget|null;current:NativeAmendmentTarget|null;semanticHash:string;mutationID:string|null;matches:NativeMessageDraftSnapshot['matches']};
export type NativeAmendmentRecovery={key:string;taskId:string;operation:'edit'|'withdraw';messageId:string;text:string;webRevision:number};
export type NativeAmendmentDraftDecision={id:string;key:string;taskId:string;messageId:string;kind:'stage-edit'|'withdraw'|'use-existing'|'keep-source';at:number;author:'local';model:null;webRevision:number;proposal:{text:string};separateAcknowledged:boolean;reviewedRevision:string|null;reviewedHead:string|null;localAmendmentId:string|null;stagedEdit:{messageId:string;expectedRevision:string;expectedText:string;text:string;expectedAmendmentHead:string|null}|null};
type NativeRawTaskDraftSnapshot={key:string;placement:'tombstoned'|'unplaced';logSHA256:string|null;head:number|null;saved:NativeDraftSaved|null;baseRevision:number|null;base:NativeDraftSaved|null;baseStatus:'known'|'unknown'|'unavailable'};
export type NativeRawTaskFields=NativeCaptureFields&{destinationChosen:boolean};
export type NativeRawTaskDraft=NativeRawTaskFields&{key:string;webRevision:number};
export type NativeRawTaskDecision={id:string;key:string;kind:'create'|'keep-source';at:number;author:'local';model:null;webRevision:number;proposal:NativeRawTaskFields;separateAcknowledged:boolean;taskId:string|null;created:{id:string;parent:string|null;title:string;context:string}|null};
type NativeLegacyDraftSnapshot={key:string;kind:'capture'|'answer';taskId:string|null;destinationStatus:'live'|'tombstoned'|'unplaced';baseStatus:'unknown';receiptStatus:'unknown'};
type NativeOrphanSnapshot={key:string;taskId:string;operation:'append'|'edit'|'withdraw';placement:'live'|'tombstoned'|'unplaced';logSHA256:string|null;head:number|null;baseRevision:number|null;baseStatus:'known'|'unknown'|'unavailable';base:NativeAmendmentTarget|null;current:NativeAmendmentTarget|null;semanticHash:string|null;mutationID:string|null;matches:NativeMessageDraftSnapshot['matches']};
export type NativeOrphanFields={text:string;destination:string|null};
export type NativeOrphanDraft=NativeOrphanFields&{key:string;webRevision:number};
export type NativeOrphanDecision={id:string;key:string;kind:'stage'|'keep-source';at:number;author:'local';model:null;webRevision:number;proposal:NativeOrphanFields;separateAcknowledged:boolean;staged:{id:string;taskId:string;text:string;actorId:string;recipientId:string;replyTo:null}|null};
export type NativeHistoricalTime=Entry&{placement:'tombstoned'|'unplaced';nativeSource:NonNullable<Entry['nativeSource']>};
export type NativePendingSidecar={path:'pending-attempts.json'|'multi-reply-draft.json';rawJSON:string;sha256:string};
export type NativeSource={format:string;version:number;workspace:string;name:string;provenance:{kind:'constructed-fixture'|'explicit-export';description?:string};tree:string;nodes:{id:string;jsonl:string}[];time:string;colours:Record<string,number>;visibility:{archived:Record<string,string>};drafts:NativeSourceDraft[];pendingSidecars?:NativePendingSidecar[]};
export type NativeBridge=({format:'taskandeye-web-native-data';version:2;producer:'taskandeye-web-export/data-v2';requiredCapabilities:['legacy-draft-recovery-v1']}|{format:'taskandeye-web-native-bridge';version:1;producer:'taskandeye-web-export/v1'}|{format:'taskandeye-web-native-data';version:1;producer:'taskandeye-web-export/data-v1'})&{sourceJSON:string;sourceSHA256:string;snapshotJSON:string;snapshotSHA256:string;snapshot:{legacyCaptureDrafts?:NativeLegacyDraftSnapshot[];legacyAnswerDrafts?:NativeLegacyDraftSnapshot[];links?:NativeLinkSnapshot;workspace:string;name:string;tree:unknown;nodes:NativeNode[];taskDrafts?:NativeDraftSnapshot[];captureDrafts?:NativeCaptureSnapshot[];messageDrafts?:NativeMessageDraftSnapshot[];amendmentDrafts?:NativeAmendmentDraftSnapshot[];rawTaskDrafts?:NativeRawTaskDraftSnapshot[];orphanConversationDrafts?:NativeOrphanSnapshot[];timeLogID:string;timeHead:number;timeHeadHash:string|null;timeEntries:{id:string;source:string;sourceRef:string;currentChange:string;row:{node:string;start:string;end:string;note:string|null}|null;lastLiveRow:unknown}[]};coverage:{id:string;kind:'live'|'archive-only';reason:string;sourceLogSHA256:string;projectionPaths:string[]}[];projections:{path:string;text:string;sha256:string}[]};
const object=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const checkedNativeJSON=new Map<string,number>();
let checkedNativeJSONChars=0;
export function strictNativeJSON(text:string,opaqueNumbers=false):unknown{
  const mode=opaqueNumbers?2:1,checked=checkedNativeJSON.get(text);
  // Repeated source records need the same checks, but callers need independent parsed values.
  if(checked!==undefined&&(checked&mode)!==0)return JSON.parse(text);
  const frames:{object:boolean;keys:Set<string>;key:boolean}[]=[];
  // Check duplicate keys and opaque nesting before JSON.parse can discard keys
  // or allocate deeply nested pending values.
  for(const token of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\],:]/g)){
    const t=token[0],top=frames.at(-1);
    if(opaqueNumbers&&t[0]==='"'&&/[\ud800-\udfff]/u.test(JSON.parse(t)as string))throw Error('Pending native JSON contains an invalid Unicode escape.');
    if(t==='{'||t==='['){if(opaqueNumbers&&frames.length>=128)throw Error('Pending native JSON nesting exceeds128 levels.');frames.push({object:t==='{',keys:new Set(),key:t==='{'});}
    else if(t==='}'||t===']')frames.pop();else if(t===','&&top?.object)top.key=true;
    else if(t[0]==='"'&&top?.object&&top.key){const key=(JSON.parse(t)as string).normalize('NFC');if(top.keys.has(key))throw new Error('Duplicate JSON key in native export. Preserve the file and regenerate it.');top.keys.add(key);top.key=false;}
  }
  const value:unknown=JSON.parse(text);
  if(!opaqueNumbers){const stack:unknown[]=[value];while(stack.length){const v=stack.pop();if(typeof v==='number'&&!Number.isSafeInteger(v))throw new Error('Native export contains an unsupported non-exact JSON number.');if(Array.isArray(v)){for(const child of v)stack.push(child);}else if(object(v)){for(const child of Object.values(v))stack.push(child);}}}
  if(text.length<=8192){
    if(checked===undefined){
      while(checkedNativeJSON.size>=2048||checkedNativeJSONChars+text.length>2*1024*1024){const oldest=checkedNativeJSON.keys().next().value!;checkedNativeJSON.delete(oldest);checkedNativeJSONChars-=oldest.length;}
      checkedNativeJSONChars+=text.length;
      // A small substring must not retain its full source log as a cache key.
      checkedNativeJSON.set(JSON.parse(JSON.stringify(text))as string,mode);
    }else checkedNativeJSON.set(text,checked|mode);
  }
  return value;
}
let parsed:{text:string;policy:Workspace['dependencyPolicy'];value:{bridge:NativeBridge;source:NativeSource}}|undefined;
let hashed:{text:string;hash:string}|undefined;
const bridgeHash=(text:string):string=>{if(hashed?.text!==text)hashed={text,hash:nativeHash(text)};return hashed.hash;};
// One entry: the workspace's bridgeJSON is immutable, so repeated validate() and render calls see the same text and policy.
export function parseNativeBridge(text:string,dependencyPolicy?:Workspace['dependencyPolicy']):{bridge:NativeBridge;source:NativeSource}{
  if(parsed&&parsed.policy===dependencyPolicy&&parsed.text===text)return parsed.value;
  const value=parseBridge(text,dependencyPolicy);parsed={text,policy:dependencyPolicy,value};return value;
}
function parseBridge(text:string,dependencyPolicy?:Workspace['dependencyPolicy']):{bridge:NativeBridge;source:NativeSource}{
  if(dependencyPolicy!==undefined&&dependencyPolicy!=='native-events-v1')throw new Error('Unsupported dependency policy.');
  if(new TextEncoder().encode(text).length>48*1024*1024)throw new Error('Native bridge exceeds the48MiB import allocation bound.');
  const raw=strictNativeJSON(text)as NativeBridge;
  if(!object(raw)||typeof raw.snapshotJSON!=='string'||raw.snapshotSHA256!==nativeHash(raw.snapshotJSON))throw new Error('Native snapshot integrity check failed. Regenerate the bridge.');
  if(typeof raw.sourceJSON!=='string'||new TextEncoder().encode(raw.sourceJSON).length>16*1024*1024)throw new Error('Native source exceeds the 16 MiB import allocation bound. Preserve the file and regenerate.');
  const v={...raw,snapshot:strictNativeJSON(raw.snapshotJSON)}as NativeBridge;
  const dataOnly=v.format==='taskandeye-web-native-data'&&v.producer==='taskandeye-web-export/data-v1'||legacyEnvelope(v);
  if(!object(v)||!dataOnly&&(v.format!=='taskandeye-web-native-bridge'||v.producer!=='taskandeye-web-export/v1')||!(legacyEnvelope(v)?v.version===2:v.version===1)||typeof v.sourceJSON!=='string'||v.sourceSHA256!==nativeHash(v.sourceJSON)||!object(v.snapshot)||!Array.isArray(v.snapshot.nodes)||v.snapshot.nodes.length>1000||!Array.isArray(v.snapshot.timeEntries)||!Array.isArray(v.projections)||dataOnly&&v.projections.length!==0)throw new Error('Unsupported or corrupt native bridge. Use the explicit native export tool.');
  const s=strictNativeJSON(v.sourceJSON)as NativeSource;
  if(!object(s)||Object.keys(s).some(k=>!['format','version','workspace','name','provenance','tree','nodes','time','visibility','drafts','colours',...(s.version===2?['pendingSidecars']:[])].includes(k))||s.format!=='taskandeye-native-log-source'||![1,2].includes(s.version)||typeof s.workspace!=='string'||!s.workspace||typeof s.name!=='string'||s.workspace!==v.snapshot.workspace||s.name!==v.snapshot.name||!object(s.provenance)||!['constructed-fixture','explicit-export'].includes(s.provenance.kind)||typeof s.tree!=='string'||typeof s.time!=='string'||!Array.isArray(s.nodes)||s.nodes.length>NATIVE_RAW_LOG_LIMIT||!Array.isArray(s.drafts)||!object(s.visibility)||!object(s.visibility.archived)||!object(s.colours))throw new Error('Native source identity/metadata is invalid. No data was changed.');
  if(s.version===2){
   const pending=s.pendingSidecars,paths=new Set<string>();if(!Array.isArray(pending)||pending.length<1||pending.length>2)throw Error('Native source v2 requires one or two bounded pending sidecars.');
   for(const item of pending){if(!object(item)||Object.keys(item).some(k=>!['path','rawJSON','sha256'].includes(k))||!['pending-attempts.json','multi-reply-draft.json'].includes(item.path)||paths.has(item.path)||typeof item.rawJSON!=='string'||new TextEncoder().encode(item.rawJSON).length>4*1024*1024||item.sha256!==nativeHash(item.rawJSON))throw Error('Pending native sidecar is malformed or its exact bytes changed.');strictNativeJSON(item.rawJSON,true);paths.add(item.path);}
  }
  if(new Set(s.drafts.map(d=>d?.key)).size!==s.drafts.length)throw new Error('Duplicate native draft key; preserve and regenerate.');
  const sourceLogs=new Map<string,string>();for(const n of s.nodes){if(!object(n)||typeof n.id!=='string'||typeof n.jsonl!=='string'||sourceLogs.has(n.id))throw new Error('Duplicate or invalid native source node log.');sourceLogs.set(n.id,n.jsonl);}
  const ids=new Set<string>(),sourceIds=new Set(sourceLogs.keys());for(const n of v.snapshot.nodes){if(!object(n)||typeof n.id!=='string'||ids.has(n.id)||!sourceIds.has(n.id)||!(n.parent===null||typeof n.parent==='string')||typeof n.title!=='string'||!n.title.trim()||typeof n.body!=='string'||typeof n.rank!=='string'||!Number.isSafeInteger(n.head)||n.head<0||!object(n.fields)||!object(n.activity)||[n.activity.readGeneration,n.activity.consumedGeneration].some(g=>!Number.isSafeInteger(g)||g<0)||!Array.isArray(n.activityHistory))throw new Error('Invalid native node snapshot.');ids.add(n.id);}
  for(const n of v.snapshot.nodes)if(n.parent!==null&&!ids.has(n.parent))throw new Error('Native node refers to a missing live parent.');
  const paths=new Set<string>();for(const p of v.projections){if(!object(p)||typeof p.path!=='string'||!p.path||p.path.includes('\\')||p.path.includes('\0')||p.path.startsWith('/')||p.path.split('/').some(x=>!x||x==='.'||x==='..')||paths.has(p.path)||typeof p.text!=='string'||p.sha256!==nativeHash(p.text))throw new Error('Corrupt or unsafe native projection.');paths.add(p.path);}
  if(!Array.isArray(v.coverage)||v.coverage.length!==sourceLogs.size)throw new Error('Native supplied coverage must account for every source node log.');
  const covered=new Set<string>(),claimedPaths=new Set<string>(dataOnly?[]:['_workspace.md']);
  for(const c of v.coverage){if(!object(c)||typeof c.id!=='string'||covered.has(c.id)||!sourceLogs.has(c.id)||!['live','archive-only'].includes(c.kind)||typeof c.reason!=='string'||!c.reason||c.sourceLogSHA256!==nativeHash(sourceLogs.get(c.id)!)||!Array.isArray(c.projectionPaths)||c.projectionPaths.some(p=>typeof p!=='string'||!paths.has(p)||claimedPaths.has(p))||(c.kind==='live')!==ids.has(c.id))throw new Error('Native supplied coverage disagrees with live snapshots or source logs; regenerate and compare.');covered.add(c.id);
    if((dataOnly||c.kind==='archive-only')&&c.projectionPaths.length||!dataOnly&&c.kind==='live'&&c.projectionPaths.length!==2)throw new Error('Native supplied projection coverage is incomplete.');
    if(!dataOnly&&c.kind==='live'){const side=c.projectionPaths.filter(p=>p.endsWith('.attr.jsonl'));if(side.length!==1||!c.projectionPaths.includes(side[0].slice(0,-'.attr.jsonl'.length)+'.md'))throw new Error('Native projection coverage requires a matching Markdown and attribution sidecar pair.');}
    for(const p of c.projectionPaths){claimedPaths.add(p);if(p.endsWith('.attr.jsonl')){const text=v.projections.find(x=>x.path===p)!.text,lines=text.trimEnd().split('\n'),header=strictNativeJSON(lines[0])as {node:string;type:string};if(header.node!==c.id||header.type!=='header')throw new Error('Native sidecar node reference disagrees with supplied coverage.');const records=sourceLogs.get(c.id)!.trimEnd().split('\n').sort((a,b)=>Number((strictNativeJSON(a)as NativeRecord).seq)-Number((strictNativeJSON(b)as NativeRecord).seq));if(lines.length!==records.length+1)throw new Error('Native sidecar source record coverage is incomplete.');for(let i=0;i<records.length;i++){const side=strictNativeJSON(lines[i+1])as {record:unknown};if(JSON.stringify(side.record)!==JSON.stringify(strictNativeJSON(records[i])))throw new Error('Native sidecar record differs from source log.');}}}
  }
  if(claimedPaths.size!==paths.size||!dataOnly&&!paths.has('_workspace.md'))throw new Error('Native projection file is missing or unaccounted for.');
  for(const n of v.snapshot.nodes){const records=sourceLogs.get(n.id)!.trimEnd().split('\n').map(x=>strictNativeJSON(x)as NativeRecord);
    const activityWrites=records.flatMap(record=>(record.ops??[]).filter(op=>op.op==='set_field'&&op.field==='node_activity').map(op=>({record,activity:typeof op.value==='string'?strictNativeJSON(op.value):null}))).sort((a,b)=>a.record.seq-b.record.seq);
    if(JSON.stringify(activityWrites.map(e=>[e.record,e.activity]))!==JSON.stringify(n.activityHistory.map(e=>[e.record,e.activity])))throw new Error('Native activity source node record coverage is incomplete or inconsistent; regenerate without omitting history.');
    if(n.legacyHistory!==undefined&&!Array.isArray(n.legacyHistory))throw new Error('Invalid native legacy history.');
    const writes=records.filter(r=>r.ops?.some(op=>op.op==='set_field'&&op.field==='qa_exchange')).sort((a,b)=>a.seq-b.seq);
    if(writes.length!==(n.legacyHistory?.length??0)||writes.some((r,i)=>r.opID!==n.legacyHistory![i]?.record?.opID))throw new Error('Native legacy exchange source-write coverage is incomplete; regenerate without omitting source history.');for(const event of [...n.activityHistory,...(n.legacyHistory??[])]){const record=records.find(r=>r.opID===event.record?.opID);if(!record||JSON.stringify(record)!==JSON.stringify(event.record))throw new Error('Native activity producing record does not match exact source node record.');}}
  const links=nativeLinkSnapshot(s,v.snapshot.links,strictNativeJSON);if(dependencyPolicy===undefined)assertNativeLinkSupport(links,new Set(v.snapshot.nodes.map(n=>n.id)));
  if(dependencyPolicy)for(const n of v.snapshot.nodes){for(const key of Object.keys(n.fields))if(!NATIVE_SUPPORTED_FIELDS.has(key))throw new Error('Native typed rules: field '+key+' requires an explicit semantics adapter; preserve this source.');nativeCompletionFields(n,s);}
  for(const n of v.snapshot.nodes)nativeCapabilityFields(n,s);
  for(const n of v.snapshot.nodes){nativeBasicDateFields(n,s);nativeEstimateFields(n,s);nativeArchiveContext(n,s);nativeOccurrenceContext(n,s);nativeManualPlanning(n,s);nativeOriginalHistory(n,s);}
  nativeLegacyDraftSources(v,s);nativeTaskDraftSources(v,s);nativeCaptureSource(v,s);nativeMessageDraftSources(v,s);nativeAmendmentDraftSources(v,s);nativeRawTaskDraftSources(v,s);nativeOrphanSources(v,s);nativeTimeRows(v,s);
  return{bridge:v,source:s};
}
export function nativeCapabilityFields(n:NativeNode,source:NativeSource):Pick<Task,'kind'|'completable'|'countsInRollups'>{
 const fail=():never=>{throw new Error('Native node '+n.id+': label/capability projection or producing source write disagrees; preserve and regenerate. No data was changed.')};
 const snapshot=n.fieldSnapshot;if(!object(snapshot)||!object(snapshot.projection)||!object(snapshot.field_ops))return fail();
 const records=source.nodes.find(s=>s.id===n.id)?.jsonl.trimEnd().split('\n').map(line=>strictNativeJSON(line)as NativeRecord)??[];
 for(const key of ['kind','completable','counts_in_rollups']){const value=n.fields[key];if(value!==snapshot.projection[key])return fail();const opID=snapshot.field_ops[key];if(opID!==undefined){const record=records.find(r=>r.opID===opID),op=record?.ops?.filter(op=>op.op==='set_field'&&op.field===key).at(-1);if(!op||op.value!==(value??null))return fail();}else if(value!==undefined)return fail();}
 if(n.fields.kind!==undefined&&(typeof n.fields.kind!=='string'||n.fields.kind.length>64||!/^[A-Za-z][A-Za-z0-9_.:/-]*$/.test(n.fields.kind)||['true','false','yes','no','on','off','null','none','y','n','nan','inf'].includes(n.fields.kind.toLowerCase()))||['completable','counts_in_rollups'].some(k=>n.fields[k]!==undefined&&typeof n.fields[k]!=='boolean'))return fail();
 return{...(n.fields.kind!==undefined?{kind:n.fields.kind as string}:{}),...(n.fields.completable!==undefined?{completable:n.fields.completable as boolean}:{}),...(n.fields.counts_in_rollups!==undefined?{countsInRollups:n.fields.counts_in_rollups as boolean}:{})};
}
export function nativeMetadataFields(n:NativeNode,source:NativeSource):TaskMetadata{
 const fail=():never=>{throw new Error('Native metadata evidence '+n.id+': snapshot or producing source write disagrees. Preserve and regenerate; no data was changed.');};
 const snapshot=n.fieldSnapshot;if(!object(snapshot)||!object(snapshot.projection)||!object(snapshot.field_ops))return fail();
 const records=source.nodes.find(s=>s.id===n.id)?.jsonl.trimEnd().split('\n').filter(Boolean).map(line=>strictNativeJSON(line)as NativeRecord)??[],out:Record<string,unknown>={};
 for(const[native,current]of[['tags','tags'],['promised_to','promisedTo'],['origin_source','originSource']]){const value=n.fields[native];if(linkSnapshotJSON(value)!==linkSnapshotJSON(snapshot.projection[native]))return fail();const opID=snapshot.field_ops[native];if(opID!==undefined){const r=records.find(r=>r.opID===opID),op=r?.ops?.filter(o=>o.op==='set_field'&&o.field===native).at(-1);if(typeof opID!=='string'||r?.nodeID!==n.id||!op||linkSnapshotJSON(op.value)!==linkSnapshotJSON(value??null))return fail();}else if(value!==undefined)return fail();if(value!==undefined)out[current]=value;}
 return validateMetadata(out);
}
export function nativeCompletionFields(n:NativeNode,source:NativeSource):Pick<Task,'completedAt'>{
 const fail=():never=>{throw new Error('Native completion evidence '+n.id+': snapshot or producing source write disagrees; preserve and regenerate. No data was changed.')};
 const value=n.fields.completed_at,s=n.fieldSnapshot;if(!object(s)||!object(s.projection)||!object(s.field_ops)||value!==s.projection.completed_at)return fail();
 const opID=s.field_ops.completed_at;
 if(opID!==undefined){const records=source.nodes.find(r=>r.id===n.id)?.jsonl.trimEnd().split('\n').map(line=>strictNativeJSON(line)as NativeRecord)??[],r=records.find(r=>r.opID===opID),op=r?.ops?.filter(op=>op.op==='set_field'&&op.field==='completed_at').at(-1);if(typeof opID!=='string'||r?.nodeID!==n.id||!op||op.value!==(value??null))return fail();}else if(value!==undefined)return fail();
 if(value===undefined)return{};
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)||value.startsWith('0000-')||!Number.isSafeInteger(Date.parse(value))||new Date(value).toISOString()!==value)return fail();
 return{completedAt:value};
}
export function nativeTimeRows(bridge:NativeBridge,source:NativeSource=strictNativeJSON(bridge.sourceJSON)as NativeSource):{entries:Entry[];historical:NativeHistoricalTime[];deleted:number}{
 const fail=(path:string):never=>{throw new Error('Native time '+path+': invalid or unsupported current row. Preserve and regenerate; no data was changed.')};
 const date=(v:unknown,path:string)=>{if(typeof v!=='string')return fail(path);const n=Date.parse(v);if(!Number.isSafeInteger(n)||n<0||n>253402300799999||new Date(n).toISOString()!==v)return fail(path);return n;};
 const ids=new Set(bridge.snapshot.nodes.map(n=>n.id)),seen=new Set<string>(),entries:Entry[]=[],historical:NativeHistoricalTime[]=[];let deleted=0;
 // Native operations carry full resulting rows, including explicit null on
 // reverts. Bind supplied snapshots to their latest producing writes without
 // implementing native admission, basis, identity hashing or history folding.
 const writes=new Map<string,{commit:number;opID:string;source:string;sourceRef:string;row:unknown;lastLive:unknown}>();let head=0;
 const sourceRecords=source.time.trimEnd().split('\n').filter(Boolean).map(line=>strictNativeJSON(line)as Record<string,unknown>).sort((a,b)=>Number(a?.commit)-Number(b?.commit));
 for(const r of sourceRecords){const op=object(r)?r.op:null;
  if(!object(r)||!object(op)||r.workspace!==source.workspace||r.logID!==bridge.snapshot.timeLogID||!Number.isSafeInteger(r.commit)||Number(r.commit)<1||typeof r.opID!=='string'||!r.opID||typeof op.entryID!=='string'||!op.entryID||typeof op.source!=='string'||typeof op.source_ref!=='string'||!['upsert','delete','restore','revert'].includes(op.kind as string))return fail('source history coverage');
  // Native delete omits row; revert requires an explicit nullable row;
  // upsert/restore require a full row. Do not conflate missing with null.
  const hasRow=Object.hasOwn(op,'row');if(op.kind==='delete'?hasRow:!hasRow||!(op.kind==='revert'&&op.row===null||object(op.row)&&['node','start','end','note'].every(k=>Object.hasOwn(op.row as object,k))))return fail('source operation row shape');
  const id=op.entryID,commit=Number(r.commit),prior=writes.get(id),row=op.kind==='delete'?null:op.row;
  if(prior&&commit===prior.commit)return fail('duplicate producing commit');
  if(!prior||commit>prior.commit)writes.set(id,{commit,opID:r.opID,source:op.source,sourceRef:op.source_ref,row,lastLive:row??prior?.lastLive??null});head=Math.max(head,commit);
 }
 // Commit ordering is metadata coverage, matching the native exporter even
 // when the explicit input JSONL is not physically sorted.
 const commits=sourceRecords.map(r=>Number(r.commit));if(commits.some((n,i)=>n!==i+1)||head!==bridge.snapshot.timeHead||writes.size!==bridge.snapshot.timeEntries.length)return fail('source/current row coverage');
 const rowTuple=(r:unknown):unknown=>r===null?null:object(r)&&['node','start','end','note'].every(k=>Object.hasOwn(r,k))?[r.node,r.start,r.end,r.note]:['invalid row'];

 for(const e of bridge.snapshot.timeEntries){if(!object(e)||typeof e.id!=='string'||!e.id||seen.has(e.id)||typeof e.source!=='string'||!e.source||typeof e.sourceRef!=='string'||!e.sourceRef||typeof e.currentChange!=='string'||!e.currentChange)return fail('entry identity');seen.add(e.id);
  const write=writes.get(e.id);if(!write||e.source!==write.source||e.sourceRef!==write.sourceRef||e.currentChange!==write.opID||JSON.stringify(rowTuple(e.row))!==JSON.stringify(rowTuple(write.row))||JSON.stringify(rowTuple(e.lastLiveRow))!==JSON.stringify(rowTuple(write.lastLive)))return fail(e.id+'/source producing row');
  if(e.row===null){deleted++;continue;}const r=e.row;if(!object(r)||typeof r.node!=='string'||!r.node||!(r.note===null||typeof r.note==='string'))return fail(e.id+'/row');const start=date(r.start,e.id+'/start'),end=date(r.end,e.id+'/end');if(end<start)return fail(e.id+'/interval');
  const entry:Entry={id:e.id,taskId:r.node,start,end,nativeSource:{sourceSHA256:bridge.sourceSHA256,source:e.source,sourceRef:e.sourceRef,currentChange:e.currentChange,note:r.note}};
  if(ids.has(r.node))entries.push(entry);else{const tree=bridge.snapshot.tree;if(!object(tree)||!Array.isArray(tree.tombstones))return fail(e.id+'/placement');historical.push({...entry,placement:tree.tombstones.includes(r.node)?'tombstoned':'unplaced',nativeSource:entry.nativeSource!});}
 }
 return{entries,historical,deleted};
}
export function nativeTaskDraftSources(bridge:NativeBridge,source:NativeSource):{source:NativeSourceDraft;snapshot:NativeDraftSnapshot}[]{
  const fail=():never=>{throw new Error('Native drafts: unsupported or incomplete existing-task draft/source snapshot; preserve the file and regenerate. Message/withdrawal drafts need their own adapter. No data was changed.')};
  const snapshots=bridge.snapshot.taskDrafts??[];if(!Array.isArray(snapshots)||snapshots.length!==source.drafts.filter(d=>d?.key!=='capture'&&!(typeof d?.key==='string'&&d.key.startsWith('message:'))&&bridge.snapshot.nodes.some(n=>n.id===d?.key)).length)return fail();
  const keys=new Set<string>(),out:{source:NativeSourceDraft;snapshot:NativeDraftSnapshot}[]=[];
  const saved=(x:unknown):x is NativeDraftSaved=>object(x)&&typeof x.title==='string'&&typeof x.body==='string'&&(x.assignee===null||typeof x.assignee==='string');
  for(const d of source.drafts.filter(d=>d?.key!=='capture'&&!(typeof d?.key==='string'&&d.key.startsWith('message:'))&&bridge.snapshot.nodes.some(n=>n.id===d?.key))){
    if(!object(d)||Object.keys(d).some(k=>!['version','key','value'].includes(k))||d.version!==1||typeof d.key!=='string'||keys.has(d.key)||!object(d.value)||typeof d.value.title!=='string'||typeof d.value.body!=='string')return fail();keys.add(d.key);
    const v=d.value,n=bridge.snapshot.nodes.find(n=>n.id===d.key),snapshot=snapshots.find(s=>s?.key===d.key);
    if(!n||!snapshot||Object.keys(v).some(k=>!['title','body','captureID','parentID','baseRevision','assignee','mutationID','localRevision','replyTo','messageID','withdrawal'].includes(k))||['captureID','parentID','replyTo','messageID','withdrawal'].some(k=>v[k as keyof NativeDraftPayload]!=null)||!(v.assignee==null||['local','astra'].includes(v.assignee))||!(v.mutationID==null||typeof v.mutationID==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.mutationID))||!(v.localRevision==null||Number.isSafeInteger(v.localRevision)&&v.localRevision>0)||snapshot.head!==n.head||snapshot.baseRevision!==(v.baseRevision??null)||!saved(snapshot.saved)||snapshot.saved.title!==n.title||snapshot.saved.body!==n.body||snapshot.saved.assignee!==(n.activity.assignee??null))return fail();
    if(v.baseRevision==null){if(snapshot.base!==null)return fail()}else{const text=source.nodes.find(x=>x.id===d.key)!.jsonl;if(!Number.isSafeInteger(v.baseRevision)||v.baseRevision<1||v.baseRevision>n.head||!text.trimEnd().split('\n').some(line=>(strictNativeJSON(line)as NativeRecord).seq===v.baseRevision)||!saved(snapshot.base))return fail()}
    if([snapshot.saved.assignee,snapshot.base?.assignee].some(a=>a!=null&&!['local','astra'].includes(a)))return fail();
    out.push({source:d,snapshot});
  }
  if(new Set(snapshots.map(s=>s?.key)).size!==keys.size||snapshots.some(s=>!keys.has(s?.key)))return fail();
  return out;
}
export function nativeRawTaskDraftSources(bridge:NativeBridge,source:NativeSource):{source:NativeSourceDraft;snapshot:NativeRawTaskDraftSnapshot}[]{
 const fail=():never=>{throw new Error('Raw-only native task draft/source coverage is invalid or unsupported; preserve and regenerate. No data was changed.')};
 const drafts=source.drafts.filter(d=>d?.key!=='capture'&&!(typeof d?.key==='string'&&(d.key.startsWith('message:')||d.key.startsWith('answer:')))&&!bridge.snapshot.nodes.some(n=>n.id===d?.key)),snapshots=[...(bridge.snapshot.rawTaskDrafts??[]),...nativeLegacyDraftSources(bridge,source).filter(s=>s.snapshot.kind==='capture').map(s=>legacyCaptureSnapshot(s.source.key))];
 if(!Array.isArray(snapshots)||snapshots.length!==drafts.length)return fail();const keys=new Set<string>(),out:{source:NativeSourceDraft;snapshot:NativeRawTaskDraftSnapshot}[]=[];
 const saved=(x:unknown):x is NativeDraftSaved=>object(x)&&typeof x.title==='string'&&typeof x.body==='string'&&(x.assignee===null||typeof x.assignee==='string');
 for(const d of drafts){const v=d?.value,s=snapshots.find(s=>s?.key===d?.key),tree=bridge.snapshot.tree;
  if(d?.key==='qa-new'){validateLegacyDraft(bridge,d);if(!s||!legacySnapshotMatches(s,legacyCaptureSnapshot(d.key)))return fail();keys.add(d.key);out.push({source:d,snapshot:s});continue;}
  if(!object(d)||d.version!==1||typeof d.key!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(d.key)||keys.has(d.key)||Object.keys(d).some(k=>!['version','key','value'].includes(k))||!object(v)||typeof v.title!=='string'||typeof v.body!=='string'||Object.keys(v).some(k=>!['title','body','captureID','parentID','baseRevision','assignee','mutationID','localRevision','replyTo','messageID','withdrawal'].includes(k))||['captureID','parentID','replyTo','messageID','withdrawal'].some(k=>v[k as keyof NativeDraftPayload]!=null)||!(v.assignee==null||typeof v.assignee==='string')||v.mutationID!=null&&!(typeof v.mutationID==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v.mutationID))||v.localRevision!=null&&(!Number.isSafeInteger(v.localRevision)||v.localRevision<1)||v.baseRevision!=null&&(!Number.isSafeInteger(v.baseRevision)||v.baseRevision<1)||!object(s)||!object(tree)||!Array.isArray(tree.tombstones)||s.placement!==(tree.tombstones.includes(d.key)?'tombstoned':'unplaced')||s.baseRevision!==(v.baseRevision??null))return fail();keys.add(d.key);
  const node=source.nodes.find(n=>n.id===d.key),records=node?node.jsonl.trimEnd().split('\n').filter(Boolean).map(line=>strictNativeJSON(line)as NativeRecord):[],head=node?records.reduce((head,r)=>Math.max(head,r.seq),0):null,known=v.baseRevision!=null&&records.some(r=>r.seq===v.baseRevision),status=v.baseRevision==null?'unknown':known?'known':'unavailable';
  if(s.logSHA256!==(node?nativeHash(node.jsonl):null)||s.head!==head||(node?!saved(s.saved):s.saved!==null)||s.baseStatus!==status||(known?!saved(s.base):s.base!==null))return fail();out.push({source:d,snapshot:s});
 }
 if(new Set(snapshots.map(s=>s?.key)).size!==keys.size||snapshots.some(s=>!keys.has(s?.key)))return fail();return out;
}
export function nativeCaptureSource(bridge:NativeBridge,source:NativeSource):{source:NativeSourceDraft;snapshot:NativeCaptureSnapshot}|null{
 const fail=():never=>{throw new Error('Native capture draft/source identity or creation-record coverage is invalid; preserve and regenerate the explicit export. No data was changed.')};
 const drafts=source.drafts.filter(d=>d?.key==='capture'),snapshots=bridge.snapshot.captureDrafts??[];
 if(!Array.isArray(snapshots)||drafts.length>1||snapshots.length!==drafts.length)return fail();if(!drafts.length)return null;
 const d=drafts[0],v=d?.value,s=snapshots[0],uuid=(x:unknown)=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
 if(!object(d)||d.version!==1||Object.keys(d).some(k=>!['version','key','value'].includes(k))||!object(v)||typeof v.title!=='string'||typeof v.body!=='string'||Object.keys(v).some(k=>!['title','body','captureID','parentID','baseRevision','assignee','mutationID','localRevision','replyTo','messageID','withdrawal'].includes(k))||['baseRevision','assignee','replyTo','messageID','withdrawal'].some(k=>v[k as keyof NativeDraftPayload]!=null)||v.parentID!=null&&!uuid(v.parentID)||v.mutationID!=null&&!uuid(v.mutationID)||v.localRevision!=null&&(!Number.isSafeInteger(v.localRevision)||v.localRevision<1)||v.captureID!=null&&!uuid(v.captureID)||!object(s)||s.key!=='capture'||!Array.isArray(s.matches))return fail();
 if(v.captureID==null){if(s.receipt!==null||s.matches.length)return fail();return{source:d,snapshot:s}}
 const prefix='native-capture:'+v.captureID.toLowerCase()+':';if(typeof s.receipt!=='string'||!s.receipt.startsWith(prefix)||!/^[a-f0-9]{64}$/.test(s.receipt.slice(prefix.length)))return fail();
 const matches:NativeCaptureSnapshot['matches']=[];
 for(const node of [...source.nodes].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
  const record=node.jsonl.trimEnd().split('\n').filter(Boolean).map(line=>strictNativeJSON(line)as NativeRecord).sort((a,b)=>a.seq-b.seq)[0];if(!record)continue;
  for(const op of record.ops??[])if(op.field==='origin_source'&&typeof op.value==='string'&&op.value.startsWith(prefix))matches.push({nodeID:node.id,record,receipt:op.value,match:op.value===s.receipt?'exact':'changed',live:bridge.snapshot.nodes.some(n=>n.id===node.id)});
 }
 if(JSON.stringify(s.matches.map(m=>[m?.nodeID,m?.record,m?.receipt,m?.match,m?.live]))!==JSON.stringify(matches.map(m=>[m.nodeID,m.record,m.receipt,m.match,m.live])))return fail();return{source:d,snapshot:s};
}
export function nativeMessageDraftSources(bridge:NativeBridge,source:NativeSource):{source:NativeSourceDraft;snapshot:NativeMessageDraftSnapshot}[]{
 const fail=():never=>{throw new Error('Native message draft source/receipt coverage is invalid or unsupported; preserve and regenerate. Edit/withdrawal drafts need their own adapter. No data was changed.')};
 const drafts=source.drafts.filter(d=>typeof d?.key==='string'&&d.key.startsWith('message:')&&!isNativeAmendmentDraft(d)&&bridge.snapshot.nodes.some(n=>n.id===d.key.slice(8))),snapshots=bridge.snapshot.messageDrafts??[];
 if(!Array.isArray(snapshots)||snapshots.length!==drafts.length)return fail();const keys=new Set<string>(),out:{source:NativeSourceDraft;snapshot:NativeMessageDraftSnapshot}[]=[];
 for(const d of drafts){const v=d?.value,id=d.key.slice(8),n=bridge.snapshot.nodes.find(n=>n.id===id),s=snapshots.find(s=>s?.key===d.key);
  if(!object(d)||d.version!==1||keys.has(d.key)||Object.keys(d).some(k=>!['version','key','value'].includes(k))||!object(v)||v.title!==''||typeof v.body!=='string'||Object.keys(v).some(k=>!['title','body','captureID','parentID','baseRevision','assignee','mutationID','localRevision','replyTo','messageID','withdrawal'].includes(k))||['captureID','parentID','assignee','messageID','withdrawal'].some(k=>v[k as keyof NativeDraftPayload]!=null)||!(v.replyTo==null||typeof v.replyTo==='string'&&!!v.replyTo)||v.mutationID!=null&&!(typeof v.mutationID==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v.mutationID))||v.localRevision!=null&&(!Number.isSafeInteger(v.localRevision)||v.localRevision<1)||!n||!object(s)||s.taskId!==id||s.head!==n.head||typeof s.semanticHash!=='string'||!/^[a-f0-9]{64}$/.test(s.semanticHash)||s.mutationID!==(v.mutationID?.toLowerCase()??null)||!Array.isArray(s.matches))return fail();keys.add(d.key);
  if(v.baseRevision!=null&&(!Number.isSafeInteger(v.baseRevision)||v.baseRevision<1||v.baseRevision>n.head||!source.nodes.find(x=>x.id===id)!.jsonl.trimEnd().split('\n').some(line=>(strictNativeJSON(line)as NativeRecord).seq===v.baseRevision)))return fail();
  const matches=s.mutationID===null?[]:n.activityHistory.filter(e=>e.activity.lastMutation.actor==='local'&&e.activity.lastMutation.node_id===id&&e.activity.lastMutation.mutation_id===s.mutationID).map(e=>({record:e.record,receipt:e.activity.lastMutation,match:e.activity.lastMutation.semantic_hash===s.semanticHash&&e.activity.lastMutation.message_id===s.mutationID?'exact':'collision'}));
  if(JSON.stringify(s.matches.map(m=>[m?.record,m?.receipt,m?.match]))!==JSON.stringify(matches.map(m=>[m.record,m.receipt,m.match])))return fail();out.push({source:d,snapshot:s});
 }
 if(new Set(snapshots.map(s=>s?.key)).size!==keys.size||snapshots.some(s=>!keys.has(s?.key)))return fail();return out;
}
const isNativeAmendmentDraft=(d:NativeSourceDraft):boolean=>typeof d?.key==='string'&&d.key.startsWith('message:')&&(d.value?.messageID!=null||d.key.includes(':withdraw:'));
export function nativeAmendmentDraftSources(bridge:NativeBridge,source:NativeSource):{source:NativeSourceDraft;snapshot:NativeAmendmentDraftSnapshot}[]{
 const fail=():never=>{throw new Error('Native amendment draft/source coverage is invalid or unsupported; preserve and regenerate. No data was changed.')};
 const drafts=source.drafts.filter(d=>isNativeAmendmentDraft(d)&&bridge.snapshot.nodes.some(n=>n.id===d.key.slice(8).split(':withdraw:')[0])),snapshots=bridge.snapshot.amendmentDrafts??[];if(!Array.isArray(snapshots)||snapshots.length!==drafts.length)return fail();const keys=new Set<string>(),out:{source:NativeSourceDraft;snapshot:NativeAmendmentDraftSnapshot}[]=[];
 for(const d of drafts){const v=d.value,withdrawing=d.key.includes(':withdraw:'),id=d.key.slice(8).split(':withdraw:')[0],n=bridge.snapshot.nodes.find(n=>n.id===id),s=snapshots.find(s=>s?.key===d.key);
  if(!object(d)||d.version!==1||keys.has(d.key)||Object.keys(d).some(k=>!['version','key','value'].includes(k))||!object(v)||v.title!==''||typeof v.body!=='string'||typeof v.messageID!=='string'||!(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v.messageID)||/^legacy:[a-f0-9]{64}$/.test(v.messageID))||d.key!=='message:'+id+(withdrawing?':withdraw:'+v.messageID:'')||Object.keys(v).some(k=>!['title','body','captureID','parentID','baseRevision','assignee','mutationID','localRevision','replyTo','messageID','withdrawal'].includes(k))||['captureID','parentID','assignee'].some(k=>v[k as keyof NativeDraftPayload]!=null)||(withdrawing?v.withdrawal!==true||v.body!==''||v.replyTo!=null:v.withdrawal!=null)||!(v.replyTo==null||typeof v.replyTo==='string'&&!!v.replyTo)||v.mutationID!=null&&!(typeof v.mutationID==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v.mutationID))||v.localRevision!=null&&(!Number.isSafeInteger(v.localRevision)||v.localRevision<1)||!n||!object(s)||s.taskId!==id||s.operation!==(withdrawing?'withdraw':'edit')||s.messageId!==v.messageID||s.head!==n.head||s.baseRevision!==(v.baseRevision??null)||typeof s.semanticHash!=='string'||!/^[a-f0-9]{64}$/.test(s.semanticHash)||s.mutationID!==(v.mutationID?.toLowerCase()??null)||!Array.isArray(s.matches))return fail();keys.add(d.key);
  if(v.baseRevision!=null&&(!Number.isSafeInteger(v.baseRevision)||v.baseRevision<1||v.baseRevision>n.head||!source.nodes.find(x=>x.id===id)!.jsonl.trimEnd().split('\n').some(line=>(strictNativeJSON(line)as NativeRecord).seq===v.baseRevision)))return fail();
  const target=(m:NativeMessage|undefined):NativeAmendmentTarget|null=>m?{text:m.text,actor:m.author,withdrawn:m.deleted===true}:null;
  const base=v.baseRevision==null?null:target(n.activityHistory.filter(e=>e.record.seq<=v.baseRevision!).at(-1)?.activity.messages.find(m=>m.id===v.messageID));
  const sameTarget=(a:unknown,b:NativeAmendmentTarget|null)=>b===null?a===null:object(a)&&Object.keys(a).length===3&&a.text===b.text&&a.actor===b.actor&&a.withdrawn===b.withdrawn;
  if(!sameTarget(s.base,base)||!sameTarget(s.current,target(n.activity.messages.find(m=>m.id===v.messageID))))return fail();
  const matches=s.mutationID===null?[]:n.activityHistory.filter(e=>e.activity.lastMutation.actor==='local'&&e.activity.lastMutation.node_id===id&&e.activity.lastMutation.mutation_id===s.mutationID).map(e=>({record:e.record,receipt:e.activity.lastMutation,match:e.activity.lastMutation.semantic_hash===s.semanticHash&&e.activity.lastMutation.message_id===null?'exact':'collision'}));
  if(JSON.stringify(s.matches.map(m=>[m?.record,m?.receipt,m?.match]))!==JSON.stringify(matches.map(m=>[m.record,m.receipt,m.match])))return fail();out.push({source:d,snapshot:s});
 }
 if(new Set(snapshots.map(s=>s?.key)).size!==keys.size||snapshots.some(s=>!keys.has(s?.key)))return fail();return out;
}
export function nativeOrphanSources(bridge:NativeBridge,source:NativeSource):{source:NativeSourceDraft;snapshot:NativeOrphanSnapshot}[]{
 const fail=():never=>{throw new Error('Orphan conversation draft source/placement/receipt coverage is invalid; preserve and regenerate. No data was changed.')};
 const drafts=source.drafts.filter(d=>typeof d?.key==='string'&&(d.key.startsWith('answer:')||d.key.startsWith('message:')&&!bridge.snapshot.nodes.some(n=>n.id===d.key.slice(8).split(':withdraw:')[0]))),snapshots=[...(bridge.snapshot.orphanConversationDrafts??[]),...nativeLegacyDraftSources(bridge,source).filter(s=>s.snapshot.kind==='answer').map(s=>legacyAnswerSnapshot(bridge,s.source.key))];
 if(!Array.isArray(snapshots)||snapshots.length!==drafts.length)return fail();const keys=new Set<string>(),out:{source:NativeSourceDraft;snapshot:NativeOrphanSnapshot}[]=[],uuid=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x),target=(x:unknown)=>x===null||object(x)&&typeof x.text==='string'&&['local','astra'].includes(x.actor as string)&&typeof x.withdrawn==='boolean';
 for(const d of drafts){if(d.key.startsWith('answer:')){validateLegacyDraft(bridge,d);const s=snapshots.find(s=>s?.key===d.key);if(!s||!legacySnapshotMatches(s,legacyAnswerSnapshot(bridge,d.key)))return fail();keys.add(d.key);out.push({source:d,snapshot:s});continue;}const v=d.value,id=d.key.slice(8).split(':withdraw:')[0],s=snapshots.find(s=>s?.key===d.key),withdrawing=d.key.includes(':withdraw:'),operation=withdrawing?'withdraw':v?.messageID!=null?'edit':'append',tree=bridge.snapshot.tree;
  if(!object(d)||d.version!==1||Object.keys(d).some(k=>!['version','key','value'].includes(k))||keys.has(d.key)||!uuid(id)||id!==id.toLowerCase()||!object(v)||v.title!==''||typeof v.body!=='string'||Object.keys(v).some(k=>!['title','body','captureID','parentID','baseRevision','assignee','mutationID','localRevision','replyTo','messageID','withdrawal'].includes(k))||['captureID','parentID','assignee'].some(k=>v[k as keyof NativeDraftPayload]!=null)||!(v.replyTo==null||typeof v.replyTo==='string'&&!!v.replyTo)||v.mutationID!=null&&!uuid(v.mutationID)||v.localRevision!=null&&(!Number.isSafeInteger(v.localRevision)||v.localRevision<1)||v.baseRevision!=null&&(!Number.isSafeInteger(v.baseRevision)||v.baseRevision<1)||d.key!=='message:'+id+(withdrawing?':withdraw:'+v.messageID:'')||(operation==='append'?v.messageID!=null:!uuid(v.messageID)&&!(typeof v.messageID==='string'&&/^legacy:[a-f0-9]{64}$/.test(v.messageID)))||(withdrawing?v.withdrawal!==true||v.body!==''||v.replyTo!=null:v.withdrawal!=null)||!object(s)||s.taskId!==id||s.operation!==operation||!object(tree)||!Array.isArray(tree.tombstones)||s.placement!==(tree.tombstones.includes(id)?'tombstoned':'unplaced')||s.baseRevision!==(v.baseRevision??null)||!target(s.base)||!target(s.current)||typeof s.semanticHash!=='string'||!/^[a-f0-9]{64}$/.test(s.semanticHash)||s.mutationID!==(v.mutationID?.toLowerCase()??null)||!Array.isArray(s.matches))return fail();keys.add(d.key);
  const node=source.nodes.find(n=>n.id===id),records=node?node.jsonl.trimEnd().split('\n').filter(Boolean).map(line=>strictNativeJSON(line)as NativeRecord):[],known=v.baseRevision!=null&&records.some(r=>r.seq===v.baseRevision),status=v.baseRevision==null?'unknown':known?'known':'unavailable';
  if(s.logSHA256!==(node?nativeHash(node.jsonl):null)||s.head!==(node?records.reduce((n,r)=>Math.max(n,r.seq),0):null)||s.baseStatus!==status||!known&&s.base!==null||!node&&s.current!==null)return fail();
  const writes=records.flatMap(record=>(record.ops??[]).filter(op=>op.op==='set_field'&&op.field==='node_activity').map(op=>({record,activity:typeof op.value==='string'?strictNativeJSON(op.value)as NativeActivity:null}))).sort((a,b)=>a.record.seq-b.record.seq);
  const matches=s.mutationID===null?[]:writes.filter(e=>e.activity?.lastMutation?.actor==='local'&&e.activity.lastMutation.node_id===id&&e.activity.lastMutation.mutation_id===s.mutationID).map(e=>({record:e.record,receipt:e.activity!.lastMutation,match:e.activity!.lastMutation.semantic_hash===s.semanticHash&&(operation==='append'?e.activity!.lastMutation.message_id===s.mutationID:e.activity!.lastMutation.message_id===null)?'exact':'collision'}));
  if(JSON.stringify(s.matches.map(m=>[m?.record,m?.receipt,m?.match]))!==JSON.stringify(matches.map(m=>[m.record,m.receipt,m.match])))return fail();out.push({source:d,snapshot:s});
 }
 if(new Set(snapshots.map(s=>s?.key)).size!==keys.size||snapshots.some(s=>!keys.has(s?.key)))return fail();return out;
}
// Adapt producer-supplied legacy snapshots; native materialization stays in Swift.
// Reply revision IDs are native protocol IDs, not invented web message revisions.
export function nativeMessageHistory(n:NativeNode):{record:NativeRecord;activity:{messages:NativeMessage[]}}[]{
  const fail=():never=>{throw new Error('Native legacy exchange history is unsupported or inconsistent; preserve the source and regenerate. No data was changed.')};
  if(n.legacyHistory!==undefined&&!Array.isArray(n.legacyHistory))return fail();
  const events:{record:NativeRecord;activity:{messages:NativeMessage[]}}[]=[...n.activityHistory],seen=new Map<string,NativeMessage>();
  let previous:NativeExchange|undefined,head=0;
  const normalized=(e:NativeExchange)=>JSON.stringify([e.version,e.requestID,e.requestHash,e.from,e.to,e.model??null,e.proposedDefault,e.replies.map(r=>[r.revision,r.author,r.model??null,r.text]),e.consumedAnswerRevision,e.requestSeen]);
  for(const event of n.legacyHistory??[]){
    const e=event?.exchange,r=event?.record;
    if(!object(e)||e.version!==1||typeof e.requestID!=='string'||!e.requestID||e.requestID.length>200||typeof e.requestHash!=='string'||!/^[a-f0-9]{64}$/.test(e.requestHash)||!['local','astra'].includes(e.from)||!['local','astra'].includes(e.to)||e.from===e.to||!(e.model==null||typeof e.model==='string'&&e.model.length<=128)||typeof e.proposedDefault!=='string'||!Array.isArray(e.replies)||typeof e.requestSeen!=='boolean'||!Number.isSafeInteger(e.consumedAnswerRevision)||!r||!Number.isSafeInteger(r.seq)||r.seq<=head||!Array.isArray(event.replyIDs)||event.replyIDs.length!==e.replies.length)return fail();
    if(!r.ops?.some(op=>op.op==='set_field'&&op.field==='qa_exchange'&&typeof op.value==='string'&&normalized(strictNativeJSON(op.value)as NativeExchange)===normalized(e)))return fail();
    if(previous&&(JSON.stringify([e.requestID,e.requestHash,e.from,e.to,e.model??null,e.proposedDefault])!==JSON.stringify([previous.requestID,previous.requestHash,previous.from,previous.to,previous.model??null,previous.proposedDefault])||e.replies.length<previous.replies.length||previous.replies.some((reply,i)=>JSON.stringify([reply.revision,reply.author,reply.model??null,reply.text])!==JSON.stringify([e.replies[i]?.revision,e.replies[i]?.author,e.replies[i]?.model??null,e.replies[i]?.text]))))return fail();
    let revision=0;const messages:NativeMessage[]=[];
    for(const [i,reply]of e.replies.entries()){
      if(!object(reply)||!Number.isSafeInteger(reply.revision)||reply.revision<=revision||!['local','astra'].includes(reply.author)||reply.author!==e.to||!(reply.model==null||typeof reply.model==='string'&&reply.model.length<=128)||reply.author==='local'&&reply.model!=null||typeof reply.text!=='string'||!reply.text.trim()||[...reply.text].length>8000)return fail();
      revision=reply.revision;const id='legacy:'+nativeHash(JSON.stringify({node:n.id,requestID:e.requestID,revision}));if(event.replyIDs[i]!==id)return fail();
      let m=seen.get(id);if(!m){m={id,sequence:i+1,author:reply.author,model:reply.model??null,text:reply.text,generation:0,replyTo:null,committedHead:r.seq,legacyRevision:reply.revision};seen.set(id,m)}messages.push(m);
    }
    if(e.consumedAnswerRevision!==0&&!e.replies.some(reply=>reply.revision===e.consumedAnswerRevision))return fail();
    events.push({record:r,activity:{messages}});previous=e;head=r.seq;
  }
  if(n.activity.legacy!=null&&(!previous||normalized(previous)!==normalized(n.activity.legacy))||n.activity.legacy==null&&previous)return fail();
  return events.sort((a,b)=>a.record.seq-b.record.seq);
}
export function validateNativeImport(w:Workspace):void{
  const item=w.nativeImport;if(item===undefined){if(w.tasks.some(t=>t.nativeOccurrence!==undefined))throw new Error('Native occurrence context needs its preservation archive.');if(w.nativeTaskDrafts!==undefined||w.nativeDraftDecisions!==undefined||w.nativeCaptureDraft!==undefined||w.nativeCaptureDecisions!==undefined||w.nativeMessageDrafts!==undefined||w.nativeMessageDraftDecisions!==undefined||w.nativeMessageAmendments!==undefined||w.nativeAmendmentDrafts!==undefined||w.nativeAmendmentDraftDecisions!==undefined||w.nativeRawTaskDrafts!==undefined||w.nativeRawTaskDecisions!==undefined||w.nativeOrphanDrafts!==undefined||w.nativeOrphanDecisions!==undefined||w.nativeHistoricalTime!==undefined||w.nativeLinks!==undefined)throw new Error('Native draft state needs its preservation archive.');return;}
  if(!object(item)||item.version!==1||typeof item.bridgeJSON!=='string'||typeof item.sourceSHA256!=='string'||item.bridgeSHA256!==bridgeHash(item.bridgeJSON)||!Number.isSafeInteger(item.importedAt)||item.importedAt<0||item.importedAt>253402300799999)throw new Error('Invalid native preservation archive.');
  const{bridge,source}=parseNativeBridge(item.bridgeJSON,w.dependencyPolicy);if(bridge.sourceSHA256!==item.sourceSHA256||bridge.snapshot.workspace!==w.id)throw new Error('Native preservation archive belongs to another workspace.');
  if(w.requiredFeatures?.includes('retained-task-metadata-v1'))for(const n of bridge.snapshot.nodes)nativeMetadataFields(n,source);
  const links=nativeLinkSnapshot(source,bridge.snapshot.links,strictNativeJSON);if(linkSnapshotJSON(w.nativeLinks)!==linkSnapshotJSON(links))throw new Error('Preserve every native link identity and its exact source snapshot.');
  const occurrences=new Map(bridge.snapshot.nodes.map(n=>[n.id,nativeOccurrenceContext(n,source).identity]));
  for(const t of w.tasks)if(linkSnapshotJSON(t.nativeOccurrence)!==linkSnapshotJSON(occurrences.get(t.id)))throw new Error('Preserve original native occurrence identity and its source witnesses.');
  const ids=new Set(w.tasks.map(t=>t.id));for(const n of bridge.snapshot.nodes)if(!ids.has(n.id))throw new Error('An imported task is missing; restore its identity before replacing source history.');
  if(w.dependencyPolicy){const expected=new Map(bridge.snapshot.nodes.map(n=>[n.id,nativeCompletionFields(n,source).completedAt]));for(const op of w.taskOperations??[])for(const change of op.changes)expected.set(change.taskId,change.after==='done'?new Date(op.at).toISOString():undefined);for(const t of w.tasks)if(t.completedAt!==expected.get(t.id))throw new Error('Preserve native completion evidence and deliberate lifecycle timestamps.');}
  const historical=nativeTimeRows(bridge,source).historical,rows=w.nativeHistoricalTime??[];
  if(!Array.isArray(rows)||rows.length!==historical.length)throw new Error('Preserve every native historical time row outside the live tree.');
  const timeTuple=(e:NativeHistoricalTime)=>[e.id,e.taskId,e.start,e.end,e.placement,e.nativeSource?.sourceSHA256,e.nativeSource?.source,e.nativeSource?.sourceRef,e.nativeSource?.currentChange,e.nativeSource?.note],timeIDs=new Set<string>();
  for(const e of rows){const original=historical.find(r=>r.id===e?.id);if(!object(e)||!original||timeIDs.has(e.id)||ids.has(e.taskId)||w.entries.some(r=>r.id===e.id)||Object.keys(e).some(k=>!['id','taskId','start','end','placement','nativeSource'].includes(k))||!object(e.nativeSource)||Object.keys(e.nativeSource).length!==5||Object.keys(e.nativeSource).some(k=>!['sourceSHA256','source','sourceRef','currentChange','note'].includes(k))||JSON.stringify(timeTuple(e))!==JSON.stringify(timeTuple(original)))throw new Error('Native historical time must retain exact identity, original task, interval, placement and source metadata without duplication.');timeIDs.add(e.id);}
  const draftSources=nativeTaskDraftSources(bridge,source);
  const pending=w.nativeTaskDrafts??[],decisions=w.nativeDraftDecisions??[];
  if(!Array.isArray(pending)||!Array.isArray(decisions))throw new Error('Invalid native draft state.');
  const fields=(v:unknown):v is NativeDraftFields=>object(v)&&typeof v.title==='string'&&typeof v.context==='string'&&(v.assignedActorId===null||typeof v.assignedActorId==='string'&&(v.assignedActorId===w.personal?.humanId||v.assignedActorId===w.personal?.importedAgentId));
  const known=new Set(draftSources.map(d=>d.source.key)),resolved=new Set<string>(),decisionIds=new Set<string>();
  for(const d of decisions){if(!object(d)||!known.has(d.key)||resolved.has(d.key)||typeof d.id!=='string'||!d.id||decisionIds.has(d.id)||!['apply','keep-saved'].includes(d.kind)||!Number.isSafeInteger(d.at)||d.at<0||d.at>253402300799999||d.author!=='local'||d.model!==null||!Number.isSafeInteger(d.webRevision)||d.webRevision<1||!fields(d.before)||!fields(d.proposal))throw new Error('Invalid native draft decision history.');resolved.add(d.key);decisionIds.add(d.id)}
  const active=new Set<string>();for(const d of pending){if(!object(d)||!known.has(d.key)||active.has(d.key)||resolved.has(d.key)||!Number.isSafeInteger(d.webRevision)||d.webRevision<1||!fields(d))throw new Error('Invalid pending native task draft.');active.add(d.key)}
  if(active.size+resolved.size!==known.size)throw new Error('Keep every native draft pending or preserve its explicit decision; no silent draft deletion.');
  const capture=nativeCaptureSource(bridge,source),cp=w.nativeCaptureDraft,cd=w.nativeCaptureDecisions??[];
  const cf=(v:unknown):v is NativeCaptureFields=>object(v)&&typeof v.title==='string'&&typeof v.context==='string'&&(v.parent===null||typeof v.parent==='string'&&!!v.parent);
  if(!Array.isArray(cd)||cd.length>1||!capture&&(cp!==undefined||cd.length))throw new Error('Invalid native capture draft state.');
  if(capture){if(Number(cp!==undefined)+cd.length!==1)throw new Error('Keep the native capture pending or preserve its explicit decision.');
   if(cp!==undefined&&(!cf(cp)||!Number.isSafeInteger(cp.webRevision)||cp.webRevision<1))throw new Error('Invalid pending native capture proposal.');
   for(const d of cd){if(!object(d)||typeof d.id!=='string'||!d.id||!['create','use-existing','keep-source'].includes(d.kind)||!Number.isSafeInteger(d.at)||d.at<0||d.at>253402300799999||d.author!=='local'||d.model!==null||!Number.isSafeInteger(d.webRevision)||d.webRevision<1||!cf(d.proposal)||typeof d.separateAcknowledged!=='boolean'||d.kind==='create'&&(capture.source.value.captureID==null||capture.snapshot.matches.length>0)&&!d.separateAcknowledged||(d.kind==='keep-source'?d.taskId!==null:typeof d.taskId!=='string'||!ids.has(d.taskId))||d.kind==='create'&&bridge.snapshot.nodes.some(n=>n.id===d.taskId)||d.kind==='use-existing'&&(capture.snapshot.matches.length!==1||!capture.snapshot.matches.some(m=>m.nodeID===d.taskId&&m.match==='exact'&&m.live)))throw new Error('Invalid native capture decision history.');}
  }
  const messageSources=nativeMessageDraftSources(bridge,source),mp=w.nativeMessageDrafts??[],md=w.nativeMessageDraftDecisions??[];
  if(!Array.isArray(mp)||!Array.isArray(md))throw new Error('Invalid native message draft state.');
  const mk=new Map(messageSources.map(s=>[s.source.key,s])),mr=new Set<string>(),mi=new Set<string>(),messageFields=(p:unknown):p is NativeMessageDraftFields=>object(p)&&typeof p.text==='string'&&(p.replyTo===null||typeof p.replyTo==='string'&&!!p.replyTo);
  for(const d of md){const source=mk.get(d?.key),target=d?.proposal?.replyTo==null?null:w.messages?.find(m=>m.id===d.proposal.replyTo&&m.taskId===d.taskId);
   if(!object(d)||!source||mr.has(d.key)||d.taskId!==source.snapshot.taskId||typeof d.id!=='string'||!d.id||mi.has(d.id)||!['stage','use-existing','keep-source'].includes(d.kind)||!Number.isSafeInteger(d.at)||d.at<0||d.at>253402300799999||d.author!=='local'||d.model!==null||!Number.isSafeInteger(d.webRevision)||d.webRevision<1||!messageFields(d.proposal)||typeof d.separateAcknowledged!=='boolean')throw new Error('Invalid native message draft decision.');mr.add(d.key);mi.add(d.id);
   if(d.kind==='stage'){if(typeof d.webDraftId!=='string'||!d.webDraftId||d.webDraftId===source.snapshot.mutationID||d.sourceMessageId!==null||typeof d.recipientId!=='string'||d.recipientId!==(d.proposal.replyTo===null?w.personal?.importedAgentId:target?.actorId)||(source.snapshot.mutationID===null||source.snapshot.matches.length>0)&&!d.separateAcknowledged||(d.proposal.replyTo===null?d.targetRevision!==null:!target||typeof d.targetRevision!=='string'||!(d.targetRevision===target.id||target.revisions?.some(r=>r.id===d.targetRevision))))throw new Error('Invalid staged native draft context.');}
   else if(d.webDraftId!==null||d.targetRevision!==null||d.recipientId!==null||d.kind==='keep-source'&&d.sourceMessageId!==null||d.kind==='use-existing'&&(source.snapshot.matches.length!==1||source.snapshot.matches[0].match!=='exact'||d.sourceMessageId!==source.snapshot.matches[0].receipt.message_id||!w.messages?.some(m=>m.id===d.sourceMessageId&&m.taskId===d.taskId)))throw new Error('Invalid committed native draft choice.');
  }
  for(const d of mp){if(!object(d)||!mk.has(d.key)||mr.has(d.key)||d.taskId!==mk.get(d.key)!.snapshot.taskId||!messageFields(d)||!Number.isSafeInteger(d.webRevision)||d.webRevision<1)throw new Error('Invalid pending native message draft.');mr.add(d.key)}
  if(mr.size!==mk.size)throw new Error('Keep every native message draft pending or preserve its explicit decision.');
  const amendmentSources=new Map(nativeAmendmentDraftSources(bridge,source).map(s=>[s.source.key,s])),ap=w.nativeAmendmentDrafts??[],ad=w.nativeAmendmentDraftDecisions??[],ak=new Set<string>(),ai=new Set<string>();
  if(!Array.isArray(ap)||!Array.isArray(ad))throw new Error('Invalid native amendment recovery state.');
  for(const d of ap){const s=amendmentSources.get(d?.key);if(!object(d)||!s||ak.has(d.key)||d.taskId!==s.snapshot.taskId||d.messageId!==s.snapshot.messageId||d.operation!==s.snapshot.operation||typeof d.text!=='string'||d.operation==='withdraw'&&d.text!==''||!Number.isSafeInteger(d.webRevision)||d.webRevision<1)throw new Error('Invalid pending native amendment recovery.');ak.add(d.key);}
  for(const d of ad){const s=amendmentSources.get(d?.key),m=w.messages?.find(m=>m.id===d?.messageId&&m.taskId===d?.taskId);if(!object(d)||!s||ak.has(d.key)||d.taskId!==s.snapshot.taskId||d.messageId!==s.snapshot.messageId||typeof d.id!=='string'||!d.id||ai.has(d.id)||!['stage-edit','withdraw','use-existing','keep-source'].includes(d.kind)||!Number.isSafeInteger(d.at)||d.at<0||d.at>253402300799999||d.author!=='local'||d.model!==null||!Number.isSafeInteger(d.webRevision)||d.webRevision<1||!object(d.proposal)||typeof d.proposal.text!=='string'||s.snapshot.operation==='withdraw'&&d.proposal.text!==''||typeof d.separateAcknowledged!=='boolean')throw new Error('Invalid native amendment recovery decision.');ak.add(d.key);ai.add(d.id);
   if(d.kind==='stage-edit'||d.kind==='withdraw'){
    if(!m||m.author!=='imported'||m.sourceAttribution?.actor!=='local'||(d.kind==='stage-edit'?s.snapshot.operation!=='edit'||!d.proposal.text.trim()||[...d.proposal.text].length>8000:s.snapshot.operation!=='withdraw')||(s.snapshot.mutationID===null||s.snapshot.matches.length>0)&&!d.separateAcknowledged||typeof d.reviewedRevision!=='string'||!(d.reviewedRevision===m.id||m.revisions?.some(r=>r.id===d.reviewedRevision))||!(d.reviewedHead===null||w.nativeMessageAmendments?.some(a=>a.id===d.reviewedHead&&a.messageId===d.messageId)))throw new Error('Invalid local native amendment recovery context.');
    if(d.kind==='stage-edit'?d.localAmendmentId!==null||!object(d.stagedEdit)||d.stagedEdit.messageId!==d.messageId||d.stagedEdit.expectedRevision!==d.reviewedRevision||d.stagedEdit.expectedAmendmentHead!==d.reviewedHead||d.stagedEdit.text!==d.proposal.text||d.stagedEdit.expectedText!==(d.reviewedRevision===m.id?m.text:m.revisions?.find(r=>r.id===d.reviewedRevision)?.text)||d.stagedEdit.text===d.stagedEdit.expectedText:d.stagedEdit!==null||!w.nativeMessageAmendments?.some(a=>a.id===d.localAmendmentId&&a.messageId===d.messageId&&a.taskId===d.taskId&&a.kind==='withdraw'&&a.previous===d.reviewedHead&&a.beforeRevision===d.reviewedRevision&&a.at===d.at&&a.id!==s.snapshot.mutationID))throw new Error('Native withdrawal decision needs its fresh local amendment.');
   }else if(d.stagedEdit!==null||d.reviewedRevision!==null||d.reviewedHead!==null||d.localAmendmentId!==null||d.kind==='use-existing'&&(s.snapshot.matches.length!==1||s.snapshot.matches[0].match!=='exact'))throw new Error('Invalid retained native amendment source choice.');
  }
  if(ak.size!==amendmentSources.size)throw new Error('Keep each native amendment draft pending or preserve its explicit decision.');
  const rawSources=new Map(nativeRawTaskDraftSources(bridge,source).map(s=>[s.source.key,s])),rp=w.nativeRawTaskDrafts??[],rd=w.nativeRawTaskDecisions??[],rk=new Set<string>(),ri=new Set<string>(),sourceIDs=new Set([...source.nodes.map(n=>n.id),...rawSources.keys(),source.workspace]);
  if(!Array.isArray(rp)||!Array.isArray(rd)||w.tasks.some(t=>rawSources.has(t.id)))throw new Error('Raw-only native source identities must stay outside the active forest.');
  const rawFields=(v:unknown):v is NativeRawTaskFields=>object(v)&&typeof v.title==='string'&&typeof v.context==='string'&&(v.parent===null||typeof v.parent==='string'&&!!v.parent)&&typeof v.destinationChosen==='boolean'&&(v.destinationChosen||v.parent===null);
  for(const d of rp){if(!object(d)||!rawSources.has(d.key)||rk.has(d.key)||!rawFields(d)||!Number.isSafeInteger(d.webRevision)||d.webRevision<1)throw new Error('Invalid pending raw-only task draft.');rk.add(d.key);}
  for(const d of rd){if(!object(d)||!rawSources.has(d.key)||rk.has(d.key)||typeof d.id!=='string'||!d.id||ri.has(d.id)||!['create','keep-source'].includes(d.kind)||!Number.isSafeInteger(d.at)||d.at<0||d.at>253402300799999||d.author!=='local'||d.model!==null||!Number.isSafeInteger(d.webRevision)||d.webRevision<1||!rawFields(d.proposal)||typeof d.separateAcknowledged!=='boolean')throw new Error('Invalid raw-only task recovery decision.');rk.add(d.key);ri.add(d.id);
   if(d.kind==='create'){if(!d.separateAcknowledged||!d.proposal.destinationChosen||!d.proposal.title.trim()||/[\r\n]/.test(d.proposal.title)||[...d.proposal.title].length>500||typeof d.taskId!=='string'||!ids.has(d.taskId)||nativeHistoricalIdentity(source,d.taskId)||sourceIDs.has(d.taskId)||!object(d.created)||d.created.id!==d.taskId||d.created.title!==d.proposal.title||d.created.context!==d.proposal.context||d.created.parent!==d.proposal.parent)throw new Error('Raw-only recovery needs a fresh task birth snapshot and explicit destination.');}
   else if(d.taskId!==null||d.created!==null)throw new Error('Source-only raw draft must not create a task.');
  }
  if(rk.size!==rawSources.size)throw new Error('Keep every raw-only task draft pending or preserve its decision.');
  const orphanSources=new Map(nativeOrphanSources(bridge,source).map(s=>[s.source.key,s])),op=w.nativeOrphanDrafts??[],od=w.nativeOrphanDecisions??[],ok=new Set<string>(),oi=new Set<string>();
  if(!Array.isArray(op)||!Array.isArray(od)||w.tasks.some(t=>[...orphanSources.values()].some(s=>!s.source.key.startsWith('answer:')&&s.snapshot.taskId===t.id)))throw new Error('Orphan conversation source must stay outside the active forest.');
  const orphanFields=(x:unknown):x is NativeOrphanFields=>object(x)&&typeof x.text==='string'&&(x.destination===null||typeof x.destination==='string'&&!!x.destination);
  for(const p of op){if(!object(p)||!orphanSources.has(p.key)||ok.has(p.key)||!orphanFields(p)||!Number.isSafeInteger(p.webRevision)||p.webRevision<1)throw new Error('Invalid pending orphan conversation draft.');ok.add(p.key);}
  for(const d of od){if(!object(d)||!orphanSources.has(d.key)||ok.has(d.key)||typeof d.id!=='string'||!d.id||oi.has(d.id)||!['stage','keep-source'].includes(d.kind)||d.author!=='local'||d.model!==null||!Number.isSafeInteger(d.at)||d.at<0||d.at>253402300799999||!Number.isSafeInteger(d.webRevision)||d.webRevision<1||!orphanFields(d.proposal)||typeof d.separateAcknowledged!=='boolean')throw new Error('Invalid orphan conversation recovery decision.');ok.add(d.key);oi.add(d.id);
   if(d.kind==='stage'){const snap=orphanSources.get(d.key)!.snapshot,st=d.staged;if(snap.operation==='withdraw'||!d.separateAcknowledged||d.proposal.destination===null||!d.proposal.text.trim()||[...d.proposal.text].length>8000||!object(st)||typeof st.id!=='string'||!st.id||st.id===snap.mutationID||nativeHistoricalIdentity(source,st.id)||st.taskId!==d.proposal.destination||!ids.has(st.taskId)||st.text!==d.proposal.text||st.actorId!==w.personal?.humanId||st.recipientId!==w.personal?.importedAgentId||st.replyTo!==null)throw new Error('Orphan recovery needs an explicit fresh standalone staging snapshot.');}
   else if(d.staged!==null)throw new Error('Source-only orphan decision must not stage a message.');
  }
  if(ok.size!==orphanSources.size)throw new Error('Keep each orphan conversation draft pending or preserve its decision.');
  const nodes=new Map(bridge.snapshot.nodes.map(n=>[n.id,n])),histories=new Map(bridge.snapshot.nodes.map(n=>[n.id,nativeMessageHistory(n)]));
  const saved=new Map((w.messages??[]).map(m=>[m.id,m]));
  for(const n of bridge.snapshot.nodes)for(const event of histories.get(n.id)!)for(const original of event.activity.messages){const m=saved.get(original.id);if(!m||m.author!=='imported'||m.taskId!==n.id)throw new Error('Preserve every imported message identity and source attribution; archive presentation instead of deleting it.');}

  const amendments=w.nativeMessageAmendments??[];if(!Array.isArray(amendments))throw new Error('Invalid native amendment history.');
  const amendmentIDs=new Set<string>(),sourceOperationIDs=new Set(source.nodes.flatMap(n=>n.jsonl===''?[]:n.jsonl.trimEnd().split('\n').map(l=>(strictNativeJSON(l)as NativeRecord).opID)));
  for(const a of amendments){const m=saved.get(a?.messageId);if(!object(a)||typeof a.id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(a.id)||amendmentIDs.has(a.id)||saved.has(a.id)||sourceOperationIDs.has(a.id)||a.sourceSHA256!==item.sourceSHA256||!m||m.author!=='imported'||m.sourceAttribution?.actor!=='local'||m.actorId!==w.personal?.humanId||a.taskId!==m.taskId||!['edit','withdraw','restore'].includes(a.kind)||a.author!=='local'||a.model!==null||a.acknowledged!==true||!Number.isSafeInteger(a.at)||a.at<0||a.at>253402300799999)throw new Error('Invalid or unauthorized native local amendment.');amendmentIDs.add(a.id);}
  for(const d of w.editDrafts??[]){const m=saved.get(d.messageId);if(m?.author==='imported'&&!(d.expectedAmendmentHead===null||typeof d.expectedAmendmentHead==='string'&&amendments.some(a=>a.id===d.expectedAmendmentHead&&a.messageId===d.messageId)))throw new Error('Native edit draft needs its reviewed local amendment head.');}
  for(const m of w.messages??[]){if(m.author!=='imported')continue;const n=nodes.get(m.taskId);if(m.recipientId!==(m.sourceAttribution?.actor==='local'?w.personal?.importedAgentId:w.personal?.humanId))throw new Error('Preserve imported native actor routing.');if(!n)throw new Error('Imported message has no native node.');
    const expected:{text:string;opID:string;replyTo:string|null}[]=[],history=histories.get(n.id)!;let withdrawnAt:number|undefined;
    for(const event of history){const source=event.activity.messages.find(x=>x.id===m.id);if(!source)continue;if(source.deleted){withdrawnAt??=Date.parse(event.record.ts);continue;}if(withdrawnAt!==undefined)throw new Error('Native source restoration is unsupported by its history contract; preserve source.');if(!expected.length||expected.at(-1)!.text!==source.text)expected.push({text:source.text,opID:event.record.opID,replyTo:source.replyTo});}
    const prefixLength=expected.length-1,nativeRevisions=(m.revisions??[]).slice(0,prefixLength);
    if(!expected.length||m.replyTo!==expected[0].replyTo||m.replyRevision!==undefined||nativeRevisions.length!==prefixLength||nativeRevisions.some((r,i)=>r.id!==expected[i+1].opID))throw new Error('Preserve exact imported revision, routing and withdrawal history.');
    for(const [i,r]of [m,...nativeRevisions].entries()){
      const a=r.sourceAttribution,event=history.find(e=>e.record.opID===a?.operationId),source=event?.activity.messages.find(x=>x.id===m.id);
      if(r.author!=='imported'||!a||a.sourceSHA256!==item.sourceSHA256||a.operationId!==expected[i].opID||!event||!source||event.record.author!==a.recordAuthor||source.author!==a.actor||source.model!==r.model||source.text!==r.text||source.generation!==a.generation||a.protocol!==(source.legacyRevision===undefined?undefined:'legacy-exchange-v1')||a.legacyRevision!==source.legacyRevision||Date.parse(event.record.ts)!==r.createdAt||(i===0&&source.committedHead!==event.record.seq))throw new Error('Imported message attribution/text does not match its preserved native record.');
    }
    let revision=nativeRevisions.at(-1)?.id??m.id,previous:string|null=null,text=nativeRevisions.at(-1)?.text??m.text;
    const suffix=[];
    for(const a of amendments.filter(a=>a.messageId===m.id)){
      if(a.previous!==previous||a.beforeRevision!==revision||a.beforeWithdrawnAt!==(withdrawnAt??null))throw new Error('Native amendment prior state changed or history was reordered.');
      if(a.kind==='edit'){if(withdrawnAt!==undefined||typeof a.text!=='string'||!a.text.trim()||[...a.text].length>8000||a.text===text||a.afterRevision!==a.id||a.afterWithdrawnAt!==null)throw new Error('Invalid native local edit.');text=a.text;revision=a.id;suffix.push({id:a.id,author:'local',model:null,createdAt:a.at,text:a.text});}
      else{if(a.text!==null||a.afterRevision!==revision||(a.kind==='withdraw'?withdrawnAt!==undefined||a.afterWithdrawnAt!==a.at:withdrawnAt===undefined||a.afterWithdrawnAt!==null))throw new Error('Invalid native withdrawal or restoration.');withdrawnAt=a.afterWithdrawnAt??undefined;}
      previous=a.id;
    }
    if(m.withdrawnAt!==withdrawnAt||JSON.stringify((m.revisions??[]).slice(prefixLength))!==JSON.stringify(suffix))throw new Error('Preserve exact imported revision, routing and withdrawal history; local changes need their amendment ledger.');
  }
}

export function nativeBasicDateFields(n:NativeNode,source:NativeSource):BasicDates{
 const fail=(field:string):never=>{throw new Error('Native node '+n.id+'/fields/'+field+': basic date projection, exact UTC timestamp or producing source write disagrees; preserve and regenerate. No data was changed.')};
 const snapshot=n.fieldSnapshot;if(!object(snapshot)||!object(snapshot.projection)||!object(snapshot.field_ops))return fail('snapshot');
 const records=source.nodes.find(s=>s.id===n.id)?.jsonl.trimEnd().split('\n').map(line=>strictNativeJSON(line)as NativeRecord)??[],out:BasicDates={};
 for(const[native,current]of[['hard_deadline','hardDeadline'],['soft_target','softTarget'],['next_review_at','nextReviewAt']]as const){const value=n.fields[native];if(value!==snapshot.projection[native])return fail(native);const opID=snapshot.field_ops[native];if(opID!==undefined){const r=records.find(r=>r.opID===opID),op=r?.ops?.filter(o=>o.op==='set_field'&&o.field===native).at(-1);if(typeof opID!=='string'||r?.nodeID!==n.id||!op||op.value!==(value??null))return fail(native);}else if(value!==undefined)return fail(native);if(value!==undefined){if(typeof value!=='string')return fail(native);const n=Date.parse(value);if(!Number.isSafeInteger(n)||n<0||n>253402300799999||new Date(n).toISOString()!==value)return fail(native);out[current]=n;}}
 return validateBasicDates(out);
}

export function nativeEstimateFields(n:NativeNode,source:NativeSource):Pick<Task,'estimate'|'estimateDuration'>{
 const fail=():never=>{throw new Error('Native node '+n.id+'/fields/estimate: duration projection or producing source write disagrees; preserve and regenerate. No data was changed.')};
 const snapshot=n.fieldSnapshot;if(!object(snapshot)||!object(snapshot.projection)||!object(snapshot.field_ops))return fail();const value=n.fields.estimate;if(value!==snapshot.projection.estimate)return fail();const opID=snapshot.field_ops.estimate;
 if(opID!==undefined){const records=source.nodes.find(s=>s.id===n.id)?.jsonl.trimEnd().split('\n').map(line=>strictNativeJSON(line)as NativeRecord)??[],r=records.find(r=>r.opID===opID),op=r?.ops?.filter(o=>o.op==='set_field'&&o.field==='estimate').at(-1);if(typeof opID!=='string'||r?.nodeID!==n.id||!op||op.value!==(value??null))return fail();}else if(value!==undefined)return fail();
 if(value===undefined)return{estimate:15};try{const p=planDuration(value);return{estimate:p.planningMinutes,...(legacyDurationImport(value as string)?{}:{estimateDuration:value as string})};}catch(e){throw new Error('Native node '+n.id+'/fields/estimate: '+(e instanceof Error?e.message:'unsupported duration'));}
}

type NativeArchiveField={field:'archive_tier'|'archive_summary'|'archived_at';value:string|null|undefined;record?:NativeRecord;omitted:boolean};
export function nativeArchiveContext(n:NativeNode,source:NativeSource):NativeArchiveField[]{
 const keys=['archive_tier','archive_summary','archived_at']as const,snapshot=n.fieldSnapshot;
 const fail=():never=>{throw new Error('Native archive context '+n.id+': supplied snapshot and source writes disagree. Preserve and regenerate; no data was changed.');};
 if(!object(snapshot)||!object(snapshot.fields)||!object(snapshot.field_ops)||!object(snapshot.projection)||!Array.isArray(snapshot.flags))return fail();
 const{fields,field_ops,projection,flags}=snapshot;
 const records=(source.nodes.find(s=>s.id===n.id)?.jsonl.trimEnd().split('\n')??[]).map(line=>strictNativeJSON(line)as NativeRecord);
 const present=keys.some(key=>key in fields||key in field_ops||key in projection||key in n.fields||records.some(r=>r.ops?.some(op=>op.op==='set_field'&&op.field===key)));
 if(!present)return[];
 records.sort((a,b)=>a.seq-b.seq);
 if(!Number.isSafeInteger(n.head)||n.head!==records.length||new Set(records.map(r=>r.opID)).size!==records.length||records.some((r,i)=>r.nodeID!==n.id||r.seq!==i+1||typeof r.opID!=='string'||!r.opID||typeof r.author!=='string'||!r.author||typeof r.ts!=='string'||!r.ts||!Array.isArray(r.ops)))return fail();
 return keys.map(field=>{
  const writes=records.flatMap(record=>record.ops!.filter(op=>op.op==='set_field'&&op.field===field).map(op=>({record,value:op.value}))),last=writes.at(-1),value=last?.value;
  if(last&&value!==null&&typeof value!=='string')return fail();
  const raw=fields[field],pointer=field_ops[field],projected=projection[field];
  const omitted=field==='archive_tier'&&typeof value==='string'&&!['current','recent','archive'].includes(value);
  if(value===null||value===undefined){if(raw!==undefined||pointer!==undefined||projected!==undefined||n.fields[field]!==undefined)return fail();}
  else if(raw!==value||pointer!==last!.record.opID||projected!==(omitted?undefined:value)||n.fields[field]!==projected||omitted&&!flags.includes('unrecognised_value:'+field))return fail();
  return{field,value:value as string|null|undefined,...(last?{record:last.record}:{}),omitted};
 });
}

export function nativePendingRequired(item:NativeImport|undefined,policy?:Workspace['dependencyPolicy']):boolean{return !!item&&parseNativeBridge(item.bridgeJSON,policy).source.version===2;}

function legacyEnvelope(b:NativeBridge):b is NativeBridge&{version:2;requiredCapabilities:['legacy-draft-recovery-v1']}{return b.format==='taskandeye-web-native-data'&&b.version===2&&b.producer==='taskandeye-web-export/data-v2';}
function validateLegacyDraft(b:NativeBridge,d:NativeSourceDraft):void{
 const capture=d.key==='qa-new',v=d.value,uuid=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
 if(!legacyEnvelope(b)||!object(d)||d.version!==1||Object.keys(d).some(k=>!['version','key','value'].includes(k))||!object(v)||typeof v.title!=='string'||typeof v.body!=='string'||Object.keys(v).some(k=>!['title','body','captureID','parentID','baseRevision','assignee','mutationID','localRevision','replyTo','messageID','withdrawal'].includes(k))||(!capture&&!uuid(d.key.slice(7)))||['captureID','parentID','mutationID'].some(k=>v[k as keyof NativeDraftPayload]!=null&&!uuid(v[k as keyof NativeDraftPayload]))||['baseRevision','localRevision'].some(k=>v[k as keyof NativeDraftPayload]!=null&&(!Number.isSafeInteger(v[k as keyof NativeDraftPayload])||Number(v[k as keyof NativeDraftPayload])<1))||v.assignee!=null&&typeof v.assignee!=='string'||['replyTo','messageID','withdrawal'].some(k=>v[k as keyof NativeDraftPayload]!=null))throw Error('Unsupported legacy draft metadata or reply/edit/withdraw operation; source retained.');
}
function nativeLegacyDraftSources(b:NativeBridge,source:NativeSource):{source:NativeSourceDraft;snapshot:NativeLegacyDraftSnapshot}[]{
 const drafts=source.drafts.filter(d=>d?.key==='qa-new'||typeof d?.key==='string'&&d.key.startsWith('answer:'));
 if(!legacyEnvelope(b)){if(drafts.length||b.snapshot.legacyCaptureDrafts!==undefined||b.snapshot.legacyAnswerDrafts!==undefined)throw Error('Legacy drafts require the explicit data-v2 envelope.');return [];}
 if(JSON.stringify(b.requiredCapabilities)!==JSON.stringify(['legacy-draft-recovery-v1'])||!drafts.length||!Array.isArray(b.snapshot.legacyCaptureDrafts)||!Array.isArray(b.snapshot.legacyAnswerDrafts))throw Error('Unsupported legacy envelope capabilities or coverage.');
 const out:{source:NativeSourceDraft;snapshot:NativeLegacyDraftSnapshot}[]=[];
 for(const [kind,snapshots]of [['capture',b.snapshot.legacyCaptureDrafts],['answer',b.snapshot.legacyAnswerDrafts]]as const){
  const expected=drafts.filter(d=>(d.key==='qa-new')===(kind==='capture'));if(snapshots.length!==expected.length||new Set(snapshots.map(s=>s?.key)).size!==expected.length)throw Error('Incomplete or duplicate legacy source coverage.');
  for(const d of expected){validateLegacyDraft(b,d);const snapshot=snapshots.find(s=>s?.key===d.key),taskId=kind==='capture'?null:d.key.slice(7),tree=b.snapshot.tree as {tombstones:string[]},destinationStatus=taskId===null?'unplaced':b.snapshot.nodes.some(n=>n.id===taskId)?'live':tree.tombstones.includes(taskId)?'tombstoned':'unplaced';
   if(!snapshot||!legacySnapshotMatches(snapshot,{key:d.key,kind,taskId,destinationStatus,baseStatus:'unknown',receiptStatus:'unknown'}))throw Error('Legacy source binding or destination status disagrees.');out.push({source:d,snapshot});
  }
 }
 return out;
}
function legacyCaptureSnapshot(key:string):NativeRawTaskDraftSnapshot{return{key,placement:'unplaced',logSHA256:null,head:null,saved:null,baseRevision:null,base:null,baseStatus:'unknown'};}
function legacyAnswerSnapshot(b:NativeBridge,key:string):NativeOrphanSnapshot{
 const taskId=key.slice(7),tree=b.snapshot.tree as {tombstones:string[]};return{key,taskId,operation:'append',placement:b.snapshot.nodes.some(n=>n.id===taskId)?'live':tree.tombstones.includes(taskId)?'tombstoned':'unplaced',logSHA256:null,head:null,baseRevision:null,baseStatus:'unknown',base:null,current:null,semanticHash:null,mutationID:null,matches:[]};
}
function legacySnapshotMatches(actual:object,expected:object):boolean{return Object.keys(actual).length===Object.keys(expected).length&&Object.entries(expected).every(([k,v])=>JSON.stringify((actual as Record<string,unknown>)[k])===JSON.stringify(v));}

export function nativeHistoricalIdentity(source:NativeSource,id:string):boolean{
 return JSON.stringify(source).toLowerCase().includes(id.toLowerCase());
}
