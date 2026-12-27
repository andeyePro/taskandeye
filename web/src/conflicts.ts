import{discardTimer}from'./timer-run-schema';
import { equalRecord, newestCopies, type Local, type Recovery } from './storage';
import { ownToJoin } from './sample';
import { answered, begunAgain, landed, lastRestore, neverAgreed, prepareSync, restoreTaken, type SyncResult } from './sync';
import { timestamp, validate, type Task, type Workspace } from './model';
import { keepPrivate } from './diary';
import { type AgentChange, type Kind, type Settled, left, mergeWorkspaces, unionBase, withAdditions } from './merge';
import type { NativeImport } from './native-schema';
import { bringBack } from './bring-back';
import { keepUndeleted, noteDeletedToo, withUndeleted } from './task-undelete';
// `merged`: the two copies with each other's changes that do not collide, one per choice (withMerges). `carried`, where
// they cannot merge: a whole copy with what only the other copy added, for each choice that can keep it.
export type Preview = { device: Local; remote: SyncResult & { workspace: NonNullable<SyncResult['workspace']> }; load?: true;targetSyncScope?:string|null;merged?:{local:Workspace;remote:Workspace};carried?:{local?:Workspace;remote?:Workspace};why?:string };
type Difference = { label: string; device: string; remote: string;task?:string;field?:string };
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const raw = (value: unknown): string => Array.isArray(value) ? `${value.length} ${value.length === 1 ? 'item' : 'items'}` : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : typeof value === 'number' ? String(value) : typeof value === 'string' && !/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(value) ? `“${value}”` : 'Present';
const display = (value: unknown): string => value === undefined ? '(not present)' : value === '' ? '(empty text)' : value === null ? '(none)' : raw(value);
// A task field's value as the beta shows it: a date as a local date, tags as words, and the tasks a field names by their
// titles (`title`), never by id.
export const shownValue=(field:string|undefined,v:unknown,title:(id:string)=>string|undefined=()=>undefined):string=>{
  if(field!==undefined&&['due','hardDeadline','softTarget','nextReviewAt','holdUntil','archivedAt','scheduledStart'].includes(field)&&typeof v==='number')return new Date(v).toLocaleString();
  
  const named=(id:unknown)=>typeof id==='string'&&title(id)!==undefined?`“${title(id)}”`:'another task';
  if(field==='parent'&&typeof v==='string')return named(v);
  if(field==='dependencies'&&Array.isArray(v)&&v.length)return v.map(named).join(', ');
  if(Array.isArray(v)&&v.length&&v.every(x=>typeof x==='string'))return v.join(', ');
  return display(v);
};
const timerDisplay = (w: Workspace): string => !w.timer ? '(none)' : `“${w.tasks.find(t=>t.id===w.timer!.taskId)!.title}”, started ${new Date(w.timer.startedAt).toLocaleString()}`;
// Every Workspace field needs a label here, so a new field cannot be left out of the comparison.
export const labels:Record<keyof Workspace,string>={format:'Workspace format',version:'Workspace schema version',requiredFeatures:'Required workspace features',id:'Workspace identity',name:'Workspace name',priorityPolicy:'Importance policy',assistanceAcceptances:'Accepted fixture assistance',tasks:'Task order',dependencyPolicy:'Dependency policy',linkEdits:'Local link edit history',nativeLinks:'Preserved native links',nativeHistoricalTime:'Historical native time',entries:'Time entries',timerTerminals:'Timer terminal history',timerHandoffs:'Timer handoffs',timerCorrections:'Timer end corrections',timer:'Running timer',taskOperations:'Task completion history',archiveOperations:'Archive history',parentReviews:'Parent reviews',parentReviewQueue:'Parent review queue',personal:'Personal actor bindings',personalAcks:'Message acknowledgments',messages:'Conversation messages',drafts:'Message drafts',nativeOrphanDrafts:'Orphan native conversation drafts',nativeOrphanDecisions:'Orphan conversation recovery decisions',nativeRawTaskDrafts:'Raw-only native task drafts',nativeRawTaskDecisions:'Raw-only task recovery decisions',nativeAmendmentDrafts:'Native amendment recoveries',nativeAmendmentDraftDecisions:'Native amendment recovery decisions',nativeMessageAmendments:'Native local message amendments',editDrafts:'Message edit drafts',threadsDone:'Done conversations',agentAuthority:'Agent permissions',participants:'Participant names and colours',readMarks:'Read marks',deviceNames:'Device names',unlinkedDevices:'Devices not linked yet',deviceKinds:'Device kinds shown',places:'Places',folds:'Opened and closed tasks',focus:'Focus',energy:'Energy levels',energyLog:'Energy log',messageChecks:'Ticks on checklist lines',denyChecks:'Deny checks',denySchedule:'When to check every Deny again',noReplyReceipts:'No-reply receipts',statusAsks:'Task&I’s status asks to agents',answeredElsewhere:'Agents’ notes of where they answered',awaitingDismissals:'Dismissed replies',briefs:'Briefs to agents',strategyShared:'Working hours and ranking',commandPrefs:'Keys and pinned buttons',timeDevices:'Browsers beside Time&I',looks:'Themes and task colours',nativeTaskDrafts:'Imported task drafts',nativeMessageDrafts:'Native message draft recoveries',nativeMessageDraftDecisions:'Native message draft decisions',nativeCaptureDraft:'Native capture draft',nativeCaptureDecisions:'Native capture decisions',nativeDraftDecisions:'Native draft decisions',nativeBatchRecoveries:'Native batch recovery decisions',batchExecution:'Submitted batch reply attempts',batchReply:'Batch reply draft',nativeCapacity:'Local native capacity projection',nativeConversationVisibility:'Native conversation archive preferences',nativeLive:'Native live continuity ledger',nativeImport:'Native preservation bridge',diary:'Whether others may read the diary'};
// bridgeSHA256 pins bridgeJSON, so the bridge body can stay out of the panel without hiding a difference.
const bridge=(n?:NativeImport):unknown=>n&&Object.fromEntries(Object.entries(n).filter(([k])=>k!=='bridgeJSON'));
const bare=(v:unknown):unknown=>Array.isArray(v)&&!v.length?undefined:v;
export function differences(preview: Preview): Difference[] {
  const result: Difference[] = [];
  const compare = (label: string, local: unknown, remote: unknown): void => { if (!same(bare(local),bare(remote))) result.push({label,device:display(local),remote:display(remote)}); };
  const local = chosen(preview,'local'), remote = chosen(preview,'remote');
  const named = (id: string) => (local.tasks.find(t=>t.id===id) ?? remote.tasks.find(t=>t.id===id))?.title;
  for (const key of new Set([...Object.keys(labels),...Object.keys(local),...Object.keys(remote)]) as Set<keyof Workspace>) {
    if (key==='tasks') {
      const ours = new Map(local.tasks.map(t=>[t.id,t])), theirs = new Map(remote.tasks.map(t=>[t.id,t]));
      for (const id of new Set([...ours.keys(),...theirs.keys()])) {
        const a=ours.get(id),b=theirs.get(id),title=a?.title ?? b!.title;
        if (!a || !b) {result.push({label:`${title}: whole task`,task:title,device:a?'Kept':'Deleted',remote:b?'Kept':'Deleted'});continue;}
        for (const field of new Set([...Object.keys(a),...Object.keys(b)]) as Set<keyof Task>) if (field==='edited'||field==='handed'||field==='joinedThreads') continue; else if (!same(bare(a[field]),bare(b[field]))) {
          result.push({label:`${title}: ${field}`,task:title,field,device:shownValue(field,a[field],named),remote:shownValue(field,b[field],named)});
        }
      }
      compare(labels.tasks,local.tasks.map(t=>t.id),remote.tasks.map(t=>t.id));
    }
    else if (key==='timer') { if(!same(local.timer,remote.timer)) result.push({label:labels.timer,device:timerDisplay(local),remote:timerDisplay(remote)}); }
    else if (key==='nativeImport') compare(labels.nativeImport,bridge(local.nativeImport),bridge(remote.nativeImport));
    else compare(labels[key]??key,local[key],remote[key]);
  }
  return result;
}
const baseHolds=(l:Local,remote:SyncResult,sent:ReadonlySet<string>):boolean=>{
  const base=l.base,o=l.outgoing,w=l.workspace;
  return !!base&&!!remote.workspace&&base.version===l.syncVersion&&base.workspace.id===w.id&&remote.workspace.id===w.id&&
    (!o||sent.has(o.operationId)||remote.version===o.baseVersion+1&&!equalRecord(remote.workspace,o.workspace));
};
// The copy this device last synced, when it is of this workspace, whether or not a merge may rest on it.
const baseOf=(p:Preview):Workspace|undefined=>p.device.base?.workspace.id===p.device.workspace.id?p.device.base.workspace:undefined;
// What each choice may count as already known to its own side, so not added on the other since: the base and, for this
// device, the copy it last sent, which the other device may hold though this device has deleted something in it since.
const knownTo=(p:Preview,choice:'local'|'remote'):Workspace[]=>{const base=baseOf(p),sent=p.device.outgoing?.workspace;return [...base?[base]:[],...choice==='local'&&sent?[sent]:[]];};
export function withMerges(p: Preview, sent: ReadonlySet<string> = answered, agent: readonly AgentChange[] = []): Preview {
  const base=baseOf(p);
  if(p.load||!base||p.device.workspace.id!==p.remote.workspace.id)return p;
  const holds=baseHolds(p.device,p.remote,sent),w=p.device.workspace,theirs=p.remote.workspace;
  let why='this device’s last send may have reached the service, so a merge could bring back what the other device removed';
  if(holds){
    const keep=mergeWorkspaces(base,w,theirs,validate,'l',agent),use=mergeWorkspaces(base,w,theirs,validate,'r',agent);
    if('workspace' in keep&&'workspace' in use)return {...p,merged:{local:keep.workspace,remote:use.workspace}};
    why=('cannot' in keep?keep:use as {cannot:string}).cannot;
  }
  const keep=withAdditions(base,p.device.outgoing?.workspace,w,theirs),use=holds?withAdditions(base,undefined,theirs,w):null;
  const local=keep&&keep!==w?keep:undefined,remote=use&&use!==theirs?use:undefined;
  return local||remote?{...p,carried:{local,remote},why}:{...p,why};
}
const sides=(p:Preview,choice:'local'|'remote')=>choice==='local'?{own:p.device.workspace,other:p.remote.workspace}:{own:p.remote.workspace,other:p.device.workspace};
// The copy a choice leaves, before resolveConflict saves both.
const chosen=(p:Preview,choice:'local'|'remote'):Workspace=>p.merged?.[choice]??p.carried?.[choice]??sides(p,choice).own;
export type Dropped=Record<Kind,number>;
export function wouldDrop(p: Preview, choice: 'local'|'remote'): Dropped {
  const {own,other}=sides(p,choice);
  return left(knownTo(p,choice),own,p.load||p.merged?own:other,chosen(p,choice));
}
const counted=(n:number,one:string,many:string)=>n?`${n} ${n===1?one:many}`:'';
const listed=(items:string[])=>items.length>1?`${items.slice(0,-1).join(', ')} and ${items.at(-1)}`:items[0]??'';
// "9 tasks, 14 messages and 3 time entries", or '' when a choice removes nothing.
export function droppedText(d:Dropped):string{
  return listed([counted(d.tasks,'task','tasks'),counted(d.messages,'message','messages'),counted(d.entries,'time entry','time entries'),counted(d.taskOperations+d.archiveOperations,'history record','history records'),counted(d.drafts+d.editDrafts,'draft','drafts'),counted(d.threadsDone,'done conversation','done conversations')].filter(Boolean));
}
// The two presses: a choice that would remove something asks first, and acts on a second press of the same choice a
// second or more after it asked, so the second click of a double click never answers the question it raised.
export function pressed(p:Preview,choice:'local'|'remote',asked:{choice:'local'|'remote';at:number}|null,now:number):'ask'|'act'|'ignore'{
  if(asked?.choice===choice)return now-asked.at<1000?'ignore':'act';
  return Object.values(wouldDrop(p,choice)).some(n=>n>0)?'ask':'act';
}
// Tasks a choice brings back that its own side had deleted, as the other side added to them, by title: “Kettle” is back.
export function broughtBack(p:Preview,choice:'local'|'remote'):string{
  const base=baseOf(p),{own}=sides(p,choice),mine=new Set(own.tasks.map(t=>t.id));
  const back=chosen(p,choice).tasks.filter(t=>!mine.has(t.id)&&base?.tasks.some(b=>b.id===t.id)).map(t=>`“${t.title}”`);
  if(!back.length)return '';
  const names=back.length>3?`${back.slice(0,3).join(', ')} and ${back.length-3} more`:listed(back),by=choice==='local'?'the other device':'this device';
  return back.length===1?`${names} is back: ${by} added to it.`:`${names} are back: ${by} added to them.`;
}
function commonBase(l:Local,remote:SyncResult,sent:ReadonlySet<string>,reused:ReadonlySet<string>):{version:number;workspace:Workspace}|null{
  if(baseHolds(l,remote,sent))return l.base!;
  const o=l.outgoing;
  return o&&reused.has(o.operationId)&&remote.workspace?.id===l.workspace.id&&o.workspace.id===l.workspace.id&&remote.version>o.baseVersion+1?{version:o.baseVersion+1,workspace:o.workspace}:null;
}
export function mergeStale(input: Local, remote: SyncResult, sent: ReadonlySet<string> = answered, agent: readonly AgentChange[] = [], settled: Settled[] = [], now = Date.now(), reused: ReadonlySet<string> = landed, fell: string[] = [], refused: string[] = []): Local | null {
  const current=asBegunAgain(input,remote),theirs=remote.workspace,mine=current.workspace;
  if(!theirs||remote.version<=current.syncVersion||theirs.id!==mine.id)return null;
  // Two workspaces made apart share nothing, so nothing is missing from either: everything in both stays.
  // The format is the newer of the two, which holds what either has.
  if(theirs.id!==input.workspace.id&&neverAgreed(input))return mergeOnto(current,remote,theirs,{version:0,workspace:{...unionBase(mine,theirs),version:Math.min(mine.version,theirs.version) as Workspace['version']}},null,'',agent,settled,now,fell,refused);
  const known=commonBase(current,remote,sent,reused),last=current.base?.workspace.id===mine.id?current.base:null;
  return mergeOnto(current,remote,theirs,known,last,'',agent,settled,now,fell,refused);
}
function asBegunAgain(local:Local,remote:SyncResult):Local{
  if(!remote.workspace||remote.workspace.id===local.workspace.id)return local;
  const joins=neverAgreed(local);if(!joins&&!begunAgain(local,remote.restores))return local;
  const {parentReviewQueue:_,...rest}=local;
  return {...rest,workspace:joins?ownToJoin(local.workspace,remote.workspace):{...local.workspace,id:remote.workspace.id},base:undefined,outgoing:null};
}
export function mergeRestored(input: Local, remote: SyncResult, shared: {version:number;workspace:Workspace}|null, agent: readonly AgentChange[] = [], settled: Settled[] = [], now = Date.now(), fell: string[] = [], refused: string[] = []): Local | null {
  const current=asBegunAgain(input,remote),theirs=remote.workspace;
  if(theirs&&theirs.id!==current.workspace.id||current.restore===lastRestore(remote))return null;
  if(!theirs)return prepareSync({...restoreTaken(current,remote),syncVersion:remote.version,dirty:true,outgoing:null,base:undefined});
  return mergeOnto(current,remote,theirs,shared,null,'merged onto the service, which was restored from a backup',agent,settled,now,fell,refused);
}
function mergeOnto(current: Local, remote: SyncResult, theirs: Workspace, known: {version:number;workspace:Workspace}|null, last: Local['base']|null, onKnown: string, agent: readonly AgentChange[], settled: Settled[], now: number, fell: string[], refused: string[]): Local {
  const mine=current.workspace;
  if(known)noteDeletedToo(known.workspace,mine,theirs);
  const tries:[string,Workspace|undefined][]=[[onKnown,known?.workspace],['merged on this device’s last synced copy',known?undefined:last?.workspace],['merged everything both devices hold',unionBase(mine,theirs)]];
  let these:Settled[]=[],workspace:Workspace|null=null,way='';
  for(const [why,base] of tries){
    if(!base)continue;
    these=[];const merged=mergeWorkspaces(withUndeleted(base,current.undeleted,mine,theirs),mine,theirs,validate,undefined,agent,these);
    if('workspace' in merged){workspace=merged.workspace;way=why;break;}
    refused.push(merged.cannot);
  }
  if(!workspace){these=[];way='kept the other device’s copy with what this device added';workspace=withAdditions(unionBase(mine,theirs),undefined,theirs,mine)??keepPrivate(mine,structuredClone(theirs));}
  settled.push(...these);
  if(way)fell.push(way);
  const copy:Recovery[]=these.length||way?[{id:crypto.randomUUID(),createdAt:now,device:structuredClone(mine),remote:structuredClone({version:remote.version,workspace:theirs}),outgoing:structuredClone(current.outgoing??null),...(mine.timer||theirs.timer?{kind:'timer-replacement' as const}:{}),...(known??last?{base:structuredClone((known??last)!)}:{})}]:[];
  return prepareSync(keepUndeleted({...restoreTaken(current,remote),workspace,syncVersion:remote.version,dirty:!equalRecord(workspace,theirs),outgoing:null,base:{version:remote.version,workspace:structuredClone(theirs)},...(copy.length?{recoveries:newestCopies([...current.recoveries??[],...copy])}:{})}));
}
export function mergeOntoStored(base: Workspace, mine: Workspace, stored: Local, now = Date.now()): Local {
  const theirs=stored.workspace;
  if(equalRecord(mine,base)||equalRecord(mine,theirs))return stored;
  let settled:Settled[]=[],workspace:Workspace|null=null,whole=true;
  for(const from of [base,unionBase(mine,theirs)]){
    settled=[];const merged=mergeWorkspaces(from,mine,theirs,validate,undefined,[],settled);
    if('workspace' in merged){workspace=merged.workspace;whole=from===base;break;}
  }
  if(!workspace){settled=[];workspace=withAdditions(unionBase(mine,theirs),undefined,theirs,mine)??structuredClone(theirs);}
  const copy:Recovery[]=settled.length||!whole?[tabCopy(base,mine,theirs,stored.syncVersion,now)]:[];
  if(!copy.length&&equalRecord(workspace,theirs))return stored;
  const ids=new Set(workspace.tasks.map(t=>t.id)),{parentReviewQueue:queue,...rest}=stored;
  return {...rest,workspace,dirty:true,...(queue?{parentReviewQueue:{...queue,ids:queue.ids.filter(id=>ids.has(id))}}:{}),...(copy.length?{recoveries:newestCopies([...stored.recoveries??[],...copy])}:{})};
}
// A saved conflict copy of what a tab held beside what another tab stored.
export const tabCopy=(base: Workspace, mine: Workspace, theirs: Workspace, version: number, now = Date.now()): Recovery =>
  structuredClone({id:crypto.randomUUID(),createdAt:now,device:mine,remote:{version,workspace:theirs},outgoing:null,...(mine.timer||theirs.timer?{kind:'timer-replacement' as const}:{}),base:{version,workspace:base}});
export function resolveConflict(current: Local, preview: Preview, checked: SyncResult, choice: 'local'|'remote'|'remote-without-timer'|'remote-observe', now = Date.now()): Local {
  if (current.generation !== preview.device.generation || !same(current.workspace,preview.device.workspace) || !same(current.outgoing,preview.device.outgoing))
    throw new Error('Local edits changed after this preview. Inspect again before choosing a version.');
  if (!same(checked,preview.remote)) throw new Error('The service changed after this preview. Inspect again before choosing a version.');
  if (!checked.workspace || (checked.workspace.id !== current.workspace.id && (!preview.load || choice==='local'))) throw new Error('Cannot keep local data against a different workspace. Use the explicit load comparison.');
  const targetScope=preview.targetSyncScope===null?undefined:preview.targetSyncScope??current.syncScope;
  if(current.outgoing&&targetScope!==current.syncScope)throw new Error('Resolve the saved operation in its original account before changing this sync binding.');
  if(choice==='remote-observe'&&checked.workspace.timer&&!checked.workspace.timer.run)throw new Error('This legacy service timer has no recorded browser identity. Export it or choose the explicit without-timer comparison.');
  if (choice==='remote' && checked.workspace.timer) throw new Error('The service has a running timer. Choose explicitly to use its data without starting that timer here.');
  if(!timestamp(now)) throw new Error('Invalid comparison capture time. Nothing was replaced.');
  const timed=!!(current.workspace.timer || checked.workspace.timer);
  const base=baseOf(preview);
  const recovery: Recovery = { id:crypto.randomUUID(), createdAt:now, device:structuredClone(current.workspace),
    remote:structuredClone(preview.remote), outgoing:structuredClone(current.outgoing ?? null),...(timed?{kind:'timer-replacement' as const}:{}),...(base?{base:{version:current.base!.version,workspace:structuredClone(base)}}:{}) };
  const incoming=structuredClone(chosen(preview,'remote')),legacy=choice==='remote-without-timer'&&!!incoming.timer&&!incoming.timer.run;
  if(legacy) discardTimer(incoming);
  const resolved: Local = { ...current, workspace:choice==='local' ? structuredClone(chosen(preview,'local')) : incoming,
    syncVersion:preview.remote.version, syncBound:true, dirty:choice==='local' || !equalRecord(incoming,preview.remote.workspace), outgoing:null,
    base:{version:preview.remote.version,workspace:structuredClone(preview.remote.workspace)}, recoveries:newestCopies([...(current.recoveries ?? []),recovery]) };
  if(targetScope===undefined)delete resolved.syncScope;else resolved.syncScope=targetScope;
  // Replacing the old operation is explicit; no request is sent here.
  return choice==='local' ? prepareSync(resolved) : resolved;
}
// Hosted Decide later outlives a reload: this device keeps only which conflict it set aside, by sync account,
// workspace and the other device's revision, never task text. A newer revision is a new conflict and shows.
type StorageAccess=()=>Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export const CONFLICT_HOLD_KEY='taskandeye-conflict-hold-v1';
export const conflictHoldKey=(p:Preview):string=>JSON.stringify([p.device.syncScope??null,p.device.workspace.id,p.remote.version]);
export function loadConflictHold(storage:StorageAccess=()=>localStorage):string|null{
  try{return storage().getItem(CONFLICT_HOLD_KEY);}catch{return null;}
}
export function saveConflictHold(hold:string|null,storage:StorageAccess=()=>localStorage):void{
  try{if(hold===null)storage().removeItem(CONFLICT_HOLD_KEY);else storage().setItem(CONFLICT_HOLD_KEY,hold);}
  catch{/* The hold then lasts for this page only. */}
}
const KEYED:Partial<Record<keyof Workspace,string>>={tasks:'id',entries:'id',messages:'id',drafts:'taskId',editDrafts:'messageId',threadsDone:'rootId',taskOperations:'id',archiveOperations:'id'};
const ORDERED:readonly (keyof Workspace)[]=['tasks','entries','messages','taskOperations','archiveOperations'];
// Only while the base is certainly the common ancestor (baseHolds), and counting what this device sent as known.
export function onlyAdded(p:Preview,sent:ReadonlySet<string>=answered):boolean{
  const base=baseOf(p),w=p.device.workspace,theirs=p.remote.workspace,outgoing=p.device.outgoing?.workspace;
  if(p.load||!base||w.id!==theirs.id||w.timer||theirs.timer||!baseHolds(p.device,p.remote,sent))return false;
  for(const key of new Set([...Object.keys(base),...Object.keys(w)]) as Set<keyof Workspace>){
    if(key==='version'||key==='requiredFeatures')continue;
    const id=KEYED[key];
    if(!id){if(!same(base[key],w[key])&&!same(theirs[key],w[key]))return false;continue;}
    const rows=(x:Workspace|undefined)=>((x?.[key]??[]) as Record<string,unknown>[]),mine=new Map(rows(w).map(r=>[r[id],r]));
    for(const r of rows(base))if(!same(mine.get(r[id]),r))return false;
    // What it sent since and changed after counts as a change too.
    for(const r of rows(outgoing))if(!rows(base).some(b=>b[id]===r[id])&&mine.has(r[id])&&!same(mine.get(r[id]),r))return false;
    // Moving rows around is a change the other copy would lose.
    if(ORDERED.includes(key)){const was=rows(base).map(r=>r[id]),order=rows(w).map(r=>r[id]).filter(k=>was.includes(k));if(!same(order,was))return false;}
    // A draft added here is lost where the other device has its own draft on that task.
    if(key==='drafts')for(const r of mine.values())if(!(base.drafts??[]).some(d=>d.taskId===r.taskId)&&theirs.drafts?.some(d=>d.taskId===r.taskId))return false;
  }
  return true;
}
// The other device's copy with what this device added, both copies saved first as any choice saves them.
export function combineAdded(current: Local, preview: Preview, checked: SyncResult, now = Date.now()): Local {
  if(!onlyAdded(preview))throw new Error('This device has changed more than it added, so nothing was combined. Its copy is kept.');
  const known=[baseOf(preview)!];
  const used=resolveConflict(current,preview,checked,'remote',now),back=bringBack(used.workspace,used.recoveries!.at(-1)!.device,known);
  if(back.skipped.length)throw new Error(`Nothing was combined: ${back.skipped[0]} would not fit the other device’s copy. This device’s copy is kept.`);
  return prepareSync({...used,workspace:back.workspace,dirty:true});
}
