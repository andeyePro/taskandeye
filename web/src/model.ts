import{copyRecord}from'./copy-record';
import{validateNativeLive,assertNativeLiveUpgrade,assertNativeProjection,type NativeLive}from'./native-live';
export{previewNativeLive,applyNativeLive,assertNativeProjection}from'./native-live';
import{validateNativeBatchRecoveries,type NativeBatchRecoveryDecision}from'./native-batch-recovery-log';
import{validateBatchReply,type BatchReply}from'./batch-reply';
import{validateBatchExecution,type BatchExecution}from'./batch-execution';
import{validateNativeCapacity,type NativeCapacity}from'./native-capacity';
import{validateNativeVisibility,type NativeConversationVisibility}from'./native-visibility';
import{originalHistoryRequired}from'./native-original-history';
import{manualPlanning,validateManualPlanning}from'./manual-planning';
import type{NativeOccurrence}from'./native-occurrence';
import{validateDurationPair}from'./estimate-duration';
import{basicDates,validateBasicDates}from'./basic-dates';
import{agentProject,validateAgentProject}from'./agent-project';
import{validateTaskRepeat,validateRepeatSeries,type TaskRepeat}from'./repeats';
import{validateMessageImages,type MessageImage}from'./message-images';
import{validateAssistance,type AssistanceAcceptance}from'./assistance-schema';
import{metadata,validateMetadata}from'./task-metadata';
import{validateWebLinks,type WebLinkLedger}from'./web-links';
import type{NativeLinkSnapshot}from'./native-links';
import{validateTimerRuns,terminalTimerEntry,type TimerRun,type TimerTerminal,type TimerHandoff,type TimerCorrection}from'./timer-run-schema';
import {nativePendingRequired,validateNativeImport,type NativeImport,type NativeHistoricalTime,type NativeAttribution,type NativeTaskDraft,type NativeDraftDecision,type NativeCaptureDraft,type NativeCaptureDecision,type NativeMessageRecovery,type NativeMessageDraftDecision,type NativeMessageAmendment,type NativeAmendmentRecovery,type NativeAmendmentDraftDecision,type NativeOrphanDraft,type NativeOrphanDecision,type NativeRawTaskDraft,type NativeRawTaskDecision} from './native-schema';
import {validatePersonal,FIXTURE_MODEL,type PersonalConfig,type PersonalAck,type Routing} from './personal-schema';
import { MAX_TIME, stopTime, elapsedTime, type TimeCore } from './time-core';
import{DEFAULT_PRIORITY,isDecimalPriority,legacyPriority}from'./decimal-priority';
import {validateAgentTask,agentEntryActor,agentOf,recipientOf,type AgentAsk,type Allowance} from './agent-exchange';
import {destructive,validateAgentAuthority,type AgentAuthority} from './agent-authority';
import {needsV2,validateParticipants,type Participant} from './participants';
import {validateReadMarks,type ReadMark} from './read-marks';
import {validateDeviceKinds,validateDeviceNames,validateUnlinkedDevices,type DeviceKind,type DeviceName,type UnlinkedDevice} from './device-names';
import {validatePlaces,type Place} from './places';
import {validateFolds,type Fold} from './folds';
import {validateEnergy,type Energy,type EnergyLog} from './energy';
import {validRechecks,validateDenySchedule,type DenySchedule} from './deny-recheck';
import {validCheckAgain,validateDenyChecks,type CheckAgain,type DenyCheck} from './deny-checks';
import {validateNoReplies,type NoReply} from './no-reply';
import {validateAnsweredElsewhere,validateStatusAsks,type AnsweredElsewhere,type StatusAsk} from './status-asks';
import {validateDismissals,type Dismissal} from './awaiting';
import {validateTaskEmail,type TaskEmail} from './email-task';
import {validateFocus,type Focus} from './focus';
import {validateSharedStrategy,type SharedStrategy} from './strategy';
import {validateCommandPrefs,type CommandPref} from './commands';
import {validateLooks,type Look} from './looks';
import {keepPrivate,needsDiary,validateDiary,type DiaryChoice} from './diary';
import {validateBriefs,type Brief} from './brief';
import {validateMessageChecks,type MessageCheck} from './message-checks';
import {trueNow} from './clock';
import type {EditTimes} from './edit-times';
import type {Handed} from './handovers';
import {validJoins,type JoinedThreads} from './thread-join';
import {countedEntries,needsTimeOnce,runningSpans,validateTimeOnce,type TimeDevice} from './time-once';
import {validMovedFrom,type MovedFrom} from './message-moves';
import {validateMerged,type MergedTask} from './merged-into';
export type Task = {
  id: string; parent: string | null;kind?:string;completable?:boolean;countsInRollups?:boolean; title: string; action: string; context: string;
  tags?:string[];promisedTo?:string;originSource?:string; priority: number|string; estimate: number; estimateDuration?:string; due: number | null;
  scheduledStart?:number;dayAllocation?:string[];nativeOccurrence?:NativeOccurrence;hardDeadline?:number;softTarget?:number;nextReviewAt?:number;agentProject?:string;
  state: 'open' | 'done' | 'blocked' | 'dropped'; completedAt?:string; archivedAt?:number; holdUntil: number; dependencies: string[]; assignedActorId?:string|null;
  agentAsk?:AgentAsk;allowance?:Allowance;repeat?:TaskRepeat;bodyEnergy?:number;mindEnergy?:number;email?:TaskEmail;
  // Whether time is tracked on this task and everything under it, and since when (time-off.ts); absent: as the task above it.
  trackTime?:{on:boolean;at:number};
  edited?:EditTimes;
  handed?:Handed;
  // Which conversations on this task are joined into one thread (thread-join.ts).
  joinedThreads?:JoinedThreads;
  // The tasks merged into this one, so links to them open it (merged-into.ts).
  mergedFrom?:MergedTask[];
};
type TimeLogSource='next'|'manual'|'focus'|'time&i';
export type Entry = { id: string; taskId: string; start: number; end: number; source?:TimeLogSource;actor?:'agent'; device?:string; mac?:string; slice?:string; timerRun?:TimerRun; nativeSource?:{sourceSHA256:string;source:string;sourceRef:string;currentChange:string;note:string|null} };
type MessageRevision = { id: string; author: 'local'|'fixture-agent'|'imported'; model: null|string; sourceAttribution?:NativeAttribution; createdAt: number; text: string };
export type Message = Routing & { id: string; taskId: string; author: 'local'|'fixture-agent'|'imported'|AgentAuthor; model: null|string; sourceAttribution?:NativeAttribution; createdAt: number; text: string; images?: MessageImage[]; replyTo: string | null; withdrawnAt?: number; revisions?: MessageRevision[]; archivedRevision?: string; to?: MessageRecipient; live?: true; needsReply?: false; blocking?: boolean; answers?: string[]; needsYou?: boolean; checkAgain?: CheckAgain; rechecks?: string[]; movedFrom?: MovedFrom; wroteOn?: string; assistant?: { model: string; micros: number } };
export type AgentAuthor=`agent:${string}`;
export type MessageRecipient='owner'|'diary'|`agent:${string}`;
export const isRecipient=(x:unknown):x is MessageRecipient=>x==='owner'||x==='diary'||recipientOf(x)!==null;
export type ThreadDone={taskId:string;rootId:string;at:number;author:'local'};
export type MessageEditDraft = { messageId: string; expectedRevision: string; expectedText: string; text: string;expectedAmendmentHead?:string|null };
export type MessageDraft = Routing & { id: string; taskId: string; text: string; images?: MessageImage[]; replyTo: string | null; to?: 'diary' };
export type TaskOperation={id:string;taskId:string;at:number;author:'local';model:null;kind:'complete'|'reopen'|'abandon';scope:'task'|'subtree';changes:{taskId:string;title:string;before:Task['state'];after:'open'|'done'|'dropped'}[]};
export type ArchiveOperation={id:string;taskId:string;at:number;author:'local';model:null;kind:'archive'|'restore';before:number|null;after:number|null};
export type Workspace = {
  format: 'taskandeye-web-validation'; version: 1|2; requiredFeatures?:WorkspaceFeature[]; id: string; name: string; priorityPolicy?:'native-numeric-v1'|'decimal-v1';
  assistanceAcceptances?:AssistanceAcceptance[]; dependencyPolicy?:'native-events-v1'; linkEdits?:WebLinkLedger; nativeLinks?:NativeLinkSnapshot; tasks: Task[]; entries: Entry[];nativeHistoricalTime?:NativeHistoricalTime[]; timer: { taskId: string; startedAt: number;source?:TimeLogSource;run?:TimerRun } | null;timerTerminals?:TimerTerminal[];timerHandoffs?:TimerHandoff[];timerCorrections?:TimerCorrection[];
  parentReviews?:{taskId:string;fingerprint:string;at:number;author:'local';model:null}[]; parentReviewQueue?:string[]; nativeImport?:NativeImport; nativeLive?:NativeLive; nativeTaskDrafts?:NativeTaskDraft[];nativeDraftDecisions?:NativeDraftDecision[];nativeCaptureDraft?:NativeCaptureDraft;nativeCaptureDecisions?:NativeCaptureDecision[];nativeMessageDrafts?:NativeMessageRecovery[];nativeMessageDraftDecisions?:NativeMessageDraftDecision[];nativeMessageAmendments?:NativeMessageAmendment[];nativeAmendmentDrafts?:NativeAmendmentRecovery[];nativeAmendmentDraftDecisions?:NativeAmendmentDraftDecision[];nativeOrphanDrafts?:NativeOrphanDraft[];nativeOrphanDecisions?:NativeOrphanDecision[];nativeRawTaskDrafts?:NativeRawTaskDraft[];nativeRawTaskDecisions?:NativeRawTaskDecision[]; archiveOperations?:ArchiveOperation[]; taskOperations?: TaskOperation[]; personal?:PersonalConfig; personalAcks?:PersonalAck[];
  nativeBatchRecoveries?:NativeBatchRecoveryDecision[]; batchExecution?:BatchExecution; batchReply?:BatchReply; nativeCapacity?:NativeCapacity; nativeConversationVisibility?:NativeConversationVisibility; messages?: Message[]; drafts?: MessageDraft[]; editDrafts?: MessageEditDraft[]; threadsDone?: ThreadDone[]; agentAuthority?: AgentAuthority; participants?: Participant[]; readMarks?: ReadMark[]; deviceNames?: DeviceName[]; unlinkedDevices?: UnlinkedDevice[]; deviceKinds?: DeviceKind[]; places?: Place[]; folds?: Fold[]; energy?: Energy; energyLog?: EnergyLog[]; focus?: Focus; messageChecks?: MessageCheck[]; denyChecks?: DenyCheck[]; denySchedule?: DenySchedule; noReplyReceipts?: NoReply[]; statusAsks?: StatusAsk[]; answeredElsewhere?: AnsweredElsewhere[]; awaitingDismissals?: Dismissal[]; briefs?: Brief[]; strategyShared?: SharedStrategy; commandPrefs?: CommandPref[]; timeDevices?: TimeDevice[]; looks?: Look[]; diary?: DiaryChoice;
};
export const WORKSPACE_FEATURES = ['agent-authority-v1','agent-authority-v2','agent-brief-v1','agent-connect-v1','agent-exchange-v1','agent-posts-v1','agent-project-v1','agent-reviewer-v1','agent-status-v1','assistance-acceptance-v1','awaiting-dismissals-v1','basic-date-continuity-v1','batch-reply-composer-v1','batch-reply-execution-v1','command-prefs-v1','decimal-priority-v1','deny-checks-v1','deny-schedule-v1','device-list-v1','device-names-v1','diary-v1','email-task-v1','energy-v1','estimate-duration-v1','folds-v1','focus-many-v1','focus-time-v1','focus-v1','looks-v1','manual-planning-context-v1','message-checks-v1','message-images-v1','message-live-v1','message-moves-v1','message-recipient-agent-v1','message-recipient-v1','native-activity-capacity-v1','native-batch-recovery-v1','native-capacity-lifecycle-v1','native-capacity-transitions-v1','native-continuity-v1','native-conversation-visibility-v1','native-dependencies-v1','native-historical-time-v1','native-links-v1','native-live-continuity-v1','native-occurrence-context-v1','native-owner-commands-v1','native-pending-work-v1','native-planning-history-v1','native-priority-v1','node-capabilities-v1','participants-v1','participants-v2','personal-routing-v1','places-v1','read-marks-v1','reply-lifecycle-v1','retained-task-metadata-v1','strategy-shared-v1','thread-done-v1','time-and-i-v1','time-log-source-v1','time-off-v1','time-once-v1','timer-ownership-v1','typed-link-edits-v1','web-repeats-from-completion-v1','web-repeats-v1'] as const;
type WorkspaceFeature = typeof WORKSPACE_FEATURES[number];
export function workspaceFeatures(w:Workspace):WorkspaceFeature[]{
  const required:WorkspaceFeature[]=[];
  if(w.requiredFeatures?.includes('native-owner-commands-v1'))required.push('native-owner-commands-v1');
  if(w.nativeLive!==undefined)required.push('native-live-continuity-v1');
  if(w.nativeBatchRecoveries!==undefined)required.push('native-batch-recovery-v1');
  if(w.batchReply!==undefined)required.push('batch-reply-composer-v1');
  if(w.batchExecution!==undefined)required.push('batch-reply-execution-v1');
  if(nativePendingRequired(w.nativeImport,w.dependencyPolicy))required.push('native-pending-work-v1');
  if(originalHistoryRequired(w.nativeImport,w.dependencyPolicy))required.push('native-planning-history-v1');
  if(w.tasks.some(t=>t?.scheduledStart!==undefined||t?.dayAllocation!==undefined))required.push('manual-planning-context-v1');
  if(w.tasks.some(t=>t?.nativeOccurrence!==undefined))required.push('native-occurrence-context-v1');
  if(w.tasks.some(t=>t?.estimateDuration!==undefined))required.push('estimate-duration-v1');
  if(w.tasks.some(t=>t?.hardDeadline!==undefined||t?.softTarget!==undefined||t?.nextReviewAt!==undefined))required.push('basic-date-continuity-v1');
  if(w.tasks.some(t=>t?.agentProject!==undefined))required.push('agent-project-v1');
  if(w.assistanceAcceptances!==undefined)required.push('assistance-acceptance-v1');
  if(w.nativeCapacity!==undefined)required.push('native-activity-capacity-v1');
  if(w.nativeCapacity?.version===3)required.push('native-capacity-lifecycle-v1');
  if((w.nativeCapacity?.version??0)>=2)required.push('native-capacity-transitions-v1');
  if(w.nativeImport!==undefined)required.push('native-continuity-v1');
  if(w.nativeConversationVisibility!==undefined)required.push('native-conversation-visibility-v1');
  if(w.dependencyPolicy!==undefined||w.tasks.some(t=>t?.completedAt!==undefined))required.push('native-dependencies-v1');
  if(w.nativeHistoricalTime?.length)required.push('native-historical-time-v1');
  if(w.nativeLinks!==undefined)required.push('native-links-v1');
  if(w.priorityPolicy==='native-numeric-v1')required.push('native-priority-v1');
  if(w.priorityPolicy==='decimal-v1')required.push('decimal-priority-v1');
  if(w.tasks.some(t=>t?.completable!==undefined||t?.countsInRollups!==undefined))required.push('node-capabilities-v1');
  if(w.personal!==undefined)required.push('personal-routing-v1');
  if(w.timer?.run!==undefined||w.entries.some(e=>e?.timerRun!==undefined)||w.timerTerminals?.length||w.timerHandoffs?.length||w.timerCorrections?.length)required.push('timer-ownership-v1');
  if(w.tasks.some(t=>t?.tags!==undefined||t?.promisedTo!==undefined||t?.originSource!==undefined))required.push('retained-task-metadata-v1');
  if(w.timer?.source!==undefined||w.entries.some(e=>e?.source!==undefined))required.push('time-log-source-v1');
  if(w.entries.some(e=>e?.source==='focus'))required.push('focus-time-v1');
  if(w.entries.some(e=>e?.source==='time&i'))required.push('time-and-i-v1');
  if(w.tasks.some(t=>t?.trackTime!==undefined))required.push('time-off-v1');
  if(needsTimeOnce(w))required.push('time-once-v1');
  if(w.linkEdits!==undefined)required.push('typed-link-edits-v1');
  if(w.tasks.some(t=>t?.agentAsk!==undefined||t?.allowance!==undefined)||w.entries.some(e=>e?.actor!==undefined))required.push('agent-exchange-v1');
  if(w.tasks.some(t=>t?.repeat!==undefined))required.push('web-repeats-v1');
  if(w.tasks.some(t=>t?.repeat?.rule?.from!==undefined))required.push('web-repeats-from-completion-v1');
  if(w.messages?.some(m=>m?.images!==undefined)||w.drafts?.some(d=>d?.images!==undefined))required.push('message-images-v1');
  if(w.messages?.some(m=>m?.to!==undefined))required.push('message-recipient-v1');
  if(w.messages?.some(m=>recipientOf(m?.to)?.gid!==undefined))required.push('message-recipient-agent-v1');
  if(w.messages?.some(m=>m?.live!==undefined))required.push('message-live-v1');
  if(w.messages?.some(m=>m?.movedFrom!==undefined))required.push('message-moves-v1');
  if(w.threadsDone!==undefined)required.push('thread-done-v1');
  if(w.messages?.some(m=>agentOf(m?.author)!==null))required.push('agent-posts-v1');
  if(w.agentAuthority!==undefined)required.push('agent-authority-v1');
  if(Array.isArray(w.agentAuthority?.grants)&&w.agentAuthority.grants.some(g=>Array.isArray(g?.kinds)&&g.kinds.some(destructive)))required.push('agent-authority-v2');
  if(w.agentAuthority?.reviewers!==undefined)required.push('agent-reviewer-v1');
  if(Array.isArray(w.agentAuthority?.grants)&&w.agentAuthority.grants.some(g=>Array.isArray(g?.kinds)&&g.kinds.includes('connect')))required.push('agent-connect-v1');
  if(w.participants!==undefined)required.push('participants-v1');
  if(needsV2(w))required.push('participants-v2');
  if(w.readMarks!==undefined)required.push('read-marks-v1');
  if(w.deviceNames!==undefined)required.push('device-names-v1');
  if(w.unlinkedDevices!==undefined||w.deviceKinds!==undefined)required.push('device-list-v1');
  if(w.places!==undefined)required.push('places-v1');
  if(w.folds!==undefined)required.push('folds-v1');
  if(w.energy!==undefined||w.energyLog!==undefined||w.tasks.some(t=>t?.bodyEnergy!==undefined||t?.mindEnergy!==undefined))required.push('energy-v1');
  if(w.tasks.some(t=>t?.email!==undefined))required.push('email-task-v1');
  if(w.focus!==undefined)required.push('focus-v1');
  if(w.focus?.also!==undefined)required.push('focus-many-v1');
  if(w.messageChecks!==undefined)required.push('message-checks-v1');
  if(w.denyChecks!==undefined)required.push('deny-checks-v1');
  if(w.denySchedule!==undefined)required.push('deny-schedule-v1');
  if(w.noReplyReceipts!==undefined||w.messages?.some(m=>m?.needsReply!==undefined||m?.answers!==undefined))required.push('reply-lifecycle-v1');
  if(w.awaitingDismissals!==undefined)required.push('awaiting-dismissals-v1');
  if(w.statusAsks!==undefined||w.answeredElsewhere!==undefined)required.push('agent-status-v1');
  if(w.briefs!==undefined)required.push('agent-brief-v1');
  if(w.strategyShared!==undefined)required.push('strategy-shared-v1');
  if(w.commandPrefs!==undefined)required.push('command-prefs-v1');
  if(w.looks!==undefined)required.push('looks-v1');
  if(needsDiary(w))required.push('diary-v1');
  return required;
}
function validateWorkspaceFeatures(w:Workspace):void{
  const requirements=w.requiredFeatures;
  if(w.version===1){if(w.nativeLive!==undefined)throw Error('Native live continuity requires workspace schema version 2.');if(w.nativeBatchRecoveries!==undefined)throw Error('Native batch recovery requires workspace schema version 2.');if(nativePendingRequired(w.nativeImport,w.dependencyPolicy))throw Error('Pending native work requires workspace schema version 2.');if(w.batchExecution!==undefined)throw Error('Batch execution requires workspace schema version 2.');if(w.batchReply!==undefined)throw Error('Batch replies require workspace schema version 2.');if(originalHistoryRequired(w.nativeImport,w.dependencyPolicy))throw new Error('Original repeat configuration requires workspace schema version 2.');if(w.tasks.some(t=>t.scheduledStart!==undefined||t.dayAllocation!==undefined))throw new Error('Manual planning requires workspace schema version 2.');if(w.tasks.some(t=>t.nativeOccurrence!==undefined))throw new Error('Native occurrence context requires workspace schema version 2.');if(w.tasks.some(t=>t.estimateDuration!==undefined))throw new Error('Estimate duration requires workspace schema version 2.');if(w.tasks.some(t=>t.hardDeadline!==undefined||t.softTarget!==undefined||t.nextReviewAt!==undefined))throw new Error('Basic dates require workspace schema version 2.');if(w.tasks.some(t=>t.agentProject!==undefined))throw new Error('Agent projects require workspace schema version 2.');if(w.assistanceAcceptances!==undefined)throw new Error('Assistance acceptance requires workspace schema version 2.');if(w.tasks.some(t=>t.tags!==undefined||t.promisedTo!==undefined||t.originSource!==undefined))throw new Error('Task metadata requires workspace schema version 2.');if(w.linkEdits!==undefined)throw new Error('Link edits require workspace schema version 2.');if(w.dependencyPolicy!==undefined||w.tasks.some(t=>t.completedAt!==undefined))throw new Error('Typed dependency state requires workspace schema version 2.');if(w.nativeLinks!==undefined)throw new Error('Native links require workspace schema version 2. Existing data is unchanged.');if(w.nativeCapacity!==undefined)throw new Error('Native capacity requires workspace schema version 2.');if(w.nativeConversationVisibility!==undefined)throw new Error('Native archive preferences require workspace schema version 2.');if(w.timer?.source!==undefined||w.entries.some(e=>e?.source!==undefined))throw new Error('Logged time sources require workspace schema version 2.');if(w.tasks.some(t=>t.agentAsk!==undefined||t.allowance!==undefined)||w.entries.some(e=>e?.actor!==undefined))throw new Error('Agent exchange fields require workspace schema version 2.');if(w.tasks.some(t=>t.repeat!==undefined))throw new Error('Repeating tasks require workspace schema version 2.');if(w.priorityPolicy==='decimal-v1')throw new Error('Decimal importances require workspace schema version 2.');if(w.messages?.some(m=>m.to!==undefined))throw new Error('Message recipients require workspace schema version 2.');if(w.messages?.some(m=>m.live!==undefined))throw new Error('Live messages require workspace schema version 2.');if(w.messages?.some(m=>m.movedFrom!==undefined))throw new Error('Moved messages require workspace schema version 2.');if(w.threadsDone!==undefined)throw new Error('Done conversations require workspace schema version 2.');if(w.agentAuthority!==undefined)throw new Error('Agent permissions require workspace schema version 2.');if(w.participants!==undefined)throw new Error('Participant colours require workspace schema version 2.');if(w.readMarks!==undefined)throw new Error('Read marks require workspace schema version 2.');if(w.deviceNames!==undefined)throw new Error('Device names require workspace schema version 2.');if(w.messageChecks!==undefined)throw new Error('Message ticks require workspace schema version 2.');if(w.unlinkedDevices!==undefined||w.deviceKinds!==undefined)throw new Error('Device lists require workspace schema version 2.');if(w.messages?.some(m=>agentOf(m?.author)!==null))throw new Error('Agent posts require workspace schema version 2.');if(requirements!==undefined)throw new Error('Workspace feature declarations require schema version 2. Existing data is unchanged.');return;}
  if(!Array.isArray(requirements)||!requirements.length||requirements.some((f,i)=>!WORKSPACE_FEATURES.includes(f)||(i>0&&requirements[i-1]>=f)))throw new Error('Unsupported workspace requirements. Open this copy in a compatible newer build; existing data is unchanged.');
  if(workspaceFeatures(w).some(f=>!requirements.includes(f)))throw new Error('Workspace feature declaration is missing. Existing data is unchanged.');
}
export function upgradeWorkspace(input:Workspace):Workspace{
  const w=betaPriorities(validate(input)),features=workspaceFeatures(w);
  if(w.version===2||features.length){w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...features])].sort();}
  return w;
}
// Only an edit of an already validated active workspace may add a requirement.
// Imported/stored/remote v2 envelopes must pass strict validation first.
// A restore the user confirmed replaces the workspace outright, so its own
// older backup is accepted, except that same-identity live continuity cannot rewind.
// `checked`: `before` is the workspace as this page last stored or read it, which checked it then, and `input` is the caller's own, given
// back as it is, once checked, where nothing needs upgrading.
export function upgradeWorkspaceEdit(before:Workspace,input:Workspace,restoring=false,checked=false):Workspace{
  if(!checked)validate(before);
  if(before.nativeLive&&before.id===input.id)assertNativeLiveUpgrade(before,input);
  if(restoring&&before.id===input.id)input=keepPrivate(before,input);
  if(restoring||before.id!==input.id||before.version!==2)return upgradeWorkspace(input);
  assertWorkspaceUpgrade(before,input);
  if(JSON.stringify(before.requiredFeatures)!==JSON.stringify(input.requiredFeatures))return upgradeWorkspace(input);
  if(checked&&(input.priorityPolicy==='decimal-v1')&&JSON.stringify([...new Set([...input.requiredFeatures!,...workspaceFeatures(input)])].sort())===JSON.stringify(input.requiredFeatures))return check(input);
  const w=betaPriorities(copyRecord(input));
  w.requiredFeatures=[...new Set([...w.requiredFeatures!,...workspaceFeatures(w)])].sort();
  return validate(w);
}
export function keepDeclaredFeatures(before:Workspace,adopted:Workspace):Workspace{
  if(before.id!==adopted.id||before.version!==2||!before.requiredFeatures?.some(f=>!adopted.requiredFeatures?.includes(f)))return adopted;
  return {...adopted,version:2,requiredFeatures:[...new Set([...(adopted.requiredFeatures??[]),...before.requiredFeatures])].sort()} as Workspace;
}
// Apply after operation receipt lookup: an exact historical retry remains valid.
export function assertWorkspaceUpgrade(before:Workspace|null,after:Workspace):void{
  if(before?.id===after.id)assertNativeLiveUpgrade(before,after);
  if(before?.id===after.id&&before.version===2&&(after.version!==2||before.requiredFeatures!.some(f=>!after.requiredFeatures?.includes(f))))throw new Error('Workspace compatibility cannot be downgraded. Use the current build or restore a separate pre-upgrade backup. Existing data and pending operations are retained.');
}
export function decimalPriorities(w:Workspace):Workspace{
  if(w.priorityPolicy==='decimal-v1')return w;
  const native=w.priorityPolicy==='native-numeric-v1';
  if(w.tasks.some(t=>!natural(t.priority)||(native?t.priority>1000000:t.priority<1||t.priority>3)))throw new Error('Invalid or duplicate task data. Nothing has been replaced.');
  for(const t of w.tasks)t.priority=legacyPriority(t.priority as number,native);
  w.priorityPolicy='decimal-v1';return w;
}
// The beta's active workspace converts on promotion or its first edit.
const betaPriorities=(w:Workspace):Workspace=>decimalPriorities(w);
// Given its workspace, a new task takes that workspace's default priority: 1 for decimal priorities, none for native numeric.
export function newTask(title: string, parent: string | null = null, w?: Workspace): Task {
  return { id: crypto.randomUUID(), parent, title, action: '', context: '', priority: w?.priorityPolicy==='decimal-v1'?DEFAULT_PRIORITY:w?.priorityPolicy==='native-numeric-v1'?1000000:2,
    estimate: 15, due: null, state: 'open', holdUntil: 0, dependencies: [] };
}
// A blank title is never saved: the title from before this edit stays until a non-blank one replaces it.
export function editTitle(t:Task,value:string,before:string):boolean{const kept=!value.trim();t.title=kept?before:value;return !kept;}
// What a new device opens on: tasks that teach Task&I by being done. Before changing any wording, give
// sample.ts the old wording too: it has to recognise the steps an earlier build left on a device.
export const FIRST_STEPS: { title: string; context: string; steps: [title: string, context: string][] } = {
  title: 'Learn to use Task&I',
  context: 'Eight short steps. Press › at the top to go to the next one.\n\nDelete this task whenever you like: the steps won’t come back.',
  steps: [
    ['Tick this off, then press ›', 'Press the circle: beside the title above or, on a phone, at the bottom left. That marks the task done.\n\nThen press ›, the purple button at the top. It opens the next thing to do.'],
    ['Add a task of your own', 'Press + at the top, type something you need to do, then press Return.\n\nCome back here from the list and tick this off. On a phone, the button at the top left shows the list.'],
    ['Break your task into steps', 'Open your task from the list. Press the + by Notes, type the first small step, then press Return.\n\nA small step is easier to start than a whole job, and › offers you steps, never the whole job.'],
    ['Give your task a deadline', 'Open your task and press the flag. Choose Deadline, then Tomorrow.\n\n› brings a task forward as its deadline gets closer.'],
    ['Download a backup', 'Without Plus, your tasks are only in this browser. Clearing its data deletes them.\n\nOpen Settings (the cog, or ⋯ at the top on a phone). Choose Backups, then Download, restore and import, then Download.'],
    ['See your tasks on another device', 'This needs Plus. Press the cloud icon (on a phone, ⋯ at the top) and create an account if you haven’t yet.\n\nThen open Task&I on the other device, press its cloud icon and choose Sign in.'],
    ['Find out what your own AI can do here', 'This needs Plus. Claude or Codex can add tasks, do work and ask you questions. You choose what it sees.\n\nhttps://task.andeye.com/docs/agents/what-it-means/'],
    ['Know where to find help, then delete these steps', 'The guide: https://task.andeye.com/docs/\n\nTo ask us something, open Settings, choose About, then Help & support.\n\nTo delete these steps, open “Learn to use Task&I”, press ⋯ beside its title, then Delete.'],
  ],
};
export function workspace(kind: 'empty' | 'template' | 'demo' | 'steps'): Workspace {
  const w: Workspace = { format: 'taskandeye-web-validation', version: 1, id: crypto.randomUUID(),
    name: kind === 'empty' || kind === 'steps' ? 'My workspace' : kind === 'demo' ? 'A little momentum' : 'My next project',
    tasks: [], entries: [], timer: null };
  if (kind === 'empty') return w;
  if (kind === 'steps') {
    const parent = { ...newTask(FIRST_STEPS.title), context: FIRST_STEPS.context };
    // Each needs a little energy: saying two of them are too much would hold back the rest if they said nothing of it (energy.ts `skipped`).
    w.tasks.push(parent, ...FIRST_STEPS.steps.map(([title, context]) => ({ ...newTask(title, parent.id), context, bodyEnergy: 1, mindEnergy: 1 })));
    w.tasks[1].priority = 1;
    return w;
  }
  const parent = newTask(kind === 'demo' ? 'Plan a weekend away' : 'Project');
  const first = newTask(kind === 'demo' ? 'Pick two possible dates' : 'Define a useful outcome', parent.id);
  first.priority = 1;
  first.action = kind === 'demo' ? 'Look at the calendar and write down two free weekends.' : 'Write one sentence describing the result you want.';
  first.context = 'A small, concrete step is enough. Keep the evidence and decisions here, beside the work.';
  const second = newTask(kind === 'demo' ? 'Book somewhere to stay' : 'Take the first step', parent.id);
  second.action = kind === 'demo' ? 'Compare two places and book the one that fits.' : 'Draft a short update with the outcome, evidence and one next action.';
  second.dependencies = [first.id];
  w.tasks.push(parent, first, second);
  return w;
}
const record = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown): x is string => typeof x === 'string';
const natural = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
export const timestamp = (x: unknown): x is number => natural(x) && x <= MAX_TIME;
const timeLogSource=(x:unknown):x is TimeLogSource|undefined=>x===undefined||x==='next'||x==='manual'||x==='focus'||x==='time&i';
export const validate=(input:unknown):Workspace=>copyRecord(check(input));
// The same checks, giving back what it was given, not a copy: for a caller whose own it is.
export function check(input: unknown): Workspace {
  if (!record(input) || input.format !== 'taskandeye-web-validation' || (input.version !== 1 && input.version !== 2) ||
    !text(input.id) || !input.id || !text(input.name) || !Array.isArray(input.tasks) || !Array.isArray(input.entries))
    throw new Error('This is not a supported Task&I workspace. Your current data has not changed.');
  if(input.priorityPolicy!==undefined&&input.priorityPolicy!=='native-numeric-v1'&&input.priorityPolicy!=='decimal-v1')throw new Error('Unsupported importance policy.');
  if(input.dependencyPolicy!==undefined&&input.dependencyPolicy!=='native-events-v1')throw new Error('Unsupported dependency policy.');
  if(input.tasks.some(t=>record(t)&&t.completedAt!==undefined)&&input.dependencyPolicy!=='native-events-v1')throw new Error('Completion evidence requires the typed dependency policy.');
  if(input.dependencyPolicy!==undefined&&(input.tasks.length>10000||Object.keys((input.nativeLinks as NativeLinkSnapshot|undefined)?.links??{}).length>20000))throw new Error('Typed dependency graph exceeds supported bounds; preserve this copy for a larger adapter.');
  const ids = new Set<string>();
  for (const t of input.tasks) {
    if(record(t)){validateBasicDates(basicDates(t));validateManualPlanning(manualPlanning(t));}
    if (!record(t) || !text(t.id) || !t.id || ids.has(t.id) || !(t.parent === null || text(t.parent)) ||
      !text(t.title) || !t.title.trim() || !text(t.action) || !text(t.context) || (input.priorityPolicy==='decimal-v1'?!isDecimalPriority(t.priority):!natural(t.priority)||(input.priorityPolicy==='native-numeric-v1'?t.priority>1000000:t.priority<1||t.priority>3)) ||
      !natural(t.estimate) || t.estimate < 1 || t.estimate > 0xffffffff || !(t.due === null || timestamp(t.due)) || !timestamp(t.holdUntil) ||
      !text(t.state) || !['open','done','blocked','dropped'].includes(t.state) || !Array.isArray(t.dependencies) || !t.dependencies.every(text))
      throw new Error('Invalid or duplicate task data. Nothing has been replaced.');
    if(t.kind!==undefined&&(typeof t.kind!=='string'||t.kind.length>64||!/^[A-Za-z][A-Za-z0-9_.:/-]*$/.test(t.kind)||['true','false','yes','no','on','off','null','none','y','n','nan','inf'].includes(t.kind.toLowerCase()))||t.completable!==undefined&&typeof t.completable!=='boolean'||t.countsInRollups!==undefined&&typeof t.countsInRollups!=='boolean')throw new Error('Invalid node label or capability.');
    if(input.dependencyPolicy!==undefined&&(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(t.id)||t.completedAt!==undefined&&(typeof t.completedAt!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(t.completedAt)||t.completedAt.startsWith('0000-')||!Number.isSafeInteger(Date.parse(t.completedAt))||new Date(t.completedAt).toISOString()!==t.completedAt)))throw new Error('Invalid typed dependency identity or completion instant.');
    if(t.archivedAt!==undefined&&!timestamp(t.archivedAt))throw new Error('Invalid task archive timestamp.');
    if(t.trackTime!==undefined&&(!record(t.trackTime)||Object.keys(t.trackTime).length!==2||typeof t.trackTime.on!=='boolean'||!timestamp(t.trackTime.at)))throw new Error('Invalid time tracking choice.');
    if(t.edited!==undefined&&(!record(t.edited)||!Object.values(t.edited).every(timestamp)))throw new Error('Invalid edit times. Nothing has been replaced.');
    if(t.handed!==undefined&&(!record(t.handed)||typeof t.handed.to!=='string'||!timestamp(t.handed.at)))throw new Error('Invalid handover. Nothing has been replaced.');
    if(t.joinedThreads!==undefined&&!validJoins(t.joinedThreads))throw new Error('Invalid joined conversations. Nothing has been replaced.');
    validateMetadata(metadata(t));validateAgentProject(agentProject(t));
    validateDurationPair(t as Task);validateAgentTask(t);validateTaskRepeat(t.repeat);validateTaskEmail(t.email);validateMerged(t.mergedFrom);
    ids.add(t.id);
  }
  const w = input as unknown as Workspace;
  validateWorkspaceFeatures(w);
  validateNativeLive(w);
  validateNativeVisibility(w);
  validateAssistance(w);
  validateRepeatSeries(w.tasks);
  const byId = new Map(w.tasks.map(t => [t.id, t]));
  const checked = new Set<string>();
  for (const t of w.tasks) {
    if ((t.parent !== null && !ids.has(t.parent)) || t.dependencies.some(id => !ids.has(id) || id === t.id))
      throw new Error('A task refers to missing or invalid context.');
    const path = new Set<string>(); let cursor: Task | undefined = t;
    while (cursor && !checked.has(cursor.id)) {
      if (path.has(cursor.id)) throw new Error('The task outline contains a cycle.');
      path.add(cursor.id); cursor = cursor.parent ? byId.get(cursor.parent) : undefined;
    }
    for (const id of path) checked.add(id);
  }
  if(w.parentReviewQueue!==undefined&&(!Array.isArray(w.parentReviewQueue)||w.parentReviewQueue.some(id=>!ids.has(id))||new Set(w.parentReviewQueue).size!==w.parentReviewQueue.length))throw new Error('Invalid parent review queue.');
  if(w.parentReviews!==undefined&&!Array.isArray(w.parentReviews))throw new Error('Invalid parent reviews.');
  const reviewed=new Set<string>();for(const r of w.parentReviews??[]){if(!record(r)||!ids.has(r.taskId)||reviewed.has(r.taskId)||!text(r.fingerprint)||!/^[0-9a-f]{64}$/.test(r.fingerprint)||!timestamp(r.at)||r.author!=='local'||r.model!==null)throw new Error('Invalid parent review.');reviewed.add(r.taskId);}
  const entryIds = new Set<string>();
  for (const e of w.entries) {
    if (!record(e) || !text(e.id) || entryIds.has(e.id) || !ids.has(e.taskId) || !timestamp(e.start) || !timestamp(e.end) || e.end < e.start || !timeLogSource(e.source) || !agentEntryActor(e.actor) || (e.source==='time&i')!==(e.actor==='agent'&&e.source!==undefined))
      throw new Error('Invalid time entry. Nothing has been replaced.');
    entryIds.add(e.id);
  }
  if (w.timer !== null && (!record(w.timer) || !ids.has(w.timer.taskId) || !timestamp(w.timer.startedAt) || !timeLogSource(w.timer.source)))
    throw new Error('Invalid running timer.');
  if(w.taskOperations!==undefined && !Array.isArray(w.taskOperations))throw new Error('Invalid task history.');
  const operationIds=new Set<string>();
  for(const op of w.taskOperations??[]) {
    if(!record(op)||!text(op.id)||!op.id||operationIds.has(op.id)||!ids.has(op.taskId)||!timestamp(op.at)||op.author!=='local'||op.model!==null||!['complete','reopen','abandon'].includes(op.kind)||!['task','subtree'].includes(op.scope)||!Array.isArray(op.changes)||!op.changes.length||(op.kind!=='complete'&&op.scope!=='task'))throw new Error('Invalid task history.');
    operationIds.add(op.id);const affected=new Set<string>();
    for(const c of op.changes) {
      if(!record(c)||!ids.has(c.taskId)||affected.has(c.taskId)||!text(c.title)||!c.title.trim()||!['open','done','blocked','dropped'].includes(c.before)||c.after!==(op.kind==='reopen'?'open':op.kind==='abandon'?'dropped':'done')||c.before===c.after||(op.kind==='reopen'&&!['done','dropped'].includes(c.before))||(op.scope==='task'&&c.taskId!==op.taskId))throw new Error('Invalid task history change.');
      affected.add(c.taskId);
    }
  }
  if(w.archiveOperations!==undefined&&!Array.isArray(w.archiveOperations))throw new Error('Invalid archive history.');
  for(const op of w.archiveOperations??[]){
    if(!record(op)||!text(op.id)||!op.id||operationIds.has(op.id)||!ids.has(op.taskId)||!timestamp(op.at)||op.author!=='local'||op.model!==null||!['archive','restore'].includes(op.kind)||!(op.before===null||timestamp(op.before))||!(op.after===null||timestamp(op.after))||op.before===op.after||(op.kind==='archive'&&(op.before!==null||op.after!==op.at))||(op.kind==='restore'&&(op.before===null||op.after!==null)))throw new Error('Invalid archive history.');
    operationIds.add(op.id);
  }
  const messages = new Map<string,Message>();
  if (w.messages !== undefined && !Array.isArray(w.messages)) throw new Error('Invalid conversation data.');
  const messageIds = new Set((w.messages ?? []).map(m=>record(m)?m.id:undefined));
  const answers = (replyTo:unknown,taskId:string,moved:boolean) => { if(replyTo===null)return true; if(!text(replyTo))return false; const above=messages.get(replyTo); return above ? above.taskId===taskId||moved||above.movedFrom!==undefined : moved&&!messageIds.has(replyTo); };
  for (const m of w.messages ?? []) {
    if (!record(m) || !text(m.id) || !m.id || messages.has(m.id) || !ids.has(m.taskId) || !((m.author==='local'&&m.model===null)||(m.author==='fixture-agent'&&m.model===FIXTURE_MODEL)||(m.author==='imported'&&(m.model===null||text(m.model)))||(agentOf(m.author)!==null&&text(m.model)&&!!m.model.trim()&&m.model.length<=128)) ||
      !timestamp(m.createdAt) || (m.withdrawnAt!==undefined && !timestamp(m.withdrawnAt)) || !text(m.text) || (!m.text.trim()&&m.images===undefined) || (m.movedFrom!==undefined&&!validMovedFrom(m.movedFrom,m.taskId)) || !answers(m.replyTo,m.taskId,m.movedFrom!==undefined) || (m.to!==undefined&&!isRecipient(m.to)) || (m.to==='diary'&&(m.author!=='local'||m.replyTo!==null)) || (m.wroteOn!==undefined&&(!text(m.wroteOn)||m.to!=='diary')) || (m.live!==undefined&&(m.live!==true||m.author!=='local')) || (m.needsReply!==undefined&&(m.needsReply!==false||m.author!=='local')) || (m.blocking!==undefined&&(typeof m.blocking!=='boolean'||m.author!=='local')) || (m.needsYou!==undefined&&typeof m.needsYou!=='boolean') || (m.assistant!==undefined&&(!record(m.assistant)||!text(m.assistant.model)||!Number.isSafeInteger(m.assistant.micros)||agentOf(m.author)===null)) || (m.checkAgain!==undefined&&(!validCheckAgain(m.checkAgain)||m.author!=='local')) || (m.rechecks!==undefined&&(!validRechecks(m.rechecks)||m.author!=='local')) || (m.answers!==undefined&&(!Array.isArray(m.answers)||m.answers.length>100||m.answers.some(a=>!text(a)||!a)||agentOf(m.author)===null)))
      throw new Error('Invalid message or reply context. Nothing has been replaced.');
    validateMessageImages(m.images);
    messages.set(m.id,m);
  }
  const contentIds = new Set(messages.keys());
  const revisionIds = new Map<string,Set<string>>();
  for (const m of w.messages ?? []) {
    if (m.revisions!==undefined && !Array.isArray(m.revisions)) throw new Error('Invalid message history.');
    const revisions = new Set([m.id]);
    for (const r of m.revisions ?? []) {
      if (!record(r) || !text(r.id) || !r.id || contentIds.has(r.id) || (!(m.author==='imported'&&m.sourceAttribution?.actor==='local'&&r.author==='local'&&r.model===null&&r.sourceAttribution===undefined)&&(r.author!==m.author || r.model!==m.model)) || !timestamp(r.createdAt) || !text(r.text) || !r.text.trim()) throw new Error('Invalid message revision. Nothing has been replaced.');
      contentIds.add(r.id); revisions.add(r.id);
    }
    if (m.archivedRevision!==undefined && !revisions.has(m.archivedRevision)) throw new Error('Invalid archived message revision.');
    revisionIds.set(m.id,revisions);
  }
  const doneRoots = new Set<string>();
  if (w.threadsDone!==undefined && !Array.isArray(w.threadsDone)) throw new Error('Invalid done conversations.');
  for (const d of w.threadsDone ?? []) {
    if (!record(d) || Object.keys(d).length!==4 || !text(d.rootId) || doneRoots.has(d.rootId) || messages.get(d.rootId)?.taskId!==d.taskId || messages.get(messages.get(d.rootId)!.replyTo??'')?.taskId===d.taskId || !timestamp(d.at) || d.author!=='local') throw new Error('Invalid done conversations.');
    doneRoots.add(d.rootId);
  }
  const edits = new Set<string>();
  if (w.editDrafts!==undefined && !Array.isArray(w.editDrafts)) throw new Error('Invalid message edit drafts.');
  for (const d of w.editDrafts ?? []) {
    if (!record(d) || !text(d.messageId) || edits.has(d.messageId) || !text(d.expectedRevision) || !revisionIds.get(d.messageId)?.has(d.expectedRevision) || !text(d.expectedText) || !text(d.text)) throw new Error('Invalid message edit draft. Nothing has been replaced.');
    edits.add(d.messageId);
  }
  const draftIds = new Set<string>(), draftTasks = new Set<string>();
  if (w.drafts !== undefined && !Array.isArray(w.drafts)) throw new Error('Invalid message drafts.');
  for (const d of w.drafts ?? []) {
    if (!record(d) || !text(d.id) || !d.id || contentIds.has(d.id) || draftIds.has(d.id) || !ids.has(d.taskId) || draftTasks.has(d.taskId) || !text(d.text) ||
      (d.to!==undefined&&d.to!=='diary') || !(d.replyTo===null || (text(d.replyTo) && messages.has(d.replyTo) && answers(d.replyTo,d.taskId,false)))) throw new Error('Invalid task-scoped message draft. Nothing has been replaced.');
    validateMessageImages(d.images);
    draftIds.add(d.id); draftTasks.add(d.taskId);
  }
  validateAgentAuthority(w);
  validateParticipants(w);
  validateReadMarks(w);
  validateDeviceNames(w);
  validateUnlinkedDevices(w);
  validateDeviceKinds(w);
  validatePlaces(w);
  validateFolds(w);
  validateEnergy(w);
  validateFocus(w);
  validateSharedStrategy(w);
  validateCommandPrefs(w);
  validateLooks(w);
  validateDiary(w);
  validateBriefs(w);
  validateMessageChecks(w);
  validateDenyChecks(w);validateDenySchedule(w);
  validateNoReplies(w);
  validateStatusAsks(w);validateAnsweredElsewhere(w);
  validateDismissals(w);
  validateTimerRuns(w);
  validateTimeOnce(w);
  validateNativeImport(w);
  validateWebLinks(w);
  validatePersonal(w);validateNativeCapacity(w);if(w.batchReply!==undefined)validateBatchReply(w.batchReply);validateBatchExecution(w);validateNativeBatchRecoveries(w);
  if(w.requiredFeatures?.includes('native-owner-commands-v1'))assertNativeProjection(w);
  return w;
}
export function stopTimer(w: Workspace, core: TimeCore, now = trueNow(), id: string = crypto.randomUUID()): void {
  if (!w.timer) return;
  const end=stopTime(core,w.timer.startedAt,now);
  const e=w.timer.run?terminalTimerEntry(w,w.timer.run,w.timer.taskId,w.timer.startedAt,end):w.entries[w.entries.push({ id, taskId: w.timer.taskId, start: w.timer.startedAt, end })-1];
  if(w.timer.source)e.source=w.timer.source;
  w.timer = null;
}
export {countedByTask,countedEntries,runningSpans} from './time-once';
export function elapsed(w: Workspace, taskId: string, core: TimeCore, now = trueNow()): number {
  const entries=countedEntries(w,taskId);
  if(w.timer?.taskId!==taskId)return elapsedTime(core,entries,null,now);
  const spans=runningSpans(w,now),live=spans.at(-1)?.[1]===now?spans.pop()![0]:null;
  return elapsedTime(core,spans.length?[...entries,...spans.map(([start,end])=>({id:'',taskId,start,end}))]:entries,live,now);
}

export function startTimer(w:Workspace,core:TimeCore,taskId:string,ownerDeviceId:string,now=trueNow(),carried=false):void{
 if(!w.tasks.some(t=>t.id===taskId)||!timestamp(now)||typeof ownerDeviceId!=='string'||!ownerDeviceId||ownerDeviceId.length>200)throw new Error('Invalid timer start identity.');
 stopTimer(w,core,now);w.timer={taskId,startedAt:now,run:{id:crypto.randomUUID(),ownerDeviceId,...(carried?{carried:true as const}:{})}};
}
// Applies the start or stop the person saw at click time, so a queued repeat
// click fails instead of reversing the first one.
export function toggleTimer(w:Workspace,core:TimeCore,taskId:string,ownerDeviceId:string,seen:Workspace['timer'],now=trueNow()):void{
 if(JSON.stringify(w.timer)!==JSON.stringify(seen))throw new Error('The timer changed. Review it before starting or stopping.');
 if(w.timer?.taskId===taskId)stopTimer(w,core,now);else startTimer(w,core,taskId,ownerDeviceId,now);
}
export function declareFeatures(w:Workspace):void{w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...workspaceFeatures(w)])].sort();}
export function deletableTimeEntry(e:Entry):boolean{return e.timerRun===undefined&&e.nativeSource===undefined&&e.actor===undefined;}
export function deleteTimeEntry(input:Workspace,entryId:string):Workspace{
 const w=validate(input),i=w.entries.findIndex(e=>e.id===entryId);
 if(i<0)throw new Error('This time entry is no longer here.');
 if(!deletableTimeEntry(w.entries[i]))throw new Error('Timer runs stay in the record. Only time recorded by hand can be deleted.');
 w.entries.splice(i,1);return validate(w);
}
