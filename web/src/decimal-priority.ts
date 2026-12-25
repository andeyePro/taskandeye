import{once}from'./share-work';
type Prioritised={id:string;parent:string|null;priority:number|string;title?:string};
const DECIMAL_PRIORITY=/^(0|[1-9][0-9]{0,23})(\.[0-9]{0,23}[1-9])?$/;
export const DEFAULT_PRIORITY='1';
export const isDecimalPriority=(v:unknown):v is string=>typeof v==='string'&&DECIMAL_PRIORITY.test(v);
// A value as mantissa / 10^scale.
export type Exact={m:bigint;s:number};
export const exact=(v:string):Exact=>{const[whole,fraction='']=v.split('.');return{m:BigInt(whole+fraction),s:fraction.length};};
const scaled=(x:Exact,s:number):bigint=>x.m*10n**BigInt(s-x.s);
export const compare=(a:Exact,b:Exact):number=>{const s=Math.max(a.s,b.s),x=scaled(a,s),y=scaled(b,s);return x<y?-1:x>y?1:0;};
export const compareDecimal=(a:string,b:string):number=>compare(exact(a),exact(b));
// The canonical spelling of an exact value, without the 24-digit bounds (a product may exceed them).
export function spell({m,s}:Exact):string{
  const digits=m.toString().padStart(s+1,'0'),whole=digits.slice(0,digits.length-s),fraction=digits.slice(digits.length-s).replace(/0+$/,'');
  return fraction?`${whole}.${fraction}`:whole;
}
// What a person typed, spelled canonically ("2.50" is "2.5", "007" is "7", and "2,5", a lone decimal comma, is "2.5"), or
// null when it is not a priority.
export function parsePriority(input:string):string|null{
  const m=/^([0-9]*)(?:[.,]([0-9]*))?$/.exec(input.trim());if(!m||!m[1]&&!m[2])return null;
  const whole=m[1].replace(/^0+(?=.)/,'')||'0',fraction=(m[2]??'').replace(/0+$/,''),value=fraction?`${whole}.${fraction}`:whole;
  return isDecimalPriority(value)?value:null;
}
export const IMPORTANCE_ERROR='Importance is a number or a calculation, 0 or more, such as 2.5 or 1/60.';
// A total importance as it reads on screen: four significant figures, trailing zeros trimmed, so 60 × 0.0166667 reads 1. Digits
// before the point are never cut. Only for display; stored values and ranking keep every digit.
export function shownImportance(value:string):string{
  const{m,s}=exact(value),whole=value.split('.')[0],lead=whole==='0'?s-m.toString().length:0,places=whole==='0'?lead+4:Math.max(0,4-whole.length);
  if(places>=s)return value;
  const cut=10n**BigInt(s-places);
  return spell({m:(m+cut/2n)/cut,s:places});
}
// What a person typed as an importance: a number as parsePriority reads it, or a plain calculation (numbers, + - * / × ÷ and
// brackets), worked out exactly as a fraction and rounded to six significant digits (never fewer than six places), so 1/60 is
// 0.0166667. Null when it is neither, divides by zero, comes out below 0 or does not fit a priority.
export function parseImportance(input:string):{value:string;calculation:boolean}|null{
  const plain=parsePriority(input);if(plain!==null)return{value:plain,calculation:false};
  const tokens=input.match(/\s*(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+|[-+*/×÷()])/gy);
  if(!tokens||tokens.join('').length!==input.trimEnd().length)return null;
  type Fraction={n:bigint;d:bigint};
  const gcd=(a:bigint,b:bigint):bigint=>{a=a<0n?-a:a;while(b){[a,b]=[b,a%b];}return a;};
  const make=(n:bigint,d:bigint):Fraction=>{const g=gcd(n,d)||1n;return d<0n?{n:-n/g,d:-d/g}:{n:n/g,d:d/g};};
  let at=0,broken=false;
  const peek=()=>tokens[at]?.trim(),take=()=>tokens[at++].trim();
  const fail=():Fraction=>{broken=true;return{n:0n,d:1n};};
  function primary():Fraction{
    const t=peek();if(t===undefined)return fail();
    if(t==='('){take();const inner=sum();if(peek()!==')')return fail();take();return inner;}
    if(/^[-+*/×÷)]$/.test(t))return fail();
    take();const[whole,fraction='']=t.split('.');return make(BigInt(whole+fraction||'0'),10n**BigInt(fraction.length));
  }
  function unary():Fraction{
    const t=peek();if(t==='-'){take();const x=unary();return{n:-x.n,d:x.d};}
    if(t==='+'){take();return unary();}
    return primary();
  }
  function product():Fraction{
    let x=unary();
    for(let t=peek();!broken&&(t==='*'||t==='×'||t==='/'||t==='÷');t=peek()){
      take();const y=unary();
      if(t==='*'||t==='×')x=make(x.n*y.n,x.d*y.d);else if(y.n===0n)return fail();else x=make(x.n*y.d,x.d*y.n);
    }
    return x;
  }
  function sum():Fraction{
    let x=product();
    for(let t=peek();!broken&&(t==='+'||t==='-');t=peek()){take();const y=product();x=make(t==='+'?x.n*y.d+y.n*x.d:x.n*y.d-y.n*x.d,x.d*y.d);}
    return x;
  }
  const result=sum();
  if(broken||at<tokens.length||result.n<0n)return null;
  let places=6;while(places<24&&result.n*10n**BigInt(places)<result.d*10n**5n)places++;
  const rounded=(2n*result.n*10n**BigInt(places)+result.d)/(2n*result.d);
  if(rounded===0n&&result.n!==0n)return null;
  const value=spell({m:rounded,s:places});
  return isDecimalPriority(value)?{value,calculation:true}:null;
}
// What the notice says a calculation became: "Importance 1/60 = 0.0167 saved."
export function importanceNote(text:string,value:string):string{
  const n=Number(value),shown=n>=1e-6&&n<1?String(Number(n.toPrecision(3))):n>=1&&n<1e15?String(Number(n.toFixed(4))):value;
  return`Importance ${text.trim()} = ${shown} saved.`;
}
// The value an older priority takes (proposal, "Reading old data"): Now 3, Next 2, Later 1; native numeric (lower
// first) keeps its order, with 0 above Now at 4 and 4 to 999 999 between 1 and 0; no priority (1 000 000) is 1.
export function legacyPriority(priority:number,nativeNumeric:boolean):string{
  if(nativeNumeric&&priority===1000000)return DEFAULT_PRIORITY;
  if(priority<=3)return String(4-priority);
  return spell({m:BigInt(1000003-priority),s:6});
}
// The words an agent may still send for a priority.
export type PriorityRanking='multiplicative'|'absolute';
export const PRIORITY_RANKINGS:readonly PriorityRanking[]=['multiplicative','absolute'];
// Each task's ranking value: its own number (absolute), or the product of its own and every ancestor's (multiplicative).
// own gives a task's own number, so a scheduled context can stand in for its stored one. A missing parent counts as the top.
function rankingValues<T extends Prioritised>(tasks:readonly T[],mode:PriorityRanking,own:(t:T,i:number)=>string):Exact[]{
  const values=tasks.map((t,i)=>exact(own(t,i)));
  if(mode==='absolute')return values;
  const index=new Map(tasks.map((t,i)=>[t.id,i])),product=new Map<number,Exact>();
  return tasks.map((_,start)=>{
    const path:number[]=[];let i:number|undefined=start;
    while(i!==undefined&&!product.has(i)&&path.length<=tasks.length){path.push(i);const parent:string|null=tasks[i].parent;i=parent===null?undefined:index.get(parent);}
    let above:Exact=i===undefined?{m:1n,s:0}:product.get(i)??{m:1n,s:0};
    for(const k of path.reverse()){const v=values[k];if(v.m!==1n||v.s!==0)above={m:above.m*v.m,s:above.s+v.s};product.set(k,above);}
    return product.get(start)!;
  });
}
// The ranking value of every task, spelled canonically: an agent's effective_priority.
export function rankingTexts(tasks:readonly Prioritised[],mode:PriorityRanking):string[]{
  return once(['importances',tasks,mode],()=>importances(tasks,mode).map(spell));
}
// The same for the one task at i, without spelling the rest.
const rankingText=(tasks:readonly Prioritised[],mode:PriorityRanking,i:number):string=>spell(importances(tasks,mode)[i]);
export const importances=(tasks:readonly Prioritised[],mode:PriorityRanking):Exact[]=>once(['values',tasks,mode],()=>rankingValues(tasks,mode,t=>t.priority as string));
// What a breadcrumb adds to show where a task's importance comes from, for the path from the top down to the task: a mark
// after each level not at 1 (multiplying: " ×2") and the total at the end (" = 4", the ranking value Next uses); ranking by
// own number, only " · 3" for the task itself, when it is not 1.
export function crumbNotes(tasks:readonly Prioritised[],mode:PriorityRanking,path:readonly Prioritised[]):{marks:string[];total:string}{
  const last=path.at(-1);
  if(!last)return{marks:[],total:''};
  if(mode==='absolute')return{marks:path.map(()=>''),total:last.priority===DEFAULT_PRIORITY?'':` · ${last.priority}`};
  const marks=path.map(t=>t.priority===DEFAULT_PRIORITY?'':` ×${t.priority}`);
  return{marks,total:marks.some(Boolean)?` = ${shownImportance(rankingText(tasks,mode,tasks.findIndex(t=>t.id===last.id)))}`:''};
}
// Each task's dense rank for the core, 1 for the highest ranking value; equal values rank by their own number,
// higher first, and only then share a rank (the core falls back to outline order).
export function priorityRanks<T extends Prioritised>(tasks:readonly T[],mode:PriorityRanking,own:(t:T,i:number)=>string=t=>t.priority as string):number[]{
  const values=rankingValues(tasks,mode,own),owns=tasks.map((t,i)=>exact(own(t,i))),order=tasks.map((_,i)=>i);
  const key=(a:number,b:number):number=>compare(values[b],values[a])||compare(owns[b],owns[a]);
  order.sort(key);
  const ranks=new Array<number>(tasks.length);
  order.forEach((i,k)=>{ranks[i]=k>0&&key(order[k-1],i)===0?ranks[order[k-1]]:k+1;});
  return ranks;
}
// The rank priorityRanks gives the first task at each task's ranking value: one more than the number of tasks valued higher.
export function valueRanks<T extends Prioritised>(tasks:readonly T[],mode:PriorityRanking,own:(t:T,i:number)=>string=t=>t.priority as string):number[]{
  const values=rankingValues(tasks,mode,own),order=tasks.map((_,i)=>i).sort((a,b)=>compare(values[b],values[a])),ranks=new Array<number>(tasks.length);
  order.forEach((i,k)=>{ranks[i]=k>0&&compare(values[order[k-1]],values[i])===0?ranks[order[k-1]]:k+1;});
  return ranks;
}
// The agent budget tier of a ranking value: 3 or more is Now's, 2 or more Next's, 1 or more Later's, else none.
export function decimalTier(value:string):'p1'|'p2'|'p3'|'none'{
  return compareDecimal(value,'3')>=0?'p1':compareDecimal(value,'2')>=0?'p2':compareDecimal(value,'1')>=0?'p3':'none';
}
// The rank view's order: highest ranking value first, then the higher own number, then outline order.
export function rankOrder(tasks:readonly Prioritised[],mode:PriorityRanking):string[]{
  const values=rankingValues(tasks,mode,t=>t.priority as string),owns=tasks.map(t=>exact(t.priority as string)),outline=outlinePlaces(tasks);
  return tasks.map((_,i)=>i).sort((a,b)=>compare(values[b],values[a])||compare(owns[b],owns[a])||(outline[a]??a)-(outline[b]??b)).map(i=>tasks[i].id);
}
// Each task's place in outline preorder; a missing parent counts as the top.
export function outlinePlaces(tasks:readonly{id:string;parent:string|null}[]):number[]{
  const children=new Map<string|null,number[]>(),known=new Set(tasks.map(t=>t.id));
  tasks.forEach((t,i)=>{const parent=t.parent!==null&&known.has(t.parent)?t.parent:null,group=children.get(parent)??[];group.push(i);children.set(parent,group);});
  const outline=new Array<number>(tasks.length),stack=[...(children.get(null)??[])].reverse();let n=0;
  while(stack.length){const i=stack.pop()!;outline[i]=n++;for(const child of [...(children.get(tasks[i].id)??[])].reverse())stack.push(child);}
  return outline;
}
export function rescaleSubtasks<T extends Prioritised>(tasks:readonly T[],root:string,counts:(t:T)=>boolean=()=>true):Map<string,string>{
  const changes=new Map<string,string>(),children=new Map<string,T[]>();
  for(const t of tasks)if(t.parent!==null){const group=children.get(t.parent)??[];group.push(t);children.set(t.parent,group);}
  const seen=new Set<string>([root]),stack=[root];
  while(stack.length){
    const all=children.get(stack.pop()!)??[];
    for(const t of all)if(!seen.has(t.id)){seen.add(t.id);stack.push(t.id);}
    const group=all.filter(t=>counts(t)&&t.priority!=='0');if(!group.length)continue;
    const values=group.map(t=>exact(t.priority as string)),scale=Math.max(...values.map(v=>v.s)),n=BigInt(group.length);
    const whole=values.map(v=>scaled(v,scale)),sum=whole.reduce((a,b)=>a+b,0n),away=whole.map(a=>n*a-sum);
    const furthest=away.reduce((a,b)=>{const d=b<0n?-b:b;return d>a?d:a;},0n),different=new Set(away).size;
    let texts=group.map(()=>'1');
    for(let places=2;furthest>0n&&places<=12;places++){
      const unit=10n**BigInt(places),den=2n*furthest;
      texts=away.map(d=>spell({m:floorDiv(2n*unit*(den+d)+den,2n*den),s:places}));
      if(new Set(texts).size===different)break;
      if(places===12)throw Error('Two of these importances are too close together to rescale. Change one of them first.');
    }
    group.forEach((t,i)=>{if(texts[i]!==t.priority)changes.set(t.id,texts[i]);});
  }
  return changes;
}
// An exact fraction n / d, d > 0.
type Ratio={n:bigint;d:bigint};
const ratio=(v:Exact,by:Exact):Ratio=>({n:v.m*10n**BigInt(by.s),d:by.m*10n**BigInt(v.s)});
const cmpRatio=(a:Ratio,b:Ratio):number=>{const x=a.n*b.d,y=b.n*a.d;return x<y?-1:x>y?1:0;};
const floorDiv=(n:bigint,d:bigint):bigint=>n/d-(n%d!==0n&&n<0n!==d<0n?1n:0n);
// The simplest canonical decimal strictly between low and high (no high: above low): fewest decimal places first, then
// fewest significant digits, then nearest the middle (the lower of two as near). At the top it is the smallest integer
// above low. Null when no priority (24 integer digits, 24 places) fits.
function simplestBetween(low:Ratio,high:Ratio|null):string|null{
  for(let places=0;places<=24;places++){
    const scale=10n**BigInt(places),top=10n**BigInt(24+places)-1n,a=floorDiv(low.n*scale,low.d)+1n;
    if(!high)return a<=top?spell({m:a,s:0}):null;
    const b=-floorDiv(-high.n*scale,high.d)-1n,last=b<top?b:top;
    if(a>last)continue;
    // Twice the middle, scaled: (low + high) * scale as mn / md.
    const mn=(low.n*high.d+high.n*low.d)*scale,md=low.d*high.d*2n;
    for(let digits=1n;;digits++){
      let best:bigint|undefined,distance=0n;
      for(let p=0n,unit=1n;unit<=last;p++,unit*=10n){
        const from=-floorDiv(-a,unit),to=floorDiv(last,unit)<10n**digits-1n?floorDiv(last,unit):10n**digits-1n;if(from>to||to<1n)continue;
        const near=floorDiv(mn,md*unit);
        for(const m of [near,near+1n]){const k=(m<from?from:m>to?to:m)*unit,d=k*md-mn<0n?mn-k*md:k*md-mn;if(best===undefined||d<distance||d===distance&&k<best){best=k;distance=d;}}
      }
      if(best!==undefined)return spell({m:best,s:places});
    }
  }
  return null;
}
// A drop in the rank view (proposal, "Rank view"): order is the view's order without the moved task, which lands
// before order[at] (at order.length: at the bottom). It renumbers only the moved task when there is room between its
// new neighbours; dropped among tasks valued 0 it becomes 0; when the neighbours are equal or too close, the tied
// tasks above the drop point are raised first. When ranks multiply, the moved task's own steps rank at a fixed multiple
// of it, so they are not its neighbours: each must stay on its side of the drop point, and keeps its place among the
// other tasks when it can. Returns each own number that changes; throws, saying why, when it cannot place it.
export function rankDrop(tasks:readonly Prioritised[],mode:PriorityRanking,order:readonly string[],moved:string,at:number):Map<string,string>{
  const changes=new Map<string,string>(),zero:Exact={m:0n,s:0},one:Exact={m:1n,s:0},underZero='A task under an importance 0 task always ranks last. Change the importance above it instead.';
  const current=()=>tasks.map(t=>changes.has(t.id)?{...t,priority:changes.get(t.id)!}:t);
  const valuesNow=()=>{const list=current(),values=rankingValues(list,mode,t=>t.priority as string);return new Map(list.map((t,i)=>[t.id,values[i]]));};
  const above=(values:Map<string,Exact>,id:string):Exact=>{const parent=tasks.find(t=>t.id===id)?.parent;return mode==='absolute'||parent==null?one:values.get(parent)??one;};
  const between=(id:string,low:Exact,high:Exact|null,values:Map<string,Exact>):string|null=>{
    const factor=above(values,id);if(factor.m===0n)throw Error(underZero);
    return simplestBetween(ratio(low,factor),high&&ratio(high,factor));
  };
  const own=(id:string)=>changes.get(id)??tasks.find(t=>t.id===id)!.priority as string;
  const byId=new Map(tasks.map(t=>[t.id,t])),ancestors=(id:string):string[]=>{const path:string[]=[];for(let p=byId.get(id)?.parent;p!=null&&byId.has(p)&&!path.includes(p);p=byId.get(p)!.parent)path.push(p);return path;};
  const name=(id:string)=>`“${byId.get(id)?.title??'this task'}”`,noRoom='There is no room to place it there without moving other tasks. Set its importance on the task instead.';
  const inside=mode==='multiplicative'?order.filter(id=>ancestors(id).includes(moved)):[];
  const rest=order.filter(id=>!inside.includes(id)),restAt=order.slice(0,at).filter(id=>!inside.includes(id)).length;
  // A step's ranking value over the moved task's: the product of its own number and those between them.
  const times=(id:string):Exact=>{let k=one;for(let p:string|null|undefined=id;p!=null&&p!==moved;p=byId.get(p)?.parent){const v=exact(own(p));k={m:k.m*v.m,s:k.s+v.s};}return k;};
  let values=valuesNow(),run:string[]=[];const hi=restAt>0?values.get(rest[restAt-1])!:null,lo=restAt<rest.length?values.get(rest[restAt])!:zero;
  if(hi&&hi.m===0n){if(own(moved)!=='0')changes.set(moved,'0');return changes;}
  // A step at more than 1 times always ranks above the moved task, at less always below; at exactly 1 they tie, and the
  // higher own number ranks first, so its own number bounds the moved task's.
  const always=(sign:number)=>inside.filter(id=>compare(times(id),one)===sign);
  let floor:{id:string;r:Ratio}|null=null,ceiling:{id:string;r:Ratio}|null=null;
  for(const [i,id] of order.entries()){
    if(!inside.includes(id))continue;const c=compare(times(id),one),r=ratio(exact(own(id)),one);
    if(i<at&&c<0)throw Error(`${name(id)} is inside ${name(moved)} and importances multiply, so it always ranks below ${name(moved)}. Drop ${name(moved)} above ${name(always(-1)[0])}.`);
    if(i>=at&&c>0)throw Error(`${name(id)} is inside ${name(moved)} and importances multiply, so it always ranks above ${name(moved)}. Drop ${name(moved)} below ${name(always(1).at(-1)!)}.`);
    if(c===0&&i<at&&(!ceiling||cmpRatio(r,ceiling.r)<0))ceiling={id,r};
    if(c===0&&i>=at&&(!floor||cmpRatio(r,floor.r)>0))floor={id,r};
  }
  const place=(low:Exact,high:Exact|null):string|null=>{
    const factor=above(values,moved);if(factor.m===0n)throw Error(underZero);
    let a=ratio(low,factor),b=high&&ratio(high,factor);
    if(floor&&cmpRatio(floor.r,a)>0)a=floor.r;if(ceiling&&(!b||cmpRatio(ceiling.r,b)<0))b=ceiling.r;
    if(b&&cmpRatio(a,b)>=0)return null;
    // Prefer a number that also keeps each step between the same two other tasks.
    let sa=a,sb=b;
    for(const id of inside){
      const k=times(id);if(k.m===0n)continue;
      const scale={m:factor.m*k.m,s:factor.s+k.s},j=order.slice(0,order.indexOf(id)).filter(x=>!inside.includes(x)).length;
      const dLo=ratio(j<rest.length?values.get(rest[j])!:zero,scale),dHi=j>0?ratio(values.get(rest[j-1])!,scale):null;
      if(cmpRatio(dLo,sa)>0)sa=dLo;if(dHi&&(!sb||cmpRatio(dHi,sb)<0))sb=dHi;
    }
    return (!sb||cmpRatio(sa,sb)<0?simplestBetween(sa,sb):null)??simplestBetween(a,b);
  };
  let value=place(lo,hi);
  if(value===null&&hi){
    // Raise the tie above the drop point to the simplest value below the next higher task: parents first, each child
    // against its parent's raised value, so a tied child stays tied with its parent.
    let top=restAt-1;while(top>0&&compare(values.get(rest[top-1])!,hi)===0)top--;
    const next=top>0?values.get(rest[top-1])!:null;run=rest.slice(top,restAt);
    for(const id of [...run].sort((a,b)=>ancestors(a).length-ancestors(b).length)){const raised=between(id,hi,next,values);if(raised===null)throw Error(noRoom);changes.set(id,raised);values=valuesNow();}
    const lowest=run.map(id=>values.get(id)!).reduce((a,b)=>compare(a,b)<=0?a:b);
    value=place(lo,lowest);
  }
  // A step at 1 times bounds the moved task's own number: say so, and where that number puts it.
  const scaled=(id:string)=>ratio(values.get(id)!,above(values,moved));
  if(value===null&&ceiling){const c=ceiling.r,to=rest.filter(id=>cmpRatio(scaled(id),c)>=0).at(-1);throw Error(`${name(moved)} can only go below ${name(ceiling.id)}, which is inside it, with an importance under ${spell(exact(own(ceiling.id)))}. Drop ${name(moved)} ${to?'below '+name(to):'above '+name(ceiling.id)}.`);}
  if(value===null&&floor){const c=floor.r,to=rest.find(id=>cmpRatio(scaled(id),c)<0);throw Error(`${name(moved)} can only go above ${name(floor.id)}, which is inside it, with an importance of ${spell(exact(own(floor.id)))} or more. Drop ${name(moved)} ${to?'above '+name(to):'below '+name(floor.id)}.`);}
  if(value===null)throw Error(noRoom);
  changes.set(moved,value);
  // Every task above the drop point stays above it and every task below stays below; every other task in the view keeps
  // its place, except the moved task's own steps, and the raised tie keeps its slots.
  const placed=rankOrder(current(),mode),position=(id:string)=>placed.indexOf(id);
  if(order.some((id,i)=>i<at!==position(id)<position(moved)))throw Error(noRoom);
  const listed=new Set(order),others=(list:readonly string[])=>list.filter(id=>listed.has(id)&&!ancestors(id).includes(moved)).map(id=>run.includes(id)?'':id).join('\n');
  if(others(placed)!==others(order))throw Error(noRoom);
  for(const [id,v] of changes)if(v===(tasks.find(t=>t.id===id)!.priority as string))changes.delete(id);
  return changes;
}
