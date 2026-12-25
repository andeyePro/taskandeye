import {type Condition,formatCondition,hasQuantity,parseCondition} from './template-conditions';

type InferenceTask={id:string;parent:string|null;title:string;state?:string;tags?:string[]};
export type Trip={task:string;title:string;date:number;days:number|null;answers:string[]};
type Suggestion={task:string;title:string;tags?:string[];newTitle?:string;evidence:string;score:number};
type SuggestedCluster={question:string;kind:'edit';items:{task:string;fields:{add_tags:string[]}|{title:string};reason:string}[]};
type Inference={template:string;trips:Trip[];suggestions:Suggestion[];clusters:SuggestedCluster[]};

// The words of a trip's title that name a purpose or activity, by the answer each gives. "bus" is business.
const PURPOSE_WORDS:Readonly<Record<string,string>>={bus:'business',business:'business',work:'business',meeting:'business',
 conference:'conference',conf:'conference',training:'conference',summit:'conference',
 hol:'holiday',hols:'holiday',holiday:'holiday',vacation:'holiday',
 camping:'camping',camp:'camping',carcamp:'camping',wedding:'wedding',astrophotography:'astrophotography'};
// The thresholds: an answer needs this many trips, an item this many sightings, and a rule must hold in at least IN of
// the trips it covers and at most OUT of the rest.
export const THRESHOLDS={trips:3,answerTrips:2,sightings:2,in:0.7,out:0.2,always:0.9,quantityPairs:3,quantityShare:0.75,clusterItems:200,clusters:20};

const TRIP=/^packing\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s*-?\s*(.*)$/i;
const DURATION=/^(\d{1,3})(?:\s*-\s*(\d{1,3}))?\s*(days?|d|nights?|n|weeks?|w)\b\s*/i;
// A trip's title: its length in days (nights count one more day, a range its longer end) and its purpose words.
export function parseTrip(title:string):{date:number;days:number|null;answers:string[]}|null{
 const m=TRIP.exec(title.trim());if(!m)return null;
 const year=Number(m[3])<100?2000+Number(m[3]):Number(m[3]),date=Date.UTC(year,Number(m[2])-1,Number(m[1]));
 let rest=m[4],days:number|null=null;
 const d=DURATION.exec(rest);
 if(d){const n=Number(d[2]??d[1]),unit=d[3][0].toLowerCase();days=unit==='w'?n*7:unit==='n'?n+1:n;rest=rest.slice(d[0].length);}
 const answers=[...new Set(rest.toLowerCase().split(/[^a-z]+/).map(w=>PURPOSE_WORDS[w]).filter((x):x is string=>!!x))].sort();
 return {date,days,answers};
}
// An item's identity across trips: its title without the not-taking mark (a leading x before a capital or a space), a
// leading ? or a leading count, in lower case; and the count, when there is one.
const NOT_TAKING=/^[xX](?=[A-Z ]|$)\s*/,COUNT=/^(\d{1,3})\s*x?\s+(?=\S)/i;
export function itemKey(title:string):{key:string;count:number|null;excluded:boolean}{
 let t=title.trim();const excluded=NOT_TAKING.test(t);
 t=t.replace(NOT_TAKING,'').replace(/^\?\s*/,'');
 const c=COUNT.exec(t);if(c)t=t.slice(c[0].length);
 return {key:t.toLowerCase().replace(/\s+/g,' ').replace(/[.,;:]+$/,'').trim(),count:c?Number(c[1]):null,excluded};
}
// A title's leading count as a placeholder of the trip's days, `{days}`, `{days+K}` or `{days-K}`.
const quantityTitle=(offset:number,rest:string):string=>`{days${offset>0?'+'+offset:offset<0?String(offset):''}} ${rest}`;
const STEP=/^(stowed|hung)\b/i,LEFT_OUT=/^(excluded|not needed\b.*|x)$/i,NOT_PACKED=/^(shopping list|to buy)$/i;

function childrenOf(tasks:InferenceTask[]):Map<string|null,InferenceTask[]>{
 const out=new Map<string|null,InferenceTask[]>();
 for(const t of tasks){const list=out.get(t.parent)??[];list.push(t);out.set(t.parent,list);}
 return out;
}
// The items a trip took, by key, with each one's count where it had one. Items marked not taken, under a left-out
// container, on a shopping list, and the stowed steps are not counted.
function taken(root:string,kids:Map<string|null,InferenceTask[]>):Map<string,number|null>{
 const out=new Map<string,number|null>();
 const walk=(id:string)=>{for(const t of kids.get(id)??[]){
  const k=itemKey(t.title);
  if(k.excluded||LEFT_OUT.test(t.title.trim())||NOT_PACKED.test(k.key)||STEP.test(t.title.trim())||!k.key)continue;
  if(!out.has(k.key)||out.get(k.key)===null)out.set(k.key,k.count);
  walk(t.id);
 }};
 walk(root);return out;
}
const share=(n:number,of:number)=>of?n/of:0;
const plural=(n:number,word:string)=>`${n} ${word}${n===1?'':'s'}`;

export function inferTemplate(tasks:InferenceTask[],template:string):Inference{
 const byId=new Map(tasks.map(t=>[t.id,t])),kids=childrenOf(tasks),root=byId.get(template);
 if(!root)throw new Error('There is no such template.');
 const inside=new Set<string>([template]);
 for(let grew=true;grew;){grew=false;for(const t of tasks)if(t.parent!==null&&inside.has(t.parent)&&!inside.has(t.id)){inside.add(t.id);grew=true;}}
 // Past trips: trip-titled trees outside the template, not inside another trip.
 const trips:(Trip&{items:Map<string,number|null>})[]=[];
 const tripIds=new Set<string>();
 for(const t of tasks){if(inside.has(t.id))continue;const p=parseTrip(t.title);if(p)tripIds.add(t.id);}
 for(const t of tasks){
  if(!tripIds.has(t.id))continue;
  let up=t.parent,nested=false;while(up!==null){if(tripIds.has(up)){nested=true;break;}up=byId.get(up)?.parent??null;}
  if(nested)continue;
  const p=parseTrip(t.title)!;trips.push({task:t.id,title:t.title,...p,items:taken(t.id,kids)});
 }
 const result:Inference={template,trips:trips.map(({items:_,...t})=>t),suggestions:[],clusters:[]};
 // Template items: every task under the template, the steps aside; a child under a parent already suggested (or
 // already tagged) for the same rule is left to its parent.
 const items:InferenceTask[]=[];
 const walk=(id:string)=>{for(const t of kids.get(id)??[]){items.push(t);walk(t.id);}};walk(template);
 const open=(t:InferenceTask)=>t.state===undefined||t.state==='open'||t.state==='blocked';
 const ruled=new Map<string,string[]>();
 const inherited=(t:InferenceTask,tag:string)=>{for(let up=t.parent;up!==null&&up!==template;up=byId.get(up)?.parent??null){if((byId.get(up)?.tags??[]).includes(tag)||(ruled.get(up)??[]).includes(tag))return true;}return false;};
 const answers=[...new Set(trips.flatMap(t=>t.answers))].sort().filter(a=>trips.filter(t=>t.answers.includes(a)).length>=THRESHOLDS.answerTrips);
 const lengths=[...new Set(trips.flatMap(t=>t.days===null?[]:[t.days]))].sort((a,b)=>a-b);
 const enough=trips.length>=THRESHOLDS.trips;
 for(const t of items){
  if(!open(t))continue;
  const title=t.title.trim(),own=(t.tags??[]).map(parseCondition).filter((r):r is Condition=>r!==null);
  if(STEP.test(title)){
   if(!own.some(r=>r.kind==='stowed'))result.suggestions.push({task:t.id,title,tags:['stowed'],evidence:`A step: tick it once ${byId.get(t.parent!)?.title.trim()||'its container'} is back in its place.`,score:1});
   continue;
  }
  if(!enough)continue;
  const k=itemKey(title);if(!k.key||NOT_PACKED.test(k.key))continue;
  // The trips since the item first appeared come first: a list grows, and an item added last year was not left out
  // before. Taken on every one of them, of more than one kind, it needs no rule. When they can't tell kinds of trip
  // apart, all trips are used.
  const first=Math.min(...trips.filter(x=>x.items.has(k.key)).map(x=>x.date));
  const window=trips.filter(x=>x.date>=first),seen=trips.filter(x=>x.items.has(k.key));
  if(seen.length<THRESHOLDS.sightings)continue;
  // A count that follows the trip's length: the same offset from its days on most trips with a count, over more than one length.
  const pairs=seen.flatMap(x=>{const n=x.items.get(k.key);return n!=null&&x.days!==null?[{n,days:x.days}]:[];});
  if(pairs.length>=THRESHOLDS.quantityPairs&&new Set(pairs.map(p=>p.days)).size>1){
   const offsets=new Map<number,number>();for(const p of pairs)offsets.set(p.n-p.days,(offsets.get(p.n-p.days)??0)+1);
   const [offset,count]=[...offsets].sort((a,b)=>b[1]-a[1]||Math.abs(a[0])-Math.abs(b[0]))[0];
   if(share(count,pairs.length)>=THRESHOLDS.quantityShare&&!hasQuantity(title)){
    const rest=title.replace(NOT_TAKING,'').replace(COUNT,'').trim();
    result.suggestions.push({task:t.id,title,newTitle:quantityTitle(offset,rest),evidence:`The count was the trip's days${offset>0?' + '+offset:offset<0?' − '+(-offset):''} on ${count} of ${plural(pairs.length,'trip')} with a count.`,score:share(count,pairs.length)});
   }
  }
  if(own.some(r=>r.kind!=='stowed'&&r.kind!=='check')||share(seen.length,trips.length)>=THRESHOLDS.always||window.length>=THRESHOLDS.trips&&window.every(x=>x.items.has(k.key))&&new Set(window.map(x=>x.answers.join())).size>1)continue;
  // The rule that best explains when it was taken: one answer, two answers, an answer's absence, or a trip length.
  type Candidate={rules:Condition[];inN:number;of:number;outN:number;outOf:number;words:string;rest:string};
  const candidates:Candidate[]=[];
  const rules=(pool:typeof trips)=>{
   const test=(covered:(x:Trip)=>boolean,rule:Condition[],words:string,rest:string)=>{
    const yes=pool.filter(covered),no=pool.filter(x=>!covered(x));
    if(yes.length<THRESHOLDS.answerTrips||no.length<THRESHOLDS.answerTrips)return;
    const inN=yes.filter(x=>x.items.has(k.key)).length,outN=no.filter(x=>x.items.has(k.key)).length;
    if(share(inN,yes.length)>=THRESHOLDS.in&&share(outN,no.length)<=THRESHOLDS.out&&inN>=THRESHOLDS.sightings)candidates.push({rules:rule,inN,of:yes.length,outN,outOf:no.length,words,rest});
   };
   for(const a of answers)test(x=>x.answers.includes(a),[{kind:'if',answer:a}],`${a} trips`,'others');
   for(let i=0;i<answers.length;i++)for(let j=i+1;j<answers.length;j++){const a=answers[i],b=answers[j];test(x=>x.answers.includes(a)||x.answers.includes(b),[{kind:'if',answer:a},{kind:'if',answer:b}],`${a} or ${b} trips`,'others');}
   for(const a of answers)test(x=>!x.answers.includes(a),[{kind:'not',answer:a}],`trips that weren't ${a}`,`${a} trips`);
   for(const n of lengths.slice(0,-1))test(x=>x.days!==null&&x.days>n,[{kind:'length',unit:'days',op:'>',n}],`trips over ${plural(n,'day')}`,'shorter ones');
   for(const n of lengths.slice(1))test(x=>x.days!==null&&x.days<n,[{kind:'length',unit:'days',op:'<',n}],`trips under ${plural(n,'day')}`,'longer ones');
  };
  if(window.length>=THRESHOLDS.trips)rules(window);
  if(!candidates.length)rules(trips);
  if(!candidates.length)continue;
  const score=(c:Candidate)=>share(c.inN,c.of)-share(c.outN,c.outOf);
  const best=candidates.sort((a,b)=>score(b)-score(a)||a.rules.length-b.rules.length||b.of-a.of)[0];
  const tags=best.rules.map(formatCondition).filter(tag=>!(t.tags??[]).includes(tag));
  if(!tags.length||tags.every(tag=>inherited(t,tag)))continue;
  ruled.set(t.id,tags);
  result.suggestions.push({task:t.id,title,tags,evidence:`In ${best.inN} of ${best.of} ${best.words}, ${best.outN} of ${best.outOf} ${best.rest}.`,score:score(best)});
 }
 result.clusters=clustersOf(result.suggestions,trips.length);
 return result;
}

// One ask per rule (or per pair of rules), one for quantities and one for stowed steps, largest first, each at most
// 200 items and at most 20 asks in all.
export function clustersOf(suggestions:Suggestion[],tripCount:number):SuggestedCluster[]{
 const groups=new Map<string,Suggestion[]>();
 for(const s of suggestions){const key=s.newTitle!==undefined?'{quantity}':s.tags!.join(' ');groups.set(key,[...groups.get(key)??[],s]);}
 const out:SuggestedCluster[]=[];
 for(const [key,list] of [...groups].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]))){
  for(let i=0;i<list.length;i+=THRESHOLDS.clusterItems){
   const part=list.slice(i,i+THRESHOLDS.clusterItems),n=part.length,these=n===1?'this item':`these ${n} items`;
   const question=key==='{quantity}'?`Count ${these} from the trip's length? Worked out from your ${plural(tripCount,'past trip')}.`
    :key==='stowed'?`Make ${these} a step you tick once the container is back in its place?`
    :`Pack ${these} only ${describe(key)}? Worked out from your ${plural(tripCount,'past trip')}.`;
   out.push({question,kind:'edit',items:part.map(s=>({task:s.task,fields:s.newTitle!==undefined?{title:s.newTitle}:{add_tags:s.tags!},reason:s.evidence}))});
  }
 }
 return out.slice(0,THRESHOLDS.clusters);
}
function describe(key:string):string{
 const rules=key.split(' ').map(parseCondition).filter((r):r is Condition=>r!==null);
 const ifs=rules.filter(r=>r.kind==='if').map(r=>(r as {answer:string}).answer);
 if(ifs.length)return `on ${ifs.join(' or ')} trips`;
 const r=rules[0];
 if(r?.kind==='not')return `when the trip isn't ${r.answer}`;
 if(r?.kind==='length')return r.op==='>'?`on trips over ${plural(r.n,'day')}`:`on trips under ${plural(r.n,'day')}`;
 return `when ${key} applies`;
}
