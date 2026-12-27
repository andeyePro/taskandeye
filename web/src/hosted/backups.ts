import { type BackupKey, encryptBackup } from '../e2ee';
import { backupStamp } from '../storage';

export type BackupFolder = {
  name: string;
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> }>;
};
export type BackupPlan = { every: 'day' | 'week'; encrypt: BackupKey | null; folder: BackupFolder | null; last: number | null; account?: string | null };

const DAY = 86_400_000;
export const backupDue = (plan: BackupPlan, now: number): boolean => plan.last === null || now - plan.last >= (plan.every === 'week' ? 7 * DAY : DAY) - 3_600_000;

function backupFileName(now: number, encrypted: boolean, plain: Blob, tail = ''): string {
  return `taskandeye-backup-${backupStamp(now)}${tail}.${encrypted ? 'encrypted.json' : plain.type === 'application/json' ? 'json' : 'json.gz'}`;
}

export async function backupFile(plan: BackupPlan, archive: Blob, now: number, tail = ''): Promise<{ name: string; file: Blob }> {
  return { name: backupFileName(now, !!plan.encrypt, archive, tail), file: plan.encrypt ? await encryptBackup(archive, plan.encrypt) : archive };
}

export async function writeToFolder(folder: BackupFolder, name: string, file: Blob): Promise<'written' | 'permission'> {
  if (await folder.queryPermission({ mode: 'readwrite' }) !== 'granted') return 'permission';
  let exists = true;
  try { await folder.getFileHandle(name); } catch (e) { if ((e as Error)?.name !== 'NotFoundError') throw e; exists = false; }
  if (exists) throw new Error(`A file named ${name} is already in the backup folder. Nothing was overwritten.`);
  const stream = await (await folder.getFileHandle(name, { create: true })).createWritable();
  try { await stream.write(file); await stream.close(); } catch (e) { await stream.abort().catch(() => {}); throw e; }
  return 'written';
}
