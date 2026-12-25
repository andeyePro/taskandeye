import{initialNativeCapacity}from'./native-capacity';
import{nativeOriginalHistory}from'./native-original-history';
import{nativeManualPlanning}from'./native-manual-planning';
import{nativeOccurrenceContext}from'./native-occurrence';
import{planDuration}from'./estimate-duration';
import{activateDependencies}from'./dependency-policy';
import{nativeLinkSnapshot}from'./native-links';
import {upgradeWorkspace,workspaceFeatures,timestamp,type Workspace,type Message,type Task}from'./model';
import{parseNativeBridge,nativeEstimateFields,nativeBasicDateFields,nativeMetadataFields,NATIVE_SUPPORTED_FIELDS,nativeHash,nativeMessageHistory,nativeTaskDraftSources,nativeCaptureSource,nativeMessageDraftSources,nativeAmendmentDraftSources,nativeRawTaskDraftSources,nativeOrphanSources,nativeTimeRows,nativeCapabilityFields,nativeCompletionFields,type NativeBridge,type NativeSource,type NativeNode,type NativeAttribution}from'./native-schema';
import{currentRevision,currentText,digest}from'./personal-schema';
type MigrationReport={sourceKind:string;sourceSHA256:string;workspaceId:string;sourceNodeLogs:number;archiveOnlyNodes:number;tasks:number;drafts:number;captures:number;messageDrafts:number;amendmentDrafts:number;rawTaskDrafts:number;orphanDrafts:number;messages:number;timeEntries:number;historicalTimeEntries:number;deletedTimeEntries:number;projections:number;pendingSidecars:number;defaults:string[];preserved:string[]};
export type MigrationPreview={version:1;expected:string;reviewSHA256:string;sourceSHA256:string;bridgeSHA256:string;bridgeJSON:string;dependencyPolicy?:Workspace['dependencyPolicy'];report:MigrationReport};
const fail=(path:string,why:string):never=>{throw new Error(`Native import ${path}: ${why}. No data was changed.`)};
const date=(value:unknown,path:string):number=>{if(typeof value!=='string')return fail(path,'timestamp missing');const n=Date.parse(value);if(!timestamp(n)||new Date(n).toISOString()!==value)return fail(path,'unsupported timestamp; requires exact UTC milliseconds in the web range');return n};
function taskView(n:NativeNode,defaults:string[],personal:NonNullable<Workspace['personal']>,source:NativeSource,dependencyPolicy?:Workspace['dependencyPolicy']):Task{
  const f=n.fields,path='nodes/'+n.id;
  for(const key of Object.keys(f))if(!NATIVE_SUPPORTED_FIELDS.has(key))fail(path+'/fields/'+key,'field requires an explicit semantics adapter; preserve this source and update the exporter/importer');
  const state=f.status??'open';if(!['open','done','dropped'].includes(state as string))fail(path+'/fields/status','unknown native status cannot be guessed');
  const priority=f.priority===undefined?1000000:f.priority;if(typeof priority!=='number'||!Number.isSafeInteger(priority)||priority<0||priority>999999&&f.priority!==undefined)fail(path+'/fields/priority','native importance must be an exact integer0..999999, or absent');
  if(f.priority===undefined)defaults.push(n.id+': native importance absent; preserved as unprioritised after every explicit native importance');if(f.estimate===undefined)defaults.push(n.id+': native estimate absent; web default15minutes');
  if(n.activity.legacy)defaults.push(n.id+': legacy question remains in title/context; answer IDs retained; source-record times are observations, original send times unknown');
  const estimate=nativeEstimateFields(n,source);if(estimate.estimateDuration!==undefined){const conversion=planDuration(estimate.estimateDuration);defaults.push(n.id+': exact native duration retained; known whole-minute conversion '+conversion.wholeMinutes.toString()+'. '+(conversion.estimated?'Planning minutes: '+conversion.planningMinutes+'.':'Unestimated:60-minute planning allowance, not known estimated time.'));}
  const originalHistory=nativeOriginalHistory(n,source);if(originalHistory.fields.slice(4).some(f=>f.record))defaults.push(n.id+': original repeat configuration is read-only history. Tasks use existing web task rules; no repeat execution, native template-count exclusion or automatic scheduling is activated.');
  const manual=nativeManualPlanning(n,source);if(manual.fields.length)defaults.push(n.id+': manual start/day allocation retained; no hold, eligibility filter or automatic scheduling is activated. Unsupported original weekday lists stay in source history.');
  const occurrence=nativeOccurrenceContext(n,source);if(occurrence.fields.length)defaults.push(n.id+': original occurrence context retained read-only; no recurrence generation, duplicate-count filtering or scheduling is activated.');
  const assignee=n.activity.assignee;if(assignee!==null&&assignee!==undefined&&!['local','astra'].includes(assignee))fail(path+'/activity/assignee','unknown actor routing');
  return{...manual.current,...(occurrence.identity?{nativeOccurrence:occurrence.identity}:{}),...nativeBasicDateFields(n,source),...nativeMetadataFields(n,source),...nativeCapabilityFields(n,source),...(dependencyPolicy?nativeCompletionFields(n,source):{}),id:n.id,parent:n.parent,title:n.title,action:'',context:n.body,priority:priority as number,...estimate,state:state as Task['state'],due:f.due===undefined?null:date(f.due,path+'/fields/due'),holdUntil:f.hold_until===undefined?0:date(f.hold_until,path+'/fields/hold_until'),dependencies:[],...(f.archive_tier==='archive'&&f.archived_at!==undefined?{archivedAt:date(f.archived_at,path+'/fields/archived_at')}:{ }),assignedActorId:assignee==='astra'?personal.importedAgentId:assignee==='local'?personal.humanId:null};
}
function nativeMessages(bridge:NativeBridge,source:NativeSource,personal:NonNullable<Workspace['personal']>):Message[]{
  const out:Message[]=[],byId=new Map<string,Message>();
  for(const node of bridge.snapshot.nodes){
    let lastHead=0;const archived=source.visibility.archived;
    for(const event of nativeMessageHistory(node)){
      const record=event.record,activity=event.activity;
      if(!record||!activity||!Number.isSafeInteger(record.seq)||record.seq<=lastHead||typeof record.opID!=='string'||!record.opID||typeof record.author!=='string'||!record.author||!Array.isArray(activity.messages))fail('nodes/'+node.id+'/activityHistory','invalid native activity history');
      lastHead=record.seq;const at=date(record.ts,'activity/'+record.opID+'/ts');
      for(const m of activity.messages){
        if(!m||typeof m.id!=='string'||!m.id||!['local','astra'].includes(m.author)||!(m.model===null||typeof m.model==='string')||typeof m.text!=='string'||!m.text.trim()||!Number.isSafeInteger(m.generation)||m.generation<0||!(m.replyTo===null||typeof m.replyTo==='string'))fail('activity/'+record.opID,'invalid native message');
        const attribution:NativeAttribution={sourceSHA256:bridge.sourceSHA256,actor:m.author,recordAuthor:record.author,operationId:record.opID,generation:m.generation,...(m.legacyRevision===undefined?{}:{protocol:'legacy-exchange-v1' as const,legacyRevision:m.legacyRevision})};
        let existing=byId.get(m.id);
        if(!existing){
          if(m.deleted)fail('messages/'+m.id,'withdrawn message has no retained original text in supplied history');
          if(m.committedHead!==record.seq)fail('messages/'+m.id,'message creation has no exact producing timestamp');
          if(m.replyTo!==null){const target=byId.get(m.replyTo);if(!target||target.taskId!==node.id)fail('messages/'+m.id+'/replyTo','reply target missing or legacy/multi-task context unsupported');}
          existing={id:m.id,taskId:node.id,author:'imported',model:m.model,text:m.text,createdAt:at,replyTo:m.replyTo,actorId:m.author==='local'?personal.humanId:personal.importedAgentId!,recipientId:m.author==='local'?personal.importedAgentId!:personal.humanId,sourceAttribution:attribution};
          byId.set(m.id,existing);out.push(existing);
        }else{
          if(existing.taskId!==node.id||existing.model!==m.model||existing.sourceAttribution?.actor!==m.author||existing.replyTo!==m.replyTo)fail('messages/'+m.id,'native message attribution/routing changed and needs an explicit adapter');
          if(m.deleted){if(existing.withdrawnAt===undefined)existing.withdrawnAt=at;}
          else {if(existing.withdrawnAt!==undefined)fail('messages/'+m.id,'native history cannot restore a withdrawn message; preserve source and review a local restoration instead');if(m.text!==currentText(existing)){
            existing.revisions=[...(existing.revisions??[]),{id:record.opID,author:'imported',model:m.model,text:m.text,createdAt:at,sourceAttribution:attribution}];
          }}
        }
      }
    }
    // Native visibility archives exact text hashes. ID-only native reply links
    // remain ID-only; they do not invent an originally-read target revision.
    for(const m of out.filter(m=>m.taskId===node.id))if(archived[node.id+':'+m.id]===nativeHash(currentText(m)))m.archivedRevision=currentRevision(m);
    if(node.activity.messages?.some(m=>!byId.has(m.id)))fail('nodes/'+node.id+'/activity','current message absent from supplied history');
  }
  return out;
}
// Internal pure Native projection mapping; not incremental import authorization.
export function mapNativeProjection(bridgeJSON:string,at:number,dependencyPolicy?:Workspace['dependencyPolicy']):{workspace:Workspace;report:MigrationReport}{
  const{bridge,source}=parseNativeBridge(bridgeJSON,dependencyPolicy);
  const personal={version:1 as const,humanId:'native:'+source.workspace+':local',fixtureId:'fixture:'+source.workspace,importedAgentId:'native:'+source.workspace+':astra'},defaults:string[]=[];
  if(bridge.format==='taskandeye-web-native-data')defaults.push('Data export: no vault Markdown or attribution sidecars were supplied. Canonical records and author/model history remain preserved; missing colour slots were not assigned.');
  if(bridge.version===2)defaults.push('Legacy capture and answer drafts retain original keys and metadata in source. Historical base and receipt status are unknown; recovery needs an explicit current destination and fresh local intent.');
  const links=nativeLinkSnapshot(source,bridge.snapshot.links,JSON.parse);
  const tasks=bridge.snapshot.nodes.map(n=>taskView(n,defaults,personal,source,dependencyPolicy)),messages=nativeMessages(bridge,source,personal),time=nativeTimeRows(bridge,source),entries=time.entries;
  const nativeDrafts=nativeTaskDraftSources(bridge,source).map(({source:d,snapshot})=>({key:d.key,title:d.value.title,context:d.value.body,assignedActorId:(d.value.mutationID!=null?d.value.assignee:snapshot.saved.assignee)==='astra'?personal.importedAgentId:(d.value.mutationID!=null?d.value.assignee:snapshot.saved.assignee)==='local'?personal.humanId:null,webRevision:1}));
  const capture=nativeCaptureSource(bridge,source),messageDrafts=nativeMessageDraftSources(bridge,source).map(s=>({key:s.source.key,taskId:s.snapshot.taskId,text:s.source.value.body,replyTo:s.source.value.replyTo??null,webRevision:1}));
  const amendmentDrafts=nativeAmendmentDraftSources(bridge,source).map(s=>({key:s.source.key,taskId:s.snapshot.taskId,operation:s.snapshot.operation,messageId:s.snapshot.messageId,text:s.source.value.body,webRevision:1}));
  const orphanDrafts=nativeOrphanSources(bridge,source).map(s=>({key:s.source.key,text:s.source.value.body,destination:null,webRevision:1}));
  const rawTaskDrafts=nativeRawTaskDraftSources(bridge,source).map(s=>({key:s.source.key,title:s.source.value.title,context:s.source.value.body,parent:null,destinationChosen:false,webRevision:1}));
  const w:Workspace={format:'taskandeye-web-validation',version:1,id:source.workspace,name:source.name,...(dependencyPolicy?{dependencyPolicy}:{}),priorityPolicy:'native-numeric-v1',tasks,entries,...(links?{nativeLinks:links}:{}),...(time.historical.length?{nativeHistoricalTime:time.historical}:{}),timer:null,personal,messages,nativeConversationVisibility:{version:1,basis:'native-source',archived:structuredClone(source.visibility.archived)},...(nativeDrafts.length?{nativeTaskDrafts:nativeDrafts}:{}),...(capture?{nativeCaptureDraft:{title:capture.source.value.title,context:capture.source.value.body,parent:capture.source.value.parentID??null,webRevision:1}}:{}),...(messageDrafts.length?{nativeMessageDrafts:messageDrafts}:{}),...(amendmentDrafts.length?{nativeAmendmentDrafts:amendmentDrafts}:{}),...(orphanDrafts.length?{nativeOrphanDrafts:orphanDrafts}:{}),...(rawTaskDrafts.length?{nativeRawTaskDrafts:rawTaskDrafts}:{}),nativeImport:{version:1,bridgeJSON,sourceSHA256:bridge.sourceSHA256,bridgeSHA256:nativeHash(bridgeJSON),importedAt:at}};
  w.nativeCapacity=initialNativeCapacity(w,bridge.snapshot.nodes);
  const features=workspaceFeatures(w);if(features.length){w.version=2;w.requiredFeatures=[...new Set(features)].sort();}
  return{workspace:upgradeWorkspace(w),report:{sourceKind:source.provenance.kind,sourceSHA256:bridge.sourceSHA256,workspaceId:source.workspace,sourceNodeLogs:source.nodes.length,archiveOnlyNodes:bridge.coverage.filter(c=>c.kind==='archive-only').length,tasks:tasks.length,drafts:nativeDrafts.length,captures:Number(capture!==null),messageDrafts:messageDrafts.length,amendmentDrafts:amendmentDrafts.length,rawTaskDrafts:rawTaskDrafts.length,orphanDrafts:orphanDrafts.length,messages:messages.length,timeEntries:entries.length,historicalTimeEntries:time.historical.length,deletedTimeEntries:time.deleted,projections:bridge.projections.length,pendingSidecars:source.pendingSidecars?.length??0,defaults,preserved:[...(source.pendingSidecars?.length?['Exact pending sidecar bytes and intent/receipt identities; no automatic replay']:[]),'Exact source input and all canonical tree/node/time history',...(bridge.projections.length?['Supplied native Markdown and attribution sidecars']:[]),'Supplied historical field snapshots, authors/models, timestamps, generation assertions','Deleted/tombstoned time rows and notes in source archive','Native ID-only replies retain unknown original target revision; no synthetic read/incorporation']}};
}
export function previewNativeMigration(current:Workspace,bridgeJSON:string,dependencyPolicy?:Workspace['dependencyPolicy']):MigrationPreview{
  const {report}=mapNativeProjection(bridgeJSON,0,dependencyPolicy),expected=digest(current);return{version:1,expected,reviewSHA256:digest([expected,nativeHash(bridgeJSON),dependencyPolicy??null]),...(dependencyPolicy?{dependencyPolicy}:{}),sourceSHA256:report.sourceSHA256,bridgeSHA256:nativeHash(bridgeJSON),bridgeJSON,report};
}
export function applyNativeMigration(current:Workspace,preview:MigrationPreview,at=Date.now()):Workspace|null{
  if(preview.version!==1||digest(current)!==preview.expected||preview.reviewSHA256!==digest([preview.expected,nativeHash(preview.bridgeJSON),preview.dependencyPolicy??null]))throw new Error('The local workspace changed. Preview the native import again.');
  if(!timestamp(at))throw new Error('Invalid migration acceptance timestamp.');const{workspace:w}=mapNativeProjection(preview.bridgeJSON,at,preview.dependencyPolicy);
  if(w.nativeImport!.sourceSHA256!==preview.sourceSHA256||nativeHash(preview.bridgeJSON)!==preview.bridgeSHA256)throw new Error('The native source changed after preview.');
  if(current.nativeImport){if(current.nativeImport.bridgeSHA256===preview.bridgeSHA256){if(preview.dependencyPolicy&&!current.dependencyPolicy){return activateDependencies(current);}return null;}throw new Error('A different native bridge is already bound here. Regenerate and compare both exports. Keep both backups and compare before choosing a new workspace; no incremental overwrite is inferred.');}
  if(current.id===w.id&&(current.tasks.length||current.entries.length||current.messages?.length))throw new Error('Native workspace identity collides with current data. Export both copies and compare them; no merge or overwrite is inferred.');
  return w;
}
