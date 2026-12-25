import{declareFeatures,timestamp,type Task,type Workspace}from'./model';
import{nameKey,validDeviceName}from'./device-names';
export type Place={id:string;at:number;name:string;removed?:true};
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ID=new RegExp(`^${UUID}$`),TAG=new RegExp(`^at:place:(${UUID})$`);
// A task is tied to a place by at:place:<id>, never the name, so a rename keeps every tie; several mean any of them.
export const placeTag=(tag:string):string|null=>TAG.exec(tag.trim())?.[1]??null;
export function validatePlaces(w:Pick<Workspace,'places'>):void{
 const list:unknown=w.places,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid places. Nothing has been replaced.');
 for(const p of list){
  const keys=p&&typeof p==='object'?Object.keys(p).sort().join():'';
  if(keys!=='at,id,name'&&!(keys==='at,id,name,removed'&&p.removed===true)||typeof p.id!=='string'||!ID.test(p.id)||seen.has(p.id)||!timestamp(p.at)||!validDeviceName(p.name))throw new Error('Invalid place. Nothing has been replaced.');
  seen.add(p.id);
 }
}
export const livePlaces=(w:Pick<Workspace,'places'>):Place[]=>(w.places??[]).filter(p=>!p.removed).sort((a,b)=>a.name.localeCompare(b.name)||(a.id<b.id?-1:1));
export const placeName=(w:Pick<Workspace,'places'>,id:string):string|null=>livePlaces(w).find(p=>p.id===id)?.name??null;
// What Add and Rename say of a name they will not save; null for one they save. taken: the nameKeys of the other places.
export const placeProblem=(name:string,taken:ReadonlySet<string>):string|null=>!validDeviceName(name)?'Type a name':taken.has(nameKey(name))?'Another place has that name':null;
export const takenPlaces=(w:Pick<Workspace,'places'>,except?:string):Set<string>=>new Set(livePlaces(w).filter(p=>p.id!==except).map(p=>nameKey(p.name)));
function replace(w:Workspace,before:Place|undefined,next:Omit<Place,'at'>,now:number):void{
 w.places=[...(w.places??[]).filter(p=>p.id!==next.id),{...next,at:Math.max(now,(before?.at??-1)+1)}];declareFeatures(w);
}
export const addPlace=(w:Workspace,id:string,name:string,now:number):void=>replace(w,undefined,{id,name},now);
export function renamePlace(w:Workspace,id:string,name:string,now:number):boolean{
 const p=livePlaces(w).find(x=>x.id===id);if(!p||p.name===name)return false;replace(w,p,{id,name},now);return true;
}
export function removePlace(w:Workspace,id:string,now:number):boolean{
 const p=livePlaces(w).find(x=>x.id===id);if(!p)return false;replace(w,p,{id,name:p.name,removed:true},now);return true;
}
// What Remove asks of one.
export function removePlaceQuestion(w:Pick<Workspace,'tasks'|'places'>,id:string):string{
 const tied=w.tasks.filter(t=>t.tags?.some(tag=>placeTag(tag)===id)).length;
 return `Remove ${placeName(w,id)}? ${tied===0?'No task is tied to it.':tied===1?'1 task is tied to it and can then be done anywhere.':`${tied} tasks are tied to it and can then be done anywhere.`}`;
}

// The places a task is tied to that still exist; a tie to a removed place needs nothing.
export const ownPlaces=(t:Pick<Task,'tags'>,live:ReadonlySet<string>):string[]=>[...new Set((t.tags??[]).flatMap(tag=>{const id=placeTag(tag);return id&&live.has(id)?[id]:[];}))];
// A task with none of its own takes its nearest ancestor's, as a device need does.
export function placeNeeds(w:Pick<Workspace,'tasks'|'places'>):(t:Task)=>string[]{
 const byId=new Map(w.tasks.map(t=>[t.id,t])),live=new Set(livePlaces(w).map(p=>p.id));
 return t=>{for(let p:Task|undefined=t;p;p=p.parent===null?undefined:byId.get(p.parent)){const own=ownPlaces(p,live);if(own.length)return own;}return [];};
}
export function inheritedPlaces(w:Pick<Workspace,'tasks'|'places'>,t:Task):{places:string[];from:Task}|null{
 const byId=new Map(w.tasks.map(x=>[x.id,x])),live=new Set(livePlaces(w).map(p=>p.id));
 if(ownPlaces(t,live).length)return null;
 for(let p=t.parent===null?undefined:byId.get(t.parent);p;p=p.parent===null?undefined:byId.get(p.parent)){const own=ownPlaces(p,live);if(own.length)return{places:own,from:p};}
 return null;
}
export const doableAt=(needs:readonly string[],place:string|null):boolean=>!needs.length||place!==null&&needs.includes(place);
// "Needs Studio or Home", as the warning and the empty Next say it.
export const placeNeedText=(w:Pick<Workspace,'places'>,needs:readonly string[]):string=>needs.map(id=>placeName(w,id)??'another place').join(' or ');

// Where this device is: kept in this browser only, never in the workspace and never sent. A place that has since been
// removed counts as Elsewhere.
const HERE_KEY='taskandeye-place-v1',GEO_KEY='taskandeye-place-geo-v1';
type StorageAccess=()=>Pick<Storage,'getItem'|'setItem'|'removeItem'>;
let here:string|null|undefined;
export function currentPlace(storage:StorageAccess=()=>localStorage):string|null{
 if(here===undefined)try{const v=storage().getItem(HERE_KEY);here=v&&ID.test(v)?v:null;}catch{here=null;}
 return here;
}
export function setCurrentPlace(id:string|null,storage:StorageAccess=()=>localStorage):void{
 here=id;
 try{if(id)storage().setItem(HERE_KEY,id);else storage().removeItem(HERE_KEY);}catch{}
}
export const activePlace=(w:Pick<Workspace,'places'>,storage?:StorageAccess):string|null=>{const id=currentPlace(storage);return id&&placeName(w,id)!==null?id:null;};
// "#here=Studio": a place by name, ignoring case and how it is drawn, or by id.
export const findPlace=(w:Pick<Workspace,'places'>,text:string):Place|undefined=>livePlaces(w).find(p=>p.id===text)??livePlaces(w).find(p=>nameKey(p.name)===nameKey(text));
// The link a phone's "When I arrive" automation opens (app/places.ts reads it).
export const arrivalLink=(page:string,name:string):string=>`${page.split('#')[0]}#here=${encodeURIComponent(name)}`;
export const hereRequest=(hash:string):string|null=>{const m=/^#here=(.+)$/.exec(hash);if(!m)return null;try{return decodeURIComponent(m[1]).trim()||null;}catch{return null;}};

type Geo={lat:number;lon:number;r:number};
export const RADII:readonly number[]=[100,250,500,1000];
type Spots={auto:boolean;spots:Record<string,Geo>};
const geoOk=(g:unknown):g is Geo=>!!g&&typeof g==='object'&&Object.keys(g).sort().join()==='lat,lon,r'&&Object.values(g).every(Number.isFinite)&&Math.abs((g as Geo).lat)<=90&&Math.abs((g as Geo).lon)<=180&&(g as Geo).r>0;
export function loadGeo(storage:StorageAccess=()=>localStorage):Spots{
 try{
  const v:unknown=JSON.parse(storage().getItem(GEO_KEY)??'null');
  if(v&&typeof v==='object'&&'spots' in v&&v.spots&&typeof v.spots==='object')return{auto:'auto' in v&&v.auto===true,spots:Object.fromEntries(Object.entries(v.spots).filter(([id,g])=>ID.test(id)&&geoOk(g)))as Record<string,Geo>};
 }catch{}
 return{auto:false,spots:{}};
}
function saveGeo(next:Spots,storage:StorageAccess):void{try{storage().setItem(GEO_KEY,JSON.stringify(next));}catch{}}
export function setPlaceGeo(id:string,geo:Geo|null,storage:StorageAccess=()=>localStorage):void{
 const g=loadGeo(storage);if(geo)g.spots[id]=geo;else delete g.spots[id];saveGeo(g,storage);
}
export function setGeoAuto(auto:boolean,storage:StorageAccess=()=>localStorage):void{saveGeo({...loadGeo(storage),auto},storage);}
export function metres(a:{lat:number;lon:number},b:{lat:number;lon:number}):number{
 const rad=Math.PI/180,h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lon-a.lon)*rad/2)**2;
 return 2*6371000*Math.asin(Math.sqrt(h));
}
// The place whose circle holds the position, the nearest centre if several do; null outside every one.
export function placeAtPosition(w:Pick<Workspace,'places'>,spots:Record<string,Geo>,at:{lat:number;lon:number}):string|null{
 let best:string|null=null,near=Infinity;
 for(const p of livePlaces(w)){const g=spots[p.id];if(!g)continue;const d=metres(g,at);if(d<=g.r&&d<near){best=p.id;near=d;}}
 return best;
}
