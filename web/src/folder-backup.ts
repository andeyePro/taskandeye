import {validate,timestamp,type Workspace} from './model';
import {backup,backupName,encodeBackup,MAX_BACKUP_BYTES} from './storage';
import {incrementalBackup,restoreBackupChain} from './incremental';
import {imageFile,referencedImages,verifyImageBytes,type ImageBytes} from './message-images';
import {readImage} from './image-store';

// A small portable adapter. No persisted handles, implicit permission requests,
// cleanup/deletion or writes after an uncertain failure.
export interface BackupDirectory {
  queryPermission(options:{mode:'readwrite'}):Promise<PermissionState>;
  getDirectoryHandle(name:string,options?:{create?:boolean}):Promise<BackupDirectory>;
  getFileHandle(name:string,options?:{create?:boolean}):Promise<{
    createWritable():Promise<{write(data:Blob):Promise<void>;close():Promise<void>;abort():Promise<void>}>;
  }>;
}
function day(now:number):string {
  if(!timestamp(now))throw new Error('Invalid backup time.');
  return new Date(now).toISOString().slice(0,10);
}
const missing=(e:unknown):boolean=>e instanceof Error && e.name==='NotFoundError';
async function permission(dir:BackupDirectory):Promise<void> {
  if(typeof dir.queryPermission!=='function' || await dir.queryPermission({mode:'readwrite'})!=='granted')throw new Error('Folder permission is unavailable. Reconnect the folder or download a backup.');
}
async function writeNew(dir:BackupDirectory,name:string,data:Blob):Promise<void> {
  try {await dir.getFileHandle(name);throw new Error('A backup file already exists. Nothing was overwritten.');}
  catch(e){if(!missing(e))throw e;}
  const file=await dir.getFileHandle(name,{create:true}),stream=await file.createWritable();
  try {await stream.write(data);await stream.close();}
  catch(e){try{await stream.abort();}catch{/* The original failure determines the outcome. */}throw e;}
}
export class FolderBackupSession {
  readonly workspaceId:string;
  active=true;
  busy=false;
  reason='';
  chainName='';
  files=0;
  lastWrittenAt:number|null=null;
  lastCheckedDay='';
  private directory:BackupDirectory|null=null;
  private chain:Blob[]=[];
  private images=new Set<string>();
  constructor(private root:BackupDirectory,workspaceId:string,private readImageBytes:(sha256:string)=>Promise<ImageBytes|null>=readImage){this.workspaceId=workspaceId;}
  // Each referenced image is written once per chain, before the workspace file that needs it; bytes this
  // device lacks are tried again at the next written file.
  private async writeImages(directory:BackupDirectory,workspace:Workspace):Promise<void> {
    for(const ref of referencedImages(workspace)){
      if(this.images.has(ref.sha256))continue;
      const bytes=await this.readImageBytes(ref.sha256);if(!bytes)continue;
      await verifyImageBytes(ref.sha256,bytes);
      const blob=await encodeBackup(imageFile(ref.sha256,bytes));
      await writeNew(directory,backupName(blob,`image-${ref.sha256}`),blob);
      this.images.add(ref.sha256);
    }
  }
  stop(reason='Folder backups stopped. Reconnect to start a new full chain.'):void {this.active=false;this.reason=reason;}
  private async full(workspace:Workspace,now:number):Promise<void> {
    const blob=await backup(workspace);await restoreBackupChain([blob]);
    const name=`taskandeye-${day(now)}-${crypto.randomUUID()}`;
    try {await this.root.getDirectoryHandle(name);throw new Error('A backup chain already exists. Nothing was overwritten.');}
    catch(e){if(!missing(e))throw e;}
    const directory=await this.root.getDirectoryHandle(name,{create:true});
    this.images=new Set();await this.writeImages(directory,workspace);
    await writeNew(directory,`base.${blob.type==='application/json'?'json':'json.gz'}`,blob);
    this.directory=directory;this.chain=[blob];this.chainName=name;this.files=1;
  }
  // The caller supplies a frozen snapshot after its persistence queue settles.
  // A failed/uncertain write ends this session; reconnect starts a NEW chain.
  async capture(input:Workspace,now=Date.now(),force=false):Promise<'written'|'unchanged'|'not-due'|'stopped'|'busy'> {
    if(!this.active)return 'stopped';
    if(this.busy)return 'busy';
    this.busy=true;
    try {
      const workspace=validate(input),today=day(now);
      if(workspace.id!==this.workspaceId)throw new Error('Workspace changed. Reconnect the backup folder for this workspace.');
      if(!force && this.lastCheckedDay && today<=this.lastCheckedDay)return 'not-due';
      await permission(this.root);
      let result:'written'|'unchanged'='written';
      if(!this.directory)await this.full(workspace,now);
      else {
        const blob=await incrementalBackup(this.chain,workspace,now);
        if(!blob)result='unchanged';
        else if(this.chain.length>=31 || this.chain.reduce((n,b)=>n+b.size,blob.size)>MAX_BACKUP_BYTES)await this.full(workspace,now);
        else {
          await this.writeImages(this.directory,workspace);
          await writeNew(this.directory,`increment-${String(this.chain.length).padStart(3,'0')}.${blob.type==='application/json'?'json':'json.gz'}`,blob);
          this.chain.push(blob);this.files=this.chain.length;
        }
      }
      this.lastCheckedDay=today>this.lastCheckedDay?today:this.lastCheckedDay;
      if(result==='written')this.lastWrittenAt=now;
      return result;
    }catch(e){this.stop(`${e instanceof Error?e.message:String(e)} Backups paused. A partial or unconfirmed file may remain. Reconnect to start a new full chain.`);throw e;}
    finally{this.busy=false;}
  }
}
