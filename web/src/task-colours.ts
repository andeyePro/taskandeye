import type{Task,Workspace}from'./model';
import{agentOf,personaName,taskAssignee}from'./agent-exchange';
import{look,themeInUse}from'./looks';
import{isHex,type Hex}from'./participants';
import{placeName,placeNeeds}from'./places';
import{TASK_PALETTE}from'./themes';
export const KINDS={project:'Project',importance:'Importance',tag:'Tag',place:'Place',person:'Person or agent'} as const;
export type Kind=keyof typeof KINDS;
// is: a project's task id, the least importance, a tag, a place's id, or who has the task: 'me' or as taskAssignee gives it.
export type Rule={kind:Kind;is:string;colour:Hex};
type TaskColours={by:Kind|null;rules:Rule[]};
const MOST_RULES=50;
const isKind=(x:unknown):x is Kind=>typeof x==='string'&&Object.hasOwn(KINDS,x);
const isRule=(x:unknown):x is Rule=>{const r=x as Rule|null;return !!r&&typeof r==='object'&&isKind(r.kind)&&typeof r.is==='string'&&r.is.length<=200&&isHex(r.colour);};
// A rule a newer build made, of a kind this one does not know, is passed over.
function taskColours(w:Pick<Workspace,'looks'>):TaskColours{
 const v=look(w,'tasks') as Partial<TaskColours>|null|undefined;
 return v&&typeof v==='object'?{by:isKind(v.by)?v.by:null,rules:Array.isArray(v.rules)?v.rules.filter(isRule).slice(0,MOST_RULES):[]}:{by:null,rules:[]};
}
export const palette=(w:Pick<Workspace,'looks'>):readonly Hex[]=>themeInUse(w).theme.tasks??TASK_PALETTE;

// The tags a person typed: not those that say who has a task, where it is done or what it needs.
export const ownTags=(t:Pick<Task,'tags'>):string[]=>(t.tags??[]).filter(tag=>!/^(at|on|agent|project|meeting):/.test(tag.trim())&&agentOf(tag)===null);
const fold=(s:string):string=>s.trim().toLowerCase();
const assignee=(w:Workspace,t:Task):string=>{const who=taskAssignee(t);return who===null||who===w.personal?.humanId?'me':who;};
// Each of a set its own colour of the palette, from its id, the next free one where two would share; so one more seldom moves another.
export function spread(ids:Iterable<string>,colours:readonly Hex[]):Map<string,Hex>{
 const out=new Map<string,Hex>(),taken=new Set<number>();
 for(const id of [...new Set(ids)].sort()){
  let h=2166136261;for(let i=0;i<id.length;i++){h^=id.charCodeAt(i);h=Math.imul(h,16777619);}
  let at=(h>>>3)%colours.length;if(taken.size===colours.length)taken.clear();while(taken.has(at))at=(at+1)%colours.length;
  taken.add(at);out.set(id,colours[at]!);
 }
 return out;
}
type Colourer=(id:string)=>Hex|undefined;
let memo:{tasks:Task[];looks:Workspace['looks'];places:Workspace['places'];of:Colourer}|null=null;
// The colour of a task, by id; none where nothing chosen gives it one.
function colourOf(w:Workspace):Colourer{
 if(memo?.tasks===w.tasks&&memo.looks===w.looks&&memo.places===w.places)return memo.of;
 const of=colourer(w,taskColours(w),palette(w));memo={tasks:w.tasks,looks:w.looks,places:w.places,of};return of;
}
function colourer(w:Workspace,{by,rules}:TaskColours,colours:readonly Hex[]):Colourer{
 if(!by&&!rules.length)return()=>undefined;
 const byId=new Map(w.tasks.map(t=>[t.id,t])),needs=placeNeeds(w),done=new Map<string,Hex|undefined>();
 const line=(t:Task):string[]=>{const out=[t.id],seen=new Set(out);for(let p=t.parent;p!==null&&!seen.has(p)&&byId.has(p);p=byId.get(p)!.parent){seen.add(p);out.push(p);}return out;};
 const fits=(r:Rule,t:Task,above:readonly string[]):boolean=>{
  switch(r.kind){
   case 'project':return above.includes(r.is);
   case 'importance':{const least=parseFloat(r.is);return Number.isFinite(least)&&Number(t.priority)>=least;}
   case 'tag':return ownTags(t).some(tag=>fold(tag)===fold(r.is));
   case 'place':return needs(t).includes(r.is);
   case 'person':return assignee(w,t)===r.is;
  }
 };
 const shared=by==='project'?spread(w.tasks.filter(t=>t.parent===null).map(t=>t.id),colours):by==='tag'?spread(w.tasks.flatMap(t=>ownTags(t).slice(0,1).map(fold)),colours)
  :by==='place'?spread(w.tasks.flatMap(t=>needs(t).slice(0,1)),colours):by==='person'?spread(w.tasks.map(t=>assignee(w,t)),colours):null;
 const auto=(t:Task,above:readonly string[]):Hex|undefined=>{
  switch(by){
   case null:return undefined;
   case 'project':return shared!.get(above.at(-1)!);
   // The most important in the palette's fifth colour (red), then its fourth (orange); 1 is ordinary and has none; less is its last (grey).
   case 'importance':{const n=Number(t.priority);return n>=3?colours[4]:n>1?colours[3]:n<1?colours[7]:undefined;}
   case 'tag':{const tag=ownTags(t)[0];return tag===undefined?undefined:shared!.get(fold(tag));}
   case 'place':{const place=needs(t)[0];return place===undefined?undefined:shared!.get(place);}
   case 'person':return shared!.get(assignee(w,t));
  }
 };
 return id=>{
  if(done.has(id))return done.get(id);
  const t=byId.get(id),above=t?line(t):[],c=t&&(rules.find(r=>fits(r,t,above))?.colour??auto(t,above));
  done.set(id,c);return c;
 };
}
// Every colour a task may now have, for the style sheet's rules.
// The attribute that draws a task's colour before its name.
export const tint=(w:Workspace,id:string):string=>{const c=colourOf(w)(id);return c?` data-tint="${c}"`:'';};

// What a rule may name, each with its words.
export function choices(w:Workspace,kind:Kind):{value:string;name:string}[]{
 const name=(t:Task)=>t.title.trim().split('\n')[0]!||'Untitled task',sorted=(l:{value:string;name:string}[])=>l.sort((a,b)=>a.name.localeCompare(b.name));
 switch(kind){
  case 'project':{const parents=new Set(w.tasks.map(t=>t.parent));return sorted(w.tasks.filter(t=>t.parent===null||parents.has(t.id)&&t.state!=='done'&&t.state!=='dropped').map(t=>({value:t.id,name:name(t)})));}
  case 'importance':return ['5','4','3','2','1'].map(value=>({value,name:`${value} or more`}));
  case 'tag':return sorted([...new Map(w.tasks.flatMap(ownTags).map(tag=>[fold(tag),tag.trim()]))].map(([value,name])=>({value,name})));
  case 'place':return sorted([...new Set((w.places??[]).filter(p=>!p.removed).map(p=>p.id))].map(value=>({value,name:placeName(w,value)??''})));
  case 'person':return[{value:'me',name:'Myself'},...sorted([...new Set(w.tasks.map(t=>assignee(w,t)))].filter(v=>v!=='me').map(value=>{const agent=agentOf(value);return{value,name:agent?personaName(agent):'Someone else'};}))];
 }
}
