import{declareFeatures,timestamp,type Workspace}from'./model';
export type Reader='owner'|`person:${string}`;
export type ReadMark={who:Reader;taskId:string;at:number};
export const READER=/^(owner|person:[A-Za-z0-9._-]{1,64})$/;
export function validateReadMarks(w:Pick<Workspace,'readMarks'|'tasks'>):void{
 const list:unknown=w.readMarks,tasks=new Set(w.tasks.map(t=>t.id)),seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid read marks. Nothing has been replaced.');
 for(const m of list){
  const key=JSON.stringify([m?.who,m?.taskId]);
  if(!m||typeof m!=='object'||Object.keys(m).length!==3||typeof m.who!=='string'||!READER.test(m.who)||!tasks.has(m.taskId)||!timestamp(m.at)||seen.has(key))throw new Error('Invalid read mark. Nothing has been replaced.');
  seen.add(key);
 }
}
export const readUpTo=(w:Pick<Workspace,'readMarks'>,who:Reader,taskId:string):number=>w.readMarks?.find(m=>m.who===who&&m.taskId===taskId)?.at??-Infinity;
// Moves a mark on to `at`, never back; true when it moved.
export function markRead(w:Workspace,who:Reader,taskId:string,at:number):boolean{
 if(!timestamp(at)||at<=readUpTo(w,who,taskId))return false;
 w.readMarks=[...(w.readMarks??[]).filter(m=>m.who!==who||m.taskId!==taskId),{who,taskId,at}];declareFeatures(w);return true;
}
// A message to a person other than its sender is read once that person's mark is at or past it (its last edit).
export const readBy=(w:Pick<Workspace,'readMarks'>,taskId:string,sender:Reader,recipient:Reader|undefined,at:number):boolean=>recipient!==undefined&&recipient!==sender&&readUpTo(w,recipient,taskId)>=at;
export class ReadQueue{
 private waiting=new Map<string,number>();private wrote=-Infinity;private timer?:ReturnType<typeof setTimeout>|undefined;
 constructor(private readonly write:(marks:ReadonlyMap<string,number>)=>Promise<unknown>,private readonly sending:()=>boolean){}
 add(task:string,at:number):void{this.waiting.set(task,Math.max(at,this.waiting.get(task)??-Infinity));this.due();}
 due(now=Date.now()):void{
  if(!this.waiting.size)return;
  const wait=nextReadWrite(this.wrote,now)-now;
  if(wait<=0||this.sending())void this.flush(now);else this.timer??=setTimeout(()=>void this.flush(),wait);
 }
 async flush(now=Date.now()):Promise<boolean>{
  clearTimeout(this.timer);this.timer=undefined;if(!this.waiting.size)return false;
  const marks=this.waiting;this.waiting=new Map();this.wrote=now;await this.write(marks);return true;
 }
 clear():void{clearTimeout(this.timer);this.timer=undefined;this.waiting.clear();}
}
// The marks on tasks a change removed go with them.
export function dropReadMarks(w:Workspace,gone:ReadonlySet<string>):void{if(w.readMarks?.some(m=>gone.has(m.taskId)))w.readMarks=w.readMarks.filter(m=>!gone.has(m.taskId));}
// A device writes marks at most once a minute: the next write is due a minute after the last.
export const READ_MARK_MS=60_000;
export const nextReadWrite=(last:number,now:number):number=>Math.max(now,last+READ_MARK_MS);
