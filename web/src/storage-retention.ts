// Origin-scoped browser policy, never a workspace write or backup guarantee.
interface RetentionManager { persisted?:()=>Promise<boolean>; persist?:()=>Promise<boolean> }
type RetentionState='unchecked'|'persistent'|'evictable'|'not-granted'|'unavailable'|'error';
export class StorageRetention {
  state:RetentionState='unchecked'; busy=false;
  constructor(private readonly manager:RetentionManager|undefined){}
  get canCheck():boolean{return typeof this.manager?.persisted==='function';}
  get canRequest():boolean{return typeof this.manager?.persist==='function';}
  // Starting either operation is synchronous so an explicit request retains the
  // click's user activation. One operation at a time prevents stale read results.
  async run(request=false):Promise<void>{
    if(this.busy)return;
    if(request?!this.canRequest:!this.canCheck){this.state='unavailable';return;}
    this.busy=true;
    try{
      const result=await (request?this.manager!.persist!():this.manager!.persisted!());
      if(typeof result!=='boolean')throw new Error('Invalid browser retention result');
      this.state=result?'persistent':request?'not-granted':'evictable';
    }catch{this.state='error';}finally{this.busy=false;}
  }
  get text():string{
    if(this.busy)return 'Checking browser storage policy…';
    switch(this.state){
      case 'unchecked':return 'Browser storage retention has not been checked.';
      case 'persistent':return 'The browser reports persistent storage for this site. This reduces automatic eviction; it is not a backup.';
      case 'evictable':return 'The browser reports best-effort storage for this site. It may remove data under storage pressure.';
      case 'not-granted':return 'The browser did not grant persistent storage. Keep portable backups and check again later if needed.';
      case 'unavailable':return 'Browser storage retention status is unavailable here. Keep portable backups.';
      case 'error':return 'The browser storage policy could not be confirmed. Keep portable backups.';
    }
  }
}
