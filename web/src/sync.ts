import { copyRecord } from './copy-record';
import { validate, upgradeWorkspace, type Workspace } from './model';
import { copiesApart, validateLocal, equalRecord as same, type Local } from './storage';
import { timerNeedsReview } from './timer-recovery';
import { finishMerges } from './task-merge';
import { keepUndeleted } from './task-undelete';
export class Conflict extends Error {}
export type Restored = { id: string; version: number };
export type SyncResult = { version: number; workspace: Workspace | null; restores?: Restored[]; apart?: number | null };
export function apartFrom(local: Local, restores: Restored[] = []): number | null | undefined {
  if (!local.syncBound || !local.syncVersion) return undefined;
  const taken = restores.findIndex(r => r.id === local.restore);
  if (local.restore !== undefined && taken < 0) return null;
  const version = Math.min(...restores.slice(taken + 1).map(r => r.version));
  return version < local.syncVersion ? version || null : undefined;
}
export function begunAgain(local: Local, restores: Restored[] = []): boolean {
  const taken = restores.findIndex(r => r.id === local.restore);
  if (local.restore !== undefined && taken < 0) return false;
  return restores.slice(taken + 1).some(r => r.version === 0) || !local.syncVersion && restores[taken]?.version === 0;
}
export const neverAgreed = (local: Local): boolean => local.syncScope?.startsWith('["hosted",') === true && !local.syncVersion && !local.base && local.restore === undefined;
export const lastRestore = (result: SyncResult): string | undefined => result.restores?.at(-1)?.id;
export function restoreTaken(local: Local, result: SyncResult): Local {
  const { restore: _, ...rest } = local, restore = lastRestore(result);
  return restore === undefined ? rest : { ...rest, restore };
}
export class WrongWorkspace extends Error {
  constructor() { super('This token is scoped to a different workspace. The saved operation was refused before anything was stored, so it has been released and your edits stay local. Export a backup, then use the explicit load action.'); }
}
// A pull refused because an edit was saved while it ran; the edit stays and the next sync sends it.
export class EditsArrived extends Error {
  constructor() { super('Local edits arrived during sync. They are preserved; try again when ready.'); }
}
// A comparison read while this device saved again (typing, another tab, an agent round) compares a copy no longer shown.
// Pressed, it is said; the automatic hosted comparison tries again shortly instead (app/hosted.ts).
class ChangedDuringInspection extends Error {
  constructor() { super('Local edits changed during inspection. Inspect again when ready.'); }
}
export function unchangedSince(before: Local, now: Local): void {
  if (now.generation !== before.generation || JSON.stringify(now.workspace) !== JSON.stringify(before.workspace)) throw new ChangedDuringInspection();
}
export class TimerCollision extends Error {
  constructor(readonly result: SyncResult) { super('A running timer would change during this load. Compare both copies and choose explicitly; no timer was started or stopped here.'); }
}

export const answered = new Set<string>();
export const landed = new Set<string>();
export type Head = { version: number; synced: boolean };
export const caughtUp = (head: Head, syncVersion: number): boolean => head.synced && syncVersion >= head.version;
// The caller MUST durably save this frozen outbox before calling sync.
export function prepareSync(input: Local): Local {
  // Saved conflict copies are not checked or copied again at each sync, when they are kept apart (storage.ts copiesApart).
  // A workspace about to be sent is checked and copied just below (upgradeWorkspace), so not here too.
  const known = !input.outgoing && input.dirty === true && Array.isArray(input.workspace?.tasks) ? input.workspace : undefined;
  const local = copiesApart() && input.recoveries ? { ...validateLocal({ ...input, recoveries: undefined }, false, false, known), recoveries: input.recoveries } : validateLocal(input, false, false, known);
  if (local.outgoing || !local.dirty) return local;
  const workspace=upgradeWorkspace(local.workspace),operationId=crypto.randomUUID();
  answered.add(operationId);
  return { ...local, workspace, outgoing: { operationId, baseVersion: local.syncVersion, workspace: copyRecord(workspace) } };
}
// A device's new pending operation is noted by `note` (the hosted link's record of when it was made) before it is saved or sent.
export function noteCreated(before: Local, after: Local, note?: (operationId: string) => void): Local {
  if (note && after.outgoing && after.outgoing.operationId !== before.outgoing?.operationId) note(after.outgoing.operationId);
  return after;
}
export async function sync(sent: Local, token: string, request: typeof fetch = fetch): Promise<SyncResult> {
  if (sent.dirty && !sent.outgoing) throw new Error('Save the pending operation before sending it.');
  const response = await request('/api/workspace', { method: sent.outgoing ? 'PUT' : 'GET',
    headers: { ...(token?{Authorization: `Bearer ${token}`}:{ }), 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    signal: AbortSignal.timeout(15000),
    ...(sent.outgoing ? { body: JSON.stringify({ ...sent.outgoing, restore: sent.restore }) } : {}) }).catch(e => { if (sent.outgoing) answered.delete(sent.outgoing.operationId); throw e; });
  const code=async():Promise<string>=>{try{return (await response.json())?.error??'';}catch{return '';}};
  // Only a plain stale base proves the operation was not applied; any other refusal, or a receipt this page cannot use,
  // leaves its outcome unknown. `unapplied` is the hosted adapter's word that no earlier send of it landed either (it checks
  // the operation's receipt before the base), which settles a send that failed before, even across a reload.
  const unknown=():void=>{if(sent.outgoing)answered.delete(sent.outgoing.operationId);};
  if (response.status === 409) { const body=await response.json().catch(()=>null),error=body?.error??''; if (error==='different_workspace') throw new WrongWorkspace(); if (error!=='stale_version') unknown(); else if (body.unapplied===true&&sent.outgoing) answered.add(sent.outgoing.operationId); if (error==='operation_reused'&&sent.outgoing) landed.add(sent.outgoing.operationId); throw new Conflict('Another device changed this workspace, or this operation conflicts. Your local edits and pending operation are safe. Export them before resolving the conflict.'); }
  if(response.status===403){
    const error=await code();
    if(error==='workspace_scope')throw new WrongWorkspace();
    const personalErrors:Record<string,string>={
      workspace_compatibility_downgrade:'This upload would downgrade workspace compatibility. Use the current build and compare saved copies; your operation is retained.',
      timer_history_changed:'The service has an accepted timer resolution. Keep its recorded interval and inspect both saved copies before choosing another operation.',
      personal_identity_changed:'The service has different bound personal identities. Export local work, then inspect sync differences before choosing a saved version.',
      personal_history_changed:'This upload would replace recorded task, message or acknowledgment history. Export local work, then inspect sync differences to recover both copies.',
      personal_legacy_rewrite:'An existing local message was reassigned to a personal actor. Keep its original attribution and retry with a new operation after comparing copies.',
      personal_ack_stale:'The service already superseded that incoming revision. Export local work and inspect sync differences before adding a new acknowledgment.',
      personal_author_required:'This operation changes a message owned by another actor. Keep its author history and compare saved copies.',
      fixture_effect_disabled:'Fixture revisions or receipts require the explicit local fixture service. Your local data and pending operation are retained.',
      fixture_migration_required:'This upload contains fixture-authored messages. Keep a portable backup and use the labelled local fixture service; production actor migration remains required.',
      personal_authority_claim:'Portable actors cannot assert account ownership. Local work and the pending operation are retained.',
      client_authority_claim:'The request asserts unsupported account authority. Local work and the pending operation are retained.'
    };
    throw new Error(personalErrors[error]??'Workspace access was refused; your local data and pending operation are retained.');
  }
  if(response.status===401&&await code()==='workspace_access_revoked')throw new Error('Workspace access was revoked. Local work and the saved operation are retained. Select an available workspace or contact the service operator; signing in again does not restore access.');
  if(response.status===500&&await code()==='stored_workspace_incompatible')throw new Error('The service has a saved revision this build cannot read. Keep a portable local backup and ask the operator for a compatible build or an explicit migration. Local work and the saved operation are unchanged.');
  if(response.status===413)throw new Error('This workspace is too large for the service upload limit. Export a backup and ask the service operator to review that limit. Local work and the saved operation are unchanged.');
  if (!response.ok) throw new Error(response.status === 401 ? (token?'The sync access token was not accepted.':'Session expired or access revoked. Sign in again; your local work and saved operation are retained.') : 'Sync unavailable; your local workspace and pending operation are unchanged.');
  const result = await response.json().catch((e: unknown) => { unknown(); throw e; });
  if (!result || !Number.isSafeInteger(result.version) || result.version < 0) { unknown(); throw new Error('Invalid sync version.'); }
  if(sent.syncScope!==undefined && result.scope!==sent.syncScope){unknown();throw new Error('Sync account changed. The saved operation and local work are unchanged.');}
  let workspace: Workspace | null;
  try { workspace = result.workspace === null ? null : validate(result.workspace); } catch (e) { unknown(); throw e; }
  if (sent.outgoing && (result.version !== sent.outgoing.baseVersion + 1 || !same(workspace, sent.outgoing.workspace))) {
    unknown(); throw new Error('Sync receipt did not match the pending operation. It has been kept for retry.'); }
  if (!sent.outgoing && sent.syncBound && workspace && workspace.id !== sent.workspace.id && !neverAgreed(sent) && !begunAgain(sent, result.restores)) throw new Error('This token points to a different workspace. Use the explicit load action after exporting a backup.');
  const restores: Restored[] | undefined = result.restores, apart = sent.outgoing ? undefined : apartFrom(sent, restores);
  if (!sent.outgoing && result.version < sent.syncVersion && apart === undefined) throw new Error('The sync service has an older revision. Local data has been kept.');
  return { version: result.version, workspace, ...restores ? { restores } : {}, ...apart === undefined ? {} : { apart } };
}
// The frozen outbox never holds an edit the current workspace lacks, so releasing a refused operation loses nothing.
export function discardRejected(current: Local, sent: Local): Local {
  if (!sent.outgoing || !same(current.outgoing, sent.outgoing)) throw new Error('The pending operation changed during sync. Local data is unchanged.');
  return { ...current, outgoing: null, dirty: true };
}
export function settleSync(current: Local, sent: Local, result: SyncResult, timers = false): Local {
  if (sent.outgoing) {
    if (!same(current.outgoing, sent.outgoing)) throw new Error('The pending operation changed during sync. Local data is unchanged.');
    if (result.version !== sent.outgoing.baseVersion + 1 || !same(result.workspace, sent.outgoing.workspace)) throw new Error('Invalid operation receipt.');
    return keepUndeleted({ ...restoreTaken(current, result), syncVersion: result.version, syncBound: true, outgoing: null, dirty: !same(current.workspace, sent.outgoing.workspace), base: { version: result.version, workspace: structuredClone(sent.outgoing.workspace) } });
  }
  if (current.generation !== sent.generation) throw new EditsArrived();
  if (!result.workspace) return { ...restoreTaken(current, result), syncScope:sent.syncScope, syncBound: true, syncVersion: result.version, dirty: true };
  if (!timers && timerNeedsReview(current.workspace,result.workspace)) throw new TimerCollision(result);
  // A device on a build that knows no merges may have brought a merged task back to add to it: that follows, and is sent.
  const workspace = finishMerges(result.workspace, current.workspace.id === result.workspace.id ? current.workspace : undefined);
  return keepUndeleted({ ...restoreTaken(current, result), syncScope:sent.syncScope, workspace, syncVersion: result.version, dirty: workspace !== result.workspace, syncBound: true, outgoing: null, base: { version: result.version, workspace: structuredClone(result.workspace) } });
}
