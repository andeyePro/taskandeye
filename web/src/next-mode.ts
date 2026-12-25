export type NextMode={kind:'all'}|{kind:'only'}|{kind:'before';device:string}|{kind:'unblock'};
const KEY='taskandeye-next-mode';
const ALL:NextMode={kind:'all'};
type StorageAccess=()=>Pick<Storage,'getItem'|'setItem'>;
export function loadNextMode(storage:StorageAccess=()=>localStorage):NextMode{
 try{
  const v:unknown=JSON.parse(storage().getItem(KEY)??'null');
  if(v&&typeof v==='object'&&'kind' in v){
   if(v.kind==='only')return{kind:'only'};
   if(v.kind==='unblock')return{kind:'unblock'};
   if(v.kind==='before'&&'device' in v&&typeof v.device==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v.device))return{kind:'before',device:v.device};
  }
 }catch{}
 return ALL;
}
let mode:NextMode|undefined;
export const nextMode=():NextMode=>mode??=loadNextMode();
export function setNextMode(next:NextMode,storage:StorageAccess=()=>localStorage):void{
 mode=next;
 try{storage().setItem(KEY,JSON.stringify(next));}catch{}
}
